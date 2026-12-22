"""Campaign packs: an ordered list of missions sharing one road graph.

A pack lives in ``<private>/campaigns/<campaign-id>/``:

* ``campaign.json``  - id, title, ordered mission ids, characters, unlock flags
* ``geography.json`` - machine-built stops (verified/provisional) and road-graph version
* ``graph.json``     - the connected directed road graph (shared by every mission)
* ``missions/<id>.json`` - authored clue/hint/dialogue/reveal content; references a stop
* ``discovery.json`` - optional verified landmark list
* ``media/``         - optional replaceable portraits, backgrounds, audio, video

Everything here is data. Driving, arrival validation and the road engine know nothing
about the story; a mission only names a stop, so content can change without code edits.
"""
import copy
import hashlib
import json
import math
import re
from pathlib import Path

ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")


class CampaignError(ValueError):
    pass


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def campaign_directory(private_root, campaign_id):
    if not isinstance(campaign_id, str) or not ID.match(campaign_id):
        raise CampaignError("Invalid campaign id")
    return Path(private_root) / "campaigns" / campaign_id


def graph_version(graph):
    return hashlib.sha256(json.dumps({"edges": graph["edges"], "rules": graph["restrictions"]},
                                     sort_keys=True).encode()).hexdigest()[:16]


def load_campaign(directory):
    """Return ``{campaign, graph, missions}`` with missions merged into the legacy shape.

    Mission *n* starts at the arrival node of mission *n-1* (mission 1 at the campaign
    start stop), so authors never hand-wire road nodes.
    """
    directory = Path(directory)
    campaign = read_json(directory / "campaign.json")
    graph = read_json(directory / campaign.get("graphFile", "graph.json"))
    geography = read_json(directory / "geography.json")
    stops = geography["stops"]
    version = graph_version(graph)
    missions, previous = [], stops[campaign["startStop"]]
    for index, mission_id in enumerate(campaign["missions"], 1):
        if not ID.match(mission_id):
            raise CampaignError(f"Invalid mission id {mission_id!r}")
        content = read_json(directory / "missions" / f"{mission_id}.json")
        graph_key = content.get('graphKey','local')
        chapter = campaign.get('chapters',{}).get(graph_key,{})
        scoped_stops = geography.get('chapters',{}).get(graph_key,stops)
        previous = scoped_stops.get(previous['id'],previous)
        stop = scoped_stops.get(content.get("stop"))
        if stop is None:
            raise CampaignError(f"{mission_id} references an unknown stop")
        for label, item in (("start", previous), ("destination", stop)):
            if graph_key=='local' and item["node"] not in graph["nodes"]:
                raise CampaignError(f"{mission_id} {label} node is not in the graph")
        clue = content.get("clue", {})
        clue = {"text": clue} if isinstance(clue, str) else dict(clue)
        hint = content.get("hint", {})
        hint = {"text": hint} if isinstance(hint, str) else dict(hint)
        merged = {
            "schemaVersion": 1, "graphVersion": chapter.get('version',version), "graphKey":graph_key, "id": mission_id, "title": content.get("title", mission_id),
            "missionNumber": content.get("number", index), "campaignId": campaign["id"],
            "clue": clue.get("text", ""), "clueContent": clue, "hint": hint.get("text", ""), "hintContent": hint,
            "start": {"node": previous["node"], "road": previous.get("road", "Parking / access lane"), "stop": previous["id"]},
            "destination": {"node": stop["node"], "worldPoint": stop["worldPoint"], "name": stop["name"],
                            "address": stop.get("address"), "road": stop.get("road"), "stop": stop["id"],
                            "status": stop.get("status", "provisional"), "verificationSource": stop.get("source")},
            "arrivalTolerance": content.get("arrivalTolerance", campaign.get("arrivalTolerance", 35)),
            "arrivalAccessEnabled": content.get("forgivingArrival", True),
            "memoryReveal": content.get("arrivalMessage", ""), "reward": content.get("reward", ""),
            "scenes": content.get("scenes", {}), "flow": content.get("flow", {}), "reveal": content.get("reveal"),
            "placeholder": bool(content.get("placeholder", False)),
            "drivingDefaults": content.get("drivingDefaults", campaign.get("drivingDefaults", {})),
            "transmission": content.get("transmission", campaign.get("transmission", {})),
            "roadsideEvents": content.get("roadsideEvents", []),
            "nextMission": campaign["missions"][index] if index < len(campaign["missions"]) else None,
        }
        missions.append(merged)
        previous = stop
    return {"campaign": campaign, "graph": graph, "missions": missions, "geography": geography}


def mission_by_id(pack, mission_id):
    return next((m for m in pack["missions"] if m["id"] == mission_id), None)


def resolve_scene(mission, key):
    """Scenes are looked up by flow key (``opening``/``arrival``/...) then by id."""
    scenes = mission.get("scenes", {})
    ref = mission.get("flow", {}).get(key, key)
    scene = scenes.get(ref)
    return copy.deepcopy(scene) if isinstance(scene, dict) else None


def future_hidden(pack, mission):
    """Destinations of later missions: Discovery World must never preview them."""
    ids = [m["id"] for m in pack["missions"]]
    later = pack["missions"][ids.index(mission["id"])+1:]
    def origin(m):return pack['campaign'].get('chapters',{}).get(m.get('graphKey'),{}).get('origin',pack['graph'].get('origin',[0,0]))
    target=origin(mission);result=[]
    for m in later:
        a,b=origin(m);x,z=m['destination']['worldPoint'];lat=a-z/111320;lng=b+x/(111320*math.cos(math.radians(a)))
        result.append({'name':m['destination']['name'],'point':[(lng-target[1])*111320*math.cos(math.radians(target[0])),-(lat-target[0])*111320]})
    return result


def public_mission(pack, mission):
    """What the browser may know before arrival (no arrival/transition dialogue)."""
    data = {k: mission[k] for k in ("id", "title", "missionNumber", "campaignId", "graphVersion", "start",
                                      "arrivalTolerance", "drivingDefaults", "transmission", "roadsideEvents",
                                      "placeholder", "clue", "hint")}
    from .arrival import access_zone
    from .chapters import mission_graph
    graph=mission_graph(pack,mission)
    data.update(graphKey=mission.get('graphKey','local'),origin=graph.get('origin',[0,0]))
    if mission.get('arrivalAccessEnabled'):data['arrivalAccess']=access_zone(mission,graph)
    data.update(clueContent=mission["clueContent"], hintContent=mission["hintContent"],
                arrivalNode=mission["destination"]["node"], arrivalPoint=graph["nodes"][mission["destination"]["node"]],
                opening=resolve_scene(mission, "opening"), nextMission=mission["nextMission"])
    return data


def arrival_payload(pack, mission):
    """Revealed only after the server validated a connected road journey."""
    campaign = pack["campaign"]
    final = mission["nextMission"] is None
    return {"destinationName": mission["destination"]["name"], "memory": mission["memoryReveal"],
            "reward": mission["reward"], "nextMission": mission["nextMission"],
            "arrival": resolve_scene(mission, "arrival"), "reveal": mission.get("reveal"),
            "afterReveal": resolve_scene(mission, "afterReveal"),
            "transition": resolve_scene(mission, "transition"),
            "campaignComplete": bool(final and campaign.get("complete", False)),
            "destination": {"node": mission["destination"]["node"], "point": mission["destination"]["worldPoint"],
                            "stop": mission["destination"]["stop"], "name": mission["destination"]["name"],
                            "origin":campaign.get('chapters',{}).get(mission.get('graphKey'),{}).get('origin',pack['graph'].get('origin',[0,0])),"graphKey":mission.get('graphKey','local')}}
