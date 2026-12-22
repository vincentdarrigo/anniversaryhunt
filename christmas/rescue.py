"""Validate bounded rescue connectors as part of a genuine road journey."""
import math


def point_at(edge, along):
    for a,b in zip(edge['points'],edge['points'][1:]):
        length=math.dist(a,b)
        if along<=length:
            t=along/(length or 1);return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]
        along-=length
    return edge['points'][-1]


def crosses(a,b,c,d):
    def cross(p,q,r):return (q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0])
    return cross(a,b,c)*cross(a,b,d)<0 and cross(c,d,a)*cross(c,d,b)<0


def rescue_proof(f, edges, previous, end, start, graph, water):
    try:
        points=f['points'];origin=edges[f['fromEdge']];target=edges[f['toEdge']];a=f['fromAlong'];b=f['toAlong'];duration=f['duration']
        if not isinstance(points,list) or not 2<=len(points)<=100 or any(not isinstance(p,list) or len(p)!=2 or any(type(n) not in (float,int) or not math.isfinite(n) for n in p) for p in points):return None
        if any(type(n) not in (float,int) or not math.isfinite(n) for n in [a,b,duration]):return None
        if not 0<=a<=origin['length'] or not 0<=b<=target['length'] or not 0<duration<=15:return None
        if previous:
            if origin['id']!=previous['id'] or abs(a-end)>.05:return None
        elif origin['from']!=start or a>.02:return None
        anchor=point_at(origin,a)
        if math.dist(anchor,points[0])>.1 or math.dist(point_at(target,b),points[-1])>.1:return None
        barriers=[]
        for flat in water.get('areas',[]):
            line=[flat[i:i+2] for i in range(0,len(flat),2)];barriers.extend(zip(line,line[1:]+line[:1]))
        for flat in water.get('lines',[]):
            line=[flat[i:i+2] for i in range(0,len(flat),2)];barriers.extend(zip(line,line[1:]))
        for e in graph['edges']:
            if e.get('kind') in ['motorway','trunk','primary'] and e['wayId']!=origin['wayId']:barriers.extend(zip(e['points'],e['points'][1:]))
        length=0
        for u,v in zip(points,points[1:]):
            length+=math.dist(u,v)
            if math.dist(anchor,v)>60 or any(crosses(u,v,c,d) for c,d in barriers):return None
        if length>60 or length>duration*4+8:return None
        return target,b,length
    except (KeyError,TypeError,ValueError,IndexError):return None
