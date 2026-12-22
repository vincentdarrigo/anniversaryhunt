import * as THREE from '/static/vendor/three/three.module.js';
import {pointAt} from './road-engine.js';

// All scenery is temporary procedural artwork. The roads themselves are the
// exact OSM polylines; houses follow OSM footprint bounding boxes, not imagery.
export class MiniatureWorld {
  constructor(element,labels,graph) {
    this.element=element;this.labels=labels;this.graph=graph;
    this.scene=new THREE.Scene();this.scene.background=new THREE.Color('#c4d9b5');
    this.style='cartoon';this.roadGroup=new THREE.Group();this.townGroup=new THREE.Group();this.aerialGroup=new THREE.Group();
    this.scene.add(this.roadGroup,this.townGroup,this.aerialGroup);this.aerialGroup.visible=false;this.aerialTiles=new Map();this.aerialQueue=[];this.aerialActive=0;
    this.renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));
    this.renderer.setClearColor('#c4d9b5');this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    element.appendChild(this.renderer.domElement);
    this.camera=new THREE.OrthographicCamera(-200,200,160,-160,1,1600);
    this.northArrow=document.querySelector('.compass span');
    this.target=new THREE.Vector3();this.follow=new THREE.Vector3();this.first=true;
    this.scene.add(new THREE.HemisphereLight('#fff9df','#719b71',2.6));
    const sun=new THREE.DirectionalLight('#fff0d2',3.1);sun.position.set(-150,350,100);
    this.scene.add(sun);
    const ground=new THREE.Mesh(new THREE.PlaneGeometry(24000,24000),this.mat('#b8ce9f'));
    ground.rotation.x=-Math.PI/2;ground.position.y=-.15;this.scene.add(ground);this.ground=ground;
    this.buildRoads();this.buildTown();this.car=this.makeCar();this.car.scale.setScalar(1.8);this.scene.add(this.car);
    this.makeLabels();this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(element);this.resize();
  }
  mat(color) {return new THREE.MeshStandardMaterial({color,roughness:1,metalness:0});}
  dispose(){this.discovery?.inputAbort?.abort();this.style='disposed';this.disposed=true;this.overviewAbort?.();this.styleRequest=(this.styleRequest||0)+1;this.resizeObserver.disconnect();this.aerialQueue.splice(0).forEach(j=>j.cancel?.());for(const item of this.aerialTiles.values())item.abort?.();this.scene.traverse(o=>{o.geometry?.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material]){m?.map?.dispose();m?.dispose();}});this.renderer.dispose();this.renderer.domElement.remove();this.labels.replaceChildren();}
  box(w,h,d,color,x=0,y=0,z=0) {
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),this.mat(color));
    mesh.position.set(x,y,z);return mesh;
  }
  buildRoads() {
    const surface=[],curb=[],line=[];const seen=new Set();this.roadCenters=[];
    const ribbon=(array,a,b,width,y)=>{
      const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(!len)return;
      const ox=-dz/len*width/2,oz=dx/len*width/2;
      const p=[[a[0]+ox,y,a[1]+oz],[a[0]-ox,y,a[1]-oz],[b[0]+ox,y,b[1]+oz],[b[0]-ox,y,b[1]-oz]];
      for(const i of [0,1,2,2,1,3])array.push(...p[i]);
    };
    for(const edge of this.graph.edges) {
      const key=[edge.from,edge.to].sort().join(':')+edge.wayId;if(seen.has(key))continue;seen.add(key);
      const major=['primary','secondary','tertiary'].includes(edge.kind),width=major?13:edge.kind==='service'?8:10;
      for(let i=1;i<edge.points.length;i++) {
        const a=edge.points[i-1],b=edge.points[i];ribbon(curb,a,b,width+3,.01);ribbon(surface,a,b,width,.04);
        const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
        if(len>5 && edge.kind!=='service'&&(!this.graph.graphKey||this.graph.graphKey==='local')) for(let p=2;p<len-2;p+=10) {
          const q=Math.min(p+4,len-2),point=t=>[a[0]+(b[0]-a[0])*t/len,a[1]+(b[1]-a[1])*t/len];
          ribbon(line,point(p),point(q),.28,.07);
        }
      }
      this.roadCenters.push({edge,point:pointAt(edge,edge.length/2).point});
    }
    for(const [vertices,color] of [[curb,'#e6d9b9'],[surface,'#78877c'],[line,'#f7ecc4']]) {
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.computeVertexNormals();
      this.roadGroup.add(new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:1,side:THREE.DoubleSide})));
    }
    // Intersection pads close the gaps between differently oriented ribbons.
    const points=Object.values(this.graph.nodes),geo=new THREE.CylinderGeometry(5,5,.08,12);
    const joints=new THREE.InstancedMesh(geo,this.mat('#78877c'),points.length);
    const dummy=new THREE.Object3D();points.forEach((p,i)=>{dummy.position.set(p[0],.03,p[1]);dummy.updateMatrix();joints.setMatrixAt(i,dummy.matrix);});
    this.roadGroup.add(joints);
  }
  buildTown() {
    const buildings=this.graph.buildings;
    const walls=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),this.mat('#f3e4b7'),buildings.length);
    const roofs=new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,4),this.mat('#b87561'),buildings.length);
    const dummy=new THREE.Object3D(),colors=['#efd9b7','#e8d6b9','#d5dfc6','#efcbb6','#e5d9bc'];
    buildings.forEach((b,i)=>{
      const height=b.commercial?7:5+(i%4);
      dummy.position.set(b.x,height/2,b.z);dummy.rotation.set(0,0,0);dummy.scale.set(b.width,height,b.depth);dummy.updateMatrix();walls.setMatrixAt(i,dummy.matrix);
      walls.setColorAt(i,new THREE.Color(colors[i%colors.length]));
      dummy.position.y=height+2;dummy.rotation.y=Math.PI/4;dummy.scale.set(b.width*.8,4,b.depth*.8);dummy.updateMatrix();roofs.setMatrixAt(i,dummy.matrix);
    });this.townGroup.add(walls,roofs);
    const trees=[];
    const chapter=this.graph.graphKey&&this.graph.graphKey!=='local';
    for(let i=0;i<this.roadCenters.length;i++) {
      const {edge}=this.roadCenters[i];
      for(let j=1;j<edge.points.length;j++) {
        const a=edge.points[j-1],b=edge.points[j],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
        for(let d=20;d<len-10;d+=chapter?450:45) {
          const ox=-(b[1]-a[1])/len*19,oz=(b[0]-a[0])/len*19;
          trees.push([a[0]+(b[0]-a[0])*d/len+ox,a[1]+(b[1]-a[1])*d/len+oz]);
        }
      }
    }
    const crowns=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(5,0),this.mat('#668e60'),trees.length);
    const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.7,1,6,5),this.mat('#a48760'),trees.length);
    trees.forEach((p,i)=>{dummy.position.set(p[0],8,p[1]);dummy.rotation.set(0,i,0);dummy.scale.set(1,1.3,1);dummy.updateMatrix();crowns.setMatrixAt(i,dummy.matrix);dummy.position.y=3;dummy.scale.set(1,1,1);dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);});
    this.townGroup.add(crowns,trunks);
  }
  makeCar() {
    const car=new THREE.Group();
    car.add(this.box(7,2.1,12,'#f22b96',0,2.1,0),this.box(7.1,.5,8,'#ff68b6',0,3.3,1));
    car.add(this.box(5.8,1.3,4.1,'#334d48',0,3.6,0));
    car.add(this.box(6,2,.32,'#c5e8de',0,4.5,-2.2));
    car.add(this.box(6,.35,2.1,'#f7ddbd',0,5,1.5)); // Del Sol targa bar
    car.add(this.box(6.6,.5,.6,'#e9d5ad',0,1.7,-6.1),this.box(6.6,.5,.6,'#e9d5ad',0,1.7,6.1));
    for(const x of [-3.6,3.6])for(const z of [-3.8,3.8]) {
      const wheel=new THREE.Mesh(new THREE.CylinderGeometry(1.4,1.4,.8,10),this.mat('#304641'));
      wheel.rotation.z=Math.PI/2;wheel.position.set(x,1.4,z);car.add(wheel);
      const hub=new THREE.Mesh(new THREE.CylinderGeometry(.65,.65,.86,10),this.mat('#d5d8cc'));hub.rotation.z=Math.PI/2;hub.position.copy(wheel.position);car.add(hub);
    }
    for(const x of [-2.1,2.1]) {
      car.add(this.box(1.7,.7,.2,'#fff3b8',x,2.5,-6.05));
      car.add(this.box(1.7,.6,.2,'#a02d32',x,2.5,6.05));
    }
    // Tiny driver and a Santa hat: deliberately temporary, no personal likeness.
    const head=new THREE.Mesh(new THREE.SphereGeometry(.95,8,6),this.mat('#efbd91'));head.position.set(-1.5,4.4,-.3);car.add(head);
    const hat=new THREE.Mesh(new THREE.ConeGeometry(1.1,2,8),this.mat('#cf493e'));hat.position.set(-1.5,5.7,-.3);hat.rotation.z=-.3;car.add(hat);
    const puff=new THREE.Mesh(new THREE.SphereGeometry(.4,6,5),this.mat('#fff7e6'));puff.position.set(-1.1,6.7,-.3);car.add(puff);
    const shadow=new THREE.Mesh(new THREE.CircleGeometry(7,24),new THREE.MeshBasicMaterial({color:'#294739',transparent:true,opacity:.15}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.14;shadow.scale.y=1.2;car.add(shadow);
    return car;
  }
  makeLabels() {
    this.labelItems=[];const byName=new Map();
    this.currentStreetLabel=document.createElement('span');this.currentStreetLabel.className='road-label current-street';this.labels.appendChild(this.currentStreetLabel);
    for(const item of this.roadCenters) {
      if(item.edge.kind==='service' || item.edge.name==='Parking / access lane')continue;
      if((byName.get(item.edge.name)||[]).some(p=>Math.hypot(p[0]-item.point[0],p[1]-item.point[1])<170))continue;
      if(!byName.has(item.edge.name))byName.set(item.edge.name,[]);byName.get(item.edge.name).push(item.point);
      const el=document.createElement('span');el.className='road-label';el.textContent=item.edge.name;this.labels.appendChild(el);
      this.labelItems.push({...item,el});
    }
  }
  resize() {
    const w=this.element.clientWidth,h=this.element.clientHeight;if(!w||!h)return;this.width=w;this.height=h;
    this.renderer.setSize(w,h,false);const half=h<600?95:innerWidth<700?135:180;
    this.camera.left=-half*w/h;this.camera.right=half*w/h;this.camera.top=half;this.camera.bottom=-half;
    this.normalHalf=half;this.viewHalf=null;this.camera.updateProjectionMatrix();
  }
  render(drive,dt) {
    const anticipation=drive.previewTurn?.()||0;
    const lateral=anticipation*Math.min(1,drive.speed/8)*.65;
    const pose=new THREE.Vector3(drive.point[0]+Math.cos(drive.heading)*lateral,.1,drive.point[1]+Math.sin(drive.heading)*lateral);
    if(this.first)this.car.position.copy(pose);else this.car.position.lerp(pose,Math.min(1,dt*24));
    const targetAngle=-drive.heading-anticipation*.19;
    this.car.rotation.y+=Math.atan2(Math.sin(targetAngle-this.car.rotation.y),Math.cos(targetAngle-this.car.rotation.y))*Math.min(1,dt*12);
    this.car.rotation.z+=(anticipation*.045-this.car.rotation.z)*Math.min(1,dt*8);
    const braking=(this.previousSpeed??drive.speed)-drive.speed;
    this.car.rotation.x+=(Math.max(-.035,Math.min(.035,braking*.018))-this.car.rotation.x)*Math.min(1,dt*10);this.previousSpeed=drive.speed;
    const exploring=this.style==='discovery'&&this.discovery;
    const browsing=exploring&&!this.discovery.following;const center=browsing?this.discovery.center:drive.point,want=browsing?this.discovery.half:this.normalHalf;
    // Zoom eases between worlds (and while pinching) instead of jumping, so the camera stays continuous.
    if(this.curHalf==null||this.first)this.curHalf=want;else this.curHalf+=(want-this.curHalf)*Math.min(1,dt*7);
    if(Math.abs(this.curHalf-want)<.02*want)this.curHalf=want;
    const half=this.curHalf;this.car.visible=!exploring||this.discovery.following;
    if(half!==this.viewHalf){this.viewHalf=half;this.camera.left=-half*this.width/this.height;this.camera.right=half*this.width/this.height;this.camera.top=half;this.camera.bottom=-half;this.camera.far=Math.max(1600,half*10);this.camera.updateProjectionMatrix();}
    this.target.set(center[0],0,center[1]);
    if(this.first){this.follow.copy(this.target);this.first=false;}
    this.follow.lerp(this.target,Math.min(1,dt*5));
    if(exploring&&this.discovery.following){this.discovery.center=[this.follow.x,this.follow.z];this.discovery.half=this.curHalf;}
    this.ground.position.x=this.follow.x;this.ground.position.z=this.follow.z;
    // Fixed north-up, gently tilted overhead view; the car alone turns.
    const mobile=innerWidth<700;this.camera.position.copy(this.follow).add(new THREE.Vector3(0,300,140).multiplyScalar(Math.max(1,half/180)));
    this.camera.lookAt(this.follow);this.camera.updateMatrixWorld();
    if(this.northArrow) {
      const center=this.follow.clone().project(this.camera);
      const north=this.follow.clone().add(new THREE.Vector3(0,0,-30)).project(this.camera);
      this.northArrow.style.transform=`rotate(${Math.atan2(north.x-center.x,north.y-center.y)}rad)`;
    }
    this.animateTarget();this.trail?.update(half,dt);this.renderer.render(this.scene,this.camera);
    if(['real','hybrid'].includes(this.style)){this.aerialFocus=[drive.point[0]+Math.sin(drive.heading)*Math.min(768,drive.speed*3),drive.point[1]-Math.cos(drive.heading)*Math.min(768,drive.speed*3)];this.ensureAerial(drive.point);}
    const near=this.labelItems.filter(i=>Math.hypot(i.point[0]-drive.point[0],i.point[1]-drive.point[1])<380)
      .sort((a,b)=>Math.hypot(a.point[0]-drive.point[0],a.point[1]-drive.point[1])-Math.hypot(b.point[0]-drive.point[0],b.point[1]-drive.point[1]));
    const visible=new Set(near.slice(0,mobile?7:16));const occupied=[];
    for(const item of this.labelItems) {
      if(!visible.has(item)||item.edge.name===drive.edge?.name){item.el.hidden=true;continue;}
      const p=new THREE.Vector3(item.point[0],3,item.point[1]).project(this.camera);
      const x=(p.x+1)*this.width/2,y=(-p.y+1)*this.height/2;
      const blocked=x<50||x>this.width-70||y<75||y>this.height-80||
        occupied.some(q=>Math.abs(q[0]-x)<110&&Math.abs(q[1]-y)<25);
      item.el.hidden=blocked;if(blocked)continue;occupied.push([x,y]);
      item.el.style.left=`${x}px`;item.el.style.top=`${y}px`;
    }
    const current=drive.edge||drive.previous;
    this.currentStreetLabel.hidden=!current;
    if(current){const at=drive.edge?Math.min(current.length,drive.along+36):current.length;
      const anchor=pointAt(current,at).point,p=new THREE.Vector3(anchor[0],3,anchor[1]).project(this.camera);
      this.currentStreetLabel.textContent=current.name;this.currentStreetLabel.style.left=`${(p.x+1)*this.width/2}px`;this.currentStreetLabel.style.top=`${(-p.y+1)*this.height/2}px`;}
    this.discovery?.render(drive.point,drive.heading);
  }
  headingFromScreen(x,y){return Math.atan2(x,y);}
  // Screen position -> ground point (graph coordinates). Independent of zoom, so range checks use metres.
  groundPoint(clientX,clientY){
    const rect=this.renderer.domElement.getBoundingClientRect();if(!rect.width||!rect.height)return null;
    const ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((clientX-rect.left)/rect.width*2-1,-((clientY-rect.top)/rect.height)*2+1),this.camera);
    const hit=new THREE.Vector3();return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),0),hit)?[hit.x,hit.z]:null;
  }
  screenPoint(point){const rect=this.renderer.domElement.getBoundingClientRect(),v=new THREE.Vector3(point[0],0,point[1]).project(this.camera);return [rect.left+(v.x+1)/2*rect.width,rect.top+(1-v.y)/2*rect.height];}
  // Temporary "Drive There" target marker (pulsing ring + pin); pass null to remove it.
  setTarget(point,tone='go'){
    if(!this.targetMarker){
      const group=new THREE.Group(),color=new THREE.Color('#e0a33a');
      const ring=new THREE.Mesh(new THREE.RingGeometry(7,10,40),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.95,side:THREE.DoubleSide,depthTest:false}));
      const dot=new THREE.Mesh(new THREE.CircleGeometry(3,24),new THREE.MeshBasicMaterial({color:'#d9534f',transparent:true,opacity:.95,side:THREE.DoubleSide,depthTest:false}));
      for(const m of [ring,dot]){m.rotation.x=-Math.PI/2;m.renderOrder=50;group.add(m);}
      group.userData={ring,dot};this.targetMarker=group;this.scene.add(group);
    }
    this.targetMarker.visible=!!point;this.targetTone=tone;
    if(point){this.targetMarker.position.set(point[0],1.2,point[1]);this.targetStart=performance.now();}
  }
  animateTarget(){
    const m=this.targetMarker;if(!m||!m.visible)return;const t=(performance.now()-this.targetStart)/1000,pulse=1+.18*Math.sin(t*6);
    m.userData.ring.scale.setScalar(pulse);m.userData.ring.material.color.set(this.targetTone==='bad'?'#d9534f':'#e0a33a');
    if(this.targetTone==='bad'&&t>1.1)m.visible=false;
  }
  screenAngle(heading){
    const c=this.target.clone().project(this.camera),p=this.target.clone().add(new THREE.Vector3(Math.sin(heading)*10,0,-Math.cos(heading)*10)).project(this.camera);
    return Math.atan2((p.x-c.x)*this.width,(p.y-c.y)*this.height);
  }
  replaceVehicle(object,scale=1.8){this.scene.remove(this.car);this.car=object;this.car.scale.setScalar(scale);this.scene.add(this.car);}
  async loadAerial(x,z){
    const key=`${x}:${z}`;if(this.aerialTiles.has(key))return this.aerialTiles.get(key).promise;
    const item={mesh:null};this.aerialTiles.set(key,item);
    item.promise=new Promise((resolve,reject)=>{this.aerialQueue.push({x,z,cancel:()=>{if(this.aerialTiles.get(key)===item)this.aerialTiles.delete(key);reject(new Error('Obsolete queued tile'));},start:()=>{
      item.started=true;const done=()=>{item.started=false;this.aerialActive--;this.pumpAerial();};
      let settled=false;const timer=setTimeout(()=>item.abort?.(),45000);
      const image=new THREE.ImageLoader().load(`/api/christmas/aerial/${x}/${z}.jpg${this.aerialQuery||''}`,loaded=>{
        if(settled||this.disposed)return;settled=true;clearTimeout(timer);const texture=new THREE.Texture(loaded);texture.needsUpdate=true;texture.colorSpace=THREE.SRGBColorSpace;
        const mesh=new THREE.Mesh(new THREE.PlaneGeometry(512,512),new THREE.MeshBasicMaterial({map:texture}));
        mesh.rotation.x=-Math.PI/2;mesh.position.set(x*512,-.03,z*512);this.aerialGroup.add(mesh);item.mesh=mesh;done();resolve(true);
      },undefined,()=>{if(settled)return;settled=true;clearTimeout(timer);done();reject(new Error('Aerial unavailable'));});
      item.abort=()=>{if(settled)return;settled=true;clearTimeout(timer);image.removeAttribute('src');done();reject(new Error('Aerial request cancelled or timed out'));};
    }});this.pumpAerial();}).catch(error=>{if(this.aerialTiles.get(key)===item)this.aerialTiles.delete(key);throw error;});return item.promise;
  }
  pumpAerial(){
    if(this.disposed)return;const focus=this.aerialWanted||[this.car?.position.x??this.target.x,this.car?.position.z??this.target.z],cx=Math.round(focus[0]/512),cz=Math.round(focus[1]/512);
    this.aerialQueue.sort((a,b)=>Math.hypot(a.x*512-focus[0],a.z*512-focus[1])-Math.hypot(b.x*512-focus[0],b.z*512-focus[1]));
    while(this.aerialActive<2&&this.aerialQueue.length){
      // The photograph under the car gets a slot before speculative neighbors.
      const current=this.aerialTiles.get(`${cx}:${cz}`);let index=0;
      if(!current?.mesh&&!current?.started){const under=this.aerialQueue.findIndex(j=>j.x===cx&&j.z===cz);if(under>=0)index=under;}
      this.aerialActive++;this.aerialQueue.splice(index,1)[0].start();
    }
  }
  ensureAerial(point){
    this.aerialWanted=[...point];
    const x=Math.round(point[0]/512),z=Math.round(point[1]/512),key=`${x}:${z}`;
    // Revisit holes while stationary as well as after crossing a cell boundary.
    // Keep an aligned road map beneath imagery, so a slow tile is never blank terrain.
    this.roadGroup.visible=true;
    if(performance.now()<(this.nextAerialCheck||0))return;
    const now=performance.now(),sample=this.aerialSample;
    this.aerialTravelSpeed=sample?Math.hypot(point[0]-sample.point[0],point[1]-sample.point[1])/Math.max(.1,(now-sample.at)/1000):0;
    this.aerialSample={point:[...point],at:now};const fast=this.aerialTravelSpeed>160;
    this.nextAerialCheck=now+1000;this.aerialCenter=key;
    this.ensureOverview(point);
    const ready=!!this.aerialTiles.get(key)?.mesh||[...(this.overviewTiles?.values()||[])].some(t=>t.mesh&&Math.abs(t.mesh.position.x-point[0])<4096&&Math.abs(t.mesh.position.z-point[1])<4096);if(ready!==this.imageryReady){this.imageryReady=ready;window.dispatchEvent(new CustomEvent('ch-aerial-state',{detail:{ready}}));}
    const pending=[];for(const job of this.aerialQueue){if(fast||Math.abs(job.x-x)>3||Math.abs(job.z-z)>3)job.cancel();else pending.push(job);}this.aerialQueue=pending;
    for(const [id,item] of this.aerialTiles){const [tx,tz]=id.split(':').map(Number);if(!fast&&item.started&&(Math.abs(tx-x)>2||Math.abs(tz-z)>2))item.abort?.();}
    const current=this.aerialTiles.get(key);
    if(!fast&&!current?.mesh&&!current?.started&&this.aerialActive>=2){const obsolete=[...this.aerialTiles].filter(([id,t])=>t.started&&id!==key).sort(([a],[b])=>{const [ax,az]=a.split(':').map(Number),[bx,bz]=b.split(':').map(Number);return Math.hypot(bx-x,bz-z)-Math.hypot(ax-x,az-z);});obsolete[0]?.[1].abort?.();}
    this.aerialRetry??=new Map();
    const request=(tx,tz)=>{const id=`${tx}:${tz}`,retry=this.aerialRetry.get(id);
      // A speculative failure must not impose its 60 s cooldown once it becomes
      // the photograph under the car (style toggling used to bypass that wait).
      if(id===key&&retry&&!retry.current){retry.current=true;retry.at=Math.min(retry.at,performance.now()+2000);}
      if(this.aerialTiles.has(id)||(retry&&retry.at>performance.now()))return;
      this.loadAerial(tx,tz).then(()=>this.aerialRetry.delete(id)).catch(()=>{const tries=(retry?.tries||0)+1;this.aerialRetry.set(id,{tries,current:id===key,at:performance.now()+(tries%3===0?(id===key?15000:60000):Math.min(15000,2000*tries))});});};
    if(!fast){request(x,z);
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)request(x+dx,z+dz);
    // Prefetch in the actual direction of motion, not toward the hidden destination.
    const [fx,fz]=this.aerialFocus||point;request(Math.round(fx/512),Math.round(fz/512));}
    for(const [id,item] of this.aerialTiles){const [tx,tz]=id.split(':').map(Number);
      // Do not discard old coverage until the current neighborhood has loaded.
      if(item.mesh&&[...this.aerialTiles.values()].filter(t=>t.mesh).length>12&&(Math.abs(tx-x)>1||Math.abs(tz-z)>1)){item.mesh.material.map.dispose();item.mesh.material.dispose();item.mesh.geometry.dispose();this.aerialGroup.remove(item.mesh);this.aerialTiles.delete(id);}}
    for(const id of this.aerialRetry.keys()){const [tx,tz]=id.split(':').map(Number);if(Math.abs(tx-x)>4||Math.abs(tz-z)>4)this.aerialRetry.delete(id);}
    this.pumpAerial();
  }
  // Aligned, lower-resolution coverage beneath detail tiles. At Cruise speeds a
  // new 512 m export cannot arrive at every boundary; never stretch old photos.
  ensureOverview(point){
    this.overviewTiles??=new Map();if(this.overviewBusy||this.disposed)return;
    const span=8192,cx=Math.round(point[0]/span),cz=Math.round(point[1]/span);
    const wanted=[[cx,cz]];
    const lead=this.aerialFocus||point,look=point.map((v,i)=>v+Math.max(-8192,Math.min(8192,(lead[i]-v)*10)));
    wanted.push([Math.round(look[0]/span),Math.round(look[1]/span)]);
    for(const [axis,value] of point.entries())if(Math.abs(value-[cx,cz][axis]*span)>span/2-900){const p=[cx,cz];p[axis]+=Math.sign(value-p[axis]*span);wanted.push(p);}
    for(const [x,z] of wanted){
      const key=`${x}:${z}`,old=this.overviewTiles.get(key);if(old?.mesh||old?.retryAt>performance.now())continue;
      const item={tries:(old?.tries||0)+1};this.overviewTiles.set(key,item);this.overviewBusy=true;
      let settled=false;const done=()=>{clearTimeout(timer);this.overviewBusy=false;};
      const fail=()=>{if(settled)return;settled=true;done();item.retryAt=performance.now()+Math.min(15000,item.tries*2000);};
      const timer=setTimeout(()=>{image.removeAttribute('src');fail();},45000);
      const query=this.aerialQuery?`${this.aerialQuery}&span=${span}`:`?span=${span}`;
      const image=new THREE.ImageLoader().load(`/api/christmas/aerial/${x}/${z}.jpg${query}`,loaded=>{
        if(settled||this.disposed)return;settled=true;done();const texture=new THREE.Texture(loaded);texture.needsUpdate=true;texture.colorSpace=THREE.SRGBColorSpace;
        const mesh=new THREE.Mesh(new THREE.PlaneGeometry(span,span),new THREE.MeshBasicMaterial({map:texture}));mesh.rotation.x=-Math.PI/2;mesh.position.set(x*span,-.045,z*span);this.aerialGroup.add(mesh);item.mesh=mesh;
        const at=this.aerialWanted||point,ordered=[...this.overviewTiles].sort(([,a],[,b])=>(b.mesh?Math.hypot(b.mesh.position.x-at[0],b.mesh.position.z-at[1]):Infinity)-(a.mesh?Math.hypot(a.mesh.position.x-at[0],a.mesh.position.z-at[1]):Infinity));
        for(const [id,t] of ordered)if(id!==key&&this.overviewTiles.size>4){if(t.mesh){this.aerialGroup.remove(t.mesh);t.mesh.material.map.dispose();t.mesh.material.dispose();t.mesh.geometry.dispose();}this.overviewTiles.delete(id);}
      },undefined,fail);
      this.overviewAbort=()=>{image.removeAttribute('src');fail();};break;
    }
  }
  async setStyle(style){
    const request=this.styleRequest=(this.styleRequest||0)+1;
    if(['real','hybrid'].includes(style)){
      this.applyStyle(style); // The aligned road view is usable while photographs arrive.
      // Load the tile under the car, not the Discovery camera (which may be kilometres away in a regional map).
      try{const at=this.car?.position||this.target;await this.loadAerial(Math.round(at.x/512),Math.round(at.z/512));}
      catch{if(request!==this.styleRequest)return null;this.applyStyle(style);return false;}
    }
    if(request!==this.styleRequest)return null;
    this.applyStyle(style);return true;
  }
  applyStyle(style){this.style=style;this.roadGroup.visible=style!=='discovery';this.townGroup.visible=style==='cartoon';this.aerialGroup.visible=['real','hybrid'].includes(style);this.aerialCenter=null;this.viewHalf=null;
    // Aerial planes sit below the logical streets but above the fallback road mesh.
    this.roadGroup.position.y=['real','hybrid'].includes(style)?-.12:0;
    if(this.discovery)this.discovery.group.visible=style==='discovery';
    const night=style==='discovery',sky=night?'#030817':'#c4d9b5';this.scene.background.set(sky);this.renderer.setClearColor(sky);this.ground.visible=!night;
    const credit=document.getElementById('map-credit');if(credit){const link=(name,href)=>Object.assign(document.createElement('a'),{textContent:name,href,target:'_blank',rel:'noreferrer'});
      credit.replaceChildren(...(['real','hybrid'].includes(style)?['Imagery ',link('USGS / USDA','https://www.usgs.gov/centers/eros/science/usgs-eros-archive-aerial-photography-national-agriculture-imagery-program-naip'),' Â· ']:[]),'Map data Â© ',link('OpenStreetMap','https://www.openstreetmap.org/copyright'),' Â· ODbL');}}
  showRoadside(event){
    const marker=this.box(7,10,1,'#ffe0ac',this.car.position.x+16,5,this.car.position.z);this.scene.add(marker);setTimeout(()=>{this.scene.remove(marker);marker.geometry.dispose();marker.material.dispose();},(event.duration||5)*1000);
  }
}
