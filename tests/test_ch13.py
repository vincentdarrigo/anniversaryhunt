"""CH-13: the story checkpoint, the Director-only full route, and stop cartoons.

Synthetic pack only (built by the CH-05A fixture), so no private files are needed.
"""
import json

import pytest

from christmas.campaign import arrival_payload, load_campaign, public_mission, visible_ids
from tests.test_ch05a import make_pack


def with_checkpoint(pack_dir, after="M-1", cartoons=True):
    c = json.loads((pack_dir / "campaign.json").read_text())
    c["storyCheckpoint"] = {"after": after, "title": "To be continued", "text": "More soon."}
    (pack_dir / "campaign.json").write_text(json.dumps(c))
    if cartoons:
        m = json.loads((pack_dir / "missions" / "M-1.json").read_text())
        m["cartoons"] = {"opening": {"src": "/api/christmas/media/cartoons/M-1-opening.json", "scene": "x", "title": "Begins", "replaces": ["opening"]},
                         "arrival": {"src": "/api/christmas/media/cartoons/M-1-arrival.json", "scene": "y", "title": "At the stop", "replaces": ["arrival", "afterReveal"]}}
        (pack_dir / "missions" / "M-1.json").write_text(json.dumps(m))
    return load_campaign(pack_dir)


def test_story_checkpoint_ends_the_players_route_and_keeps_later_stops(tmp_path):
    pack_dir, _ = make_pack(tmp_path)
    pack = with_checkpoint(pack_dir)
    assert visible_ids(pack) == ["M-1"] and visible_ids(pack, everything=True) == ["M-1", "M-2"]
    m1 = pack["missions"][0]
    assert public_mission(pack, m1, visible_ids(pack))["nextMission"] is None
    payload = arrival_payload(pack, m1, visible_ids(pack))
    assert payload["nextMission"] is None and payload["checkpoint"] == {"after": "M-1", "title": "To be continued", "text": "More soon."}
    assert not payload["campaignComplete"]
    # A Director following the whole route continues past the checkpoint; nothing is deleted.
    full = arrival_payload(pack, m1, visible_ids(pack, everything=True))
    assert full["nextMission"] == "M-2" and not full.get("checkpoint")


def test_without_a_checkpoint_every_mission_is_visible(tmp_path):
    pack_dir, _ = make_pack(tmp_path)
    pack = load_campaign(pack_dir)
    assert visible_ids(pack) == ["M-1", "M-2"]
    assert not arrival_payload(pack, pack["missions"][1], visible_ids(pack)).get("checkpoint")


def test_cartoon_references_are_media_links_and_arrival_cartoons_wait_for_arrival(tmp_path):
    pack_dir, _ = make_pack(tmp_path)
    pack = with_checkpoint(pack_dir)
    m1 = pack["missions"][0]
    public = public_mission(pack, m1, visible_ids(pack))
    assert public["openingCartoon"] == {"src": "/api/christmas/media/cartoons/M-1-opening.json", "title": "Begins", "replaces": ["opening"]}
    assert "M-1-arrival" not in json.dumps(public)            # the arrival cartoon is part of the arrival surprise
    assert arrival_payload(pack, m1, visible_ids(pack))["cartoon"]["src"].endswith("M-1-arrival.json")
    assert public_mission(pack, pack["missions"][1], visible_ids(pack, everything=True))["openingCartoon"] is None


@pytest.fixture
def client(tmp_path):
    from app import app
    from christmas.web import _read_campaign, _read_data
    pack_dir, _ = make_pack(tmp_path)
    with_checkpoint(pack_dir)
    previous = app.config.copy()
    app.config.update(CHRISTMAS_HUNT_LOCAL=True, CHRISTMAS_PRIVATE_DIR=str(tmp_path))
    _read_campaign.cache_clear(); _read_data.cache_clear()
    with app.test_client() as c:
        yield c
    app.config.clear(); app.config.update(previous); _read_campaign.cache_clear(); _read_data.cache_clear()


def test_players_never_reach_stops_after_the_checkpoint(client):
    index = client.get("/api/christmas/campaign?campaign=demo").json
    assert index["missions"] == ["M-1"] and index["scope"] == "story" and index["checkpoint"]["after"] == "M-1"
    assert client.get("/api/christmas/mission?campaign=demo&mission=M-2").status_code == 404
    graph = client.get("/api/christmas/roads?campaign=demo").json
    ids = {(e["from"], e["to"]): e["id"] for e in graph["edges"]}
    done = client.post("/api/christmas/complete?campaign=demo&mission=M-1", json={"path": [ids["A", "B"], ids["B", "C"]]})
    assert done.status_code == 200 and done.json["nextMission"] is None and done.json["checkpoint"]["title"] == "To be continued"
    assert client.post("/api/christmas/complete?campaign=demo&mission=M-2", json={"path": [ids["C", "D"]]}).status_code == 404


def test_full_route_is_for_an_authorised_director_only(client):
    local = client.get("/api/christmas/campaign?campaign=demo&scope=all").json          # local Director on this machine
    assert local["missions"] == ["M-1", "M-2"] and local["scope"] == "all"
    assert set(local["titles"]) == {"M-1", "M-2"}                                         # stop names for the Cruise panel
    assert client.get("/api/christmas/mission?campaign=demo&mission=M-2&scope=all").status_code == 200
    # From another address the whole API is closed, scope or not.
    assert client.get("/api/christmas/campaign?campaign=demo&scope=all", environ_base={"REMOTE_ADDR": "192.0.2.5"}).status_code == 404


def test_full_route_is_ignored_for_a_signed_in_player(tmp_path, monkeypatch):
    from app import app
    from christmas import web
    pack_dir, _ = make_pack(tmp_path)
    with_checkpoint(pack_dir)
    previous = app.config.copy()
    app.config.update(CHRISTMAS_HUNT_LOCAL=False, CHRISTMAS_PRIVATE_DIR=str(tmp_path))
    web._read_campaign.cache_clear(); web._read_data.cache_clear()
    monkeypatch.setattr(web, "authorized", lambda: True)               # a signed-in player ...
    monkeypatch.setattr(web, "director_authorized", lambda: False)     # ... who is not the Director
    try:
        with app.test_client() as c:
            body = c.get("/api/christmas/campaign?campaign=demo&scope=all").json
            assert body["missions"] == ["M-1"] and body["scope"] == "story" and "titles" not in body
            assert c.get("/api/christmas/mission?campaign=demo&mission=M-2&scope=all").status_code == 404
    finally:
        app.config.clear(); app.config.update(previous); web._read_campaign.cache_clear(); web._read_data.cache_clear()


def test_game_page_has_the_cartoon_player_and_checkpoint(client):
    html = client.get("/christmas").get_data(as_text=True)
    for needle in ['id="cartoon-dialog"', 'class="cartoon-done', 'id="victory-checkpoint"', 'id="victory-cartoon"', '/static/christmas/cartoon/engine/cartoon.css']:
        assert needle in html, needle
