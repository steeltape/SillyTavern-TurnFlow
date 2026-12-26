import {newStory,mentionAt,named,makePrompt,latestHeader,norm} from './core.mjs';
import {NPC_LIMIT,validateDiscovery} from './npc.mjs';

// Remove only scene metadata from planning copies. Never edit saved chat.
export function prose(text){
 return String(text??'').replace(/^\s*\**\s*\[(?=[^\]]*\bPresent\s*:)[^\]]*\]\**\s*/iu,'');
}
export function compactChat(chat){
 return chat.map(m=>m.is_user?m:{name:m.name,mes:prose(m.mes)});
}
export function needsReaction(messages,candidates,cast){
 return messages.some(m=>{
  const text=prose(m.mes);
  return candidates.some(c=>mentionAt(text,c,cast)>=0) ||
   /\b(anyone|anybody|everyone|all of you|you all|you guys|the rest of you)\b[^?？]{0,110}[?？]/iu.test(text);
 });
}
export function headerRule(chat,index,enabled,skip=new Set()){
 const sent=latestHeader(chat.slice(index+1).filter((m,i)=>!skip.has(index+1+i)&&!m.is_user&&!m.is_system));
 // One header per round, also when the preset writes it: later speakers skip it unless attendance changes.
 if(!enabled)return sent?.present&&sent.cast?'TurnFlow header override: someone already wrote the scene header this round. Skip it and go directly to your reply unless someone arrives, leaves, a call or text starts or ends, or the time or place clearly changes. Only then start with one updated header in the same format as the previous one.':'';
 const format='[ 🕰️ time | 🗓️ date | 👥 Present: names | 👤 Cast status: exceptions ]';
 const details=' Replace placeholders with exact names. Present lists only people physically in the main scene, including the player if present. Separate exceptions with semicolons: name remote by phone/video/text, name idle, name entering, name leaving, or none. Omit absent people. Active remote participants can speak from elsewhere. Time is the in-story clock, such as 8:15 PM, and date is the in-story day, such as Mon, Jun 8. Continue both from the latest header or story and advance them only as story time passes; if none is established, choose a plausible one. No other fields. Then write your own reply.';
 const owner=' TurnFlow controls displayed header format when compact cast header is enabled. Ignore any preset demand for a full or seven-field header; retain its story continuity, not its extra output fields.';
 if(sent?.present&&sent.cast)return 'TurnFlow header override: skip the header and go directly to your reply unless attendance changes or the story explicitly changes date, time substantially, or location. Only if it changes, start with one updated line '+format+details+' Reordering or regrouping names/statuses and a minute or two passing are not changes.'+owner;
 return 'TurnFlow header policy: Start with exactly one compact cast line '+format+details+owner;
}

export function combinedPlan(opts,state,userName){
 const {chat,allRoster,lore,max}=opts;
 const cached=new Set(state.npcs.map(n=>n.ref).filter(Boolean));
 const discover=(state.loreNPCs||state.minorNPCs)&&state.npcs.length<NPC_LIMIT;
 const slots=discover?Math.min(4,NPC_LIMIT-state.npcs.length):0;
 const start=Math.max(0,Math.min(chat.length-8,opts.lastUserIndex));
 // Standard reads more of each new reply, because it used to look for NPCs in a longer excerpt.
 const base=makePrompt({...opts,reach:state.economy?650:1400,chat:compactChat(chat.slice(start)),lastUserIndex:opts.lastUserIndex-start,
  header:null,past:opts.header?[...chat,{mes:[opts.header.present,opts.header.cast].join('\n')}]:chat,lore:[],max:max||opts.roster.length+slots});
 const data=base.data;
 const last=opts.lastUserIndex;
 const latest=String(chat[last].mes);
 data.latestHeader=opts.header?{present:opts.header.present,cast:opts.header.cast}:null;
 data.transitionEvidence=compactChat(chat.slice(Math.max(opts.header?.index+1||0,chat.length-8))).map(m=>String(m.mes).slice(-650)).concat(latest).join('\n');
 data.userName=userName;
 data.lore=discover?lore.map(({ref,title,keys,content})=>({ref,title,keys,content:content.slice(0,cached.has(ref)?180:850)})):lore.slice(0,6).map(({title,content})=>({title,content:String(content??'').slice(0,500)}));
 // The planner receives each recent message once, with transition evidence marked in place.
 const evidenceText=[data.transitionEvidence,...newStory(chat,last)].join('\n');
 delete data.transitionEvidence;
 const previous=chat.slice(0,last).findLastIndex(m=>m.is_user);
 data.recent=data.recent.flatMap((m,i)=>{
  const index=chat.length-data.recent.length+i;
  if(index===last)return [];
  return [{...m,afterHeader:index>Math.min(opts.header?.index??-1,previous)}];
 });
 const instructions=base.instructions.replaceAll('transitionEvidence, narrated or replies since the previous user message','latestUser, narrated or recent messages marked afterHeader');
 const evidence=[latest,...data.recent.map(m=>m.text),data.latestHeader?.present,data.latestHeader?.cast].join('\n');
 const extra=discover?`In the SAME JSON add "npcs" (empty array when none). Find at most ${slots} new individual NPCs. Reuse existing cast IDs, never duplicate them. Exclude the player, objects, groups and offstage mentions. Lore enabled: ${!!state.loreNPCs}, minor roles enabled: ${!!state.minorNPCs}, plausible new minor entrances enabled: ${!!(state.minorNPCs&&state.introductions)}. Each new entry has {"name":"exact name or role","source":"lore or minor","ref":"exact supplied lore ref or empty for minor","status":"present, idle, remote, entering or leaving","evidence":"verbatim scene quote naming them","introduction":false,"identified":true,"profile":"brief role"}. Include anyone new that a character's reply or the user's message has brought into the scene, with introduction false; the user does not need to mention them. Use only names and roles the scene or lore establishes. Never invent a name, role or identity, and never infer one from the location alone. An unidentified voice, knock, call or figure is not an NPC: leave it open. Only propose a role the story has not shown yet when the latest user action warrants it, with introduction true, status entering and evidence quoted from latestUser. Remote needs active contact. Include new speakers by exact display name in speakers if appropriate. Existing characters use their IDs. Never write dialogue.`:'';
 return {...base,systemPrompt:base.systemPrompt+' Include validated new NPC candidates when requested.',
  prompt:instructions+'\n'+extra+'\nSCENE DATA:\n'+JSON.stringify(data),
  evidenceText,
  discover:raw=>discover?validateDiscovery(raw,{roster:allRoster,lore,settings:state,evidence,latest,userName,prior:state.npcs}):[]};
}

export function profiles(c){
 const list=c.extensionSettings?.connectionManager?.profiles;
 return Array.isArray(list)?list.filter(p=>p?.id&&p.name):[];
}
export function profileKey(key){return 'chat:'+key;}
export function plannerId(c,key){return c.extensionSettings?.turnFlowPlanners?.[profileKey(key)]||'';}
// Thinking models spend this allowance on thinking before they write the answer, so a tight limit returns nothing.
// It is a ceiling, not a target. Small contexts keep a smaller one, so the prompt still fits.
export function planLimit(c,least){
 const size=Number(c.mainApi==='openai'?c.chatCompletionSettings?.openai_max_context:c.maxContext)||8000;
 return Math.max(least,Math.min(4000,Math.floor(size/4)));
}
async function sendPlan(c,key,state,request,length){
 const id=state.economy&&plannerId(c,key);
 const {systemPrompt,prompt}=request;
 length=planLimit(c,length);
 if(!id)return unwrap(await c.generateRaw({systemPrompt,prompt,responseLength:length,trimNames:false}));
 if(!profiles(c).some(p=>p.id===id))throw Error('Planning profile unavailable. Select a different profile in TurnFlow.');
 const service=c.ConnectionManagerRequestService??(await import('/scripts/extensions/shared.js')).ConnectionManagerRequestService;
 if(!service?.sendRequest)throw Error('Planning profiles unavailable on this build. Select Current model.');
 const messages=[{role:'system',content:systemPrompt},{role:'user',content:prompt}];
 const result=await service.sendRequest(id,messages,length,{stream:false,extractData:true});
 return unwrap(result);
}
function unwrap(result){
 if(result?.error||result?.ok===false||Number(result?.status)>=400)throw result;
 const text=typeof result==='string'?result:result?.content??result?.choices?.[0]?.message?.content??result?.choices?.[0]?.text??result?.results?.[0]?.text??result?.text;
 if(typeof text!=='string'||!text.trim())throw Error('No generated text returned. Check the profile and API type.');
 return text;
}
export function diagnostic(error,start){
 const detail=error?.error??error?.response?.data?.error??error;
 const status=Number(error?.status??error?.response?.status??detail?.status);
 const code=detail?.code??error?.cause?.code??error?.code;
 const msg=String(detail?.message??(typeof detail==='string'?detail:error?.message??error?.statusText??'API request failed'))
  .replace(/https?:\/\/[^\s]+/gi,'[URL removed]')
  .replace(/(?:bearer\s+|sk-)[^\s"']+/ig,'[credential removed]')
  .replace(/(api[_ -]?key|authorization|password|secret|token)["']?\s*[:=]\s*["']?[^\s,"']+/gi,'[credential removed]')
  .split(/[\r\n]/)[0].slice(0,240);
 const bits=[];
 if(status>=400&&status<600)bits.push('HTTP '+status);
 if(code&&/^[A-Za-z0-9_-]{1,40}$/.test(code))bits.push(String(code));
 bits.push(msg);
 // A timing entry is only a hint. Other extensions may have requests in flight.
 const rows=globalThis.performance?.getEntriesByType?.('resource')??[];
 const recent=rows.filter(r=>r.startTime>=start&&/\/api\/backends\/(chat-completions|text-completions)\/generate(?:\?|$)/.test(r.name)&&r.responseStatus>=400);
 if(recent.length===1){
  const r=recent[0];
  bits.push('Observed during request: '+(r.name.includes('/chat-completions/')?'Chat Completions':'Text Completions')+' HTTP '+r.responseStatus);
 }
 if(bits.some(b=>b.includes('502')))bits.push('Bad gateway. Check the SillyTavern terminal and the upstream server.');
 return bits.join(' · ');
}
export async function requestPlan(c,key,state,request,length){
 const start=globalThis.performance?.now?.()??Infinity;
 const id=state.economy&&plannerId(c,key);
 const name=id?(profiles(c).find(p=>p.id===id)?.name||'Saved profile'):'Current model';
 try{
  const text=await sendPlan(c,key,state,request,length);
  const a=text.indexOf('{'), b=text.lastIndexOf('}');
  let data;
  try{data=JSON.parse(text.slice(a,b+1));}
  catch{throw Error('Received text but no complete JSON plan. Check output length and instruction format.');}
  if(data?.error)throw data;
  if(!Array.isArray(data?.speakers))throw Error('Received JSON without a speakers array. Check model instructions.');
  return text;
 }catch(e){
  const empty=/^No (?:message generated|generated text)/.test(String(e?.message??''));
  throw Error('Planner ['+name+'] · '+(empty?'The model sent back an empty answer. A thinking model may have used all '+planLimit(c,length)+' tokens before answering, or the provider returned nothing. Try again, lower the reasoning effort, or choose a non-thinking Planning profile in Economy Mode.':diagnostic(e,start)));
 }
}
export async function testPlanner(c,key,state){
 const sample={systemPrompt:'Return only the requested JSON object. No commentary.',prompt:'Return exactly {"speakers":["demo"],"updates":[]}'};
 const text=await requestPlan(c,key,state,sample,128);
 const data=JSON.parse(text.slice(text.indexOf('{'),text.lastIndexOf('}')+1));
 return data.speakers.length===1&&data.speakers[0]==='demo'?'Test passed. Received the expected JSON.':'Connected. JSON received, but the speaker selection differed from the test.';
}

// One header per round, whatever the preset says. Runs on each reply after it is generated.
// A header is removed only when it repeats the round's earlier one. A changed time, place, status or other
// field is kept. The clock moving a few minutes between replies does not count as a change.
// With TurnFlow's compact header on, only its own four fields are kept and compared.
const HEADER=/^\s*\**\s*\[(?=[^\]]*\b(?:Present|Cast\s+status)\s*:)[^\]]*\]\**[ \t]*\n?/iu;
const CLOCK=/(\d{1,2}):(\d{2})\s*([ap]\.?m\.?)?/i,SAME_MOMENT=5;
const CAST=/\b(?:Present|Cast\s+status|Remote)\s*:/iu;
const compactField=x=>/🕰|🗓/u.test(x)||CAST.test(x)||/^\d{1,2}:\d{2}/.test(x);
const split=h=>h.trim().replace(/^\**\s*\[|\]\**$/g,'').split(/[|\n]/).map(x=>x.trim()).filter(Boolean);
// Canonicalise grouped status exceptions without treating different channels or unknown
// annotations as equal. A cosmetic regrouping is not a story event.
function castKey(value){
 const text=norm(value??'').trim();
 if(/^(?:none|all present|n\/a|-)?$/.test(text))return '';
 const out=[];
 const status=/^(.+?)\s+(remote by (?:phone|video|text|radio|intercom|message|whatsapp)|remote|idle|asleep|sleeping|absent|departed|present|entering|leaving)\s*$/i;
 for(const clause of text.split(/[;\n]/)){
  let pending='';
  for(const fragment of clause.split(',')){
   pending+=(pending?', ':'')+fragment.trim();
   const m=status.exec(pending);
   if(!m)continue;
   for(const name of m[1].split(/,|&|\band\b/i).map(x=>x.trim()).filter(Boolean))out.push(name+'='+m[2]);
   pending='';
  }
  if(pending.trim())out.push('?'+pending.trim());
 }
 return [...new Set(out)].sort().join(';');
}
function attendanceKey(h){
 const names=String(h?.present??'').split(/[,;&]|\band\b/i).map(x=>norm(x).split(/\s+/)[0]).filter(Boolean);
 const cast=castKey(h?.cast);
 return [...new Set(names)].sort().join(',')+'|'+cast;
}
function details(fields){
 const out=new Map();
 for(const f of fields){
  if(CAST.test(f))continue;
  const value=norm(f).replace(/^[^\p{L}\p{N}]+/u,''),clock=CLOCK.exec(value);
  if(clock){
   const hour=Number(clock[1])%(clock[3]?12:24)+(/^p/i.test(clock[3]??'')?12:0);
   out.set('time',{minutes:hour*60+Number(clock[2]),rest:value.replace(clock[0],'').replace(/\s+/g,' ').trim()});continue;
  }
  const label=/^([\p{L} ]{2,20}?)\s*:/u.exec(value)?.[1],icon=/^\p{Extended_Pictographic}/u.exec(f)?.[0];
  out.set(icon??label??'='+value,value);
 }
 return out;
}
function sameDetails(now,before){
 return [...now].every(([key,v])=>{
  const old=before.get(key);
  if(old===undefined)return false;
  if(key!=='time')return v===old;
  const gap=Math.abs(v.minutes-old.minutes);
  return v.rest===old.rest&&Math.min(gap,1440-gap)<=SAME_MOMENT;
 });
}
export function tidyHeader(text,earlier=[],compact=false){
 text=String(text??'');
 const m=HEADER.exec(text);if(!m)return text;
 const rest=text.slice(m[0].length).replace(/^\s+/,''),fields=split(m[0]);
 const use=list=>details(compact?list.filter(compactField):list);
 const prev=earlier.map(t=>HEADER.exec(String(t??''))?.[0]).find(Boolean);
 if(prev&&rest&&attendanceKey(latestHeader([{mes:prev}]))===attendanceKey(latestHeader([{mes:m[0]}]))&&sameDetails(use(fields),use(split(prev))))return rest;
 if(!compact)return text;
 const keep=fields.filter(compactField);
 if(!keep.length||keep.length===fields.length)return text;
 return '[ '+keep.join(' | ')+' ]\n'+rest;
}
