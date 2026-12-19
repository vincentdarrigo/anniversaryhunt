// Independent content configuration for Discovery World. Everything here comes from the private chapter's
// discovery.json: custom illustrated landmarks, hidden memory events, collectible memories, location animations.
export const KINDS={
  park:{icon:'park',color:'#3df2a0'},sports:{icon:'sports',color:'#5ea8ff'},pharmacy:{icon:'pharmacy',color:'#ff6fb0'},
  restaurant:{icon:'restaurant',color:'#ffb347'},grocery:{icon:'grocery',color:'#8cf06a'},retail:{icon:'retail',color:'#c58bff'},
  gym:{icon:'gym',color:'#ff5d73'},shopping:{icon:'shopping',color:'#ffd166'},default:{icon:'pin',color:'#7fe3ff'}};
export const GOLD='#ffc83d';
export const ICON_NAMES=['park','sports','pharmacy','restaurant','grocery','retail','gym','shopping','pin','star','heart','camera'];
export const ANIMATIONS=['none','pulse','twinkle','sway','bounce'];
const HEX=/^#[0-9a-fA-F]{6}$/;
const MEDIA=/^\/api\/christmas\/media\/[A-Za-z0-9_\-./]+\.(png|jpg|jpeg|webp|gif|svg)$/i;
// A location after validation: unknown icons, colours, animations and media paths fall back safely.
export function normalizePlace(place){
  const base=KINDS[place.kind]||KINDS.default;
  const memory=place.memoryEvent&&typeof place.memoryEvent==='object'&&place.memoryEvent.scene&&Number.isFinite(place.memoryEvent.radius)?
    {radius:Math.max(15,Math.min(400,place.memoryEvent.radius)),scene:place.memoryEvent.scene,once:place.memoryEvent.once!==false}:null;
  const collectible=place.collectible&&typeof place.collectible==='object'&&typeof place.collectible.id==='string'?
    {id:place.collectible.id.slice(0,60),title:String(place.collectible.title||place.name).slice(0,80),
     when:['visit','memory'].includes(place.collectible.when)?place.collectible.when:'visit'}:null;
  return {...place,
    icon:ICON_NAMES.includes(place.icon)?place.icon:base.icon,
    color:HEX.test(place.color||'')?place.color:base.color,
    animation:ANIMATIONS.includes(place.animation)?place.animation:'none',
    illustration:typeof place.illustration==='string'&&MEDIA.test(place.illustration)?place.illustration:null,
    hidden:place.hidden===true,memoryEvent:memory,collectible};
}
// Hidden memory events fire when the car is inside the radius; the map never shows them.
export function dueMemoryEvents(places,point,seen){
  return places.filter(p=>p.memoryEvent&&!(p.memoryEvent.once&&seen.has(`memory:${p.id}`))&&Math.hypot(p.point[0]-point[0],p.point[1]-point[1])<=p.memoryEvent.radius);
}
export const collectiblesKey='our_world:christmas:collectibles:v1';
export function normalizeCollection(raw){const out={};if(raw&&typeof raw==='object')for(const [id,v] of Object.entries(raw))if(typeof id==='string'&&v&&typeof v==='object')out[id]={title:String(v.title||id).slice(0,80),at:String(v.at||'')};return out;}
export function collect(collection,place,now=new Date().toISOString()){
  const c=place.collectible;if(!c||collection[c.id])return {collection,added:false};
  return {collection:{...collection,[c.id]:{title:c.title,at:now}},added:true};
}
// Gold: destinations of stops the player has already finished (their identity is theirs to see once earned).
export function memoryPlaces(progress,visited){
  return (visited||[]).filter(v=>progress?.completed?.[v.mission]).map(v=>({id:`memory:${v.mission}`,name:v.stop,kind:'memory',gold:true,point:[...v.point],mission:v.mission,at:v.at}));
}
