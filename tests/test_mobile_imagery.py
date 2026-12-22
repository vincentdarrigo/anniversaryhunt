import io
import urllib.parse
import pytest
from christmas import aerial

def test_overview_is_aligned_separate_and_bounded(tmp_path,monkeypatch):
    calls=[]
    def fetch(req,timeout):
        calls.append(req.full_url)
        return io.BytesIO(b'\xff\xd8synthetic')
    monkeypatch.setattr(aerial.urllib.request,'urlopen',fetch)
    graph={'origin':[28,-81],'nodes':{'a':[0,0],'b':[12000,12000]}}
    detail=aerial.cached_tile(tmp_path,graph,0,0)
    overview=aerial.cached_tile(tmp_path,graph,0,0,8192)
    assert detail!=overview and detail.exists() and overview.exists()
    bbox=list(map(float,urllib.parse.parse_qs(urllib.parse.urlparse(calls[-1]).query)['bbox'][0].split(',')))
    assert (bbox[1]+bbox[3])/2==pytest.approx(28)
    assert (bbox[0]+bbox[2])/2==pytest.approx(-81)
    assert bbox[3]-bbox[1]==pytest.approx(8192/111320)
    assert calls[-1].startswith(aerial.FALLBACK)
    with pytest.raises(ValueError):aerial.cached_tile(tmp_path,graph,0,0,999999)
    with pytest.raises(ValueError):aerial.cached_tile(tmp_path,graph,100,100,8192)

def test_overview_can_recover_from_mapserver_failure(tmp_path,monkeypatch):
    calls=[]
    def fetch(req,timeout):
        calls.append(req.full_url)
        if req.full_url.startswith(aerial.FALLBACK):raise TimeoutError('Synthetic upstream outage')
        return io.BytesIO(b'\xff\xd8synthetic')
    monkeypatch.setattr(aerial.urllib.request,'urlopen',fetch)
    path=aerial.cached_tile(tmp_path,{'origin':[28,-81],'nodes':{'a':[0,0]}},0,0,8192)
    assert path.exists() and len(calls)==2
    assert path.with_suffix('.source').read_text()=='USGS NAIP Plus'
