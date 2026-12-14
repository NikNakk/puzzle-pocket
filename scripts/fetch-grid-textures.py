#!/usr/bin/env python3
"""Fetch selected CC0 Poly Haven PBR maps for the static Pages artifact.
No runtime requests to Poly Haven, no extra dependencies. Partial downloads
are fine: the browser falls back per material. The Actions cache avoids
re-downloading these assets for every deploy.
"""
import concurrent.futures
import hashlib
import json
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen

ASSETS = {
  "ground": "leafy_grass",
  "moor": "withered_grass",
  "forestfloor": "forrest_ground_01",
  "rock": "rock_boulder_dry",
  "road": "gravel_ground_01",
  "asphalt": "asphalt_floor",
  "dust": "moon_dusted_01"
}
OUT = Path("textures/grid-v1")
USER_AGENT = "PuzzlePocket/1.0 (github.com/NikNakk/puzzle-pocket)"
MAPS = {"diff": ("2k", "1k"), "nor_gl": ("2k", "1k"), "rough": ("1k", "2k")}

def get(url, max_bytes):
    with urlopen(Request(url, headers={"User-Agent": USER_AGENT}), timeout=20) as response:
        data = response.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise ValueError("download exceeds size limit")
    return data

def valid(path):
    if not path.is_file():
        return False
    with path.open("rb") as f:
        return f.read(3) == b"\xff\xd8\xff" and path.stat().st_size > 1024

def asset(job):
    kind, slug = job
    missing = [part for part in MAPS if not valid(OUT / f"{kind}-{part}.jpg")]
    if not missing:
        print(f"{kind}: cached", flush=True)
        return
    try:
        metadata = json.loads(get(f"https://api.polyhaven.com/files/{slug}", 2_000_000))
    except Exception as exc:
        print(f"::warning::{kind}: metadata unavailable: {exc}", flush=True)
        return
    for part in missing:
        dest = OUT / f"{kind}-{part}.jpg"
        try:
            entry = next((metadata.get(part, {}).get(res, {}).get("jpg") for res in MAPS[part]
                          if metadata.get(part, {}).get(res, {}).get("jpg")), None)
            if not entry:
                raise ValueError("JPEG map not listed")
            url = entry["url"]
            parsed = urlparse(url)
            if parsed.scheme != "https" or parsed.hostname != "dl.polyhaven.org":
                raise ValueError("unexpected asset host")
            data = get(url, 10_000_000)
            if not data.startswith(b"\xff\xd8\xff"):
                raise ValueError("response is not JPEG")
            if entry.get("md5") and hashlib.md5(data).hexdigest() != entry["md5"]:
                raise ValueError("asset checksum mismatch")
            tmp = dest.with_suffix(".tmp")
            tmp.write_bytes(data)
            tmp.replace(dest)
            print(f"{kind}/{part}: {len(data):,} bytes", flush=True)
        except Exception as exc:
            print(f"::warning::{kind}/{part}: {exc}", flush=True)

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(asset, ASSETS.items()))
    total = sum(valid(OUT / f"{kind}-{part}.jpg") for kind in ASSETS for part in MAPS)
    print(f"Photographic maps ready: {total}/{len(ASSETS)*len(MAPS)}", flush=True)

if __name__ == "__main__":
    main()
