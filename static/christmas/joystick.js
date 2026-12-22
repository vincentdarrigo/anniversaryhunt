export class TouchStick {
  constructor(element,onVector){
    this.el=element;this.knob=element.querySelector('.stick-knob');this.onVector=onVector;this.pointer=null;this.deadZone=.16;
    element.addEventListener('pointerdown',event=>{if(this.pointer!==null)return;event.preventDefault();this.pointer=event.pointerId;try{element.setPointerCapture(event.pointerId);}catch{this.release(true);return;}this.move(event);});
    element.addEventListener('pointermove',event=>{if(event.pointerId===this.pointer){event.preventDefault();this.move(event);}});
    for(const type of ['pointerup','pointercancel','lostpointercapture'])element.addEventListener(type,event=>{if(event.pointerId===this.pointer)this.release(type!=='pointerup');});
    window.addEventListener('blur',()=>this.release(true));document.addEventListener('visibilitychange',()=>{if(document.hidden)this.release(true);});
  }
  move(event){
    const r=this.el.getBoundingClientRect(),radius=r.width*.33;let x=(event.clientX-r.left-r.width/2)/radius,y=(event.clientY-r.top-r.height/2)/radius;
    const magnitude=Math.hypot(x,y);if(magnitude>1){x/=magnitude;y/=magnitude;}
    this.knob.style.transform=`translate(${x*radius}px,${y*radius}px)`;
    if(magnitude<this.deadZone)this.onVector(0,0);else this.onVector(x,-y);
  }
  release(cancelled=false){const id=this.pointer;this.pointer=null;try{if(id!==null&&this.el.hasPointerCapture(id))this.el.releasePointerCapture(id);}catch{}this.knob.style.transform='translate(0px,0px)';this.onVector(0,0,cancelled);}
}
