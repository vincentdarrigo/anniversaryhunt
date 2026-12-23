import {RescueDrive} from './rescue.js';
import {drivingGraph} from './arcade-graph.js';
import {AssistRouter,planDriveThere,ASSIST_DEFAULT_MILES,METERS_PER_MILE as ASSIST_METERS_PER_MILE} from './assist.js';
import {DoubleTap} from './double-tap.js';
import {DiscoveryWorld} from './discovery-world.js';
import {NeonTrail} from './neon-trail.js';
import * as Scans from './scans.js';
import {dueMemoryEvents,collect,normalizeCollection,collectiblesKey,memoryPlaces} from './discovery-content.js';
import {MiniatureWorld} from './world.js';
import {TouchStick} from './joystick.js';
import {PRESETS,normalizeSettings,METERS_PER_MILE} from './detours.js';
import {SurpriseDirector,demoSurprises} from './surprises.js';
import {PersonalRecords} from './records.js';
import {pointAt} from './road-engine.js';
import * as Campaign from './campaign.js';
import {DialoguePlayer} from './dialogue.js';
import {CartoonStage} from './cartoon-scene.js';
import {SessionLifecycle} from './session-lifecycle.js';
import {AudioDirector} from './audio.js';

const $=id=>document.getElementById(id),mi=value=>Number.isFinite(value)?`${(value/METERS_PER_MILE).toFixed(2)} mi`:'— mi';
const time=value=>`${Math.floor(value/60)}:${String(Math.floor(value%60)).padStart(2,'0')}`;
const CAMPAIGN_ID='christmas-2026',SETTINGS_KEY='our_world:christmas:settings:v1',PLAY_KEY='our_world:christmas:play:v1';
// Director Mode (a separately authorised test harness) keeps every save under its own prefix.
const directorMode=!!window.CHRISTMAS_DIRECTOR;
const store=directorMode?{getItem:k=>localStorage.getItem('director:'+k),setItem:(k,v)=>localStorage.setItem('director:'+k,v),removeItem:k=>localStorage.removeItem('director:'+k)}:localStorage;
let router=null,play={mode:'arcade',assistMiles:ASSIST_DEFAULT_MILES},timeScale=1;
let drive,world,mission,graph,stick,director,records,legacyRecords,saveKey,runId,campaignKey,manualPaused=true,saveTimer=0,hudTimer=0,completionPending=false,started=false;
let scans=Scans.newScans(),scanBusy=false,baseLocations=[],trailTimer=0;
let campaign=null,progress=null,scope='',dialogue=null,cartoons=null,audio=null,missionLoading=false;
let freeRoam=false;
let lifecycle=null,lastFrame=null;
function syncAudioTheme(){
  if(!audio)return;
  const isFinal=!!(campaign&&mission&&!mission.nextMission);
  if(isFinal&&($('victory')?.open||$('cartoon-dialog')?.open||$('dialogue')?.open||completionPending)){audio.setTheme('finale');return;}
  if($('cartoon-dialog')?.open){audio.setTheme('cartoon');return;}
  if($('clue-panel')?.open){audio.setTheme('clue');return;}
  if(started&&!paused()){audio.setTheme(world?.style==='discovery'?'discovery':'driving');return;}
  if($('victory')?.open){audio.setTheme(isFinal?'finale':'clue');return;}
  audio.setTheme(progress?.flags?.campaignComplete?'finale':'clue');
}
function paintAudioUi(){
  if(!audio)return;
  const s=audio.settings;
  const btn=$('audio-mute');if(btn){btn.textContent=s.muted?'🔇':'🔊';btn.setAttribute('aria-label',s.muted?'Sound muted':'Sound on');btn.setAttribute('aria-pressed',String(s.muted));}
  const mv=$('music-volume');if(mv)mv.value=String(Math.round(s.musicVolume*100));
  const sv=$('sfx-volume');if(sv)sv.value=String(Math.round(s.sfxVolume*100));
  const ms=$('audio-mute-setting');if(ms)ms.checked=!!s.muted;
}
function syncPresentation(){
  if(document.hidden){cartoons?.suspend();dialogue?.suspend?.();audio?.suspend();}
  const story=!!document.querySelector('dialog[open]:not([data-nonblocking])')||completionPending||missionLoading||!started;
  const mode=story?'story':'driving';
  if(document.body.dataset.presentation!==mode){document.body.dataset.presentation=mode;if(story)clearInput();window.dispatchEvent(new CustomEvent('ch-presentation',{detail:{mode}}));}
  syncAudioTheme();
  const resume=$('resume-session');if(resume){
    // Native modal dialogs are in the browser top layer: z-index cannot put an
    // external resume button above them. Keep its real touch target in that layer.
    const host=document.querySelector('dialog[open]:not([data-nonblocking])')||$('game-shell');
    if(resume.parentElement!==host)host.appendChild(resume);
    resume.hidden=!lifecycle?.needsResume||document.hidden;
  }
}
const url=(path,id)=>{const q=[scope,id&&scope?`mission=${encodeURIComponent(id)}`:''].filter(Boolean).join('&');return q?`${path}${path.includes('?')?'&':'?'}${q}`:path;};
const mediaUrl=src=>typeof src==='string'&&src.startsWith('/api/christmas/media/')?(scope?`${src}${src.includes('?')?'&':'?'}${scope}`:src):null;
const saveProgress=()=>{if(progress&&!Campaign.save(store,progress))toast('Saving is unavailable. You can still drive this visit.');};
const missionIds=()=>campaign?.missions||[];
const stopNumber=()=>missionIds().indexOf(mission.id)+1;
const keys=new Set(),campaignFired=new Set(),eventsLog=[];
const paused=()=>manualPaused||!!lifecycle?.paused||!!document.querySelector('dialog[open]:not([data-nonblocking])');
const toast=text=>$('toast').textContent=text;
async function fetchJson(url,options={}){const response=await fetch(url,{...options,signal:AbortSignal.timeout(15000)});if(!response.ok)throw new Error('The local mission could not load. Please retry the local launcher.');return response.json();}
function storeGet(key){try{return JSON.parse(store.getItem(key));}catch{return null;}}
function storeSet(key,value){try{store.setItem(key,JSON.stringify(value));}catch{toast('Saving is unavailable. You can still drive this visit.');}}
function saveScans(){if(mission)storeSet(Scans.scanKey(mission.id),scans);}
// A drive that was never started is not saved: closing the page before Start must not turn the opening into "Continue".
function save(){if(!drive||freeRoam||!started)return;saveScans();storeSet(`our_world:christmas:${mission.id}:rescues:v1`,drive.rescueCharges);storeSet(saveKey,{...drive.save(),runId,eventsFired:[...(director?.mission||[])],eventCooldowns:[...(director?.last||[])],eventInside:[...(director?.inside||[])]});storeSet(campaignKey,[...campaignFired]);}
function readPlay(){const p=storeGet(PLAY_KEY)||{};return {mode:p.mode==='realistic'?'realistic':'arcade',assistMiles:Number.isFinite(p.assistMiles)?Math.max(.1,Math.min(2,p.assistMiles)):ASSIST_DEFAULT_MILES};}
function buildDrive(mode){const g=drivingGraph(graph,mode);router=new AssistRouter(g);const d=new RescueDrive(g,mission,notify,mission.drivingDefaults||PRESETS.Normal);d.rescueWater=world?.rescueWater||{};d.restoredFromSave=false;return d;}
function writePlay(p){$('mode-setting').value=p.mode;$('assist-setting').value=p.assistMiles;}
function readPlayUi(){const miles=Number($('assist-setting').value);return {mode:$('mode-setting').value==='realistic'?'realistic':'arcade',assistMiles:Number.isFinite(miles)?Math.max(.1,Math.min(2,miles)):ASSIST_DEFAULT_MILES};}
function readSettings(){return normalizeSettings({toleranceMiles:$('tolerance-setting').value,lives:$('lives-setting').value,speed:$('speed-setting').value,showDistance:$('distance-setting').checked});}
function writeSettings(s){s=normalizeSettings(s);$('tolerance-setting').value=s.toleranceMiles;$('lives-setting').value=s.lives;$('speed-setting').value=s.speed;$('distance-setting').checked=s.showDistance;$('difficulty-preset').value=Object.keys(PRESETS).find(k=>JSON.stringify(PRESETS[k])===JSON.stringify(s))||'Custom';updateRecord();}
function recordText(r){return r?`Best time ${time(r.fastest.time)} · shortest ${mi(r.shortest.distance)} · most lives ${r.mostLives.lives} · fewest hints ${r.fewestHints.hints}`:'A fresh configuration. Your first finish sets the record.';}
function updateRecord(){const current=records?.get(mission?.id,readSettings()),legacy=legacyRecords?.get(mission?.id,readSettings());$('personal-record').textContent=current?recordText(current):legacy?`Earlier drive: ${recordText(legacy)}. Road Trip records start fresh.`:recordText(null);}
function renderHud(){
  syncPresentation();
  if(!drive)return;$('rescue-btn').textContent=`4WD ${drive.rescueCharges}/3`;$('rescue-btn').disabled=!started||paused()||!world.rescueWater||drive.rescueCharges===0||!!drive.rescue;$('scan-dock').hidden=!started||freeRoam;const remaining=freeRoam?null:drive.remaining();$('remaining-distance').textContent=mi(remaining);$('remaining-distance').title=remaining===null?'No drivable distance estimate available':'Shortest remaining road distance';
  $('remaining-distance').parentElement.hidden=!drive.settings.showDistance;$('distance').textContent=mi(drive.distance);
  const lives=drive.detour?.lives??drive.settings.lives;$('lives').textContent=drive.settings.lives>5?`♥ ${lives}/${drive.settings.lives}`:'♥ '.repeat(lives)+'♡ '.repeat(Math.max(0,drive.settings.lives-lives));
  $('lives').setAttribute('aria-label',`${lives} lives remaining`);
  $('street-name').textContent=drive.edge?.name||drive.previous?.name||mission.start.road;
  $('assist-chip').hidden=!drive.assisting||paused();$('drive-state').textContent=paused()?'PAUSED':drive.phase==='pursuit'?'RAIDERMOBILE INBOUND':drive.assisting?'DRIVING THERE':drive.speed>.2?'DRIVING': 'HOLD A DIRECTION TO DRIVE';
  document.body.classList.toggle('detour',!!drive.detour?.active);document.body.classList.toggle('pursuit',drive.phase==='pursuit');
  $('pause-btn').textContent=manualPaused?'▶':'Ⅱ';$('pause-btn').setAttribute('aria-label',manualPaused?'Resume driving':'Pause driving');
  $('pause-btn').disabled=false;
  const names=['Neutral','Precision','Neighborhood','City','Express','Road trip'];$('gear-name').textContent=`${drive.gear===0?'N':drive.gear} · ${names[drive.gear]}`;
  for(const button of document.querySelectorAll('[data-gear]'))button.setAttribute('aria-pressed',String(Number(button.dataset.gear)===drive.gear));
}
function context(){return {time:drive.clock,point:drive.point,missionNumber:mission.missionNumber||1,segmentId:drive.previous?.id};}
function emit(event){director?.trigger(event,context());}
function notify(event){
  if(!drive)return;eventsLog.push({event,time:drive.clock});if(eventsLog.length>150)eventsLog.shift();
  const messages={safe_stop:'No obvious straight road ahead. Point toward a street to continue.',reverse_unavailable:'Realistic mode: one-way road. Keep going to the next legal turn.',reverse:'Turning around!',assist_started:'Driving there… tap Stop or use the stick to take over.',assist_arrived:'You’re here. Your turn to drive!',assist_cancelled:'You have the wheel.',detour_warning:'A scenic detour! Head back toward your best distance when you’re ready.',detour_recovered:'Back on track. Detour warning cleared.',life_lost:'One life spent on a long detour. This same detour won’t charge you again.',pursuit_started:'Raidermobile radio: “Bumbum, we’re on our way.”',player_caught:'Caught! Retry whenever you’re ready.'};
  if(messages[event])toast(messages[event]);
  if(event==='rescue_started'){toast('4WD: hold a direction slowly toward a nearby road. 15 seconds; barriers blocked.');audio?.playSfx('rescue_start');}
  if(event==='rescue_reconnected'){toast('Back on a road. Hold a direction to continue.');audio?.playSfx('rescue_reconnect');}
  if(event==='rescue_recovered')toast('No road reached. Returned safely to the last road position.');
  if(event==='detour_warning')audio?.playSfx('wrong_turn');
  if(event==='detour_recovered')audio?.playSfx('detour_recovered');
  if(event==='life_lost')audio?.playSfx('life_lost');
  if(event.startsWith('rescue_'))save();
  if(event==='assist_arrived'||event==='assist_cancelled')world?.setTarget(null);
  if(['detour_warning','detour_recovered','life_lost','lives_exhausted','pursuit_started','player_caught','road_segment'].includes(event))emit(event);
  if(event==='player_caught'){clearInput();(director?.whenIdle()||Promise.resolve()).then(()=>{if(drive.phase==='caught'&&!$('caught-dialog').open)$('caught-dialog').showModal();});}
  renderHud();if(['road_segment','reverse','life_lost','player_caught'].includes(event))save();if(event==='arrival')finish();
}
function makeDirector(saved){director?.cancel();director=new SurpriseDirector([...(campaign?[]:demoSurprises),...(mission.roadsideEvents||[])],{show:showSurprise,campaign:campaignFired,onError:()=>toast('This surprise is unavailable. Your adventure can continue.')});
  if(Array.isArray(saved?.eventsFired))director.mission=new Set(saved.eventsFired.filter(x=>typeof x==='string'));
  if(Array.isArray(saved?.eventCooldowns))director.last=new Map(saved.eventCooldowns.filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&Number.isFinite(x[1])));
  if(Array.isArray(saved?.eventInside))director.inside=new Set(saved.eventInside.filter(x=>typeof x==='string'));}
async function showSurprise(event){
  save();if(event.type==='text'||event.type==='roadside'){
    toast(event.text||'A little roadside surprise!');if(event.type==='roadside')world.showRoadside?.(event);return;
  }
  const dialog=$('surprise-dialog'),area=$('surprise-media');area.replaceChildren();$('surprise-title').textContent=event.title||'A little roadside surprise';$('surprise-text').textContent=event.text||'';
  let media;
  if(event.type==='dialogue'){await playScene(event.scene,null);return;}
  if(['image','audio','video'].includes(event.type)&&typeof event.src==='string'&&event.src.startsWith('/api/christmas/media/')){
    media=document.createElement(event.type==='image'?'img':event.type);if(event.type!=='image'){media.controls=true;media.preload='metadata';}media.src=(mediaUrl(event.src)||event.src);
    media.addEventListener('error',()=>{$('surprise-text').textContent='This surprise’s media is unavailable. You can continue your adventure.';media.hidden=true;});area.appendChild(media);
  }
  if(event.blocking===false){dialog.dataset.nonblocking='true';dialog.show();}
  else {delete dialog.dataset.nonblocking;clearInput();dialog.showModal();}
  if(media?.play)media.play().catch(()=>{});
  await new Promise(resolve=>{dialog.addEventListener('close',resolve,{once:true});$('surprise-close').onclick=()=>dialog.close();});
  if(media?.pause)media.pause();area.replaceChildren();renderHud();
}
async function playScene(scene,key){
  if(!scene||!dialogue)return 'empty';clearInput();let result='error';
  try{result=await dialogue.play(scene,campaign?.characters||{});}catch(error){console.error(error);}
  if(key&&progress){progress=Campaign.markSeen(progress,key);saveProgress();}renderHud();return result;
}
// CH-13: a stop's cartoon. 'finished'/'skipped' mean it was shown; anything else falls back to the written scenes.
async function playCartoon(ref,key){
  if(!ref||!cartoons)return 'empty';clearInput();let result='error';
  try{result=await cartoons.play(ref);}catch(error){console.error(error);}
  const shown=result==='finished'||result==='skipped';
  if(shown&&key&&progress){progress=Campaign.markSeen(progress,key);saveProgress();}
  if(!shown&&result!=='empty')toast('The cartoon could not load, so here is the conversation instead.');
  renderHud();return shown?result:'fallback';
}
const replacedBy=(ref,result)=>new Set(result==='finished'||result==='skipped'?ref?.replaces||[]:[]);
async function playOpening(key){
  const ref=mission.openingCartoon,result=ref?await playCartoon(ref,key&&`${mission.id}:cartoon:opening`):'empty';
  if(replacedBy(ref,result).has('opening')){if(key&&progress){progress=Campaign.markSeen(progress,key);saveProgress();}return result;}
  return playScene(mission.opening,key);
}
function showReveal(reveal){
  if(!reveal)return Promise.resolve();
  const dialog=$('reveal-dialog'),area=$('reveal-media');area.replaceChildren();clearInput();
  $('reveal-title').textContent=reveal.title||'A little surprise';$('reveal-caption').textContent=reveal.caption||'';
  $('reveal-eyebrow').textContent=reveal.placeholder===false?'A MEMORY':'RESERVED FOR A CARTOON REVEAL';
  const placeholder=()=>{area.replaceChildren(Object.assign(document.createElement('div'),{className:'reveal-placeholder',textContent:reveal.placeholderText||'🎬 The cartoon for this stop will appear here.'}));};
  const src=mediaUrl(reveal.src);
  if(src&&['image','video','audio'].includes(reveal.type||'image')){
    const element=document.createElement(reveal.type==='video'?'video':reveal.type==='audio'?'audio':'img');
    if(element.tagName!=='IMG'){element.controls=true;element.preload='metadata';}element.alt='';element.addEventListener('error',placeholder,{once:true});element.src=src;area.appendChild(element);
  }else placeholder();
  dialog.showModal();
  return new Promise(resolve=>{$('reveal-close').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{area.replaceChildren();resolve();},{once:true});});
}
async function finish(){
  if(freeRoam)return;
  if(completionPending)return;completionPending=true;manualPaused=true;emit('mission_completion');
  try{
    const result=await fetchJson(url('/api/christmas/complete',mission.id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({journey:drive.journey(),mode:play.mode})});
    audio?.playSfx(result.campaignComplete?'finale_fanfare':'arrival');
    if(result.campaignComplete)audio?.setTheme('finale');
    const run={id:runId,time:drive.elapsed,distance:drive.distance,lives:drive.detour.lives,hints:drive.hints,maxGearUsed:drive.maxGearUsed,at:new Date().toISOString()};
    const record=records.add(mission.id,drive.settings,run);
    drive.rescueCharges=3;scans=Scans.replenish(scans);world.trail.clear();saveScans();renderScans();
    let sequence=false;
    if(campaign){const registered=Campaign.registerArrival(progress,mission,run,result.destination);progress=registered.progress;saveProgress();refreshLocations();sequence=registered.first||progress.pending===mission.id;}
    document.querySelector('.victory-art').textContent=campaign?'📍 ✦ 💛':'🍕 ✦ 💛';
    $('victory-title').textContent=`You found ${result.destinationName}!`;$('memory-text').textContent=result.memory;$('reward').textContent=result.reward?`✦ ${result.reward} ✦`:'';
    $('trip-summary').textContent=`${time(run.time)} · ${mi(run.distance)} traveled · ${run.lives} lives · ${run.hints} hints`;$('victory-record').textContent=recordText(record);
    await director.whenIdle();
    if(sequence){
      // Arrival is already registered and saved. A closed tab resumes this exact sequence.
      const shown=await playCartoon(result.cartoon,`${mission.id}:cartoon:arrival`),replaced=replacedBy(result.cartoon,shown);
      for(const part of ['arrival','afterReveal'])if(replaced.has(part)&&result[part]&&progress)progress=Campaign.markSeen(progress,`${mission.id}:${part}`);
      if(!replaced.has('arrival'))await playScene(result.arrival,`${mission.id}:arrival`);
      if(!replaced.has('reveal'))await showReveal(result.reveal);
      if(!replaced.has('afterReveal'))await playScene(result.afterReveal,`${mission.id}:afterReveal`);
      progress=Campaign.finishSequence(progress,mission.id,result.campaignComplete);saveProgress();
    }
    const next=result.nextMission;$('victory-next').hidden=!campaign||!next;$('victory-next').onclick=()=>advance(next,result.transition);
    if(campaign&&!next&&result.campaignComplete){$('memory-text').textContent+=' Merry Christmas! Free roam and visited-stop fast travel are unlocked.';}
    // A chapter checkpoint: the story so far is complete and saved; later chapters open in a future update.
    const checkpoint=campaign&&!next&&!result.campaignComplete?result.checkpoint:null,note=$('victory-checkpoint');note.hidden=!checkpoint;
    if(checkpoint){note.querySelector('strong').textContent=checkpoint.title||'To be continued';note.querySelector('span').textContent=checkpoint.text||'';}
    const again=$('victory-cartoon');again.hidden=!result.cartoon;again.onclick=async()=>{$('victory').close();await playCartoon(result.cartoon,null);$('victory').showModal();};
    drive.rescueCharges=3;$('victory').showModal();audio?.playSfx('reward');if(progress?.flags.fastTravelUnlocked)$('fast-travel-btn').hidden=false;save();
  }catch(error){console.error(error);toast('Arrival saved. Reload and Continue to retry the memory reveal.');}finally{completionPending=false;}
}
async function advance(nextId,transition){
  if(missionLoading)return;missionLoading=true;
  try{
    $('victory').close();await playScene(transition,`${mission.id}:transition`);
    await loadMission(nextId);
    if(drive.restoredFromSave){manualPaused=false;started=true;clearInput();toast('Welcome back. Hold toward a street to drive.');if(drive.state==='arrived')finish();}
    else{restart();await playOpening(`${mission.id}:opening`);}
  }catch(error){console.error(error);toast('The next stop could not load. Reload to continue.');}finally{missionLoading=false;}
}
function clearInput(){keys.clear();stick?.release(true);drive?.stop();}
function restart(){
  const rescueLeft=drive?.rescueCharges??3;if(freeRoam){freeRoam=false;drive=buildDrive(play.mode);}
  const retry=started;storeSet(SETTINGS_KEY,readSettings());
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();clearInput();const wanted=readPlayUi();
  if(wanted.mode!==play.mode){play=wanted;drive=buildDrive(play.mode);}else play=wanted;storeSet(PLAY_KEY,play);
  freeRoam=false;drive.configure(readSettings());drive.reset();world.setTarget(null);scans=Scans.clearTrail(scans);world.trail?.clear();renderScans();makeDirector();
  drive.rescueCharges=rescueLeft;runId=crypto.randomUUID();world.first=true;manualPaused=false;completionPending=false;started=true;toast('Hold to drive. Release to stop. Push the opposite way to turn around. Double-tap the map to drive there.');if(retry)emit('mission_retry');emit('mission_start');renderHud();save();
}
function canAssist(){return started&&!paused()&&!!world&&drive.phase!=='caught'&&drive.state!=='arrived'&&!completionPending&&stick.pointer===null;}
function driveThere(tap){
  if(!canAssist())return;
  const ground=world.groundPoint(tap.x,tap.y),start=drive.edge?{edge:drive.edge,along:drive.along}:{node:drive.node,previous:drive.previous};
  const result=planDriveThere(router,router.graph,{point:drive.point,start},ground,{rangeMeters:play.assistMiles*ASSIST_METERS_PER_MILE});
  if(!result.ok){
    if(ground&&result.reason!=='far')world.setTarget(ground,'bad');
    toast(result.reason==='far'?`Drive There works within about ${play.assistMiles} mile. Tap somewhere closer.`:result.reason==='noroad'?'No road near there. Tap a street or parking lane.':'I can’t find a road path there from here. You’re still driving.');return;
  }
  world.setTarget(result.target.point,'go');
  if(world.style==='discovery')world.discovery.following=true;
  if(!drive.startAssist(result.plan)){world.setTarget(null);toast('Can’t start that right now. You’re still driving.');}
  renderHud();
}
function refreshLocations(){
  const projectVisit=v=>{const a=v.origin||campaign.localOrigin||graph.origin,b=graph.origin;const lat=a[0]-v.point[1]/111320,lng=a[1]+v.point[0]/(111320*Math.cos(a[0]*Math.PI/180));return [(lng-b[1])*111320*Math.cos(b[0]*Math.PI/180),-(lat-b[0])*111320];};
  const mem=campaign&&progress?memoryPlaces(progress,progress.visited.map(v=>({...v,point:projectVisit(v),stop:v.name||String(v.stop||'').replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase())}))):[];
  const clash=l=>mem.some(m=>m.name.toLowerCase()===l.name.toLowerCase()||Math.hypot(m.point[0]-l.point[0],m.point[1]-l.point[1])<75);
  world.discovery.setLocations([...baseLocations.filter(l=>!clash(l)),...mem]);
}
const KIND_LABELS={park:'Park',sports:'Sports',pharmacy:'Pharmacy',restaurant:'Restaurant',grocery:'Grocery',retail:'Shopping',gym:'Fitness',shopping:'Shopping center',memory:'Memory found'};
function showPlace(place){
  clearInput();const panel=$('place-panel');panel.hidden=false;panel.classList.toggle('gold',!!place.gold);panel.style.setProperty('--glow',place.gold?'#ffc83d':place.color);
  $('place-kind').textContent=KIND_LABELS[place.kind]||'Place to discover';$('place-name').textContent=place.name;
  $('place-info').textContent=place.gold?`You found this memory${place.at?` on ${new Date(place.at).toLocaleDateString(undefined,{month:'long',day:'numeric'})}`:''}.`:place.info||'A place to discover.';
  const link=$('place-source');if(place.source&&place.source.startsWith('https://')){link.hidden=false;link.href=place.source;}else link.hidden=true;
  const hero=$('place-hero');hero.hidden=!place.illustration;if(place.illustration){hero.firstChild.src=mediaUrl(place.illustration)||place.illustration;}
  const extra=$('place-extra');extra.textContent='';
  if(place.collectible){const got=collectItem(place);extra.textContent=got?`✦ Collected: ${place.collectible.title}`:'';}
}
function hidePlace(){$('place-panel').hidden=true;}
function collectItem(place,trigger='visit'){
  if(!place.collectible||place.collectible.when!==trigger)return !!(place.collectible&&(storeGet(collectiblesKey)||{})[place.collectible.id]);
  const {collection,added}=collect(normalizeCollection(storeGet(collectiblesKey)),place);if(added){storeSet(collectiblesKey,collection);toast(`Collected: ${place.collectible.title}`);}return true;
}
// Hidden memory events: invisible on the map; they play once when the car drives within range.
function tickDiscovery(){
  if(scans.trail){const before=scans.trail;scans=Scans.ageTrail(scans,trailTimer,drive.point);if(!scans.trail&&before){world.trail.clear();renderScans();saveScans();if(world.style==='discovery'&&storeGet('our_world:christmas:scan-auto-real')!==false){$('world-style').value='real';$('world-style').onchange();}}}trailTimer=0;
  if(!campaign||!progress||playingMemory)return;
  const seen=new Set(progress.scenesSeen),due=dueMemoryEvents(world.discovery.locations,drive.point,seen)[0];
  if(due){playingMemory=true;playScene(due.memoryEvent.scene,`memory:${due.id}`).finally(()=>{playingMemory=false;collectItem(due,'memory');});}
}
let playingMemory=false;
function renderScans(){
  const dock=$('scan-dock');dock.hidden=!started;const fab=$('scan-fab');fab.disabled=scanBusy||!Scans.canScan(scans);
  fab.setAttribute('aria-label',`Directional scan, ${scans.charges} of ${Scans.MAX_CHARGES} charges left`);
  [...fab.querySelectorAll('.pips i')].forEach((pip,i)=>pip.classList.toggle('on',i<scans.charges));
  fab.classList.toggle('busy',scanBusy);dock.classList.toggle('tracing',!!scans.trail);$('scan-clear').hidden=!scans.trail;
}
async function doScan(){
  if(scanBusy||!started||!drive||completionPending||document.querySelector('dialog[open]:not([data-nonblocking])'))return;
  if(!Scans.canScan(scans)){toast('No scans left on this stop. Finish it to recharge.');return;}
  scanBusy=true;renderScans();
  try{
    const result=await fetchJson(url('/api/christmas/scan',mission.id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({point:drive.point,mode:play.mode})});
    const next=Scans.applyScan(scans,result);
    if(next===scans)throw new Error('empty');
    scans=next;world.trail.set(scans.trail.points);saveScans();audio?.playSfx('scan_pulse');
    toast(`Scan complete — follow the neon trail. ${scans.charges} ${scans.charges===1?'scan':'scans'} left.`);
  }catch{toast('That scan couldn’t find a clear direction from here. No charge used.');}
  finally{scanBusy=false;renderScans();}
}
function steer(x,y,cancelled=false){if(world?.style==='discovery'&&(x||y))world.discovery.following=true;if(!drive)return;if(cancelled){drive.stop();return;}if(!x&&!y){drive.setSteer(null);return;}if(!paused())drive.setSteer(world.headingFromScreen(x,y),Math.min(1,Math.hypot(x,y)));}
function keyboardVector(){const x=Number(keys.has('ArrowRight')||keys.has('d'))-Number(keys.has('ArrowLeft')||keys.has('a'));
  const y=Number(keys.has('ArrowUp')||keys.has('w'))-Number(keys.has('ArrowDown')||keys.has('s'));
  steer(x,y);}
function wireInput(){
  stick=new TouchStick($('joystick'),steer);
  $('rescue-btn').onclick=()=>{if(!paused()&&world.rescueWater){clearInput();drive.startRescue();renderHud();save();}};
  const gear=value=>{if(drive.setGear(value)){audio?.playSfx('gear_shift',{gear:value});if(!value)clearInput();renderHud();save();}};
  for(const button of document.querySelectorAll('[data-gear]'))button.onclick=()=>gear(Number(button.dataset.gear));
  document.addEventListener('keydown',event=>{
    if(event.altKey||event.ctrlKey||event.metaKey||document.querySelector('dialog[open]:not([data-nonblocking])'))return;
    if(event.target.matches('input,select'))return;
    const key=event.key.length===1?event.key.toLowerCase():event.key;
    if(lifecycle?.needsResume&&(/^[0-5]$/.test(key)||['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d'].includes(key)))lifecycle.resume();
    if(/^[0-5]$/.test(key)){event.preventDefault();gear(Number(key));}
    if(key==='n'){event.preventDefault();gear(0);}
    if(key==='['||key===']'){event.preventDefault();gear(Math.max(0,Math.min(5,drive.gear+(key===']'?1:-1))));}
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d'].includes(key)){event.preventDefault();keys.add(key);keyboardVector();}
    if(key===' '){event.preventDefault();clearInput();}
    if(key==='Escape'&&!event.repeat)$('pause-btn').click();
  });
  document.addEventListener('keyup',event=>{const key=event.key.length===1?event.key.toLowerCase():event.key;if(keys.delete(key))keyboardVector();});
  lifecycle=new SessionLifecycle({onSuspend:()=>{clearInput();lastFrame=null;cartoons?.suspend();dialogue?.suspend?.();audio?.suspend();renderHud();save();window.dispatchEvent(new CustomEvent('ch-lifecycle',{detail:{hidden:true}}));},
    onReturn:()=>{lastFrame=null;world?.resize();renderHud();},onResume:()=>{lastFrame=null;clearInput();audio?.unlock();audio?.resume();cartoons?.resumeFromSuspend();dialogue?.resume?.();renderHud();}});
  $('resume-session').onclick=()=>lifecycle.resume();
  const unlockOnce=()=>{audio?.unlock();syncAudioTheme();};
  document.addEventListener('pointerdown',event=>{
    unlockOnce();
    if(lifecycle.needsResume&&event.target.closest('#joystick,[data-gear],dialog button'))lifecycle.resume();
  },true);
  document.addEventListener('keydown',unlockOnce,{once:true});
  new MutationObserver(syncPresentation).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
}
async function loadMission(id){
  freeRoam=false;
  const [m,discovery]=await Promise.all([fetchJson(url('/api/christmas/mission',id)),fetchJson(url('/api/christmas/discovery',id)).catch(()=>({locations:[]}))]);
  const rebuild=(graph.graphKey||'local')!==(m.graphKey||'local');mission=m;started=false;manualPaused=true;completionPending=false;clearInput();
  if((graph.graphKey||'local')!==(m.graphKey||'local')){world?.dispose();world=null;graph=await fetchJson(url('/api/christmas/roads',id));$('discovery-labels').replaceChildren();}
  saveKey=`our_world:christmas:${mission.id}:roadtrip:v4`;
  campaignKey=`our_world:${mission.campaignId||'christmas-2026'}:surprises:v1`;
  const fired=storeGet(campaignKey);for(const f of Array.isArray(fired)?fired:[])if(typeof f==='string')campaignFired.add(f);
  const n=stopNumber(),clue=mission.clueContent||{};
  $('mission-title').textContent=mission.title;$('clue-text').textContent=mission.clue;
  $('mission-id').textContent=campaign?`STOP ${n} OF ${missionIds().length} · YOUR NEXT MEMORY`:`${mission.id} · YOUR NEXT MEMORY`;
  $('intro-clue').textContent=campaign?`Stop ${n} of ${missionIds().length}: ${mission.title}`:mission.clue;
  $('welcome-eyebrow').textContent=campaign?`CHRISTMAS HUNT · STOP ${n} OF ${missionIds().length}`:'DISCOVER & DRIVE · CH-05A · LEGACY REGRESSION';
  const image=$('clue-image');image.replaceChildren();const src=mediaUrl(clue.image?.src||clue.image);
  if(src){const img=new Image();img.alt=clue.image?.alt||'';img.onerror=()=>img.remove();img.onload=()=>image.replaceChildren(img);img.src=src;}
  $('hint-text').hidden=true;$('hint-btn').hidden=!mission.hint;$('replay-intro').hidden=!(campaign&&(mission.opening||mission.openingCartoon));cartoons?.preload(mission.openingCartoon);
  if(campaign){const p=Campaign.progressSummary(progress,missionIds());$('campaign-progress').hidden=false;$('campaign-progress').textContent=`${p.done} of ${p.total} stops complete`;}
  if(!world){
    world=new MiniatureWorld($('world'),$('street-labels'),graph);world.aerialQuery=scope?`?${scope}&mission=${encodeURIComponent(id)}`:'';world.mediaScope=scope;
    world.renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();lifecycle?.suspend();});
    world.renderer.domElement.addEventListener('webglcontextrestored',()=>lifecycle?.returned());
    world.trail=new NeonTrail(world);
    world.discovery=new DiscoveryWorld(world,$('discovery-labels'),[],showPlace,hidePlace);
    const activeWorld=world;fetchJson(url('/api/christmas/water',id)).then(water=>{if(world!==activeWorld)return;world.rescueWater=water.available===false?null:water;if(drive)drive.rescueWater=world.rescueWater;world.discovery.setWater(water);}).catch(()=>{});
  }
  play=readPlay();drive=buildDrive(play.mode);
  baseLocations=discovery.locations;refreshLocations();world.first=true;
  world.aerialQuery=scope?`?${scope}&mission=${encodeURIComponent(id)}`:'';
  scans=Scans.normalizeScans(storeGet(Scans.scanKey(mission.id)));if(scans.trail)world.trail.set(scans.trail.points);else world.trail.clear();renderScans();
  let saved=storeGet(saveKey)||storeGet(`our_world:christmas:${mission.id}:held:v3`)||storeGet(`our_world:christmas:${mission.id}:arcade:v2`)||storeGet(`our_world:christmas:${mission.id}:v1`);
  let restored=!!saved&&drive.restore(saved);
  if(saved&&!restored){const other=play.mode==='arcade'?'realistic':'arcade',alt=buildDrive(other);
    if(alt.restore(saved)){drive=alt;play={...play,mode:other};restored=true;}else drive=buildDrive(play.mode);}
  const rescues=storeGet(`our_world:christmas:${mission.id}:rescues:v1`);if(Number.isInteger(rescues))drive.rescueCharges=Math.max(0,Math.min(3,drive.rescueCharges,rescues));
  if(restored){$('resume-btn').hidden=false;drive.restoredFromSave=true;}else saved=null;writePlay(play);
  runId=saved?.runId||crypto.randomUUID();
  const shared=campaign?storeGet(SETTINGS_KEY):null;
  writeSettings(saved?drive.settings:{...PRESETS.Normal,...mission.drivingDefaults,...(shared||{})});makeDirector(saved);
  if(!saved)$('resume-btn').hidden=true;
  $('start-btn').textContent='Let’s drive →';$('close-settings').hidden=true;
  if(rebuild&&$('world-style').onchange){world.render(drive,0);world.showNearby=storeGet('our_world:christmas:nearby')===true;$('world-style').onchange();}renderHud();return saved;
}
async function travelTo(target){
  if(!progress?.flags.fastTravelUnlocked||!progress.visited.some(v=>v.mission===target.mission))return;
  clearInput();for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
  await loadMission(target.mission);freeRoam=true;drive.reset();drive.node=mission.arrivalNode;drive.point=[...graph.nodes[drive.node]];
  drive.mission={...mission,arrivalNode:'__free_roam__',arrivalAccess:null};drive.updateDetour=()=>{};drive.detour.lives=drive.settings.lives;
  started=true;manualPaused=false;world.first=true;world.discovery.near(drive.point);world.discovery.following=true;world.trail.clear();
  $('drive-state').textContent='FREE ROAM';toast('Free roam: hold to drive. Visited stops remain available in the travel menu.');renderHud();
}
function setupTravel(){
  const button=Object.assign(document.createElement('button'),{id:'fast-travel-btn',textContent:'Visited stops',hidden:!progress?.flags.fastTravelUnlocked});
  document.querySelector('footer').prepend(button);button.onclick=()=>{clearInput();const dialog=document.createElement('dialog'),title=document.createElement('h2');title.textContent='Your Florida memories';dialog.append(title);
    const select=document.createElement('select');select.setAttribute('aria-label','Visited stop');for(const v of progress.visited){const option=new Option(v.name||v.stop,v.mission);select.append(option);}dialog.append(select);
    const go=Object.assign(document.createElement('button'),{textContent:'Travel here',className:'primary'}),close=Object.assign(document.createElement('button'),{textContent:'Back',className:'text-btn'});dialog.append(go,close);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});close.onclick=()=>dialog.close();go.onclick=()=>{const target=progress.visited.find(v=>v.mission===select.value);dialog.close();travelTo(target).catch(()=>toast('Travel could not load. Your campaign progress is safe.'));};dialog.showModal();};
}
async function init(){
  try{
    const params=new URLSearchParams(location.search);let campaignMode=params.get('scenario')!=='legacy';
    // Director Mode may opt in to the stops after the story checkpoint (?scope=all); players never see them.
    const everything=directorMode&&params.get('scope')==='all';
    if(campaignMode){try{campaign=await fetchJson(`/api/christmas/campaign?campaign=${CAMPAIGN_ID}${everything?'&scope=all':''}`);}catch{campaign=null;}}
    scope=campaign?`campaign=${campaign.id}${everything?'&scope=all':''}`:'';
    graph=await fetchJson(url('/api/christmas/roads'));
    records=new PersonalRecords(store,'our_world:christmas:records:roadtrip:v1');legacyRecords=new PersonalRecords(store);
    audio=new AudioDirector({store,scope,tracks:campaign?.audio?.tracks});
    audio.onChange(paintAudioUi);paintAudioUi();
    if($('audio-mute'))$('audio-mute').onclick=()=>{audio.unlock();audio.toggleMute();};
    if($('music-volume'))$('music-volume').oninput=e=>{audio.unlock();audio.setMusicVolume(Number(e.target.value)/100);};
    if($('sfx-volume'))$('sfx-volume').oninput=e=>{audio.unlock();audio.setSfxVolume(Number(e.target.value)/100);};
    if($('audio-mute-setting'))$('audio-mute-setting').onchange=e=>{audio.unlock();audio.setMuted(e.target.checked);};
    dialogue=new DialoguePlayer($('dialogue'),{scope});cartoons=new CartoonStage($('cartoon-dialog'),{scope,store,audio});
    let first=null;
    if(campaign){progress=Campaign.load(store,campaign.id,campaign.missions);
      // Director Mode: ?stop=N starts at stop N, with the earlier stops marked complete in the SEPARATE director save only.
      const stop=directorMode?Number(params.get('stop')):0;
      if(stop>1&&!Object.keys(progress.completed).length)for(const id of campaign.missions.slice(0,Math.min(stop-1,campaign.missions.length)))progress.completed[id]={at:new Date().toISOString(),time:0,distance:0,lives:3,hints:0,hintsUsed:false,director:true};
first=Campaign.activeMissionId(progress,campaign.missions)||campaign.missions[campaign.missions.length-1];}
    const saved=await loadMission(first);
    wireInput();setupTravel();
    $('assist-stop').onclick=()=>{drive.cancelAssist('cancelled');renderHud();};
    new DoubleTap($('world'),{accept:canAssist,onDouble:tap=>driveThere(tap)});
    $('place-close').onclick=()=>world.discovery.deselect();$('scan-fab').onclick=doScan;$('scan-clear').onclick=()=>{scans=Scans.clearTrail(scans);world.trail.clear();saveScans();renderScans();};
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&world?.style==='discovery'&&world.discovery.selectedId&&!document.querySelector('dialog[open]')){e.preventDefault();e.stopImmediatePropagation();world.discovery.deselect();}},true);
    $('discovery-all').onclick=()=>world.discovery.fit(drive.point);$('discovery-car').onclick=()=>world.discovery.near(drive.point);
    $('discovery-in').onclick=()=>world.discovery.zoom(.7);$('discovery-out').onclick=()=>world.discovery.zoom(1/.7);
    $('loading').hidden=true;$('welcome').showModal();$('welcome').addEventListener('cancel',event=>{if(!started)event.preventDefault();});
    $('start-btn').onclick=()=>{const firstStart=!started&&$('close-settings').hidden;restart();if(campaign&&firstStart)playOpening(`${mission.id}:opening`);};
    $('resume-btn').onclick=()=>{$('welcome').close();manualPaused=false;started=true;clearInput();if(drive.phase==='caught')$('caught-dialog').showModal();else if(drive.state==='arrived')finish();
      else if(campaign&&!(drive.distance>0)&&(mission.opening||mission.openingCartoon)&&!progress?.scenesSeen.includes(`${mission.id}:opening`))playOpening(`${mission.id}:opening`);   // never miss the story's beginning (a drive already under way has seen it)
      else toast('Welcome back. Hold toward a street to drive.');renderHud();};
    $('replay-intro').onclick=()=>{$('clue-panel').close();playOpening(null);};
    $('clue-toggle').onclick=()=>{clearInput();audio?.unlock();audio?.playSfx('clue_open');$('clue-panel').hidden=false;$('clue-panel').showModal();$('clue-toggle').setAttribute('aria-expanded','true');syncAudioTheme();};
    $('clue-close').onclick=()=>$('clue-panel').close();$('clue-panel').addEventListener('close',()=>{$('clue-panel').hidden=true;$('clue-toggle').setAttribute('aria-expanded','false');clearInput();renderHud();});
    $('hint-btn').onclick=()=>{$('hint-text').hidden=!$('hint-text').hidden;$('hint-text').textContent=mission.hint;if(!$('hint-text').hidden){audio?.unlock();audio?.playSfx('hint_reveal');if(drive.hints===0){drive.hints=1;emit('hint_usage');save();}}};
    $('pause-btn').onclick=()=>{if(lifecycle?.needsResume){lifecycle.resume();return;}manualPaused=!manualPaused;clearInput();renderHud();save();};
    $('restart-btn').onclick=()=>{clearInput();$('restart-dialog').showModal();};$('cancel-restart').onclick=()=>$('restart-dialog').close();$('confirm-restart').onclick=restart;
    $('victory-restart').onclick=restart;$('caught-retry').onclick=restart;
    $('settings-btn').onclick=()=>{clearInput();writeSettings(drive.settings);$('start-btn').textContent='Restart with these settings →';$('resume-btn').hidden=true;$('close-settings').hidden=false;$('welcome').showModal();};$('close-settings').onclick=()=>$('welcome').close();
    $('difficulty-preset').onchange=()=>{if(PRESETS[$('difficulty-preset').value])writeSettings(PRESETS[$('difficulty-preset').value]);};
    for(const id of ['tolerance-setting','lives-setting','speed-setting','distance-setting'])$(id).oninput=()=>{$('difficulty-preset').value='Custom';updateRecord();};
    const syncStyle=()=>{document.body.dataset.world=world.style;$('discovery-panel').hidden=world.style!=='discovery';$('discovery-labels').hidden=world.style!=='discovery';if(world.style!=='discovery')world.discovery.deselect();$('discovery-labels').hidden=world.style!=='discovery'&&!(world.style==='real'&&world.showNearby);renderHud();};
    async function changeStyle(){const requested=$('world-style').value;clearInput();storeSet('our_world:christmas:world-style',requested);$('imagery-status').hidden=requested!=='real';$('imagery-status').textContent='Loading genuine USGS aerial imagery…';
      if(requested==='discovery')world.discovery.enter();
      const ok=await world.setStyle(requested);if(ok===null)return;
      syncStyle();$('imagery-status').hidden=requested!=='real';
      if(!ok){$('imagery-status').textContent='Imagery delayed · road map active';toast('Aligned road map active. Imagery will recover automatically.');}
      else {$('imagery-status').textContent='USGS / USDA aerial · north up';toast(requested==='cartoon'?'Cartoon fallback is ready.':requested==='discovery'?'Drive or explore. Your controls work in both worlds.':'Real aerial photography loaded. Same streets, same controls.');storeSet('our_world:christmas:world-style',requested);}}
    world.showNearby=storeGet('our_world:christmas:nearby')===true;$('nearby-setting').checked=world.showNearby;$('scan-world-setting').checked=storeGet('our_world:christmas:scan-auto-real')!==false;
    $('nearby-setting').onchange=()=>{world.showNearby=$('nearby-setting').checked;storeSet('our_world:christmas:nearby',world.showNearby);syncStyle();};$('scan-world-setting').onchange=()=>storeSet('our_world:christmas:scan-auto-real',$('scan-world-setting').checked);
    $('world-style').onchange=changeStyle;$('world-style').onfocus=clearInput;
    window.addEventListener('ch-aerial-state',e=>{if(!['real','hybrid'].includes(world?.style))return;$('imagery-status').hidden=false;$('imagery-status').textContent=e.detail.ready?'USGS / USDA aerial - north up':'Aligned roads - imagery retrying';});
    window.addEventListener('ch-aerial-fallback',()=>{if(world.style==='real'){$('imagery-status').hidden=false;$('imagery-status').textContent='Aligned roads – imagery retrying';}});
    Object.defineProperty(window,'christmasView',{get:()=>({missionId:mission.id,campaignProgress:progress?JSON.parse(JSON.stringify(progress)):null,state:drive.state,node:drive.node,edgeId:drive.edge?.id,along:drive.along,point:[...drive.point],heading:drive.heading,
      speed:drive.speed,distance:drive.distance,remaining:drive.remaining(),path:[...drive.path],journey:drive.journey(),paused:paused(),lives:drive.detour.lives,
      detour:drive.detour.save(),toScreen:(x,z)=>world.screenPoint([x,z]),assistTarget:world.targetMarker?.visible?[world.targetMarker.position.x,world.targetMarker.position.z]:null,toastText:$('toast').textContent,settings:drive.settings,mode:play.mode,assisting:drive.assisting,assistMiles:play.assistMiles,phase:drive.phase,elapsed:drive.elapsed,hints:drive.hints,buffer:drive.buffer,
      events:[...eventsLog],style:world.style||'cartoon',joystickActive:stick.pointer!==null,screenHeading:world.screenAngle(drive.heading),power:drive.power,steer:drive.steer,previewTurn:drive.previewTurn(),
      cameraRotation:world.camera.quaternion.toArray(),northScreenAngle:world.screenAngle(0),eastScreenAngle:world.screenAngle(Math.PI/2),visualHeading:-world.car.rotation.y,
      scans:{charges:scans.charges,trail:scans.trail?{points:scans.trail.points.map(p=>[...p]),age:scans.trail.age,scale:scans.trail.scale}:null,drawn:!!world.trail?.active,busy:scanBusy},curHalf:world.curHalf,discoveryHalf:world.discovery.half,selectedPlace:world.discovery.selectedId,collection:storeGet(collectiblesKey)||{},gear:drive.gear,maxGearUsed:drive.maxGearUsed,gearMultipliers:[...drive.multipliers],discoveryIds:world.discovery.locations.map(p=>p.id),discoveryCenter:[...world.discovery.center],
      rescue:{charges:drive.rescueCharges,active:!!drive.rescue},aerialReady:[...world.aerialTiles.values()].filter(t=>t.mesh).length,
      audio:audio?.state||null,
      options:drive.choices(drive.edge?.to||drive.node,drive.edge||drive.previous).map(e=>({id:e.id,angle:world.screenAngle(pointAt(e,0).heading)}))})});
    function frame(now){const dt=lastFrame===null?0:Math.max(0,Math.min(.05,(now-lastFrame)/1000));lastFrame=now;
      try{
      if(document.hidden)return;
      if(!world||!drive)return;
      if(!paused()){const steps=Math.max(1,Math.ceil(timeScale));for(let i=0;i<steps;i++)drive.step(dt*timeScale/steps);}world.render(drive,dt);saveTimer+=dt;hudTimer+=dt;
      if(hudTimer>.12){trailTimer+=hudTimer;hudTimer=0;renderHud();if(!paused()){emit('radius');tickDiscovery();}}
      if(saveTimer>2){saveTimer=0;if(started)save();}
      }catch(error){if(!window.christmasFrameError){window.christmasFrameError=String(error);console.error(error);}clearInput();}
      finally{requestAnimationFrame(frame);}}
    requestAnimationFrame(frame);
    if(directorMode)window.christmasDirectorApi={get drive(){return drive;},get mission(){return mission;},get world(){return world;},get campaign(){return campaign;},get progress(){return progress;},
      get router(){return router;},get started(){return started;},get cartoons(){return cartoons;},paused,playCartoon:ref=>playCartoon(ref,null),setTimeScale:v=>{timeScale=Math.max(.25,Math.min(32,Number(v)||1));},setManualPaused:v=>{manualPaused=!!v;if(!v)lifecycle?.resume();renderHud();},
      start:()=>{if(!started)$('start-btn').click();},setStyle:async v=>{$('world-style').value=v;await changeStyle();},clearInput,
      resetAll:()=>{for(const k of Object.keys(localStorage))if(k.startsWith('director:'))localStorage.removeItem(k);}};
    world.render(drive,0);const preferred=storeGet('our_world:christmas:world-style');$('world-style').value=['cartoon','discovery'].includes(preferred)?preferred:'real';changeStyle();
  }catch(error){console.error(error);$('load-status').textContent=error.message;$('retry-btn').hidden=false;$('retry-btn').onclick=()=>location.reload();}
}
init();
