"""Optional private media sources for scene art that does not fit in Render Secret Files (1 MB each).

Priority: the extracted pack's media/ folder, then an optional private HTTPS origin set with
CHRISTMAS_MEDIA_BASE_URL (+ CHRISTMAS_MEDIA_TOKEN for a bearer token, e.g. a private bucket or repo).
The browser never sees the origin or the token: files are fetched server-side, cached under /tmp, and
served only through the authenticated /api/christmas/media endpoint. Nothing is configured by default.
"""
import os
import re
import urllib.request
from pathlib import Path

ALLOWED = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg", ".mp3", ".ogg", ".mp4", ".webm"}
SAFE_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$")
MAX_BYTES = 12 * 1024 * 1024


def remote_configured():
    return os.environ.get("CHRISTMAS_MEDIA_BASE_URL", "").startswith("https://")


def fetch_remote(directory, filename, opener=urllib.request.urlopen):
    """Return a cached local Path for `filename` from the private origin, or None. Never raises."""
    if not remote_configured() or not SAFE_NAME.match(filename) or ".." in filename or Path(filename).suffix.lower() not in ALLOWED:
        return None
    cache = (Path(directory) / "media-cache" / filename).resolve()
    root = (Path(directory) / "media-cache").resolve()
    if root not in cache.parents:
        return None
    if cache.exists():
        return cache
    base = os.environ["CHRISTMAS_MEDIA_BASE_URL"].rstrip("/")
    request = urllib.request.Request(f"{base}/{filename}", headers={"User-Agent": "ChristmasHunt/1"})
    if os.environ.get("CHRISTMAS_MEDIA_TOKEN"):
        request.add_header("Authorization", "Bearer " + os.environ["CHRISTMAS_MEDIA_TOKEN"])
    try:
        with opener(request, timeout=20) as response:
            data = response.read(MAX_BYTES + 1)
    except Exception:
        return None
    if not data or len(data) > MAX_BYTES:
        return None
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_bytes(data)
    return cache
