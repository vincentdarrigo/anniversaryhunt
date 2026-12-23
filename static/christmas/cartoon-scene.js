// CH-13: a stop's cartoon, drawn live in the browser from scene data served with the private campaign
// (/api/christmas/media/cartoons/...). The scenery arrives pre-drawn ("pre:<id>"); the characters come from
// ./cartoon/art/cast.js. If anything is missing or fails, play() resolves 'error' and the game shows the written
// conversation instead, so a cartoon can never block the adventure.
import {Cartoon} from './cartoon/engine/player.js';
import {Sfx} from './cartoon/engine/sfx.js';
import {CAST} from './cartoon/art/cast.js';

const SOUND_KEY='our_world:christmas:cartoon-sound';
const safeMedia=src=>typeof src==='string'&&src.startsWith('/api/christmas/media/');
export function cartoonLibrary(scene){const lib={...CAST};for(const [id,markup] of Object.entries(scene?.pre||{}))lib[`pre:${id}`]=()=>({markup:String(markup)});return lib;}
export function validCartoon(data){const s=data?.scene;return !!(s&&Array.isArray(s.beats)&&s.beats.length&&Array.isArray(s.set)&&Array.isArray(s.cast));}

export class CartoonStage{
  // `root` is the <dialog id="cartoon-dialog">; `scope` is the campaign query appended to media URLs.
  constructor(root,{scope='',store=localStorage,audio=null}={}){
    this.root=root;this.scope=scope;this.store=store;this.audio=audio;this.cache=new Map();this.active=false;this.cartoon=null;this.ended=false;this.speed=1;
    const q=s=>root.querySelector(s);
    this.el={stage:q('.cartoon-stage'),title:q('.cartoon-title'),play:q('.cartoon-play'),replay:q('.cartoon-replay'),skip:q('.cartoon-skip'),done:q('.cartoon-done'),sound:q('.cartoon-sound'),status:q('.cartoon-status')};
    this.sfx=new Sfx();
    if(this.audio){this.audio.bindCartoonSfx(this.sfx);this.audio.onChange(()=>this.paintSound());}
    else this.sfx.on=this.readSound();
    this.paintSound();
    this.el.sound.onclick=()=>{if(this.audio){this.audio.unlock();this.audio.toggleMute();}else{this.sfx.on=!this.sfx.on;try{this.store.setItem(SOUND_KEY,this.sfx.on?'on':'off');}catch{}}this.paintSound();};
    root.addEventListener('cancel',e=>e.preventDefault());
  }
  readSound(){try{return this.store.getItem(SOUND_KEY)!=='off';}catch{return true;}}
  paintSound(){const on=this.audio?!this.audio.settings.muted:this.sfx.on;this.el.sound.textContent=on?'🔊':'🔇';this.el.sound.setAttribute('aria-label',on?'Sound on':'Sound off');this.el.sound.setAttribute('aria-pressed',String(on));}
  url(src){if(!safeMedia(src))return null;return this.scope?`${src}${src.includes('?')?'&':'?'}${this.scope}`:src;}
  load(src){
    const u=this.url(src);if(!u)return Promise.reject(new Error('Not a campaign cartoon'));
    if(!this.cache.has(u))this.cache.set(u,fetch(u,{signal:AbortSignal.timeout(15000)}).then(r=>{if(!r.ok)throw new Error(`Cartoon unavailable (${r.status})`);return r.json();})
      .then(d=>{if(!validCartoon(d))throw new Error('Cartoon data is incomplete');return d;}).catch(e=>{this.cache.delete(u);throw e;}));
    return this.cache.get(u);
  }
  preload(ref){if(ref?.src)this.load(ref.src).catch(()=>{});}
  // A small handle for Director's Cruise and automated checks.
  get state(){const c=this.cartoon;return {active:this.active,playing:!!c?.playing,ended:this.ended,t:c?.t||0,duration:c?.duration||0,title:this.el.title.textContent};}
  setSpeed(v){this.speed=Math.max(.25,Math.min(4,Number(v)||1));if(this.cartoon)this.cartoon.speed=this.speed;}
  pause(){this.cartoon?.pause();}
  suspend(){if(this.suspended)return;this.suspended=true;this.resumeAfterSuspend=!!this.cartoon?.playing;this.cartoon?.pause();}
  resumeFromSuspend(){if(!this.suspended)return;this.suspended=false;if(this.resumeAfterSuspend)this.resume();this.resumeAfterSuspend=false;}
  resume(){if(this.cartoon&&!this.ended)this.cartoon.play();}
  play(ref,{autoplay=!matchMedia('(prefers-reduced-motion: reduce)').matches}={}){
    if(!ref?.src)return Promise.resolve('empty');
    if(this.active)return Promise.resolve('busy');
    this.active=true;this.ended=false;const {root,el}=this;let skipped=false,data=null;
    el.title.textContent=ref.title||'';el.status.textContent='Drawing the scene…';el.status.hidden=false;el.done.hidden=true;el.stage.replaceChildren();
    root.dataset.state='loading';if(!root.open)root.showModal();
    return new Promise(resolve=>{
      const finish=result=>{document.removeEventListener('keydown',key,true);for(const b of [el.play,el.replay,el.skip,el.done])b.onclick=null;
        try{this.cartoon?.destroy();}catch{}this.cartoon=null;this.active=false;this.ended=false;delete root.dataset.state;if(root.open)root.close();resolve(result);};
      const paint=s=>{root.dataset.state=s;el.play.textContent=s==='playing'?'❚❚':'▶';el.play.setAttribute('aria-label',s==='playing'?'Pause the cartoon':'Play the cartoon');};
      const ended=()=>{this.ended=true;paint('ended');el.play.textContent='↺';el.play.setAttribute('aria-label','Watch again');el.done.hidden=false;el.done.focus({preventScroll:true});};
      const key=e=>{if(!root.open)return;
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish('skipped');}
        else if(e.key===' '&&e.target?.tagName!=='BUTTON'){e.preventDefault();e.stopPropagation();el.play.click();}
        else if(e.key==='Enter'&&this.ended&&e.target?.tagName!=='BUTTON'){e.preventDefault();e.stopPropagation();finish(skipped?'skipped':'finished');}};
      document.addEventListener('keydown',key,true);
      el.done.onclick=()=>finish(skipped?'skipped':'finished');
      this.load(ref.src).then(d=>{
        if(!this.active)return;data=d;
        // The stage must be on screen before drawing: path lengths and boxes are measured once.
        this.cartoon=new Cartoon(el.stage,structuredClone(data.scene),cartoonLibrary(data.scene),{sfx:this.sfx,tags:false,pencil:true,scribbleSound:false,
          onState:s=>{if(!this.ended||s==='playing'){this.ended=false;el.done.hidden=true;paint(s==='playing'?'playing':'paused');}},onEnd:ended});
        this.cartoon.speed=this.speed;el.status.hidden=true;
        el.play.onclick=()=>{const c=this.cartoon;if(!c)return;if(this.ended){this.ended=false;el.done.hidden=true;c.restart();}else c.playing?c.pause():c.play();};
        el.replay.onclick=()=>{this.ended=false;el.done.hidden=true;this.cartoon?.restart();};
        el.skip.onclick=()=>{skipped=true;this.cartoon?.skip();};
        if(autoplay&&!this.suspended)this.cartoon.play();else{if(this.suspended)this.resumeAfterSuspend=autoplay;paint('paused');el.play.focus({preventScroll:true});}
      }).catch(error=>{console.error(error);finish('error');});
    });
  }
}
