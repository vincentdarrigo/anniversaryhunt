// Private Director Mode: drives the REAL engine through the campaign for QA. It never teleports:
// every metre is driven by the normal road engine (via assisted driving) and every arrival is
// detected and validated exactly as for a player. Saves live under the separate "director:" prefix.
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const $=id=>document.getElementById(id);
const fmt=s=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
(async()=>{
  let api=null;for(let i=0;i<600&&!(api=window.christmasDirectorApi);i++)await wait(100);
  if(!api)return;
  const state={running:false,paused:false,scope:'campaign',speed:4,autoDialogue:true,skipCinematics:false,cartoon:false,log:[],runStart:0,current:null,errors:[],lastProgress:{t:0,d:0}};
  const log=(type,detail={})=>{const row={t:Date.now(),at:state.runStart?+((Date.now()-state.runStart)/1000).toFixed(1):0,type,...detail};state.log.push(row);render();return row;};
  window.addEventListener('error',e=>{state.errors.push(String(e.message));log('error',{message:String(e.message)});});
  window.addEventListener('unhandledrejection',e=>{state.errors.push(String(e.reason));log('error',{message:String(e.reason)});});

  const panel=document.createElement('div');
  panel.id='director-panel';panel.style.cssText='position:fixed;top:8px;left:8px;z-index:99999;width:min(330px,92vw);max-height:80vh;overflow:auto;background:#101820f2;color:#e8eef2;font:12px/1.4 system-ui,sans-serif;border:1px solid #4a6a7a;border-radius:10px;padding:8px 10px;box-shadow:0 6px 24px #0008';
  panel.innerHTML=`<div style="display:flex;justify-content:space-between;align-items:center"><b>🎬 Director Mode <span style="color:#f0b84a">(test harness · separate progress)</span></b><button id="d-min" style="min-width:32px">–</button></div>
  <div id="d-body"><label>Run <select id="d-scope"></select></label>
  <label>Speed <select id="d-speed"><option>0.5</option><option>1</option><option>2</option><option selected>4</option><option>8</option><option>16</option><option>32</option></select>×</label>
  <label><input id="d-auto" type="checkbox" checked> Auto-advance dialogue</label>
  <label><input id="d-skip" type="checkbox"> Skip cinematics</label>
  <label><input id="d-cartoon" type="checkbox"> Cartoon world (fastest)</label>
  <div style="margin:6px 0"><button id="d-run">▶ Run</button> <button id="d-pause" disabled>Ⅱ Pause</button> <button id="d-stop" disabled>■ Stop</button> <button id="d-reset">Reset director progress</button></div>
  <div id="d-status" style="font-weight:600"></div><pre id="d-log" style="white-space:pre-wrap;max-height:30vh;overflow:auto;margin:6px 0"></pre>
  <button id="d-download">Download report</button> <button id="d-send">Save report on server</button></div>`;
  document.body.appendChild(panel);
  for(const b of panel.querySelectorAll('button'))b.style.cssText+='font:12px system-ui;padding:6px 8px;margin:2px;border-radius:6px;border:0;background:#2b4a5c;color:#fff';
  const campaignIds=api.campaign?.missions||[api.mission.id];
  $('d-scope').innerHTML=`<option value="campaign">Entire campaign</option>`+campaignIds.map((id,i)=>`<option value="${i+1}">Stop ${i+1} only (${id})</option>`).join('');
  $('d-min').onclick=()=>{const b=$('d-body');b.hidden=!b.hidden;};
  function render(){
    $('d-status').textContent=state.running?`${state.paused?'PAUSED · ':'RUNNING · '}${state.current||''} · ${state.speed}× · ${fmt((Date.now()-state.runStart)/1000)}`:'Idle';
    $('d-log').textContent=state.log.slice(-14).map(r=>`${String(r.at).padStart(6)}s ${r.type}${r.mission?' '+r.mission:''}${r.message?': '+r.message:''}${r.sim!==undefined?` sim ${fmt(r.sim)} ${r.distance} m`:''}`).join('\n');
    $('d-run').disabled=state.running;$('d-pause').disabled=!state.running;$('d-stop').disabled=!state.running;$('d-pause').textContent=state.paused?'▶ Resume':'Ⅱ Pause';
  }
  const report=()=>({generatedAt:new Date().toISOString(),build:$('build-id')?.textContent||null,options:{scope:state.scope,speed:state.speed,autoDialogue:state.autoDialogue,skipCinematics:state.skipCinematics},
    teleports:0,errors:state.errors,results:state.log.filter(r=>r.type==='arrival'||r.type==='failure'),events:state.log});
  window.christmasDirectorReport=report;
  $('d-download').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(report(),null,1)],{type:'application/json'}));a.download='director-report.json';a.click();};
  $('d-send').onclick=async()=>{try{const r=await fetch('/christmas/director/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report())});log('report',{message:r.ok?'saved':`HTTP ${r.status}`});}catch(e){log('error',{message:String(e)});}};
  $('d-scope').onchange=e=>{state.scope=e.target.value;};$('d-speed').onchange=e=>{state.speed=Number(e.target.value);api.setTimeScale(state.speed);};
  $('d-auto').onchange=e=>{state.autoDialogue=e.target.checked;};$('d-skip').onchange=e=>{state.skipCinematics=e.target.checked;};
  $('d-cartoon').onchange=async e=>{state.cartoon=e.target.checked;await api.setStyle(state.cartoon?'cartoon':'real');};
  $('d-reset').onclick=()=>{api.resetAll();location.reload();};
  $('d-pause').onclick=()=>{state.paused=!state.paused;api.setManualPaused(state.paused);if(state.paused)api.drive.cancelAssist('cancelled');log(state.paused?'pause':'resume');};
  $('d-stop').onclick=()=>stop('stopped by tester');
  $('d-run').onclick=()=>{state.running=true;state.paused=false;state.runStart=Date.now();state.log=[];state.errors=[];api.setTimeScale(state.speed);log('run-start',{message:`scope ${state.scope}`});};
  function stop(message){if(!state.running)return;api.drive.cancelAssist('cancelled');api.setManualPaused(true);state.running=false;state.paused=false;log('run-stop',{message});}
  const open=id=>{const d=$(id);return d&&d.open?d:null;};
  const click=id=>$(id)?.click();
  let dialogSeen=0,lastAction=0;
  async function tick(){
    if(!state.running||state.paused){render();return;}
    const drive=api.drive,mission=api.mission,now=Date.now();
    if(state.current!==mission.id){state.current=mission.id;state.current_started=now;state.lastProgress={t:now,d:drive.distance};log('mission-start',{mission:mission.id});}
    // 1. Dialogs and cinematics (acted on like a patient player; Skip when asked).
    if(open('welcome')){if(now-lastAction>500){lastAction=now;const resume=$('resume-btn');(resume&&!resume.hidden?resume:$('start-btn')).click();log('start',{mission:mission.id});}render();return;}
    if(open('dialogue')){
      if(now-lastAction>(state.skipCinematics?50:700)){lastAction=now;dialogSeen++;state.skipCinematics?document.querySelector('#dialogue .dlg-skip').click():state.autoDialogue?document.querySelector('#dialogue .dlg-next').click():0;}
      state.lastProgress.t=now;render();return;}
    if(open('reveal-dialog')){if(now-lastAction>900){lastAction=now;click('reveal-close');log('reveal-shown',{mission:mission.id});}state.lastProgress.t=now;return;}
    if(open('surprise-dialog')){if(now-lastAction>600){lastAction=now;click('surprise-close');log('surprise',{mission:mission.id});}state.lastProgress.t=now;return;}
    if(open('caught-dialog')){log('failure',{mission:mission.id,message:'caught (lives exhausted)'});stop('failure');return;}
    if(open('victory')){
      if(!state.arrivedLogged||state.arrivedLogged!==mission.id){state.arrivedLogged=mission.id;
        log('arrival',{mission:mission.id,sim:drive.elapsed,distance:Math.round(drive.distance),lives:drive.detour.lives,wall:+((now-state.current_started)/1000).toFixed(1),title:$('victory-title').textContent});}
      const single=state.scope!=='campaign',next=$('victory-next');
      if(single||!next||next.hidden){stop(single?'single stop complete':'campaign complete');log('complete',{message:single?'stop complete':'campaign (available stops) complete'});return;}
      if(now-lastAction>800){lastAction=now;log('transition',{mission:mission.id});next.click();}
      return;}
    if(open('clue-panel')||open('location-dialog')||open('restart-dialog')){$('clue-close')?.click();return;}
    // 2. Driving, with the real engine.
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
    else if(now-state.lastProgress.t>30000/Math.max(.5,state.speed)+8000){log('failure',{mission:mission.id,message:`stalled at ${drive.edge?.id||drive.node}`});stop('failure');return;}
    if(drive.detour?.lives<drive.settings.lives&&!state['lifeNoted_'+mission.id]){state['lifeNoted_'+mission.id]=true;log('life-lost',{mission:mission.id});}
    render();
  }
  setInterval(()=>tick().catch(e=>{log('error',{message:String(e)});}),120);
  render();
})();
