export class SurpriseDirector {
  constructor(events=[],options={}){this.events=events;this.show=options.show||(()=>{});this.onError=options.onError||(()=>{});this.random=options.random||Math.random;this.campaign=options.campaign||new Set();this.mission=new Set();this.last=new Map();this.inside=new Set();this.queue=[];this.busy=false;this.waiters=[];}
  trigger(trigger,context={}){
    const now=context.time||0;
    for(const event of this.events){
      if(event.trigger!==trigger||(event.minMissionNumber||0)>(context.missionNumber||1))continue;
      if(event.segmentId&&event.segmentId!==context.segmentId)continue;
      if(event.center){const within=context.point&&Math.hypot(event.center[0]-context.point[0],event.center[1]-context.point[1])<=(event.radius||30);
        if(!within){this.inside.delete(event.id);continue;}if(this.inside.has(event.id))continue;this.inside.add(event.id);}
      if(event.once==='campaign'&&this.campaign.has(event.id)||event.once==='mission'&&this.mission.has(event.id))continue;
      if(now-(this.last.get(event.id)??-Infinity)<(event.cooldown||0))continue;
      if(this.random()>=(event.probability??1))continue;
      this.last.set(event.id,now);if(event.once==='campaign')this.campaign.add(event.id);if(event.once==='mission')this.mission.add(event.id);
      this.queue.push(event);
    }
    this.queue.sort((a,b)=>(b.priority||0)-(a.priority||0));this.flush();
  }
  whenIdle(){return !this.busy&&!this.queue.length?Promise.resolve():new Promise(resolve=>this.waiters.push(resolve));}
  cancel(){this.queue=[];if(!this.busy)for(const resolve of this.waiters.splice(0))resolve();}
  async flush(){if(this.busy||!this.queue.length)return;this.busy=true;try{await this.show(this.queue.shift());}catch(error){this.onError(error);}finally{this.busy=false;if(this.queue.length)this.flush();else for(const resolve of this.waiters.splice(0))resolve();}}
}
// Authored test placeholders, never downloaded media or personal memories.
export const demoSurprises=[
  {id:'arcade-start',trigger:'mission_start',once:'mission',type:'text',text:'Bumbum Navigation: no recalculating voice. You are the recalculating voice.'},
  {id:'arcade-hint',trigger:'hint_usage',once:'mission',type:'modal',blocking:true,title:'Bumbum Navigation Services',text:'Your complimentary nudge is ready. Please keep all pizza inside the vehicle until arrival.',priority:10}
];
