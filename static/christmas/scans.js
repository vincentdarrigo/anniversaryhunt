// Navigation scans: pure state helpers (no DOM, no THREE). Three charges per mission; a trail is only a polyline.
export const MAX_CHARGES=3,TRAIL_LIFETIME=600,TRAIL_REACHED=45;
export const scanKey=missionId=>`our_world:christmas:${missionId}:scans:v1`;
const finitePoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
export function newScans(){return {charges:MAX_CHARGES,trail:null,used:0};}
export function normalizeScans(raw){
  const base=newScans();if(!raw||typeof raw!=='object')return base;
  const charges=Number.isInteger(raw.charges)?Math.max(0,Math.min(MAX_CHARGES,raw.charges)):MAX_CHARGES;
  let trail=null;
  if(raw.trail&&Array.isArray(raw.trail.points)&&raw.trail.points.length>=2&&raw.trail.points.length<=2000&&raw.trail.points.every(finitePoint)&&Number.isFinite(raw.trail.age))
    trail={points:raw.trail.points.map(p=>[p[0],p[1]]),age:Math.max(0,raw.trail.age),scale:['local','regional','long'].includes(raw.trail.scale)?raw.trail.scale:'local'};
  return {charges,trail,used:Number.isInteger(raw.used)&&raw.used>=0?raw.used:0};
}
export const canScan=s=>s.charges>0;
// A scan is only spent once the server has actually returned a trail.
export function applyScan(s,result){
  if(!canScan(s)||!result||!Array.isArray(result.points)||result.points.length<2||!result.points.every(finitePoint))return s;
  return {charges:s.charges-1,used:s.used+1,trail:{points:result.points.map(p=>[p[0],p[1]]),age:0,scale:result.scale||'local'}};
}
export const replenish=s=>({charges:MAX_CHARGES,trail:null,used:s.used});
export const clearTrail=s=>({...s,trail:null});
// Trails are temporary: they expire with driving time, or once the car reaches the end of the revealed stretch.
export function ageTrail(s,seconds,point){
  if(!s.trail)return s;const end=s.trail.points[s.trail.points.length-1],age=s.trail.age+seconds;
  if(age>=TRAIL_LIFETIME||(point&&Math.hypot(point[0]-end[0],point[1]-end[1])<TRAIL_REACHED))return {...s,trail:null};
  return {...s,trail:{...s.trail,age}};
}
// Longest trail the client will draw: guidance must never approach the whole route.
export function trailLength(points){let n=0;for(let i=1;i<points.length;i++)n+=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);return n;}
