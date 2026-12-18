import test from 'node:test';
import assert from 'node:assert/strict';
import {arcadeGraph,drivingGraph} from '../static/christmas/arcade-graph.js';
import {AssistRouter,snapCandidates,planDriveThere} from '../static/christmas/assist.js';
import {AssistDrive} from '../static/christmas/assist-drive.js';
import {DoubleTap} from '../static/christmas/double-tap.js';

// A grid: A--B--C on top (two-way), a one-way road C->D->E->A (so A is reachable only backwards from E),
// plus an isolated island road X--Y with no connection to anything.
const nodes={A:[0,0],B:[100,0],C:[200,0],D:[200,100],E:[0,100],X:[1000,1000],Y:[1100,1000]};
let n=0;const E=[];
const two=(a,b,way,kind='residential')=>{const p=[nodes[a],nodes[b]],length=Math.hypot(p[1][0]-p[0][0],p[1][1]-p[0][1]);
  E.push({id:`${way}:${a}:${b}`,wayId:way,from:a,to:b,points:p,length,kind,name:way,oneway:false},{id:`${way}:${b}:${a}`,wayId:way,from:b,to:a,points:[p[1],p[0]],length,kind,name:way,oneway:false});};
const one=(a,b,way)=>{const p=[nodes[a],nodes[b]],length=Math.hypot(p[1][0]-p[0][0],p[1][1]-p[0][1]);E.push({id:`${way}:${a}:${b}`,wayId:way,from:a,to:b,points:p,length,kind:'residential',name:way,oneway:true});};
two('A','B','w1');two('B','C','w2');one('C','D','w3');one('D','E','w4');one('E','A','w5');two('X','Y','island');
const graph={schemaVersion:1,nodes,edges:E,restrictions:[{type:'no_u_turn',via:'B',fromWay:'w1',toWay:'w1'}],buildings:[]};
const mission={id:'T',graphVersion:1,start:{node:'A'},arrivalNode:'E',arrivalTolerance:30,arrivalPoint:[0,100]};

test('arcade graph adds reverse edges for one-way roads only, keeps the original graph and is idempotent',()=>{
  const a=arcadeGraph(graph);
  assert.equal(a.edges.length,graph.edges.length+3);
  assert.equal(a.edges.filter(e=>e.synthetic).length,3);
  assert.ok(a.edges.find(e=>e.id==='w3:C:D~rv'&&e.from==='D'&&e.to==='C'&&e.synthetic));
  assert.equal(a.realistic,graph);assert.equal(graph.edges.length,E.length);
  assert.equal(arcadeGraph(a),a);
  assert.deepEqual(a.restrictions,[]);assert.equal(graph.restrictions.length,1);
  assert.equal(drivingGraph(a,'realistic'),graph);
});
test('arcade graph never connects separate road systems',()=>{
  const a=arcadeGraph(graph);const seen=new Set(['A']),q=['A'];
  while(q.length){const n=q.pop();for(const e of a.edges)if(e.from===n&&!seen.has(e.to)){seen.add(e.to);q.push(e.to);}}
  assert.ok(!seen.has('X')&&!seen.has('Y'));assert.equal(seen.size,5);
});
test('a one-way road cannot be reversed in realistic mode but can in arcade mode',()=>{
  const real=new AssistDrive(graph,mission,()=>{});const arc=new AssistDrive(arcadeGraph(graph),mission,()=>{});
  for(const d of [real,arc]){d.node='D';d.point=[...nodes.D];d.heading=Math.PI/2;d.previous=null;d.state='waiting';}
  assert.ok(!real.choices().some(e=>e.to==='C'));
  assert.ok(arc.choices().some(e=>e.to==='C'));
});
test('reversing mid-edge on a one-way segment flips onto the synthetic twin',()=>{
  const d=new AssistDrive(arcadeGraph(graph),mission,()=>{});d.setGear(3);
  d.edge=d.edges.get('w3:C:D');d.node='C';d.along=40;d.state='driving';d.speed=15;d.cruise=true;d.point=[200,40];d.heading=Math.PI;
  assert.ok(d.reverse());for(let i=0;i<80;i++)d.step(.02);
  assert.equal(d.edge?.id??d.previous?.id,'w3:C:D~rv');
  assert.ok(d.journey().length>=1);
});
test('snap + plan follow existing roads, reverse on one-way roads and respect the range',()=>{
  const a=arcadeGraph(graph),router=new AssistRouter(a);
  const s=snapCandidates(a,[100,8],60)[0];assert.equal(s.edge.wayId,'w1');assert.ok(s.distance<9);
  const car={point:[150,0],start:{edge:a.edges.find(e=>e.id==='w2:B:C'),along:50}};
  let r=planDriveThere(router,a,car,[100,8],{rangeMeters:805});assert.ok(r.ok);
  assert.ok(r.plan.length<100,'target is just behind: reverse');assert.equal(r.plan.flip,true);
  r=planDriveThere(router,a,car,[1050,1000],{rangeMeters:805});assert.equal(r.reason,'far');
  r=planDriveThere(router,a,car,[1050,1000],{rangeMeters:5000});assert.ok(['unreachable'].includes(r.reason),'disconnected island is unreachable');
  r=planDriveThere(router,a,car,[600,600],{rangeMeters:2000});assert.equal(r.reason,'noroad');
  r=planDriveThere(router,a,car,[100,8],{rangeMeters:40});assert.equal(r.reason,'far');
});
test('assisted drive follows the plan to the tapped spot, stops there, and cancels on joystick input',()=>{
  const a=arcadeGraph(graph),router=new AssistRouter(a),events=[];
  const d=new AssistDrive(a,mission,e=>events.push(e));d.setGear(3);
  const r=planDriveThere(router,a,{point:d.point,start:{node:'A',previous:null}},[200,40],{rangeMeters:805});assert.ok(r.ok);
  assert.ok(d.startAssist(r.plan));
  for(let i=0;i<1500&&d.assisting;i++)d.step(.02);
  assert.ok(events.includes('assist_arrived'));assert.equal(d.assisting,false);
  const end=d.point;assert.ok(Math.hypot(end[0]-r.target.point[0],end[1]-r.target.point[1])<3,JSON.stringify(end));
  for(let i=0;i<100;i++)d.step(.02);assert.ok(d.speed<.5);
  // manual override
  const e2=[];const d2=new AssistDrive(a,mission,x=>e2.push(x));d2.setGear(3);
  d2.startAssist(planDriveThere(router,a,{point:d2.point,start:{node:'A',previous:null}},[200,0],{rangeMeters:805}).plan);
  for(let i=0;i<40;i++)d2.step(.02);assert.ok(d2.speed>1);
  d2.setSteer(0,1);assert.equal(d2.assisting,false);assert.ok(e2.includes('assist_cancelled'));
  const e3=[];const d3=new AssistDrive(a,mission,x=>e3.push(x));d3.setGear(3);
  d3.startAssist(planDriveThere(router,a,{point:d3.point,start:{node:'A',previous:null}},[200,0],{rangeMeters:805}).plan);
  for(let i=0;i<40;i++)d3.step(.02);d3.stop();assert.equal(d3.assisting,false);
  for(let i=0;i<60;i++)d3.step(.02);assert.ok(d3.speed<.1);
});
test('assisted drive uses the normal arrival detection (no teleport)',()=>{
  const a=arcadeGraph(graph),router=new AssistRouter(a),events=[];
  const d=new AssistDrive(a,mission,e=>events.push(e));d.setGear(4);
  const plan=router.plan({node:'A',previous:null},{edge:a.edges.find(e=>e.id==='w4:D:E'),along:100},3000);
  plan.stopAlong=Infinity;
  d.startAssist(plan);for(let i=0;i<3000&&d.state!=='arrived';i++)d.step(.02);
  assert.equal(d.state,'arrived');assert.ok(events.includes('arrival'));assert.ok(d.distance>=400,'drove the whole way: '+d.distance);
});
// --- double tap ---
function pointerTarget(){const h={};const el={addEventListener:(t,f)=>{h[t]=f;},contains:n=>n===el};return {el,fire:(t,o)=>h[t]({target:el,pointerId:1,clientX:0,clientY:0,timeStamp:0,...o})};}
test('double tap fires once; pinch, drag, slow taps and far-apart taps do not',()=>{
  const {el,fire}=pointerTarget();let count=0;new DoubleTap(el,{onDouble:()=>count++});
  const tap=(t,x=50,y=50,id=1)=>{fire('pointerdown',{timeStamp:t,clientX:x,clientY:y,pointerId:id});fire('pointerup',{timeStamp:t+60,clientX:x,clientY:y,pointerId:id});};
  tap(0);tap(200);assert.equal(count,1);
  tap(1000);tap(1700);assert.equal(count,1,'too slow');
  tap(3000);tap(3150,200,200);assert.equal(count,1,'too far apart');
  fire('pointerdown',{timeStamp:5000,clientX:10,clientY:10,pointerId:1});fire('pointermove',{timeStamp:5040,clientX:90,clientY:10,pointerId:1});fire('pointerup',{timeStamp:5080,clientX:90,clientY:10,pointerId:1});
  tap(5150,90,10);assert.equal(count,1,'drag then tap');
  fire('pointerdown',{timeStamp:6000,pointerId:1});fire('pointerdown',{timeStamp:6010,pointerId:2});fire('pointerup',{timeStamp:6080,pointerId:2});fire('pointerup',{timeStamp:6090,pointerId:1});
  tap(6150);assert.equal(count,1,'pinch then tap');
  tap(7000);tap(7150);assert.equal(count,2,'works again afterwards');
});
test('double tap respects the accept() guard (dialogs, Discovery World)',()=>{
  const {el,fire}=pointerTarget();let count=0,ok=false;new DoubleTap(el,{onDouble:()=>count++,accept:()=>ok});
  const tap=t=>{fire('pointerdown',{timeStamp:t});fire('pointerup',{timeStamp:t+50});};
  tap(0);tap(150);assert.equal(count,0);ok=true;tap(1000);tap(1150);assert.equal(count,1);
});
