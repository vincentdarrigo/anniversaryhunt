"""Load the private campaign pack from host-provided secret files (never from Git).

The pack is a gzip'd tar of one campaign directory, base64-encoded and split into
`christmas-pack-*.b64` files (Render "Secret Files" are limited to 1 MB each). Built by
tools/package_private_pack.py. Extraction is defensive: regular files only, no path escapes.
"""
import base64
import binascii
import glob
import io
import os
import tarfile
import tempfile
from pathlib import Path

MAX_TOTAL = 64 * 1024 * 1024
SECRET_GLOBS = ("/etc/secrets/christmas-pack-*.b64", "christmas-pack-*.b64")


class PackError(Exception):
    pass


def pack_files():
    explicit = os.environ.get("CHRISTMAS_PACK_FILES")
    if explicit:
        return sorted(p.strip() for p in explicit.split(",") if p.strip())
    for pattern in SECRET_GLOBS[:1]:
        found = sorted(glob.glob(pattern))
        if found:
            return found
    return []


def extract(files, destination):
    try:
        raw = base64.b64decode(b"".join(Path(f).read_bytes().strip() for f in files), validate=True)
        archive = tarfile.open(fileobj=io.BytesIO(raw), mode="r:gz")
    except (OSError, binascii.Error, tarfile.TarError) as error:
        raise PackError(f"Unreadable campaign pack: {error.__class__.__name__}") from None
    destination = Path(destination).resolve()
    total = 0
    with archive:
        for member in archive:
            target = (destination / member.name).resolve()
            if not member.isfile() and not member.isdir():
                raise PackError("Campaign pack contains an unsupported entry.")
            if destination != target and destination not in target.parents:
                raise PackError("Campaign pack contains an unsafe path.")
            total += max(member.size, 0)
            if total > MAX_TOTAL:
                raise PackError("Campaign pack is too large.")
            if member.isdir():
                target.mkdir(parents=True, exist_ok=True)
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(archive.extractfile(member).read())
    return destination


def prepare():
    """Return the extracted private root, or None when no pack files are provided."""
    files = pack_files()
    if not files:
        return None
    root = Path(os.environ.get("CHRISTMAS_PACK_DIR") or Path(tempfile.gettempdir()) / "christmas-private")
    marker = root / ".extracted"
    signature = ",".join(f"{Path(f).name}:{Path(f).stat().st_size}" for f in files)
    if not (marker.exists() and marker.read_text() == signature):
        extract(files, root / "campaigns")
        marker.write_text(signature)
    return root
