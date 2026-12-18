"""CH-05A: campaign packs, sequential missions, story content and the multi-stop road builder.

Uses a tiny synthetic pack in tmp_path, so no private files (or network) are needed.
"""
import json

import pytest

from christmas.campaign import (CampaignError, arrival_payload, campaign_directory, future_hidden, load_campaign,
                                mission_by_id, public_mission, resolve_scene)
from christmas.roads import build_network


def edge(i, a, b, nodes, way, kind="residential"):
    pts = [nodes[a], nodes[b]]
    length = ((pts[1][0]-pts[0][0])**2 + (pts[1][1]-pts[0][1])**2) ** .5
    base = {"wayId": way, "name": way, "kind": kind, "length": length, "maxspeed": None, "oneway": False}
    return [{**base, "id": f"{way}:{a}:{b}", "from": a, "to": b, "points": pts},
            {**base, "id": f"{way}:{b}:{a}", "from": b, "to": a, "points": pts[::-1]}]


def make_pack(root, final_complete=False):
    nodes = {"A": [0, 0], "B": [100, 0], "C": [200, 0], "D": [200, -100], "E": [0, -100]}
    edges = []
    for i, (a, b) in enumerate([("A", "B"), ("B", "C"), ("C", "D"), ("D", "E"), ("E", "A")]):
        edges += edge(i, a, b, nodes, f"w{i}")
    graph = {"schemaVersion": 1, "origin": [28.9, -81.3], "nodes": nodes, "edges": edges, "restrictions": [], "buildings": [],
             "source": "t", "license": "t", "attributionUrl": "x"}
    pack = root / "campaigns" / "demo"
    (pack / "missions").mkdir(parents=True)
    (pack / "graph.json").write_text(json.dumps(graph))
    stops = {k: {"id": k, "name": name, "node": node, "worldPoint": nodes[node], "road": "w0", "status": status,
                 "source": "https://example.com/" + k}
             for k, name, node, status in [("home", "Start Gym", "A", "verified"), ("s1", "First Cafe", "C", "verified"),
                                           ("s2", "Second Shop", "D", "provisional-ambiguous")]}
    (pack / "geography.json").write_text(json.dumps({"stops": stops}))
    (pack / "campaign.json").write_text(json.dumps({
        "id": "demo", "title": "Demo", "startStop": "home", "missions": ["M-1", "M-2"], "complete": final_complete,
        "characters": {"a": {"name": "Ann", "glyph": "A"}, "b": {"name": "Bo"}}}))
    (pack / "missions" / "M-1.json").write_text(json.dumps({
        "id": "M-1", "stop": "s1", "title": "One", "clue": {"text": "Clue one", "image": {"src": "/api/christmas/media/c.png"}},
        "hint": {"text": "Hint one"}, "arrivalMessage": "Arrived one", "reward": "R1",
        "scenes": {"opening": {"lines": [{"speaker": "a", "kind": "thought", "text": "Hello"}]},
                   "arrival": {"lines": [{"speaker": "a", "text": "ARRIVAL-SECRET"}]},
                   "afterReveal": {"lines": [{"speaker": "b", "kind": "phone", "text": "Call"}]}},
        "reveal": {"type": "image", "src": "/api/christmas/media/missing.png", "placeholder": True}}))
    (pack / "missions" / "M-2.json").write_text(json.dumps({
        "id": "M-2", "stop": "s2", "title": "Two", "clue": "Clue two", "scenes": {"opening": {"lines": [{"text": "Two"}]}}}))
    (pack / "discovery.json").write_text(json.dumps({"locations": [
        {"id": "p", "name": "Public Park", "kind": "park", "lat": 28.9, "lng": -81.3, "source": "https://e.com", "coordinateSource": "https://o.org/1"},
        {"id": "dup", "name": "Second Shop", "kind": "retail", "lat": 28.9, "lng": -81.3, "source": "https://e.com", "coordinateSource": "https://o.org/2"}]}))
    return pack, graph


def test_missions_chain_from_previous_destination_and_hide_nothing_structural(tmp_path):
    pack_dir, graph = make_pack(tmp_path)
    pack = load_campaign(pack_dir)
    first, second = pack["missions"]
    assert first["start"]["node"] == "A" and first["destination"]["node"] == "C"
    assert second["start"]["node"] == "C" and second["destination"]["node"] == "D"
    assert first["nextMission"] == "M-2" and second["nextMission"] is None
    assert second["destination"]["status"] == "provisional-ambiguous"
    assert second["hint"] == "" and first["hint"] == "Hint one"          # hint optional, string or object
    assert pack["campaign"]["id"] == "demo" and mission_by_id(pack, "M-2") is second


def test_arrival_story_is_not_sent_before_a_validated_arrival(tmp_path):
    pack_dir, _ = make_pack(tmp_path)
    pack = load_campaign(pack_dir)
    visible = json.dumps(public_mission(pack, pack["missions"][0]))
    assert "ARRIVAL-SECRET" not in visible and "Call" not in visible and "First Cafe" not in visible
    assert "Hello" in visible and "Clue one" in visible
    payload = arrival_payload(pack, pack["missions"][0])
    assert payload["arrival"]["lines"][0]["text"] == "ARRIVAL-SECRET" and payload["destinationName"] == "First Cafe"
    assert payload["nextMission"] == "M-2" and payload["destination"]["node"] == "C" and not payload["campaignComplete"]


def test_campaign_complete_flag_only_when_the_pack_declares_the_finale(tmp_path):
    pack_dir, _ = make_pack(tmp_path)
    assert arrival_payload(load_campaign(pack_dir), load_campaign(pack_dir)["missions"][1])["campaignComplete"] is False
    pack_dir, _ = make_pack(tmp_path / "x", final_complete=True)
    pack = load_campaign(pack_dir)
    assert arrival_payload(pack, pack["missions"][1])["campaignComplete"] is True


def test_scene_flow_overrides_and_missing_scenes_are_optional(tmp_path):
    pack_dir, _ = make_pack(tmp_path)
    mission = load_campaign(pack_dir)["missions"][0]
    assert resolve_scene(mission, "opening")["lines"][0]["text"] == "Hello"
    assert resolve_scene(mission, "transition") is None            # optional content never blocks
    mission["flow"] = {"opening": "arrival"}
    assert resolve_scene(mission, "opening")["lines"][0]["text"] == "ARRIVAL-SECRET"


def test_discovery_never_previews_later_destinations_or_the_active_one(tmp_path):
    from christmas.discovery import public_locations
    pack_dir, graph = make_pack(tmp_path)
    pack = load_campaign(pack_dir)
    mission = pack["missions"][0]
    assert [h["name"] for h in future_hidden(pack, mission)] == ["Second Shop"]
    places = json.loads((pack_dir / "discovery.json").read_text())["locations"]
    shown = public_locations(places, mission, graph, future_hidden(pack, mission))
    assert [p["name"] for p in shown] == ["Public Park"]
    # Without the campaign hiding rule the later destination would have been previewed.
    assert "Second Shop" in [p["name"] for p in public_locations(places, mission, graph)]


def test_bad_campaign_ids_and_unknown_stops_are_rejected(tmp_path):
    for bad in ["../x", "a/b", "", "a b", None, "x" * 80]:
        with pytest.raises(CampaignError):
            campaign_directory(tmp_path, bad)
    pack_dir, _ = make_pack(tmp_path)
    mission = json.loads((pack_dir / "missions" / "M-2.json").read_text())
    mission["stop"] = "nowhere"
    (pack_dir / "missions" / "M-2.json").write_text(json.dumps(mission))
    with pytest.raises(CampaignError):
        load_campaign(pack_dir)


@pytest.fixture
def client(tmp_path):
    from app import app
    from christmas.web import _read_campaign, _read_data
    make_pack(tmp_path)
    previous = app.config.copy()
    app.config.update(CHRISTMAS_HUNT_LOCAL=True, CHRISTMAS_PRIVATE_DIR=str(tmp_path))
    _read_campaign.cache_clear(); _read_data.cache_clear()
    with app.test_client() as c:
        yield c
    app.config.clear(); app.config.update(previous); _read_campaign.cache_clear(); _read_data.cache_clear()


def test_campaign_api_sequence_and_server_side_arrival_validation(client):
    index = client.get("/api/christmas/campaign?campaign=demo").json
    assert index["missions"] == ["M-1", "M-2"] and "clue" not in json.dumps(index) and index["characters"]["a"]["name"] == "Ann"
    assert client.get("/api/christmas/mission?campaign=demo").status_code == 400
    assert client.get("/api/christmas/mission?campaign=demo&mission=nope").status_code == 404
    m1 = client.get("/api/christmas/mission?campaign=demo&mission=M-1").json
    assert m1["start"]["node"] == "A" and m1["arrivalNode"] == "C" and m1["clueContent"]["image"]["src"].endswith("c.png")
    graph = client.get("/api/christmas/roads?campaign=demo").json
    ids = {(e["from"], e["to"]): e["id"] for e in graph["edges"]}
    wrong = client.post("/api/christmas/complete?campaign=demo&mission=M-1", json={"path": [ids["A", "B"]]})
    assert wrong.status_code == 400
    hop = client.post("/api/christmas/complete?campaign=demo&mission=M-1", json={"path": [ids["A", "B"], ids["B", "C"]]})
    assert hop.status_code == 200 and hop.json["destinationName"] == "First Cafe" and hop.json["nextMission"] == "M-2"
    skipped = client.post("/api/christmas/complete?campaign=demo&mission=M-2", json={"path": [ids["A", "B"], ids["B", "C"], ids["C", "D"]]})
    assert skipped.status_code == 400                      # Mission 2 starts at mission 1's destination, not the campaign start
    second = client.post("/api/christmas/complete?campaign=demo&mission=M-2", json={"path": [ids["C", "D"]]})
    assert second.status_code == 200 and second.json["nextMission"] is None


def test_campaign_endpoints_stay_private_and_isolated_from_the_legacy_scenario(client):
    assert client.get("/api/christmas/campaign?campaign=../etc").status_code in (404, 503)
    assert client.get("/api/christmas/campaign?campaign=demo", environ_base={"REMOTE_ADDR": "192.0.2.5"}).status_code == 404
    assert client.get("/api/christmas/mission").status_code == 503      # no legacy mission.json in this private dir
    disc = client.get("/api/christmas/discovery?campaign=demo&mission=M-1").json["locations"]
    assert "Second Shop" not in [d["name"] for d in disc]


def test_media_is_served_from_the_campaign_folder_only(client, tmp_path):
    media = tmp_path / "campaigns" / "demo" / "media"
    media.mkdir()
    (media / "c.png").write_bytes(b"\x89PNG")
    assert client.get("/api/christmas/media/c.png?campaign=demo").status_code == 200
    assert client.get("/api/christmas/media/missing.png?campaign=demo").status_code == 404
    assert client.get("/api/christmas/media/..%2f..%2fcampaign.json?campaign=demo").status_code == 404


OSM = """<osm>
 <node id="1" lat="0" lon="0"/><node id="2" lat="0" lon="0.001"/><node id="3" lat="0" lon="0.002"/>
 <node id="4" lat="0.0004" lon="0.0012"/><node id="5" lat="0.0004" lon="0.0018"/><node id="6" lat="0.001" lon="0.0"/>
 <node id="7" lat="0.002" lon="0.003"/><node id="8" lat="0.002" lon="0.0035"/><node id="9" lat="-0.0002" lon="0.0015"/>
 <way id="10"><nd ref="1"/><nd ref="2"/><nd ref="3"/><tag k="highway" v="residential"/><tag k="name" v="Main St"/></way>
 <way id="11"><nd ref="2"/><nd ref="4"/><tag k="highway" v="service"/></way>
 <way id="12"><nd ref="4"/><nd ref="5"/><nd ref="3"/><tag k="highway" v="service"/><tag k="oneway" v="yes"/></way>
 <way id="13"><nd ref="1"/><nd ref="6"/><tag k="highway" v="residential"/><tag k="oneway" v="yes"/></way>
 <way id="14"><nd ref="7"/><nd ref="8"/><tag k="highway" v="residential"/></way>
 <way id="15"><nd ref="9"/><nd ref="2"/><tag k="highway" v="motorway"/><tag k="oneway" v="yes"/></way>
</osm>"""


def test_multi_stop_network_keeps_only_the_mutually_reachable_core(tmp_path):
    path = tmp_path / "r.osm"
    path.write_text(OSM)
    graph, points = build_network(path, [0, 0], {"gym": {"lat": 0.00002, "lng": 0.0}, "cafe": {"lat": 0.00035, "lng": 0.0015}},
                                  service_radius=500, building_radius=100)
    ways = {e["wayId"] for e in graph["edges"]}
    assert "14" not in ways               # disconnected island never joins the network
    assert "13" not in ways               # one-way dead end is outside the strongly connected core
    assert {"10", "11"} <= ways
    assert graph["snaps"]["gym"]["node"] != graph["snaps"]["cafe"]["node"]
    assert all(s["kind"] not in {"motorway", "trunk"} for s in graph["snaps"].values())
    # Every stop can reach every other stop along directed edges.
    from collections import defaultdict, deque
    out = defaultdict(list)
    for e in graph["edges"]:
        out[e["from"]].append(e["to"])
    for a in graph["snaps"].values():
        seen, queue = {a["node"]}, deque([a["node"]])
        while queue:
            for nxt in out[queue.popleft()]:
                if nxt not in seen:
                    seen.add(nxt); queue.append(nxt)
        assert all(b["node"] in seen for b in graph["snaps"].values())


def test_multi_stop_network_refuses_a_stop_without_a_nearby_drivable_lane(tmp_path):
    path = tmp_path / "r.osm"
    path.write_text(OSM)
    with pytest.raises(ValueError):
        build_network(path, [0, 0], {"far": {"lat": 0.05, "lng": 0.05}}, service_radius=500)


def test_service_lanes_far_from_every_stop_are_pruned(tmp_path):
    path = tmp_path / "r.osm"
    path.write_text(OSM)
    graph, _ = build_network(path, [0, 0], {"gym": {"lat": 0.0, "lng": 0.0}}, service_radius=20, building_radius=100)
    assert not any(e["kind"] == "service" for e in graph["edges"])


def test_campaign_content_and_private_files_are_git_ignored():
    import subprocess
    for path in [".private/campaigns/christmas-2026/missions/CH-05-01.json", ".private/campaigns/christmas-2026/graph.json"]:
        assert subprocess.run(["git", "check-ignore", "-q", path]).returncode == 0
