import {norm} from './core.mjs';
// Keep each message to its own character. Runs after generation: no request, no prompt tokens.
// Only speech explicitly tagged as another cast member's is removed ("...," Ben said / Ben said, "..." / Ben: ...).
// Descriptions of other people, reported speech inside a line and untagged speech are left alone.
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const VERB='(?:said|says|asked|asks|replied|replies|answered|answers|muttered|mutters|murmured|murmurs|whispered|whispers|mumbled|mumbles|snapped|snaps|shouted|shouts|yelled|yells|called|calls|cried|cries|added|adds|continued|continues|declared|declares|announced|announces|insisted|insists|protested|protests|admitted|admits|agreed|agrees|exclaimed|exclaims|demanded|demands|repeated|repeats|sighed|sighs|groaned|groans|teased|teases|warned|warns|hissed|hisses|stammered|stammers|drawled|drawls|quipped|quips|blurted|blurts|remarked|remarks|observed|observes|told|tells)';
const PAD='(?:\\s|<[^>]+>|[*_])*';
const tokens=name=>norm(name).split(/\s+/).filter(t=>t.length>2);
export function keepOwnVoice(text,self,others=[]){
 text=String(text??'');
 const mine=tokens(self),count=new Map();
 for(const o of others)for(const t of new Set(tokens(o)))count.set(t,(count.get(t)??0)+1);
 // Any unambiguous part of a name counts, so "Yamazaki Aida" is recognised as Aida.
 const theirs=[...new Set([...others.map(norm).filter(n=>n&&n!==norm(self)),...[...count].filter(([t,n])=>n===1&&!mine.includes(t)).map(([t])=>t)])];
 if(!theirs.length)return {text,removed:[]};
 const alt=list=>'(?:'+[...list].sort((a,b)=>b.length-a.length).map(esc).join('|')+')';
 const after=n=>new RegExp('^'+PAD+'(?:'+n+'(?:\\s+\\p{L}+ly)?\\s+'+VERB+'|'+VERB+'\\s+'+n+')(?![\\p{L}\\p{N}])','iu');
 const before=n=>new RegExp('(?<![\\p{L}\\p{N}])'+n+'(?:\\s+\\p{L}+ly)?\\s+'+VERB+'(?:\\s[^.!?\\n]{0,60})?[,:]'+PAD+'$','iu');
 const them=alt(theirs),own=[norm(self),...mine].filter(Boolean),me=own.length?'(?:'+alt(own)+'|I|she|he|they)':'(?:I|she|he|they)';
 const label=new RegExp('^'+PAD+them+PAD+':','iu');
 const foreign=[after(them),before(them)],ours=[after(me),before(me)],removed=[];
 const parts=text.split(/(\n+)/).map(par=>{
  if(!par.trim()||/^\s*\[/.test(par))return par;
  if(label.test(par)){removed.push(par);return '';}
  if((par.match(/"/g)??[]).length%2)return par;// unbalanced quotes: do not guess
  const quotes=[...par.matchAll(/"[^"]*"|“[^”]*”/g)].map(m=>[m.index,m.index+m[0].length]);
  let owner=null;
  const owners=quotes.map(([start,end],i)=>{
   const lead=par.slice(i?quotes[i-1][1]:0,start),tail=par.slice(end,quotes[i+1]?.[0]??par.length);
   if(foreign[0].test(tail)||foreign[1].test(lead))owner='them';
   else if(ours[0].test(tail)&&owner!=='them'||ours[1].test(lead)&&owner!=='them'||new RegExp('(?<![\\p{L}])'+(own.length?alt(own):'I')+'(?![\\p{L}])','iu').test(lead+tail))owner='me';
   return owner;
  });
  let out='',at=0;
  for(let i=0;i<quotes.length;i++){
   if(owners[i]!=='them')continue;
   let j=i;while(j+1<quotes.length&&owners[j+1]==='them')j++;
   const intro=par.slice(at,quotes[i][0]),match=foreign[1].exec(intro);
   // Untagged words before the first foreign quote are that speaker's own lead-in.
   const from=match?at+match.index:i===0?0:quotes[i][0];
   const to=j+1<quotes.length?quotes[j+1][0]:par.length;
   out+=par.slice(at,Math.max(at,from));removed.push(par.slice(from,to));at=to;i=j;
  }
  return (out+par.slice(at)).trimEnd();
 });
 if(!removed.length)return {text,removed};
 const clean=parts.join('').replace(/\n{3,}/g,'\n\n').trim();
 return {text:clean,removed};
}
