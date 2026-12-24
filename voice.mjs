import {norm} from './core.mjs';
// Report when a reply contains speech explicitly tagged as another cast member's
// ("...," Ben said / Ben said, "..." / Ben: ...). Detection only: the reply is never changed.
// Returns 'none', 'mixed' (the speaker is there too, or it is unclear) or 'wrong'
// (someone else speaks and acts throughout, and nothing shows the speaker taking part).
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const VERB='(?:said|says|asked|asks|replied|replies|answered|answers|muttered|mutters|murmured|murmurs|whispered|whispers|mumbled|mumbles|snapped|snaps|shouted|shouts|yelled|yells|called|calls|cried|cries|added|adds|continued|continues|declared|declares|announced|announces|insisted|insists|protested|protests|admitted|admits|agreed|agrees|exclaimed|exclaims|demanded|demands|repeated|repeats|sighed|sighs|groaned|groans|teased|teases|warned|warns|hissed|hisses|stammered|stammers|drawled|drawls|quipped|quips|blurted|blurts|remarked|remarks|observed|observes)';
// "looked at Maya" is about the speaker, not by them.
const TOWARD='(?:at|to|toward|towards|for|with|from|past|beside|behind|on|of|over|by|near|about|against|around)';
const PAD='(?:\\s|<[^>]+>|[*_])*';
const tokens=name=>norm(name).split(/\s+/).filter(t=>t.length>2);
const alt=list=>'(?:'+[...list].sort((a,b)=>b.length-a.length).map(esc).join('|')+')';
export function voiceCheck(text,self,others=[]){
 const mine=tokens(self),own=[...new Set([norm(self),...mine])].filter(Boolean),count=new Map();
 others=others.filter(o=>norm(o)&&norm(o)!==norm(self));
 for(const o of others)for(const t of new Set(tokens(o)))count.set(t,(count.get(t)??0)+1);
 // Any unambiguous part of a name counts, so "Yamazaki Aida" is recognised as Aida.
 const theirs=[...new Set([...others.map(norm),...[...count].filter(([t,n])=>n===1&&!mine.includes(t)).map(([t])=>t)])];
 if(!theirs.length||!own.length)return 'none';
 const them=alt(theirs);
 const after=new RegExp('^'+PAD+'(?:'+them+'(?:\\s+\\p{L}+ly)?\\s+'+VERB+'|'+VERB+'\\s+'+them+')(?![\\p{L}\\p{N}])','iu');
 const before=new RegExp('(?<![\\p{L}\\p{N}])'+them+'(?:\\s+\\p{L}+ly)?\\s+'+VERB+'(?:\\s[^.!?\\n]{0,60})?[,:]'+PAD+'$','iu');
 const label=new RegExp('^'+PAD+them+PAD+'[:：]','iu');
 const comma=new RegExp('^'+PAD+them+'\\s+(?!had(?![\\p{L}]))\\p{Ll}','u');// "...," Ben managed
 const lead1=new RegExp('^'+PAD+them+'(?![\\p{L}\\p{N}])','iu');
 // theirs: untagged speech in a paragraph about the other character. other: speech with no clear owner.
 let foreign=0,theirsToo=0,other=0,narration='',current=false,led=0,pars=0;
 for(const par of String(text??'').split(/\n+/)){
  if(!par.trim()||/^\s*\**\s*\[/.test(par))continue;
  pars++;
  if(label.test(par)){foreign++;current=true;led++;continue;}
  if((par.match(/"/g)??[]).length%2){other++;continue;}// unbalanced quotes: do not guess
  const quotes=[...par.matchAll(/"[^"]*"|“[^”]*”/g)].map(m=>[m.index,m.index+m[0].length]);
  let own='',from=0;for(const [start,end] of quotes){own+=par.slice(from,start)+' ';from=end;}own+=par.slice(from);
  if(lead1.test(own.trim()))current=true;
  else if(own.trim()&&!/^[\s*_]*(?:she|he|they|her|his|their)\b/i.test(own))current=false;
  const about=current&&!!own.trim();if(about)led++;
  let at=0,said='';
  quotes.forEach(([start,end],i)=>{
   const lead=par.slice(at,start),tail=par.slice(end,quotes[i+1]?.[0]??par.length);
   said+=lead+' ';at=end;
   if(after.test(tail)||before.test(lead)||/[,，]["”]$/.test(par.slice(start,end))&&comma.test(tail))foreign++;else if(about)theirsToo++;else other++;
  });
  said+=par.slice(at)+' ';
  // In a paragraph about someone else, *I need sleep* is their thought.
  narration+=(about?said.replace(/\*[^*]*\bI\b[^*]*\*/g,' '):said)+'\n';
 }
 // Any sign of the speaker, or a pronoun that could be them, makes ownership unclear.
 const firstOther=narration.search(new RegExp('(?<![\\p{L}\\p{N}])'+them+'(?![\\p{L}\\p{N}])','iu'));
 const early=firstOther<0?narration:narration.slice(0,firstOther);
 const acting=narration.replace(new RegExp('(?<![\\p{L}])'+TOWARD+'\\s+'+alt(own)+'(?![\\p{L}\\p{N}])','giu'),' ');
 const present=new RegExp('(?<![\\p{L}\\p{N}])'+alt(own)+'(?![\\p{L}\\p{N}])','iu').test(acting)||/\bI\b/.test(narration)||/\b(?:she|he|they)\b/i.test(early);
 // Nothing is attributed, but the whole reply follows someone else.
 if(!foreign)return !present&&led>1&&led===pars?'mixed':'none';
 return present||other&&foreign+theirsToo<=other?'mixed':'wrong';
}
