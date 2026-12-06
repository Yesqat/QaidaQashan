"""Round copies of the panoramas, re-encoded once so that a round's image never matches the catalog.

Every published panorama is public under /assets/web, and the open catalog names its event. Served
as is, a round's image could be looked up by its SHA-256. A plain re-encode is not enough either:
the code, the images and the Pillow version are public, so anyone could repeat it and hash the
results. Each copy therefore gets faint random noise that only this server knows, then a re-encode.
Copies are made on first use and kept next to the database, never in assets/web, so the catalog's
own checksums stay untouched. Deleting the folder makes new copies with new noise.

    python -m backend.round_cache [--workers N]    prepares every copy ahead of the first games
"""
import json
import os
import secrets
import sys
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor

from PIL import Image, ImageChops

from . import catalog, storage

VARIANTS = ("desktop", "mobile")
# A little below the published quality, so the copy is no larger than its source.
QUALITY_STEP = 2
# About 2% of pixels get one step brighter: invisible, yet unpredictable to anyone else.
NOISE_SHARE = 5

_locks = {}
_guard = threading.Lock()


def folder():
    return storage.DB_PATH.parent / "round-cache"


def _lock(name):
    with _guard:
        return _locks.setdefault(name, threading.Lock())


def copy(source):
    """The round copy of a published desktop or mobile image, created on first use.

    The name carries the source's checksum, so a republished image never reuses an old copy.
    Concurrent requests for the same image wait for one encoder instead of repeating its work.
    """
    export = json.loads((source.parent / "metadata.json").read_text("utf-8"))["exports"][source.stem]
    target = folder() / f"{source.parent.name}-{source.stem}-{export['sha256'][:16]}.webp"
    if target.is_file():
        return target
    with _lock(target.name):
        if not target.is_file():
            _create(source, target, export["quality"] - QUALITY_STEP)
    return target


def _create(source, target, quality):
    with Image.open(source) as original:
        image = original.convert("RGB")
    size = image.width * image.height
    marks = Image.frombytes("L", image.size, os.urandom(size)).point(lambda v: 1 if v < NOISE_SHARE else 0)
    image = ImageChops.add(image, Image.merge("RGB", (marks, marks, marks)))
    target.parent.mkdir(parents=True, exist_ok=True)
    # Write a private temporary file, then rename it: a reader never sees half a file.
    handle, temporary = tempfile.mkstemp(dir=target.parent, prefix=".", suffix=".tmp")
    try:
        with os.fdopen(handle, "wb") as out:
            # No ICC profile, EXIF or XMP: the copy carries pixels only.
            image.save(out, "WEBP", quality=quality, method=4, icc_profile="", exif=b"", xmp=b"")
        os.replace(temporary, target)
    except BaseException:
        os.unlink(temporary)
        raise


def prepare(workers=1):
    """Make every missing copy of the playable panoramas. Returns how many images were checked."""
    sources = [catalog.ASSETS / scene["asset_id"] / (variant + ".webp")
               for scene in catalog.manifest().values() if catalog.available(scene["asset_id"])
               for variant in VARIANTS]
    with ThreadPoolExecutor(workers) as pool:
        for done, _ in enumerate(pool.map(copy, sources), 1):
            if done % 50 == 0 or done == len(sources):
                print(f"Раунд суреттері: {done}/{len(sources)}", flush=True)
    return len(sources)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    count = int(sys.argv[sys.argv.index("--workers") + 1]) if "--workers" in sys.argv else 1
    prepare(max(1, count))
