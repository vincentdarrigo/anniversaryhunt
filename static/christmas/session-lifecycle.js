// Background time is never gameplay time. Foregrounding offers an explicit,
// gesture-driven resume, independent of the player's own Pause setting.
export class SessionLifecycle {
  constructor({doc=document,win=window,onSuspend=()=>{},onReturn=()=>{},onResume=()=>{}}={}){
    Object.assign(this,{doc,win,onSuspend,onReturn,onResume});this.hidden=false;this.needsResume=false;
    win.addEventListener('blur',()=>this.suspend());
    win.addEventListener('pagehide',()=>this.suspend());
    doc.addEventListener('visibilitychange',()=>doc.hidden?this.suspend():this.returned());
    win.addEventListener('focus',()=>this.returned());win.addEventListener('pageshow',()=>this.returned());
  }
  suspend(){if(this.hidden)return;this.hidden=true;this.needsResume=true;this.onSuspend();}
  returned(){if(this.doc.hidden||!this.hidden)return;this.hidden=false;this.onReturn();}
  resume(){if(this.doc.hidden)return false;this.hidden=false;this.needsResume=false;this.onResume();return true;}
  get paused(){return this.hidden||this.needsResume;}
}
