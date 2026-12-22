import {AssistDrive} from './assist-drive.js';
import {snapCandidates} from './assist.js';
import {pointAt} from './road-engine.js';

const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const nearBox=(points,p,r)=>{let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;for(const q of points){x0=Math.min(x0,q[0]);x1=Math.max(x1,q[0]);z0=Math.min(z0,q[1]);z1=Math.max(z1,q[1]);}return x0<=p[0]+r&&x1>=p[0]-r&&z0<=p[1]+r&&z1>=p[1]-r;};
function crosses(a,b,c,d){const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);return cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0;}
export function safeRescueStep(a,b,graph,water={},startWay=null){
  for(const flat of [...(water.areas||[]),...(water.lines||[])]){
    const points=[];for(let i=0;i<flat.length;i+=2)points.push([flat[i],flat[i+1]]);
    for(let i=1;i<points.length;i++)if(crosses(a,b,points[i-1],points[i]))return false;
    if((water.areas||[]).includes(flat)&&points.length>2&&crosses(a,b,points.at(-1),points[0]))return false;
  }
  for(const e of graph.edges)if(['motorway','trunk','primary'].includes(e.kind)&&e.wayId!==startWay)
    for(let i=1;i<e.points.length;i++)if(crosses(a,b,e.points[i-1],e.points[i]))return false;
  return true;
}
export function rescueProof(f,edges,previous,end,start,graph,water={}){
  if(f?.type!=='rescue'||!Array.isArray(f.points)||f.points.length<2||f.points.length>100||!f.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))return null;
  const from=edges.get(f.fromEdge),to=edges.get(f.toEdge);if(!from||!to||!Number.isFinite(f.fromAlong)||!Number.isFinite(f.toAlong)||f.fromAlong<0||f.fromAlong>from.length||f.toAlong<0||f.toAlong>to.length)return null;
  if(previous?from.id!==previous.id||Math.abs(f.fromAlong-end)>.05:from.from!==start||f.fromAlong>.02)return null;
  const a=pointAt(from,f.fromAlong).point,b=pointAt(to,f.toAlong).point;
  if(dist(a,f.points[0])>.1||dist(b,f.points.at(-1))>.1||!Number.isFinite(f.duration)||f.duration<=0||f.duration>15)return null;
  let length=0;for(let i=1;i<f.points.length;i++){length+=dist(f.points[i-1],f.points[i]);if(dist(a,f.points[i])>60||!safeRescueStep(f.points[i-1],f.points[i],graph,water,from.wayId))return null;}
  return length<=60&&length<=f.duration*4+8?{edge:to,end:f.toAlong,length}:null;
}

export class RescueDrive extends AssistDrive {
  reset(){super.reset();this.rescue=null;this.rescueCharges=3;}
  remaining(){return this.rescue?null:super.remaining();}
  startRescue(){
    if(this.rescue||this.rescueCharges<=0||this.state==='arrived'||this.phase==='caught'||['motorway','trunk'].includes(this.edge?.kind))return false;
    this.stop();const anchor=this.edge?{edge:this.edge,along:this.along}:this.choices()[0]?{edge:this.choices()[0],along:0}:null;if(!anchor)return false;
    if(!this.edge){this.edge=anchor.edge;this.along=0;this.fragmentStart=0;this.state='driving';this.fragments.push({edgeId:this.edge.id,start:0,end:0});}
    this.closeFragment();const safe=this.save();this.rescueCharges--;
    this.rescue={safe,anchor,point:[...this.point],points:[[...this.point]],duration:0,length:0,heading:null,power:0};this.notify('rescue_started');return true;
  }
  stop(){if(this.rescue){this.rescue.heading=null;this.rescue.power=0;this.speed=0;}else super.stop();}
  setSteer(heading,power=1){if(this.rescue){this.rescue.heading=Number.isFinite(heading)?heading:null;this.rescue.power=Number.isFinite(heading)&&this.gear>0?Math.min(1,power):0;}else super.setSteer(heading,power);}
  rescueProof(f,previous,end){return rescueProof(f,this.edges,previous,end,this.mission.start.node,this.graph,this.rescueWater);}
  step(dt){
    if(!this.rescue){super.step(dt);return;}
    const r=this.rescue;dt=Math.max(0,Math.min(.05,dt));r.duration+=dt;this.clock+=dt;this.elapsed+=dt;
    if(r.duration>=15||r.length>=52){this.cancelRescue();return;}
    this.speed=r.heading===null?0:4*r.power;if(!this.speed)return;
    const next=[this.point[0]+Math.sin(r.heading)*this.speed*dt,this.point[1]-Math.cos(r.heading)*this.speed*dt];
    if(!r.localGraph){r.localGraph={...this.graph,edges:this.graph.edges.filter(e=>nearBox(e.points,r.point,80))};r.water={};for(const kind of ['areas','lines'])r.water[kind]=(this.rescueWater?.[kind]||[]).filter(flat=>{const pts=[];for(let i=0;i<flat.length;i+=2)pts.push([flat[i],flat[i+1]]);return nearBox(pts,r.point,80);});}
    if(!safeRescueStep(this.point,next,r.localGraph,r.water,r.anchor.edge.wayId))return;
    r.length+=dist(this.point,next);this.point=next;this.heading=r.heading;
    if(dist(r.points.at(-1),next)>1)r.points.push([...next]);
    if(r.length<5)return;
    const target=snapCandidates(r.localGraph,next,5,6).find(t=>this.field.after.has(t.edge.id)&&dist(t.point,r.point)<=55&&safeRescueStep(next,t.point,r.localGraph,r.water,r.anchor.edge.wayId));
    if(target){
      const f={type:'rescue',fromEdge:r.anchor.edge.id,fromAlong:r.anchor.along,toEdge:target.edge.id,toAlong:target.along,points:[...r.points,[...next],target.point],duration:r.duration};
      const proof=rescueProof(f,this.edges,r.anchor.edge,r.anchor.along,this.mission.start.node,this.graph,this.rescueWater);
      if(!proof)return;
      this.fragments.push(f);this.distance+=proof.length;this.edge=target.edge;this.node=target.edge.from;this.along=target.along;this.fragmentStart=this.along;this.point=[...target.point];this.state='driving';this.rescue=null;super.stop();this.notify('rescue_reconnected');
    }
  }
  cancelRescue(){const r=this.rescue;if(!r)return;const charges=this.rescueCharges;this.rescue=null;super.restore(r.safe);this.rescueCharges=charges;this.notify('rescue_recovered');}
  save(){if(this.rescue)return {...this.rescue.safe,rescueCharges:this.rescueCharges};return {...super.save(),rescueCharges:this.rescueCharges};}
  restore(saved){this.rescue=null;const ok=super.restore(saved);if(ok)this.rescueCharges=Number.isInteger(saved.rescueCharges)?Math.max(0,Math.min(3,saved.rescueCharges)):3;return ok;}
}
