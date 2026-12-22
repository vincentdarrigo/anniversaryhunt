import {RoadTripDrive} from './road-trip-drive.js';
import {pointAt} from './road-engine.js';

// RoadTripDrive plus "Drive There": follows a pre-planned list of road edges using the normal
// engine (same snapping, turns, speed limits, detour monitor and arrival detection).
// Any player input or stop cancels it at once. It never teleports.
export class AssistDrive extends RoadTripDrive {
  reset(){super.reset();this.assist=null;}
  get assisting(){return !!this.assist;}
  startAssist(plan,{minGear=2}={}){
    if(!plan||!Array.isArray(plan.edges)||!plan.edges.length||this.state==='arrived'||this.phase==='caught')return false;
    this.assist={edges:[...plan.edges],stopAlong:plan.stopAlong,minGear,flip:!!plan.flip,base:this.path.length};
    this.steer=null;this.buffer=null;this.power=1;this.cruise=true;this.braking=false;this.reverseBlocked=false;
    if(plan.flip&&this.edge){this.reversePending=true;this.braking=true;this.cruise=false;}
    else if(this.edge&&this.assist.edges[0]!==this.edge.id){this.assist=null;return false;}
    this.notify('assist_started');
    if(!this.edge&&this.state==='waiting')this.depart();
    return true;
  }
  cancelAssist(reason='cancelled'){
    if(!this.assist)return false;
    this.assist=null;this.reversePending=false;this.braking=false;this.cruise=false;this.power=0;this.steer=null;
    this.releaseDecel=Math.max(100,this.speed/.25);this.notify(`assist_${reason}`);return true;
  }
  stop(){this.cancelAssist('cancelled');super.stop();}
  setSteer(heading,power=1){
    if(this.assist){if(!Number.isFinite(heading)||!(power>.03))return;this.cancelAssist('cancelled');}
    super.setSteer(heading,power);
  }
  gearMultiplier(){const gear=this.assist?Math.max(this.gear,this.assist.minGear):this.gear;return this.multipliers[gear];}
  // The planned edge that follows the one being driven (or, when stopped at a junction, the next one to take).
  nextPlanned(node=this.node,incoming=this.previous){
    const plan=this.assist;if(!plan)return null;
    const wanted=plan.edges[this.path.length-plan.base+(this.edge?1:0)]??null;
    return wanted?this.choices(node,incoming).find(e=>e.id===wanted)||null:null;
  }
  intendedExit(node=this.node,incoming=this.previous){return this.assist?this.nextPlanned(node,incoming):super.intendedExit(node,incoming);}
  depart(){
    if(!this.assist)return super.depart();
    if(this.phase==='caught'||this.state==='arrived')return false;
    const next=this.nextPlanned();
    if(next)return this.select(next.id);
    this.endAssist();return false;
  }
  endAssist(){this.assist=null;this.cruise=false;this.power=0;this.steer=null;this.reversePending=false;this.braking=false;this.releaseDecel=Math.max(100,this.speed/.25);this.notify('assist_arrived');}
  cruiseSpeed(){
    const base=super.cruiseSpeed();
    if(!this.assist||!this.edge)return base;
    const service=this.edge.kind==='service'?13:Infinity;
    const last=this.edge.id===this.assist.edges[this.assist.edges.length-1];
    const left=last?Math.max(this.assist.stopAlong,0)-this.along:Infinity;
    return Math.min(base,service,Math.sqrt(Math.max(0,left)*60)+1.5);
  }
  step(dt){
    const plan=this.assist;
    if(plan){
      if(this.edge&&!this.reversePending&&plan.edges[this.path.length-plan.base]!==this.edge.id){this.cancelAssist('cancelled');}
      else if(!this.reversePending){this.power=1;this.cruise=true;this.braking=false;this.steer=null;}
    }
    super.step(dt);
    const zone=this.mission.arrivalAccess;
    if(zone&&this.edge&&this.distance>1&&this.state!=='arrived'&&zone.edges.includes(this.edge.id.replace(/~rv$/,''))&&Math.hypot(this.point[0]-zone.center[0],this.point[1]-zone.center[1])<=zone.radius){
      this.state='arrived';this.speed=0;this.cruise=false;this.assist=null;this.notify('arrival');
    }
    if(this.assist){
      const last=this.edge&&this.edge.id===this.assist.edges[this.assist.edges.length-1];
      if(this.state==='arrived')this.assist=null;
      else if(last&&this.edge&&this.assist.stopAlong<this.edge.length-.5&&this.along>=this.assist.stopAlong-.4)this.endAssist();
      else if(!this.edge&&this.state==='waiting'&&!this.nextPlanned())this.endAssist();
    }
  }
  save(){return {...super.save(),mode:this.graph.arcade?'arcade':'realistic'};}
}
