"""Bounded road chapters: public OSM tiles + private access-point overlays.

Public tiles never contain mission pins, addresses, stories or media. Descriptors
and inserted access nodes belong exclusively to the private campaign pack.
"""
import gzip
import json
import math
import re
import threading
from functools import lru_cache
from pathlib import Path
from .roads import project_to_segment

PUBLIC = Path(__file__).resolve().parents[1] / 'static/christmas/roads'
TILE = re.compile(r'^-?\d+_-?\d+$')
_lock=threading.RLock()


def attach_access(graph, snaps):
    graph = {**graph, 'nodes': dict(graph['nodes']), 'edges': list(graph['edges'])}
    for name, spec in snaps.items():
        point, way = spec['point'], spec['wayId']
        node = 'access-' + name
        if spec.get('node') in graph['nodes']:
            continue
        changed = []
        found = False
        for e in graph['edges']:
            if e['wayId'] != way:
                changed.append(e); continue
            hits = [(project_to_segment(point, a, b), i) for i, (a, b) in enumerate(zip(e['points'], e['points'][1:]))]
            (distance, q, ratio), i = min(hits)
            if distance > .05:
                changed.append(e); continue
            # Existing junctions retain their source identity.
            if math.dist(q, e['points'][0]) < .02 or math.dist(q, e['points'][-1]) < .02:
                changed.append(e); continue
            found = True; graph['nodes'][node] = point
            left, right = e['points'][:i+1] + [point], [point] + e['points'][i+1:]
            for a,b,points in [(e['from'],node,left),(node,e['to'],right)]:
                length = sum(math.dist(u,v) for u,v in zip(points,points[1:]))
                if length > .01:changed.append({**e,'id':f"{e['id']}@{a}>{b}",'from':a,'to':b,'points':points,'length':round(length,3)})
        if not found and node not in graph['nodes']:
            raise ValueError('Private access point is absent from public chapter')
        graph['edges'] = changed
    return graph


@lru_cache(maxsize=1)
def _chapter(serialized):
    spec = json.loads(serialized)
    edges, nodes, rules = {}, {}, []
    water={'areas':[],'lines':[]}
    ways=set(spec.get('routeWays',[]));centers=spec.get('localCenters',[]);radius=spec.get('localRadius',2500)
    def keep(e):
        return not centers or e['kind'] in ['motorway','motorway_link','trunk','trunk_link','primary','primary_link'] or e['wayId'] in ways or any(math.dist(p,c)<radius for p in e['points'][::max(1,len(e['points'])//4)] for c in centers)
    for tile in spec['tiles']:
        if not isinstance(tile,str) or not TILE.fullmatch(tile):raise ValueError('Invalid public tile')
        with gzip.open(PUBLIC / (tile+'.json.gz'),'rt',encoding='utf-8') as f:data=json.load(f)
        for e in data['edges']:
            if keep(e):
                edges[e['id']]=e
                for n in [e['from'],e['to']]:nodes[n]=data['nodes'][n]
        rules.extend(data.get('restrictions',[]))
        for kind in water:water[kind].extend(data.get('water',{}).get(kind,[]))
    water={kind:list({json.dumps(p):p for p in items}.values()) for kind,items in water.items()}
    graph={'schemaVersion':1,'origin':spec['origin'],'nodes':nodes,'edges':list(edges.values()),
           'restrictions':list({json.dumps(r,sort_keys=True):r for r in rules}.values()),'buildings':[],
           'source':'OpenStreetMap contributors / Geofabrik','license':'ODbL-1.0',
           'attributionUrl':'https://www.openstreetmap.org/copyright','graphKey':spec['key'],'water':water}
    return attach_access(graph,spec.get('snaps',{}))


def mission_graph(pack, mission=None):
    key=mission.get('graphKey','local') if mission else 'local'
    with _lock:
        return _chapter(json.dumps(pack['campaign']['chapters'][key],sort_keys=True)) if key!='local' else pack['graph']
