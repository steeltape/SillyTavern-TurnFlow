import {direct,withChannels,route,channelNote,endedBy,reconcile} from './channels.mjs';
import {prose,tidyHeader,combinedPlan,headerRule,needsReaction,compactChat,plannerId,profiles,profileKey,requestPlan,testPlanner} from './economy.mjs';
import {ONE_VOICE,stripEcho,lengthRule,replyTarget,STATES,DEFAULTS,norm,rosterFrom,latestHeader,readAttendance,effective,eligible,makePrompt,parsePlan,resolveSpeakerTarget,speakerMatches,prioritizeContacts,reactionCandidates,makeReactionPrompt} from './core.mjs';
import {NPC_LIMIT,bookNames,loreEntries,mergeRoster,discoveryPrompt,validateDiscovery,npcReplyPrompt,npcMessage,answeredId} from './npc.mjs';
import {keepOwnVoice} from './voice.mjs';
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
 return {...base,roster:mergeRoster(rosterFrom(group,c.characters),st.npcs,st)};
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
 // Attendance tracking is independent of the optional header injection: preset headers count too.
 const r=reconcile({chat:s.chat,header,states,links:st.links,ended:st.ended,overrides:st.overrides,roster:s.roster});
 return {header,states:r.states,links:r.links,ended:r.ended,roster:effective(s.roster,r.states,st.overrides),changed};
}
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
 if(activeRun){activeRun.cancelled=true;previewResolver?.(false);previewResolver=null;update('Stopping after current request');}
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
 const v=view.chatKey===s.key?view:{phase:'Ready',queue:[],completed:[],reason:'',error:''};
 const running=activeRun?.key===s.key;
 bar.replaceChildren();
 const open=btn('TurnFlow',()=>{panelOpen=!panelOpen;render();},'sd-bar-title');open.setAttribute('aria-expanded',String(panelOpen));
 const lastIdx=latestUser(s.chat);const replied=lastIdx<0?0:new Set(s.chat.slice(lastIdx+1).filter(m=>!m.is_user&&!m.is_system&&String(m.mes??'').trim()).map(m=>answeredId(m,a.roster)||m.name).filter(Boolean)).size;
 const status=el('span',running?v.phase:st.enabled?'On · '+eligible(a.roster).length+' eligible'+(replied?' · '+replied+' replied':''):'Off','sd-bar-status');
 bar.append(open,status,btn(running?'Stop queue':'Run last turn',()=>running?cancel():manualRun(), 'sd-mini'));
 root.replaceChildren();
 const head=el('div',undefined,'sd-head');head.append(el('div','TurnFlow · 1.7.2','sd-heading'),btn('×',()=>{panelOpen=false;render();},'sd-close'));root.append(head);
 const sub=el('div',undefined,'sd-top');const toggle=el('input');toggle.type='checkbox';toggle.checked=st.enabled;toggle.disabled=!!running;
 toggle.addEventListener('change',()=>change(s,x=>x.enabled=toggle.checked));sub.append(field('Enable for this chat',toggle),el('span',st.enabled?'Enabled':'Paused','sd-pill '+(st.enabled?'sd-on':'')));root.append(sub);
 if(blocked){const warn=el('div',blocked+' Disable other directors and native Auto-mode before testing.','sd-warning');root.append(warn);}
 const summary=el('div',undefined,'sd-metrics');
 for(const [t,n] of [['Eligible',eligible(a.roster).length],['Total cast',a.roster.length],['Queued',v.queue.length],['Replied',replied]]){const m=el('div');m.append(el('strong',String(n)),el('small',t));summary.append(m);}
 root.append(summary,title('Turn settings'));
 const controls=el('div',undefined,'sd-controls');
 controls.append(field('Speaker limit',select([['0','All eligible'],...Array.from({length:Math.max(1,Math.min(32,a.roster.length+4))},(_,i)=>[i+1,String(i+1)])],Math.min(st.max||0,Math.max(1,Math.min(32,a.roster.length+4))),v=>change(s,x=>x.max=Number(v)))),
 field('Queue mode',select([['auto','Automatic'],['review','Review before replies']],st.mode,v=>change(s,x=>x.mode=v))),
 field('Reply length',select([[0,'Adaptive'],[35,'Brief (35)'],[65,'Medium (65)'],[120,'Detailed (120)'],[200,'Extended (200)'],[300,'Long (300)']],st.words,v=>change(s,x=>x.words=Number(v)))));
 const option=(label,key)=>{const t=el('input');t.type='checkbox';t.checked=!!st[key];t.disabled=!!running;t.addEventListener('change',()=>change(s,x=>x[key]=t.checked));return field(label,t);};
 controls.append(option('Share 260 words per round','shareBudget'),el('p',st.shareBudget?'Large groups get shorter turns. This is a soft target.':Number(st.words)===0?'Short for banter, longer for explanations or emotional scenes. Each speaker gets room to finish.':'Each speaker gets their own word target, regardless of group size.','sd-note'));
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
 root.append(title('Scene attendance'));
 const source=el('div',a.header?'Synced from latest Present / Cast status header':'No scene header yet. Unmuted members start present; set attendance below.','sd-note');root.append(source);
 const attendance=el('div',undefined,'sd-cast');
 for(const c of a.roster){
  const row=el('div',undefined,'sd-cast-row');const label=el('div',undefined,'sd-name');
  label.append(el('strong',c.name),el('small',c.muted?'Muted in group':(c.virtual?(c.source==='lore'?'Lorebook · ':'Minor NPC · '):'Card · ')+(c.overridden?'Manual override':c.status+' · automatic')));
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
 else{const runBtn=btn('Plan last user message',manualRun,'sd-btn sd-primary');runBtn.disabled=!!blocked;foot.append(runBtn);}
 root.append(foot);
 if(!running&&!blocked&&latestUser(s.chat)>=0){
  const userIndex=latestUser(s.chat);
  const answered=new Set(s.chat.slice(userIndex+1).filter(m=>!m.is_user&&!m.is_system).map(m=>answeredId(m,a.roster)));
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
 const raw=await s.c.generateRaw({systemPrompt:prompt.systemPrompt,prompt:prompt.prompt,responseLength:700,trimNames:false});
 checkRun(run);
 return validateDiscovery(raw,{...prompt,roster:a.roster,lore,settings:state,userName:s.c.name1??'',prior:state.npcs});
}
async function triggerVirtual(run,live,npc,current,words,contact){
 const result=npcReplyPrompt({npc,override:headerRule(live.chat,run.userIndex,run.compactHeader),chat:live.chat,roster:current.roster,words,contact:null,userName:live.c.name1??'Player',lore:run.lore??[]});
 result.systemPrompt+=channelNote(run.links,npc.id,contact?.action);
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
 const voice=ownVoice(run,tidyHeader(stripEcho(raw,earlier),earlier,run.compactHeader),npc.name,now.roster);
 const message=npcMessage(npc,voice.text);
 if(voice.removed.length)message.extra.turnflowRemoved=voice.removed;
 now.chat.push(message);
 const messageIndex=now.chat.length-1;
 add(message);
 // Save using the native group-aware method rather than changing card files.
 await persist();
 const events=now.c.eventTypes??now.c.event_types;
 if(events?.MESSAGE_RECEIVED)await now.c.eventSource?.emit?.(events.MESSAGE_RECEIVED,messageIndex);
 if(events?.CHARACTER_MESSAGE_RENDERED)await now.c.eventSource?.emit?.(events.CHARACTER_MESSAGE_RENDERED,messageIndex);
 return {skipped:false};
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
 // A contact whose connection ended earlier in this round no longer bypasses attendance.
 const canSpeak=r=>!!r&&!r.muted&&(eligible([r]).length>0||!!contact&&!!run.links?.[id]&&!r.overridden||r.virtual&&run.newNpcIds?.includes(r.id)&&r.intro&&!r.overridden&&r.status==='absent');
 if(!canSpeak(c))return {skipped:true};
 const err=guard(s);if(err)throw Error(err);
 await waitIdle(run);
 checkRun(run);
 checkRun(run);
 const live=session();const current=currentAttendance(live,settings(live));
 const selected=current.roster.find(x=>x.id===id);
 if(!canSpeak(selected))return {skipped:true};
 if(contact&&!selected.overridden){current.states[id]='remote';selected.status='remote';const st=settings(live);st.attendance=current.states;st.header=current.header?.signature??'';save(live,st);}
 if(guard(live))throw Error(guard(live));
 // Do not submit the user's new draft as part of a forced reply.
 if(document.querySelector('#send_textarea')?.value?.trim())throw Error('A new draft is in the composer. Send or clear it before running the queue.');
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
 const note=inject?'Portray only the currently active character card, {{char}}. '+ONE_VOICE+' '+lengthRule(words)+' No routing tags, speaker labels or extra character responses. Follow the active preset and character card for style and story. End after your own turn. Current attendance: '+current.roster.map(x=>x.name+' = '+x.status).join('; ')+'. This attendance is scene data, not a request to make those characters speak. If remote, participate only via the active remote channel. '+channelNote(run.links,id,contact?.action)+' '+headerRule(live.chat,run.userIndex,run.compactHeader):'';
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
    await cleanEcho(now,now.chat.indexOf(messages[0]),run.compactHeader,run);
    return {skipped:false};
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
 for(let i=end-1;i>=0&&out.length<3;i--){if(chat[i]?.is_user)break;if(!chat[i]?.is_system)out.push(String(chat[i]?.mes??''));}
 return out;
}
// Remove lines a model copied from the previous speakers into the start of a new reply.
// Remove speech written for other cast members. If nothing of the speaker's own is left, keep the reply and warn.
function ownVoice(run,text,name,roster){
 const r=keepOwnVoice(text,name,roster.map(c=>c.name).filter(n=>norm(n)!==norm(name)));
 if(!r.removed.length)return {text,removed:[]};
 if(!prose(r.text).trim()){
  run.warning=[run.warning,name+' seems to have replied as someone else. Swipe or delete that reply.'].filter(Boolean).join(' ');
  return {text,removed:[]};
 }
 return r;
}
async function cleanEcho(s,index,compact,run){
 const msg=s.chat[index];if(!msg)return;
 const earlier=recentReplies(s.chat,index);
 const voice=ownVoice(run,tidyHeader(stripEcho(msg.mes,earlier),earlier,compact),msg.name,s.roster),fixed=voice.text;
 if(fixed===msg.mes)return;
 msg.mes=fixed;
 // Kept in the chat file for recovery only. SillyTavern does not send it to the model.
 if(voice.removed.length)msg.extra={...msg.extra,turnflowRemoved:voice.removed};
 if(Array.isArray(msg.swipes)&&Number.isInteger(msg.swipe_id))msg.swipes[msg.swipe_id]=fixed;
 try{
  if(typeof s.c.updateMessageBlock==='function')s.c.updateMessageBlock(index,msg);
  await (s.c.saveChat??s.c.saveChatConditional)?.();
 }catch(e){console.warn('[TurnFlow] Could not save cleaned reply:',e);}
}
async function runTurn(s,index,manual=false,forced=null){
 if(activeRun){toast('A director turn is already running.');return;}
 const st=settings(s);if(!manual&&!st.enabled)return;
 const invalid=guard(s);if(invalid){toast(invalid);view={chatKey:s.key,phase:'Setup required',queue:[],completed:[],reason:'',error:invalid};render();return;}
 if(!s.chat[index]?.is_user)return;
 // Do not silently append duplicate turns when the user has already received replies.
 const answered=s.chat.slice(index+1).filter(m=>!m.is_user&&!m.is_system&&String(m.mes??'').trim());
 if(answered.length&&!manual)return;
 const run={compactHeader:st.compactHeader!==false,key:s.key,userIndex:index,cancelled:false,contacts:[]};activeRun=run;
 view={chatKey:s.key,phase:'Planning speakers…',queue:[],completed:[],reason:'',error:''};render();
 try{
  await sleep(250);await waitIdle(run);checkRun(run);
  let live=session();let state=settings(live);let a=currentAttendance(live,state);
  // Persist links ended by a newer user or preset header before planning.
  state.links=a.links;state.ended=a.ended;
  const already=new Set(answered.map(m=>answeredId(m,live.roster)).filter(Boolean));
  const max=forced?1:state.max>0?Math.max(0,state.max-already.size):0;
  if(!forced&&state.max>0&&!max){update('Waiting for you',{reason:'Speaker ceiling already reached. Use Remote reply for an extra reply.'});return;}
  function remember(found){
   if(!found.length)return;
   state.npcs=[...state.npcs,...found].slice(0,NPC_LIMIT);
   state.attendance={...a.states,...Object.fromEntries(found.map(c=>[c.id,c.status]))};
   state.header=a.header?.signature??'';save(live,state);
   run.newNpcIds=found.map(c=>c.id);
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
  let list,initial;
  function prepare(){
   list=a.roster.filter(c=>!already.has(c.id));
   const explicit=forced?[forced]:direct(live.chat[index]?.mes,list);
   run.contacts=explicit.filter(x=>list.some(c=>c.id===x.id&&!c.muted&&(!c.overridden||eligible([c]).length)));
   initial=prioritizeContacts({queue:[],states:a.states,reason:''},list,a.states,state.overrides,run.contacts,max);
  }
  prepare();
  if(!list.length&&!(state.economy&&discovery&&state.npcs.length<NPC_LIMIT)){update('Waiting for you',{reason:'Every available participant has already replied.'});return;}
  let plan;
  function connect(raw,proposed){
   const result=route({raw,chat:live.chat,index,roster:list,state,plan:proposed,explicit:run.contacts,forced});
   run.links=result.links;run.contacts=result.contacts;run.ended=result.ended;
   return prioritizeContacts(proposed,list,proposed.states,state.overrides,result.contacts,max);
  }
  if(forced){
   if(!initial.queue.length){update('Waiting for you',{reason:'Selected card is muted, unavailable, or already replied.'});return;}
   plan=connect("",initial);
  }else{
   const opts={roster:effective(list,initial.states,state.overrides),chat:live.chat,header:a.header,max,lastUserIndex:index,overrides:state.overrides,participation:state.participation,lore:run.lore??[],allRoster:a.roster};
   const prompt=withChannels(state.economy?combinedPlan(opts,state,live.c.name1??''):makePrompt(opts),state);
   update(state.economy&&discovery?'Planning speakers and NPCs…':'Planning speakers…');
   try{
    const raw=await requestPlan(live.c,live.key,state,prompt,state.economy&&discovery?1100:700);
    checkRun(run);
    if(state.economy&&discovery){
     // Validate the plan before changing saved cast data.
     parsePlan(raw,list,initial.states,state.overrides,max,prompt.evidenceText);
     try{remember(prompt.discover(raw));prepare();}
     catch(e){run.loreWarning='NPC discovery skipped: '+String(e.message??e);}
    }
    const proposed=parsePlan(raw,list,initial.states,state.overrides,max,prompt.evidenceText);
    plan=connect(raw,proposed);
   }catch(e){
    checkRun(run);
    if(!initial.queue.length)throw e;
    plan=connect('',{...initial,reason:'Direct reply only. '+String(e.message??e)});
   }
  }
  const previousLinks=state.links??{},previousAttendance=state.attendance,previousEnded=state.ended;
  state.links=run.links;state.ended=run.ended??state.ended;
  state.attendance={...a.states,...plan.states};state.header=a.header?.signature??'';save(live,state);
  update('Plan ready',{queue:[...plan.queue],reason:[plan.reason,run.loreWarning].filter(Boolean).join(' '),eligibleIds:eligible(effective(list,plan.states,state.overrides)).map(c=>c.id),ceiling:max||list.length});
  const allowReactions=!forced&&state.mode==='auto'&&state.participation!=='reserved'&&state.reactionCheck;
  if(!view.queue.length&&state.mode!=='review'&&!(allowReactions&&already.size)){update('Waiting for you',{reason:view.reason||'Nobody needs to speak.'});return;}
  if(state.mode==='review'&&!forced){
   panelOpen=true;reviewFocus=true;update('Review the speaker queue');
   const proceed=await new Promise(resolve=>{previewResolver=resolve;render();});
   if(!proceed){
    state.links=previousLinks;state.attendance=previousAttendance;state.ended=previousEnded;save(live,state);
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
  const words=replyTarget(state,firstCount+already.size+reserve);
  async function drainQueue(targetWords){
   while(view.queue.length){
    checkRun(run);
    const id=view.queue[0];const c=session().roster.find(c=>c.id===id);
    update('Generating '+(c?.name??id)+'…');
    const result=await triggerSpeaker(run,id,targetWords);
    view.queue.shift();
    if(!result.skipped){
     view.completed.push(id);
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
  await drainQueue(words);
  if(allowReactions&&(view.completed.length||already.size)){
   checkRun(run);
   const now=session(),current=settings(now),attendance=currentAttendance(now,current);
   const repliedMessages=now.chat.slice(index+1).filter(m=>!m.is_user&&!m.is_system&&String(m.mes??'').trim());
   const doneIds=new Set([...already,...view.completed,...repliedMessages.map(m=>answeredId(m,now.roster)).filter(Boolean)]);
   const candidates=reactionCandidates(attendance.roster,doneIds,state.max);
   if(candidates.limit>0&&(!state.economy||Object.values(run.links).some(x=>x.shared&&x.channel!=='message'&&doneIds.has(x.id))||needsReaction(repliedMessages,candidates.roster,attendance.roster))){
    update('Checking spontaneous reactions…');
    try{
     const reaction=makeReactionPrompt({roster:candidates.roster,allRoster:attendance.roster,chat:state.economy?compactChat(now.chat):now.chat,lastUserIndex:index,max:candidates.limit,participation:state.participation,lore:run.lore??[]});
     reaction.systemPrompt+=channelNote(run.links,null);
     const raw=await requestPlan(now.c,now.key,state,reaction,450);
     checkRun(run);
     const extra=parsePlan(raw,candidates.roster,attendance.states,current.overrides,candidates.limit,'');
     // Reactions cannot change cast state or select anyone who already spoke.
     const eligibleIds=new Set(candidates.roster.map(c=>c.id));
     const queue=extra.queue.filter(id=>eligibleIds.has(id)&&!doneIds.has(id));
     if(queue.length){
      update('Reaction queue ready',{queue});
      const spokenWords=repliedMessages.reduce((n,m)=>n+String(m.mes??'').replace(/^\s*\[[^\]]*\]\s*/,'').trim().split(/\s+/).filter(Boolean).length,0);
      const nextWords=replyTarget(state,queue.length,spokenWords);
      await drainQueue(nextWords);
     }else update('Reactions checked');
    }catch(e){
     checkRun(run);
     // Failed planning is non-fatal after successful initial replies. Generation errors still stop.
     if(view.queue.length)throw e;
     update('Reaction check unavailable',{reason:[view.reason,'Follow-up check failed: '+String(e.message??e)].filter(Boolean).join(' ')});
    }
   }
  }
  update('Waiting for you',run.warning?{reason:[view.reason,run.warning].filter(Boolean).join(' ')}:{});
 }catch(e){if(manual&&!panelOpen&&!run.cancelled&&session()?.key===s.key)toast('Turn stopped. Open TurnFlow for details.');update(run.cancelled?'Stopped':'Stopped — check error',{error:run.cancelled?'':String(e.message??e)});}
 finally{previewResolver=null;activeRun=null;render();}
}
function onSent(id){
 const s=session();if(!s)return;
 const st=settings(s);if(!st.enabled)return;
 const i=(typeof id==='number'||typeof id==='string')&&Number.isInteger(Number(id))?Number(id):latestUser(s.chat);if(i<0||!s.chat[i]?.is_user)return;
 const signature=s.key+'|'+i+'|'+String(s.chat[i]?.send_date??'')+'|'+String(s.chat[i]?.mes??'');
 if(lastEvent===signature)return;lastEvent=signature;
 // Never block ST's message-sent event while planning or generating.
 setTimeout(()=>{const now=session();if(now?.key===s.key)runTurn(now,i);},100);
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
 attached=true;render();return true;
}
function init(){if(mount())return;const observer=new MutationObserver(()=>{if(mount())observer.disconnect();});observer.observe(document.body,{childList:true,subtree:true});setTimeout(()=>observer.disconnect(),30000);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
