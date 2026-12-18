// Double-tap recogniser. A second quick tap near the first fires `onDouble`. Any multi-touch
// (pinch), drag, long press or interrupted gesture cancels it, so zooming and panning never trigger it.
export class DoubleTap {
  constructor(element,{onDouble,accept=()=>true,maxGap=340,maxDistance=32,maxHold=320,slop=10}={}){
    Object.assign(this,{element,onDouble,accept,maxGap,maxDistance,maxHold,slop});
    this.down=new Map();this.tainted=false;this.last=null;this.current=null;
    for(const [type,handler] of [['pointerdown',this.pointerDown],['pointermove',this.pointerMove],['pointerup',this.pointerUp],['pointercancel',this.pointerCancel]])
      element.addEventListener(type,handler.bind(this));
  }
  reset(){this.last=null;}
  pointerDown(event){
    if(!this.element.contains(event.target)){this.tainted=true;this.last=null;return;}
    this.down.set(event.pointerId,true);
    if(this.down.size>1){this.tainted=true;this.last=null;this.current=null;return;}
    this.current={x:event.clientX,y:event.clientY,t:event.timeStamp,moved:false};
  }
  pointerMove(event){
    if(this.current&&Math.hypot(event.clientX-this.current.x,event.clientY-this.current.y)>this.slop)this.current.moved=true;
  }
  pointerCancel(event){this.down.delete(event.pointerId);this.current=null;this.last=null;if(!this.down.size)this.tainted=false;}
  pointerUp(event){
    this.down.delete(event.pointerId);
    const current=this.current,tainted=this.tainted;
    if(!this.down.size)this.tainted=false;
    this.current=null;
    if(tainted||!current||current.moved||event.timeStamp-current.t>this.maxHold){this.last=null;return;}
    const tap={x:current.x,y:current.y,t:event.timeStamp};
    if(this.last&&tap.t-this.last.t<=this.maxGap&&Math.hypot(tap.x-this.last.x,tap.y-this.last.y)<=this.maxDistance){
      this.last=null;if(this.accept())this.onDouble(tap);return;
    }
    this.last=tap;
  }
}
