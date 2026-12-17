"""Stage same-repository PR snapshots in a clean Pages checkout.

Only the default branch's code runs on the runner. Never check out a PR,
extract its archive or execute its scripts here. Previews share the site's
origin, so only publish branches trusted to run in visitors' browsers.
"""
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

FILES = ('index.html', 'alibi.js', 'grid-reference.js',
         'grid-reference-realistic.js', 'grid-reference-three.js')


def api(endpoint, *args):
    return subprocess.check_output(
        ['gh', 'api', endpoint, *args], text=True, timeout=90)


def snapshot(repo, sha):
    return {name: api(f'repos/{repo}/contents/{name}?ref={sha}',
                      '-H', 'Accept: application/vnd.github.raw+json')
            for name in FILES}


def prepare(files, number, sha):
    # Scope both game records and Grid Reference settings to this PR.
    # Fail closed if a future change needs a different storage adapter.
    output = {}
    for name in FILES:
        source = files[name]
        raw = re.sub(r'\blocalStorage\.(getItem|setItem|removeItem)\(', '', source)
        if 'localStorage' in raw or 'sessionStorage' in raw:
            raise ValueError(f'Unsupported storage access in {name}')
        source = re.sub(r'\blocalStorage\.(getItem|setItem|removeItem)\(',
                        lambda m: m[0] + f'"pr-{number}:" + ', source)
        for script in FILES[1:]:
            source = re.sub(r'\./' + re.escape(script) + r'(?:\?v=[\w.-]+)?',
                            f'./{script}?v={sha}', source)
        source = source.replace('./textures/', '../textures/').replace('./vendor/', '../vendor/')
        source = re.sub(r"^if\(location\.protocol==='https:'&&'serviceWorker' in navigator\).*?$",
                        '', source, flags=re.M)
        if 'serviceWorker' in source:
            raise ValueError(f'Unsupported service worker registration in {name}')
        output[name] = source

    html = output['index.html'].replace('<link rel="manifest" href="manifest.webmanifest">', '')
    html = html.replace('href="icon-192.png"', 'href="../icon-192.png"')
    if '<body>' not in html or 'manifest.webmanifest' in html:
        raise ValueError('Unsupported page template')
    banner = (f'<aside style="background:#f2c478;color:#18232c;text-align:center;'
              f'font:600 13px/1.5 system-ui;padding:6px">Preview PR #{number} · {sha[:7]}'
              ' &nbsp; <a style="color:inherit" href="../">Live game</a></aside>')
    output['index.html'] = html.replace('<title>', f'<meta name="robots" content="noindex"><title>PR #{number} · ', 1).replace('<body>', '<body>' + banner, 1)
    return output


def build(root, repo, pulls, fetch=snapshot):
    for pr in pulls:
        head = pr['head']
        if (head.get('repo') or {}).get('full_name') != repo:
            continue
        number, sha = pr['number'], head['sha']
        if type(number) is not int or number < 1 or not re.fullmatch('[0-9a-f]{40}', sha):
            raise ValueError('Invalid pull request metadata')
        destination = root / f'pr-{number}'
        try:
            files = prepare(fetch(repo, sha), number, sha)
        except (ValueError, subprocess.SubprocessError) as error:
            print(f'::warning::Skipping preview #{number}: {error}')
            continue
        # Never publish a partial snapshot or write through a PR-provided path.
        with tempfile.TemporaryDirectory(dir=root) as temp:
            for name, source in files.items():
                (Path(temp) / name).write_text(source, encoding='utf-8')
            if destination.exists() or destination.is_symlink():
                raise FileExistsError(destination)
            Path(temp).rename(destination)
        print(f'Staged {destination.name} at {sha[:7]}')
        yield number, sha


def open_pulls(repo):
    page = 1
    while True:
        batch = json.loads(api(f'repos/{repo}/pulls?state=open&per_page=100&page={page}'))
        yield from batch
        if len(batch) < 100:
            return
        page += 1


if __name__ == '__main__':
    repository = os.environ['GITHUB_REPOSITORY']
    pulls = open_pulls(repository)
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as summary:
        for number, sha in build(Path('.'), repository, pulls):
            url = os.environ['PAGE_URL'].rstrip('/') + f'/pr-{number}/'
            print(f'- [Preview #{number}]({url}) · `{sha[:7]}`', file=summary)
