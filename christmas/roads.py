"""Convert a licensed OSM snapshot into a directed, polyline road graph.

No Google data or routing services are used. Geometry crossings are connected
only when they share an OSM node. Personal inputs and derived graphs stay private.
"""
import math
import re
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict, deque

DRIVABLE = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified",
            "residential", "living_street", "service", "motorway_link", "trunk_link",
            "primary_link", "secondary_link", "tertiary_link"}


def tags(element):
    return {t.attrib["k"]: t.attrib["v"] for t in element.findall("tag")}


def distance(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def project_to_segment(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    ratio = max(0, min(1, ((p[0]-a[0])*dx + (p[1]-a[1])*dy) / (dx*dx+dy*dy or 1)))
    q = [a[0]+ratio*dx, a[1]+ratio*dy]
    return distance(p, q), q, ratio


def build_graph(osm_path, start, destination_name, fallback_destination):
    root = ET.parse(osm_path).getroot()
    origin = [start["y"], start["x"]]
    scale = math.cos(math.radians(origin[0]))

    def project(lat, lon):
        return [round((float(lon)-origin[1])*111320*scale, 3),
                round(-(float(lat)-origin[0])*111320, 3)]

    coords = {n.attrib["id"]: project(n.attrib["lat"], n.attrib["lon"]) for n in root.findall("node")}
    poi = next((n for n in root.findall("node") if tags(n).get("name", "").casefold() == destination_name.casefold()), None)
    destination = ({"lat": float(poi.attrib["lat"]), "lng": float(poi.attrib["lon"]),
                    "osmNode": poi.attrib["id"], "source": "OpenStreetMap restaurant POI"} if poi is not None else
                   {"lat": fallback_destination["y"], "lng": fallback_destination["x"], "source": "US Census address interpolation"})
    destination_point = project(destination["lat"], destination["lng"])
    destination["worldPoint"] = destination_point
    ways = []
    for way in root.findall("way"):
        t = tags(way)
        if t.get("highway") not in DRIVABLE or t.get("area") == "yes":
            continue
        access = t.get("motorcar", t.get("motor_vehicle", t.get("vehicle", t.get("access", "yes"))))
        if access in {"no", "private", "agricultural", "forestry"}:
            continue
        ids = [n.attrib["ref"] for n in way.findall("nd") if n.attrib["ref"] in coords]
        if len(ids) < 2:
            continue
        ways.append({"id": way.attrib["id"], "ids": ids, "tags": t})

    # Insert public-road access points by splitting actual source segments. Never
    # connect a building straight across terrain or join merely intersecting lines.
    snaps = {}
    for label, point in [("start", [0, 0]), ("arrival", destination_point)]:
        best = None
        for way in ways:
            for i, (u, v) in enumerate(zip(way["ids"], way["ids"][1:])):
                candidate = project_to_segment(point, coords[u], coords[v])
                if best is None or candidate[0] < best[0]:
                    best = (*candidate, way, i)
        d, point_on_road, ratio, way, i = best
        if d > (65 if label == "start" else 120):
            raise ValueError(f"{label} has no sufficiently close accessible road")
        node_id = f"access-{label}"
        # An exact endpoint is already a connected OSM junction.
        if ratio < 1e-5:
            node_id = way["ids"][i]
        elif ratio > 1-1e-5:
            node_id = way["ids"][i+1]
        else:
            coords[node_id] = point_on_road
            way["ids"].insert(i+1, node_id)
        snaps[label] = {"node": node_id, "distanceFromSourceMeters": round(d, 2),
                        "road": way["tags"].get("name", "Access lane"), "wayId": way["id"]}

    usage = Counter(n for w in ways for n in set(w["ids"]))
    junctions = {n for w in ways for n in [w["ids"][0], w["ids"][-1]]}
    junctions.update(n for n, count in usage.items() if count > 1)
    junctions.update(s["node"] for s in snaps.values())
    edges = []
    for way in ways:
        t = way["tags"]
        direction = t.get("oneway", "yes" if t.get("junction") == "roundabout" else "no")
        path = [way["ids"][0]]
        for n in way["ids"][1:]:
            path.append(n)
            if n not in junctions:
                continue
            points = [coords[k] for k in path]
            length = sum(distance(a, b) for a, b in zip(points, points[1:]))
            if length > .05:
                common = {"wayId": way["id"], "name": t.get("name", "Parking / access lane"),
                          "kind": t["highway"], "length": round(length, 3),
                          "maxspeed": t.get("maxspeed"), "oneway": direction in {"yes", "1", "true", "-1"}}
                if direction != "-1":
                    edges.append({**common, "id": f"{way['id']}:{path[0]}:{n}", "from": path[0], "to": n, "points": points})
                if direction not in {"yes", "1", "true"}:
                    edges.append({**common, "id": f"{way['id']}:{n}:{path[0]}", "from": n, "to": path[0], "points": points[::-1]})
            path = [n]

    outgoing = defaultdict(list)
    for e in edges:
        outgoing[e["from"]].append(e)
    reachable = {snaps["start"]["node"]}
    queue = deque(reachable)
    while queue:
        for edge in outgoing[queue.popleft()]:
            if edge["to"] not in reachable:
                reachable.add(edge["to"])
                queue.append(edge["to"])
    if snaps["arrival"]["node"] not in reachable:
        raise ValueError("Destination access is not reachable through the directed source road network")
    edges = [e for e in edges if e["from"] in reachable and e["to"] in reachable]
    restrictions, unsupported = [], []
    for relation in root.findall("relation"):
        t = tags(relation)
        if t.get("type") != "restriction":
            continue
        members = {m.attrib["role"]: m.attrib for m in relation.findall("member")}
        if not all(k in members for k in ("from", "via", "to")):
            continue
        if members["via"]["type"] != "node":
            unsupported.append(relation.attrib["id"])
            continue
        conditional = t.get("restriction:conditional", "")
        rule_type = t.get("restriction", conditional.split("@")[0].strip())
        # This miniature scene takes place at 10:30. Source school-time turn
        # controls stay in the graph, but are inactive outside their time windows.
        intervals = re.findall(r"(\d\d):(\d\d)-(\d\d):(\d\d)", conditional)
        active = not conditional or not intervals or any(
            int(h)*60+int(m) <= 630 < int(h2)*60+int(m2) for h,m,h2,m2 in intervals)
        restrictions.append({"fromWay": members["from"]["ref"], "via": members["via"]["ref"],
                             "toWay": members["to"]["ref"], "type": rule_type,
                             "condition": conditional, "active": active})

    buildings = []
    for way in root.findall("way"):
        t = tags(way)
        if "building" not in t:
            continue
        pts = [coords[n.attrib["ref"]] for n in way.findall("nd") if n.attrib["ref"] in coords]
        if len(pts) < 4:
            continue
        xs, zs = zip(*pts)
        buildings.append({"x": sum(xs)/len(xs), "z": sum(zs)/len(zs),
                          "width": max(5, min(60, max(xs)-min(xs))),
                          "depth": max(5, min(60, max(zs)-min(zs))),
                          "commercial": t.get("building") in {"commercial", "retail"}})
    used = {e[k] for e in edges for k in ("from", "to")}
    graph = {"schemaVersion": 1, "origin": origin, "nodes": {n: coords[n] for n in used},
             "edges": edges, "restrictions": restrictions, "unsupportedViaWayRestrictions": unsupported,
             "buildings": buildings, "source": "OpenStreetMap contributors", "license": "ODbL-1.0",
             "attributionUrl": "https://www.openstreetmap.org/copyright", "snaps": snaps}
    graph["simulationLocalTime"] = "10:30"
    return graph, destination


# --- Multi-stop regional networks (CH-05A) ---------------------------------
# build_graph() above builds the original single-destination chapter and is left
# untouched so the legacy regression snapshot stays reproducible. The helpers
# below build one connected graph that serves many stops.
NON_PARKING = {"motorway", "trunk", "motorway_link", "trunk_link"}


def _strong_core(edges):
    """Nodes of the largest strongly connected component (iterative Tarjan)."""
    out = defaultdict(list)
    for e in edges:
        out[e["from"]].append(e["to"])
    index, low, on, stack, best, counter = {}, {}, set(), [], set(), [0]
    for root in list(out):
        if root in index:
            continue
        work = [(root, iter(out[root]))]
        index[root] = low[root] = counter[0]; counter[0] += 1; stack.append(root); on.add(root)
        while work:
            node, it = work[-1]
            advanced = False
            for nxt in it:
                if nxt not in index:
                    index[nxt] = low[nxt] = counter[0]; counter[0] += 1; stack.append(nxt); on.add(nxt)
                    work.append((nxt, iter(out[nxt]))); advanced = True
                    break
                if nxt in on:
                    low[node] = min(low[node], index[nxt])
            if advanced:
                continue
            work.pop()
            if work:
                low[work[-1][0]] = min(low[work[-1][0]], low[node])
            if low[node] == index[node]:
                component = set()
                while True:
                    member = stack.pop(); on.discard(member); component.add(member)
                    if member == node:
                        break
                if len(component) > len(best):
                    best = component
    return best


def _split_edges(ways, coords, protected):
    usage = Counter(n for w in ways for n in set(w["ids"]))
    junctions = {n for w in ways for n in (w["ids"][0], w["ids"][-1])}
    junctions.update(n for n, count in usage.items() if count > 1)
    junctions.update(protected)
    edges = []
    for way in ways:
        t = way["tags"]
        direction = t.get("oneway", "yes" if t.get("junction") == "roundabout" else "no")
        if t["highway"] in {"motorway", "motorway_link"} and "oneway" not in t:
            direction = "yes"
        path = [way["ids"][0]]
        for n in way["ids"][1:]:
            path.append(n)
            if n not in junctions:
                continue
            points = [coords[k] for k in path]
            length = sum(distance(a, b) for a, b in zip(points, points[1:]))
            if length > .05:
                common = {"wayId": way["id"], "name": t.get("name", "Parking / access lane"), "kind": t["highway"],
                          "length": round(length, 3), "maxspeed": t.get("maxspeed"),
                          "oneway": direction in {"yes", "1", "true", "-1"}, "nodeIds": list(path)}
                if direction != "-1":
                    edges.append({**common, "id": f"{way['id']}:{path[0]}:{n}", "from": path[0], "to": n, "points": points})
                if direction not in {"yes", "1", "true"}:
                    edges.append({**common, "id": f"{way['id']}:{n}:{path[0]}", "from": n, "to": path[0],
                                  "points": points[::-1], "nodeIds": path[::-1]})
            path = [n]
    return edges


def build_network(osm_path, origin, stops, service_radius=320, building_radius=900, max_snap=140, retain_public_services=False):
    """Build one directed graph for every stop.

    `origin` is [lat, lon]; `stops` maps a label to {"lat","lng"}. Only the largest
    strongly connected drivable component is kept, so every stop that snaps into it is
    mutually reachable in both directions. Interstate/trunk lanes are never used as
    arrival access. Service lanes are retained only near stops (parking-lot access).
    """
    root = ET.parse(osm_path).getroot()
    scale = math.cos(math.radians(origin[0]))

    def project(lat, lon):
        return [round((float(lon)-origin[1])*111320*scale, 3), round(-(float(lat)-origin[0])*111320, 3)]

    coords = {n.attrib["id"]: project(n.attrib["lat"], n.attrib["lon"]) for n in root.findall("node")}
    points = {label: project(s["lat"], s["lng"]) for label, s in stops.items()}
    ways = []
    for way in root.findall("way"):
        t = tags(way)
        if t.get("highway") not in DRIVABLE or t.get("area") == "yes":
            continue
        access = t.get("motorcar", t.get("motor_vehicle", t.get("vehicle", t.get("access", "yes"))))
        if access in {"no", "private", "agricultural", "forestry", "delivery"}:
            continue
        ids = [n.attrib["ref"] for n in way.findall("nd") if n.attrib["ref"] in coords]
        if len(ids) < 2:
            continue
        if t["highway"] == "service" and not retain_public_services and not any(distance(coords[i], p) <= service_radius
                                                   for i in ids[::2] for p in points.values()):
            continue
        ways.append({"id": way.attrib["id"], "ids": ids, "tags": t})

    first_pass = _split_edges(ways, coords, ())
    core = _strong_core(first_pass)
    core_nodes = set()
    for e in first_pass:
        if e["from"] in core and e["to"] in core:
            core_nodes.update(e["nodeIds"])
    snaps = {}
    for label, point in points.items():
        best = None
        for way in ways:
            if way["tags"]["highway"] in NON_PARKING:
                continue
            for i, (u, v) in enumerate(zip(way["ids"], way["ids"][1:])):
                if u not in core_nodes or v not in core_nodes:
                    continue
                candidate = project_to_segment(point, coords[u], coords[v])
                if best is None or candidate[0] < best[0]:
                    best = (*candidate, way, i)
        if best is None or best[0] > max_snap:
            raise ValueError(f"{label} has no sufficiently close accessible road")
        d, point_on_road, ratio, way, i = best
        node_id = f"access-{label}"
        if ratio < 1e-5:
            node_id = way["ids"][i]
        elif ratio > 1-1e-5:
            node_id = way["ids"][i+1]
        else:
            coords[node_id] = point_on_road
            way["ids"].insert(i+1, node_id)
        core_nodes.add(node_id)
        snaps[label] = {"node": node_id, "distanceFromSourceMeters": round(d, 2),
                        "road": way["tags"].get("name", "Parking / access lane"), "wayId": way["id"],
                        "kind": way["tags"]["highway"]}
    protected = {s["node"] for s in snaps.values()}
    edges = [e for e in _split_edges(ways, coords, protected) if e["from"] in core_nodes and e["to"] in core_nodes]
    # The inserted access nodes may have changed edge splitting: recompute the core.
    core = _strong_core(edges)
    edges = [e for e in edges if e["from"] in core and e["to"] in core]
    for e in edges:
        e.pop("nodeIds", None)
    missing = [k for k, s in snaps.items() if s["node"] not in core]
    if missing:
        raise ValueError(f"Stops not in the connected drivable core: {missing}")
    restrictions, unsupported = [], []
    for relation in root.findall("relation"):
        t = tags(relation)
        if t.get("type") != "restriction":
            continue
        members = {m.attrib["role"]: m.attrib for m in relation.findall("member")}
        if not all(k in members for k in ("from", "via", "to")):
            continue
        if members["via"]["type"] != "node":
            unsupported.append(relation.attrib["id"]); continue
        conditional = t.get("restriction:conditional", "")
        rule_type = t.get("restriction", conditional.split("@")[0].strip())
        intervals = re.findall(r"(\d\d):(\d\d)-(\d\d):(\d\d)", conditional)
        active = not conditional or not intervals or any(
            int(h)*60+int(m) <= 630 < int(h2)*60+int(m2) for h, m, h2, m2 in intervals)
        restrictions.append({"fromWay": members["from"]["ref"], "via": members["via"]["ref"],
                             "toWay": members["to"]["ref"], "type": rule_type, "condition": conditional, "active": active})
    used = {e[k] for e in edges for k in ("from", "to")}
    way_ids = {e["wayId"] for e in edges}
    restrictions = [r for r in restrictions if r["via"] in used and r["fromWay"] in way_ids and r["toWay"] in way_ids]
    buildings = []
    for way in root.findall("way"):
        t = tags(way)
        if "building" not in t:
            continue
        pts = [coords[n.attrib["ref"]] for n in way.findall("nd") if n.attrib["ref"] in coords]
        if len(pts) < 4:
            continue
        xs, zs = zip(*pts)
        cx, cz = sum(xs)/len(xs), sum(zs)/len(zs)
        if not any(distance([cx, cz], p) <= building_radius for p in points.values()):
            continue
        buildings.append({"x": round(cx, 1), "z": round(cz, 1), "width": round(max(5, min(60, max(xs)-min(xs))), 1),
                          "depth": round(max(5, min(60, max(zs)-min(zs))), 1),
                          "commercial": t.get("building") in {"commercial", "retail"}})
    graph = {"schemaVersion": 1, "origin": origin, "nodes": {n: coords[n] for n in used}, "edges": edges,
             "restrictions": restrictions, "unsupportedViaWayRestrictions": unsupported, "buildings": buildings,
             "source": "OpenStreetMap contributors", "license": "ODbL-1.0",
             "attributionUrl": "https://www.openstreetmap.org/copyright", "snaps": snaps, "simulationLocalTime": "10:30"}
    return graph, points
