// Lightweight data-driven RPG dialogue. Scenes are JSON:
// {id, background?:{src|color}, music?:{src}, lines:[{speaker, kind:'speech'|'thought'|'phone'|'narration',
//   text, expression?, animation?, portrait?:{src}, background?, sfx?, audio?, clue?:true}]}
// Every optional asset can be missing or fail without blocking the scene.
export const KINDS=['speech','thought','phone','narration'];
export function normalizeScene(scene,characters={}){
  if(!scene||typeof scene!=='object'||!Array.isArray(scene.lines))return null;
  const lines=scene.lines.filter(l=>l&&typeof l.text==='string'&&l.text.trim()).map(l=>{
    const character=characters[l.speaker]||{};
    return {speaker:l.speaker||null,name:l.name??character.name??(l.kind==='narration'?'':l.speaker||''),
      kind:KINDS.includes(l.kind)?l.kind:'speech',text:l.text,expression:l.expression||'default',animation:l.animation||null,
      portrait:l.portrait||character.portraits?.[l.expression||'default']||character.portraits?.default||null,
      glyph:character.glyph||'',color:character.color||'#d77458',background:l.background||null,sfx:l.sfx||null,audio:l.audio||null,clue:!!l.clue};
  });
  return lines.length?{id:scene.id||null,background:scene.background||null,music:scene.music||null,lines,placeholder:!!scene.placeholder}:null;
}
// Text reveal: visible prefix after `elapsed` seconds at `cps` characters per second.
export function revealed(text,elapsed,cps=45){if(!(cps>0))return text;return text.slice(0,Math.max(0,Math.min(text.length,Math.floor(elapsed*cps))));}
const safeMedia=src=>typeof src==='string'&&src.startsWith('/api/christmas/media/');

export class DialoguePlayer {
  // `root` is a <dialog>; `scope` is a query string (e.g. 'campaign=x') appended to media URLs.
  constructor(root,{scope='',cps=45}={}){
    this.root=root;this.scope=scope;this.cps=cps;this.active=false;
    this.el={bg:root.querySelector('.dlg-bg'),portrait:root.querySelector('.dlg-portrait'),name:root.querySelector('.dlg-name'),
      kind:root.querySelector('.dlg-kind'),text:root.querySelector('.dlg-text'),next:root.querySelector('.dlg-next'),skip:root.querySelector('.dlg-skip'),box:root.querySelector('.dlg-box')};
    root.addEventListener('cancel',e=>e.preventDefault());
  }
  url(src){if(!safeMedia(src))return null;return this.scope?`${src}${src.includes('?')?'&':'?'}${this.scope}`:src;}
  play(rawScene,characters={},options={}){
    const scene=normalizeScene(rawScene,characters);if(!scene)return Promise.resolve('empty');
    if(this.active)return Promise.resolve('busy');
    this.active=true;const {root,el}=this;let index=0,timer=0,started=0,line=null,audio=[];
    const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stopAudio=()=>{for(const a of audio){try{a.pause();}catch{}}audio=[];};
    let suspendedAt=null,resumeAudio=[];
    this.suspend=()=>{if(suspendedAt!==null)return;suspendedAt=performance.now();resumeAudio=audio.filter(a=>!a.paused);for(const a of resumeAudio)a.pause();};
    this.resume=()=>{if(suspendedAt===null)return;started+=performance.now()-suspendedAt;suspendedAt=null;for(const a of resumeAudio)a.play?.().catch(()=>{});resumeAudio=[];};
    const sound=(src,loop=false)=>{const u=this.url(src);if(!u||options.muted)return;try{const a=new Audio(u);a.loop=loop;a.addEventListener('error',()=>{});audio.push(a);a.play?.().catch(()=>{});}catch{}};
    // Background: {src?, color?, label?, placeholder?, credit?}. A placeholder or credit is always labelled
    // on screen; a missing/broken image simply leaves the plain gradient. Art is data, never engine code.
    const setBackground=bg=>{el.bg.style.backgroundImage='';el.bg.style.backgroundColor='';el.bg.dataset.state='plain';el.bg.replaceChildren();
      if(!bg)return;if(bg.color)el.bg.style.backgroundColor=bg.color;
      const chip=(cls,text)=>{const n=document.createElement('span');n.className=cls;n.textContent=text;el.bg.appendChild(n);};
      if(bg.placeholder||bg.kind==='placeholder')chip('dlg-chip',`PLACEHOLDER IMAGE${bg.label?' · '+bg.label:''}`);else if(bg.label)chip('dlg-chip',bg.label);
      if(bg.credit)chip('dlg-credit',bg.credit);
      const u=this.url(bg.src);
      if(u){const img=new Image();img.onload=()=>{el.bg.style.backgroundImage=`url("${u}")`;el.bg.dataset.state='image';};img.onerror=()=>{};img.src=u;}};
    const show=()=>{
      line=scene.lines[index];started=performance.now();root.dataset.kind=line.kind;root.dataset.expression=line.expression;root.dataset.animation=line.animation||'';
      root.dataset.speaker=line.speaker||'';el.box.classList.toggle('clue-line',line.clue);
      el.name.textContent=line.name;el.name.hidden=!line.name;el.kind.textContent={thought:'💭 thinking',phone:'📞 on the phone',speech:'',narration:''}[line.kind];
      el.kind.hidden=!el.kind.textContent;
      // Portrait: optional image, with a coloured glyph/initial placeholder that is never an error state.
      el.portrait.replaceChildren();el.portrait.hidden=line.kind==='narration';el.portrait.style.setProperty('--portrait',line.color);
      const fallback=document.createElement('span');fallback.className='dlg-glyph';fallback.textContent=line.glyph||(line.name||'?').slice(0,1);el.portrait.appendChild(fallback);
      const u=line.portrait?.src?this.url(line.portrait.src):null;
      if(u){const img=new Image();img.alt='';img.onload=()=>{el.portrait.replaceChildren(img);};img.onerror=()=>{};img.src=u;}
      if(line.background)setBackground(line.background);
      if(line.sfx)sound(line.sfx.src||line.sfx);if(line.audio)sound(line.audio.src||line.audio);
      el.text.textContent='';el.next.textContent=index===scene.lines.length-1?'Done ▸':'Continue ▸';
      cancelAnimationFrame(timer);
      const tick=()=>{const visible=reduce?line.text:revealed(line.text,((suspendedAt??performance.now())-started)/1000,this.cps);el.text.textContent=visible;
        if(visible.length<line.text.length)timer=requestAnimationFrame(tick);};tick();
    };
    return new Promise(resolve=>{
      const finish=result=>{cancelAnimationFrame(timer);document.removeEventListener('keydown',key,true);el.next.onclick=null;el.skip.onclick=null;el.box.onclick=null;
        stopAudio();this.suspend=this.resume=null;this.active=false;if(root.open)root.close();resolve(result);};
      const advance=()=>{
        if(el.text.textContent.length<line.text.length){cancelAnimationFrame(timer);el.text.textContent=line.text;return;}
        if(++index>=scene.lines.length)finish('finished');else show();};
      const key=e=>{if(!root.open)return;if(['Enter',' ','ArrowRight'].includes(e.key)){e.preventDefault();e.stopPropagation();advance();}
        else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish('skipped');}};
      document.addEventListener('keydown',key,true);el.next.onclick=advance;el.box.onclick=e=>{if(e.target===el.box||e.target===el.text)advance();};el.skip.onclick=()=>finish('skipped');
      root.dataset.placeholder=scene.placeholder?'true':'false';
      setBackground(scene.background);if(scene.music)sound(scene.music.src||scene.music,true);
      if(!root.open)root.showModal();show();el.next.focus({preventScroll:true});
    });
  }
}
