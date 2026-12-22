// CH-13: reordered routes never lose or skip saved progress; stop cartoons load safely.
import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeProgress,activeMissionId,registerArrival,finishSequence} from '../static/christmas/campaign.js';
import {cartoonLibrary,validCartoon} from '../static/christmas/cartoon-scene.js';

const done=(t=60)=>({at:'2026-12-20T10:00:00Z',time:t,distance:1000,lives:3,hints:0});
const OLD=['A','B','C','D'],NEW=['A','B','C','X','D','Y'];   // a stop inserted before D, another after it

test('a reordered route keeps finished stops in order and archives the rest instead of deleting them', () => {
  const raw={campaignId:'c',completed:{A:done(),B:done(),C:done(),D:done()},visited:['A','B','C','D'].map(m=>({mission:m,stop:m.toLowerCase(),node:m,point:[0,0]})),
    scenesSeen:['A:opening'],pending:null,flags:{}};
  const p=normalizeProgress(raw,'c',NEW);
  assert.deepEqual(Object.keys(p.completed),['A','B','C']);
  assert.equal(activeMissionId(p,NEW),'X','the new stop is next: nothing is skipped');
  assert.ok(p.archived.D,'the finish at D is kept, not lost');assert.equal(p.archived.D.visited.length,1);
  // Normalising again (every load) never re-archives, duplicates or restores it.
  const again=normalizeProgress(p,'c',NEW);assert.deepEqual(Object.keys(again.completed),['A','B','C']);assert.deepEqual(again.archived.D.completed,p.archived.D.completed);
  assert.equal(again.archived.D.archivedAt,p.archived.D.archivedAt);
});

test('stops removed from the route are archived; a save without extras gains no archive', () => {
  const p=normalizeProgress({campaignId:'c',completed:{A:done(),Z:done()},visited:[]},'c',['A','B']);
  assert.deepEqual(Object.keys(p.completed),['A']);assert.ok(p.archived.Z);
  const clean=normalizeProgress({campaignId:'c',completed:{A:done()},visited:[]},'c',['A','B']);
  assert.equal('archived' in clean,false);
});

test('a save interrupted during an arrival scene resumes that scene, even after a reorder', () => {
  let p=normalizeProgress(null,'c',NEW);
  p=registerArrival(p,{id:'A'},{time:1,distance:2,lives:3,hints:0},{stop:'a',node:'n',point:[0,0]}).progress;
  assert.equal(p.pending,'A');
  const reloaded=normalizeProgress(JSON.parse(JSON.stringify(p)),'c',NEW);assert.equal(activeMissionId(reloaded,NEW),'A');
  assert.equal(finishSequence(reloaded,'A').pending,null);
});

test('a chapter checkpoint shows only the story so far; later stops appear when the route grows', () => {
  const story=['A','B','C'],grown=['A','B','C','D','E'];
  let p=normalizeProgress({campaignId:'c',completed:{A:done(),B:done(),C:done()},visited:[]},'c',story);
  assert.equal(activeMissionId(p,story),null,'the chapter is complete');
  p=normalizeProgress(p,'c',grown);assert.equal(activeMissionId(p,grown),'D','the next chapter starts where the last one ended');
});

test('cartoon data: scenery arrives pre-drawn, characters come from the cast, bad data is refused', () => {
  const scene={set:[{id:'shop',art:'pre:shop'}],cast:[{id:'car',art:'jeep'}],beats:[{label:'x',do:[{wait:1}]}],pre:{shop:'<g class="ink"><path d="M0 0L1 1"/></g>'}};
  const lib=cartoonLibrary(scene);
  assert.equal(lib['pre:shop']().markup,scene.pre.shop);assert.equal(typeof lib.jeep,'function');assert.equal(typeof lib.wifeySeated,'function');
  assert.ok(validCartoon({scene}));
  for(const bad of [null,{},{scene:{beats:[]}},{scene:{set:[],cast:[],beats:[]}},{scene:{set:[],beats:[{}]}}])assert.equal(validCartoon(bad),false);
});
