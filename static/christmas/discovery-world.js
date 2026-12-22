import * as THREE from '/static/vendor/three/three.module.js';
import {ribbon} from './neon-trail.js';
import {KINDS,GOLD,normalizePlace} from './discovery-content.js';
import {layoutLabels,thinIcons,ICON} from './discovery-layout.js';

// Discovery World: a midnight-blue, infrared-style rendering of the SAME graph the Real World uses. Roads, water, buildings,
// landmarks and the player share one coordinate system, so nothing shifts when you switch worlds. Content is data-driven.
const GLYPHS={ // 24x24 stroke glyphs, drawn with currentColor
  park:'M12 3 6.5 12h3L5.5 19h13l-4-7h3zM12 19v3',sports:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18M3 12h18',
  pharmacy:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',restaurant:'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 2-2 6 0 8v10',
  grocery:'M3 4h3l2.5 11h9L20 7H7M10 20a1 1 0 1 0 0 .01M17 20a1 1 0 1 0 0 .01',retail:'M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2',
  gym:'M2 12h3M19 12h3M5 8v8M19 8v8M8 6v12M16 6v12M8 12h8',shopping:'M4 21V9l8-5 8 5v12zM9 21v-6h6v6',
  pin:'M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  star:'M12 2.5 14.8 9l7 .6-5.3 4.6 1.6 6.9L12 17.4 5.9 21l1.6-6.9L2.2 9.6l7-.6z',
  heart:'M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11z',camera:'M3 8h4l2-3h6l2 3h4v12H3zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z'};
export const glyph=name=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');
  const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',GLYPHS[name]||GLYPHS.pin);s.appendChild(p);return s;};
const WATER='#2f86ff';
const glowTexture=(()=>{let t=null;return()=>t||(t=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d'),r=g.createRadialGradient(64,64,0,64,64,64);
  r.addColorStop(0,'rgba(255,255,255,.95)');r.addColorStop(.25,'rgba(255,255,255,.35)');r.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=r;g.fillRect(0,0,128,128);const x=new THREE.CanvasTexture(c);x.colorSpace=THREE.SRGBColorSpace;return x;})());})();
// Strip builder: centre-line points plus a per-vertex side vector; the vertex shader inflates it by a width in screen pixels.
class Strips{
  constructor(){this.pos=[];this.side=[];this.wid=[];this.col=[];this.idx=[];}
  add(points,px,phys,color,y=0,cls=2){
    const n=points.length;if(n<2)return;const base=this.pos.length/3;
    for(let i=0;i<n;i++){
      const prev=points[Math.max(0,i-1)],next=points[Math.min(n-1,i+1)];let dx=next[0]-prev[0],dz=next[1]-prev[1];const len=Math.hypot(dx,dz)||1;dx/=len;dz/=len;
      for(const sgn of [1,-1]){this.pos.push(points[i][0],y,points[i][1]);this.side.push(-dz*.5*sgn,0,dx*.5*sgn);this.wid.push(px,phys,cls);this.col.push(...color);}
      if(i<n-1){const a=base+i*2;this.idx.push(a,a+1,a+2,a+2,a+1,a+3);}
    }
  }
  mesh(uniforms,order){
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(this.pos,3));g.setAttribute('side',new THREE.Float32BufferAttribute(this.side,3));
    g.setAttribute('wid',new THREE.Float32BufferAttribute(this.wid,3));g.setAttribute('color',new THREE.Float32BufferAttribute(this.col,3));g.setIndex(this.idx);
    const m=new THREE.Mesh(g,new THREE.ShaderMaterial({uniforms,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,depthTest:false,side:THREE.DoubleSide,
      vertexShader:'uniform float uMpp;uniform float uHalf;attribute vec3 side;attribute vec3 wid;attribute vec3 color;varying vec3 vC;void main(){float w=max(wid.x*uMpp*2.0,wid.y*.2);vec3 p=position+side*w;float k=smoothstep(1200.0,5200.0,uHalf);vC=color*mix(1.0,.22+.78*wid.z*.5,k);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);}',
      fragmentShader:'varying vec3 vC;void main(){gl_FragColor=vec4(vC,1.0);}'}));
    m.renderOrder=order;m.frustumCulled=false;return m;
  }
}
const hex=c=>{const k=new THREE.Color(c);return [k.r,k.g,k.b];};

export class DiscoveryWorld {
  constructor(world,container,locations,onSelect,onDeselect=()=>{}){
    this.world=world;this.container=container;this.locations=[];this.items=[];this.onSelect=onSelect;this.onDeselect=onDeselect;this.selectedId=null;
    this.group=new THREE.Group();world.scene.add(this.group);this.group.visible=false;
    this.center=[0,0];this.half=420;this.pointers=new Map();this.pinch=null;this.moved=0;this.uniforms={uMpp:{value:1},uHalf:{value:200}};this.glowSprites=[];this.lastLayout='';
    const xs=Object.values(world.graph.nodes).map(p=>p[0]),zs=Object.values(world.graph.nodes).map(p=>p[1]);this.bounds=[Math.min(...xs),Math.max(...xs),Math.min(...zs),Math.max(...zs)];
    this.buildGrid();this.buildBuildings();this.buildRoads();
    this.beacon=document.createElement('span');this.beacon.className='player-beacon';this.beacon.innerHTML='<i></i><b></b>';this.beacon.setAttribute('role','img');this.beacon.setAttribute('aria-label','You are here');container.appendChild(this.beacon);
    this.setLocations(locations);this.bindInput();
  }
  // ---- scenery -----------------------------------------------------------------------------------------------------
  buildGrid(){const grid=new THREE.GridHelper(60000,120,'#17406e','#0d2547');grid.position.y=-.2;for(const m of [].concat(grid.material)){m.transparent=true;m.opacity=.5;m.depthWrite=false;}this.group.add(grid);}
  buildBuildings(){
    const list=this.world.graph.buildings||[];if(!list.length)return;
    const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({color:'#17406e',transparent:true,opacity:.5}),list.length),d=new THREE.Object3D();
    list.forEach((b,i)=>{d.position.set(b.x,.2,b.z);d.scale.set(b.width,.4,b.depth);d.updateMatrix();mesh.setMatrixAt(i,d.matrix);});this.buildings=mesh;this.group.add(mesh);
  }
  // Water arrives separately (optional private overlay). Rivers/lakes use the same metre grid as the roads.
  setWater(water){
    if(this.water){this.group.remove(this.water);this.water.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});this.water=null;}
    if(!water||(!water.areas?.length&&!water.lines?.length))return;this.water=new THREE.Group();this.group.add(this.water);
    const fill=new THREE.MeshBasicMaterial({color:'#0a2a5e',transparent:true,opacity:.92,depthWrite:false,side:THREE.DoubleSide});
    for(const flat of water.areas||[]){
      try{const shape=new THREE.Shape();for(let i=0;i<flat.length;i+=2)i?shape.lineTo(flat[i],-flat[i+1]):shape.moveTo(flat[i],-flat[i+1]);
        const g=new THREE.ShapeGeometry(shape);g.rotateX(-Math.PI/2);const m=new THREE.Mesh(g,fill);m.position.y=-.05;m.renderOrder=0;this.water.add(m);}catch{/* skip bad polygon */}
    }
    const strips=new Strips(),color=hex(WATER);
    for(const flat of [...(water.lines||[]),...(water.areas||[]).map(a=>[...a,a[0],a[1]])]){const pts=[];for(let i=0;i<flat.length;i+=2)pts.push([flat[i],flat[i+1]]);strips.add(pts,2.2,0,color.map(c=>c*.9),.04);strips.add(pts,7,0,color.map(c=>c*.14),.03);}
    this.water.add(strips.mesh(this.uniforms,1));
  }
  // Roads and shorelines are screen-space neon strips: widths come from a uniform (metres per pixel), so zooming never
  // rebuilds geometry and lines keep the same crisp weight from street level to the whole region.
  buildRoads(){
    const strips=new Strips(),seen=new Set();
    const shade={motorway:1,trunk:1,primary:.95,secondary:.72,tertiary:.58,motorway_link:.6,trunk_link:.6,primary_link:.55,secondary_link:.45,unclassified:.42,residential:.36,living_street:.3,service:.22};
    for(const edge of this.world.graph.edges){
      const key=[edge.from,edge.to].sort().join(':')+edge.wayId;if(seen.has(key))continue;seen.add(key);
      const base=edge.kind.replace('_link','');const major=['motorway','trunk','primary'].includes(base),mid=['secondary','tertiary'].includes(base);
      const f=shade[edge.kind]??.3,px=major?3.2:mid?2.3:edge.kind==='service'?1.3:1.7,phys=major?13:mid?10:edge.kind==='service'?6:8;
      const tint=major?[.4,1,1]:mid?[.22,.85,1]:[.14,.62,.98],y=.02+(major?.03:0);
      const cls=major?2:mid?1:0;strips.add(edge.points,px,phys,tint.map(c=>c*f),y+.01,cls);strips.add(edge.points,px*4,phys,tint.map(c=>c*f*.12),y,cls);
    }
    this.roads=strips.mesh(this.uniforms,2);this.group.add(this.roads);
  }
  showTier(half){this.uniforms.uMpp.value=half*2/this.world.height;this.uniforms.uHalf.value=half;}
  // ---- places ------------------------------------------------------------------------------------------------------
  // Replaceable per mission: removes previous markers (DOM and scene) before adding new ones.
  setLocations(locations){
    for(const item of this.items||[]){item.button.remove();}for(const s of this.glowSprites){this.group.remove(s);s.material.dispose();}this.glowSprites=[];
    this.items=[];this.locations=locations.map(normalizePlace);this.selectedId=null;
    for(const place of this.locations)if(!place.hidden)this.addMarker(place);this.lastLayout='';
  }
  addMarker(place){
    const gold=!!place.gold,color=gold?GOLD:place.color;
    const button=document.createElement('button');button.type='button';button.className=`landmark${gold?' gold':''} anim-${place.animation}`;button.dataset.locationId=place.id;button.dataset.kind=place.kind||'';
    button.style.setProperty('--glow',color);button.setAttribute('aria-label',gold?`${place.name}, a memory you found`:place.name);
    const badge=document.createElement('span');badge.className='badge';
    if(place.illustration){const img=new Image();img.alt='';img.decoding='async';img.src=this.mediaUrl(place.illustration);img.onerror=()=>{img.remove();badge.appendChild(glyph(place.icon));};badge.appendChild(img);badge.classList.add('illustrated');}
    else badge.appendChild(glyph(gold?'star':place.icon));
    const label=document.createElement('span');label.className='label';label.textContent=place.name;label.hidden=true;button.append(badge,label);
    button.onclick=e=>{e.stopPropagation();if(this.moved>6)return;this.select(place.id,true);};this.container.appendChild(button);
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture(),color,transparent:true,blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false,opacity:gold?.95:.7}));
    sprite.position.set(place.point[0],1,place.point[1]);sprite.renderOrder=4;this.group.add(sprite);this.glowSprites.push(sprite);
    this.items.push({place,button,label,sprite,sx:0,sy:0,visible:false,labelState:''});
  }
  mediaUrl(src){return this.world.mediaScope?`${src}${src.includes('?')?'&':'?'}${this.world.mediaScope}`:src;}
  select(id,reveal=false){
    const item=this.items.find(i=>i.place.id===id);if(!item)return false;
    this.selectedId=id;for(const i of this.items)i.button.classList.toggle('selected',i===item);this.lastLayout='';
    if(reveal)this.reveal(item.place);this.onSelect(item.place);return true;
  }
  deselect(){if(this.selectedId===null)return;this.selectedId=null;for(const i of this.items)i.button.classList.remove('selected');this.lastLayout='';this.onDeselect();}
  // Slide the camera so the chosen place sits in the open part of the map, clear of the information panel.
  reveal(place){this.following=false;
    const w=this.world.width,h=this.world.height,portrait=h>w,scale=this.half*2/h,p=this.project(place.point[0],place.point[1]);
    const goal=portrait?{x:w*.65,y:h*.43}:h<600?{x:w*.60,y:h*.42}:{x:w*.36,y:h*.5};
    this.center=[this.center[0]+(p.x-goal.x)*scale,this.center[1]+(p.y-goal.y)*scale/.906];
  }
  project(x,z){const v=new THREE.Vector3(x,0,z).project(this.world.camera);return {x:(v.x+1)*this.world.width/2,y:(1-v.y)*this.world.height/2,behind:v.z>1};}
  // ---- camera ------------------------------------------------------------------------------------------------------
  // Entering Discovery starts exactly where the Real World camera is, at the same zoom: no jump, same orientation (north up).
  enter(){this.following=true;this.center=[this.world.follow.x,this.world.follow.z];this.half=Math.max(80,Math.min(7000,this.world.curHalf||this.world.normalHalf||180));}
  fit(point){this.following=false;const points=[point,...this.locations.filter(p=>!p.gold&&!p.hidden).map(p=>p.point)],xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);this.center=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...zs)+Math.max(...zs))/2];
    this.half=Math.min(7000,Math.max(500,(Math.max(...zs)-Math.min(...zs))*.906/1.05,(Math.max(...xs)-Math.min(...xs))/(this.world.width/this.world.height*1.4))+180);}
  near(point){this.following=false;this.center=[...point];this.half=450;}
  zoom(factor){this.following=false;this.half=Math.max(80,Math.min(7000,this.half*factor));}
  clampCenter(){this.center[0]=Math.max(this.bounds[0],Math.min(this.bounds[1],this.center[0]));this.center[1]=Math.max(this.bounds[2],Math.min(this.bounds[3],this.center[1]));}
  bindInput(){
    const el=this.world.element,active=()=>this.world.style==='discovery';
    this.inputAbort=new AbortController();const listen=(type,fn,options={})=>el.addEventListener(type,fn,{...options,signal:this.inputAbort.signal});
    listen('pointerdown',e=>{if(!active())return;this.following=false;e.preventDefault();this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});this.moved=0;try{el.setPointerCapture(e.pointerId);}catch{/* synthetic pointers */}
      if(this.pointers.size===2){const [a,b]=[...this.pointers.values()];this.pinch={d:Math.hypot(a.x-b.x,a.y-b.y),half:this.half};}});
    listen('pointermove',e=>{if(!active()||!this.pointers.has(e.pointerId))return;const prev=this.pointers.get(e.pointerId),cur={x:e.clientX,y:e.clientY};this.pointers.set(e.pointerId,cur);
      if(this.pointers.size>=2&&this.pinch){const [a,b]=[...this.pointers.values()],d=Math.hypot(a.x-b.x,a.y-b.y);if(d>10){this.half=Math.max(80,Math.min(7000,this.pinch.half*this.pinch.d/d));this.moved=99;}return;}
      const scale=this.half*2/this.world.height;this.moved+=Math.abs(cur.x-prev.x)+Math.abs(cur.y-prev.y);
      this.center[0]-=(cur.x-prev.x)*scale;this.center[1]-=(cur.y-prev.y)*scale/.906;this.clampCenter();});
    const up=e=>{const had=this.pointers.delete(e.pointerId);if(this.pointers.size<2)this.pinch=null;
      if(had&&active()&&e.type==='pointerup'&&this.pointers.size===0&&this.moved<=6)this.deselect();if(this.pointers.size===0)this.moved=0;};
    for(const type of ['pointerup','pointercancel','lostpointercapture'])listen(type,up);
    listen('wheel',e=>{if(active()){e.preventDefault();this.following=false;this.zoom(e.deltaY>0?1.18:1/1.18);}},{passive:false});
  }
  // ---- per-frame ---------------------------------------------------------------------------------------------------
  render(point,heading=0){
    const nearby=this.world.style==='real'&&this.world.showNearby;if(this.world.style!=='discovery'&&!nearby)return;
    const nearbyIds=new Set(nearby?this.items.filter(i=>Math.hypot(i.place.point[0]-point[0],i.place.point[1]-point[1])<250).sort((a,b)=>Math.hypot(a.place.point[0]-point[0],a.place.point[1]-point[1])-Math.hypot(b.place.point[0]-point[0],b.place.point[1]-point[1])).slice(0,3).map(i=>i.place.id):[]);this.container.classList.toggle('nearby-places',nearby);
    const w=this.world.width,h=this.world.height,half=this.world.curHalf||this.half;this.showTier(half);if(this.buildings)this.buildings.visible=half<1800;
    const markers=[],obstacles=this.reservedRects();
    for(const item of this.items){
      const p=this.project(item.place.point[0],item.place.point[1]);item.sx=p.x;item.sy=p.y;item.visible=(!nearby||nearbyIds.has(item.place.id))&&!p.behind&&p.x>-40&&p.x<w+40&&p.y>-40&&p.y<h+40;
      if(obstacles.some(r=>p.x+ICON/2>r.x&&p.x-ICON/2<r.x+r.w&&p.y+ICON/2>r.y&&p.y-ICON/2<r.y+r.h))item.visible=false;
      const px=(item.place.gold?96:76)*(item.button.classList.contains('selected')?1.25:1);item.sprite.visible=item.visible;item.sprite.scale.setScalar(px/h*2*half*1.0);
      if(item.visible)markers.push({id:item.place.id,name:item.place.name,x:p.x,y:p.y,gold:!!item.place.gold,priority:item.place.priority||0});
    }
    const keep=thinIcons(markers,half,this.selectedId);
    const reserved=this.reservedRects();const labels=layoutLabels(markers.filter(m=>keep.has(m.id)),{width:w,height:h,half,selectedId:this.selectedId,reserved});
    for(const item of this.items){
      const on=item.visible&&keep.has(item.place.id);item.button.hidden=!on;if(!on)continue;
      const rect=labels.get(item.place.id);item.button.style.transform=`translate(${(item.sx-ICON/2).toFixed(1)}px,${(item.sy-ICON/2).toFixed(1)}px)`;
      const state=rect?`${Math.round(rect.x-item.sx)}:${Math.round(rect.y-item.sy)}`:'';
      if(state!==item.labelState){item.labelState=state;item.label.hidden=!rect;if(rect){item.label.style.left=`${rect.x-item.sx+ICON/2}px`;item.label.style.top=`${rect.y-item.sy+ICON/2}px`;}}
    }
    this.beacon.hidden=nearby;const q=this.project(point[0],point[1]);this.beacon.style.transform=`translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px)`;this.beacon.firstChild.style.transform=`rotate(${heading}rad)`;
  }
  // Rectangles of fixed UI that labels must not run under (dock, scan button, header).
  reservedRects(){
    const rects=[];for(const id of ['discovery-panel','scan-fab','place-panel','controls','gearbox','dashboard','rescue-btn','metrics']){const el=document.getElementById(id);if(el&&!el.hidden){const r=el.getBoundingClientRect();rects.push({x:r.left,y:r.top,w:r.width,h:r.height});}}
    rects.push({x:0,y:0,w:this.world.width,h:70},{x:0,y:this.world.height-34,w:this.world.width,h:34});return rects;
  }
}
