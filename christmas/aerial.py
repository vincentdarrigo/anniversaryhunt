"""Fixed-provider, bounded local aerial cache; no credentials or arbitrary URLs."""
import math
import threading
import urllib.parse
import urllib.request
from pathlib import Path

PROVIDER = "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage"
FALLBACK = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export"
SPAN = 512
_lock = threading.Lock()
_downloads = threading.BoundedSemaphore(4)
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
    origin_key='-'.join(str(v).replace('.','_') for v in graph['origin'])
    path = Path(directory)/"aerial"/origin_key/f"naip-centered-aligned-{x}-{z}.jpg"
    with _lock:
        tile_lock = _tile_locks.setdefault((str(directory), origin_key, x, z), threading.Lock())
    # Abandoned browser requests must not form an unbounded server-side queue.
    # Return a retryable failure quickly while another request owns this tile.
    if path.exists():return path
    if not tile_lock.acquire(timeout=1):raise TimeoutError('Tile already loading')
    try:
        if path.exists():
            return path
        bbox = tile_bounds(graph["origin"], x, z)
        params = {"bbox": ",".join(map(str, bbox)), "bboxSR": 4326, "imageSR": 4326,
                  "size": "1024,1024", "format": "jpg", "f": "image", "adjustAspectRatio": "false", "interpolation": "RSP_BilinearInterpolation"}
        if not _downloads.acquire(timeout=1):raise TimeoutError('Imagery slots busy')
        try:
            for endpoint in (PROVIDER,FALLBACK):
                try:
                    options=dict(params)
                    if endpoint==FALLBACK:
                        # MapServer adjusts geographic extents to the image aspect.
                        # Match that aspect (rounding error <0.25m for a 512m tile).
                        width=round(1024*(bbox[2]-bbox[0])/(bbox[3]-bbox[1]))
                        options['size']=f'{width},1024'
                    req=urllib.request.Request(endpoint+'?'+urllib.parse.urlencode(options),headers={'User-Agent':'ChristmasHuntLocalPrototype/0.2'})
                    with urllib.request.urlopen(req, timeout=18) as response:
                        data = response.read(4_000_001)
                    if not data.startswith(b'\xff\xd8') or len(data)>4_000_000:raise ValueError('Provider returned no JPEG')
                    break
                except (OSError,ValueError):
                    if endpoint==FALLBACK:
                        raise
        finally:
            _downloads.release()
        if not data.startswith(b"\xff\xd8") or len(data)>4_000_000:
            raise ValueError("Imagery provider returned no JPEG")
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".tmp")
        temporary.write_bytes(data)
        temporary.replace(path)
        path.with_suffix('.source').write_text('USGS Imagery Only' if endpoint==FALLBACK else 'USGS NAIP Plus',encoding='ascii')
    finally:
        tile_lock.release()
    return path


def warm(directory, graph, points, radius=1):
    """Best-effort background prefetch of tiles around (x, z) points, nearest points first.

    On hosts with an ephemeral disk the cache starts empty after every restart; this keeps the
    first drive from stalling on the (slow) public imagery service. Failures are ignored."""
    def run():
        for px, pz in points:
            cx, cz = round(px/SPAN), round(pz/SPAN)
            for dx, dz in sorted(((a, b) for a in range(-radius, radius+1) for b in range(-radius, radius+1)), key=lambda d: abs(d[0])+abs(d[1])):
                try:
                    cached_tile(directory, graph, cx+dx, cz+dz)
                except Exception:
                    pass
    thread = threading.Thread(target=run, name="aerial-warm", daemon=True)
    thread.start()
    return thread
