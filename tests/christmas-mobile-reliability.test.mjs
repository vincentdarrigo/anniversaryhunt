import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {SessionLifecycle} from '../static/christmas/session-lifecycle.js';

test('repeated background/focus cycles remain paused until a fresh user gesture',()=>{
  const win=new EventTarget(),doc=new EventTarget();doc.hidden=false;let stops=0,returns=0,resumes=0;
  const life=new SessionLifecycle({win,doc,onSuspend:()=>stops++,onReturn:()=>returns++,onResume:()=>resumes++});
  for(let i=0;i<8;i++){
    win.dispatchEvent(new Event('blur'));doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
    assert.equal(life.paused,true);assert.equal(life.resume(),false);
    doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));win.dispatchEvent(new Event('focus'));
    assert.equal(life.paused,true);assert.equal(life.needsResume,true);assert.equal(life.resume(),true);assert.equal(life.paused,false);
  }
  assert.equal(stops,8);assert.equal(returns,8);assert.equal(resumes,8);
});

// Exercise the actual renderer scheduler without needing a GPU or network.
const source=fs.readFileSync(new URL('../static/christmas/world.js',import.meta.url),'utf8');
const World=new Function(source.replace(/^import .*;\r?\n/gm,'').replace('export class MiniatureWorld','return class MiniatureWorld'))();
test('an in-flight centre tile cannot starve a free request slot',()=>{
  const w=Object.create(World.prototype),started=[];
  Object.assign(w,{aerialWanted:[0,0],aerialTiles:new Map([['0:0',{started:true}]]),aerialActive:1,aerialQueue:[{x:1,z:0,start(){started.push('neighbor');}}]});
  w.pumpAerial();assert.deepEqual(started,['neighbor']);assert.equal(w.aerialActive,2);
});
test('a lagging visual car cannot deadlock the queue for the logical viewport',()=>{
  const w=Object.create(World.prototype),started=[];
  Object.assign(w,{car:{position:{x:0,z:0}},aerialWanted:[1024,0],aerialTiles:new Map(),aerialActive:0,aerialQueue:[{x:2,z:0,start(){started.push('current');}}]});
  w.pumpAerial();assert.deepEqual(started,['current']);
});
test('a failed speculative tile is promoted instead of retaining a minute-long cooldown under the car',()=>{
  const w=Object.create(World.prototype),retry={tries:3,at:performance.now()+60000};
  Object.assign(w,{roadGroup:{},aerialTiles:new Map(),aerialQueue:[],aerialActive:0,aerialRetry:new Map([['0:0',retry]]),imageryReady:false,ensureOverview(){},pumpAerial(){},loadAerial(){return Promise.resolve(true);}});
  w.ensureAerial([0,0]);assert.equal(retry.current,true);assert.ok(retry.at-performance.now()<=2000);
});
