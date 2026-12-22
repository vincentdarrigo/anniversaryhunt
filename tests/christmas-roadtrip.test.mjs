import test from 'node:test';
import assert from 'node:assert/strict';
import {RoadTripDrive,DEFAULT_GEARS,gearMultipliers} from '../static/christmas/road-trip-drive.js';
import {HeldDrive} from '../static/christmas/held-drive.js';
import {PersonalRecords} from '../static/christmas/records.js';

function fixture(){const nodes={h:[0,0],a:[0,-800],b:[100,-800],goal:[100,-900],n:[0,-900],s:[0,3000]},edges=[];
 const road=(from,to,id)=>{const e={id,from,to,wayId:id,name:id,kind:'residential',length:Math.hypot(nodes[to][0]-nodes[from][0],nodes[to][1]-nodes[from][1]),points:[nodes[from],nodes[to]]};edges.push(e,{...e,id:id+'r',from:to,to:from,points:e.points.toReversed()});};
 road('h','a','ha');road('a','b','ab');road('b','goal','bg');road('a','n','an');road('n','goal','ng');road('h','s','hs');return {graph:{nodes,edges,restrictions:[]},mission:{id:'trip-fixture',graphVersion:'v',start:{node:'h'},arrivalNode:'goal',arrivalTolerance:5}};}
function make(){const {graph,mission}=fixture();return new RoadTripDrive(graph,mission,()=>{},{speed:50});}
function step(d,seconds){for(let i=0;i<seconds*60;i++)d.step(1/60);}

test('highway compression is configurable, bounded and preserves hold-to-stop',()=>{
 const {graph,mission}=fixture();graph.edges.forEach(e=>e.kind='motorway');mission.transmission={highwayMultiplier:100};
 const d=new RoadTripDrive(graph,mission,()=>{},{speed:50});d.setGear(5);d.setSteer(0);d.edge=graph.edges.find(e=>e.id==='hs');d.along=0;d.node='h';d.heading=Math.PI;
 d.intendedExit=()=>({...d.edge,points:[[0,3000],[0,6000]]});d.power=1;
 assert.equal(d.cruiseSpeed(),3000);d.setGear(3);assert.equal(d.cruiseSpeed(),50);
 d.setGear(5);d.speed=600;d.setSteer(null);step(d,.7);assert.equal(d.speed,0);const at=[...d.point];step(d,1);assert.deepEqual(d.point,at);
});

test('all six gears have configurable bounded monotonic multipliers',()=>{
 assert.deepEqual(gearMultipliers([0,.2,.5,1,2,4]),[0,.2,.5,1,2,4]);assert.deepEqual(gearMultipliers([0,1,1,2,3,4]),DEFAULT_GEARS);
 const d=make();for(let gear=0;gear<=5;gear++){assert.ok(d.setGear(gear));assert.equal(d.gear,gear);const point=[...d.point];d.setSteer(0);assert.deepEqual(d.point,point);assert.equal(d.cruiseSpeed(),gear?50*DEFAULT_GEARS[gear]:0);}
});
test('Neutral stays stationary even with directional input; a fresh input is required after shifting out',()=>{
 const d=make();d.setGear(0);d.setSteer(0);step(d,5);assert.equal(d.distance,0);d.setGear(5);step(d,2);assert.equal(d.distance,0);d.setSteer(0);step(d,1);assert.ok(d.distance>0);
});
test('each forward gear limits speed and release stops promptly at maximum gear',()=>{
 for(let gear=1;gear<=5;gear++){const d=make();d.setGear(gear);d.setSteer(0);step(d,5);assert.ok(d.speed<=50*DEFAULT_GEARS[gear]+.01);assert.ok(d.distance>0);d.setSteer(null);step(d,.65);assert.equal(d.speed,0);const distance=d.distance;step(d,2);assert.equal(d.distance,distance);}
});
test('shifting changes neither geographical position nor odometer',()=>{
 const d=make();d.setSteer(0);step(d,1);const p=[...d.point],distance=d.distance;d.setGear(5);assert.deepEqual(d.point,p);assert.equal(d.distance,distance);d.setGear(0);assert.deepEqual(d.point,p);assert.equal(d.distance,distance);assert.equal(d.speed,0);
});
test('gear five slows before an anticipated sharp turn and completes a connected journey',()=>{
 const d=make();d.setGear(5);d.setSteer(0);while(d.along<650)d.step(1/60);assert.ok(d.speed>100);d.setSteer(Math.PI/4);
 let corner;for(let i=0;i<1000&&d.edge.id==='ha';i++){d.step(1/60);if(d.edge?.id==='ab')corner=d.speed;}
 assert.ok(corner<30);assert.equal(d.edge.id,'ab');d.setSteer(0);step(d,15);assert.equal(d.state,'arrived');assert.ok(Math.abs(d.distance-1000)<.001);assert.equal(d.remaining(),0);assert.equal(d.detour.lives,3);
});
test('high speed cannot skip tiny connected segments or arrival',()=>{
 const nodes={},edges=[];for(let i=0;i<=100;i++)nodes[i]=[0,-i];for(let i=0;i<100;i++)edges.push({id:String(i),wayId:String(i),from:String(i),to:String(i+1),name:'Tiny road',length:1,points:[nodes[i],nodes[i+1]]});
 const d=new RoadTripDrive({nodes,edges,restrictions:[]},{id:'tiny',graphVersion:'v',start:{node:'0'},arrivalNode:'100',arrivalTolerance:5},()=>{},{speed:50});d.setGear(5);d.setSteer(0);step(d,10);
 assert.equal(d.state,'arrived');assert.equal(d.path.length,100);assert.equal(d.distance,100);assert.equal(d.remaining(),0);
});
test('high-speed sustained detour charges once; Neutral cannot accrue travel or penalties',()=>{
 const d=make();d.setGear(5);d.setSteer(Math.PI);step(d,14);assert.equal(d.detour.lives,2);d.setGear(0);const distance=d.distance;step(d,50);assert.equal(d.distance,distance);assert.equal(d.detour.lives,2);
});
test('gear snapshots restore the same position and import old held saves with a safe default',()=>{
 const {graph,mission}=fixture(),d=new RoadTripDrive(graph,mission);d.setGear(4);d.setSteer(0);step(d,1);const saved=d.save(),copy=new RoadTripDrive(graph,mission);assert.ok(copy.restore(saved));assert.deepEqual(copy.point,d.point);assert.equal(copy.gear,4);assert.equal(copy.power,0);
 const old=new HeldDrive(graph,mission);old.setSteer(0);step(old,1);const imported=new RoadTripDrive(graph,mission);assert.ok(imported.restore(old.save()));assert.equal(imported.gear,2);assert.deepEqual(imported.point,old.point);
});
test('road trip record namespace preserves historical records independently',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},legacy=new PersonalRecords(storage),trip=new PersonalRecords(storage,'roadtrip');legacy.add('one',{}, {time:20,distance:100,lives:3,hints:0});trip.add('one',{}, {time:10,distance:100,lives:3,hints:0});assert.equal(legacy.get('one',{}).fastest.time,20);assert.equal(trip.get('one',{}).fastest.time,10);
});
