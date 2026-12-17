"""Regression checks for the static Pages preview builder, run from repo root."""
import io
import json
import os
from pathlib import Path
import subprocess
from urllib.error import HTTPError
import runpy
import tempfile
import unittest
from unittest.mock import Mock, patch

preview = runpy.run_path('scripts/build-previews.py')
repo = 'owner/site'
sources = {file: Path(file).read_text() for file in preview['FILES']}


def pull(number, source=repo):
    return {'number': number, 'head': {'repo': {'full_name': source}, 'sha': 'a' * 40}}


class PreviewTests(unittest.TestCase):
    @patch.dict(os.environ, GITHUB_RUN_ID='123')
    def test_reconcile_conflicted_heads_and_closures(self):
        pr = dict(pull(6), mergeable=False, merge_commit_sha=None)
        pulls = [pr, pull(8, 'fork/site')]
        check = preview['needs_refresh']
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            staged = list(preview['build'](root, repo, pulls, Mock(return_value=sources)))
            self.assertEqual(staged, [(6, 'a' * 40)])
            published = (root / 'preview-heads.json').read_bytes()
            self.assertEqual(json.loads(published), {'6': 'a' * 40})

        def changed(data):
            with patch.dict(check.__globals__, urlopen=lambda *a, **kw: io.BytesIO(data)):
                return check(preview['preview_heads'](repo, pulls), 'https://example.org/site/')

        self.assertTrue(changed(b'{}'))
        self.assertFalse(changed(published))
        pr['head']['sha'] = 'a' * 39 + 'b'
        self.assertTrue(changed(published))
        pulls.remove(pr)
        self.assertTrue(changed(published))
        self.assertFalse(changed(b'{}'))
        missing = HTTPError('url', 404, 'missing', {}, None)
        with patch.dict(check.__globals__, urlopen=Mock(side_effect=missing)):
            self.assertTrue(check({}, 'https://example.org/site/'))

    @patch('builtins.print')
    def test_transient_failure_is_retried(self, output):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            fetch = Mock(side_effect=subprocess.CalledProcessError(1, 'gh'))
            self.assertEqual(list(preview['build'](root, repo, [pull(6)], fetch)), [])
            published = json.loads((root / 'preview-heads.json').read_text())
            self.assertNotEqual(published, preview['preview_heads'](repo, [pull(6)]))

    def test_open_branches_only(self):
        fetch = Mock(return_value=sources)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            pulls = [pull(5), pull(6), pull(7, 'fork/site')]
            staged = list(preview['build'](root, repo, pulls, fetch))
            self.assertEqual([n for n, _ in staged], [5, 6])
            self.assertEqual(fetch.call_count, 2)
            self.assertFalse((root / 'pr-7').exists())
            for number in [5, 6]:
                directory = root / f'pr-{number}'
                self.assertEqual({p.name for p in directory.iterdir()}, set(sources))
                html = (directory / 'index.html').read_text()
                self.assertIn(f'Preview PR #{number}', html)
                self.assertNotIn('manifest.webmanifest', html)
                self.assertNotIn('serviceWorker', html)
                self.assertIn('alibi.js?v=' + 'a' * 40, html)
                for name in ['index.html', 'grid-reference.js']:
                    js = (directory / name).read_text()
                    for op in ['getItem', 'setItem']:
                        self.assertIn(f'localStorage.{op}("pr-{number}:" + ', js)
                renderer = (directory / 'grid-reference-three.js').read_text()
                self.assertIn('../textures/grid-v3/', renderer)
                self.assertIn('../vendor/three/', renderer)

    @patch('builtins.print')
    def test_unsupported_preview_is_skipped(self, output):
        bad = {**sources, 'index.html': sources['index.html'] + 'localStorage.clear()'}
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            staged = list(preview['build'](root, repo, [pull(1), pull(2)],
                                          Mock(side_effect=[bad, sources])))
            self.assertEqual([n for n, _ in staged], [2])
            self.assertFalse((root / 'pr-1').exists())
            self.assertIn('Skipping preview #1', str(output.call_args_list))


if __name__ == '__main__':
    unittest.main()
