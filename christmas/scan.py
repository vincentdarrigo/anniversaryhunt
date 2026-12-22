"""Navigation scans: a short, scale-aware stretch of a viable route toward the current destination.

Only an anonymous polyline leaves the server: never the destination, its node, the full route, or the remaining
distance. The stretch is capped at 45% of what is left, and always starts at the player's own position.
"""
import heapq
import math
import threading
from collections import OrderedDict, defaultdict

MIN_SEGMENT, MAX_SEGMENT, FRACTION, REMAINING_CAP = 250.0, 5000.0, 0.12, 0.45
# Distance fields are kept for the chapter being driven only: its realistic and arcade road maps (MAX_GRAPHS) and a few
# destinations (MAX_FIELDS), least recently used first out. Each entry must hold its graph (a field is only reused for
# the very same map object), so keeping fields for earlier chapters would also keep their whole road maps alive:
# 8-58 MB each, about 300 MB for 12 chapters on the 512 MB free plan. A revisited chapter is rebuilt as a new object by
# chapters.mission_graph anyway, so an older chapter's fields could never be reused.
MAX_FIELDS, MAX_GRAPHS = 4, 2
_fields = OrderedDict()          # (id(graph), destination node) -> (graph, field)
_fields_lock = threading.Lock()


def _chapter_of(graph):
    return graph.get("graphKey", "local")


def _remember(key, graph, field):
    chapter = _chapter_of(graph)
    for k in [k for k, (g, _) in _fields.items() if _chapter_of(g) != chapter]:     # another chapter: let its maps go
        del _fields[k]
    _fields[key] = (graph, field)
    _fields.move_to_end(key)
    while len(_fields) > MAX_FIELDS or len({id(g) for g, _ in _fields.values()}) > MAX_GRAPHS:
        _fields.popitem(last=False)


def distance_field(graph, destination_node):
    """Shortest drivable metres from every node to `destination_node` (reverse Dijkstra), cached as described above."""
    key = (id(graph), destination_node)
    with _fields_lock:
        cached = _fields.get(key)
        if cached and cached[0] is graph:
            _fields.move_to_end(key)
            return cached[1]
    incoming = defaultdict(list)
    for edge in graph["edges"]:
        incoming[edge["to"]].append(edge)
    best, queue = {destination_node: 0.0}, [(0.0, destination_node)]
    while queue:
        cost, node = heapq.heappop(queue)
        if cost > best.get(node, math.inf):
            continue
        for edge in incoming[node]:
            nxt = cost + edge["length"]
            if nxt < best.get(edge["from"], math.inf):
                best[edge["from"]] = nxt
                heapq.heappush(queue, (nxt, edge["from"]))
    with _fields_lock:
        _remember(key, graph, best)
    return best


def _project(point, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    span = dx * dx + dz * dz
    t = 0.0 if span == 0 else max(0.0, min(1.0, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / span))
    q = (a[0] + dx * t, a[1] + dz * t)
    return q, math.dist(point, q), t


def snap(graph, point, limit=180.0):
    """(edge, along-metres, snapped point) of the closest road, or None."""
    best = None
    for edge in graph["edges"]:
        pts, travelled = edge["points"], 0.0
        for a, b in zip(pts, pts[1:]):
            seg = math.dist(a, b)
            q, d, t = _project(point, a, b)
            if d < (best[0] if best else limit):
                best = (d, edge, travelled + seg * t, q)
            travelled += seg
    return None if best is None else (best[1], best[2], best[3])


def _slice(points, start, end):
    """Polyline portion between two distances along `points`."""
    out, travelled = [], 0.0
    for a, b in zip(points, points[1:]):
        seg = math.dist(a, b)
        lo, hi = travelled, travelled + seg
        if hi >= start and lo <= end and seg > 0:
            t0, t1 = max(0.0, (start - lo) / seg), min(1.0, (end - lo) / seg)
            for t in (t0, t1):
                p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
                if not out or math.dist(out[-1], p) > 0.05:
                    out.append(p)
        travelled = hi
    return out


def scale_name(total):
    return "local" if total < 2500 else "regional" if total < 15000 else "long"


def scan(graph, destination_node, point, scale_from=None, realistic=False):
    """Return {"points": [[x, z], ...], "length": metres, "scale": name} or None when no route exists."""
    field = distance_field(graph, destination_node)
    found = snap(graph, point)
    if found is None:
        return None
    edge, along, origin = found
    options = []
    if edge["to"] in field:
        options.append((edge["length"] - along + field[edge["to"]], edge, along, edge["length"]))
    twin = next((e for e in graph["edges"] if e["from"] == edge["to"] and e["to"] == edge["from"] and e["wayId"] == edge["wayId"]), None)
    if twin is not None and edge["from"] in field and not (realistic and edge.get("oneway")):
        options.append((along + field[edge["from"]], twin, twin["length"] - along, twin["length"]))
    if not options:
        return None
    total, first, start, _ = min(options, key=lambda o: o[0])
    basis = field.get(scale_from, total) if scale_from else total
    segment = max(MIN_SEGMENT, min(MAX_SEGMENT, FRACTION * max(basis, total)))
    segment = min(segment, REMAINING_CAP * total)
    outgoing = defaultdict(list)
    for e in graph["edges"]:
        outgoing[e["from"]].append(e)
    pts, covered = [list(origin)], 0.0
    piece = _slice(first["points"], start, first["length"])
    pts.extend(piece[1:] if piece else [])
    covered += first["length"] - start
    node = first["to"]
    while covered < segment and field.get(node, math.inf) > 0:
        step = min((e for e in outgoing[node] if e["to"] in field), key=lambda e: e["length"] + field[e["to"]], default=None)
        if step is None or step["length"] + field[step["to"]] > field[node] + 1e-6:
            break
        pts.extend(step["points"][1:])
        covered += step["length"]
        node = step["to"]
    if covered > segment:  # trim the final edge so the trail ends mid-road, not at a junction that hints a turn
        trimmed, run = [pts[0]], 0.0
        for a, b in zip(pts, pts[1:]):
            seg = math.dist(a, b)
            if run + seg >= segment:
                t = (segment - run) / seg if seg else 0
                trimmed.append([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
                break
            trimmed.append(b)
            run += seg
        pts, covered = trimmed, segment
    if len(pts) < 2:
        return None
    return {"points": [[round(p[0], 1), round(p[1], 1)] for p in pts], "length": round(covered), "scale": scale_name(basis)}
