"""Project verified private chapter landmarks without publishing the answer."""
import math


def public_locations(locations, mission, graph, hidden=()):
    """`hidden` lists later campaign destinations ({name, point}) that must not be previewed."""
    lat, lon = graph.get('origin', [0, 0])
    goal = mission['destination'].get('worldPoint', graph['nodes'][mission['destination']['node']])
    name = mission['destination']['name'].casefold()
    xs, zs = zip(*graph['nodes'].values())
    hidden_names = {h['name'].casefold() for h in hidden}
    result = []
    for item in locations:
        if not all(k in item for k in ['id', 'name', 'lat', 'lng', 'source', 'coordinateSource']):
            continue
        if item['name'].casefold() == name or not all(isinstance(item[k], (int,float)) and math.isfinite(item[k]) for k in ['lat','lng']):
            continue
        point=[(item['lng']-lon)*111320*math.cos(math.radians(lat)), -(item['lat']-lat)*111320]
        if math.dist(point, goal)<max(75, mission.get('arrivalTolerance',35)):
            continue
        if item['name'].casefold() in hidden_names or any(math.dist(point, h['point'])<75 for h in hidden):
            continue
        if not (min(xs)<=point[0]<=max(xs) and min(zs)<=point[1]<=max(zs)):
            continue
        result.append({**{k:item[k] for k in ['id','name','kind','info','source','coordinateSource','asset','experiences','verifiedOn','icon','color','illustration','animation','collectible','memoryEvent','hidden'] if k in item},'point':point})
    return result
