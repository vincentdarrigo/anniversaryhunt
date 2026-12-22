"""Offline generic OSM coverage builder. Requires optional dev-only osmium 4.4.

Public data source: Geofabrik Florida extract, ODbL-1.0. No private content inputs.
Outputs are staged privately for provenance/privacy review before redistribution.
"""
import gzip,json,math,sys,time,urllib.request,xml.etree.ElementTree as ET
from pathlib import Path
import osmium

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT));sys.path.insert(0,str(ROOT/'tools'))
from build_florida_roads import URBAN
from christmas.roads import build_network,DRIVABLE

CACHE=ROOT/'.private/ch09/public-road-source'
SOURCE='https://download.geofabrik.de/north-america/us/florida-latest.osm.pbf'

def urban(lat,lon):
    return any((lat-a)**2+((lon-b)*.89)**2<(r/111320)**2 for a,b,r in URBAN)

class Extract(osmium.SimpleHandler):
    def __init__(self):super().__init__();self.coords={};self.ways=[];self.relations=[];self.ids=set();self.water=[];self.seen=0
    def way(self,w):
        self.seen+=1
        t=dict(w.tags);kind=t.get('highway');is_water=t.get('natural')=='water' or t.get('waterway') in ['river','stream','canal']
        if kind not in DRIVABLE and not is_water:return
        try:pts=[(str(n.ref),n.location.lat,n.location.lon) for n in w.nodes]
        except osmium.InvalidLocationError:return
        local=any(urban(lat,lon) for _,lat,lon in pts[::max(1,len(pts)//8)])
        if is_water:
            if local:self.water.append({'points':[[lat,lon] for _,lat,lon in pts],'area':t.get('natural')=='water'})
            if kind not in DRIVABLE:return
        if not local and kind not in ['motorway','motorway_link','trunk','trunk_link','primary','primary_link']:return
        if not all(25.2<=lat<=29.7 and -83.1<=lon<=-79.9 for _,lat,lon in pts):return
        keep={k:v for k,v in t.items() if k in ['highway','name','ref','oneway','junction','access','vehicle','motor_vehicle','motorcar','area']}
        self.ways.append((str(w.id),[p[0] for p in pts],keep));self.ids.add(str(w.id))
        for id,lat,lon in pts:self.coords[id]=(lat,lon)
    def relation(self,r):
        t=dict(r.tags)
        if t.get('type')!='restriction':return
        members=[{'type':{'w':'way','n':'node','r':'relation'}[m.type],'ref':str(m.ref),'role':m.role} for m in r.members]
        linked=[m['ref'] for m in members if m['role'] in ['from','to']]
        if linked and all(n in self.ids for n in linked):self.relations.append((str(r.id),members,t))

def build():
    CACHE.mkdir(parents=True,exist_ok=True);pbf=CACHE/'florida-latest.osm.pbf'
    if not pbf.exists():
        with urllib.request.urlopen(SOURCE,timeout=120) as response,(CACHE/'download.part').open('wb') as out:
            size=0;mark=0
            while block:=response.read(1024*1024):
                size+=len(block)
                if size>1_000_000_000:raise ValueError('Unexpected extract size')
                out.write(block)
                if size-mark>=50_000_000:print('Downloaded',round(size/1e6),'MB',flush=True);mark=size
        (CACHE/'download.part').replace(pbf)
    print('Filtering licensed OSM extract (offline)',flush=True)
    handler=Extract();handler.apply_file(str(pbf),locations=True,idx='flex_mem')
    root=ET.Element('osm',version='0.6',generator='ChristmasHuntPublicOSMExtractor')
    for id,(lat,lon) in handler.coords.items():ET.SubElement(root,'node',id=id,lat=str(lat),lon=str(lon))
    for id,points,tags in handler.ways:
        way=ET.SubElement(root,'way',id=id)
        for node in points:ET.SubElement(way,'nd',ref=node)
        for k,v in tags.items():ET.SubElement(way,'tag',k=k,v=v)
    for id,members,tags in handler.relations:
        rel=ET.SubElement(root,'relation',id=id)
        for m in members:ET.SubElement(rel,'member',**m)
        for k,v in tags.items():ET.SubElement(rel,'tag',k=k,v=v)
    osm=CACHE/'florida-public.osm';ET.ElementTree(root).write(osm,encoding='utf-8',xml_declaration=True)
    print('Building connected network:',len(handler.coords),'source nodes,',len(handler.ways),'ways',flush=True)
    graph,_=build_network(osm,[28,-81],{},retain_public_services=True)
    assert not graph['snaps'] and all(n.isdigit() for n in graph['nodes'])
    with gzip.open(CACHE/'florida-public.json.gz','wt',encoding='utf-8') as f:json.dump(graph,f,separators=(',',':'))
    water={'areas':[],'lines':[]}
    for item in handler.water:
        flat=[]
        for lat,lon in item['points']:flat.extend([round((lon+81)*111320*math.cos(math.radians(28)),2),round(-(lat-28)*111320,2)])
        water['areas' if item['area'] else 'lines'].append(flat)
    with gzip.open(CACHE/'water-public.json.gz','wt',encoding='utf-8') as f:json.dump(water,f,separators=(',',':'))
    (CACHE/'provenance.json').write_text(json.dumps({'source':SOURCE,'license':'ODbL-1.0','attribution':'OpenStreetMap contributors / Geofabrik','origin':[28,-81],'coverage':URBAN,'privateInputsUsed':False,'nodes':len(graph['nodes']),'edges':len(graph['edges'])},indent=2))
    print('Generic public graph ready:',len(graph['nodes']),len(graph['edges']),flush=True)

if __name__=='__main__':build()
