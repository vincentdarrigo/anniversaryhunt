"""Tile an audited, mission-independent OSM graph. Never accepts private pins.

Usage: python tools/tile_public_roads.py public-source-directory public-output
Requires graph.snaps empty and every node a numeric OSM id. ODbL-1.0.
"""
import gzip,json,math,sys
from collections import defaultdict
from pathlib import Path
SPAN=4096
def tile(point):return f'{math.floor(point[0]/SPAN)}_{math.floor(point[1]/SPAN)}'
def build(source,out):
    source,out=Path(source),Path(out);out.mkdir(parents=True,exist_ok=True)
    with gzip.open(source/'florida-public.json.gz','rt',encoding='utf-8') as f:g=json.load(f)
    assert not g.get('snaps') and all(n.isdigit() for n in g['nodes'])
    tiles=defaultdict(lambda:{'nodes':{},'edges':[],'restrictions':[],'water':{'areas':[],'lines':[]}})
    for e in g['edges']:
        # Whole source edges, including shared endpoints, preserve connectivity.
        key=tile(e['points'][len(e['points'])//2]);data=tiles[key];data['edges'].append(e)
        for n in [e['from'],e['to']]:data['nodes'][n]=g['nodes'][n]
    for r in g['restrictions']:
        if r['via'] in g['nodes']:tiles[tile(g['nodes'][r['via']])]['restrictions'].append(r)
    with gzip.open(source/'water-public.json.gz','rt',encoding='utf-8') as f:water=json.load(f)
    for kind,items in water.items():
        for flat in items:
            xs,zs=flat[::2],flat[1::2]
            for x in range(math.floor(min(xs)/SPAN),math.floor(max(xs)/SPAN)+1):
                for z in range(math.floor(min(zs)/SPAN),math.floor(max(zs)/SPAN)+1):tiles[f'{x}_{z}']['water'][kind].append(flat)
    for key,data in tiles.items():
        with gzip.open(out/(key+'.json.gz'),'wt',encoding='utf-8',compresslevel=9) as f:json.dump(data,f,separators=(',',':'))
    provenance=json.loads((source/'provenance.json').read_text());provenance.update(tileSpanMeters=SPAN,tiles=len(tiles))
    (out/'provenance.json').write_text(json.dumps(provenance,indent=2),encoding='utf-8')
    print('Public OSM tiles:',len(tiles),'compressed MB:',round(sum(p.stat().st_size for p in out.glob('*.gz'))/1e6,1),flush=True)
if __name__=='__main__':build(*sys.argv[1:])
