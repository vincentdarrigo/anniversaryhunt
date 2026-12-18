export const METERS_PER_MILE=1609.344;
export const PRESETS={Relaxed:{toleranceMiles:.4,lives:5,speed:24,showDistance:true},
  Normal:{toleranceMiles:.25,lives:3,speed:30,showDistance:true},Expert:{toleranceMiles:.15,lives:2,speed:36,showDistance:true}};
export function normalizeSettings(input={}){
  const number=(x,f,min,max)=>Number.isFinite(Number(x))?Math.max(min,Math.min(max,Number(x))):f;
  return {toleranceMiles:number(input.toleranceMiles,.25,.05,2),lives:Math.round(number(input.lives,3,1,9)),
    speed:number(input.speed,30,12,50),showDistance:input.showDistance!==false};
}
export const difficultyKey=s=>JSON.stringify(normalizeSettings(s));

export class DetourMonitor {
  constructor(initial,settings={},emit=()=>{}){
    this.settings=normalizeSettings(settings);this.emit=emit;this.initial=initial;this.current=initial;this.best=initial;
    this.lives=this.settings.lives;this.active=false;this.penalized=false;this.sustained=0;this.episodeTravel=0;this.cooldown=0;
  }
  update(remaining,travel,dt){
    this.current=remaining;if(!Number.isFinite(remaining)||travel<=.001||dt<=0)return;
    this.cooldown=Math.max(0,this.cooldown-dt);this.best=Math.min(this.best??remaining,remaining);
    const tolerance=this.settings.toleranceMiles*METERS_PER_MILE,excess=remaining-this.best;
    if(this.active&&excess<tolerance*.45){this.active=false;this.penalized=false;this.sustained=0;this.episodeTravel=0;this.emit('detour_recovered');}
    if(!this.active&&excess>tolerance+8){this.active=true;this.emit('detour_warning');}
    if(!this.active||this.penalized)return;
    if(excess>tolerance+8){this.sustained+=dt;this.episodeTravel+=travel;}
    else this.sustained=Math.max(0,this.sustained-dt*2);
    if(this.sustained>=4&&this.episodeTravel>=60&&this.cooldown===0){
      this.lives=Math.max(0,this.lives-1);this.penalized=true;this.cooldown=20;this.emit('life_lost');
      if(!this.lives)this.emit('lives_exhausted');
    }
  }
  save(){return {initial:this.initial,current:this.current,best:this.best,lives:this.lives,active:this.active,
    penalized:this.penalized,sustained:this.sustained,episodeTravel:this.episodeTravel,cooldown:this.cooldown};}
  restore(data){if(!data)return;for(const k of ['initial','current','best','sustained','episodeTravel','cooldown'])
    if(Number.isFinite(data[k])&&data[k]>=0)this[k]=data[k];
    if(Number.isInteger(data.lives))this.lives=Math.max(0,Math.min(this.settings.lives,data.lives));
    this.active=data.active===true;this.penalized=data.penalized===true;}
}
