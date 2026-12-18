import {ArcadeDrive} from './arcade-drive.js';
import {pointAt,bearing,angleDelta} from './road-engine.js';

const radians=degrees=>degrees*Math.PI/180;
export function exitBearing(edge){
  const p=pointAt(edge,Math.min(24,edge.length)).point;
  return bearing(edge.points[0],p);
}

// Compare a continuous absolute vector with legal road bearings. A diagonal
// anticipates a side street instead of losing a 45-degree tie to straight ahead.
export function heldExit(choices,heading,intent,incoming=null){
  if(!Number.isFinite(intent))return null;
  const deflection=angleDelta(intent,heading);
  let candidates=choices.map(e=>({e,error:Math.abs(angleDelta(exitBearing(e),intent)),turn:angleDelta(exitBearing(e),heading)}))
    .filter(c=>c.error<radians(74));
  // A shallow service spur is not a shortcut to the intended main street. An
  // explicit sideward input still permits restaurant access and parking lanes.
  if(incoming?.kind!=='service'&&Math.abs(deflection)<radians(65)&&candidates.some(c=>c.e.kind!=='service'&&c.error<radians(66)))
    candidates=candidates.filter(c=>c.e.kind!=='service');
  const turning=candidates.filter(c=>incoming&&Math.abs(deflection)>radians(24)&&Math.abs(deflection)<radians(125)&&
    Math.sign(c.turn)===Math.sign(deflection)&&Math.abs(c.turn)>radians(28)&&Math.abs(c.turn)<radians(135));
  const pool=turning.length?turning:candidates;
  pool.sort((a,b)=>a.error-b.error||Number(a.e.kind==='service')-Number(b.e.kind==='service'));
  return pool[0]?.e||null;
}

export class HeldDrive extends ArcadeDrive {
  reset(){super.reset();this.power=0;this.reverseBlocked=false;}
  setSteer(heading,power=1){
    this.steer=Number.isFinite(heading)&&power>.03?heading:null;
    this.power=this.steer===null?0:Math.min(1,Math.max(0,power));
    this.buffer=null;this.braking=false;this.reversePending=false;this.reverseBlocked=false;
    this.cruise=this.steer!==null;
    if(this.cruise&&!this.edge&&this.state==='waiting')this.depart();
  }
  stop(){this.setSteer(null);this.speed=0;}
  select(id){const selected=super.select(id);if(selected)this.heading=pointAt(this.edge,this.along).heading;return selected;}
  cruiseSpeed(){return this.settings.speed*this.power;}
  brakeRate(){return Math.max(100,this.speed/.18);}
  updateDetour(move,dt){if(this.power>0&&!this.braking)super.updateDetour(move,dt);}
  intendedExit(node=this.node,incoming=this.previous){return heldExit(this.choices(node,incoming),this.heading,this.steer,incoming);}
  depart(){
    if(this.phase==='caught'||this.state==='arrived'||this.steer===null)return false;
    const next=this.intendedExit();
    if(next)return this.select(next.id);
    this.speed=0;this.state='waiting';return false;
  }
  flip(){const intent=this.steer,power=this.power;super.flip();this.steer=intent;this.power=power;this.cruise=intent!==null;}
  step(dt){
    if(this.edge&&this.steer!==null){
      const opposite=Math.abs(angleDelta(this.steer,this.heading))>radians(132);
      if(opposite){
        if(this.field.reverse.has(this.edge.id)){this.reversePending=true;this.braking=true;this.cruise=false;}
        else {this.cruise=false;if(!this.reverseBlocked){this.notify('reverse_unavailable');this.reverseBlocked=true;}}
      }else {this.reversePending=false;this.braking=false;this.cruise=true;this.reverseBlocked=false;}
    }
    super.step(dt);
    if(this.state==='arrived'){this.speed=0;this.steer=null;this.power=0;this.cruise=false;}
  }
  previewTurn(){
    if(!this.edge||this.steer===null||this.reversePending)return 0;
    const left=this.edge.length-this.along;if(left>85)return 0;
    const next=this.intendedExit(this.edge.to,this.edge);if(!next||next.to===this.edge.from)return 0;
    const delta=angleDelta(exitBearing(next),pointAt(this.edge,this.edge.length).heading);
    return Math.max(-1,Math.min(1,delta/radians(90)))*Math.min(1,(85-left)/45);
  }
  restore(saved){const valid=super.restore(saved);if(valid)this.stop();return valid;}
}
