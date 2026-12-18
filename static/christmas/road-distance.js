import {allowedTurn} from './road-engine.js';

export class MinHeap {
  constructor(){this.items=[];}
  push(cost,value){const a=this.items;let i=a.length;a.push([cost,value]);while(i){const p=(i-1)>>1;if(a[p][0]<=cost)break;a[i]=a[p];i=p;}a[i]=[cost,value];}
  pop(){const a=this.items;if(!a.length)return null;const first=a[0],last=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let j=i*2+1;if(j+1<a.length&&a[j+1][0]<a[j][0])j++;if(a[j][0]>=last[0])break;a[i]=a[j];i=j;}a[i]=last;}return first;}
}

// One reverse Dijkstra over directed EDGE states also respects turn restrictions.
// No route is exposed to the HUD; per-frame lookup is constant-time on an edge.
export class RoadDistance {
  constructor(graph,target){
    this.target=target;this.edges=new Map(graph.edges.map(e=>[e.id,e]));this.out=new Map();
    this.after=new Map();this.reverse=new Map();const predecessors=new Map(),heap=new MinHeap();
    for(const e of graph.edges){if(!this.out.has(e.from))this.out.set(e.from,[]);this.out.get(e.from).push(e);}
    for(const e of graph.edges){
      const reverse=(this.out.get(e.to)||[]).find(r=>r.to===e.from&&r.wayId===e.wayId);
      if(reverse)this.reverse.set(e.id,reverse);
      if(e.to===target){this.after.set(e.id,0);heap.push(0,e.id);}
      for(const next of this.out.get(e.to)||[])if(allowedTurn(e,next,graph.restrictions)){
        if(!predecessors.has(next.id))predecessors.set(next.id,[]);predecessors.get(next.id).push(e.id);
      }
    }
    let item;while((item=heap.pop())){
      const [cost,id]=item;if(cost!==this.after.get(id))continue;
      for(const previous of predecessors.get(id)||[]){const value=cost+this.edges.get(id).length;
        if(value<(this.after.get(previous)??Infinity)){this.after.set(previous,value);heap.push(value,previous);}}
    }
  }
  remaining(drive){
    if(drive.node===this.target&&!drive.edge)return 0;
    if(drive.edge){const e=drive.edge,reverse=this.reverse.get(e.id);
      const forward=e.length-drive.along+(this.after.get(e.id)??Infinity);
      const backward=reverse?drive.along+(this.after.get(reverse.id)??Infinity):Infinity;
      const value=Math.min(forward,backward);return Number.isFinite(value)?Math.max(0,value):null;
    }
    const values=(this.out.get(drive.node)||[]).filter(e=>allowedTurn(drive.previous,e,drive.graph.restrictions))
      .map(e=>e.length+(this.after.get(e.id)??Infinity));
    const value=Math.min(...values);return Number.isFinite(value)?value:null;
  }
}
