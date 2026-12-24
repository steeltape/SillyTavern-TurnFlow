// Optional: a label and thin frame around replies that arrive by call or text. Off by default.
// It only reads what TurnFlow already tracks. The label is kept beside the message (message.extra), never in its text,
// so no prompt contains it. Nothing here affects who speaks.
import {mentionAt,named} from './core.mjs';
export const LABELS={person:'👥 In person',group:'💬 Group text',text:'✉️ Private text',call:'📞 Phone call',video:'📹 Video call',remote:'📡 Remote'};
const KEY='turnFlowChannel',FLAG='data-turnflow-channel',LABEL='data-turnflow-label';
const kindOf=text=>/\bvideo/i.test(text)?'video':/\b(?:text|message|chat)/i.test(text)?'text':/\b(?:phone|call)/i.test(text)?'call':null;
// How this speaker is reached right now. Empty for a normal reply in the scene. place: the header is the speaker's own
// and describes where they are, so everyone it calls remote is reached from there.
export function channelOf(speaker,links,header,{user='',roster=[],place=false}={}){
 const link=links?.[speaker.id],out=[];
 if(link)out.push({phone:'call',video:'video',message:'text'}[link.channel]??'remote');
 else if(speaker.texting&&!speaker.quiet)out.push('group');
 else if(speaker.status==='remote'){
  const parts=(header?.cast??'').split(/;|\n/),about=name=>parts.filter(x=>name&&mentionAt(x,{id:speaker.name===name?speaker.id:'',name},roster)>=0);
  const texted=place?named(parts.filter(x=>kindOf(x)==='text').join('; '),roster).length:0;
  const kind=[...about(speaker.name),...about(user),...(place?parts:[])].map(kindOf).find(Boolean);
  out.push(kind==='text'&&(speaker.texting||texted>1)?'group':kind??'remote');
 }
 if(out.length&&['present','entering','leaving','idle'].includes(speaker.status))out.unshift('person');
 return out;
}
export function mark(message,channels){
 if(!channels.length)return false;
 message.extra={...message.extra,[KEY]:channels};
 const swipe=message.swipe_info?.[message.swipe_id];if(swipe)swipe.extra={...swipe.extra,[KEY]:channels};
 return true;
}
export function labelOf(message){
 const list=message?.extra?.[KEY];
 return Array.isArray(list)?list.filter(x=>Object.hasOwn(LABELS,x)):[];
}
// Label the messages on screen, or take the labels off. Only attributes are set; style.css draws them.
export function paint(chat,on){
 for(const node of document.querySelectorAll?.('#chat .mes[mesid]')??[]){
  const list=on?labelOf(chat?.[Number(node.getAttribute('mesid'))]):[];
  if(!list.length){if(node.hasAttribute(LABEL)){node.removeAttribute(LABEL);node.removeAttribute(FLAG);node.style.removeProperty('--turnflow-label');}continue;}
  const text=list.map(x=>LABELS[x]).join(' + ');
  if(node.getAttribute(LABEL)!==text){node.setAttribute(LABEL,text);node.setAttribute(FLAG,list.at(-1));node.style.setProperty('--turnflow-label',JSON.stringify(text));}
 }
}
