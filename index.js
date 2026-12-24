import {direct,groupNote,groupRule,withChannels,route,channelNote,endedBy,reconcile} from './channels.mjs';
import {planLimit,prose,tidyHeader,combinedPlan,headerRule,needsReaction,compactChat,plannerId,profiles,profileKey,requestPlan,testPlanner} from './economy.mjs';
import {withPaused,withoutRepeats,mayReturn,returnersIn,groupFrom,withTexting,carryOnOrder,previousSpeaker,namedAbsent,ONE_VOICE,stripEcho,lengthRule,replyTarget,STATES,DEFAULTS,norm,rosterFrom,latestHeader,readAttendance,effective,eligible,makePrompt,parsePlan,resolveSpeakerTarget,speakerMatches,prioritizeContacts,reactionCandidates,makeReactionPrompt} from './core.mjs';
import {NPC_LIMIT,bookNames,loreEntries,mergeRoster,discoveryPrompt,validateDiscovery,npcReplyPrompt,npcMessage,answeredId} from './npc.mjs';
import {voiceCheck} from './voice.mjs';
const KEY='sceneDirectorV1', INJECTION='turnflow-speaker';
const ctx=()=>globalThis.SillyTavern?.getContext?.();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const clone=x=>JSON.parse(JSON.stringify(x));
let root,bar,activeRun=null,view={phase:'Ready',queue:[],completed:[],reason:'',error:'',chatKey:''},lastEvent='',panelOpen=false,reviewFocus=false,attached=false,previewResolver=null;
const fallback=new Map();
let probe={};
async function checkPlanner(s,st,id){
 if(probe.busy||activeRun||busyNative()||session()?.key!==s.key)return;
 probe={key:s.key,id,busy:true,message:'Testing planner…'};render();
 try{probe.message=await testPlanner(s.c,s.key,st);}
 catch(e){probe.failed=true;probe.message=String(e.message??e);}
 finally{probe.busy=false;render();}
}
function session(){
 const c=ctx();if(!c?.groupId)return null;
 const group=Object.values(c.groups??{}).find(g=>String(g?.id)===String(c.groupId));
 if(!group)return null;
 const key=String(group.id)+'|'+String(c.chatId??group.chat_id??'');
 const base={c,group,key,chat:c.chat??[]};
 const st=settings(base);
 return {...base,roster:withTexting(mergeRoster(rosterFrom(group,c.characters),st.npcs,st),st.groupChat)};
}
function settings(s){
 const old=s.c.chatMetadata?.[KEY]??fallback.get(s.key)??{};
 const defaults=s.c.extensionSettings?.sceneDirectorDynamicDefaults??{};
 return {...clone(DEFAULTS),...Object.fromEntries(['loreNPCs','minorNPCs','introductions'].filter(k=>typeof defaults[k]==='boolean').map(k=>[k,defaults[k]])),...clone(old),overrides:{...(old.overrides??{})},attendance:{...(old.attendance??{})},npcs:Array.isArray(old.npcs)?clone(old.npcs):[]};
}
function save(s,data){
 const now=session();if(!now||now.key!==s.key)return;
 if(now.c.chatMetadata&&typeof now.c.chatMetadata==='object'){
  now.c.chatMetadata[KEY]=clone(data);
  if(typeof now.c.saveMetadataDebounced==='function')now.c.saveMetadataDebounced();
  else if(typeof now.c.saveMetadata==='function')Promise.resolve(now.c.saveMetadata()).catch(e=>console.warn('TurnFlow metadata save:',e));
 }else fallback.set(s.key,clone(data));
}
function currentAttendance(s,st){
 const header=latestHeader(s.chat);
 const changed=header?.signature!==st.header;
 const states=changed&&header?readAttendance(header,s.roster,st.attendance):readAttendance(null,s.roster,st.attendance);
 // Someone texting in the group chat stays where they were, whatever a status line written in the chat says.
 if(changed&&header)for(const m of s.roster){
  const before=st.attendance[m.id]??'present',own=answeredId(s.chat[header.index],s.roster)===m.id;
  if(m.texting&&!st.links?.[m.id]&&(states[m.id]==='remote'||own&&before==='absent'))states[m.id]=before;
 }
 // Attendance tracking is independent of the optional header injection: preset headers count too.
 const r=reconcile({chat:s.chat,header,states,links:st.links,ended:st.ended,overrides:st.overrides,roster:s.roster});
 return {header,states:r.states,links:r.links,ended:r.ended,roster:effective(s.roster,r.states,st.overrides),changed};
}
// Save the reconciled state so the queue, the panel and the next step all use the same attendance.
function syncAttendance(s,run){
 const st=settings(s),a=currentAttendance(s,st);
 run.links=st.links=a.links;st.ended=a.ended;st.attendance=a.states;st.header=a.header?.signature??'';save(s,st);
 return a;
}
// A paused queue lives in the chat's metadata, so it survives a reload. Anyone who has replied since the
// round began is left out, which prevents duplicates and lets a deleted wrong reply be written again.
// Who a reply counts for. A reply written entirely as someone else counts for nobody.
function spoke(m,roster){
 const id=answeredId(m,roster),name=roster.find(c=>c.id===id)?.name;
 return name&&voiceCheck(m.mes,name,roster.map(c=>c.name))==='wrong'?undefined:id;
}
function replyCounts(chat,from,roster){
 const n={};
 for(const m of chat.slice(from+1))if(!m.is_user&&!m.is_system&&String(m.mes??'').trim()){const id=spoke(m,roster);if(id)n[id]=(n[id]??0)+1;}
 return n;
}
function pendingOf(s,st){
 const p=st.pending;
 if(!Array.isArray(p?.queue)||!s.chat[p.origin]?.is_user||String(s.chat[p.origin].send_date??'')!==p.date)return null;
 // counts: replies each waiting speaker already had when the queue paused.
 const counts=replyCounts(s.chat,p.origin,s.roster),replied=new Set(Object.keys(counts).filter(id=>counts[id]>(p.counts?.[id]??0)));
 const queue=p.queue.filter(id=>!replied.has(id)&&s.roster.some(c=>c.id===id));
 return queue.length?{...p,queue,done:[...new Set([...p.done,...replied])].filter(id=>!queue.includes(id))}:null;
}
function dropPending(key){const s=session();if(s?.key!==key)return;const st=settings(s);if(st.pending){st.pending=null;save(s,st);}}
const hasDraft=()=>!!document.querySelector('#send_textarea')?.value?.trim();
function continueQueue(){
 const s=session();if(!s||activeRun)return;
 const pending=pendingOf(s,settings(s));if(!pending){render();return;}
 if(hasDraft()){toast('Send or clear your draft first. The queue is still paused.');return;}
 return runTurn(s,latestUser(s.chat),true,null,pending);
}
function stopPaused(){const s=session();if(!s||activeRun)return;dropPending(s.key);view={chatKey:s.key,phase:'Stopped',queue:[],completed:[],reason:'',error:''};render();}
function guard(s){
 if(!s)return 'Open a group chat.';
 if(Number(s.group.activation_strategy)!==2)return 'Set group Reply Order to Manual to prevent native duplicate replies.';
 if(Number(s.group.generation_mode??0)!==0)return 'Set Group Generation Handling Mode to Swap Character Cards.';
 if(typeof s.c.generateRaw!=='function')return 'This SillyTavern version does not expose generateRaw.';
 return '';
}
function busyNative(){
 const c=ctx();
 try{if(typeof c?.isGenerating==='function'&&c.isGenerating())return true;
 if(c?.isGenerating===true||c?.isGroupGenerating===true)return true;}catch{}
 const stop=document.querySelector('#mes_stop');
 return !!stop&&stop.getClientRects().length>0&&getComputedStyle(stop).visibility!=='hidden'&&getComputedStyle(stop).display!=='none';
}
async function waitIdle(run,ms=12000){
 const deadline=Date.now()+ms;
 while(busyNative()){
  if(run.cancelled||session()?.key!==run.key)throw Error('Cancelled.');
  if(Date.now()>deadline)throw Error('SillyTavern is still generating. Stop it, then retry.');
  await sleep(150);
 }
}
const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e;};
function btn(txt,action,cls='sd-btn'){const b=el('button',txt,cls);b.type='button';b.addEventListener('click',action);return b;}
function select(options,value,action){const s=el('select',undefined,'sd-select');for(const [v,t]of options){const o=el('option',t);o.value=String(v);s.append(o);}s.value=String(value);s.addEventListener('change',()=>action(s.value));return s;}
function field(label,control){const row=el('label',undefined,'sd-field');row.append(el('span',label),control);return row;}
function change(s,fn){const st=settings(s);fn(st);save(s,st);render();}
function title(t){return el('h3',t,'sd-section');}
function toast(msg){globalThis.toastr?.warning?.(msg,'TurnFlow');}
function update(phase,more={}){view={...view,phase,...more};render();}
function cancel(){
 if(activeRun){activeRun.cancelled=true;activeRun.next=false;previewResolver?.(false);previewResolver=null;update('Stopping after current request');}
}
function fitPanel(){
 if(!root||root.hidden)return;
 const vv=window.visualViewport;
 const w=vv?.width||window.innerWidth,h=vv?.height||window.innerHeight;
 const wide=w>650, width=Math.min(445,w-16),height=Math.min(760,h-24);
 const left=(vv?.offsetLeft||0)+(wide?w-width-10:(w-width)/2);
 const top=(vv?.offsetTop||0)+(h-height)/2;
 for(const [k,v] of Object.entries({left,top,width,height}))root.style.setProperty(k,v+'px','important');
}
function showPanel(visible){
 if(!visible){
  if(root.hasAttribute('popover')&&root.matches(':popover-open'))root.hidePopover();
  root.hidden=true;return;
 }
 const opening=root.hidden;
 root.hidden=false;
 if(root.hasAttribute('popover')&&!root.matches(':popover-open')){
  try{root.showPopover();}catch{root.removeAttribute('popover');}
 }
 fitPanel();
 if(opening){root.scrollTop=0;requestAnimationFrame(fitPanel);}
}
function render(){
 if(!root||!bar)return;
 const s=session();bar.hidden=!s;if(!s){showPanel(false);return;}showPanel(panelOpen);
 const st=settings(s),a=currentAttendance(s,st),blocked=guard(s);
 let v=view.chatKey===s.key?view:{phase:'Ready',queue:[],completed:[],reason:'',error:''};
 const running=activeRun?.key===s.key,pending=running?null:pendingOf(s,st);
 if(pending)v={...v,phase:v.phase.startsWith('Paused')?v.phase:'Paused',queue:pending.queue,completed:pending.done};
 bar.replaceChildren();
 const open=btn('TurnFlow',()=>{panelOpen=!panelOpen;render();},'sd-bar-title');open.setAttribute('aria-expanded',String(panelOpen));
 const lastIdx=latestUser(s.chat);const replied=lastIdx<0?0:new Set(s.chat.slice(lastIdx+1).filter(m=>!m.is_user&&!m.is_system&&String(m.mes??'').trim()).map(m=>spoke(m,a.roster)||m.name).filter(Boolean)).size;
 const status=el('span',running?v.phase:pending?'Paused · '+pending.queue.length+' left':st.enabled?'On · '+eligible(a.roster).length+' eligible'+(replied?' · '+replied+' replied':''):'Off','sd-bar-status');
 bar.append(open,status);
 if(pending)bar.append(btn('Continue queue',continueQueue,'sd-mini sd-go'),btn('Stop queue',stopPaused,'sd-mini'));
 else bar.append(btn(running?'Stop queue':'Run last turn',()=>running?cancel():manualRun(), 'sd-mini'));
 root.replaceChildren();
 const head=el('div',undefined,'sd-head');head.append(el('div','TurnFlow · 1.9.1','sd-heading'),btn('×',()=>{panelOpen=false;render();},'sd-close'));root.append(head);
 const sub=el('div',undefined,'sd-top');const toggle=el('input');toggle.type='checkbox';toggle.checked=st.enabled;toggle.disabled=!!running;
 toggle.addEventListener('change',()=>change(s,x=>x.enabled=toggle.checked));sub.append(field('Enable for this chat',toggle),el('span',st.enabled?'Enabled':'Paused','sd-pill '+(st.enabled?'sd-on':'')));root.append(sub);
 if(blocked){const warn=el('div',blocked+' Disable other directors and native Auto-mode before testing.','sd-warning');root.append(warn);}
 const summary=el('div',undefined,'sd-metrics');
 for(const [t,n] of [['Eligible',eligible(a.roster).length],['Total cast',a.roster.length],['Queued',v.queue.length],['Replied',replied]]){const m=el('div');m.append(el('strong',String(n)),el('small',t));summary.append(m);}
 root.append(summary,title('Turn settings'));
 const controls=el('div',undefined,'sd-controls');
 controls.append(field('Speaker limit',select([['0','All eligible'],...Array.from({length:Math.max(1,Math.min(32,a.roster.length+4))},(_,i)=>[i+1,String(i+1)])],Math.min(st.max||0,Math.max(1,Math.min(32,a.roster.length+4))),v=>change(s,x=>x.max=Number(v)))),
 field('Pause after',select([[0,'Off'],...Array.from({length:Math.max(8,Math.min(32,a.roster.length))},(_,i)=>[i+1,(i+1)+(i?' replies':' reply')])],st.pauseAfter||0,v=>change(s,x=>x.pauseAfter=Number(v)))),
 field('Queue mode',select([['auto','Automatic'],['review','Review before replies']],st.mode,v=>change(s,x=>x.mode=v))),
 field('Reply length',select([[0,'Adaptive'],[35,'Brief (35)'],[65,'Medium (65)'],[120,'Detailed (120)'],[200,'Extended (200)'],[300,'Long (300)']],st.words,v=>change(s,x=>x.words=Number(v)))));
 const option=(label,key)=>{const t=el('input');t.type='checkbox';t.checked=!!st[key];t.disabled=!!running;t.addEventListener('change',()=>change(s,x=>x[key]=t.checked));return field(label,t);};
 controls.append(option('Share 260 words per round','shareBudget'),el('p',st.shareBudget?'Gives every speaker a suggested maximum, also with Adaptive. Large groups get shorter replies.':Number(st.words)===0?'No length instruction is sent. Your preset, the card and the scene decide.':'A suggested maximum for each speaker, not a quota.','sd-note'));
 const participation=select([['reserved','Reserved'],['natural','Natural'],['lively','Lively']],st.participation,v=>change(s,x=>x.participation=v));
 participation.disabled=!!running;
 controls.append(field('Conversation participation',participation),option('Check for follow-up reactions', 'reactionCheck'));
 controls.append(el('p',st.participation==='reserved'?'Mostly direct respondents; fewer unsolicited reactions.':st.participation==='lively'?'More natural interjections and group banter, never a fixed quota.':'Direct answers plus spontaneous, personality-driven reactions.','sd-note'));
 controls.append(el('p','Follow-up check: one optional extra AI request after the first replies in Automatic mode (Natural or Lively).','sd-note'));
 controls.append(option('Inject compact cast header','compactHeader'),
  el('p',st.compactHeader?'Once per round, plus cast changes. Turn off if your preset includes a header.':'Your preset controls the header. TurnFlow still reads attendance.','sd-note'));
 controls.append(option('Economy Mode','economy'));
 if(st.economy){
  controls.append(el('p','One plan includes NPC discovery. Follow-ups only for named speakers or group questions. Reuse the first header when the scene stays the same.','sd-note'));
  const id=plannerId(s.c,s.key), available=profiles(s.c);
  const choices=[['','Current model'],...available.map(p=>[p.id,p.name])];
  if(id&&!available.some(p=>p.id===id))choices.push([id,'Unavailable profile']);
  const picker=select(choices,id,value=>{
   if(activeRun||session()?.key!==s.key)return;
   (s.c.extensionSettings.turnFlowPlanners??={})[profileKey(s.key)]=value;
   s.c.saveSettingsDebounced?.();render();
  });
  picker.disabled=!!running||!!probe.busy||(!id&&!available.length);
  if(available.length||id)controls.append(field('Planning profile',picker));
  controls.append(el('p',id?'Separate planner selected. It receives recent chat, cast and lore. Choose Current model to use one connection.':'Using your current model for planning and replies. No second connection needed. A separate profile is optional.','sd-note'));
  const test=btn('Test planner',()=>checkPlanner(s,st,id),'sd-btn sd-secondary');
  test.disabled=!!running||!!probe.busy||busyNative();
  controls.append(test,el('p','Sends one short sample request. No turn is added. Provider charges may apply.','sd-note'));
  if(probe.key===s.key&&probe.id===id){
   const output=el('div',probe.message,probe.failed?'sd-warning':'sd-note');
   output.setAttribute('role','status');controls.append(output);
  }
 }
 const npcControls=el('div',undefined,'sd-controls');
 npcControls.append(option('Lorebook characters', 'loreNPCs'),option('Cardless minor NPCs','minorNPCs'),option('Contextual NPC entrances','introductions'));
 root.append(controls,title('Dynamic NPCs'),npcControls,el('p','Discovers NPCs from active lore and scene context. New incidental characters are optional, never a fixed cast list.','sd-note'));
 if(s.c.extensionSettings&&!running)root.append(btn('Use NPC options as global defaults',()=>{s.c.extensionSettings.sceneDirectorDynamicDefaults={loreNPCs:st.loreNPCs,minorNPCs:st.minorNPCs,introductions:st.introductions};s.c.saveSettingsDebounced?.();globalThis.toastr?.success?.('Saved defaults for new chats.','TurnFlow');},'sd-btn sd-secondary'));
 root.append(el('p','The speaker limit is a maximum. Characters can stay quiet.','sd-note'));
 if(Object.keys(a.links).length){
  root.append(title('Active calls and messages'));
  for(const link of Object.values(a.links)){
   const row=el('div',undefined,'sd-field');
   row.append(el('span',link.name+' · '+link.channel+(link.pending?' · ringing':link.shared?' · shared':' · private')));
   if(!running)row.append(btn('End',()=>change(s,x=>{x.links={...a.links};delete x.links[link.id];x.ended={...a.ended,[link.id]:s.chat.length-1};x.attendance={...a.states,[link.id]:'absent'};x.header=a.header?.signature??'';}),'sd-mini'));
   root.append(row);
  }
 }
 if(st.groupChat?.members?.length){
  const row=el('div',undefined,'sd-field');
  row.append(el('span',a.roster.filter(c=>c.texting).map(c=>c.name).join(', ')));
  if(!running)row.append(btn('End',()=>change(s,x=>{x.groupChat=null;}),'sd-mini'));
  root.append(title('Group text chat'),row);
 }
 root.append(title('Scene attendance'));
 const source=el('div',a.header?'Synced from latest Present / Cast status header':'No scene header yet. Unmuted members start present; set attendance below.','sd-note');root.append(source);
 const attendance=el('div',undefined,'sd-cast');
 for(const c of a.roster){
  const row=el('div',undefined,'sd-cast-row');const label=el('div',undefined,'sd-name');
  label.append(el('strong',c.name),el('small',c.muted?'Muted in group':(c.virtual?(c.source==='lore'?'Lorebook · ':'Minor NPC · '):'Card · ')+(c.overridden?'Manual override':c.status+' · automatic')+(c.texting?' · in group text':'')));
  const options=[['auto','Auto · '+a.states[c.id]],...STATES.map(t=>[t,t[0].toUpperCase()+t.slice(1)])];
  const sel=select(options,c.overridden?c.status:'auto',val=>change(s,x=>{if(val==='auto')delete x.overrides[c.id];else {x.overrides[c.id]=val;if(val!=='remote'&&x.links)delete x.links[c.id];}}));sel.disabled=!!running;
  row.append(label,sel);attendance.append(row);
 }
 if(!a.roster.length)attendance.append(el('p','No group members found.'));
 root.append(attendance);
 root.append(btn('Clear manual overrides',()=>change(s,x=>x.overrides={}), 'sd-btn sd-secondary'));
 if(st.npcs.length&&!running)root.append(btn('Forget absent dynamic NPCs',()=>change(s,x=>{const absent=new Set(a.roster.filter(c=>c.virtual&&c.status==='absent').map(c=>c.id));x.npcs=x.npcs.filter(c=>!absent.has(c.id));for(const id of absent){delete x.attendance[id];delete x.overrides[id];}}),'sd-btn sd-secondary'));
 const queueTitle=title('Response queue');root.append(queueTitle);
 // When Review opens the panel, bring the queue into view once instead of leaving the panel at the top.
 if(reviewFocus&&previewResolver){reviewFocus=false;requestAnimationFrame(()=>queueTitle.scrollIntoView?.({block:'start',behavior:'smooth'}));}
 const stateLine=el('div',v.phase,'sd-status');stateLine.setAttribute('role','status');stateLine.setAttribute('aria-live','polite');root.append(stateLine);
 if(v.reason)root.append(el('p',v.reason,'sd-note'));
 if(v.error)root.append(el('div',v.error,'sd-warning'));
 const queue=el('div',undefined,'sd-queue');
 for(const id of v.completed){const c=a.roster.find(c=>c.id===id);queue.append(el('div','✓ '+(c?.name??id)+' · sent','sd-queue-row sd-done'));}
 for(let i=0;i<v.queue.length;i++){
  const id=v.queue[i],c=a.roster.find(c=>c.id===id);const row=el('div',undefined,'sd-queue-row');
  row.append(el('span',(i+1)+'. '+(c?.name??id)));
  if(previewResolver&&running){row.append(btn('↑',()=>{if(i>0){[v.queue[i-1],v.queue[i]]=[v.queue[i],v.queue[i-1]];render();}},'sd-mini'),btn('↓',()=>{if(i<v.queue.length-1){[v.queue[i+1],v.queue[i]]=[v.queue[i],v.queue[i+1]];render();}},'sd-mini'),btn('Remove',()=>{v.queue.splice(i,1);render();},'sd-mini'));}
  queue.append(row);
 }
 if(!v.queue.length&&!v.completed.length)queue.append(el('p','No speakers queued.','sd-note'));
 root.append(queue);
 if(previewResolver&&running){
  const add=select([['','Add eligible speaker'],...eligible(a.roster).filter(c=>v.eligibleIds?.includes(c.id)&&!v.queue.includes(c.id)).map(c=>[c.id,c.name])],'',id=>{if(id&&!v.queue.includes(id)&&v.queue.length<v.ceiling){v.queue.push(id);render();}});root.append(add);
 }
 const foot=el('div',undefined,'sd-footer');
 if(previewResolver&&running){foot.append(btn('Run selected speakers',()=>{const resolve=previewResolver;previewResolver=null;resolve(true);render();},'sd-btn sd-primary'),btn('Cancel',cancel));}
 else if(running)foot.append(btn('Stop after current reply',cancel,'sd-btn sd-secondary'));
 else if(pending)foot.append(btn('Continue queue',continueQueue,'sd-btn sd-primary'),btn('Stop queue',stopPaused));
 else{const runBtn=btn('Plan last user message',manualRun,'sd-btn sd-primary');runBtn.disabled=!!blocked;foot.append(runBtn);}
 root.append(foot);
 if(!running&&!blocked&&latestUser(s.chat)>=0){
  const userIndex=latestUser(s.chat);
  const answered=new Set(s.chat.slice(userIndex+1).filter(m=>!m.is_user&&!m.is_system).map(m=>spoke(m,a.roster)));
  const candidates=a.roster.filter(c=>!c.muted&&!answered.has(c.id)&&(!c.overridden||eligible([c]).length));
  if(candidates.length){
   root.append(title('Remote reply'),el('p','Calls and messages are automatic. Use these buttons only to request a missed reply.','sd-note'));
   const choice=select([['','Select character'],...candidates.map(c=>[c.id,c.name+' · '+c.status])],'',()=>{});
   const remote=el('div',undefined,'sd-footer');
   const go=channel=>{if(!choice.value){toast('Select a character first.');return;}panelOpen=true;runTurn(session(),userIndex,true,{id:choice.value,channel});};
   remote.append(choice,btn('Phone reply',()=>go('phone'),'sd-btn'),btn('Text reply',()=>go('message'),'sd-btn'),btn('Video reply',()=>go('video'),'sd-btn'));root.append(remote);
  }
 }

}
function latestUser(chat){for(let i=chat.length-1;i>=0;i--)if(chat[i]?.is_user&&!chat[i]?.is_system)return i;return -1;}
function manualRun(){const s=session();if(!s)return;const idx=latestUser(s.chat);if(idx<0){toast('Send a user message first.');return;}return runTurn(s,idx,true);}
async function readActiveLore(s,index){
 const world=await import('/scripts/world-info.js');
 const names=bookNames(world,s.c,s.group);
 // Include active persona lore when the local version exposes it.
 try{
  const pu=(await import('/scripts/power-user.js')).power_user;
  const persona=pu?.persona_descriptions?.[s.c.userAvatar??s.c.user_avatar];
  for(const n of [persona?.lorebook,persona?.world])if(typeof n==='string'&&n&&!names.includes(n))names.push(n);
 }catch{}
 const books=[];
 for(const name of names.slice(0,32)){
  try{
   let data;
   if(typeof world.loadWorldInfo==='function')data=await world.loadWorldInfo(name);
   else{
    if(typeof s.c.getRequestHeaders!=='function')continue;
    const response=await fetch('/api/worldinfo/get',{method:'POST',headers:{...s.c.getRequestHeaders(),'Content-Type':'application/json'},body:JSON.stringify({name})});
    if(!response.ok)continue;data=await response.json();
   }
   if(data?.entries)books.push({name,data});
  }catch(e){console.warn('[TurnFlow] Lore read failed:',name,e);}
 }
 // Read only active scoped books; never enumerate unrelated worlds.
 const scene=[s.chat[index]?.mes,...s.chat.slice(-10).map(m=>String(m.mes??'').slice(0,1600)),...s.roster.filter(c=>c.virtual&&c.status!=='absent').map(c=>c.name)].join('\n');
 return loreEntries(books,scene);
}
async function discoverNpcs(run,s,state,index){
 if(!state.loreNPCs&&!state.minorNPCs)return [];
 let lore=[];
 if(state.loreNPCs){
  try{lore=await readActiveLore(s,index);}
  catch(e){console.warn('[TurnFlow] Lore discovery unavailable',e);run.loreWarning='Active lore could not be read; minor NPCs still available.';}
 }
 checkRun(run);run.lore=lore;
 if(state.economy||state.npcs.length>=NPC_LIMIT)return [];
 const a=currentAttendance(s,state);
 const prompt=discoveryPrompt({chat:s.chat,roster:a.roster,lore,settings:state,userName:s.c.name1??'',userIndex:index});
 const raw=await s.c.generateRaw({systemPrompt:prompt.systemPrompt,prompt:prompt.prompt,responseLength:planLimit(s.c,700),trimNames:false});
 checkRun(run);
 return validateDiscovery(raw,{...prompt,roster:a.roster,lore,settings:state,userName:s.c.name1??'',prior:state.npcs});
}
async function triggerVirtual(run,live,npc,current,words,contact){
 const result=npcReplyPrompt({npc,override:headerRule(live.chat,run.userIndex,run.compactHeader),chat:live.chat,roster:current.roster,words,contact:null,userName:live.c.name1??'Player',lore:run.lore??[]});
 result.systemPrompt+=channelNote(run.links,npc.id,contact?.action,npc.status==='remote')+groupNote(settings(live).groupChat,current.roster,npc.id);
 const native=await import('/script.js');
 const add=live.c.addOneMessage??native.addOneMessage;
 const persist=native.saveChatConditional??live.c.saveMetadata;
 if(typeof add!=='function'||typeof persist!=='function')throw Error('This SillyTavern version does not expose safe chat insertion/saving for cardless NPCs.');
 const before=live.chat.length;
 const raw=await live.c.generateRaw({systemPrompt:result.systemPrompt,prompt:result.prompt,responseLength:Math.max(1200,(words||250)*3+300),trimNames:false});
 checkRun(run);
 const now=session();
 if(now.chat.length!==before||busyNative())throw Error('Chat changed while the NPC was thinking. No NPC reply was inserted.');
 const earlier=recentReplies(now.chat,now.chat.length);
 const message=npcMessage(npc,tidyHeader(stripEcho(raw,earlier.slice(0,3)),earlier,run.compactHeader));
 const conflict=wrongVoice(run,message.mes,npc.name,now.roster);
 now.chat.push(message);
 const messageIndex=now.chat.length-1;
 add(message);
 // Save using the native group-aware method rather than changing card files.
 await persist();
 const events=now.c.eventTypes??now.c.event_types;
 if(events?.MESSAGE_RECEIVED)await now.c.eventSource?.emit?.(events.MESSAGE_RECEIVED,messageIndex);
 if(events?.CHARACTER_MESSAGE_RENDERED)await now.c.eventSource?.emit?.(events.CHARACTER_MESSAGE_RENDERED,messageIndex);
 return {skipped:false,conflict};
}
async function getNativeGenerator(){
 // Generate receives force_chid as the global character-array index, not a group ordinal.
 // Do not fall back to a random /trigger or to a name-based prompt.
 const mod=await import('/script.js');
 if(typeof mod.Generate!=='function')throw Error('This SillyTavern version does not expose native forced generation.');
 return mod.Generate;
}
async function getInjector(){
 const c=ctx();
 if(typeof c?.setExtensionPrompt==='function')return (...args)=>c.setExtensionPrompt(...args);
 try{const mod=await import('/script.js');if(typeof mod.setExtensionPrompt==='function')return mod.setExtensionPrompt;}catch{}
 return null;
}
function checkRun(run){if(run.cancelled||session()?.key!==run.key||latestUser(session()?.chat??[])!==run.userIndex)throw Error('Cancelled, chat changed, or a newer user message was sent.');}
async function triggerSpeaker(run,id,words){
 checkRun(run);
 const s=session();const st=settings(s),a=currentAttendance(s,st),c=a.roster.find(c=>c.id===id);
 const contact=run.contacts?.find(x=>x.id===id);
 // Attendance is reconciled from the chat right here, so a connection that has ended cannot be used.
 const canSpeak=r=>!!r&&!r.muted&&(eligible([r]).length>0||r.virtual&&run.newNpcIds?.includes(r.id)&&r.intro&&!r.overridden&&r.status==='absent');
 if(!canSpeak(c))return {skipped:true};
 const err=guard(s);if(err)throw Error(err);
 await waitIdle(run);
 checkRun(run);
 checkRun(run);
 const live=session();const current=syncAttendance(live,run);
 const selected=current.roster.find(x=>x.id===id);
 if(!canSpeak(selected))return {skipped:true};
 if(guard(live))throw Error(guard(live));
 // Do not submit the user's new draft as part of a forced reply.
 if(hasDraft())throw Error('A new draft is in the composer. Send or clear it before running the queue.');
 if(selected.virtual){
  if(selected.intro&&selected.status==='absent'&&run.newNpcIds?.includes(selected.id))selected.status='entering';
  const result=await triggerVirtual(run,live,selected,current,words,contact);
  if(!result.skipped&&selected.intro){const after=session();if(after?.key===run.key){const st=settings(after);const stored=st.npcs.find(x=>x.id===selected.id);if(stored){stored.intro=false;save(after,st);}}}
  return result;
 }
 const generate=await getNativeGenerator();const inject=await getInjector();checkRun(run);
 const target=resolveSpeakerTarget(live.group,live.c.characters,id);
 const before=live.chat.length;
 console.debug('[TurnFlow] Forced card:',target.name,'characterId:',target.characterId,'avatar:',target.id);
 // The card itself owns identity. Do not force a different name in the model prompt.
 if(run.compactHeader&&!inject)throw Error('SillyTavern cannot inject a cast header on this build. Turn off Inject compact cast header to use your preset.');
 const note=inject?ONE_VOICE+(words>0?' '+lengthRule(words):'')+' No routing tags or speaker labels. Current attendance: '+current.roster.map(x=>x.name+' = '+x.status+(x.texting?' (in the group chat)':'')).join('; ')+'. This attendance is scene data, not a request to make those characters speak. If remote, participate only via the active remote channel. '+channelNote(run.links,id,contact?.action,selected.status==='remote')+groupNote(settings(live).groupChat,current.roster,id)+' '+headerRule(live.chat,run.userIndex,run.compactHeader):'';
 inject?.(INJECTION,note,1,0,false,0);
 try{
  // A blank reply means the model had nothing to say as this character (or ran out of response length).
  // It is removed and the speaker skipped. No retry: forcing a second try produced replies in another
  // character's voice and costs a request.
  for(let attempt=0;attempt<1;attempt++){
  await generate('normal',{force_chid:target.characterId,automatic_trigger:true});
  const deadline=Date.now()+120000;let blankSince=0,blank=false;
  while(Date.now()<deadline){
   checkRun(run);
   const now=session();
   const fresh=now.chat.slice(before).filter(m=>!m.is_user&&!m.is_system);
   const messages=fresh.filter(m=>prose(m.mes).trim());
   if(!messages.length&&fresh.length&&!busyNative()){
    blankSince||=Date.now();
    if(Date.now()-blankSince>1500){blank=true;break;}
   }
   if(messages.length&&!busyNative()){
    if(messages.length!==1)throw Error('Unexpected multiple replies. Queue stopped; check native Auto-mode or other directors.');
    if(!speakerMatches(messages[0],target))throw Error('SillyTavern generated under '+String(messages[0].name??'unknown')+' instead of '+target.name+' (card ID '+target.characterId+'). Queue stopped. Remove the incorrect reply manually before retrying; verify other directors are disabled.');
    if(/^\s*\[character\s*=|\[parameters\]/im.test(String(messages[0].mes)))throw Error('Legacy Vocalia tags detected. Disable Vocalia and use the included ordinary-dialogue preset.');
    await cleanEcho(now,now.chat.indexOf(messages[0]),run.compactHeader);
    return {skipped:false,conflict:wrongVoice(run,messages[0].mes,target.name,now.roster)};
   }
   await sleep(200);
  }
  if(!blank)throw Error('Timed out waiting for '+c.name+'; queue stopped to avoid duplicate replies.');
  const now=session(),thought=now.chat.slice(before).some(m=>m.extra?.reasoning);
  const why=target.name+' returned an empty reply'+(thought?' after reasoning. The reasoning likely used the whole response length; raise Max Response Length (tokens) in the preset':'');
  if(typeof now.c.deleteLastMessage!=='function')throw Error(why+'. Queue stopped.');
  while(session().chat.length>before)await session().c.deleteLastMessage();
  run.warning=[run.warning,why+' and was skipped.'].filter(Boolean).join(' ');
  return {skipped:true};
  }
 }finally{if(inject)inject(INJECTION,'',1,0,false,0);}
}
function recentReplies(chat,end){
 const out=[];
 for(let i=end-1;i>=0;i--){if(chat[i]?.is_user)break;if(!chat[i]?.is_system)out.push(String(chat[i]?.mes??''));}
 return out;
}
// Warn when a reply speaks for someone else. The text is left alone; true means the whole reply is in another
// character's voice, and the queue pauses so later replies do not build on it.
function wrongVoice(run,text,name,roster){
 const found=voiceCheck(text,name,roster.map(c=>c.name));
 if(found==='none')return false;
 const note=found==='wrong'?name+' seems to have replied as someone else, so it does not count as their turn. Delete or swipe that reply, then press Continue queue.':name+"'s reply may include another character's dialogue.";
 run.warning=[run.warning,note].filter(Boolean).join(' ');
 return found==='wrong';
}
// Remove lines a model pasted from the previous speakers into the start of a reply, and a repeated header.
async function cleanEcho(s,index,compact){
 const msg=s.chat[index];if(!msg)return;
 const earlier=recentReplies(s.chat,index);
 const fixed=tidyHeader(stripEcho(msg.mes,earlier.slice(0,3)),earlier,compact);
 if(fixed===msg.mes)return;
 msg.mes=fixed;
 if(Array.isArray(msg.swipes)&&Number.isInteger(msg.swipe_id))msg.swipes[msg.swipe_id]=fixed;
 try{
  if(typeof s.c.updateMessageBlock==='function')s.c.updateMessageBlock(index,msg);
  await (s.c.saveChat??s.c.saveChatConditional)?.();
 }catch(e){console.warn('[TurnFlow] Could not save cleaned reply:',e);}
}
const MAX_CHECKS=3;
// pressed: the user pressed Run last turn. Only that makes the characters carry on.
async function runTurn(s,index,manual=false,forced=null,resume=null,pressed=manual){
 if(activeRun){toast('A director turn is already running.');return;}
 const st=settings(s);if(!manual&&!st.enabled)return;
 const invalid=guard(s);if(invalid){toast(invalid);view={chatKey:s.key,phase:'Setup required',queue:[],completed:[],reason:'',error:invalid};render();return;}
 if(!s.chat[index]?.is_user)return;
 // Do not silently append duplicate turns when the user has already received replies.
 const answered=s.chat.slice(index+1).filter(m=>!m.is_user&&!m.is_system&&String(m.mes??'').trim());
 if(answered.length&&!manual)return;
 const run={compactHeader:st.compactHeader!==false,key:s.key,userIndex:index,cancelled:false,contacts:[],limit:forced?0:Number(st.pauseAfter)||0,sent:0,checks:0,seen:index+1,returned:new Set()};activeRun=run;
 const dateOf=(chat,i)=>String(chat[i]?.send_date??'');
 // Continuing plans again only when the user has written since the last plan.
 const asked=resume?.asked??resume?.origin;
 let replanned=!resume||index>asked||index===asked&&dateOf(s.chat,index)!==(resume.askedDate??resume.date);
 view={chatKey:s.key,phase:resume?(replanned?'Updating queue…':'Continuing queue…'):'Planning speakers…',queue:[],completed:[],reason:'',error:''};
 // A new plan replaces a paused queue. A single Remote reply leaves it alone.
 if(!forced&&!resume)dropPending(s.key);
 render();
 const firstMessage=()=>replanned?index:resume.origin;
 // Keep everything still planned, with what is needed to go on without planning again.
 function hold(){
  const now=session();if(forced||now?.key!==run.key)return;
  const cur=settings(now),origin=firstMessage(),counts=replyCounts(now.chat,origin,now.roster);
  // A reply that landed just before the interruption counts, so that speaker is not asked twice.
  if(run.writing)counts[run.writing.id]=run.writing.count;
  cur.pending={origin,date:dateOf(now.chat,origin),asked:replanned?index:asked,askedDate:replanned?dateOf(now.chat,index):resume.askedDate??resume.date,earlier:[...earlier],reacted:run.checks,checked:run.seen,returned:[...run.returned],counts,queue:[...new Set([...(run.conflict?[run.conflict]:[]),...view.queue])],
   done:[...new Set([...already,...view.completed])].filter(id=>id!==run.conflict),contacts:run.contacts,newNpcIds:run.newNpcIds??[]};
  save(now,cur);run.held=true;
 }
 // already: replied to the current message. earlier: replied to the messages before it while this queue was paused.
 let already=new Set(),earlier=new Set(resume?.earlier);
 try{
  await sleep(250);await waitIdle(run);checkRun(run);
  let live=session();let state=settings(live);let a=currentAttendance(live,state);
  // Persist links ended by a newer user or preset header before planning.
  state.links=a.links;state.ended=a.ended;
  already=new Set(answered.map(m=>spoke(m,live.roster)).filter(Boolean));
  let words,allowReactions;
  run.newNpcIds=resume?.newNpcIds??[];
  planning:if(replanned){
  const waiting=resume?applySent(index):[],spoken=new Set([...earlier,...(resume?.done??[])].filter(id=>!waiting.includes(id)));
  // Run last turn: the characters carry on. Anyone may answer a reply that came after their own.
  let order=null;
  const carryOn=pressed&&!forced&&!resume&&already.size>0;
  const back=!carryOn?[]:mayReturn({chat:live.chat,since:index+1,start:index+1,roster:a.roster,who:m=>spoke(m,live.roster),any:true});
  const isBack=id=>back.some(c=>c.id===id);
  if(already.size)run.seen=live.chat.length;// this plan already covers the replies so far
  const room=state.max>0?Math.max(0,state.max-already.size):Infinity;
  const max=forced?1:state.max>0?room+back.length:0;
  const cap=back.length?0:max;// with possible returners, places are counted after their quotes are checked
  if(!forced&&state.max>0&&!max){update('Waiting for you',{reason:'Speaker ceiling already reached. Use Remote reply for an extra reply.'});return;}
  function remember(found){
   if(!found.length)return;
   state.npcs=[...state.npcs,...found].slice(0,NPC_LIMIT);
   state.attendance={...a.states,...Object.fromEntries(found.map(c=>[c.id,c.status]))};
   state.header=a.header?.signature??'';save(live,state);
   run.newNpcIds=[...run.newNpcIds,...found.map(c=>c.id)];
   live=session();state=settings(live);a=currentAttendance(live,state);
  }
  const discovery=!forced&&(state.loreNPCs||state.minorNPCs);
  if(discovery){
   update(state.economy?'Reading scene…':'Discovering scene NPCs…');
   try{
    const found=await discoverNpcs(run,live,state,index);
    checkRun(run);remember(found);
   }catch(e){checkRun(run);run.loreWarning='NPC discovery unavailable: '+String(e.message??e);}
  }
  let list,initial,group=state.groupChat??null;
  function prepare(){
   list=a.roster.filter(c=>!already.has(c.id)||isBack(c.id));
   const fresh=list.filter(c=>!already.has(c.id));
   const explicit=forced?[forced]:room?direct(live.chat[index]?.mes,fresh):[];
   run.contacts=explicit.filter(x=>fresh.some(c=>c.id===x.id&&!c.muted&&(!c.overridden||eligible([c]).length)));
   initial=prioritizeContacts({queue:[],states:a.states,reason:''},list,a.states,state.overrides,run.contacts,max);
  }
  prepare();
  if(!list.length&&!(state.economy&&discovery&&state.npcs.length<NPC_LIMIT)){update('Waiting for you',{reason:'Every available participant has already replied.'});return;}
  let plan;
  function connect(raw,proposed){
   const result=route({raw,chat:live.chat,index,roster:list,state,plan:proposed,explicit:run.contacts,forced});
   run.links=result.links;run.contacts=result.contacts;run.ended=result.ended;
   const next=prioritizeContacts(proposed,list,proposed.states,state.overrides,result.contacts,cap);
   // Calls and texts the waiting speakers had not answered yet.
   run.contacts=[...run.contacts,...(resume?.contacts??[]).filter(x=>waiting.includes(x.id)&&run.links[x.id]&&!run.contacts.some(y=>y.id===x.id))];
   return next;
  }
  if(forced){
   if(!initial.queue.length){update('Waiting for you',{reason:'Selected card is muted, unavailable, or already replied.'});return;}
   plan=connect("",initial);
  }else{
   const opts={roster:effective(list,initial.states,state.overrides),chat:live.chat,header:a.header,max,lastUserIndex:index,overrides:state.overrides,participation:state.participation,lore:run.lore??[],allRoster:a.roster,carryOn};
   let prompt=withChannels(state.economy?combinedPlan(opts,state,live.c.name1??''):makePrompt(opts),state);
   if(resume){
    const people=ids=>ids.map(id=>opts.roster.find(c=>c.id===id)).filter(Boolean);
    prompt=withPaused(prompt,eligible(people(waiting)),people([...spoken]));
   }
   update(resume?'Updating queue…':state.economy&&discovery?'Planning speakers and NPCs…':'Planning speakers…');
   try{
    const raw=await requestPlan(live.c,live.key,state,prompt,state.economy&&discovery?1100:700);
    checkRun(run);
    if(state.economy&&discovery){
     // Validate the plan before changing saved cast data.
     parsePlan(raw,list,initial.states,state.overrides,max,prompt.evidenceText);
     try{remember(prompt.discover(raw));prepare();}
     catch(e){run.loreWarning='NPC discovery skipped: '+String(e.message??e);}
    }
    group=groupFrom(raw,{current:group,roster:a.roster,chat:live.chat,lore:run.lore??[],index});
    list=withTexting(list,group);
    // Recipients of a group text are members, not separate private contacts who must each answer.
    const grouped=x=>x.channel==='message'&&!state.links?.[x.id]&&group?.members.includes(x.id);
    for(const x of run.contacts)if(grouped(x))initial.states[x.id]=a.states[x.id];
    run.contacts=run.contacts.filter(x=>!grouped(x));
    const proposed=parsePlan(raw,list,initial.states,state.overrides,resume?0:cap,prompt.evidenceText);
    if(resume)proposed.queue=withoutRepeats(raw,proposed.queue,list,spoken,written());
    plan=connect(raw,proposed);
    if(carryOn)order=carryOnOrder(raw,plan.queue,list);
   }catch(e){
    checkRun(run);
    // The waiting queue is still good without a new plan. The next Continue tries again.
    if(resume){replanned=false;run.loreWarning='Queue kept as it was: '+String(e.message??e);break planning;}
    if(!initial.queue.length)throw e;
    plan=connect('',{...initial,reason:'Direct reply only. '+String(e.message??e)});
   }
  }
  if(carryOn){
   // Whoever is being spoken to goes first. Attendance, mute and the speaker limit still decide who can.
   const ready=new Set(eligible(effective(list,plan.states,state.overrides)).map(c=>c.id));
   if(order)plan.queue=order.filter(id=>ready.has(id)||plan.queue.includes(id));
   let left=room;
   plan.queue=plan.queue.filter(id=>already.has(id)?isBack(id):left-->0);
   const next=plan.queue.length?null:previousSpeaker(live.chat,m=>spoke(m,live.roster),new Set([...ready].filter(id=>isBack(id)||room>0&&!already.has(id))));
   if(next)plan.queue=[next];
   for(const id of plan.queue)if(already.has(id))run.returned.add(id);
  }
  const previousLinks=state.links??{},previousAttendance=state.attendance,previousEnded=state.ended,previousGroup=state.groupChat;
  state.groupChat=group;
  state.links=run.links;state.ended=run.ended??state.ended;
  state.attendance={...a.states,...plan.states};state.header=a.header?.signature??'';save(live,state);
  update('Plan ready',{queue:[...plan.queue],reason:[plan.reason,run.loreWarning].filter(Boolean).join(' '),eligibleIds:eligible(effective(list,plan.states,state.overrides)).map(c=>c.id),ceiling:max||list.length});
  allowReactions=followUps();
  if(!view.queue.length&&state.mode!=='review'&&!(allowReactions&&already.size)){update('Waiting for you',{reason:view.reason||'Nobody needs to speak.'});return;}
  if(state.mode==='review'&&!forced){
   panelOpen=true;reviewFocus=true;update('Review the speaker queue');
   const proceed=await new Promise(resolve=>{previewResolver=resolve;render();});
   if(!proceed){
    state.links=previousLinks;state.attendance=previousAttendance;state.ended=previousEnded;state.groupChat=previousGroup;save(live,state);
    throw Error('Cancelled.');
   }
  }
  for(const contact of run.contacts){
   if(contact.action==='initiate'&&!view.queue.includes(contact.id)){
    delete run.links[contact.id];state.attendance[contact.id]=a.states[contact.id];save(live,state);
   }
  }
  const firstCount=view.queue.length;
  const reserve=allowReactions&&!state.economy?Math.min(2,Math.max(0,reactionCandidates(effective(list,plan.states,state.overrides),new Set(),max).limit-firstCount)):0;
  words=replyTarget(state,firstCount+already.size+reserve);
  if(resume)earlier=spoken;
  }
  if(!replanned){already=new Set(resume.done);words=replyTarget(state,resume.done.length+resume.queue.length);run.checks=Number(resume.reacted)||0;run.seen=resume.checked??(run.checks?live.chat.length:index+1);run.returned=new Set(resume.returned);allowReactions=await pickUp();}
  run.planned=true;
  function written(){return live.chat.slice(asked).filter((m,i)=>m.is_user&&!m.is_system&&(i>0||asked===index)).map(m=>String(m.mes??'')).join('\n');}
  function followUps(){return !forced&&state.mode==='auto'&&state.participation!=='reserved'&&state.reactionCheck;}
  // Calls and hang-ups in messages written during the pause, up to a given message. Returns who is waiting:
  // someone just called or texted goes first, and joins only if the speaker limit has room.
  function applySent(end){
   const scene={states:{...a.states},queue:[...resume.queue],updates:[]},called=[];
   for(let i=asked+1;i<end;i++){
    if(!live.chat[i]?.is_user||live.chat[i].is_system)continue;
    const list=effective(live.roster,scene.states,state.overrides);
    const r=route({chat:live.chat,index:i,roster:list,state,plan:scene,explicit:direct(live.chat[i].mes,list)});
    state.links=r.links;state.ended=r.ended;called.push(...r.contacts);
   }
   state.attendance=scene.states;state.header=a.header?.signature??'';save(live,state);
   a=currentAttendance(live,state);state.links=a.links;state.ended=a.ended;
   run.links=state.links;run.contacts=[...called,...resume.contacts].filter((x,i,all)=>run.links[x.id]&&all.findIndex(y=>y.id===x.id)===i);
   const since=new Set(live.chat.slice(index+1).map(m=>spoke(m,live.roster)));
   const fits=id=>scene.queue.includes(id)||!state.max||resume.done.length+scene.queue.length<state.max;
   const first=[...new Set(called.map(x=>x.id))].filter(id=>run.links[id]&&!since.has(id)&&fits(id));
   return [...new Set([...first,...scene.queue])];
  }
  // Continue a paused queue without a planning request.
  async function pickUp(){
   if(state.loreNPCs&&!run.lore)try{run.lore=await readActiveLore(live,index);checkRun(run);}catch(e){checkRun(run);console.warn('[TurnFlow] Lore not refreshed:',e);}
   const queue=applySent(live.chat.length);
   update('Continuing queue…',{queue,completed:[...already].filter(id=>!queue.includes(id)),reason:run.loreWarning??''});
   return followUps();
  }
  async function drainQueue(targetWords){
   while(view.queue.length){
    checkRun(run);
    if(run.limit>0&&run.sent>=run.limit){run.paused=true;return;}
    if(run.limit>0&&hasDraft()){run.paused=run.draft=true;return;}
    const id=view.queue[0];const c=session().roster.find(c=>c.id===id);
    update('Generating '+(c?.name??id)+'…');
    const current=session();run.writing={id,count:replyCounts(current.chat,firstMessage(),current.roster)[id]??0};
    const result=await triggerSpeaker(run,id,targetWords);
    run.writing=null;view.queue.shift();
    if(result.conflict){run.paused=true;run.conflict=id;return;}// not a turn by this character
    if(!result.skipped){view.completed.push(id);run.sent++;}
    if(!result.skipped){
     const now=session();
     const gone=endedBy(now.chat.at(-1)?.mes,id,run.links,now.roster);
     if(gone.length){
      const st=settings(now);
      for(const x of gone){delete run.links[x];if(!st.overrides[x]){st.attendance[x]='absent';}(st.ended??={})[x]=now.chat.length-1;}
      st.links=run.links;
      st.header=latestHeader(now.chat)?.signature??'';save(now,st);
     }
    }
    render();
    await sleep(150);
   }
  }
  // The rest of the queue waits for the user: after the chosen number of replies, or a reply in the wrong voice.
  function pause(){
   hold();
   if(!run.conflict){
    const note=run.draft?'Paused because there is text in the message box. Send it, or clear it and press Continue queue.':'';
    update('Paused',{reason:[note,view.reason,run.warning].filter(Boolean).join(' ')});
    if(note&&!run.sent&&!panelOpen)toast(note);
    return;
   }
   const left=view.queue.map(id=>session()?.roster.find(c=>c.id===id)?.name??id);
   const reason=[run.warning,left.length?'Not generated: '+left.join(', ')+'.':''].filter(Boolean).join(' ');
   update('Paused: check the last reply',{reason});
   if(!panelOpen)toast(reason);
  }
  await drainQueue(words);
  if(run.paused){pause();return;}
  // One check after the queue. Up to two more, only if a new reply names someone, so characters can answer each other
  // without looping. Each person returns at most once per run.
  while(allowReactions&&run.checks<MAX_CHECKS&&(view.completed.length||already.size)){
   const again=run.checks>0;let queued=false;
   checkRun(run);
   const now=session(),current=settings(now),attendance=currentAttendance(now,current);
   const repliedMessages=now.chat.slice(index+1).filter(m=>!m.is_user&&!m.is_system&&String(m.mes??'').trim());
   const doneIds=new Set([...already,...view.completed,...repliedMessages.map(m=>spoke(m,now.roster)).filter(Boolean)]);
   const newest=now.chat.slice(Math.max(index+1,run.seen)).filter(m=>!m.is_user&&!m.is_system&&String(m.mes??'').trim());
   // Absent people the replies name may have just come in. The model reads that in this same check.
   const maybe=namedAbsent(repliedMessages.map(m=>prose(m.mes)),attendance.roster.filter(c=>!doneIds.has(c.id)&&!earlier.has(c.id)));
   const isNew=id=>maybe.some(x=>x.id===id);
   const candidates=reactionCandidates(attendance.roster.filter(c=>!earlier.has(c.id)).map(c=>isNew(c.id)?{...c,status:'entering'}:c),doneIds,state.max);
   const back=mayReturn({chat:now.chat,since:Math.max(index+1,run.seen),start:0,roster:attendance.roster.filter(c=>doneIds.has(c.id)||earlier.has(c.id)),who:m=>spoke(m,now.roster),named:again||state.economy,skip:run.returned});
   const open=again?newest.length>0&&candidates.limit>0&&needsReaction(newest,candidates.roster,attendance.roster):repliedMessages.length&&candidates.limit>0&&(!state.economy||Object.values(run.links).some(x=>x.shared&&x.channel!=='message'&&doneIds.has(x.id))||needsReaction(repliedMessages,candidates.roster,attendance.roster));
   if(open||back.length){
    run.checks++;run.seen=now.chat.length;// kept when the speakers are paused
    update('Checking spontaneous reactions…');
    try{
     const reaction=makeReactionPrompt({maybe:maybe.map(x=>({...attendance.roster.find(c=>c.id===x.id),excerpt:x.excerpt})),roster:candidates.roster.filter(c=>!isNew(c.id)),allRoster:attendance.roster,chat:state.economy?compactChat(now.chat):now.chat,lastUserIndex:index,max:candidates.limit,participation:state.participation,lore:run.lore??[],back});
     reaction.systemPrompt+=channelNote(run.links,null);
     // Who is in the group chat can change in a reply too. The same check reads it.
     const chatting=!!current.groupChat||maybe.length>0;
     if(chatting)reaction.systemPrompt+=groupRule(current.groupChat);
     const raw=await requestPlan(now.c,now.key,state,reaction,450);
     checkRun(run);
     const group=chatting?groupFrom(raw,{current:current.groupChat??null,roster:attendance.roster,chat:now.chat,lore:run.lore??[],index}):null;
     const people=chatting?withTexting(attendance.roster,group):attendance.roster;
     if(chatting&&JSON.stringify(group?.members)!==JSON.stringify(current.groupChat?.members)){const st=settings(now);st.groupChat=group;save(now,st);}
     const extra=parsePlan(raw,people,attendance.states,current.overrides,0,reaction.evidenceText);
     // Save what the replies changed: arrivals, departures, reveals. Nobody who already spoke is selected.
     if(extra.updates.length){
      syncAttendance(now,run);const st=settings(now),at=now.chat.length-1;
      for(const {id,status} of extra.updates){
       st.attendance[id]=status;
       if(status==='remote')delete st.ended?.[id];
       else if(st.links?.[id]){delete st.links[id];(st.ended??={})[id]=at;}
      }
      run.links=st.links;save(now,st);
     }
     const joined=reactionCandidates(people.filter(c=>c.texting&&!earlier.has(c.id)),doneIds,state.max);
     const eligibleIds=new Set([...candidates.roster,...joined.roster].map(c=>c.id));
     const returners=back.length?returnersIn(raw,back,attendance.roster):new Set();
     let left=Math.max(candidates.limit,joined.limit);
     const queue=extra.queue.filter(id=>returners.has(id)||eligibleIds.has(id)&&!doneIds.has(id)&&left-->0);
     for(const id of queue)if(returners.has(id))run.returned.add(id);
     if(queue.length){
      queued=true;
      update('Reaction queue ready',{queue});
      const spokenWords=repliedMessages.reduce((n,m)=>n+String(m.mes??'').replace(/^\s*\[[^\]]*\]\s*/,'').trim().split(/\s+/).filter(Boolean).length,0);
      const nextWords=replyTarget(state,queue.length,spokenWords);
      await drainQueue(nextWords);
      if(run.paused){pause();return;}
     }else update('Reactions checked');
    }catch(e){
     checkRun(run);
     // Failed planning is non-fatal after successful initial replies. Generation errors still stop.
     if(view.queue.length)throw e;
     update('Reaction check unavailable',{reason:[view.reason,'Follow-up check failed: '+String(e.message??e)].filter(Boolean).join(' ')});
    }
   }
   if(!queued)break;
  }
  update('Waiting for you',run.warning?{reason:[view.reason,run.warning].filter(Boolean).join(' ')}:{});
 }catch(e){
  // With pausing on, an interruption keeps the remaining speakers. Stop queue discards them.
  if(!run.cancelled&&(run.limit>0||resume)){
   if(!run.planned)run.held=!!resume;
   else if(view.queue.length)hold();
  }
  const wrote=run.held&&latestUser(session()?.chat??[])!==index;// the user simply sent a message
  // A queue that pauses because of an error always says so, or it looks like a normal pause.
  if((manual||run.held)&&!panelOpen&&!run.cancelled&&!wrote&&session()?.key===s.key)toast(run.held?'Queue paused. '+String(e.message??e).slice(0,200):'Turn stopped. Open TurnFlow for details.');
  update(run.cancelled?'Stopped':run.held?'Paused':'Stopped — check error',{error:run.cancelled||wrote?'':String(e.message??e)});
 }
 finally{
  // Run last turn that ends without a reply says so, instead of seeming to do nothing.
  if(pressed&&!forced&&!resume&&already.size&&!view.completed.length&&!view.error&&!run.held&&!run.cancelled&&session()?.key===run.key)toast(view.reason||'Nobody else in the scene can continue this conversation. Send a message to go on.');
  if(!forced&&!run.held)dropPending(run.key);previewResolver=null;activeRun=null;render();if(run.next&&session()?.key===run.key)runSent();}
}
// Answer the latest message. If a queue is paused, the message updates it and its replies start from zero.
function runSent(){const s=session();return runTurn(s,latestUser(s.chat),true,null,pendingOf(s,settings(s)),false);}
function onSent(id){
 const s=session();if(!s)return;
 const st=settings(s);if(!st.enabled)return;
 const i=(typeof id==='number'||typeof id==='string')&&Number.isInteger(Number(id))?Number(id):latestUser(s.chat);if(i<0||!s.chat[i]?.is_user)return;
 const signature=s.key+'|'+i+'|'+String(s.chat[i]?.send_date??'')+'|'+String(s.chat[i]?.mes??'');
 if(lastEvent===signature)return;lastEvent=signature;
 // A message sent while a queue with a pause limit is running is answered as soon as that run has stopped.
 if(activeRun?.limit>0){activeRun.next=true;return;}
 // Never block ST's message-sent event while planning or generating.
 setTimeout(()=>{
  const now=session();if(now?.key!==s.key)return;
  if(pendingOf(now,settings(now)))runSent();else runTurn(now,i);
 },100);
}
function onChat(){if(activeRun&&session()?.key!==activeRun.key){activeRun.cancelled=true;previewResolver?.(false);previewResolver=null;}render();}
function mount(){
 if(attached)return true;const c=ctx(),form=document.querySelector('#send_form');
 if(!c?.eventSource||!form)return false;
 const events=c.eventTypes??c.event_types;if(!events?.MESSAGE_SENT)return false;
 root=el('section',undefined,'sd-panel');root.id='turnflow-panel';root.hidden=true;root.setAttribute('aria-label','TurnFlow settings');
 bar=el('div',undefined,'sd-bar');bar.id='turnflow-bar';form.before(bar);document.body.append(root);
 if(typeof root.showPopover==='function')root.setAttribute('popover','manual');
 root.setAttribute('role','dialog');
 window.addEventListener('resize',fitPanel);
 window.visualViewport?.addEventListener('resize',fitPanel);
 window.visualViewport?.addEventListener('scroll',fitPanel);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panelOpen){panelOpen=false;render();}});
 
 const settingsParent=document.querySelector('#extensions_settings2')??document.querySelector('#extensions_settings');
 if(settingsParent)settingsParent.append(btn('Open TurnFlow',()=>{panelOpen=true;render();},'menu_button'));
 c.eventSource.on(events.MESSAGE_SENT,onSent);
 if(events.USER_MESSAGE_RENDERED)c.eventSource.on(events.USER_MESSAGE_RENDERED,onSent);
 if(events.CHAT_CHANGED)c.eventSource.on(events.CHAT_CHANGED,onChat);
 if(events.MESSAGE_RECEIVED)c.eventSource.on(events.MESSAGE_RECEIVED,()=>setTimeout(render,100));
 if(events.MESSAGE_EDITED)c.eventSource.on(events.MESSAGE_EDITED,()=>setTimeout(render,100));
 if(events.MESSAGE_DELETED)c.eventSource.on(events.MESSAGE_DELETED,()=>setTimeout(render,100));
 attached=true;render();return true;
}
function init(){if(mount())return;const observer=new MutationObserver(()=>{if(mount())observer.disconnect();});observer.observe(document.body,{childList:true,subtree:true});setTimeout(()=>observer.disconnect(),30000);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
