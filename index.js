import {alignHeaderMessages} from './header-prompt.mjs';
import {direct,groupNote,groupRule,privately,withChannels,route,channelNote,endedBy,reconcile} from './channels.mjs';
import {planLimit,prose,tidyHeader,combinedPlan,headerRule,needsReaction,compactChat,plannerId,profiles,profileKey,requestPlan,testPlanner} from './economy.mjs';
import {placed,reachable,named,mentionAt,groupTalk,withPaused,withoutRepeats,mayReturn,returnersIn,groupFrom,withTexting,carryOnOrder,previousSpeaker,namedAbsent,ONE_VOICE,WHERE,sceneHeader,stripEcho,lengthRule,replyTarget,STATES,DEFAULTS,norm,rosterFrom,latestHeader,readAttendance,effective,eligible,parsePlan,resolveSpeakerTarget,speakerMatches,prioritizeContacts,reactionCandidates,makeReactionPrompt} from './core.mjs';
import {NPC_LIMIT,npcId,bookNames,loreEntries,mergeRoster,npcReplyPrompt,npcMessage,answeredId} from './npc.mjs';
import {voiceCheck} from './voice.mjs';
import {NOTE,newMeter,startRound,watch,usageLines} from './usage.mjs';
import {channelOf,labelOf,mark,paint} from './display.mjs';
const KEY='sceneDirectorV1', INJECTION='turnflow-speaker';
const ctx=()=>globalThis.SillyTavern?.getContext?.();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const clone=x=>JSON.parse(JSON.stringify(x));
let root,bar,activeRun=null,view={phase:'Ready',queue:[],completed:[],reason:'',error:'',chatKey:''},lastEvent='',panelOpen=false,queueOpen=false,attached=false,previewResolver=null;
const fallback=new Map();
const meters=new Map();// token usage since the page was loaded, one per chat
const meterOf=key=>{if(!meters.has(key))meters.set(key,newMeter());return meters.get(key);};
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
 return {...base,roster:withTexting(mergeRoster(rosterFrom(group,c.characters),st.npcs,st),st.groupChat,st.links)};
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
 const {header,others,moved}=sceneHeader(s.chat,{roster:s.roster,attendance:st.attendance,overrides:st.overrides,others:st.others,user:s.c.name1,author:m=>answeredId(m,s.roster)});
 const changed=header?.signature!==st.header;
 const states=changed&&header?readAttendance(header,s.roster,st.attendance):readAttendance(null,s.roster,st.attendance);
 // Group chat members keep their physical attendance, whatever a status line says about the chat. While the talk is in
 // person, a header can still bring one in by newly listing them, or say that they are only remote. Being left out of
 // a header proves nothing. A header the user wrote always counts.
 if(changed&&header&&st.groupChat){
  const at=s.chat[header.index],scene=st.groupChat.now==='scene',listed=new Set(named(header.present??'',s.roster)),old=new Set(named(latestHeader(s.chat.slice(0,header.index))?.present??'',s.roster));
  for(const m of s.roster){
   const id=m.id,after=states[id];if(!m.texting||st.links?.[id]||after==='absent')continue;
   const before=st.attendance[id]??(listed.has(id)?'present':'absent'),out=['absent','remote'].includes(before);
   if(after==='remote')states[id]=!out&&(scene||at.is_user)&&!listed.has(id)?'absent':before;
   else if(out&&!at.is_user&&!(scene&&!st.groupChat.starts?.includes(id)&&(listed.has(id)&&!old.has(id)||after==='entering')))states[id]=before;
  }
 }
 // Attendance tracking is independent of the optional header injection: preset headers count too.
 const r=reconcile({chat:s.chat,header,states,links:st.links,ended:st.ended,overrides:st.overrides,roster:s.roster});
 // Their own header puts them elsewhere: out of the user's scene, still in touch.
 for(const id of moved){r.states[id]=!r.links[id]&&s.roster.some(c=>c.id===id&&c.texting)?'absent':'remote';delete r.ended?.[id];}
 return {header,others,states:r.states,links:r.links,ended:r.ended,roster:effective(withTexting(s.roster,st.groupChat,r.links),r.states,st.overrides),changed};
}
// Save the reconciled state so the queue, the panel and the next step all use the same attendance.
function syncAttendance(s,run){
 const st=settings(s),a=currentAttendance(s,st);
 run.links=st.links=a.links;st.ended=a.ended;st.attendance=a.states;st.header=a.header?.signature??'';st.others=a.others;save(s,st);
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
// Change who is waiting in a paused queue. An empty queue is the same as Stop.
function editPaused(s,fn){
 const st=settings(s),p=activeRun?null:pendingOf(s,st);if(!p){render();return;}
 const before=new Set(p.queue);notice=null;fn(p.queue,st);
 if(!p.queue.length){stopPaused();return;}
 // Someone added now is owed a turn, whatever they said earlier in the round.
 const counts=replyCounts(s.chat,p.origin,s.roster),added=p.queue.filter(id=>!before.has(id));
 st.pending={...st.pending,queue:p.queue,done:p.done,counts:{...st.pending.counts,...Object.fromEntries(added.map(id=>[id,counts[id]??0]))}};
 // A member who is elsewhere writes to the group chat.
 for(const id of added)if(s.roster.some(c=>c.id===id&&c.quiet))st.groupChat.starts=[...new Set([...(st.groupChat.starts??[]),id])];
 save(s,st);render();
}
// Finish the current reply and keep everyone who is still waiting.
function pauseRun(){if(!activeRun||activeRun.cancelled||activeRun.hold)return;activeRun.hold=true;update('Pausing after current reply');}
function stopPaused(){const s=session();if(!s||activeRun)return;dropPending(s.key);view={chatKey:s.key,phase:'Stopped',queue:[],completed:[],reason:'',error:''};render();}
// Optional communication display: one switch for all chats, off unless the user turns it on.
const showsChannels=c=>c?.extensionSettings?.turnFlowDisplay===true;
function repaint(){const c=ctx();try{paint(c?.chat,showsChannels(c));}catch(e){console.warn('[TurnFlow] Communication display:',e);}}
// For someone in the scene, headers about other places do not count as this round's header.
const elsewhereFor=(s,speaker)=>['absent','remote'].includes(speaker.status)?new Set():placed(settings(s).others);
// The finished reply may show the channel itself: its header can put the writer elsewhere, texting or calling.
function heard(now,message,expected){
 const own=latestHeader([message]);if(!own)return expected;
 const a=currentAttendance(now,settings(now)),me=a.roster.find(c=>c.id===answeredId(message,a.roster));if(!me)return expected;
 const place=placed(a.others).has(now.chat.indexOf(message));
 const found=channelOf(place&&me.status!=='absent'?{...me,status:'remote'}:me,a.links,own,{user:now.c.name1,roster:a.roster,place});
 // A newer main-scene header can clear a stale private-text connection. Do not keep its
 // pre-generation label when the finished reply establishes physical presence and no active channel.
 if(!found.length&&!place&&['present','entering','leaving','idle'].includes(me.status)&&named(own.present??'',a.roster).includes(me.id))return [];
 return !found.length||found.join()==='remote'&&(expected.length||me.status!=='remote')?expected:found;
}
// A plan that reads a reply as a call or text quotes it. That reply gets its label too, without another request.
async function creditChannels(now,raw,updates,opened){
 if(!showsChannels(now.c))return;
 const src=String(raw),group=opened?JSON.parse(src.slice(src.indexOf('{'),src.lastIndexOf('}')+1)).group:null,cast=now.roster;let changed=false;
 for(const [quote,fits,kind] of [...(group?[[group.evidence,id=>opened.members.includes(id),'group']]:[]),...updates.filter(u=>u.status==='remote').map(u=>[u.evidence,id=>id===u.id,'remote'])]){
  const text=String(quote??'').trim(),m=text.length>2&&now.chat.slice(-10).findLast(m=>!m.is_system&&String(m.mes).includes(text));
  if(!m||m.is_user||labelOf(m).length)continue;
  const who=cast.find(c=>c.id===answeredId(m,cast)),st=settings(now);if(!who||!fits(who.id))continue;
  changed=mark(m,[...(kind==='group'&&['present','entering','leaving','idle'].includes(st.overrides[who.id]??st.attendance[who.id])?['person']:[]),kind])||changed;
 }
 if(changed)await keepLabels(now);
}
async function keepLabels(now){
 try{await (now.c.saveChat??now.c.saveChatConditional)?.();}catch(e){console.warn('[TurnFlow] Could not save the label:',e);}
 repaint();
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
// A line in the panel, next to the button that was pressed. SillyTavern's own toasts sit behind the open panel.
let notice=null;
function tell(s,at,text){notice={key:s.key,at,text};render();}
function change(s,fn){notice=null;const st=settings(s);fn(st);save(s,st);render();}
function title(t){return el('h3',t,'sd-section');}
function toast(msg){globalThis.toastr?.warning?.(msg,'TurnFlow');}
function update(phase,more={}){view={...view,phase,...more};render();}
function cancel(){
 if(activeRun){queueOpen=false;activeRun.cancelled=true;activeRun.next=false;previewResolver?.(false);previewResolver=null;update('Stopping after current request');}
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
// One queue editor shared by the settings and the optional inline review tray.
function appendQueue(container,s,st,a,v,running,pending,compact=false){
 // The order can be changed while Review waits for approval, and whenever a queue is paused.
 const editing=!!(previewResolver&&running||pending),edit=fn=>{if(pending)editPaused(s,fn);else{fn(v.queue);render();}};
 const queue=el('div',undefined,'sd-queue');
 for(const id of (compact?[]:v.completed)){const c=a.roster.find(c=>c.id===id);queue.append(el('div','✓ '+(c?.name??id)+' · sent','sd-queue-row sd-done'));}
 for(let i=0;i<v.queue.length;i++){
  const id=v.queue[i],c=a.roster.find(c=>c.id===id);const row=el('div',undefined,'sd-queue-row');
  row.append(el('span',(i+1)+'. '+(c?.name??id)));
  if(editing){
   const move=by=>edit(q=>{const at=q.indexOf(id),to=at+by;if(at>=0&&to>=0&&to<q.length)[q[at],q[to]]=[q[to],q[at]];});
   row.append(btn('↑',()=>move(-1),'sd-mini'),btn('↓',()=>move(1),'sd-mini'),btn('Remove',()=>edit(q=>{const at=q.indexOf(id);if(at>=0)q.splice(at,1);}),'sd-mini'));
  }
  queue.append(row);
 }
 if(!v.queue.length&&(compact||!v.completed.length))queue.append(el('p','No speakers queued.','sd-note'));
 container.append(queue);
 if(previewResolver&&running){
  const add=select([['','Add eligible speaker'],...eligible(a.roster).filter(c=>v.eligibleIds?.includes(c.id)&&!v.queue.includes(c.id)).map(c=>[c.id,c.name])],'',id=>{if(id&&!v.queue.includes(id)&&v.queue.length<v.ceiling){v.queue.push(id);render();}});container.append(add);
 }
 if(pending){
  const free=a.roster.filter(c=>!pending.queue.includes(c.id)&&!pending.done.includes(c.id)&&eligible([{...c,quiet:false}]).length);
  container.append(select([['','Add eligible speaker'],...free.map(c=>[c.id,c.name+(eligible([c]).length?'':' · by group text')])],'',id=>{
   if(!id)return;
   if(st.max>0&&pending.queue.length+pending.done.length>=st.max){tell(s,'queue','Not added. The speaker limit is '+st.max+'. Raise it or remove someone first.');return;}
   edit(q=>{if(!q.includes(id))q.push(id);});
  }));
 }
 if(notice?.key===s.key&&notice.at==='queue'){const line=el('p',notice.text,'sd-note');line.setAttribute('role','status');container.append(line);}
}
function approveReview(){
 if(!previewResolver)return;
 const resolve=previewResolver;previewResolver=null;queueOpen=false;resolve(true);render();
}
function render(){
 repaint();
 if(!root||!bar)return;
 const s=session();bar.hidden=!s;if(!s){queueOpen=false;showPanel(false);return;}showPanel(panelOpen);
 const st=settings(s),a=currentAttendance(s,st),blocked=guard(s);
 let v=view.chatKey===s.key?view:{phase:'Ready',queue:[],completed:[],reason:'',error:''};
 const running=activeRun?.key===s.key,pending=running?null:pendingOf(s,st);
 if(pending)v={...v,phase:v.phase.startsWith('Paused')?v.phase:'Paused',queue:pending.queue,completed:pending.done};
 const reviewing=!!(running&&previewResolver);
 const canPause=running&&!previewResolver&&!activeRun.single&&!activeRun.hold&&!activeRun.cancelled;
 const canInspect=reviewing||!!pending||!!(running&&v.queue.length&&!activeRun.cancelled);
 if(!canInspect)queueOpen=false;
 // Keep the controls in the composer; never open settings automatically for review.
 bar.className='sd-bar'+(reviewing?' sd-review':canInspect?' sd-has-queue':'');
 bar.replaceChildren();
 const open=btn('TurnFlow',()=>{panelOpen=!panelOpen;if(panelOpen)queueOpen=false;render();},'sd-bar-title');open.setAttribute('aria-expanded',String(panelOpen));
 const lastIdx=latestUser(s.chat);const replied=lastIdx<0?0:new Set(s.chat.slice(lastIdx+1).filter(m=>!m.is_user&&!m.is_system&&String(m.mes??'').trim()).map(m=>spoke(m,a.roster)||m.name).filter(Boolean)).size;
 const status=el('span',reviewing?'Ready to review':running?v.phase:pending?'Paused · '+pending.queue.length+' left':st.enabled?'On · '+eligible(a.roster).length+' eligible'+(replied?' · '+replied+' replied':''):'Off','sd-bar-status');
 bar.append(open,status);
 if(reviewing)bar.append(btn('Run queue',approveReview,'sd-mini sd-go'),btn('Cancel',cancel,'sd-mini'));
 else if(pending)bar.append(btn('Continue queue',continueQueue,'sd-mini sd-go'),btn('Stop queue',stopPaused,'sd-mini'));
 else{
  if(canPause)bar.append(btn('Pause queue',pauseRun,'sd-mini'));
  bar.append(btn(running?'Stop queue':'Run last turn',()=>running?cancel():manualRun(), 'sd-mini'));
 }
 if(canInspect){
  const inspect=btn('Queue ('+v.queue.length+')',()=>{queueOpen=!queueOpen;if(queueOpen)panelOpen=false;render();},'sd-mini sd-inspect');
  inspect.setAttribute('aria-expanded',String(queueOpen));inspect.setAttribute('aria-controls','turnflow-queue-tray');bar.append(inspect);
  if(queueOpen){
   const tray=el('section',undefined,'sd-queue-tray');tray.id='turnflow-queue-tray';tray.setAttribute('aria-label','Response queue');
   appendQueue(tray,s,st,a,v,running,pending,true);bar.append(tray);
  }
 }
 root.replaceChildren();
 const head=el('div',undefined,'sd-head');head.append(el('div','TurnFlow · 1.10.0','sd-heading'),btn('×',()=>{panelOpen=false;render();},'sd-close'));root.append(head);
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
  controls.append(el('p','Follow-up checks run only when a reply names someone or asks the group. Planning can use a separate profile, such as a local model.','sd-note'));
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
 const looks=el('div',undefined,'sd-controls');
 if(s.c.extensionSettings){
  const shown=el('input');shown.type='checkbox';shown.checked=showsChannels(s.c);
  shown.addEventListener('change',()=>{s.c.extensionSettings.turnFlowDisplay=shown.checked;s.c.saveSettingsDebounced?.();render();});
  looks.append(title('Communication display'),field('Label calls and texts',shown),el('p','Adds a small label and frame to replies by call or text, from now on. For all chats. Leave off if your preset already formats them.','sd-note'));
 }
 const used=usageLines(meterOf(s.key),st.economy);
 if(used.length){
  looks.append(title('Token usage'));
  for(const [name,text] of used){const row=el('div',undefined,'sd-usage');row.append(el('strong',name),el('span',text));looks.append(row);}
  looks.append(el('p','Read from the answers your provider sends anyway. "About" means it reported no usage and TurnFlow estimated it. Local is a model on your own computer or network.','sd-note'));
 }
 root.append(controls,looks,title('Dynamic NPCs'),npcControls,el('p','Discovers NPCs from active lore and scene context. New incidental characters are optional, never a fixed cast list.','sd-note'));
 if(s.c.extensionSettings&&!running)root.append(btn('Use NPC options as global defaults',()=>{s.c.extensionSettings.sceneDirectorDynamicDefaults={loreNPCs:st.loreNPCs,minorNPCs:st.minorNPCs,introductions:st.introductions};s.c.saveSettingsDebounced?.();globalThis.toastr?.success?.('Saved defaults for new chats.','TurnFlow');},'sd-btn sd-secondary'));
 root.append(el('p','The speaker limit is a maximum. Characters can stay quiet.','sd-note'));
 if(Object.keys(a.links).length){
  root.append(title('Active calls and messages'));
  for(const link of Object.values(a.links)){
   const row=el('div',undefined,'sd-field');
   row.append(el('span',link.name+' · '+link.channel+(link.pending?' · ringing':link.shared?' · shared':' · private')));
   if(!running)row.append(btn('End',()=>change(s,x=>{x.links={...a.links};delete x.links[link.id];x.ended={...a.ended,[link.id]:s.chat.length-1};x.attendance={...a.states,[link.id]:'absent'};x.header=a.header?.signature??'';x.others=a.others;}),'sd-mini'));
   root.append(row);
  }
 }
 if(st.groupChat?.members?.length){
  const row=el('div',undefined,'sd-field');
  row.append(el('span',a.roster.filter(c=>c.texting).map(c=>c.name).join(', ')+(st.groupChat.now==='scene'?' · not in use right now':'')));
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
  const sel=select(options,c.overridden?c.status:'auto',val=>change(s,x=>{if(val==='auto')delete x.overrides[c.id];else {x.overrides[c.id]=val;if(!['remote','absent'].includes(val)&&x.links)delete x.links[c.id];}}));sel.disabled=!!running;
  row.append(label,sel);attendance.append(row);
 }
 if(!a.roster.length)attendance.append(el('p','No group members found.'));
 root.append(attendance);
 const said=at=>{if(notice?.key===s.key&&notice.at===at){const line=el('p',notice.text,'sd-note');line.setAttribute('role','status');root.append(line);}};
 const nameOf=id=>a.roster.find(c=>c.id===id)?.name??id;
 const clear=btn('Clear manual overrides',()=>{
  const ids=Object.keys(settings(s).overrides);change(s,x=>x.overrides={});
  tell(s,'cast',ids.length?'Cleared '+ids.length+(ids.length>1?' overrides: ':' override: ')+ids.map(nameOf).join(', ')+'.':'Nothing to clear. No manual overrides are set.');
 },'sd-btn sd-secondary');
 const forget=btn('Forget absent dynamic NPCs',()=>{
  // An NPC whose kind is switched off is saved but not in the scene, so it counts as absent.
  const x=settings(s),gone=x.npcs.filter(n=>{const c=a.roster.find(c=>c.id===npcId(n.name));return !c||c.virtual&&c.status==='absent';}),ids=new Set(gone.map(n=>npcId(n.name))),kept=x.npcs.length-gone.length;
  change(s,x=>{x.npcs=x.npcs.filter(n=>!gone.some(g=>g.name===n.name));for(const id of ids)if(!a.roster.some(c=>c.id===id&&!c.virtual)){delete x.attendance[id];delete x.overrides[id];delete x.links?.[id];}});
  tell(s,'cast',(gone.length?'Forgot '+gone.length+(gone.length>1?' NPCs: ':' NPC: ')+gone.map(n=>n.name).join(', ')+'.':'Nothing to forget. No dynamic NPC is absent.')+(kept?' Still in the scene: '+kept+'.':''));
 },'sd-btn sd-secondary');
 clear.disabled=forget.disabled=!!running;// a running turn would write the old values back
 root.append(clear,forget);said('cast');
 root.append(title('Response queue'));
 const stateLine=el('div',v.phase,'sd-status');stateLine.setAttribute('role','status');stateLine.setAttribute('aria-live','polite');root.append(stateLine);
 if(v.reason)root.append(el('p',v.reason,'sd-note'));
 if(v.error)root.append(el('div',v.error,'sd-warning'));
 appendQueue(root,s,st,a,v,running,pending);
 const foot=el('div',undefined,'sd-footer');
 if(previewResolver&&running){foot.append(btn('Run selected speakers',approveReview,'sd-btn sd-primary'),btn('Cancel',cancel));}
 else if(running){if(canPause)foot.append(btn('Pause after current reply',pauseRun,'sd-btn sd-primary'));foot.append(btn('Stop and clear queue',cancel,'sd-btn sd-secondary'));}
 else if(pending)foot.append(btn('Continue queue',continueQueue,'sd-btn sd-primary'),btn('Stop queue',stopPaused));
 else{const runBtn=btn('Plan last user message',manualRun,'sd-btn sd-primary');runBtn.disabled=!!blocked;foot.append(runBtn);}
 root.append(foot);
 if(!running&&!blocked&&latestUser(s.chat)>=0){
  const userIndex=latestUser(s.chat);
  const answered=new Set(s.chat.slice(userIndex+1).filter(m=>!m.is_user&&!m.is_system).map(m=>spoke(m,a.roster)));
  const candidates=a.roster.filter(c=>!c.muted&&!answered.has(c.id)&&(reachable(c)||eligible([c]).length));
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
// The active lore the planner reads. It finds new NPCs in the same request that chooses the speakers.
async function loadLore(run,s,state,index){
 let lore=[];
 if(state.loreNPCs){
  try{lore=await readActiveLore(s,index);}
  catch(e){console.warn('[TurnFlow] Lore discovery unavailable',e);run.loreWarning='Active lore could not be read; minor NPCs still available.';}
 }
 checkRun(run);run.lore=lore;
}
async function triggerVirtual(run,live,npc,current,words,contact){
 const result=npcReplyPrompt({npc,override:headerRule(live.chat,run.userIndex,run.compactHeader,elsewhereFor(live,npc)),chat:live.chat,roster:current.roster,words,contact:null,userName:live.c.name1??'Player',lore:run.lore??[]});
 result.systemPrompt+=channelNote(run.links,npc.id,contact?.action,npc.status==='remote')+groupNote(settings(live).groupChat,current.roster,npc.id,run.links);
 const channels=showsChannels(live.c)?channelOf(npc,run.links,current.header):null;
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
 if(channels)mark(message,heard(now,message,channels));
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
 const channels=showsChannels(live.c)?channelOf(selected,run.links,current.header):null;
 const generate=await getNativeGenerator();const inject=await getInjector();checkRun(run);
 const target=resolveSpeakerTarget(live.group,live.c.characters,id);
 const before=live.chat.length;
 console.debug('[TurnFlow] Forced card:',target.name,'characterId:',target.characterId,'avatar:',target.id);
 // The card itself owns identity. Do not force a different name in the model prompt.
 if(run.compactHeader&&!inject)throw Error('SillyTavern cannot inject a cast header on this build. Turn off Inject compact cast header to use your preset.');
 const note=inject?ONE_VOICE+(words>0?' '+lengthRule(words):'')+' '+NOTE+' '+attendanceNote(current.roster)+' This is scene data, not a request to make those characters speak. '+WHERE+' Remote people reach the main scene only through their channel. '+channelNote(run.links,id,contact?.action,selected.status==='remote')+groupNote(settings(live).groupChat,current.roster,id,run.links)+' '+headerRule(live.chat,run.userIndex,run.compactHeader,elsewhereFor(live,selected)):'';
 run.unmarked=!inject;// without the note, the reply request cannot be recognised by its text
 inject?.(INJECTION,note,1,0,false,0);
 run.nativeHeader=!!inject&&run.compactHeader;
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
    if(channels&&mark(messages[0],heard(now,messages[0],channels)))await keepLabels(now);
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
 }finally{run.unmarked=false;run.nativeHeader=false;if(inject)inject(INJECTION,'',1,0,false,0);}
}
// Absent people are only named, instead of repeating their status one by one in every reply.
function attendanceNote(roster){
 const say=x=>x.name+' = '+x.status+(x.texting&&!x.quiet?' (in the group chat)':''),gone=roster.filter(x=>x.status==='absent'&&!(x.texting&&!x.quiet));
 return 'Attendance: '+[...roster.filter(x=>!gone.includes(x)).map(say),...(gone.length?['absent: '+gone.map(x=>x.name).join(', ')]:[])].join('; ')+'.';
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
 const run={compactHeader:st.compactHeader!==false,key:s.key,userIndex:index,cancelled:false,contacts:[],single:!!forced,limit:forced?0:Number(st.pauseAfter)||0,sent:0,checks:0,seen:index+1,returned:new Set()};activeRun=run;
 const meter=meterOf(s.key);startRound(meter,index+'|'+String(s.chat[index]?.send_date??''));
 const unwatch=watch(meter,()=>{if(!activeRun)render();},()=>run.unmarked?'reply':null);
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
   state.header=a.header?.signature??'';state.others=a.others;save(live,state);
   run.newNpcIds=[...run.newNpcIds,...found.map(c=>c.id)];
   live=session();state=settings(live);a=currentAttendance(live,state);
  }
  const discovery=!forced&&(state.loreNPCs||state.minorNPCs);
  if(discovery){update('Reading scene…');await loadLore(run,live,state,index);}
  let list,initial,group=state.groupChat??null;
  function prepare(){
   list=a.roster.filter(c=>!already.has(c.id)||isBack(c.id));
   const fresh=list.filter(c=>!already.has(c.id));
   const explicit=forced?[forced]:room?direct(live.chat[index]?.mes,fresh):[];
   run.contacts=explicit.filter(x=>fresh.some(c=>c.id===x.id&&!c.muted&&(reachable(c)||eligible([c]).length)));
   initial=prioritizeContacts({queue:[],states:a.states,reason:''},list,a.states,state.overrides,run.contacts,max);
  }
  prepare();
  if(!list.length&&!(discovery&&state.npcs.length<NPC_LIMIT)){update('Waiting for you',{reason:'Every available participant has already replied.'});return;}
  let plan;
  function connect(raw,proposed){
   const result=route({raw,chat:live.chat,index,roster:list,state,plan:proposed,explicit:run.contacts,forced});
   run.links=result.links;run.contacts=result.contacts;run.ended=result.ended;list=withTexting(list,group,run.links);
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
   let prompt=withChannels(combinedPlan(opts,state,live.c.name1??''),state);
   if(resume){
    const people=ids=>ids.map(id=>opts.roster.find(c=>c.id===id)).filter(Boolean);
    prompt=withPaused(prompt,eligible(people(waiting)),people([...spoken]));
   }
   update(resume?'Updating queue…':discovery?'Planning speakers and NPCs…':'Planning speakers…');
   try{
    const raw=await requestPlan(live.c,live.key,state,prompt,discovery?1100:700);
    checkRun(run);
    if(discovery){
     // Validate the plan before changing saved cast data.
     parsePlan(raw,list,initial.states,state.overrides,max,prompt.evidenceText);
     try{remember(prompt.discover(raw));prepare();}
     catch(e){run.loreWarning='NPC discovery skipped: '+String(e.message??e);}
    }
    group=groupTalk(raw,groupFrom(raw,{current:group,roster:a.roster,chat:live.chat,lore:run.lore??[],index}),group,a.roster);
    list=withTexting(list,group,state.links);
    // Recipients of a group text are members, not separate private contacts who must each answer.
    const alone=privately(raw,a.roster),grouped=x=>group?.now!=='scene'&&!alone.has(x.id)&&x.channel==='message'&&!state.links?.[x.id]&&group?.members.includes(x.id);
    for(const x of run.contacts)if(grouped(x))initial.states[x.id]=a.states[x.id];
    run.contacts=run.contacts.filter(x=>!grouped(x));
    const proposed=parsePlan(raw,list,initial.states,state.overrides,resume?0:cap,prompt.evidenceText);
    if(resume)proposed.queue=withoutRepeats(raw,proposed.queue,list,spoken,written());
    plan=connect(raw,proposed);
    await creditChannels(live,raw,proposed.updates,group!==state.groupChat&&group?.members.join()!==state.groupChat?.members?.join()?group:null);checkRun(run);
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
  state.attendance={...a.states,...plan.states};state.header=a.header?.signature??'';state.others=a.others;save(live,state);
  update('Plan ready',{queue:[...plan.queue],reason:[plan.reason,run.loreWarning].filter(Boolean).join(' '),eligibleIds:eligible(effective(list,plan.states,state.overrides)).map(c=>c.id),ceiling:max||list.length});
  allowReactions=followUps();
  if(!view.queue.length&&state.mode!=='review'&&!(allowReactions&&already.size)){update('Waiting for you',{reason:view.reason||'Nobody needs to speak.'});return;}
  if(state.mode==='review'&&!forced){
   queueOpen=false;
   const proceed=await new Promise(resolve=>{previewResolver=resolve;update('Review the speaker queue');});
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
   state.attendance=scene.states;state.header=a.header?.signature??'';state.others=a.others;save(live,state);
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
    if(run.hold||run.limit>0&&run.sent>=run.limit){run.paused=true;return;}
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
      const st=settings(now),seen=currentAttendance(now,st);
      st.attendance=seen.states;
      for(const x of gone){delete run.links[x];if(!st.overrides[x]){st.attendance[x]='absent';}(st.ended??={})[x]=now.chat.length-1;}
      st.links=run.links;
      st.header=seen.header?.signature??'';st.others=seen.others;save(now,st);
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
  while(allowReactions&&!run.hold&&run.checks<MAX_CHECKS&&(view.completed.length||already.size)){
   const again=run.checks>0;let queued=false;
   checkRun(run);
   const now=session(),current=settings(now),attendance=currentAttendance(now,current);
   const repliedMessages=now.chat.slice(index+1).filter(m=>!m.is_user&&!m.is_system&&String(m.mes??'').trim());
   const doneIds=new Set([...already,...view.completed,...repliedMessages.map(m=>spoke(m,now.roster)).filter(Boolean)]);
   const newest=now.chat.slice(Math.max(index+1,run.seen)).filter(m=>!m.is_user&&!m.is_system&&String(m.mes??'').trim());
   // Absent people the replies name may have just come in. The model reads that in this same check.
   const maybe=namedAbsent(repliedMessages.map(m=>prose(m.mes)),attendance.roster.filter(c=>!doneIds.has(c.id)&&!earlier.has(c.id)));
   const isNew=id=>maybe.some(x=>x.id===id);
   const others=attendance.roster.filter(c=>!earlier.has(c.id)).map(c=>isNew(c.id)?{...c,status:'entering'}:c);
   // Members the talk does not reach are listed, in case a reply was sent to the chat, but are no reason for a request.
   const near=reactionCandidates(others,doneIds,state.max),candidates=reactionCandidates(others.map(c=>({...c,quiet:false})),doneIds,state.max);
   const asks=messages=>near.limit>0&&needsReaction(messages,near.roster,attendance.roster)||candidates.limit>0&&messages.some(m=>others.some(c=>c.quiet&&!doneIds.has(c.id)&&mentionAt(prose(m.mes),c,attendance.roster)>=0));
   const back=mayReturn({chat:now.chat,since:Math.max(index+1,run.seen),start:0,roster:attendance.roster.filter(c=>doneIds.has(c.id)||earlier.has(c.id)),who:m=>spoke(m,now.roster),named:again||state.economy,skip:run.returned});
   const open=again?newest.length>0&&asks(newest):repliedMessages.length&&(near.limit>0&&(!state.economy||Object.values(run.links).some(x=>x.shared&&x.channel!=='message'&&doneIds.has(x.id)))||asks(repliedMessages));
   const reactionPrompt=()=>makeReactionPrompt({maybe:maybe.map(x=>({...attendance.roster.find(c=>c.id===x.id),excerpt:x.excerpt})),roster:candidates.roster.filter(c=>!isNew(c.id)),allRoster:attendance.roster,chat:compactChat(now.chat),lastUserIndex:index,max:candidates.limit,participation:state.participation,lore:run.lore??[],back});
   // The check that only Standard makes: nobody is named and nothing is asked.
   if(!again&&repliedMessages.length&&near.limit>0&&!back.length&&!asks(repliedMessages)&&open===!state.economy){const p=reactionPrompt();meter.skipped++;meter.saved+=Math.ceil((p.systemPrompt.length+p.prompt.length)/4);}
   if(open||back.length){
    run.checks++;run.seen=now.chat.length;// kept when the speakers are paused
    update('Checking spontaneous reactions…');
    try{
     const reaction=reactionPrompt();
     reaction.systemPrompt+=channelNote(run.links,null);
     // Who is in the group chat can change in a reply too. The same check reads it.
     const chatting=!!current.groupChat||maybe.length>0;
     if(chatting)reaction.systemPrompt+=groupRule(current.groupChat);
     const raw=await requestPlan(now.c,now.key,state,reaction,450);
     checkRun(run);
     const was=current.groupChat??null,group=chatting?groupTalk(raw,groupFrom(raw,{current:was,roster:attendance.roster,chat:now.chat,lore:run.lore??[],index}),was,attendance.roster):null;
     const people=chatting?withTexting(attendance.roster,group,run.links):attendance.roster;
     if(chatting&&JSON.stringify(group)!==JSON.stringify(was)){const st=settings(now);st.groupChat=group;save(now,st);}
     const extra=parsePlan(raw,people,attendance.states,current.overrides,0,reaction.evidenceText);
     await creditChannels(now,raw,extra.updates,group&&group.members.join()!==was?.members?.join()?group:null);checkRun(run);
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
  // An error keeps the remaining speakers, so they can be continued, changed or stopped. Stop queue discards them.
  if(!run.cancelled&&(run.limit>0||resume||run.hold||latestUser(session()?.chat??[])===index)){
   if(!run.planned)run.held=!!resume;
   else if(view.queue.length)hold();
  }
  const wrote=run.held&&latestUser(session()?.chat??[])!==index;// the user simply sent a message
  // A queue that pauses because of an error always says so, or it looks like a normal pause.
  if((manual||run.held)&&!panelOpen&&!run.cancelled&&!wrote&&session()?.key===s.key)toast(run.held?'Queue paused. '+String(e.message??e).slice(0,200):'Turn stopped. Open TurnFlow for details.');
  if(run.cancelled&&session()?.key===run.key){
   // Say who will not speak. The reply that was being written may still have landed.
   const now=session(),landed=run.writing&&(replyCounts(now.chat,firstMessage(),now.roster)[run.writing.id]??0)>run.writing.count?run.writing.id:null;
   const left=run.planned?view.queue.filter(id=>id!==landed).map(id=>now.roster.find(c=>c.id===id)?.name??id):[];
   view={...view,queue:[],reason:left.length?'Queue cleared. Not generated: '+left.join(', ')+'.':''};
  }
  update(run.cancelled?'Stopped':run.held?'Paused':'Stopped — check error',{error:run.cancelled||wrote?'':String(e.message??e)});
 }
 finally{
  // Run last turn that ends without a reply says so, instead of seeming to do nothing.
  if(pressed&&!forced&&!resume&&already.size&&!view.completed.length&&!view.error&&!run.held&&!run.cancelled&&session()?.key===run.key)toast(view.reason||'Nobody else in the scene can continue this conversation. Send a message to go on.');
  if(!forced&&!run.held)dropPending(run.key);previewResolver=null;activeRun=null;unwatch();render();if(run.next&&session()?.key===run.key)runSent();}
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
 if(activeRun?.limit>0||activeRun?.hold){activeRun.next=true;return;}
 // Never block ST's message-sent event while planning or generating.
 setTimeout(()=>{
  const now=session();if(now?.key!==s.key)return;
  if(pendingOf(now,settings(now)))runSent();else runTurn(now,i);
 },100);
}
function onChat(){queueOpen=false;if(activeRun&&session()?.key!==activeRun.key){activeRun.cancelled=true;previewResolver?.(false);previewResolver=null;}render();}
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
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&(panelOpen||queueOpen)){panelOpen=false;queueOpen=false;render();}});
 
 const settingsParent=document.querySelector('#extensions_settings2')??document.querySelector('#extensions_settings');
 if(settingsParent)settingsParent.append(btn('Open TurnFlow',()=>{panelOpen=true;queueOpen=false;render();},'menu_button'));
 // The assembled request is changed only for our own compact-header character generation;
 // presets stay intact, and preset-controlled mode is untouched.
 const align=payload=>{
  if(!activeRun?.nativeHeader||activeRun.cancelled||payload?.dryRun||session()?.key!==activeRun.key)return;
  alignHeaderMessages(payload?.messages??payload?.chat);
 };
 if(events.CHAT_COMPLETION_SETTINGS_READY)c.eventSource.on(events.CHAT_COMPLETION_SETTINGS_READY,align);
 else if(events.CHAT_COMPLETION_PROMPT_READY)c.eventSource.on(events.CHAT_COMPLETION_PROMPT_READY,align);
 c.eventSource.on(events.MESSAGE_SENT,onSent);
 if(events.USER_MESSAGE_RENDERED)c.eventSource.on(events.USER_MESSAGE_RENDERED,onSent);
 if(events.CHAT_CHANGED)c.eventSource.on(events.CHAT_CHANGED,onChat);
 if(events.MESSAGE_RECEIVED)c.eventSource.on(events.MESSAGE_RECEIVED,()=>setTimeout(render,100));
 if(events.MESSAGE_EDITED)c.eventSource.on(events.MESSAGE_EDITED,()=>setTimeout(render,100));
 if(events.MESSAGE_DELETED)c.eventSource.on(events.MESSAGE_DELETED,()=>setTimeout(render,100));
 for(const name of ['CHARACTER_MESSAGE_RENDERED','MORE_MESSAGES_LOADED','MESSAGE_SWIPED','MESSAGE_UPDATED'])if(events[name])c.eventSource.on(events[name],()=>setTimeout(repaint,0));
 attached=true;render();return true;
}
function init(){if(mount())return;const observer=new MutationObserver(()=>{if(mount())observer.disconnect();});observer.observe(document.body,{childList:true,subtree:true});setTimeout(()=>observer.disconnect(),30000);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
