import {difficultyKey} from './detours.js';
export class PersonalRecords {
  constructor(storage,key='our_world:christmas:records:v1'){this.storage=storage;this.key=key;}
  read(){try{const data=JSON.parse(this.storage.getItem(this.key));return data&&typeof data==='object'&&!Array.isArray(data)?data:{};}catch{return {};}}
  bucket(mission,settings){return `${mission}:${difficultyKey(settings)}`;}
  get(mission,settings){const r=this.read()[this.bucket(mission,settings)];return r&&['fastest','shortest','mostLives','fewestHints'].every(k=>r[k]&&['time','distance','lives','hints'].every(f=>Number.isFinite(r[k][f])))?r:null;}
  add(mission,settings,run){const all=this.read(),key=this.bucket(mission,settings),old=this.get(mission,settings)||{};
    if(run.id&&(old.completedIds||[]).includes(run.id))return old;
    for(const [field,metric,direction] of [['fastest','time',-1],['shortest','distance',-1],['mostLives','lives',1],['fewestHints','hints',-1]])
      if(!old[field]||direction*(run[metric]-old[field][metric])>0)old[field]={...run};
    old.completions=(old.completions||0)+1;if(run.id)old.completedIds=[...(old.completedIds||[]),run.id].slice(-100);
    all[key]=old;try{this.storage.setItem(this.key,JSON.stringify(all));}catch{}return old;
  }
}
