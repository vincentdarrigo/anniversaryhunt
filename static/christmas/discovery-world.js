import * as THREE from '/static/vendor/three/three.module.js';

// Content and asset references are supplied by the private chapter, not the engine.
const ICONS={park:'♣',sports:'⚽',pharmacy:'✚',restaurant:'♨',grocery:'🛒',retail:'🛍',gym:'🏋',shopping:'▦'};
export class DiscoveryWorld {
  constructor(world,container,locations,onSelect){
    this.world=world;this.container=container;this.locations=[];this.group=new THREE.Group();world.scene.add(this.group);this.group.visible=false;
    this.center=[0,0];this.half=1500;this.items=[];this.drag=null;
    const xs=Object.values(world.graph.nodes).map(p=>p[0]),zs=Object.values(world.graph.nodes).map(p=>p[1]);this.bounds=[Math.min(...xs),Math.max(...xs),Math.min(...zs),Math.max(...zs)];
    this.lines=document.createElementNS('http://www.w3.org/2000/svg','svg');container.appendChild(this.lines);
    this.onSelect=onSelect;this.setLocations(locations);
    this.player=document.createElement('span');this.player.className='discovery-player';this.player.textContent='You are here';container.appendChild(this.player);
    const el=world.element;
    el.addEventListener('pointerdown',e=>{if(world.style!=='discovery'||this.drag)return;e.preventDefault();this.drag={id:e.pointerId,x:e.clientX,y:e.clientY};el.setPointerCapture(e.pointerId);});
    el.addEventListener('pointermove',e=>{if(world.style!=='discovery'||this.drag?.id!==e.pointerId)return;const scale=this.half*2/world.height;
      this.center[0]=Math.max(this.bounds[0],Math.min(this.bounds[1],this.center[0]-(e.clientX-this.drag.x)*scale));this.center[1]=Math.max(this.bounds[2],Math.min(this.bounds[3],this.center[1]-(e.clientY-this.drag.y)*scale/0.906));this.drag.x=e.clientX;this.drag.y=e.clientY;});
    for(const type of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(type,()=>this.drag=null);
    el.addEventListener('wheel',e=>{if(world.style==='discovery'){e.preventDefault();this.zoom(e.deltaY>0?1.2:1/1.2);}},{passive:false});
  }
  // Replaceable per mission: removes previous illustrations and their DOM before adding new ones.
  setLocations(locations){
    for(const item of this.items||[]){this.replaceAsset(item.place.id,new THREE.Group());this.group.remove(item.root);item.button.remove();item.line.remove();}
    this.items=[];this.locations=locations;const onSelect=this.onSelect;
    for(const place of locations){
      const root=new THREE.Group();root.position.set(place.point[0],0,place.point[1]);this.group.add(root);
      const button=document.createElement('button');button.className='landmark';button.dataset.locationId=place.id;
      const icon=document.createElement('span');icon.textContent=ICONS[place.kind]||'◆';
      const text=document.createElement('span');text.textContent=place.name;button.append(icon,text);button.onclick=()=>onSelect(place);this.container.appendChild(button);
      const line=document.createElementNS('http://www.w3.org/2000/svg','line');this.lines.appendChild(line);
      const item={place,root,button,line};this.items.push(item);this.replaceAsset(place.id,this.model(place));
      let src=place.asset?.src;
      if(typeof src==='string'&&src.startsWith('/api/christmas/media/')){
        if(this.world.mediaScope)src+=`${src.includes('?')?'&':'?'}${this.world.mediaScope}`;
        new THREE.TextureLoader().load(src,texture=>{
          if(!this.items.includes(item)){texture.dispose();return;}
          texture.colorSpace=THREE.SRGBColorSpace;const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true}));sprite.scale.set(90,70,1);sprite.position.y=30;const asset=new THREE.Group();asset.add(sprite);this.replaceAsset(place.id,asset);
        },undefined,()=>{});
      }
    }
  }
  model(place){
    const g=new THREE.Group(),box=(w,h,d,c,x=0,y=0,z=0)=>{const m=this.world.box(w,h,d,c,x,y,z);g.add(m);return m;};
    if(['park','sports'].includes(place.kind)){
      box(100,1,75,'#94c79a',0,.5);box(65,1,42,place.kind==='sports'?'#5fa77e':'#efc68b',0,1.5);
      for(const x of [-42,42])for(const z of [-25,25]){box(2,10,2,'#91734c',x,5,z);const tree=new THREE.Mesh(new THREE.ConeGeometry(9,19,6),this.world.mat('#53896e'));tree.position.set(x,18,z);g.add(tree);}
      if(place.kind==='sports'){box(1,1,42,'#fff6da',0,2.2);box(65,1,1,'#fff6da',0,2.2,-21);box(65,1,1,'#fff6da',0,2.2,21);}
      else {box(22,9,18,'#fff3cf',0,6);box(30,3,24,'#dd8a72',0,12);}
    }else if(['grocery','retail','gym','shopping'].includes(place.kind)){
      const palette={grocery:['#fff6dc','#4f9a5e','#f4ca6b'],retail:['#fdeef0','#c9577a','#7dbab1'],gym:['#f0eaf8','#7a4db3','#ffd23f'],shopping:['#fff0d2','#d98a54','#7dbab1']}[place.kind];
      const wide=place.kind==='shopping'?120:80;
      box(wide,17,46,palette[0],0,8.5);box(wide+6,4,52,palette[1],0,19);box(wide-14,6,2,'#7dbab1',0,8,24);
      box(wide,2,10,palette[2],0,13,28);
      if(place.kind==='shopping'){for(const x of [-40,0,40])box(24,10,2,palette[1],x,6,24.6);}
      if(place.kind==='grocery'){box(10,5,7,'#9aa4a8',-wide/2-10,3,34);box(10,5,7,'#9aa4a8',-wide/2-22,3,34);}
      if(place.kind==='gym'){box(5,2,22,'#333',-6,24,0);box(10,2,5,'#333',-6,24,-9);box(10,2,5,'#333',-6,24,9);}
    }else{
      box(70,16,42,'#fff0d2',0,8);box(76,4,48,place.kind==='pharmacy'?'#bd638a':'#d77458',0,18);
      box(56,6,2,'#7dbab1',0,8,22);box(18,9,2,'#537f78',0,5,23);
      if(place.kind==='pharmacy'){box(7,2,20,'#fff9ee',0,21);box(20,2,7,'#fff9ee',0,21);}
      else {box(76,2,9,'#f4ca6b',0,13,24);}
    }return g;
  }
  replaceAsset(id,asset){const item=this.items.find(i=>i.place.id===id);if(!item)return false;
    for(const old of [...item.root.children]){item.root.remove(old);old.traverse(o=>{o.geometry?.dispose();if(o.material){o.material.map?.dispose();o.material.dispose();}});}item.root.add(asset);return true;}
  fit(point){const points=[point,...this.locations.map(p=>p.point)],xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);this.center=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...zs)+Math.max(...zs))/2];
    this.half=Math.max(500,(Math.max(...zs)-Math.min(...zs))*.906/1.05,(Math.max(...xs)-Math.min(...xs))/(this.world.width/this.world.height*1.4))+180;}
  near(point){this.center=[...point];this.half=450;}
  zoom(factor){this.half=Math.max(180,Math.min(4000,this.half*factor));}
  render(point){
    if(this.world.style!=='discovery')return;
    const occupied=[],w=this.world.width,h=this.world.height;
    this.lines.setAttribute('viewBox',`0 0 ${w} ${h}`);
    for(const item of this.items){
      item.root.scale.setScalar(Math.max(1,Math.min(4,this.half/600)));
      const p=new THREE.Vector3(item.place.point[0],12,item.place.point[1]).project(this.world.camera),ax=(p.x+1)*w/2,ay=(-p.y+1)*h/2;
      const off=ax<0||ax>w||ay<0||ay>h;item.button.hidden=off;item.line.style.display=off?'none':'';if(off)continue;
      let x=Math.max(82,Math.min(w-82,ax)),y=ay;
      const landscape=h<600,minY=landscape?149:175,maxY=h-(landscape?67:174);
      const panel=document.getElementById('discovery-panel').getBoundingClientRect();
      search:for(const dx of [0,-175,175,-350,350])for(const dy of [38,90,-52,140,-104,190,-156]){
        const cx=Math.max(83,Math.min(w-83,ax+dx)),cy=Math.max(minY,Math.min(maxY,ay+dy));
        const blocked=cx+83>panel.left&&cx-83<panel.right&&cy+28>panel.top&&cy-28<panel.bottom;
        if(!blocked&&!occupied.some(p=>Math.abs(p.x-cx)<165&&Math.abs(p.y-cy)<53)){x=cx;y=cy;break search;}}
      occupied.push({x,y});item.button.style.left=`${x}px`;item.button.style.top=`${y}px`;
      for(const [key,value] of Object.entries({x1:ax,y1:ay,x2:x,y2:y}))item.line.setAttribute(key,value);
    }
    const player=new THREE.Vector3(point[0],2,point[1]).project(this.world.camera);this.player.style.left=`${(player.x+1)*w/2}px`;this.player.style.top=`${(-player.y+1)*h/2}px`;
  }
}
