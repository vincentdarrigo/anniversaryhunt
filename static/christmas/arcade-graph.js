// Arcade driving: every road can be driven both ways so the car can reverse at once, without
// a legal U-turn. The original directed graph is never modified: it is kept at `graph.realistic`
// (a future Realistic Driving mode simply uses it), and each added edge is flagged `synthetic`.
// Only existing, physically connected geometry is reused, so nothing new connects anywhere.
export const REVERSE_SUFFIX='~rv';
export function arcadeGraph(graph){
  if(graph.arcade)return graph;
  const key=(a,b,way)=>`${a}|${b}|${way}`,have=new Set(graph.edges.map(e=>key(e.from,e.to,e.wayId))),added=[];
  for(const e of graph.edges){
    if(have.has(key(e.to,e.from,e.wayId)))continue;
    added.push({...e,id:e.id+REVERSE_SUFFIX,from:e.to,to:e.from,points:[...e.points].reverse(),oneway:false,synthetic:true,original:e.id});
  }
  return {...graph,edges:[...graph.edges,...added],restrictions:graph.restrictions.filter(r=>r.type!=='no_u_turn'),arcade:true,realistic:graph};
}
export const drivingGraph=(graph,mode)=>mode==='realistic'?(graph.realistic||graph):arcadeGraph(graph);
export const DRIVING_MODES=['arcade','realistic'];
