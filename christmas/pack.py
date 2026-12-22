"""Load the private campaign pack from host-provided secret files (never from Git).

The pack is an XZ (or legacy gzip) tar of one campaign directory, base64-encoded and split into
`christmas-pack-*.b64` files (Render Secret Files have a COMBINED 1 MB limit). Built by
tools/package_private_pack.py. Extraction is defensive: regular files only, no path escapes.
"""
import base64
import binascii
import glob
import hashlib
import io
import os
import tarfile
import tempfile
from pathlib import Path

MAX_TOTAL = 64 * 1024 * 1024


class PackError(Exception):
    pass


def _files(explicit_env, pattern):
    explicit = os.environ.get(explicit_env)
    if explicit:
        return sorted(p.strip() for p in explicit.split(",") if p.strip())
    return sorted(glob.glob(pattern))


def pack_files():
    """Core pack chunks (graph + first content): christmas-pack-*.b64, concatenated into one archive."""
    return _files("CHRISTMAS_PACK_FILES", "/etc/secrets/christmas-pack-*.b64")


def content_files():
    """Optional small overlay archive (missions, dialogue, scene art): christmas-content-*.b64.

    Applied after the core pack, so routine content edits only need this one small file re-uploaded."""
    return _files("CHRISTMAS_CONTENT_FILES", "/etc/secrets/christmas-content-*.b64")


def extract(files, destination):
    try:
        raw = base64.b64decode(b"".join(Path(f).read_bytes().strip() for f in files), validate=True)
        archive = tarfile.open(fileobj=io.BytesIO(raw), mode="r:*")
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
    core, content = pack_files(), content_files()
    if not core:
        return None
    root = Path(os.environ.get("CHRISTMAS_PACK_DIR") or Path(tempfile.gettempdir()) / "christmas-private")
    marker = root / ".extracted"
    describe = lambda names: ",".join(f"{Path(f).name}:{hashlib.sha256(Path(f).read_bytes()).hexdigest()}" for f in names)
    signature = f"core={describe(core)};content={describe(content)}"
    if not (marker.exists() and marker.read_text() == signature):
        extract(core, root / "campaigns")
        if content:
            extract(content, root / "campaigns")
        marker.write_text(signature)
    return root
