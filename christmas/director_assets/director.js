// Private Director Mode and Director's Cruise (CH-13): drives the REAL engine through the campaign, for QA and for
// watching the adventure end to end. It never teleports: every metre is driven by the normal road engine (assisted
// driving on an accelerated clock) and every arrival is detected and validated exactly as for a player. The real
// cartoons, conversations, clue cards and transitions play at a readable pace. Saves live under the separate
// "director:" prefix, so a cruise never touches a player's progress.
// "Jump to a scene" is a separate preview for editing: it plays one cartoon and changes nothing.
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const $=id=>document.getElementById(id);
const fmt=s=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
(async()=>{
  let api=null;for(let i=0;i<600&&!(api=window.christmasDirectorApi);i++)await wait(100);
  if(!api)return;
  const params=new URLSearchParams(location.search),everything=params.get('scope')==='all';
  const campaignIds=api.campaign?.missions||[api.mission.id];
  const num=(v,d)=>Number.isFinite(Number(v))&&Number(v)>0?Number(v):d;
  const state={running:false,paused:false,scope:'campaign',speed:num(params.get('dspeed'),4),sceneSpeed:num(params.get('cspeed'),1),autoDialogue:true,skipCinematics:false,cartoon:params.get('cartoon')==='1',
    until:campaignIds.includes(params.get('until'))?params.get('until'):campaignIds[campaignIds.length-1],turbo:null,log:[],runStart:0,current:null,errors:[],lastProgress:{t:0,d:0},
    clueShown:null,clueAt:0,cartoonKey:null,cartoonEndAt:0,lineText:'',lineAt:0,victoryAt:0};
  const log=(type,detail={})=>{const row={t:Date.now(),at:state.runStart?+((Date.now()-state.runStart)/1000).toFixed(1):0,type,...detail};state.log.push(row);render();return row;};
  window.addEventListener('error',e=>{state.errors.push(String(e.message));log('error',{message:String(e.message)});});
  window.addEventListener('unhandledrejection',e=>{state.errors.push(String(e.reason));log('error',{message:String(e.reason)});});

  const opts=(list,sel)=>list.map(v=>`<option${String(v)===String(sel)?' selected':''}>${v}</option>`).join('');
  const panel=document.createElement('div');
  panel.id='director-panel';panel.style.cssText='position:fixed;top:8px;left:8px;z-index:99999;width:min(340px,92vw);max-height:80vh;overflow:auto;background:#101820f2;color:#e8eef2;font:12px/1.4 system-ui,sans-serif;border:1px solid #4a6a7a;border-radius:10px;padding:8px 10px;box-shadow:0 6px 24px #0008';
  panel.innerHTML=`<div style="display:flex;justify-content:space-between;align-items:center"><b>🎬 Director’s Cruise <span style="color:#f0b84a">(test harness · separate progress)</span></b><button id="d-min" style="min-width:32px">–</button></div>
  <div id="d-body"><label>Run <select id="d-scope"></select></label>
  <div><label>From <select id="d-from"></select></label> <button id="d-go" title="Clear the Director’s own progress and start the cruise at this stop">Start here</button></div>
  <label>Until <select id="d-until"></select></label>
  <div><label>Driving <select id="d-speed">${opts([0.5,1,2,4,8,16,32],state.speed)}</select>×</label> <label>Scenes <select id="d-cspeed">${opts([0.75,1,1.5,2,4],state.sceneSpeed)}</select>×</label></div>
  <label><input id="d-auto" type="checkbox" checked> Auto-advance dialogue</label>
  <label><input id="d-skip" type="checkbox"> Skip cinematics</label>
  <label><input id="d-cartoon" type="checkbox"${state.cartoon?' checked':''}> Cartoon map (fastest)</label>
  <div style="margin:6px 0"><button id="d-run">▶ Run</button> <button id="d-pause" disabled>Ⅱ Pause</button> <button id="d-next" disabled title="Skip the current scene and hurry to the next destination">⏭ Next destination</button> <button id="d-stop" disabled>■ Stop</button> <button id="d-reset">Reset director progress</button></div>
  <div id="d-status" style="font-weight:600"></div><pre id="d-log" style="white-space:pre-wrap;max-height:30vh;overflow:auto;margin:6px 0"></pre>
  <details><summary>Jump to a scene (preview only, not a test)</summary><select id="d-jump-mission"></select> <select id="d-jump-slot"><option value="arrival">Arrival cartoon</option><option value="opening">Opening cartoon</option></select> <button id="d-jump">Play</button></details>
  <button id="d-download">Download report</button> <button id="d-send">Save report on server</button></div>`;
  document.body.appendChild(panel);
  const quick=document.createElement('button');quick.id='d-quick-pause';quick.textContent='Ⅱ';quick.setAttribute('aria-label','Pause Cruise');panel.firstElementChild.insertBefore(quick,$('d-min'));
  quick.onclick=()=>$('d-pause').click();
  window.addEventListener('ch-presentation',e=>{if(e.detail.mode==='story'&&innerWidth<700)$('d-body').hidden=true;});
  for(const b of panel.querySelectorAll('button'))b.style.cssText+='font:12px system-ui;padding:6px 8px;margin:2px;border-radius:6px;border:0;background:#2b4a5c;color:#fff';
  const titles={...(api.campaign?.titles||{})};          // the campaign index carries the stop names for a Director
  const label=(id,i)=>`Stop ${i+1}${titles[id]?': '+titles[id]:''} (${id})`;
  const fillLists=()=>{
    const cur=campaignIds.indexOf(api.mission.id)+1||1;
    $('d-scope').innerHTML=`<option value="campaign">Cruise: From → Until</option>`+campaignIds.map((id,i)=>`<option value="${i+1}">Stop ${i+1} only (${id})</option>`).join('');$('d-scope').value=state.scope;
    $('d-from').innerHTML=campaignIds.map((id,i)=>`<option value="${i+1}"${i+1===cur?' selected':''}>${esc(i?label(id,i):'Opening · '+label(id,i))}</option>`).join('');
    $('d-until').innerHTML=campaignIds.map((id,i)=>`<option value="${id}"${id===state.until?' selected':''}>${esc(label(id,i))}</option>`).join('');
    $('d-jump-mission').innerHTML=campaignIds.map((id,i)=>`<option value="${id}">${esc(label(id,i))}</option>`).join('');
  };
  fillLists();
  $('d-min').onclick=()=>{const b=$('d-body');b.hidden=!b.hidden;};
  if(innerWidth<700)$('d-body').hidden=true;
  window.addEventListener('ch-lifecycle',e=>{if(e.detail.hidden&&state.running&&!state.paused){state.paused=true;state.pausedAt=Date.now();api.setManualPaused(true);api.cartoons?.pause();log('pause',{message:'Application backgrounded; resume Cruise explicitly'});}});
  function render(){
    $('d-status').textContent=state.running?`${state.paused?'PAUSED · ':state.turbo?'NEXT DESTINATION · ':'RUNNING · '}${state.current||''} · ${state.speed}× · ${fmt((Date.now()-state.runStart)/1000)}`:'Idle';
    $('d-log').textContent=state.log.slice(-14).map(r=>`${String(r.at).padStart(6)}s ${r.type}${r.mission?' '+r.mission:''}${r.message?': '+r.message:''}${r.sim!==undefined?` sim ${fmt(r.sim)} ${r.distance} m`:''}`).join('\n');
    $('d-run').disabled=state.running;$('d-pause').disabled=!state.running;$('d-stop').disabled=!state.running;$('d-next').disabled=!state.running||state.paused;$('d-jump').disabled=state.running;
    $('d-pause').textContent=state.paused?'▶ Resume':'Ⅱ Pause';
    quick.disabled=!state.running;quick.textContent=state.paused?'▶':'Ⅱ';quick.setAttribute('aria-label',state.paused?'Resume Cruise':'Pause Cruise');
  }
  const report=()=>({generatedAt:new Date().toISOString(),build:$('build-id')?.textContent||null,
    options:{scope:state.scope,from:campaignIds[Number($('d-from').value)-1]||null,until:state.until,speed:state.speed,sceneSpeed:state.sceneSpeed,autoDialogue:state.autoDialogue,skipCinematics:state.skipCinematics,everything},
    teleports:0,errors:state.errors,results:state.log.filter(r=>r.type==='arrival'||r.type==='failure'),events:state.log});
  window.christmasDirectorReport=report;
  $('d-download').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(report(),null,1)],{type:'application/json'}));a.download='director-report.json';a.click();};
  $('d-send').onclick=async()=>{try{const r=await fetch('/christmas/director/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report())});log('report',{message:r.ok?'saved':`HTTP ${r.status}`});}catch(e){log('error',{message:String(e)});}};
  $('d-scope').onchange=e=>{state.scope=e.target.value;};
  $('d-speed').onchange=e=>{state.speed=Number(e.target.value);if(!state.turbo)api.setTimeScale(state.speed);};
  $('d-cspeed').onchange=e=>{state.sceneSpeed=Number(e.target.value);api.cartoons?.setSpeed(state.sceneSpeed);};
  $('d-until').onchange=e=>{state.until=e.target.value;};
  $('d-auto').onchange=e=>{state.autoDialogue=e.target.checked;};$('d-skip').onchange=e=>{state.skipCinematics=e.target.checked;};
  $('d-cartoon').onchange=async e=>{state.cartoon=e.target.checked;await api.setStyle(state.cartoon?'cartoon':'real');};
  $('d-reset').onclick=()=>{api.resetAll();location.reload();};
  // Start the cruise at a chosen stop: the Director's own progress is cleared and the earlier stops are marked done in it.
  $('d-go').onclick=()=>{const n=Number($('d-from').value)||1,u=new URLSearchParams();if(n>1)u.set('stop',n);if(everything)u.set('scope','all');
    u.set('cruise','1');u.set('dspeed',state.speed);u.set('cspeed',state.sceneSpeed);u.set('until',$('d-until').value);if(state.cartoon)u.set('cartoon','1');api.resetAll();location.search=u.toString();};
  $('d-pause').onclick=()=>{state.paused=!state.paused;api.setManualPaused(state.paused);
    if(state.paused){state.pausedAt=Date.now();api.drive.cancelAssist('cancelled');api.cartoons?.pause();}else{
      const gap=state.pausedAt?Date.now()-state.pausedAt:0;
      for(const key of ['runStart','current_started','lineAt','clueAt','cartoonEndAt','victoryAt'])if(state[key])state[key]+=gap;
      if(lastAction)lastAction+=gap;state.pausedAt=0;api.cartoons?.resume();state.lastProgress.t=Date.now();
    }log(state.paused?'pause':'resume');};
  $('d-next').onclick=()=>{if(!state.running||state.paused)return;state.turbo={mission:api.mission.id,arrived:api.drive.state==='arrived'};api.setTimeScale(32);log('next-destination',{mission:api.mission.id});};
  $('d-stop').onclick=()=>stop('stopped by tester');
  $('d-run').onclick=()=>{state.running=true;state.paused=false;state.turbo=null;state.runStart=Date.now();state.log=[];state.errors=[];state.clueShown=null;state.cartoonKey=null;
    api.setTimeScale(state.speed);api.cartoons?.setSpeed(state.sceneSpeed);log('run-start',{message:state.scope==='campaign'?`cruise from ${api.mission.id} until ${state.until}`:`stop ${state.scope}`});};
  $('d-jump').onclick=async()=>{if(state.running)return;const id=$('d-jump-mission').value,slot=$('d-jump-slot').value;
    log('jump',{mission:id,message:`preview of the ${slot} cartoon (not a test; no progress changes)`});
    const r=await api.playCartoon({src:`/api/christmas/media/cartoons/${id}-${slot}.json`,title:`Preview · ${titles[id]||id}`});
    log('jump',{mission:id,message:r==='finished'||r==='skipped'?'preview ended':'this scene has no cartoon'});};
  function stop(message){if(!state.running)return;api.drive.cancelAssist('cancelled');api.setManualPaused(true);state.running=false;state.paused=false;state.turbo=null;api.setTimeScale(state.speed);log('run-stop',{message});}
  const open=id=>{const d=$(id);return d&&d.open?d:null;};
  const click=id=>$(id)?.click();
  const hurry=()=>state.skipCinematics||!!state.turbo;
  let lastAction=0;
  async function tick(){
    if(!state.running||state.paused){render();return;}
    const drive=api.drive,mission=api.mission,now=Date.now();
    if(state.current!==mission.id){state.current=mission.id;state.current_started=now;state.lastProgress={t:now,d:drive.distance};log('mission-start',{mission:mission.id});}
    // "Next destination" ends once the car reaches the following destination; its arrival scene then plays normally.
    if(state.turbo&&drive.state==='arrived'&&!(state.turbo.mission===mission.id&&state.turbo.arrived)){state.turbo=null;api.setTimeScale(state.speed);log('arrived-ahead',{mission:mission.id});}
    // 1. Cartoons, watched through; Continue a moment after the last frame.
    const cs=api.cartoons?.state;
    if(cs?.active){state.lastProgress.t=now;
      const key=`${mission.id}|${cs.title}`;if(cs.duration>0&&state.cartoonKey!==key){state.cartoonKey=key;state.cartoonEndAt=0;log('cartoon',{mission:mission.id,message:`${cs.title} (${Math.round(cs.duration)} s)`});}
      if(hurry()){if(now-lastAction>150){lastAction=now;document.querySelector(cs.ended?'#cartoon-dialog .cartoon-done':'#cartoon-dialog .cartoon-skip')?.click();}}
      else if(cs.ended){if(!state.cartoonEndAt)state.cartoonEndAt=now;else if(now-state.cartoonEndAt>1200/state.sceneSpeed){state.cartoonEndAt=0;log('cartoon-end',{mission:mission.id,message:cs.title});document.querySelector('#cartoon-dialog .cartoon-done')?.click();}}
      render();return;}
    state.cartoonKey=null;
    if(open('welcome')){if(now-lastAction>500){lastAction=now;const resume=$('resume-btn');(resume&&!resume.hidden?resume:$('start-btn')).click();log('start',{mission:mission.id});}render();return;}
    // 2. Conversations at reading pace (or skipped when hurrying).
    if(open('dialogue')){state.lastProgress.t=now;
      const text=document.querySelector('#dialogue .dlg-text')?.textContent||'';
      if(hurry()){if(now-lastAction>50){lastAction=now;document.querySelector('#dialogue .dlg-skip').click();}}
      else if(state.autoDialogue){
        if(text!==state.lineText){state.lineText=text;state.lineAt=now;}
        else if(now-state.lineAt>(900+38*text.length)/state.sceneSpeed&&now-lastAction>300){lastAction=now;
          log('line',{mission:mission.id,message:`${document.querySelector('#dialogue .dlg-name')?.textContent||'narration'}: ${text.slice(0,70)}`});state.lineText='';document.querySelector('#dialogue .dlg-next').click();}}
      render();return;}
    if(open('reveal-dialog')){if(now-lastAction>(hurry()?100:2000/state.sceneSpeed)){lastAction=now;click('reveal-close');log('reveal-shown',{mission:mission.id});}state.lastProgress.t=now;return;}
    if(open('surprise-dialog')){if(now-lastAction>(hurry()?100:1500/state.sceneSpeed)){lastAction=now;click('surprise-close');log('surprise',{mission:mission.id});}state.lastProgress.t=now;return;}
    if(open('caught-dialog')){log('failure',{mission:mission.id,message:'caught (lives exhausted)'});stop('failure');return;}
    if(open('victory')){
      if(state.arrivedLogged!==mission.id){state.arrivedLogged=mission.id;state.victoryAt=now;
        log('arrival',{mission:mission.id,sim:drive.elapsed,distance:Math.round(drive.distance),lives:drive.detour.lives,wall:+((now-state.current_started)/1000).toFixed(1),title:$('victory-title').textContent});
        const cp=$('victory-checkpoint');if(cp&&!cp.hidden)log('checkpoint',{mission:mission.id,message:cp.textContent});}
      const single=state.scope!=='campaign',next=$('victory-next');
      if(single||!next||next.hidden||mission.id===state.until){const why=single?'stop complete':mission.id===state.until&&next&&!next.hidden?`cruise reached ${mission.id}`:'campaign (available stops) complete';
        stop(single?'single stop complete':why);log('complete',{message:why});return;}
      if(now-lastAction>800&&(hurry()||now-state.victoryAt>2200/state.sceneSpeed)){lastAction=now;log('transition',{mission:mission.id});next.click();}
      return;}
    if(open('location-dialog')||open('restart-dialog')){$('clue-close')?.click();return;}
    // 3. The clue card for this leg, shown before driving.
    if(api.started&&drive.state!=='arrived'&&state.clueShown!==mission.id){
      if(!open('clue-panel')){click('clue-toggle');state.clueAt=now;log('clue',{mission:mission.id,message:($('clue-text')?.textContent||'').slice(0,80)});}
      else if(now-state.clueAt>(hurry()?200:3000/state.sceneSpeed)){state.clueShown=mission.id;click('clue-close');}
      state.lastProgress.t=now;render();return;}
    if(open('clue-panel')){click('clue-close');return;}
    // 4. Driving, with the real engine.
    if(drive.state==='arrived'){return;}
    if(state.scope!=='campaign'&&String(campaignIds.indexOf(mission.id)+1)!==state.scope){stop(`mission ${mission.id} is not the requested stop`);return;}
    if(!api.started){api.start();return;}
    if(!drive.assisting&&!api.paused()){
      const router=api.router,g=router.graph,target=mission.arrivalNode;
      const start=drive.edge?{edge:drive.edge,along:drive.along}:{node:drive.node,previous:drive.previous};
      let best=null;
      for(const e of g.edges)if(e.to===target){const p=router.plan(start,{edge:e,along:e.length},Infinity);if(p&&(!best||p.length<best.length))best=p;}
      if(!best){log('failure',{mission:mission.id,message:'no road route to the destination'});stop('failure');return;}
      best.stopAlong=Infinity;drive.setGear(5);
      if(!drive.startAssist(best)){log('failure',{mission:mission.id,message:'assist could not start'});stop('failure');return;}
      log('drive-begin',{mission:mission.id,message:`${Math.round(best.length)} m planned`});state.lastProgress={t:now,d:drive.distance};
    }
    if(drive.distance>state.lastProgress.d+.5){state.lastProgress={t:now,d:drive.distance};}
    else if(now-state.lastProgress.t>30000/Math.max(.5,state.turbo?32:state.speed)+8000){log('failure',{mission:mission.id,message:`stalled at ${drive.edge?.id||drive.node}`});stop('failure');return;}
    if(drive.detour?.lives<drive.settings.lives&&!state['lifeNoted_'+mission.id]){state['lifeNoted_'+mission.id]=true;log('life-lost',{mission:mission.id});}
    render();
  }
  setInterval(()=>tick().catch(e=>{log('error',{message:String(e)});}),120);
  render();
  if(state.cartoon)await api.setStyle('cartoon');
  if(params.get('cruise')==='1')$('d-run').click();
})();
