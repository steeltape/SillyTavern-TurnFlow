import {aliasResolver,named,contactTargets} from './core.mjs';

const endVoice=/\b(?:hang(?:s|ing)? up|hung up|end(?:s|ed|ing)? (?:the |my |our )?(?:video )?call|call (?:ends|ended|drops|dropped|disconnects|disconnected)|decline[ds]? (?:the )?call|no answer|goes to voicemail)\b/i;
const endText=/\b(?:close[ds]? (?:the |my )?(?:chat|thread|conversation|whatsapp)|stop(?:ped)? (?:texting|messaging)|end(?:ed)? (?:the )?(?:chat|conversation))\b/i;
const future=/\b(?:never|don.t|won.t|didn.t|do not|not|might|could|will|should|going to|gonna|want to|plan to|about to)\s*$/i;
const refused=/\b(?:don.t|didn.t|do not|never|won.t|not|might|should|want to|plan to|going to|gonna|will)\s+(?:call|text|message|dial|send|phone|hang|end|put|switch|close)\b/i;
const channelNames=['phone','video','message'];
const voice=x=>x.channel!=='message';
const describe=links=>Object.values(links).map(x=>({name:x.name,channel:x.channel,shared:!!x.shared,pending:!!x.pending}));
const channelCue=/\b(?:call\w*|phon\w*|text\w*|message\w*|messaging|dial\w*|ring\w*|rang|speaker\w*|whatsapp\w*|video|facetime|dm|send\w*|sent|reply|replied|line|inbox|buzz\w*|pick\w* up|answer\w*)\b/i;
function ended(text,channel){
 const m=(channel==='message'?endText:endVoice).exec(text);
 return !!m&&!future.test(text.slice(0,m.index));
}
export function direct(text,list){
 const found=contactTargets(text,list).filter(x=>!ended(text,x.channel));
 const aliases=aliasResolver(list);
 for(const c of list){
  for(const alias of new Set([c.name,c.name.split(/\s+/)[0]])){
   if(aliases(alias)!==c.id)continue;
   const n=alias.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
   const incoming=new RegExp('(?:^|[^\\p{L}\\p{N}_])'+n+'\\s+(?:(video[ -]?)?call(?:s|ed|ing)?|phone[ds]?|text(?:s|ed|ing)?|message[ds]?|whatsapp(?:s|ed)?)\\s+me\\b','iu').exec(text);
   if(incoming&&!refused.test(text)){
    const channel=incoming[1]?'video':/text|message|whatsapp/i.test(incoming[0])?'message':'phone';
    if(!ended(text,channel))found.push({id:c.id,channel,index:incoming.index,action:'incoming'});
   }
   const formats=[
    ['video','(?:video[ -]?call(?:ed|ing)?|facetime)\\s+'],
    ['message','(?:send|sent|sending)\\s+(?:(?:a|an|the)\\s+)?(?:text|message|photo|picture|dm|whatsapp(?: message)?)\\s+to\\s+'],
    ['message','(?:send|sent|sending)\\s+',"(?:\\s+(?:a |the )?(?:message|text|photo|picture|dm|whatsapp)\\b)"],
    ['phone','(?:dial|dialed|dialling)\\s+',"(?:['’]s (?:phone|number))"],
   ];
   for(const [channel,prefix,suffix=''] of formats){
    const m=new RegExp('\\b'+prefix+n+'(?=$|[^\\p{L}\\p{N}_])'+suffix,'iu').exec(text);
    if(!m||future.test(text.slice(0,m.index))||ended(text,channel))continue;
    const old=found.find(x=>x.id===c.id);
    if(!old)found.push({id:c.id,channel,index:m.index});
    else if(channel==='video')old.channel='video';
   }
  }
 }
 return found.sort((a,b)=>a.index-b.index);
}
export function withChannels(prompt,state){
 const rules=`Remote participation: active links ${JSON.stringify(describe(state.links??{}))}. In the SAME JSON add "links":[] with changes only. Each change is {"id":"cast id or newly discovered NPC name","action":"outgoing|incoming|continue|share|private|end|initiate","channel":"phone|video|message","evidence":"exact quote from latestUser"}. Resolve indirect references using recent context only when unambiguous. Include the contact in speakers when an answer is due. Track incoming/outgoing calls, video, WhatsApp, photos, texts, speakerphone and hangups. An unanswered incoming call only rings. Never answer for the player. For an active conversation use continue when addressed, share for speakerphone or showing a text, private to stop sharing. End only the relevant connection. No contact from mere mentions, intentions, refusals or missed calls. Offstage characters may initiate a plausible incoming contact only when the latest user scene provides a clear story cue, such as an expected update, and the person is selected to speak. Never invent a connection just because someone is elsewhere. Nearby people can hear a speakerphone, not private remote dialogue. A text stays private unless explicitly shown. No real communications.`;
 return {...prompt,prompt:prompt.prompt.replace('\nSCENE DATA:\n','\n'+rules+'\nSCENE DATA:\n')};
}
export function route({raw='',chat,index,roster,state,plan,explicit,forced}){
 const text=String(chat[index].mes);
 const links={...state.links},changes=new Map(),closed=new Set();
 const resolve=aliasResolver(roster);
 const get=id=>roster.find(c=>c.id===id);
 const known=id=>get(id)?id:resolve(id);
 const usable=c=>c&&!c.muted&&(!c.overridden||c.status==='remote');
 function close(id){
  delete links[id];changes.delete(id);closed.add(id);
  if(!state.overrides[id])plan.states[id]='absent';
 }
 function set(id,action,channel){
  const c=get(id);
  if(!usable(c)||closed.has(id))return;
  const last=links[id];
  const item={id,name:c.name,channel,shared:last?.channel===channel&&!!last.shared,
   pending:channel!=='message'&&['incoming','initiate'].includes(action)&&!/(?:pick(?:ed)? up|answer(?:ed)?|accept(?:ed)?)\b/i.test(text)};
  if(action==='share'||(voice(item)&&/\b(?:on speaker(?:phone)?|turn on speakerphone)\b/i.test(text)))item.shared=true;
  if(action==='private')item.shared=false;
  links[id]=item;
  changes.set(id,{...item,action});
  plan.states[id]='remote';
 }
 let events=[];
 if(raw){
  const s=String(raw);
  const parsed=JSON.parse(s.slice(s.indexOf('{'),s.lastIndexOf('}')+1));
  if(Array.isArray(parsed.links))events=parsed.links.slice(0,16);
 }
 for(const [id,link] of Object.entries(links)){
  const c=get(id);
  if(!c)continue;
  if(!usable(c)||plan.updates?.some(u=>u.id===id&&u.status!=='remote')){delete links[id];continue;}
  plan.states[id]='remote';
 }
 if(!forced){
  for(const c of roster){
   if(c.status!=='remote'||!usable(c)||links[c.id]||explicit.some(e=>e.id===c.id))continue;
   if(ended(text,'phone')||ended(text,'message')){
    const mode=state.header?.split(';').find(t=>t.toLowerCase().includes(c.name.toLowerCase().split(' ')[0]))??'';
    const kind=/text|message|whatsapp/i.test(mode)?'message':'phone';
    if(ended(text,kind)&&(!named(text,roster).length||named(text,roster).includes(c.id)))close(c.id);
   }
  }
  const namedHere=named(text,roster);
  for(const item of Object.values(links)){
   const peers=Object.values(links).filter(x=>voice(x)===voice(item));
   const targeted=peers.filter(x=>namedHere.includes(x.id));
   if(targeted.length&&!targeted.includes(item))continue;
   if(ended(text,item.channel)){close(item.id);continue;}
   if(!voice(item)||refused.test(text))continue;
   if(/\b(?:off speaker(?:phone)?|turn off (?:the )?speaker(?:phone)?)\b/i.test(text))set(item.id,'private',item.channel);
   else if(/\b(?:on speaker(?:phone)?|turn on (?:the )?speaker(?:phone)?)\b/i.test(text))set(item.id,'share',item.channel);
   else if(item.pending&&/\b(?:answer|pick up|accept)\b/i.test(text))set(item.id,'continue',item.channel);
  }
  for(const e of events){
   const id=known(e?.id),c=get(id),quote=String(e?.evidence??'').trim();
   if(!usable(c)||quote.length<3||!text.includes(quote)||!channelNames.includes(e.channel)||refused.test(quote))continue;
   const last=links[id],act=e.action;
   if(act==='end'){if((last||c.status==='remote')&&/hang|hung|end|close|disconnect|drop|stop|declin|voicemail|bye|cut off|lost|finished|no answer|log off/i.test(quote))close(id);continue;}
   if(ended(text,e.channel))continue;
   if(['continue','share','private'].includes(act)){
    if((last||c.status==='remote')&&(!last?.pending||/answer|pick up|picked up|accept|hello/i.test(text)))set(id,act,last?.channel??e.channel);
    continue;
   }
   if(act==='initiate'){
    if(c.status!=='absent'||!/(?:expect|update|news|promis|waiting|check[ -]?in|hear from|report|ring|buzz|notification|await)/i.test(quote))continue;
   }else if(['incoming','outgoing'].includes(act)){
    if(!channelCue.test(quote))continue;
    if(!namedHere.includes(id)&&!last){
     const recent=chat.slice(Math.max(0,index-5),index).map(m=>m.name+' '+String(m.mes).replace(/\[[^\]]*Present:[^\]]*\]/ig,'')).join('\n');
     if(!named(recent,roster).includes(id))continue;
    }
   }else continue;
   set(id,act,e.channel);
  }
 }
 for(const x of explicit)if(!changes.has(x.id)||forced)set(x.id,x.action??'outgoing',x.channel);
 plan.queue=plan.queue.filter(id=>!closed.has(id));
 const contacts=[...changes.values()].sort((a,b)=>Number(explicit.some(x=>x.id===b.id))-Number(explicit.some(x=>x.id===a.id))).filter(x=>!['private','share'].includes(x.action)||plan.queue.includes(x.id)||explicit.some(e=>e.id===x.id));
 return {contacts,links,closed};
}
export function channelNote(links,id,action){
 const link=links?.[id];
 const all=describe(links??{});
 if(!all.length)return '';
 const rules=' Fictional connections: '+JSON.stringify(all)+'. Never move remote people into the room. Local characters cannot hear private remote speech or see private texts. They may react to shared audio or messages shown to them. Nobody answers for the player.';
 if(!link)return rules;
 if(link.pending)return rules+' Describe only an incoming '+link.channel+' call from you. Leave accepting it to the player. No conversation yet.';
 return rules+' You are remote by '+link.channel+'. '+(action==='initiate'||(action==='incoming'&&link.channel==='message')?'Initiate the contact in your own voice.':'Respond naturally through that channel.')+' For messages, write the actual message. For calls, speak as yourself. Keep Cast status accurate.';
}
export function finishLink(text,link){
 return link&&ended(String(text).replace(/\[[^\]]*Present:[^\]]*\]/ig,''),link.channel);
}
