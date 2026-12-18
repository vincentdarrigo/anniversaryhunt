// Deterministic road movement, independent of rendering, content and providers.
export const angleDelta = (a, b) => Math.atan2(Math.sin(a-b), Math.cos(a-b));
export const bearing = (a, b) => Math.atan2(b[0]-a[0], -(b[1]-a[1]));
export const segmentLength = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1]);

export function allowedTurn(incoming, edge, restrictions) {
  // Arcade reversals are synthetic edges: no real-world turn rule describes them.
  if (!incoming || incoming.synthetic || edge.synthetic) return true;
  return !restrictions.some(r => {
    if(r.active===false)return false;
    if (r.via !== edge.from || r.fromWay !== incoming.wayId) return false;
    const same = r.toWay === edge.wayId;
    if (r.type === 'no_u_turn') return same && incoming.from === edge.to;
    return (r.type.startsWith('only_') && !same) || (r.type.startsWith('no_') && same);
  });
}

export function pointAt(edge, distance) {
  let left = Math.max(0, distance);
  for (let i=1; i<edge.points.length; i++) {
    const a=edge.points[i-1], b=edge.points[i], length=segmentLength(a,b);
    if (left <= length || i === edge.points.length-1) {
      const t=Math.min(1,left/(length||1));
      return {point:[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t], heading:bearing(a,b)};
    }
    left -= length;
  }
  return {point:edge.points[0],heading:0};
}

export class RoadDrive {
  constructor(graph, mission, notify=()=>{}) {
    this.graph=graph; this.mission=mission; this.notify=notify;
    this.edges=new Map(graph.edges.map(e=>[e.id,e]));
    this.outgoing=new Map();
    for(const e of graph.edges) {
      if(!this.outgoing.has(e.from)) this.outgoing.set(e.from,[]);
      this.outgoing.get(e.from).push(e);
    }
    this.reset();
  }
  reset() {
    this.node=this.mission.start.node; this.edge=null; this.previous=null;
    this.point=[...this.graph.nodes[this.node]];
    const first=this.outgoing.get(this.node)?.[0];
    this.heading=first?pointAt(first,0).heading:0;
    this.path=[]; this.distance=0; this.along=0; this.speed=0; this.elapsed=0;
    this.mistakes=0; this.state='waiting'; this.queued=null;
    this.notify('reset');
  }
  choices(node=this.node, incoming=this.previous) {
    return (this.outgoing.get(node)||[]).filter(e=>allowedTurn(incoming,e,this.graph.restrictions));
  }
  direction(edge) {
    const a=angleDelta(pointAt(edge,0).heading,this.heading);
    if(Math.abs(a)>Math.PI*.75) return 'back';
    if(a>Math.PI*.25) return 'right';
    if(a<-Math.PI*.25) return 'left';
    return 'straight';
  }
  select(id) {
    if(this.state!=='waiting') return false;
    const edge=this.choices().find(e=>e.id===id);
    if(!edge) return false;
    this.edge=edge; this.along=0; this.state='driving'; this.queued=null;
    this.notify('depart'); return true;
  }
  chooseDirection(direction) {
    if(this.state==='driving') {this.queued=direction;this.notify('queued');return true;}
    if(this.state!=='waiting') return false;
    const target={straight:0,left:-Math.PI/2,right:Math.PI/2,back:Math.PI}[direction];
    const choices=this.choices().filter(e=>this.direction(e)===direction)
      .sort((a,b)=>Math.abs(angleDelta(angleDelta(pointAt(a,0).heading,this.heading),target))-
                    Math.abs(angleDelta(angleDelta(pointAt(b,0).heading,this.heading),target)));
    if(choices.length) return this.select(choices[0].id);
    this.mistakes=Math.min(3,this.mistakes+1);this.notify('unavailable');return false;
  }
  step(dt) {
    if(this.state!=='driving') return;
    dt=Math.min(.05,Math.max(0,dt));this.elapsed+=dt;
    const remaining=this.edge.length-this.along;
    const target=Math.max(8,Math.min(30,remaining*1.5));
    this.speed+=(target-this.speed)*Math.min(1,dt*3);
    const move=Math.min(remaining,this.speed*dt);
    this.along+=move;this.distance+=move;
    const pose=pointAt(this.edge,this.along);this.point=pose.point;this.heading=pose.heading;
    if(remaining-move>.01) return;
    const completed=this.edge;this.node=completed.to;this.point=[...this.graph.nodes[this.node]];
    this.path.push(completed.id);this.previous=completed;this.edge=null;this.speed=0;this.along=0;
    const arrival=this.mission.arrivalPoint||this.graph.nodes[this.mission.arrivalNode];
    if(this.node===this.mission.arrivalNode && segmentLength(this.point,arrival)<=this.mission.arrivalTolerance) {
      this.state='arrived';this.notify('arrival');return;
    }
    this.state='waiting';
    const queued=this.queued;this.queued=null;
    const forward=this.choices().filter(e=>e.to!==completed.from);
    // Cruise through geometry-only joins, while real choices always stop the car.
    if(forward.length===1 && (forward[0].name===completed.name ||
        Math.abs(angleDelta(pointAt(forward[0],0).heading,this.heading))<Math.PI/4)) {
      this.select(forward[0].id);this.queued=queued;return;
    }
    if(queued) {this.chooseDirection(queued);if(this.state==='driving')return;}
    this.notify('junction');
  }
  save() {
    return {version:1,missionId:this.mission.id,graphVersion:this.mission.graphVersion,
            path:[...this.path],edgeId:this.edge?.id||null,along:this.along,
            elapsed:this.elapsed,mistakes:this.mistakes};
  }
  restore(saved) {
    if(!saved || saved.version!==1 || saved.missionId!==this.mission.id ||
       saved.graphVersion!==this.mission.graphVersion || !Array.isArray(saved.path) || saved.path.length>20000) return false;
    let node=this.mission.start.node,previous=null,total=0;
    for(const id of saved.path) {
      const edge=this.edges.get(id);
      if(!edge || edge.from!==node || !allowedTurn(previous,edge,this.graph.restrictions)) return false;
      total+=edge.length;node=edge.to;previous=edge;
    }
    const active=saved.edgeId?this.edges.get(saved.edgeId):null;
    if(saved.edgeId && (!active || active.from!==node || !allowedTurn(previous,active,this.graph.restrictions) ||
      !Number.isFinite(saved.along) || saved.along<0 || saved.along>active.length)) return false;
    this.node=node;this.previous=previous;this.path=[...saved.path];this.edge=active;
    this.along=active?saved.along:0;this.distance=total+this.along;this.speed=0;
    this.elapsed=Number.isFinite(saved.elapsed)?Math.max(0,saved.elapsed):0;
    this.mistakes=Number.isInteger(saved.mistakes)?Math.max(0,Math.min(3,saved.mistakes)):0;
    const pose=active?pointAt(active,this.along):previous?pointAt(previous,previous.length):null;
    this.point=pose?pose.point:[...this.graph.nodes[node]];if(pose)this.heading=pose.heading;
    this.state=node===this.mission.arrivalNode?'arrived':active?'driving':'waiting';
    this.notify('resume');return true;
  }
}
