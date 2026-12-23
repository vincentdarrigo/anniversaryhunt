"""Private mission routes are opt-in and loopback-only, even if Flask is public."""
import ipaddress
import json
import math
import os
import tempfile
import threading
import time
import urllib.parse
from functools import lru_cache
from pathlib import Path

from flask import Blueprint, abort, current_app, jsonify, redirect, render_template, request, send_file, url_for, send_from_directory

bp = Blueprint("christmas", __name__)


def local_access():
    try:
        return bool(current_app.config.get("CHRISTMAS_HUNT_LOCAL")) and ipaddress.ip_address(request.remote_addr).is_loopback
    except ValueError:
        return False


RELEASE = "CH-15"


def build_id():
    """Human-readable build label: release + deployed commit (Render sets RENDER_GIT_COMMIT)."""
    commit = (os.environ.get("RENDER_GIT_COMMIT") or "local")[:7]
    return f"{RELEASE} · {commit}"


COOKIE = "christmas_preview"
COOKIE_DAYS = 14
DIRECTOR_COOKIE = "christmas_director"
DIRECTOR_HOURS = 8
_attempts = {"failures": 0, "locked_until": 0.0}
_attempt_lock = threading.Lock()


def configure(app):
    """Read optional private-preview settings from the environment. Fails closed if incomplete."""
    from . import pack
    config = app.config
    config.setdefault("CHRISTMAS_PREVIEW_HASH", os.environ.get("CHRISTMAS_PREVIEW_HASH", ""))
    config.setdefault("CHRISTMAS_SECRET_KEY", os.environ.get("CHRISTMAS_SECRET_KEY", ""))
    # Director Mode (QA harness) has its OWN password. Unset = the director routes do not exist (404).
    config.setdefault("CHRISTMAS_DIRECTOR_HASH", os.environ.get("CHRISTMAS_DIRECTOR_HASH", ""))
    if len(config["CHRISTMAS_SECRET_KEY"]) < 32:
        config["CHRISTMAS_PREVIEW_HASH"] = ""      # a weak/missing signing key leaves the preview closed
        config["CHRISTMAS_DIRECTOR_HASH"] = ""
    if (config["CHRISTMAS_PREVIEW_HASH"] or config["CHRISTMAS_DIRECTOR_HASH"]) and not config.get("CHRISTMAS_PRIVATE_DIR"):
        try:
            root = pack.prepare()
        except pack.PackError:
            root = None
        if root:
            config["CHRISTMAS_PRIVATE_DIR"] = root
            _warm_imagery(root)


def _warm_imagery(root):
    """Prefetch aerial tiles around every stop in the background (preview hosts only)."""
    try:
        from .aerial import warm
        from .campaign import load_campaign
        directory = Path(root) / "campaigns" / "christmas-2026"
        pack = load_campaign(directory)
        nodes = pack["graph"]["nodes"]
        points = [nodes[s["node"]] for s in pack["geography"]["stops"].values() if s.get("node") in nodes]
        warm(directory, pack["graph"], points)
    except Exception:
        pass


bp.record_once(lambda state: configure(state.app))


def preview_mode():
    return bool(current_app.config.get("CHRISTMAS_PREVIEW_HASH")) and not current_app.config.get("CHRISTMAS_HUNT_LOCAL")


def _signer():
    from itsdangerous import URLSafeTimedSerializer
    return URLSafeTimedSerializer(current_app.config["CHRISTMAS_SECRET_KEY"], salt="christmas-preview-v1")


def preview_authorized():
    token = request.cookies.get(COOKIE)
    if not token:
        return False
    try:
        return _signer().loads(token, max_age=COOKIE_DAYS * 86400) == "ok"
    except Exception:
        return False


def director_enabled():
    return bool(current_app.config.get("CHRISTMAS_HUNT_LOCAL")) or bool(current_app.config.get("CHRISTMAS_DIRECTOR_HASH"))


def director_cookie_ok():
    token = request.cookies.get(DIRECTOR_COOKIE)
    if not token or not current_app.config.get("CHRISTMAS_DIRECTOR_HASH"):
        return False
    try:
        from itsdangerous import URLSafeTimedSerializer
        return URLSafeTimedSerializer(current_app.config["CHRISTMAS_SECRET_KEY"], salt="christmas-director-v1").loads(token, max_age=DIRECTOR_HOURS * 3600) == "director"
    except Exception:
        return False


def director_authorized():
    """Director Mode needs its own credential. A player's cookie never grants it."""
    if current_app.config.get("CHRISTMAS_HUNT_LOCAL"):
        return local_access() and request.host.split(":")[0] in {"localhost", "127.0.0.1", "["}
    return director_cookie_ok()


def authorized():
    if current_app.config.get("CHRISTMAS_HUNT_LOCAL"):
        return local_access() and request.host.split(":")[0] in {"localhost", "127.0.0.1", "["}
    # Director sessions may call the same game APIs; player sessions never reach /christmas/director.
    return (preview_mode() and preview_authorized()) or director_cookie_ok()


def same_origin():
    origin = request.headers.get("Origin")
    return origin is None or urllib.parse.urlparse(origin).netloc == request.host


@bp.before_app_request
def protect_static_game_files():
    if request.path.startswith("/static/christmas/") and not authorized():
        abort(404)


@bp.before_request
def protect_private_campaign():
    endpoint = request.endpoint or ""
    if endpoint.startswith("christmas.director"):
        if not director_enabled():
            abort(404)
        if endpoint == "christmas.director_login":
            return None
        if not director_authorized():
            if request.method == "GET" and endpoint == "christmas.director_page" and current_app.config.get("CHRISTMAS_DIRECTOR_HASH") and not current_app.config.get("CHRISTMAS_HUNT_LOCAL"):
                return redirect(url_for("christmas.director_login"), 303)
            abort(404)
        if request.method == "POST" and not same_origin():
            abort(403)
        return None
    if request.endpoint in {"christmas.login", "christmas.logout"} and preview_mode():
        return None
    if not authorized():
        if preview_mode():
            if request.path.startswith("/api/"):
                return jsonify({"error": "Sign in required."}), 401
            if request.method == "GET" and request.path == "/christmas":
                return redirect(url_for("christmas.login"), 303)
        abort(404)
    # Do not trust forwarded headers for local access. A plain public deployment stays closed.
    if request.method == "POST" and not same_origin():
        abort(403)


LOGIN_PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Private preview</title><link rel="icon" href="data:,"><style>
body{margin:0;min-height:100svh;display:grid;place-items:center;background:#0f2a24;color:#f6f1de;font-family:system-ui,sans-serif}
form{width:min(340px,86vw);display:grid;gap:14px;text-align:center}h1{font:normal 28px Georgia,serif;margin:0}
input,button{font:inherit;font-size:18px;padding:14px;border-radius:12px;border:0}button{background:#e0a33a;font-weight:700}
p{margin:0;color:#f0b8aa;min-height:1.2em;font-size:14px}</style></head><body>
<form method="post" action="/christmas/login" autocomplete="off"><h1>🎄 Private preview</h1>
<input type="password" name="password" placeholder="Password" autofocus required autocomplete="current-password" aria-label="Password">
<button type="submit">Enter</button><p role="alert">{message}</p></form></body></html>"""


@bp.route("/christmas/login", methods=["GET", "POST"])
def login():
    from werkzeug.security import check_password_hash
    if request.method == "GET":
        return LOGIN_PAGE.replace("{message}", "")
    now = time.time()
    with _attempt_lock:
        if now < _attempts["locked_until"]:
            return LOGIN_PAGE.replace("{message}", "Too many attempts. Wait a minute."), 429
    supplied = request.form.get("password", "")[:200]
    if check_password_hash(current_app.config["CHRISTMAS_PREVIEW_HASH"], supplied):
        with _attempt_lock:
            _attempts["failures"] = 0
        response = redirect(url_for("christmas.game"), 303)
        secure = request.headers.get("X-Forwarded-Proto", request.scheme) == "https"
        response.set_cookie(COOKIE, _signer().dumps("ok"), max_age=COOKIE_DAYS * 86400, httponly=True,
                            secure=secure, samesite="Lax", path="/")
        return response
    with _attempt_lock:
        _attempts["failures"] += 1
        if _attempts["failures"] >= 5:
            _attempts.update(failures=0, locked_until=now + 60)
    time.sleep(0.8)
    return LOGIN_PAGE.replace("{message}", "That is not it."), 401


@bp.route("/christmas/director/login", methods=["GET", "POST"])
def director_login():
    from werkzeug.security import check_password_hash
    if not current_app.config.get("CHRISTMAS_DIRECTOR_HASH"):
        abort(404)          # local mode needs no login; production without a director password has no director
    page = LOGIN_PAGE.replace("Private preview", "Director Mode").replace("🎄", "🎬").replace("/christmas/login", "/christmas/director/login")
    if request.method == "GET":
        return page.replace("{message}", "")
    now = time.time()
    with _attempt_lock:
        if now < _attempts["locked_until"]:
            return page.replace("{message}", "Too many attempts. Wait a minute."), 429
    if check_password_hash(current_app.config["CHRISTMAS_DIRECTOR_HASH"], request.form.get("password", "")[:200]):
        from itsdangerous import URLSafeTimedSerializer
        response = redirect(url_for("christmas.director_page"), 303)
        response.set_cookie(DIRECTOR_COOKIE, URLSafeTimedSerializer(current_app.config["CHRISTMAS_SECRET_KEY"], salt="christmas-director-v1").dumps("director"),
                            max_age=DIRECTOR_HOURS * 3600, httponly=True, secure=request.headers.get("X-Forwarded-Proto", request.scheme) == "https",
                            samesite="Strict", path="/")
        return response
    with _attempt_lock:
        _attempts["failures"] += 1
        if _attempts["failures"] >= 5:
            _attempts.update(failures=0, locked_until=now + 60)
    time.sleep(0.8)
    return page.replace("{message}", "That is not it."), 401


@bp.get("/christmas/director")
def director_page():
    return render_template("christmas.html", build=build_id() + " · DIRECTOR", director=True)


@bp.get("/christmas/director/director.js")
def director_script():
    return send_from_directory(Path(__file__).parent / "director_assets", "director.js", mimetype="text/javascript")


@bp.post("/christmas/director/report")
def director_report():
    """Store a Director Mode run report (never player progress) under the private folder."""
    body = request.get_json(silent=True)
    if not isinstance(body, dict) or len(json.dumps(body)) > 2_000_000:
        abort(400)
    folder = (Path(tempfile.gettempdir()) / "christmas-director-reports") if not current_app.config.get("CHRISTMAS_HUNT_LOCAL") else private_root() / "director-reports"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"report-{time.strftime('%Y%m%d-%H%M%S')}.json"
    path.write_text(json.dumps(body, indent=1), encoding="utf-8")
    return jsonify({"saved": path.name})


@bp.post("/christmas/logout")
def logout():
    response = redirect(url_for("christmas.login"), 303)
    response.delete_cookie(COOKIE, path="/")
    return response


@bp.after_request
def private_headers(response):
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cross-Origin-Resource-Policy"] = "same-origin"
    return response


def private_root():
    return Path(current_app.config.get("CHRISTMAS_PRIVATE_DIR", Path(current_app.root_path) / ".private"))


def private_data():
    """Legacy single-mission scenario (the original CH-01 regression chapter)."""
    try:
        return _read_data(str(private_root()))
    except (FileNotFoundError, json.JSONDecodeError):
        abort(503, "Private mission files are unavailable. Build them locally first.")


@lru_cache(maxsize=4)
def _read_data(directory):
    root = Path(directory)
    return (json.loads((root / "mission.json").read_text(encoding="utf-8")),
            json.loads((root / "graph.json").read_text(encoding="utf-8")))


@lru_cache(maxsize=4)
def _read_campaign(directory, stamp):
    from .campaign import load_campaign
    return load_campaign(directory)


def campaign_pack():
    """The requested campaign pack, or None for the legacy scenario."""
    from .campaign import CampaignError, campaign_directory
    campaign_id = request.args.get("campaign")
    if not campaign_id:
        return None, private_root()
    try:
        directory = campaign_directory(private_root(), campaign_id)
        stamp = max(p.stat().st_mtime_ns for p in [directory/"campaign.json", directory/"geography.json", *(directory/"missions").glob("*.json")])
        return _read_campaign(str(directory), stamp), directory
    except (CampaignError, FileNotFoundError, json.JSONDecodeError, KeyError, ValueError):
        abort(404 if not (private_root()/"campaigns").exists() else 503, "Campaign files are unavailable.")


def full_scope():
    """Director previews may ask for every chapter (``scope=all``); players stop at the story checkpoint."""
    return request.args.get("scope") == "all" and director_authorized()


def visible_missions(pack):
    from .campaign import visible_ids
    return visible_ids(pack, full_scope())


def active_scope():
    """(mission, graph, directory, pack) for the legacy chapter or one campaign mission."""
    from .campaign import mission_by_id
    pack, directory = campaign_pack()
    if pack is None:
        mission, graph = private_data()
        return mission, graph, directory, None
    mission = mission_by_id(pack, request.args.get("mission", "")) if request.args.get("mission") else None
    if request.args.get("mission") and (mission is None or mission["id"] not in visible_missions(pack)):
        abort(404)
    from .chapters import mission_graph
    return mission, mission_graph(pack,mission), directory, pack


@bp.get("/christmas")
def game():
    return render_template("christmas.html", build=build_id(), director=False)


@bp.get("/api/christmas/campaign")
def campaign_index():
    """Ordered ids and characters only: no clue, destination or arrival content."""
    pack, _ = campaign_pack()
    if pack is None:
        abort(404)
    from .campaign import checkpoint_id
    c = pack["campaign"]; visible = visible_missions(pack)
    cp = c.get("storyCheckpoint") or {}
    checkpoint = {"after": cp["after"], "title": cp.get("title", ""), "text": cp.get("text", "")} if checkpoint_id(pack) and cp.get("after") in visible else None
    return jsonify({"id": c["id"], "title": c.get("title", "Christmas Hunt"), "missions": visible, "checkpoint": checkpoint,
                    "scope": "all" if len(visible) == len(pack["missions"]) else "story",
                    "start": {"name": pack["geography"]["stops"][c["startStop"]]["name"], "node": pack["geography"]["stops"][c["startStop"]]["node"]},
                    "characters": c.get("characters", {}), "audio": c.get("audio") or {}, "complete": bool(c.get("complete", False)),
                    "unlocks": c.get("unlocks", {}), "localOrigin":pack['graph'].get('origin',[0,0]), "version": 1, "build": build_id(),
                    # Director only (CH-13): stop names for the Cruise panel, so it need not load every mission to label its lists.
                    **({"titles": {m["id"]: m.get("title", "") for m in pack["missions"] if m["id"] in visible}} if director_authorized() else {})})


@bp.get("/api/christmas/mission")
def mission():
    from .campaign import public_mission
    data, graph, _, pack = active_scope()
    if pack is not None:
        if data is None:
            abort(400, "A mission id is required.")
        return jsonify({**public_mission(pack, data, visible_missions(pack)), "roadsideEvents": projected_events(data.get("roadsideEvents", []), graph)})
    return jsonify({"id": data["id"], "title": data["title"], "clue": data["clue"],
                    "start": data["start"], "arrivalNode": data["destination"]["node"],
                    "arrivalPoint": data["destination"].get("worldPoint", graph["nodes"][data["destination"]["node"]]),
                    "arrivalTolerance": data["arrivalTolerance"], "hint": data.get("hint", ""),
                    "graphVersion": data.get("graphVersion", 1),
                    "drivingDefaults": data.get("drivingDefaults", {}), "missionNumber": data.get("missionNumber", 1), "campaignId": data.get("campaignId", "christmas-2026"),
                    "transmission": data.get("transmission", {}),
                    "roadsideEvents": projected_events(data.get("roadsideEvents", []), graph)})


@bp.get('/api/christmas/discovery')
def discovery():
    from .campaign import future_hidden
    from .discovery import public_locations
    mission, graph, directory, pack = active_scope()
    if pack is not None and mission is None:
        abort(400, "A mission id is required.")
    try:
        data = json.loads((directory/'discovery.json').read_text(encoding='utf-8'))
    except (FileNotFoundError, json.JSONDecodeError):
        data = {}
    hidden = future_hidden(pack, mission) if pack is not None else []
    return jsonify({"schemaVersion":1, "locations":public_locations(data.get('locations', []), mission, graph, hidden)})


def projected_events(events, graph):
    result = []
    for event in events:
        item = dict(event)
        if isinstance(item.get("center"), dict) and {"lat", "lng"} <= item["center"].keys():
            lat, lon = graph["origin"]
            item["center"] = [(item["center"]["lng"]-lon)*111320*math.cos(math.radians(lat)),
                              -(item["center"]["lat"]-lat)*111320]
        result.append(item)
    return result


@bp.get('/api/christmas/media/<path:filename>')
def private_media(filename):
    from .media import fetch_remote
    _, directory = campaign_pack()
    local = (directory/"media"/filename)
    if not local.is_file():
        remote = fetch_remote(directory, filename)
        if remote is not None:
            return send_file(remote)
    return send_from_directory(directory/"media", filename)


@bp.get('/api/christmas/aerial/<int(signed=True):x>/<int(signed=True):z>.jpg')
def aerial_tile(x, z):
    from .aerial import cached_tile
    _, graph, directory, _ = active_scope()
    try:
        path = cached_tile(directory, graph, x, z, span=request.args.get('span', 512, type=int))
        response=send_file(path, mimetype='image/jpeg')
        source=path.with_suffix('.source')
        response.headers['X-Imagery-Source']=source.read_text(encoding='ascii') if source.exists() else 'USGS NAIP Plus'
        return response
    except Exception as error:
        response=jsonify({"error": "Aerial imagery unavailable; aligned roads remain available."})
        response.status_code=503
        response.headers['Retry-After']='3'
        response.headers['X-Imagery-Error']=type(error).__name__
        return response


@bp.get("/api/christmas/water")
def water():
    """Public OpenStreetMap water (rivers, lakes) projected into the road graph's metres. Empty when not provisioned."""
    _, graph, directory, _ = active_scope()
    if 'water' in graph:return jsonify(graph['water'])
    try:
        return jsonify(json.loads((directory / "water.json").read_text(encoding="utf-8")))
    except (FileNotFoundError, json.JSONDecodeError):
        return jsonify({"schemaVersion": 1, "lines": [], "areas": [],"available":False})


@bp.post("/api/christmas/scan")
def navigation_scan():
    """One directional scan: a short anonymous trail toward the current stop. Charges are tracked by the client."""
    from .scan import scan
    mission, graph, _, pack = active_scope()
    if pack is None or mission is None:
        abort(400, "A campaign mission is required.")
    body = request.get_json(silent=True) or {}
    point = body.get("point")
    if not (isinstance(point, list) and len(point) == 2 and all(isinstance(v, (int, float)) and math.isfinite(v) for v in point)):
        abort(400, "A position is required.")
    realistic = body.get("mode") == "realistic"
    result = scan(graph if realistic else arcade_graph(graph), mission["destination"]["node"], point,
                  scale_from=mission["start"]["node"], realistic=realistic)
    if result is None:
        return jsonify({"error": "No clear direction from here. Try again from a road."}), 422
    return jsonify(result)


@bp.get("/api/christmas/roads")
def roads():
    _, graph, _, _ = active_scope()
    # No home address, input geocode, destination name or coordinates in labels.
    response=jsonify({**{k: graph[k] for k in ("schemaVersion", "nodes", "edges", "restrictions", "buildings", "source", "license", "attributionUrl")},'graphKey':graph.get('graphKey','local'),'origin':graph.get('origin',[0,0])})
    if 'gzip' in request.headers.get('Accept-Encoding',''):
        import gzip
        response.set_data(gzip.compress(response.get_data(),compresslevel=4));response.headers['Content-Encoding']='gzip';response.headers['Vary']='Accept-Encoding'
    return response


REVERSE_SUFFIX = "~rv"
_arcade_cache = {}


def arcade_graph(graph):
    """Mirror of static/christmas/arcade-graph.js: add a flagged reverse edge to every one-way edge.

    The original directed data is untouched; arcade driving only reuses existing connected geometry."""
    cached = _arcade_cache.get(id(graph))
    if cached and cached[0] is graph:
        return cached[1]
    have = {(e["from"], e["to"], e["wayId"]) for e in graph["edges"]}
    added = []
    for e in graph["edges"]:
        if (e["to"], e["from"], e["wayId"]) in have:
            continue
        added.append({**e, "id": e["id"] + REVERSE_SUFFIX, "from": e["to"], "to": e["from"], "points": list(reversed(e["points"])),
                      "oneway": False, "synthetic": True, "original": e["id"]})
    result = {**graph, "edges": graph["edges"] + added, "arcade": True,
              "restrictions": [r for r in graph["restrictions"] if r.get("type") != "no_u_turn"]}
    if len(_arcade_cache) >= 1:
        _arcade_cache.clear()
    _arcade_cache[id(graph)] = (graph, result)
    return result


def permitted_turn(incoming, outgoing, restrictions):
    if incoming is None or incoming.get("synthetic") or outgoing.get("synthetic"):
        return True
    for rule in restrictions:
        if rule.get("active") is False:
            continue
        if rule["via"] != outgoing["from"] or rule["fromWay"] != incoming["wayId"]:
            continue
        same_target = rule["toWay"] == outgoing["wayId"]
        is_uturn = incoming["from"] == outgoing["to"]
        if rule["type"] == "no_u_turn" and same_target and is_uturn:
            return False
        if rule["type"].startswith("only_") and not same_target:
            return False
        if rule["type"].startswith("no_") and rule["type"] != "no_u_turn" and same_target:
            return False
    return True


def validate_journey(mission, graph, path):
    if not isinstance(path, list) or not path or len(path) > 20000:
        return False
    edges = {edge["id"]: edge for edge in graph["edges"]}
    node, previous = mission["start"]["node"], None
    for edge_id in path:
        edge = edges.get(edge_id) if isinstance(edge_id, str) else None
        if not edge or edge["from"] != node or not permitted_turn(previous, edge, graph["restrictions"]):
            return False
        node, previous = edge["to"], edge
    return node == mission["destination"]["node"]


def validate_fragments(mission, graph, journey):
    if not isinstance(journey, list) or not journey or len(journey)>20000:
        return False
    edges = {e['id']: e for e in graph['edges']}
    previous, end = None, 0
    rescues=0
    for fragment in journey:
        if not isinstance(fragment, dict):
            return False
        if fragment.get('type')=='rescue':
            if mission.get('rescueAvailable') is False:return False
            from .rescue import rescue_proof
            proof=rescue_proof(fragment,edges,previous,end,mission['start']['node'],graph,mission.get('rescueWater',{}))
            rescues+=1
            if not proof or rescues>3:return False
            previous,end,_=proof
            continue
        edge = edges.get(fragment.get('edgeId')) if isinstance(fragment.get('edgeId'), str) else None
        a, b = fragment.get('start'), fragment.get('end')
        if not edge or any(type(n) not in (int, float) or not math.isfinite(n) for n in (a,b)):
            return False
        if a < 0 or b < a or b > edge['length']+.01:
            return False
        if previous is None:
            if edge['from'] != mission['start']['node'] or a>.02:
                return False
        else:
            same = edge['id']==previous['id'] and abs(a-end)<.02
            join = end>=previous['length']-.02 and a<.02 and previous['to']==edge['from'] and permitted_turn(previous,edge,graph['restrictions'])
            reverse = edge['from']==previous['to'] and edge['to']==previous['from'] and edge['wayId']==previous['wayId'] and abs(a+end-edge['length'])<.05
            if not (same or join or reverse):
                return False
        previous, end = edge, b
    if end>=previous['length']-.02 and previous['to']==mission['destination']['node']:return True
    if not mission.get('arrivalAccessEnabled'):return False
    from .arrival import within_access
    return (rescues>0 or sum(f['end']-f['start'] for f in journey if f.get('type')!='rescue')>1) and within_access(mission,graph,previous,end)


@bp.post("/api/christmas/complete")
def complete():
    from .campaign import arrival_payload
    mission, graph, directory, pack = active_scope()
    body = request.get_json(silent=True) or {}
    if pack is not None and mission is None:
        abort(400, "A mission id is required.")
    if isinstance(body, dict) and body.get("mode") == "arcade":
        graph = arcade_graph(graph)    # reversals on one-way roads are valid in Arcade driving
    try:
        water=graph.get('water') or json.loads((directory/'water.json').read_text(encoding='utf-8'))
    except (FileNotFoundError,json.JSONDecodeError):water=None
    mission={**mission,'rescueWater':water or {},'rescueAvailable':water is not None}
    if not isinstance(body, dict) or not (validate_fragments(mission, graph, body.get("journey")) if 'journey' in body else validate_journey(mission, graph, body.get("path"))):
        return jsonify({"error": "Drive along the connected roads to reach the destination."}), 400
    if pack is not None:
        return jsonify(arrival_payload(pack, mission, visible_missions(pack)))
    return jsonify({"destinationName": mission["destination"]["name"],
                    "memory": mission["memoryReveal"], "reward": mission["reward"],
                    "nextMission": mission.get("nextMission")})
