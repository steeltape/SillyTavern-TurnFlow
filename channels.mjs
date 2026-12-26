import {aliasResolver,named,mentionAt,contactTargets,readAttendance,latestHeader} from './core.mjs';

const endVoice=/\b(?:hang(?:s|ing)? up|hung up|end(?:s|ed|ing)? (?:the |my |our |this |that |her |his |their )?(?:phone |video )?calls?|disconnect(?:s|ed)? (?:the )?(?:phone |video )?call|(?:call|line) (?:ends|ended|drops|dropped|disconnects|disconnected|goes dead|went dead|cuts out|cut out)|decline[ds]? (?:the )?call|no answer|goes to voicemail)\b/i;
const endText=/\b(?:close[ds]? (?:the |my )?(?:chat|thread|conversation|whatsapp)|stop(?:ped)? (?:texting|messaging)|end(?:ed)? (?:the )?(?:chat|conversation))\b/i;
const future=/\b(?:never|don.t|won.t|didn.t|do not|not|might|could|will|should|going to|gonna|want to|plan to|about to|almost|nearly|without|threat\w* to)\s*$/i;
const refused=/\b(?:don.t|didn.t|do not|never|won.t|not|might|should|want to|plan to|going to|gonna|will)\s+(?:call|text|message|dial|send|phone|hang|end|put|switch|close)\b/i;
const channelNames=['phone','video','message'];
const voice=x=>x.channel!=='message';
const describe=links=>Object.values(links).map(x=>({name:x.name,channel:x.channel,shared:!!x.shared,pending:!!x.pending}));
// Strip scene headers so a status line is never read as a hang-up or a new contact.
const body=text=>String(text??'').replace(/\[[^\]]*\b(?:Present|Cast\s+status)\s*:[^\]]*\]/igu,'').replace(/^.*\b(?:Present|Cast\s+status)\s*:.*$/gimu,'');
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
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const notNow=/\b(?:yesterday|tomorrow|later|earlier|ago|before|used to|had|if|might|would|could|should|never|wish\w*|hop(?:e|es|ed|ing)|remember\w*|last (?:night|week|time))\b|n['’]t\b/i;
// Real new contact with this person: a call or message happening now, not a mention of one.
function contacted(text,c,roster){
 if(direct(text,roster).some(x=>x.id===c.id))return true;
 const n='(?:'+[c.name,c.name.split(/\s+/)[0]].filter(a=>aliasResolver(roster)(a)===c.id).map(escape).join('|')+')';
 if(n==='(?:)')return false;
 const rx=new RegExp('(?<![\\p{L}\\p{N}_])'+n+'(?:\\s+(?:is|starts?|started|just|\\p{L}+ly))*\\s+(?:(?:video[ -]?)?call(?:s|ed|ing)?|text(?:s|ed|ing)?|messag(?:es|ed|ing)|r(?:ings?|ang|inging)|pick(?:s|ed)? up|answer(?:s|ed)? (?:the |her |his |their )?(?:phone|call)|sen(?:ds?|t)\\b[^.!?]{0,25}\\b(?:text|message|photo|picture))\\b|\\b(?:call|text|message|reply)\\s+from\\s+'+n+'(?![\\p{L}\\p{N}_])','iu');
 return text.split(/(?<=[.!?\n])/).some(s=>rx.test(s)&&!notNow.test(s)&&!ended(s,'phone')&&!ended(s,'message'));
}
// Which connections does this text end? Each ending is tied to its own clause, so hanging up on one
// person leaves other calls alone. speakerId is the replying character, or null for the user's message.
function endings(text,links,roster,speakerId=null){
 const clean=body(text),all=Object.values(links??{}),out=new Set();
 const names=roster.flatMap(c=>[c.name,c.name.split(/\s+/)[0]]).sort((a,b)=>b.length-a.length).map(escape).join('|');
 let before='';
 for(const sentence of clean.split(/(?<=[.!?\n])/)){
  if(!/\?["”'*\s]*$/.test(sentence))for(const clause of sentence.split(/[,;]|\b(?:but|while|whereas|then)\b/i)){
   for(const channel of ['phone','message']){
    const pool=all.filter(l=>voice(l)===(channel==='phone'));
    if(!pool.length||!ended(clause,channel))continue;
    const inPool=t=>named(t,roster).filter(id=>pool.some(l=>l.id===id));
    const m=(channel==='message'?endText:endVoice).exec(clause);
    // "hung up on Mira", "ended the call with Mira and Ben"
    const target=new RegExp('^\\s*(?:on|with)\\s+(?:both\\s+)?((?:'+names+')(?:\\s+(?:and|&)\\s+(?:'+names+'))*)(?![\\p{L}\\p{N}_])','iu').exec(clause.slice(m.index+m[0].length));
    let ids=target?inPool(target[1]):[];
    if(!ids.length)ids=inPool(clause.slice(0,m.index));
    if(!ids.length)ids=inPool(clause);
    if(!ids.length&&pool.some(l=>l.id===speakerId))ids=[speakerId];
    if(!ids.length&&!/\b(?:landline|other (?:phone|line|call))\b/i.test(clause)){
     const anywhere=inPool(clean),theCall=/\bthe (?:\w+ )?(?:call|line)\b/i.test(clause)&&!/declin/i.test(clause);
     if(anywhere.length===1)ids=anywhere;
     else if(anywhere.length){
      // Nearest person named before the ending.
      const lead=before+sentence.slice(0,sentence.indexOf(clause));
      const near=[...lead.matchAll(new RegExp('(?<![\\p{L}\\p{N}_])(?:'+names+')(?![\\p{L}\\p{N}_])','giu'))].map(x=>inPool(x[0])[0]).filter(Boolean).pop();
      if(near)ids=[near];
     }else if(speakerId===null)ids=pool.map(l=>l.id);
     else if(pool.every(l=>l.shared)||pool.length===1&&theCall)ids=pool.map(l=>l.id);// everyone on the speakerphone
    }
    ids.forEach(id=>out.add(id));
   }
  }
  before+=sentence;
 }
 return [...out];
}
// Reconcile saved links with the latest scene header. Pure and deterministic: no model request.
// A header that explicitly says the person is gone ("Mira hung up") ends the link at once, also in the
// round it started. A header that tracks remote people (a Cast status or Remote field, or a user-written
// header) and merely stops listing them ends it only after the opening round. This lets preset status
// lines end calls when TurnFlow's own header is off, without an incomplete header dropping a new call.
// Silence never ends a connection. After an ending, a header that still says remote (often a copied
// status line) is ignored until the messages since then show new contact with that person.
export function reconcile({chat=[],header,states,links={},ended:closed={},overrides={},roster=[]}){
 states={...states};links={...links};closed={...closed};
 const at=header?chat[header.index]:null;
 const tracked=!!at&&(header.cast!==null||!!at.is_user);
 const userBetween=(from,to)=>chat.slice(from+1,to).some(m=>m?.is_user&&!m?.is_system);
 // With everyone assumed present, only a person the header itself calls gone comes out absent.
 const said=header?readAttendance(header,roster,Object.fromEntries(roster.map(c=>[c.id,'present']))):{};
 for(const c of roster){
  const id=c.id;
  if(overrides?.[id]&&overrides[id]!=='absent')continue;
  const link=links[id];
  if(link){
   const since=Number.isInteger(link.since)?link.since:-1;
   // A private text must not keep a character remote when a new main-scene header explicitly
   // places them here. Protect a genuinely new text sent to someone already in the room.
   const here=['present','entering','leaving','idle'].includes(states[id]);
   const previous=header&&link.channel==='message'?latestHeader(chat.slice(0,Math.max(0,since))):null;
   const physicallyListed=header&&named(header.present??'',roster).includes(id)&&here;
   const newlyHere=link.channel==='message'&&physicallyListed&&
    (!previous||!named(previous.present??'',roster).includes(id)||readAttendance(previous,roster)[id]==='remote');
   if(header&&header.index>since&&(said[id]==='absent'||newlyHere||tracked&&states[id]!=='remote'&&(at.is_user||userBetween(since,header.index)))){
    delete links[id];closed[id]=header.index;if(said[id]==='absent')states[id]='absent';continue;
   }
   if(!c.muted)states[id]='remote';
   continue;
  }
  const end=closed[id];
  if(!Number.isInteger(end)||states[id]!=='remote'||!header)continue;
  if(header.index<=end){states[id]='absent';continue;}// header predates the ending
  const fresh=chat.slice(end+1,header.index+1).some(m=>contacted(body(m?.mes),c,roster));
  if(fresh)delete closed[id];
  else states[id]='absent';
 }
 return {states,links,ended:closed};
}
const GROUP=' Group text chats use "group", never "links". When the story puts two or more cast members in one text chat, add "group":{"members":["exact-id"],"evidence":"exact quote that shows it"} with everyone in it. A member is someone the chat contains, is addressed to, was added, or who writes in it. Someone only talked about is not a member. If the text names the members, list exactly those, also when it says everyone. Only if it puts the whole cast in without naming them, use "members":[] and "everyone":true. Send "group" again only when membership changes, with an empty list when the chat is over. A chat is a shared conversation and its members are present in it. Apply the same participation rules to them as to people in the room: they may answer the user or each other, react unaddressed or stay silent. Members who are elsewhere stay there, so give them no update or link for writing in the chat. Of the main scene they know only what is sent in the chat. Members who are together also hear each other, and may speak there or in the chat. People outside the chat do not see it.';
// Sent only once there is a group chat. A plan that opens one counts as a moment in the chat.
const TALK=' Membership does not let anyone hear the scene, so always add "talk" for the latest moment: "scene" when it is in person or a private call or text, and not sent to the chat; "chat" when it is written or read in the chat; "both" when the story has both going on. When talk is scene, do not select members who are elsewhere. The exception is one who has a reason of their own to send a new message now: add "texts":["exact-id"]. A private text to one member is a link with "private":true. If a member arrives in person, add "inPerson":true to that update. If the story shows that a member marked present is elsewhere, report absent.';
export const groupRule=group=>' Group text chat now: '+JSON.stringify(group?.members??[])+'.'+GROUP+(group?.members?.length?TALK:'');
const list=names=>names.length?names.join(', '):'nobody';
export function groupNote(group,roster,id,links={}){
 const members=roster.filter(c=>group?.members?.includes(c.id));
 if(!members.length)return '';
 const others=members.filter(c=>c.id!==id).map(c=>c.name),me=members.find(c=>c.id===id);
 if(!me)return ' '+list(others)+' are in a group text chat. You are not in it and cannot see it unless someone shows you.';
 const here=['present','entering','leaving','idle'].includes(me.status),also=' You are also in a group text chat with the user and '+list(others)+'. ';
 if(links?.[id])return also+'This conversation is private, not in that chat.';
 if(here&&group.now==='scene')return also+'The conversation now is in person. Those who are not here do not hear it.';
 if(!here&&group.now==='scene')return ' You are in a group text chat with the user and '+list(others)+'. Everyone in it sees what is sent there. You are not in the main scene and do not know what is happening there. You are where the story last placed you, with anyone it placed there. Send the chat a new message of your own.';
 return ' You are in a group text chat with the user and '+list(others)+'. Everyone in it sees what is sent there. '+(here?'You are also in the main scene and know what happens there. Speak and act there, write in the chat, or both, whichever fits.':'You are not in the main scene. You are where the story last placed you, with anyone it placed there. Act and talk face to face there, write in the chat, or both. Of the main scene you know only what was sent in the chat.');
}
// Members the player texts privately, outside the group.
export function privately(raw,roster){
 const s=String(raw),links=JSON.parse(s.slice(s.indexOf('{'),s.lastIndexOf('}')+1)).links,resolve=aliasResolver(roster);
 return new Set((Array.isArray(links)?links:[]).filter(e=>e?.private===true).map(e=>roster.some(c=>c.id===e.id)?e.id:resolve(e.id)));
}
export function withChannels(prompt,state){
 const rules=`Remote participation: active links ${JSON.stringify(describe(state.links??{}))}. In the SAME JSON add "links":[] with changes only. Each change is {"id":"cast id or newly discovered NPC name","action":"outgoing|incoming|answer|continue|share|private|end|initiate","channel":"phone|video|message","evidence":"exact quote from latestUser"}. Resolve indirect references using recent context only when unambiguous. Include the contact in speakers when an answer is due. Track incoming/outgoing calls, video, WhatsApp, photos, texts, speakerphone and hangups. The story can be in any language. An unanswered incoming call only rings; use answer only when the player accepts it. Never answer for the player. For an active conversation use continue when addressed, share for speakerphone or showing a text, private to stop sharing. End only the relevant connection. No contact from mere mentions, intentions, refusals or missed calls. Offstage characters may initiate a plausible incoming contact only when the latest user scene provides a clear story cue, such as an expected update, and the person is selected to speak; mark that with "basis":"expected". Never invent a connection just because someone is elsewhere. If a call, ring, buzz or message has no named sender, leave the sender open and add no link. Nearby people can hear a speakerphone, not private remote dialogue. A text stays private unless explicitly shown. No real communications.${groupRule(state.groupChat)}`;
 return {...prompt,prompt:prompt.prompt.replace('\nSCENE DATA:\n','\n'+rules+'\nSCENE DATA:\n')};
}
export function route({raw='',chat,index,roster,state,plan,explicit,forced}){
 const text=String(chat[index].mes);
 const links={...state.links},changes=new Map(),closed=new Set(),endedAt={...state.ended};
 const resolve=aliasResolver(roster);
 const get=id=>roster.find(c=>c.id===id);
 const known=id=>get(id)?id:resolve(id);
 const usable=c=>c&&!c.muted&&(!c.overridden||['remote','absent'].includes(c.status));
 function close(id){
  delete links[id];changes.delete(id);closed.add(id);endedAt[id]=index;
  if(!state.overrides?.[id])plan.states[id]='absent';
 }
 function set(id,action,channel,accepted=false){
  const c=get(id);
  if(!usable(c)||closed.has(id))return;
  const last=links[id];
  const item={id,name:c.name,channel,since:Number.isInteger(last?.since)?last.since:index,shared:last?.channel===channel&&!!last.shared,
   pending:!accepted&&channel!=='message'&&['incoming','initiate'].includes(action)&&!/(?:pick(?:ed)? up|answer(?:ed)?|accept(?:ed)?)\b/i.test(text)};
  if(action==='share'||(voice(item)&&/\b(?:on speaker(?:phone)?|turn on speakerphone)\b/i.test(text)))item.shared=true;
  if(action==='private')item.shared=false;
  links[id]=item;delete endedAt[id];
  changes.set(id,{...item,action});
  plan.states[id]='remote';
 }
 // A newly confirmed call or text, told by any character, replaces an old ending.
 for(const u of plan.updates??[])if(u.status==='remote')delete endedAt[u.id];
 let events=[];
 if(raw){
  const s=String(raw);
  const parsed=JSON.parse(s.slice(s.indexOf('{'),s.lastIndexOf('}')+1));
  if(Array.isArray(parsed.links))events=parsed.links.slice(0,16);
 }
 for(const [id,link] of Object.entries(links)){
  const c=get(id);
  if(!c)continue;
  if(!usable(c)||plan.updates?.some(u=>u.id===id&&u.status!=='remote')){delete links[id];endedAt[id]=index;continue;}
  plan.states[id]='remote';
 }
 if(!forced){
  // People who are remote only by status line can be hung up on too.
  const open={...links};
  for(const c of roster){
   if(c.status!=='remote'||!usable(c)||links[c.id]||explicit.some(e=>e.id===c.id))continue;
   const mode=state.header?.split(';').find(t=>t.toLowerCase().includes(c.name.toLowerCase().split(' ')[0]))??'';
   open[c.id]={id:c.id,name:c.name,channel:/text|message|whatsapp/i.test(mode)?'message':'phone'};
  }
  const gone=endings(text,open,roster);
  for(const id of gone)close(id);
  const namedHere=roster.filter(c=>mentionAt(text,c,roster)>=0).map(c=>c.id);
  for(const item of Object.values(links)){
   const peers=Object.values(links).filter(x=>voice(x)===voice(item));
   const targeted=peers.filter(x=>namedHere.includes(x.id));
   if(targeted.length&&!targeted.includes(item))continue;
   if(!voice(item)||refused.test(text))continue;
   if(/\b(?:off speaker(?:phone)?|turn off (?:the )?speaker(?:phone)?)\b/i.test(text))set(item.id,'private',item.channel);
   else if(/\b(?:on speaker(?:phone)?|turn on (?:the )?speaker(?:phone)?)\b/i.test(text))set(item.id,'share',item.channel);
   else if(item.pending&&/\b(?:answer|pick up|accept)\b/i.test(text))set(item.id,'continue',item.channel);
  }
  for(const e of events){
   const id=known(e?.id),c=get(id),quote=String(e?.evidence??'').trim();
   if(!usable(c)||quote.length<3||!text.includes(quote)||!channelNames.includes(e.channel)||refused.test(quote))continue;
   if(c.texting&&!c.quiet&&e.private!==true&&e.channel==='message'&&!links[id])continue;// already reachable through the group chat
   const last=links[id],act=e.action;
   if(act==='end'){if(last||c.status==='remote')close(id);continue;}
   if(ended(text,e.channel)&&(!gone.length||gone.includes(id)))continue;
   if(act==='answer'){if(last)set(id,'continue',last.channel,true);continue;}
   if(['continue','share','private'].includes(act)){
    if((last||c.status==='remote')&&(!last?.pending||/answer|pick up|picked up|accept|hello/i.test(text)))set(id,act,last?.channel??e.channel);
    continue;
   }
   if(act==='initiate'){
    if(c.status!=='absent'||!namedHere.includes(id)||e.basis!=='expected')continue;// being named is not a cue
   }else if(['incoming','outgoing'].includes(act)){
    if(act==='incoming'&&!last&&!namedHere.includes(id))continue;// an unnamed caller stays unnamed
    if(!namedHere.includes(id)&&!last){
     const recent=chat.slice(Math.max(0,index-5),index).map(m=>m.name+' '+String(m.mes).replace(/\[[^\]]*Present:[^\]]*\]/ig,'')).join('\n');
     if(mentionAt(recent,c,roster)<0)continue;
    }
   }else continue;
   set(id,act,e.channel);
  }
 }
 for(const x of explicit)if(!changes.has(x.id)||forced)set(x.id,x.action??'outgoing',x.channel);
 plan.queue=plan.queue.filter(id=>!closed.has(id));
 const contacts=[...changes.values()].sort((a,b)=>Number(explicit.some(x=>x.id===b.id))-Number(explicit.some(x=>x.id===a.id))).filter(x=>!['private','share'].includes(x.action)||plan.queue.includes(x.id)||explicit.some(e=>e.id===x.id));
 return {contacts,links,closed,ended:endedAt};
}
// A remote character narrates their own place. The room the others share is known only through the channel.
const away=channel=>' You are not in the main scene. You are where the story last placed you, with anyone it placed there, and can act and talk face to face there. Of the main scene you know only what reaches you '+(channel==='message'?'in the messages':channel==='video'?'through the video call':channel?'by voice on the call':'through your connection')+', so do not narrate it.';
export function channelNote(links,id,action,remote=false){
 const link=links?.[id];
 const all=describe(links??{});
 // Remote by the status line alone, without a tracked call or text.
 if(!all.length)return remote?away():'';
 const rules=' Fictional connections: '+JSON.stringify(all)+'. Never move remote people into the room. Local characters cannot hear private remote speech or see private texts. They may react to shared audio or messages shown to them. Nobody answers for the player.';
 if(!link)return rules+(remote?away():'');
 if(link.pending)return rules+' Describe only an incoming '+link.channel+' call from you. Leave accepting it to the player. No conversation yet.';
 return rules+' You are remote by '+link.channel+'. '+(action==='initiate'||(action==='incoming'&&link.channel==='message')?'Initiate the contact in your own voice.':'Respond naturally through that channel.')+' For messages, write the actual message. For calls, speak as yourself.'+away(link.channel);
}
export function finishLink(text,link){
 return link&&ended(body(text),link.channel);
}
// After any reply, the links that reply ended: the speaker's own, or the one the ending refers to.
export function endedBy(text,speakerId,links,roster){return endings(text,links,roster,speakerId);}
