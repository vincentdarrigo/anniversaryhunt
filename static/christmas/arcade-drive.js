import {RoadDrive,pointAt,angleDelta,allowedTurn,segmentLength} from './road-engine.js';
import {RoadDistance} from './road-distance.js';
import {DetourMonitor,normalizeSettings} from './detours.js';

// CH-01's original RoadDrive remains intact. Arcade movement reuses its graph,
// interpolation, restrictions and snapshot validation without intersection panels.
export class ArcadeDrive extends RoadDrive {
  constructor(graph,mission,notify=()=>{},settings={}){
    super(graph,mission,notify);this.field=new RoadDistance(graph,mission.arrivalNode);
    this.configure(settings);this.reset();
  }
  configure(settings){this.settings=normalizeSettings(settings);}
  reset(){
    super.reset();this.cruise=false;this.braking=false;this.reversePending=false;this.steer=null;
    this.buffer=null;this.clock=0;this.phase='playing';this.pursuitTime=0;this.fragments=[];this.fragmentStart=0;
    this.trail=[];this.hints=0;
    if(this.field)this.detour=new DetourMonitor(this.remaining(),this.settings,event=>this.onDetour(event));
  }
  onDetour(event){this.notify(event);if(event==='lives_exhausted'){this.phase='pursuit';this.pursuitTime=0;this.notify('pursuit_started');}}
  remaining(){return this.field?.remaining(this)??null;}
  cruiseSpeed(){return this.settings.speed;}
  brakeRate(){return 65;}
  updateDetour(move,dt){this.detour?.update(this.remaining(),move,dt);}
  setSteer(heading){
    this.steer=Number.isFinite(heading)?heading:null;
    if(this.steer===null)return;
    this.buffer={heading:this.steer,expires:this.clock+7,distance:this.distance+180};this.cruise=true;this.braking=false;
    if(!this.edge&&this.state==='waiting')this.depart();
  }
  brake(held=true){this.braking=held;if(held){this.cruise=false;this.buffer=null;this.steer=null;}}
  select(id){const speed=this.speed;const yes=super.select(id);if(yes){this.fragmentStart=0;this.speed=speed;this.cruise=true;}return yes;}
  natural(){
    const forward=this.choices().filter(e=>!this.previous||e.to!==this.previous.from)
      .map(e=>({e,delta:Math.abs(angleDelta(pointAt(e,0).heading,this.heading))})).sort((a,b)=>a.delta-b.delta);
    // Never choose an arbitrary fork. A single bend is natural only under 70°;
    // among branches a clear straight exit under 38° gets right of way.
    if(forward.length===1&&forward[0].delta<Math.PI*.39)return forward[0].e;
    if(forward[0]?.delta<Math.PI*.21 && (!forward[1]||forward[1].delta-forward[0].delta>.22))return forward[0].e;
    return null;
  }
  depart(){
    if(this.phase==='caught'||this.state==='arrived')return false;
    if(this.buffer&&(this.clock>this.buffer.expires||this.distance>this.buffer.distance))this.buffer=null;
    const intended=this.steer??this.buffer?.heading;
    if(intended!==undefined&&intended!==null){
      const choices=this.choices().map(e=>({e,delta:Math.abs(angleDelta(pointAt(e,0).heading,intended))})).sort((a,b)=>a.delta-b.delta);
      if(choices[0]?.delta<Math.PI*.28){this.buffer=null;return this.select(choices[0].e.id);}
    }
    const next=this.natural();if(next&&this.cruise)return this.select(next.id);
    this.speed=0;this.cruise=false;this.state='waiting';this.notify('safe_stop');return false;
  }
  closeFragment(){
    if(this.edge&&this.along-this.fragmentStart>.0001)this.fragments.push({edgeId:this.edge.id,start:this.fragmentStart,end:this.along});
    this.fragmentStart=this.along;
  }
  reverse(){
    if(this.phase==='caught'||this.state==='arrived')return false;
    if(this.edge&&!this.field.reverse.has(this.edge.id)){this.notify('reverse_unavailable');return false;}
    if(!this.edge){const reverse=this.choices().filter(e=>Math.abs(angleDelta(pointAt(e,0).heading,this.heading))>Math.PI*.75)[0];
      if(reverse){this.cruise=true;return this.select(reverse.id);}this.notify('reverse_unavailable');return false;}
    this.reversePending=true;this.braking=true;this.cruise=false;return true;
  }
  flip(){
    const old=this.edge,reverse=this.field.reverse.get(old.id);if(!reverse)return;
    this.closeFragment();this.edge=reverse;this.node=reverse.from;this.along=Math.max(0,reverse.length-this.along);
    this.fragmentStart=this.along;this.heading=pointAt(reverse,this.along).heading;
    this.reversePending=false;this.braking=false;this.buffer=null;this.steer=null;this.cruise=true;this.notify('reverse');
  }
  step(dt){
    dt=Math.min(.05,Math.max(0,dt));if(this.state==='arrived'||this.phase==='caught')return;
    this.clock+=dt;this.elapsed+=dt;
    if(this.phase==='pursuit'){this.pursuitTime+=dt;if(this.pursuitTime>=9){this.phase='caught';this.speed=0;this.notify('player_caught');return;}}
    if(!this.edge){if(this.cruise)this.depart();return;}
    const remaining=this.edge.length-this.along;
    let target=this.cruise&&!this.braking?this.cruiseSpeed():0;
    const upcoming=this.choices(this.edge.to,this.edge).filter(e=>e.to!==this.edge.from);
    if(!upcoming.length)target=Math.min(target,Math.sqrt(Math.max(0,remaining)*45));
    const acceleration=target>this.speed?22:this.brakeRate();
    this.speed+=Math.sign(target-this.speed)*Math.min(Math.abs(target-this.speed),acceleration*dt);
    if(this.reversePending&&this.speed<.01){this.flip();return;}
    const move=Math.min(remaining,this.speed*dt);this.along+=move;this.distance+=move;
    const pose=pointAt(this.edge,this.along);this.point=pose.point;this.heading=pose.heading;
    this.updateDetour(move,dt);
    if(move>.01){this.trail.push({point:[...this.point],heading:this.heading,time:this.clock});if(this.trail.length>1800)this.trail.shift();}
    if(remaining-move>.001)return;
    const completed=this.edge;this.closeFragment();this.node=completed.to;this.point=[...this.graph.nodes[this.node]];
    this.path.push(completed.id);this.previous=completed;this.edge=null;this.along=0;this.fragmentStart=0;this.state='waiting';
    this.notify('road_segment');
    const arrival=this.mission.arrivalPoint||this.graph.nodes[this.mission.arrivalNode];
    if(this.node===this.mission.arrivalNode&&segmentLength(this.point,arrival)<=this.mission.arrivalTolerance){this.state='arrived';this.notify('arrival');return;}
    if(this.cruise&&!this.braking)this.depart();
  }
  journey(){const fragments=this.fragments.map(f=>({...f}));if(this.edge&&this.along-this.fragmentStart>.0001)fragments.push({edgeId:this.edge.id,start:this.fragmentStart,end:this.along});return fragments;}
  save(){return {...super.save(),version:2,settings:this.settings,fragments:this.journey(),distance:this.distance,
    detour:this.detour?.save(),hints:this.hints,phase:this.phase,pursuitTime:this.pursuitTime};}
  restore(saved){
    if(saved?.version===1){const ok=super.restore(saved);if(!ok)return false;
      this.fragments=this.path.map(id=>({edgeId:id,start:0,end:this.edges.get(id).length}));this.fragmentStart=0;
      this.detour=new DetourMonitor(this.remaining(),this.settings,event=>this.onDetour(event));this.cruise=false;return true;}
    if(saved?.version!==2||saved.missionId!==this.mission.id||saved.graphVersion!==this.mission.graphVersion||!Array.isArray(saved.fragments)||saved.fragments.length>20000)return false;
    let previous=null,end=0,total=0;
    let rescues=0;
    for(const f of saved.fragments){
      if(f.type==='rescue'){const proof=this.rescueProof?.(f,previous,end);if(!proof||++rescues>3)return false;previous=proof.edge;end=proof.end;total+=proof.length;continue;}
      const e=this.edges.get(f.edgeId);
      if(!e||!Number.isFinite(f.start)||!Number.isFinite(f.end)||f.start<0||f.end>e.length+.01||f.end<f.start)return false;
      if(!previous){if(e.from!==this.mission.start.node||f.start>.01)return false;}
      else {const same=e.id===previous.id&&Math.abs(f.start-end)<.02;
        const join=end>=previous.length-.02&&f.start<.02&&previous.to===e.from&&allowedTurn(previous,e,this.graph.restrictions);
        const reverse=this.field.reverse.get(previous.id)?.id===e.id&&Math.abs(f.start+end-e.length)<.05;
        if(!same&&!join&&!reverse)return false;}
      total+=f.end-f.start;previous=e;end=f.end;
    }
    const active=saved.edgeId?this.edges.get(saved.edgeId):null;
    if(active){if(!Number.isFinite(saved.along)||saved.along<0||saved.along>active.length)return false;
      if(previous&&!(active.id===previous.id&&Math.abs(saved.along-end)<.02)&&
        !(end>=previous.length-.02&&saved.along<.02&&active.from===previous.to)&&
        !(this.field.reverse.get(previous.id)?.id===active.id&&Math.abs(saved.along+end-active.length)<.05))return false;
      if(!previous&&(active.from!==this.mission.start.node||saved.along>.01))return false;}
    if(!active&&previous&&end<previous.length-.02)return false;
    this.configure(saved.settings);this.fragments=saved.fragments.map(f=>({...f}));this.path=this.fragments.filter(f=>f.type!=='rescue'&&f.end>=this.edges.get(f.edgeId).length-.02).map(f=>f.edgeId);
    this.edge=active;this.along=active?saved.along:0;this.fragmentStart=this.along;this.previous=previous;this.node=active?active.from:previous?.to||this.mission.start.node;
    const pose=active?pointAt(active,this.along):previous?pointAt(previous,end):null;
    this.point=pose?pose.point:[...this.graph.nodes[this.node]];if(pose)this.heading=pose.heading;
    this.distance=total;this.elapsed=Number.isFinite(saved.elapsed)?Math.max(0,saved.elapsed):0;this.clock=this.elapsed;
    this.hints=Number.isInteger(saved.hints)?Math.max(0,saved.hints):0;
    this.state=!active&&this.node===this.mission.arrivalNode?'arrived':active?'driving':'waiting';this.cruise=false;this.speed=0;
    this.phase=['playing','pursuit','caught'].includes(saved.phase)?saved.phase:'playing';this.pursuitTime=Math.max(0,Math.min(9,saved.pursuitTime||0));
    this.detour=new DetourMonitor(this.remaining(),this.settings,event=>this.onDetour(event));this.detour.restore(saved.detour);return true;
  }
}
