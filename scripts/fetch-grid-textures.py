#!/usr/bin/env python3
"""Fetch selected CC0 Poly Haven PBR maps for the static Pages artifact, as 1024px WebP.
No runtime requests to Poly Haven. Pillow normalizes and validates every map. Every map
must succeed (the deploy fails otherwise). The Actions cache avoids
re-downloading these assets for every deploy.
"""
import concurrent.futures
import hashlib
from io import BytesIO
from PIL import Image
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
OUT = Path("textures/grid-v3")
USER_AGENT = "PuzzlePocket/1.0 (github.com/NikNakk/puzzle-pocket)"
# 1K is ample for tiled ground at the view size; 2K sources downsample cleanly if 1K is missing.
MAPS = {"diff": ("1k", "2k"), "nor_gl": ("1k", "2k"), "rough": ("1k", "2k")}
SIZE = 1024
QUALITY = {"diff": 80, "nor_gl": 86, "rough": 78}

def get(url, max_bytes):
    with urlopen(Request(url, headers={"User-Agent": USER_AGENT}), timeout=20) as response:
        data = response.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise ValueError("download exceeds size limit")
    return data

def valid(path):
    """A real WebP image of the expected size, not an error page or a truncated file."""
    if not path.is_file() or path.stat().st_size < 1024:
        return False
    try:
        with Image.open(path) as im:
            im.load()
            return im.format == "WEBP" and min(im.size) >= 512
    except Exception:
        return False

# The API uses display names such as Diffuse and Rough, while filenames
# use diff and rough. Accept both, and support common raster encodings.
ALIASES = {
    "diff": ("diffuse", "diff", "albedo", "basecolor", "base_color", "color", "col"),
    "nor_gl": ("nor_gl", "normal_gl", "normal_opengl"),
    "rough": ("rough", "roughness"),
}

def entries(metadata, part):
    groups = {str(k).lower(): v for k, v in metadata.items()}
    for key in ALIASES[part]:
        group = groups.get(key, {})
        if not isinstance(group, dict):
            continue
        for res in MAPS[part]:
            formats = group.get(res, {})
            if not isinstance(formats, dict):
                continue
            for fmt in ("jpg", "jpeg", "png", "webp"):
                entry = formats.get(fmt)
                if isinstance(entry, dict) and entry.get("url"):
                    yield entry, key, res, fmt

def convert_map(data, dest, part):
    with Image.open(BytesIO(data)) as im:
        im.load()
        im = im.convert("RGB")
        im.thumbnail((SIZE, SIZE), Image.Resampling.LANCZOS)
        tmp = dest.with_suffix(".tmp")
        im.save(tmp, format="WEBP", quality=QUALITY[part], method=6)
        tmp.replace(dest)
    if not valid(dest):
        dest.unlink(missing_ok=True)
        raise ValueError("converted map failed validation")

def asset(job):
    kind, slug = job
    missing = [part for part in MAPS if not valid(OUT / f"{kind}-{part}.webp")]
    if not missing:
        print(f"{kind}: cached", flush=True)
        return
    try:
        metadata = json.loads(get(f"https://api.polyhaven.com/files/{slug}", 2_000_000))
    except Exception as exc:
        print(f"::warning::{kind}: metadata unavailable: {exc}", flush=True)
        return
    for part in missing:
        dest = OUT / f"{kind}-{part}.webp"
        try:
            candidates = list(entries(metadata, part))
            if not candidates:
                raise ValueError(f"map unavailable; API keys: {list(metadata)}")
            error = None
            for entry, key, res, fmt in candidates:
                try:
                    url = entry["url"]
                    parsed = urlparse(url)
                    if parsed.scheme != "https" or parsed.hostname != "dl.polyhaven.org":
                        raise ValueError("unexpected asset host")
                    data = get(url, 32_000_000)
                    if entry.get("md5") and hashlib.md5(data).hexdigest() != entry["md5"]:
                        raise ValueError("asset checksum mismatch")
                    convert_map(data, dest, part)
                    print(f"{kind}/{part}: {key}/{res}/{fmt} -> {dest.stat().st_size:,} bytes", flush=True)
                    break
                except Exception as exc:
                    error = exc
            else:
                raise ValueError(f"all candidate downloads failed: {error}")
        except Exception as exc:
            print(f"::warning::{kind}/{part}: {exc}", flush=True)

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(asset, ASSETS.items()))
    total = sum(valid(OUT / f"{kind}-{part}.webp") for kind in ASSETS for part in MAPS)
    size = sum((OUT / f"{kind}-{part}.webp").stat().st_size for kind in ASSETS for part in MAPS if valid(OUT / f"{kind}-{part}.webp"))
    print(f"Photographic maps ready: {total}/{len(ASSETS)*len(MAPS)}, {size:,} bytes", flush=True)
    # Every map is required: a silently missing normal map left forest floors flat.
    missing = [f"{kind}-{part}" for kind in ASSETS for part in MAPS if not valid(OUT / f"{kind}-{part}.webp")]
    if missing:
        raise SystemExit(f"Missing or invalid photographic maps: {missing}")

if __name__ == "__main__":
    main()
