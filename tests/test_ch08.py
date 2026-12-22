"""CH-08: navigation scans (privacy + scale), the water overlay and extensible Discovery content fields."""
import json
import math

from christmas.discovery import public_locations
from christmas.scan import distance_field, scan, scale_name
from christmas.web import arcade_graph

from tests.test_ch05a import edge, make_pack
from tests.test_ch07 import make_app, one_way_graph


def long_graph(n=60, step=200):
    """A straight two-way road of n segments plus one dead-end spur: enough to test scale and the 45% cap."""
    nodes = {f"N{i}": [i * step, 0] for i in range(n + 1)}
    nodes["S"] = [step * min(10, n), 500]
    edges = []
    for i in range(n):
        edges += edge(i, f"N{i}", f"N{i+1}", nodes, f"w{i}", "primary")
    edges += edge(99, f"N{min(10, n)}", "S", nodes, "spur")
    return {"nodes": nodes, "edges": edges, "restrictions": []}


def test_scan_reveals_only_a_short_stretch_toward_the_goal():
    g = long_graph(); dest = "N60"
    r = scan(g, dest, [0, 5], scale_from="N0")
    total = distance_field(g, dest)["N0"]
    assert r and r["points"][0][0] < 10 and r["points"][-1][0] > r["points"][0][0]      # heads east toward N60
    assert all(abs(p[1]) < 1 for p in r["points"])                                         # never wanders onto the spur
    assert 250 <= r["length"] <= 0.45 * total and r["length"] < total / 2                  # never reveals most of the route
    assert set(r) == {"points", "length", "scale"}                                         # no node ids, destination or remaining distance
    assert r["points"][-1] != g["nodes"][dest]


def test_scan_length_adapts_to_the_scale_of_the_mission():
    local = scan(long_graph(8), "N8", [0, 0], scale_from="N0")         # 1.6 km
    regional = scan(long_graph(40), "N40", [0, 0], scale_from="N0")    # 8 km
    interstate = scan(long_graph(300, 200), "N300", [0, 0], scale_from="N0")  # 60 km
    assert local["scale"] == "local" and regional["scale"] == "regional" and interstate["scale"] == "long"
    assert local["length"] < regional["length"] < interstate["length"] <= 5000
    assert 250 <= local["length"]
    assert scale_name(100) == "local" and scale_name(5000) == "regional" and scale_name(40000) == "long"


def test_scan_near_the_goal_is_even_shorter_and_off_road_points_fail():
    g = long_graph(); near = scan(g, "N60", [11700, 0], scale_from="N0")
    assert near and near["length"] <= 0.45 * 300 + 1                                        # 300 m left -> at most ~135 m
    assert scan(g, "N60", [0, 5000]) is None                                                # nowhere near a road


def test_scan_respects_one_way_streets_in_realistic_mode_and_ignores_them_in_arcade():
    g = one_way_graph()                                                                      # A->B->C->D, all one-way
    arcade = arcade_graph(g)
    back = scan(arcade, "A", [190, 0], scale_from="D", realistic=False)                     # toward A means against the one-way flow
    assert back and back["points"][-1][0] < back["points"][0][0]
    assert scan(g, "A", [190, 0], realistic=True) is None                                   # realistic: no legal way back to A


def make_campaign(tmp_path):
    make_pack(tmp_path)
    return make_app(tmp_path, CHRISTMAS_HUNT_LOCAL=True, CHRISTMAS_PRIVATE_DIR=str(tmp_path))


def test_scan_endpoint_returns_an_anonymous_trail_and_validates_input(tmp_path):
    c = make_campaign(tmp_path).test_client(); q = "?campaign=demo&mission=M-1"
    r = c.post("/api/christmas/scan" + q, json={"point": [10, 3], "mode": "arcade"})
    assert r.status_code == 200 and set(r.json) == {"points", "length", "scale"}
    text = json.dumps(r.json)
    for secret in ("First Cafe", "s1", "worldPoint", "node", "\"C\""):
        assert secret not in text
    assert c.post("/api/christmas/scan" + q, json={"point": "bad"}).status_code == 400
    assert c.post("/api/christmas/scan" + q, json={"point": [None, 1]}).status_code == 400
    assert c.post("/api/christmas/scan" + q, json={"point": [10 ** 9, 10 ** 9]}).status_code == 422
    assert c.post("/api/christmas/scan?campaign=demo", json={"point": [1, 1]}).status_code == 400   # needs a mission
    assert c.get("/api/christmas/scan" + q).status_code == 405


def test_scan_endpoint_is_closed_without_authorisation(tmp_path):
    app = make_app(tmp_path, CHRISTMAS_PRIVATE_DIR=str(tmp_path))                                   # neither local nor preview
    assert app.test_client().post("/api/christmas/scan?campaign=demo&mission=M-1", json={"point": [1, 1]}).status_code == 404
    assert app.test_client().get("/api/christmas/water?campaign=demo").status_code == 404


def test_water_endpoint_serves_the_overlay_or_an_empty_set(tmp_path):
    app = make_campaign(tmp_path); c = app.test_client()
    assert c.get("/api/christmas/water?campaign=demo").json == {"schemaVersion": 1, "lines": [], "areas": [],"available":False}
    (tmp_path / "campaigns" / "demo" / "water.json").write_text(json.dumps({"schemaVersion": 1, "lines": [[0, 0, 50, 50]], "areas": []}))
    assert c.get("/api/christmas/water?campaign=demo").json["lines"] == [[0, 0, 50, 50]]


def test_discovery_passes_through_extensible_content_fields_but_still_hides_the_goal():
    graph = {"origin": [28.9, -81.3], "nodes": {"A": [0, 0], "B": [500, 0], "C": [900, 0]}}
    mission = {"destination": {"name": "Goal", "node": "C", "worldPoint": [900, 0]}, "arrivalTolerance": 35}
    lat = lambda z: 28.9 - z / 111320
    lng = lambda x: -81.3 + x / (111320 * math.cos(math.radians(28.9)))
    base = {"source": "https://example.com", "coordinateSource": "t"}
    items = [{**base, "id": "a", "name": "Illustrated Cafe", "kind": "restaurant", "lat": lat(0), "lng": lng(300), "icon": "heart", "color": "#ff00aa",
              "illustration": "/api/christmas/media/places/cafe.png", "animation": "pulse", "collectible": {"id": "c1", "title": "Cafe stamp"},
              "memoryEvent": {"radius": 60, "scene": {"lines": []}}, "secretNote": "do not pass"},
             {**base, "id": "g", "name": "Goal", "kind": "gym", "lat": lat(0), "lng": lng(900)}]
    result = public_locations(items, mission, graph)
    assert [r["id"] for r in result] == ["a"]
    a = result[0]
    assert a["icon"] == "heart" and a["animation"] == "pulse" and a["collectible"]["id"] == "c1" and a["memoryEvent"]["radius"] == 60
    assert "secretNote" not in a
