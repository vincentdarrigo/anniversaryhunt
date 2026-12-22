// Campaign progress: pure data helpers, no DOM, no driving-engine knowledge.
// Progress, drive saves, personal records and driving settings live under separate keys:
//   progress  our_world:christmas:campaign:<id>:progress:v1   (this file)
//   drive     our_world:christmas:<mission>:roadtrip:v4        (per-mission pose; restart-safe)
//   records   our_world:christmas:records:roadtrip:v1
//   settings  our_world:christmas:settings:v1
export const PROGRESS_VERSION=1;
export const progressKey=id=>`our_world:christmas:campaign:${id}:progress:v1`;

export function newProgress(campaignId){
  return {version:PROGRESS_VERSION,campaignId,completed:{},visited:[],position:null,scenesSeen:[],pending:null,
    flags:{campaignComplete:false,freeRoamUnlocked:false,fastTravelUnlocked:false},updatedAt:null};
}
const isObject=v=>v&&typeof v==='object'&&!Array.isArray(v);
export function normalizeProgress(raw,campaignId,missionIds){
  const base=newProgress(campaignId);if(!isObject(raw)||raw.campaignId!==campaignId)return base;
  const valid=c=>isObject(c)&&Number.isFinite(c.time)&&Number.isFinite(c.distance);
  const completed={};
  for(const id of missionIds){const c=raw.completed?.[id];if(valid(c))completed[id]={...c};}
  // Missions unlock strictly in order: anything after the first gap is not counted.
  const ordered={};for(const id of missionIds){if(!completed[id])break;ordered[id]=completed[id];}
  const allVisits=(Array.isArray(raw.visited)?raw.visited:[]).filter(v=>isObject(v)&&typeof v.mission==='string');
  const visited=allVisits.filter(v=>ordered[v.mission]);
  // A reordered route never destroys a save: finishes that no longer fit the order (or belong to stops that left the
  // route) are kept here, untouched, instead of being deleted. They are history only; they never skip a stop.
  const archived=isObject(raw.archived)?Object.fromEntries(Object.entries(raw.archived).filter(([,a])=>isObject(a)&&valid(a.completed))):{};
  for(const [id,c] of Object.entries(isObject(raw.completed)?raw.completed:{}))
    if(!ordered[id]&&valid(c)&&!archived[id])archived[id]={completed:{...c},visited:allVisits.filter(v=>v.mission===id),archivedAt:new Date().toISOString()};
  return {...base,completed:ordered,visited,...(Object.keys(archived).length?{archived}:{}),
    position:isObject(raw.position)&&Array.isArray(raw.position.point)&&raw.position.point.every(Number.isFinite)?raw.position:null,
    scenesSeen:(Array.isArray(raw.scenesSeen)?raw.scenesSeen:[]).filter(x=>typeof x==='string'),
    pending:typeof raw.pending==='string'&&ordered[raw.pending]?raw.pending:null,
    flags:{...base.flags,...(isObject(raw.flags)?Object.fromEntries(Object.entries(raw.flags).filter(([,v])=>typeof v==='boolean')):{})},updatedAt:raw.updatedAt||null};
}
// The first unfinished mission, or the mission whose arrival sequence was interrupted.
export function activeMissionId(progress,missionIds){
  if(progress.pending&&missionIds.includes(progress.pending))return progress.pending;
  return missionIds.find(id=>!progress.completed[id])||null;
}
// Idempotent: replaying a finished mission never re-unlocks, re-visits or overwrites the first result.
export function registerArrival(progress,mission,run,arrival,now=new Date().toISOString()){
  if(progress.completed[mission.id])return {progress,first:false};
  const next={...progress,completed:{...progress.completed,[mission.id]:{at:now,time:run.time,distance:run.distance,lives:run.lives,
    hints:run.hints,hintsUsed:run.hints>0,maxGearUsed:run.maxGearUsed??null,destination:arrival.stop,node:arrival.node}},
    visited:[...progress.visited,{mission:mission.id,stop:arrival.stop,name:arrival.name||null,node:arrival.node,point:[...arrival.point],at:now,...(arrival.origin?{origin:arrival.origin,graphKey:arrival.graphKey}:{} )}],
    position:{mission:mission.id,node:arrival.node,point:[...arrival.point],stop:arrival.stop},pending:mission.id,updatedAt:now};
  return {progress:next,first:true};
}
export function finishSequence(progress,missionId,campaignComplete=false){
  const flags={...progress.flags};
  if(campaignComplete){flags.campaignComplete=true;flags.freeRoamUnlocked=true;flags.fastTravelUnlocked=true;}
  return {...progress,pending:progress.pending===missionId?null:progress.pending,flags};
}
export function markSeen(progress,key){return progress.scenesSeen.includes(key)?progress:{...progress,scenesSeen:[...progress.scenesSeen,key]};}
// Seam for the future fast-travel UI: every previously reached stop is a drivable node.
export function fastTravelTargets(progress){
  if(!progress.flags.fastTravelUnlocked)return [];
  return progress.visited.map(v=>({mission:v.mission,stop:v.stop,node:v.node,point:[...v.point]}));
}
export function progressSummary(progress,missionIds){
  const done=missionIds.filter(id=>progress.completed[id]).length;return {done,total:missionIds.length,active:activeMissionId(progress,missionIds)};
}
export function load(storage,campaignId,missionIds){
  try{return normalizeProgress(JSON.parse(storage.getItem(progressKey(campaignId))),campaignId,missionIds);}catch{return newProgress(campaignId);}
}
export function save(storage,progress){try{storage.setItem(progressKey(progress.campaignId),JSON.stringify(progress));return true;}catch{return false;}}
