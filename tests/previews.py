"""Regression checks for the static Pages preview builder, run from repo root."""
from pathlib import Path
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
