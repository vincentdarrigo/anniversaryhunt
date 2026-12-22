from christmas.arrival import access_zone
from christmas.web import validate_fragments
from christmas.rescue import rescue_proof

def fixture():
    graph={'nodes':{'a':[0,0],'b':[0,-100],'c':[12,0],'d':[12,-100]},'edges':[
        {'id':'west','from':'a','to':'b','wayId':'west','points':[[0,0],[0,-100]],'length':100,'kind':'residential'},
        {'id':'east','from':'c','to':'d','wayId':'east','points':[[12,0],[12,-100]],'length':100,'kind':'residential'},
        {'id':'top','from':'b','to':'d','wayId':'top','points':[[0,-100],[12,-100]],'length':12,'kind':'residential'}],'restrictions':[]}
    return {'start':{'node':'a'},'destination':{'node':'d'},'arrivalTolerance':35,'arrivalAccessEnabled':True},graph

def test_connected_access_arrival_accepts_nearby_road_but_not_disconnected_jump():
    mission,graph=fixture();zone=access_zone(mission,graph);assert 'top' in zone['edges']
    assert validate_fragments(mission,graph,[{'edgeId':'west','start':0,'end':80}])
    assert not validate_fragments(mission,graph,[{'edgeId':'east','start':0,'end':80}])

def test_rescue_journey_preserves_road_connectivity_and_bounded_connector():
    mission,graph=fixture();rescue={'type':'rescue','fromEdge':'west','fromAlong':10,'toEdge':'east','toAlong':10,'points':[[0,-10],[12,-10]],'duration':3}
    journey=[{'edgeId':'west','start':0,'end':10},rescue,{'edgeId':'east','start':10,'end':100}]
    assert validate_fragments(mission,graph,journey)
    mission['rescueWater']={'lines':[[6,-100,6,0]]};assert not validate_fragments(mission,graph,journey)
    mission['rescueWater']={};mission['rescueAvailable']=False;assert not validate_fragments(mission,graph,journey)

def test_rescue_speed_and_distance_limits_are_enforced():
    mission,graph=fixture();edges={e['id']:e for e in graph['edges']}
    proof={'type':'rescue','fromEdge':'west','fromAlong':0,'toEdge':'east','toAlong':100,'points':[[0,0],[12,-100]],'duration':15}
    assert rescue_proof(proof,edges,None,0,'a',graph,{}) is None


def test_private_access_overlay_splits_real_geometry_without_connecting_crossings():
    from christmas.chapters import attach_access
    mission,graph=fixture()
    result=attach_access(graph,{'stop':{'point':[0,-40],'wayId':'west','node':'access-stop'}})
    assert 'access-stop' not in graph['nodes']
    assert result['nodes']['access-stop']==[0,-40]
    assert sorted(e['length'] for e in result['edges'] if e['wayId']=='west')==[40,60]
    assert all(e['from']!='access-stop' or e['to']!='c' for e in result['edges'])


def test_public_chapter_rejects_paths_and_accepts_only_numeric_tiles():
    import pytest,json
    from christmas.chapters import _chapter
    with pytest.raises(ValueError):_chapter(json.dumps({'tiles':['../private'],'origin':[0,0],'key':'synthetic'}))


def test_private_pack_reads_xz_and_reextracts_same_size_updates(tmp_path,monkeypatch):
    import base64,io,tarfile
    from christmas.pack import prepare,extract
    def archive(value,mode):
        buffer=io.BytesIO()
        with tarfile.open(fileobj=buffer,mode=mode) as tar:
            info=tarfile.TarInfo('synthetic/content.txt');info.size=len(value);tar.addfile(info,io.BytesIO(value))
        return base64.b64encode(buffer.getvalue())
    source=tmp_path/'pack.b64';source.write_bytes(archive(b'one','w:xz'));extract([source],tmp_path/'xz')
    assert (tmp_path/'xz/synthetic/content.txt').read_bytes()==b'one'
    source.write_bytes(archive(b'one','w'));monkeypatch.setenv('CHRISTMAS_PACK_FILES',str(source));monkeypatch.setenv('CHRISTMAS_PACK_DIR',str(tmp_path/'runtime'))
    monkeypatch.setenv('CHRISTMAS_CONTENT_FILES',str(tmp_path/'empty-overlay'))
    # No overlay in this synthetic test; the production resolver is tested separately.
    monkeypatch.setattr('christmas.pack.content_files',lambda:[])
    root=prepare();size=source.stat().st_size;source.write_bytes(archive(b'two','w'));assert source.stat().st_size==size
    prepare();assert (root/'campaigns/synthetic/content.txt').read_bytes()==b'two'


def test_slow_primary_imagery_falls_back_with_matching_geographical_aspect(tmp_path,monkeypatch):
    import io,urllib.parse
    from christmas import aerial
    calls=[]
    def fetch(request,timeout):
        calls.append(request.full_url)
        if request.full_url.startswith(aerial.PROVIDER):raise TimeoutError('Synthetic upstream delay')
        return io.BytesIO(b'\xff\xd8synthetic-jpeg')
    monkeypatch.setattr(aerial.urllib.request,'urlopen',fetch)
    path=aerial.cached_tile(tmp_path,{'origin':[28,-81],'nodes':{'1':[0,0],'2':[50,50]}},0,0)
    assert path.with_suffix('.source').read_text()=='USGS Imagery Only'
    params=urllib.parse.parse_qs(urllib.parse.urlparse(calls[-1]).query);width,height=map(int,params['size'][0].split(','))
    bbox=list(map(float,params['bbox'][0].split(',')))
    assert abs(width/height-(bbox[2]-bbox[0])/(bbox[3]-bbox[1]))<.0005
    assert len(calls)==2


def test_saturated_imagery_downloads_do_not_queue_abandoned_requests(tmp_path,monkeypatch):
    import pytest
    from christmas import aerial
    class Busy:
        def acquire(self,timeout):assert timeout==1;return False
        def release(self):raise AssertionError('Unowned slot released')
    monkeypatch.setattr(aerial,'_downloads',Busy())
    with pytest.raises(TimeoutError,match='slots busy'):
        aerial.cached_tile(tmp_path,{'origin':[28,-81],'nodes':{'1':[0,0]}},0,0)
