// Token usage of the requests made while TurnFlow runs. It only reads responses SillyTavern receives anyway:
// no extra requests, nothing changed, nothing saved.
const PATH=/\/api\/backends\/[\w-]+\/generate(?:[/?]|$)/;
const num=x=>Number.isFinite(x)&&x>=0?x:0,about=text=>Math.ceil(text.length/4);
// TurnFlow's own requests are known by the fixed words it puts in them. Anything else belongs to another extension.
export const NOTE='No routing tags or speaker labels.';
const kindOf=body=>body.includes('You manage turn order')?'plan':body.includes(NOTE)||body.includes('Write a single fictional NPC turn')?'reply':null;
export function isLocal(body){
 const where=[body.custom_url,body.reverse_proxy,body.api_server].find(x=>typeof x==='string'&&x);
 let host='';try{host=new URL(where).hostname.replace(/^\[|\]$/g,'');}catch{return false;}
 return /^(?:localhost|::1|0\.0\.0\.0|127\..*|10\..*|192\.168\..*|172\.(?:1[6-9]|2\d|3[01])\..*|.*\.local(?:host)?)$/i.test(host);
}
// OpenAI, DeepSeek, OpenRouter, Claude and Gemini each name these numbers differently.
export function normalizeUsage(u){
 if(!u||typeof u!=='object')return null;
 if('promptTokenCount' in u)return {input:num(u.promptTokenCount),output:num(u.candidatesTokenCount)+num(u.thoughtsTokenCount),thinking:num(u.thoughtsTokenCount),cached:num(u.cachedContentTokenCount)};
 if('prompt_tokens' in u){
  const cached=u.prompt_cache_hit_tokens??u.prompt_tokens_details?.cached_tokens;
  return {input:num(u.prompt_tokens),output:num(u.completion_tokens),thinking:u.completion_tokens_details?.reasoning_tokens??null,cached:cached??null,...(Number.isFinite(u.cost)?{cost:u.cost}:{})};
 }
 if('input_tokens' in u)return {input:num(u.input_tokens)+num(u.cache_read_input_tokens)+num(u.cache_creation_input_tokens),output:num(u.output_tokens),thinking:null,cached:u.cache_read_input_tokens??null};
 return null;
}
// The whole answer, streamed or not: its usage if the provider sent any, and its text for an estimate if not.
export function readUsage(text){
 let usage={},out='';
 const take=d=>{
  if(!d||typeof d!=='object')return;
  Object.assign(usage,Object.fromEntries(Object.entries(d.usage??d.usageMetadata??d.message?.usage??{}).filter(([,v])=>v!=null)));
  const c=d.choices?.[0],m=c?.delta??c?.message;
  for(const t of [m?.reasoning_content??m?.reasoning,m?.content??c?.text,d.delta?.text,d.token,d.results?.[0]?.text])if(typeof t==='string')out+=t;
 };
 const parse=x=>{try{return JSON.parse(x);}catch{return null;}},whole=parse(text);
 if(whole)take(whole);else for(const line of String(text).split('\n'))if(line.startsWith('data:'))take(parse(line.slice(5)));
 return {usage:normalizeUsage(usage),out};
}
const empty=()=>({requests:0,failed:0,input:0,output:0,thinking:0,cached:0,uncached:0,unknownCache:0,estimated:0,cost:0,priced:0});
export const newMeter=()=>({round:null,rows:[],all:{},saved:0,skipped:0});
export function startRound(meter,round){if(meter.round!==round){meter.round=round;meter.rows=[];meter.saved=0;meter.skipped=0;}}
function add(t,r){
 t.requests++;if(r.failed){t.failed++;return t;}
 t.input+=r.input;t.output+=r.output;t.thinking+=num(r.thinking);
 if(r.cached==null)t.unknownCache+=r.input;else{t.cached+=r.cached;t.uncached+=Math.max(0,r.input-r.cached);}
 if(!r.measured)t.estimated++;
 if(r.cost!=null){t.cost+=r.cost;t.priced++;}
 return t;
}
export const total=rows=>rows.reduce(add,empty());
// Watch requests until the returned function is called. The request and the answer pass through untouched.
export function watch(meter,changed=()=>{},hint=()=>null){
 const before=globalThis.fetch;if(typeof before!=='function')return ()=>{};
 let on=true;
 const mine=function(input,init){
  const sent=before.apply(this,arguments);
  try{
   const url=typeof input==='string'?input:input?.url??String(input??'');
   if(on&&PATH.test(url)&&typeof init?.body==='string')record(meter,init.body,sent,changed,hint());
  }catch(e){console.debug('[TurnFlow] Usage not read:',e);}
  return sent;
 };
 globalThis.fetch=mine;
 return ()=>{on=false;if(globalThis.fetch===mine)globalThis.fetch=before;};
}
function record(meter,text,sent,changed,hint){
 let body={};try{body=JSON.parse(text);}catch{}
 const row={kind:kindOf(text)??hint??'other',local:isLocal(body),model:String(body.model??'')},rows=meter.rows,all=meter.all;
 const prompt=Array.isArray(body.messages)?body.messages.map(m=>typeof m.content==='string'?m.content:JSON.stringify(m.content??'')).join('\n'):String(body.prompt??'');
 const done=r=>{Object.assign(row,r);rows.push(row);add(all[row.kind+(row.local?':local':'')]??=empty(),row);changed();};
 sent.then(async response=>{
  if(!response?.ok)return done({failed:true});
  const copy=response.clone();let answer='';
  // A stopped reply ends its stream with an error. What arrived until then still counts.
  try{const reader=copy.body.getReader(),decoder=new TextDecoder();for(;;){const {done,value}=await reader.read();if(done)break;answer+=decoder.decode(value,{stream:true});}}catch{}
  const {usage,out}=readUsage(answer);
  done(usage?{...usage,measured:true}:{input:about(prompt),output:about(out),thinking:null,cached:null,measured:false});
 }).catch(()=>done({failed:true}));
}
const n=x=>Math.round(x).toLocaleString('en-US');
// Short lines for the panel. "about" marks anything that was not reported by the provider.
export function usageLines(meter,economy){
 const out=[],line=(name,t,where='')=>{
  const est=t.estimated===t.requests-t.failed,some=t.estimated&&!est,bits=[t.requests+(t.requests===1?' request':' requests')+(where?' ('+where+')':'')];
  if(t.failed)bits.push(t.failed+' failed');
  if(t.input)bits.push((est?'about ':'')+n(t.input)+' in'+(t.unknownCache===t.input?'':' ('+n(t.cached)+' cached, '+n(t.uncached)+' uncached'+(t.unknownCache?', '+n(t.unknownCache)+' not reported':'')+')'),(est?'about ':'')+n(t.output)+' out'+(t.thinking?' ('+n(t.thinking)+' thinking)':''));
  if(t.priced)bits.push('$'+t.cost.toFixed(4)+' charged');
  if(some)bits.push(t.estimated+' estimated');
  out.push([name,bits.join(' · ')]);
 };
 const rows=meter.rows,place=list=>{const l=list.filter(r=>r.local).length;return l===list.length?'local':l?l+' local':'online';};
 if(rows.length){
  line('This round',total(rows.filter(r=>r.kind!=='other')));
  for(const [kind,name] of [['plan','Planning'],['reply','Replies'],['other','Other extensions']]){const list=rows.filter(r=>r.kind===kind);if(list.length)line(name,total(list),place(list));}
 }
 const own=Object.entries(meter.all).filter(([k])=>!k.startsWith('other'));
 const sum=(list,local)=>list.filter(([k])=>k.endsWith(':local')===local).reduce((t,[,x])=>{for(const k of Object.keys(t))t[k]+=x[k];return t;},empty());
 for(const [name,local] of [['Online since page load',false],['Local since page load',true]]){const t=sum(own,local);if(t.requests)line(name,t);}
 const planned=rows.filter(r=>r.kind==='plan'&&r.local&&!r.failed),online=rows.some(r=>r.kind==='reply'&&!r.local);
 const moved=online?planned.reduce((a,r)=>a+r.input+r.output,0):0;
 if(economy&&(moved||meter.skipped))out.push(['Economy Mode saved',[moved?(planned.every(r=>r.measured)?'':'about ')+n(moved)+' online tokens by planning locally':'',meter.skipped?'about '+n(meter.saved)+' by skipping a follow-up check':''].filter(Boolean).join(' · ')]);
 if(!economy&&meter.skipped)out.push(['Economy Mode would save','about '+n(meter.saved)+' by skipping a follow-up check']);
 return out;
}
