"""CH-07: arcade validation on the server, Director Mode isolation, scene media sources, content overlay packs."""
import base64, io, json, tarfile

import pytest
from flask import Flask
from werkzeug.security import generate_password_hash

from christmas import media, pack
from christmas.web import arcade_graph, bp, permitted_turn, validate_fragments, validate_journey

from tests.test_ch05a import edge, make_pack  # synthetic graph helpers

KEY = "k" * 40


def one_way_graph():
    nodes = {"A": [0, 0], "B": [100, 0], "C": [200, 0], "D": [200, 100]}
    one = lambda a, b, way: [{"id": f"{way}:{a}:{b}", "wayId": way, "name": way, "kind": "residential", "oneway": True, "maxspeed": None,
                              "from": a, "to": b, "points": [nodes[a], nodes[b]],
                              "length": ((nodes[b][0]-nodes[a][0])**2 + (nodes[b][1]-nodes[a][1])**2) ** .5}]
    edges = one("A", "B", "w1") + one("B", "C", "w2") + one("C", "D", "w3")
    return {"nodes": nodes, "edges": edges, "restrictions": [{"type": "no_u_turn", "via": "B", "fromWay": "w1", "toWay": "w1"}]}


def test_arcade_graph_mirrors_the_client_rule():
    g = one_way_graph(); a = arcade_graph(g)
    assert len(a["edges"]) == 6 and all(e.get("synthetic") for e in a["edges"][3:])
    assert {e["id"] for e in a["edges"][3:]} == {"w1:A:B~rv", "w2:B:C~rv", "w3:C:D~rv"}
    assert g["edges"][0].get("synthetic") is None and len(g["edges"]) == 3 and g["restrictions"]       # original untouched
    assert a["restrictions"] == [] and arcade_graph(g) is a                                        # cached, no U-turn rule
    two_way = {"nodes": g["nodes"], "edges": g["edges"] + [{**e, "id": e["id"] + "r", "from": e["to"], "to": e["from"], "points": e["points"][::-1]} for e in g["edges"]], "restrictions": []}
    assert len(arcade_graph(two_way)["edges"]) == len(two_way["edges"])                             # two-way roads gain nothing
    assert permitted_turn(g["edges"][0], a["edges"][3], g["restrictions"]) is True


def test_server_accepts_one_way_reversal_only_for_arcade_mode():
    g = one_way_graph(); mission = {"start": {"node": "C"}, "destination": {"node": "A"}}
    a = arcade_graph(g); back = ["w2:B:C~rv", "w1:A:B~rv"]
    assert not validate_journey(mission, g, back)
    assert validate_journey(mission, a, back)
    frag = lambda eid, s, e: {"edgeId": eid, "start": s, "end": e}
    # drive B->C halfway... then turn around mid-edge on a one-way segment
    m2 = {"start": {"node": "B"}, "destination": {"node": "B"}}
    assert validate_fragments({"start": {"node": "B"}, "destination": {"node": "B"}}, a, [frag("w2:B:C", 0, 40), frag("w2:B:C~rv", 60, 100)])
    assert not validate_fragments(m2, g, [frag("w2:B:C", 0, 40), frag("w2:B:C~rv", 60, 100)])


def make_app(tmp_path, **config):
    import christmas.web as web
    web._attempts.update(failures=0, locked_until=0.0)
    app = Flask(__name__, root_path=str(__import__("pathlib").Path(__file__).resolve().parents[1]))
    app.config.update(config); app.register_blueprint(bp)
    return app


PLAYER, DIRECTOR = "player pass", "director pass"


def prod(tmp_path, director=True):
    return make_app(tmp_path, CHRISTMAS_PREVIEW_HASH=generate_password_hash(PLAYER), CHRISTMAS_SECRET_KEY=KEY, CHRISTMAS_PRIVATE_DIR=str(tmp_path),
                    CHRISTMAS_DIRECTOR_HASH=generate_password_hash(DIRECTOR) if director else "")


def test_director_routes_do_not_exist_without_a_director_password(tmp_path):
    c = prod(tmp_path, director=False).test_client()
    c.post("/christmas/login", data={"password": PLAYER})
    for url in ("/christmas/director", "/christmas/director/login", "/christmas/director/director.js"):
        assert c.get(url).status_code == 404, url
    assert c.post("/christmas/director/report", json={}).status_code == 404


def test_a_player_session_never_grants_director_access(tmp_path):
    c = prod(tmp_path).test_client()
    assert c.get("/christmas/director").status_code == 303 and "director/login" in c.get("/christmas/director").headers["Location"]
    assert c.get("/christmas/director/director.js").status_code == 404
    c.post("/christmas/login", data={"password": PLAYER})
    assert c.get("/christmas").status_code == 200
    assert c.get("/christmas/director").status_code == 303                       # still no director access
    assert c.get("/christmas/director/director.js").status_code == 404
    assert c.post("/christmas/director/report", json={"x": 1}).status_code == 404
    bad = c.post("/christmas/director/login", data={"password": PLAYER}); assert bad.status_code == 401   # player password is not the director's


def test_director_login_unlocks_the_harness_and_game_apis(tmp_path):
    c = prod(tmp_path).test_client()
    ok = c.post("/christmas/director/login", data={"password": DIRECTOR}, headers={"X-Forwarded-Proto": "https"})
    assert ok.status_code == 303 and "HttpOnly" in ok.headers["Set-Cookie"] and "SameSite=Strict" in ok.headers["Set-Cookie"]
    page = c.get("/christmas/director"); html = page.get_data(as_text=True)
    assert page.status_code == 200 and "CHRISTMAS_DIRECTOR=true" in html and "DIRECTOR" in html
    assert c.get("/christmas/director/director.js").status_code == 200
    assert c.get("/static/christmas/game.js").status_code == 200              # the harness can load the game itself
    assert c.get("/christmas/director", environ_overrides={}, headers={"Origin": "https://x.example"}).status_code == 200
    assert c.post("/christmas/director/report", json={"a": 1}, headers={"Origin": "https://evil.example"}).status_code == 403
    r = c.post("/christmas/director/report", json={"results": []}); assert r.status_code == 200 and r.json["saved"].startswith("report-")


def test_player_page_never_ships_the_director_hooks(tmp_path):
    c = prod(tmp_path).test_client(); c.post("/christmas/login", data={"password": PLAYER})
    html = c.get("/christmas").get_data(as_text=True)
    assert "CHRISTMAS_DIRECTOR" not in html and "director.js" not in html


def test_unconfigured_server_is_closed(tmp_path):
    c = make_app(tmp_path).test_client()
    for url in ("/christmas/director", "/christmas/director/login", "/christmas/director/director.js"):
        assert c.get(url, environ_overrides={"REMOTE_ADDR": "8.8.8.8"}).status_code == 404


def test_local_mode_director_is_loopback_only(tmp_path):
    c = make_app(tmp_path, CHRISTMAS_HUNT_LOCAL=True).test_client()
    assert c.get("/christmas/director", base_url="http://localhost").status_code == 200
    assert c.get("/christmas/director", base_url="http://example.com").status_code == 404


# ---- media sources and the content overlay -------------------------------------------------
def test_remote_media_needs_https_config_and_safe_names(tmp_path, monkeypatch):
    monkeypatch.delenv("CHRISTMAS_MEDIA_BASE_URL", raising=False)
    assert media.fetch_remote(tmp_path, "scene.jpg") is None
    monkeypatch.setenv("CHRISTMAS_MEDIA_BASE_URL", "http://insecure.example/x")
    assert media.fetch_remote(tmp_path, "scene.jpg") is None
    monkeypatch.setenv("CHRISTMAS_MEDIA_BASE_URL", "https://private.example/media")
    monkeypatch.setenv("CHRISTMAS_MEDIA_TOKEN", "tok123")
    seen = {}

    class Resp:
        def __init__(self, data): self.data = data
        def read(self, n=-1): return self.data[:n]
        def __enter__(self): return self
        def __exit__(self, *a): return False

    def opener(request, timeout=0):
        seen["url"] = request.full_url; seen["auth"] = request.get_header("Authorization"); return Resp(b"\xff\xd8\xff-fake-jpeg")
    for bad in ("../x.jpg", "a/../b.jpg", "x.exe", "/etc/passwd", "a b.jpg", ".hidden.jpg"):
        assert media.fetch_remote(tmp_path, bad, opener) is None, bad
    path = media.fetch_remote(tmp_path, "scenes/pf.jpg", opener)
    assert path and path.read_bytes().startswith(b"\xff\xd8") and seen["url"] == "https://private.example/media/scenes/pf.jpg" and seen["auth"] == "Bearer tok123"
    seen.clear(); assert media.fetch_remote(tmp_path, "scenes/pf.jpg", opener) == path and not seen          # cached
    assert media.fetch_remote(tmp_path, "big.jpg", lambda r, timeout=0: Resp(b"x" * (media.MAX_BYTES + 5))) is None


def test_media_endpoint_serves_pack_art_and_falls_back_to_remote(tmp_path, monkeypatch):
    from app import app
    from christmas.web import _read_campaign, _read_data
    make_pack(tmp_path)
    folder = tmp_path / "campaigns" / "demo" / "media" / "scenes"; folder.mkdir(parents=True)
    (folder / "pf.svg").write_text("<svg xmlns='http://www.w3.org/2000/svg'/>")
    previous = app.config.copy(); app.config.update(CHRISTMAS_HUNT_LOCAL=True, CHRISTMAS_PRIVATE_DIR=str(tmp_path)); _read_campaign.cache_clear(); _read_data.cache_clear()
    try:
        c = app.test_client()
        r = c.get("/api/christmas/media/scenes/pf.svg?campaign=demo"); assert r.status_code == 200 and "svg" in r.mimetype and r.headers["Cache-Control"] == "no-store"
        assert c.get("/api/christmas/media/scenes/missing.jpg?campaign=demo").status_code == 404
        assert c.get("/api/christmas/media/..%2f..%2fcampaign.json?campaign=demo").status_code in (404, 400)
    finally:
        app.config.clear(); app.config.update(previous); _read_campaign.cache_clear(); _read_data.cache_clear()


def archive(entries):
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as tar:
        for name, data in entries.items():
            info = tarfile.TarInfo(name); info.size = len(data); tar.addfile(info, io.BytesIO(data))
    return base64.b64encode(buffer.getvalue())


def test_content_overlay_replaces_core_files_and_adds_media(tmp_path, monkeypatch):
    core = tmp_path / "christmas-pack-1.b64"; over = tmp_path / "christmas-content-1.b64"
    core.write_bytes(archive({"christmas-2026/campaign.json": b'{"v":1}', "christmas-2026/graph.json": b"{}"}))
    over.write_bytes(archive({"christmas-2026/campaign.json": b'{"v":2}', "christmas-2026/media/scenes/a.svg": b"<svg/>"}))
    monkeypatch.setenv("CHRISTMAS_PACK_FILES", str(core)); monkeypatch.setenv("CHRISTMAS_CONTENT_FILES", str(over))
    monkeypatch.setenv("CHRISTMAS_PACK_DIR", str(tmp_path / "out"))
    root = pack.prepare()
    assert json.loads((root / "campaigns/christmas-2026/campaign.json").read_text()) == {"v": 2}
    assert (root / "campaigns/christmas-2026/graph.json").exists() and (root / "campaigns/christmas-2026/media/scenes/a.svg").exists()
    over.write_bytes(archive({"christmas-2026/campaign.json": b'{"v":3}'}))                      # changed overlay re-extracts
    assert json.loads((pack.prepare() / "campaigns/christmas-2026/campaign.json").read_text()) == {"v": 3}
    monkeypatch.delenv("CHRISTMAS_CONTENT_FILES")                                                  # no overlay: core only still works
    monkeypatch.setenv("CHRISTMAS_PACK_DIR", str(tmp_path / "out2"))
    assert json.loads((pack.prepare() / "campaigns/christmas-2026/campaign.json").read_text()) == {"v": 1}
