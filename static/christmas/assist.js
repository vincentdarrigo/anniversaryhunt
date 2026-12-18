// "Drive There": snap a tapped ground point to the road network and plan a route along existing
// roads. Pure and render-free. It knows nothing about missions, so it cannot reveal a destination.
import {allowedTurn,segmentLength} from './road-engine.js';
import {MinHeap} from './road-distance.js';

export const ASSIST_DEFAULT_MILES=.5;
export const METERS_PER_MILE=1609.344;
export const FLIP_PENALTY=25;   // metres of "cost" for turning around, so the planner prefers a natural route

// Nearest points on roads within `radius` metres, closest first (one per road pair).
export function snapCandidates(graph,point,radius=60,limit=6){
  const found=[];
  for(const edge of graph.edges){
    let along=0,best=null;
    for(let i=1;i<edge.points.length;i++){
      const a=edge.points[i-1],b=edge.points[i],dx=b[0]-a[0],dz=b[1]-a[1],len2=dx*dx+dz*dz,length=Math.sqrt(len2);
      const t=len2?Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dz)/len2)):0;
      const px=a[0]+dx*t,pz=a[1]+dz*t,distance=Math.hypot(point[0]-px,point[1]-pz);
      if(!best||distance<best.distance)best={edge,distance,along:along+t*length,point:[px,pz]};
      along+=length;
    }
    if(best&&best.distance<=radius)found.push(best);
  }
  found.sort((a,b)=>a.distance-b.distance||Number(!!a.edge.synthetic)-Number(!!b.edge.synthetic));
  const seen=new Set(),result=[];
  for(const c of found){const key=[c.edge.from,c.edge.to].sort().join('|')+c.edge.wayId;if(seen.has(key))continue;seen.add(key);result.push(c);if(result.length>=limit)break;}
  return result;
}

export class AssistRouter {
  constructor(graph){
    this.graph=graph;this.edges=new Map(graph.edges.map(e=>[e.id,e]));this.out=new Map();this.twin=new Map();
    for(const e of graph.edges){if(!this.out.has(e.from))this.out.set(e.from,[]);this.out.get(e.from).push(e);}
    for(const e of graph.edges){const t=(this.out.get(e.to)||[]).find(r=>r.to===e.from&&r.wayId===e.wayId);if(t)this.twin.set(e.id,t);}
  }
  // start: {edge, along} while driving, or {node, previous} when stopped at a junction.
  // target: {edge, along}. Returns {edges:[ids], stopAlong, length, flip} or null.
  plan(start,target,maxLength=Infinity){
    const sources=[];  // {id, along (where we begin on that edge), extra cost, flip}
    if(start.edge){
      sources.push({id:start.edge.id,along:start.along,extra:0,flip:false});
      const twin=this.twin.get(start.edge.id);
      if(twin)sources.push({id:twin.id,along:Math.max(0,twin.length-start.along),extra:FLIP_PENALTY,flip:true});
    }else for(const e of this.out.get(start.node)||[])
      if(allowedTurn(start.previous||null,e,this.graph.restrictions))sources.push({id:e.id,along:0,extra:0,flip:false});
    let best=null;const dist=new Map(),prev=new Map(),origin=new Map(),heap=new MinHeap();
    const consider=(total,edges,flip)=>{if(total<=maxLength&&(!best||total<best.length))best={edges,stopAlong:target.along,length:total-0,flip};};
    for(const s of sources){
      const e=this.edges.get(s.id);if(!e)continue;
      if(s.id===target.edge.id&&target.along>=s.along-1e-6)consider(s.extra+target.along-s.along,[s.id],s.flip);
      const cost=s.extra+e.length-s.along;
      if(cost<(dist.get(s.id)??Infinity)){dist.set(s.id,cost);origin.set(s.id,s);heap.push(cost,s.id);}
    }
    let item;
    while((item=heap.pop())){
      const [cost,id]=item;if(cost!==dist.get(id))continue;
      if(best&&cost>=best.length)break;if(cost>maxLength)break;
      const e=this.edges.get(id);
      for(const next of this.out.get(e.to)||[]){
        if(!allowedTurn(e,next,this.graph.restrictions))continue;
        if(next.id===target.edge.id){
          const chain=[next.id];let cur=id;while(cur){chain.unshift(cur);cur=prev.get(cur);}
          consider(cost+target.along,chain,origin.get(chain[0]).flip);
        }
        const value=cost+next.length;
        if(value<(dist.get(next.id)??Infinity)){dist.set(next.id,value);prev.set(next.id,id);heap.push(value,next.id);}
      }
    }
    return best;
  }
}
// Tap on the world → a reachable road target within `rangeMeters` of the car. Returns
// {ok, plan, target, reason}. `reason` is one of 'far' | 'noroad' | 'unreachable'.
export function planDriveThere(router,graph,car,ground,{rangeMeters=ASSIST_DEFAULT_MILES*METERS_PER_MILE,snapRadius=60}={}){
  if(!ground||segmentLength(car.point,ground)>rangeMeters)return {ok:false,reason:'far'};
  const candidates=snapCandidates(graph,ground,snapRadius);
  if(!candidates.length)return {ok:false,reason:'noroad'};
  for(const c of candidates){
    if(segmentLength(car.point,c.point)>rangeMeters)continue;
    // The tapped spot can be reached in either direction of travel; take the shorter way.
    const twin=router.twin.get(c.edge.id),options=[{edge:c.edge,along:c.along}];
    if(twin)options.push({edge:twin,along:Math.max(0,twin.length-c.along)});
    const plans=options.map(t=>router.plan(car.start,t,rangeMeters*2)).filter(Boolean).sort((a,b)=>a.length-b.length);
    if(plans.length)return {ok:true,plan:plans[0],target:c};
  }
  return {ok:false,reason:'unreachable'};
}
