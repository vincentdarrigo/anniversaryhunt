import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../static/christmas/scans.js';
import {layoutLabels,thinIcons,labelWidth,LABEL_ZOOM,ICON} from '../static/christmas/discovery-layout.js';
import {normalizePlace,dueMemoryEvents,collect,normalizeCollection,memoryPlaces,KINDS} from '../static/christmas/discovery-content.js';

const trail=(n=5)=>({points:Array.from({length:n},(_,i)=>[i*50,0]),scale:'regional'});

test('a mission starts with three charges and a scan is only spent when a trail comes back',()=>{
  let s=S.newScans();assert.equal(s.charges,3);assert.equal(s.trail,null);
  assert.equal(S.applyScan(s,null),s);assert.equal(S.applyScan(s,{points:[[0,0]]}),s);assert.equal(S.applyScan(s,{points:[[0,0],[NaN,1]]}),s);assert.equal(s.charges,3);
  s=S.applyScan(s,trail());assert.equal(s.charges,2);assert.equal(s.used,1);assert.equal(s.trail.points.length,5);assert.equal(s.trail.scale,'regional');
  s=S.applyScan(s,trail());s=S.applyScan(s,trail());assert.equal(s.charges,0);assert.equal(S.canScan(s),false);
  const same=S.applyScan(s,trail());assert.equal(same,s);assert.equal(same.charges,0);                      // cannot go negative
});
test('charges and the active trail survive a reload; corrupt storage falls back safely',()=>{
  let s=S.applyScan(S.newScans(),trail());const back=S.normalizeScans(JSON.parse(JSON.stringify(s)));
  assert.equal(back.charges,2);assert.deepEqual(back.trail.points,s.trail.points);
  for(const bad of [null,'x',5,{charges:-4},{charges:'3'},{charges:99},{trail:{points:[[1,2]],age:0}},{trail:{points:[[1,2],['a',2]],age:0}},{trail:{points:trail().points}}]){
    const n=S.normalizeScans(bad);assert.ok(n.charges>=0&&n.charges<=3);assert.equal(n.trail,null);}
  assert.equal(S.normalizeScans({charges:-4}).charges,0);assert.equal(S.normalizeScans({charges:99}).charges,3);
});
test('completing a mission replenishes charges and clears the trail',()=>{
  let s=S.applyScan(S.applyScan(S.newScans(),trail()),trail());s=S.replenish(s);assert.equal(s.charges,3);assert.equal(s.trail,null);assert.equal(s.used,2);
});
test('trails are temporary: they expire with time or when the car reaches their end',()=>{
  let s=S.applyScan(S.newScans(),trail());
  s=S.ageTrail(s,30,[0,300]);assert.equal(s.trail.age,30);
  assert.equal(S.ageTrail(s,30,[190,5]).trail,null);                       // within 45 m of the end (200,0)
  assert.equal(S.ageTrail(s,S.TRAIL_LIFETIME,[0,300]).trail,null);
  assert.equal(S.clearTrail(s).trail,null);assert.equal(S.clearTrail(s).charges,2);
  assert.equal(Math.round(S.trailLength(trail().points)),200);
});

const mk=(id,name,x,y,extra={})=>({id,name,x,y,...extra});
const overlaps=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
test('labels never collide with each other, with icons, or with reserved UI',()=>{
  const markers=[];for(let i=0;i<40;i++)markers.push(mk('p'+i,'Landmark number '+i,40+(i*53)%310,110+(i*37)%520));
  const reserved=[{x:0,y:700,w:390,h:140}];
  const out=layoutLabels(markers,{width:390,height:844,half:600,reserved});
  const rects=[...out.values()].filter(Boolean);assert.ok(rects.length>3&&rects.length<40);
  for(let i=0;i<rects.length;i++){for(let j=i+1;j<rects.length;j++)assert.ok(!overlaps(rects[i],rects[j]));
    for(const r of reserved)assert.ok(!overlaps(rects[i],r));
    for(const m of markers)assert.ok(!overlaps(rects[i],{x:m.x-ICON/2,y:m.y-ICON/2,w:ICON,h:ICON}),'label over an icon');
    assert.ok(rects[i].x>=0&&rects[i].x+rects[i].w<=390);}
});
test('label density follows zoom: none far out except selected/gold, more as you zoom in',()=>{
  const markers=[mk('a','Alpha Park',100,300),mk('b','Beta Shop',300,300),mk('g','Found Memory',200,500,{gold:true})];
  const far=layoutLabels(markers,{width:390,height:844,half:LABEL_ZOOM+1});
  assert.equal(far.get('a'),null);assert.equal(far.get('b'),null);assert.ok(far.get('g'));
  assert.ok(layoutLabels(markers,{width:390,height:844,half:LABEL_ZOOM+1,selectedId:'a'}).get('a'));
  const near=layoutLabels(markers,{width:390,height:844,half:400});for(const id of ['a','b','g'])assert.ok(near.get(id));
});
test('selected and gold places win label space over plain ones',()=>{
  const markers=[mk('a','A rather long landmark name',100,300),mk('b','Another rather long name',112,300),mk('s','Selected spot',106,300)];
  const out=layoutLabels(markers,{width:300,height:600,half:300,selectedId:'s'});assert.ok(out.get('s'));
});
test('far-out zoom thins overlapping icons but keeps the important one',()=>{
  const ms=[mk('a','A',100,100),mk('b','B',105,102),mk('c','C',300,300)];
  assert.equal(thinIcons(ms,500).size,3);const kept=thinIcons(ms,4000,'b');assert.ok(kept.has('b')&&!kept.has('a')&&kept.has('c'));
  assert.ok(labelWidth('x')<labelWidth('a much longer landmark name')&&labelWidth('z'.repeat(80))<=170);
});

test('landmark content is validated: unknown icons/colours/animations/media fall back, unsafe paths are dropped',()=>{
  const p=normalizePlace({id:'x',name:'N',kind:'park',point:[0,0]});
  assert.equal(p.icon,'park');assert.equal(p.color,KINDS.park.color);assert.equal(p.animation,'none');assert.equal(p.illustration,null);assert.equal(p.memoryEvent,null);assert.equal(p.collectible,null);
  const q=normalizePlace({id:'y',name:'N',kind:'weird',icon:'heart',color:'#ff00aa',animation:'bounce',illustration:'/api/christmas/media/places/cafe.png',point:[0,0]});
  assert.deepEqual([q.icon,q.color,q.animation,q.illustration],['heart','#ff00aa','bounce','/api/christmas/media/places/cafe.png']);
  const bad=normalizePlace({id:'z',name:'N',kind:'gym',icon:'<script>',color:'red',animation:'spin',illustration:'https://evil.example/a.png',point:[0,0]});
  assert.deepEqual([bad.icon,bad.color,bad.animation,bad.illustration],['gym','#ff5d73','none',null]);
  assert.equal(normalizePlace({id:'t',name:'N',point:[0,0],illustration:'/api/christmas/media/../../etc/passwd'}).illustration,null);
});
test('hidden memory events fire inside their radius once, and never appear as places',()=>{
  const place=normalizePlace({id:'m',name:'Cafe',point:[100,100],memoryEvent:{radius:50,scene:{lines:[]}}});
  assert.equal(dueMemoryEvents([place],[300,300],new Set()).length,0);assert.equal(dueMemoryEvents([place],[120,100],new Set()).length,1);
  assert.equal(dueMemoryEvents([place],[120,100],new Set(['memory:m'])).length,0);
  assert.equal(normalizePlace({id:'m2',name:'x',point:[0,0],memoryEvent:{radius:'big',scene:{}}}).memoryEvent,null);
});
test('collectibles are collected once and persist',()=>{
  const place=normalizePlace({id:'c',name:'Cafe',point:[0,0],collectible:{id:'stamp-1',title:'Cafe stamp'}});
  let r=collect({},place,'2026-12-19');assert.equal(r.added,true);assert.equal(r.collection['stamp-1'].title,'Cafe stamp');
  const again=collect(r.collection,place);assert.equal(again.added,false);assert.equal(again.collection,r.collection);
  assert.deepEqual(normalizeCollection({a:{title:'T',at:'x'},b:5,c:null}),{a:{title:'T',at:'x'}});
  assert.equal(collect({},normalizePlace({id:'n',name:'n',point:[0,0]})).added,false);
});
test('completed stops become gold memories; unfinished ones never do',()=>{
  const progress={completed:{'CH-1':{}}},visited=[{mission:'CH-1',stop:'Sample Gym',point:[1,2],at:'2026-12-18'},{mission:'CH-2',stop:'Secret Later Stop',point:[9,9],at:'x'}];
  const m=memoryPlaces(progress,visited);assert.equal(m.length,1);assert.equal(m[0].gold,true);assert.equal(m[0].name,'Sample Gym');assert.deepEqual(m[0].point,[1,2]);
});
test('hidden places keep their events but are flagged so the map can skip them',()=>{
  assert.equal(normalizePlace({id:'h',name:'x',point:[0,0],hidden:true}).hidden,true);assert.equal(normalizePlace({id:'h',name:'x',point:[0,0],hidden:'yes'}).hidden,false);
});
