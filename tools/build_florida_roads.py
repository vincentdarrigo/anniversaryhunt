"""Public OSM-only coverage: no mission inputs, private pins, memories or media.

Produces a generic Florida highway backbone plus urban street areas. Derived data
remains subject to ODbL; never feed private campaign graphs into this exporter.
"""
import gzip
import hashlib
import json
import sys
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT));sys.path.insert(0,str(ROOT/'tools'))
from fetch_osm_region import overpass
from christmas.roads import build_network

# Broad public geographic coverage centers, not a personal destination itinerary.
URBAN=[(28.95,-81.30,18000),(29.18,-81.04,14000),(28.55,-81.20,6000),
       (28.37,-81.52,6000),(28.54,-81.73,7000),(28.04,-82.42,6000),
       (27.78,-82.76,11000),(25.96,-80.24,6000),(25.78,-80.14,7000),(25.77,-80.19,6000)]


def build():
    cache=ROOT/'.private/ch09/public-road-source';cache.mkdir(parents=True,exist_ok=True)
    osm=cache/'florida-public.osm'
    if not osm.exists():
        parts=['way[highway~"^(motorway|motorway_link|trunk|trunk_link|primary|primary_link)$"](25.3,-83.0,29.6,-80.0);']
        for lat,lng,radius in URBAN:
            parts.append(f'way[highway~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"](around:{radius},{lat},{lng});')
        data=overpass('[out:xml][timeout:280][maxsize:1073741824];('+''.join(parts)+');(._;>;);out body;',attempts=2)
        osm.write_bytes(data)
    graph,_=build_network(osm,[28,-81],{},retain_public_services=True)
    assert not graph['snaps'] and all(str(n).isdigit() for n in graph['nodes'])
    target=cache/'florida-public.json.gz'
    with gzip.open(target,'wt',encoding='utf-8') as f:json.dump(graph,f,separators=(',',':'))
    (cache/'provenance.json').write_text(json.dumps({'license':'ODbL-1.0','attributionUrl':graph['attributionUrl'],'source':'OpenStreetMap','osmSha256':hashlib.sha256(osm.read_bytes()).hexdigest(),'coverage':URBAN,'privateInputsUsed':False},indent=2))
    print('Public roads built:',len(graph['nodes']),'nodes,',len(graph['edges']),'edges;',target.stat().st_size,'gzip bytes',flush=True)


if __name__=='__main__':build()
