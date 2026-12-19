import * as THREE from '/static/vendor/three/three.module.js';

// Temporary neon directional trail: a glowing ribbon with chevrons that flow toward the end of the revealed stretch.
// It lives in the shared scene, so it survives switching between Real World, Cartoon and Discovery.
const canvasTexture=(w,h,paint)=>{const c=document.createElement('canvas');c.width=w;c.height=h;paint(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.wrapS=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;return t;};
export function ribbon(points,width,y,colorAt,uvScale=1){
  const n=points.length,pos=new Float32Array(n*6),uv=new Float32Array(n*4),col=new Float32Array(n*6),index=[];let run=0;
  for(let i=0;i<n;i++){
    const prev=points[Math.max(0,i-1)],next=points[Math.min(n-1,i+1)];let dx=next[0]-prev[0],dz=next[1]-prev[1];const len=Math.hypot(dx,dz)||1;dx/=len;dz/=len;
    if(i)run+=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
    const ox=-dz*width/2,oz=dx*width/2,[x,z]=points[i],c=colorAt(i,run);
    pos.set([x+ox,y,z+oz,x-ox,y,z-oz],i*6);uv.set([run*uvScale,0,run*uvScale,1],i*4);col.set([c[0],c[1],c[2],c[0],c[1],c[2]],i*6);
    if(i<n-1){const a=i*2;index.push(a,a+1,a+2,a+2,a+1,a+3);}
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('uv',new THREE.BufferAttribute(uv,2));g.setAttribute('color',new THREE.BufferAttribute(col,3));g.setIndex(index);return {geometry:g,length:run};
}
export class NeonTrail{
  constructor(world){
    this.world=world;this.group=new THREE.Group();this.group.renderOrder=60;world.scene.add(this.group);this.points=null;this.width=0;this.born=0;
    this.glowTex=canvasTexture(4,64,(g,w,h)=>{const grad=g.createLinearGradient(0,0,0,h);grad.addColorStop(0,'rgba(255,255,255,0)');grad.addColorStop(.5,'rgba(255,255,255,1)');grad.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=grad;g.fillRect(0,0,w,h);});
    this.chevTex=canvasTexture(64,64,(g,w,h)=>{g.clearRect(0,0,w,h);g.lineCap='round';g.lineJoin='round';g.strokeStyle='#ffffff';g.shadowColor='#ffffff';g.shadowBlur=6;g.lineWidth=7;
      g.beginPath();g.moveTo(14,12);g.lineTo(46,32);g.lineTo(14,52);g.stroke();});
  }
  material(map,opacity){return new THREE.MeshBasicMaterial({map,transparent:true,opacity,vertexColors:true,blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false,side:THREE.DoubleSide});}
  set(points){this.points=points.map(p=>[p[0],p[1]]);this.born=performance.now();this.width=0;this.rebuild(this.targetWidth(this.world.curHalf||180));}
  clear(){this.points=null;this.dispose();}
  get active(){return !!this.points;}
  targetWidth(half){return Math.max(6,Math.min(110,half*.03));}
  dispose(){for(const m of [...this.group.children]){this.group.remove(m);m.geometry.dispose();m.material.dispose();}this.glow=this.core=this.chev=null;}
  rebuild(width){
    this.dispose();if(!this.points)return;this.width=width;
    const total=this.points.reduce((s,p,i)=>i?s+Math.hypot(p[0]-this.points[i-1][0],p[1]-this.points[i-1][1]):0,0)||1;
    // Bright near the player, easing out toward the end: the trail never ends at a hard "destination" marker.
    const fade=(i,run)=>{const t=run/total,f=Math.min(1,run/(width*3))*Math.pow(1-t,.7)+.08*(1-t);return [1*f,.28*f+.0,.85*f];};
    const mk=(w,uvs,color,map,opacity,y)=>{const r=ribbon(this.points,w,y,(i,run)=>{const f=fade(i,run);return [f[0]*color[0],f[1]*color[1],f[2]*color[2]];},uvs);const mesh=new THREE.Mesh(r.geometry,this.material(map,opacity));mesh.renderOrder=60;this.group.add(mesh);return mesh;};
    this.glow=mk(width*2.6,1/(width*3),[1,1,1],this.glowTex,.55,1.3);
    this.core=mk(width*.9,1/(width*3),[1,1,1],this.glowTex,1,1.4);
    this.chev=mk(width*1.5,1/(width*1.3),[.95,.85,1.6],this.chevTex,1,1.5);
    this.chevTex.repeat.set(1,1);
  }
  update(half,dt){
    if(!this.points)return;const want=this.targetWidth(half);
    if(Math.abs(want/this.width-1)>.22)this.rebuild(want);
    this.chevTex.offset.x-=dt*.9;const grow=Math.min(1,(performance.now()-this.born)/700);this.group.visible=true;
    for(const m of this.group.children)m.material.opacity=(m===this.glow?.55:1)*grow*(.86+.14*Math.sin(performance.now()/260));
  }
}
