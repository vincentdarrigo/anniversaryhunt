"""Fixed-provider, bounded local aerial cache; no credentials or arbitrary URLs."""
import math
import threading
import urllib.parse
import urllib.request
from pathlib import Path

PROVIDER = "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage"
SPAN = 512
_lock = threading.Lock()
_downloads = threading.BoundedSemaphore(2)
_tile_locks = {}


def tile_bounds(origin, x, z):
    lat, lon = origin
    east_scale = 111320 * math.cos(math.radians(lat))
    return [lon+(x-.5)*SPAN/east_scale, lat-(z+.5)*SPAN/111320,
            lon+(x+.5)*SPAN/east_scale, lat-(z-.5)*SPAN/111320]


def cached_tile(directory, graph, x, z):
    xs, zs = zip(*graph["nodes"].values())
    if not (math.floor(min(xs)/SPAN)-1 <= x <= math.floor(max(xs)/SPAN)+1 and
            math.floor(min(zs)/SPAN)-1 <= z <= math.floor(max(zs)/SPAN)+1):
        raise ValueError("Outside local chapter")
    path = Path(directory)/"aerial"/f"naip-centered-aligned-{x}-{z}.jpg"
    with _lock:
        tile_lock = _tile_locks.setdefault((str(directory), x, z), threading.Lock())
    with tile_lock:
        if path.exists():
            return path
        bbox = tile_bounds(graph["origin"], x, z)
        params = {"bbox": ",".join(map(str, bbox)), "bboxSR": 4326, "imageSR": 4326,
                  "size": "1024,1024", "format": "jpg", "f": "image", "adjustAspectRatio": "false", "interpolation": "RSP_BilinearInterpolation"}
        req = urllib.request.Request(PROVIDER+"?"+urllib.parse.urlencode(params),
                                     headers={"User-Agent": "ChristmasHuntLocalPrototype/0.2"})
        with _downloads:
            with urllib.request.urlopen(req, timeout=20) as response:
                data = response.read(4_000_001)
        if not data.startswith(b"\xff\xd8") or len(data)>4_000_000:
            raise ValueError("Imagery provider returned no JPEG")
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".tmp")
        temporary.write_bytes(data)
        temporary.replace(path)
    return path
