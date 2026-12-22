"""A compact connected access zone, never an arbitrary geographical teleport."""
import math


def access_zone(mission, graph):
    target=mission['destination']['node'];center=graph['nodes'][target]
    radius=min(90,max(35,mission.get('arrivalTolerance',35)))
    seen={target};accepted=set();pending=[target]
    adjacent={}
    for e in graph['edges']:
        adjacent.setdefault(e['from'],[]).append(e);adjacent.setdefault(e['to'],[]).append(e)
    while pending:
        node=pending.pop()
        for e in adjacent.get(node,[]):
            # Only the connected local entrance/parking/street neighborhood.
            accepted.add(e['id'])
            for n in [e['from'],e['to']]:
                if n not in seen and math.dist(graph['nodes'][n],center)<=radius:seen.add(n);pending.append(n)
    return {'center':center,'radius':radius,'edges':sorted(accepted)}


def within_access(mission, graph, edge, along):
    zone=access_zone(mission,graph)
    if edge['id'].removesuffix('~rv') not in zone['edges']:return False
    left=along
    for a,b in zip(edge['points'],edge['points'][1:]):
        length=math.dist(a,b)
        if left<=length:
            t=left/(length or 1);point=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]
            return math.dist(point,zone['center'])<=zone['radius']
        left-=length
    return False
