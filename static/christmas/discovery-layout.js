// Pure label de-cluttering for Discovery World. Icons are always shown; text labels earn their space.
export const LABEL_ZOOM=1500;            // above this many metres of half-height, only selected/gold labels show
export const ICON=34;                    // compact marker diameter in CSS px
const rectsOverlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
export const labelWidth=name=>Math.min(170,Math.round(name.length*6.4+18));
// markers: [{id,name,x,y,gold?,priority?}] in screen px. reserved: UI rects labels must avoid.
export function layoutLabels(markers,{width,height,half,selectedId=null,reserved=[]}){
  const result=new Map(),placed=[],center={x:width/2,y:height/2};
  for(const m of markers)placed.push({x:m.x-ICON/2,y:m.y-ICON/2,w:ICON,h:ICON});
  const order=[...markers].sort((a,b)=>rank(b,selectedId)-rank(a,selectedId)||Math.hypot(a.x-center.x,a.y-center.y)-Math.hypot(b.x-center.x,b.y-center.y)||a.id.localeCompare(b.id));
  for(const m of order){
    const must=m.id===selectedId||m.gold;
    if(half>LABEL_ZOOM&&!must){result.set(m.id,null);continue;}
    const w=labelWidth(m.name),h=20,gap=4;
    const candidates=[[m.x+ICON/2+gap,m.y-h/2],[m.x-ICON/2-gap-w,m.y-h/2],[m.x-w/2,m.y+ICON/2+gap],[m.x-w/2,m.y-ICON/2-gap-h]];
    let chosen=null;
    for(const [x,y] of candidates){
      const r={x,y,w,h};
      if(x<6||x+w>width-6||y<6||y+h>height-6)continue;
      if(placed.some(p=>rectsOverlap(r,p))||reserved.some(p=>rectsOverlap(r,p)))continue;
      chosen=r;break;
    }
    if(chosen){placed.push(chosen);result.set(m.id,chosen);}else result.set(m.id,null);
  }
  return result;
}
const rank=(m,selectedId)=>(m.id===selectedId?1000:0)+(m.gold?500:0)+(m.priority||0);
// Icons overlapping a higher-ranked icon are thinned out only when zoomed far out.
export function thinIcons(markers,half,selectedId=null){
  if(half<2600)return new Set(markers.map(m=>m.id));
  const kept=[],order=[...markers].sort((a,b)=>rank(b,selectedId)-rank(a,selectedId)||a.id.localeCompare(b.id));
  for(const m of order)if(!kept.some(k=>Math.hypot(k.x-m.x,k.y-m.y)<ICON*.8))kept.push(m);
  return new Set(kept.map(m=>m.id));
}
