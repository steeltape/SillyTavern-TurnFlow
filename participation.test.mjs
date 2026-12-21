import assert from 'node:assert/strict';
import {DEFAULTS,rosterFrom,makePrompt,makeReactionPrompt,reactionCandidates,parsePlan,participationRule} from './core.mjs';
const chars=[
 {avatar:'finn.png',name:'Finn',description:'Playful pilot',personality:'Cheeky'},
 {avatar:'ada.png',name:'Ada',description:'Mischievous mechanic',personality:'Teases Finn'},
 {avatar:'nora.png',name:'Nora',personality:'Affectionate and witty toward Rowan and the crew',talkativeness:0.7},
 {avatar:'sage.png',name:'Sage',personality:'Enjoys playful banter and reacts to her friends'},
 {avatar:'tess.png',name:'Tess',personality:'Reserved'},
 {avatar:'ivy.png',name:'Ivy',personality:'Quiet'},
];
const roster=rosterFrom({members:chars.map(c=>c.avatar),disabled_members:[]},chars).map(c=>({...c,status:'present'}));
const chat=[{is_user:true,mes:'"Finn, you rascal!" I say teasingly.'},{is_user:false,name:'Finn',original_avatar:'finn.png',mes:'"Hey!"'},{is_user:false,name:'Ada',original_avatar:'ada.png',mes:'"Oh dear!"'}];
assert.equal(DEFAULTS.participation,'natural');
assert.equal(DEFAULTS.reactionCheck,true);
assert.ok(participationRule('reserved').includes('necessary speaker'));
assert.ok(participationRule('lively').includes('interjections'));
const main=makePrompt({roster,chat,lastUserIndex:0,max:0,participation:'natural',lore:[{title:'Family',content:'Nora and Sage know Finn and Ada well.'}]});
assert.ok(main.prompt.includes('playful insult'));
assert.ok(main.prompt.includes('Affectionate and witty'));
assert.ok(main.prompt.includes('talkativeness":0.7'));
assert.ok(main.prompt.includes('Nora and Sage know Finn'));
const done=new Set(['finn.png','ada.png']);
const next=reactionCandidates(roster,done,0);
assert.equal(next.limit,4);
assert.deepEqual(next.roster.map(c=>c.id),['nora.png','sage.png','tess.png','ivy.png']);
const rp=makeReactionPrompt({roster:next.roster,allRoster:roster,chat,lastUserIndex:0,max:next.limit,participation:'natural'});
assert.ok(rp.prompt.includes('Oh dear!'));
assert.ok(rp.prompt.includes('Do not revisit direct answers'));
const states=Object.fromEntries(roster.map(c=>[c.id,c.status]));
const result=parsePlan(JSON.stringify({speakers:['nora.png','sage.png','finn.png','sage.png'],updates:[]}),next.roster,states,{},next.limit,'');
assert.deepEqual(result.queue,['nora.png','sage.png']);
assert.deepEqual(parsePlan('{"speakers":[]}',next.roster,states,{},next.limit,'').queue,[]);
assert.equal(reactionCandidates(roster,done,2).limit,0);
assert.equal(reactionCandidates(roster,done,3).limit,1);
const mixed=roster.map(c=>c.id==='nora.png'?{...c,status:'absent'}:c.id==='sage.png'?{...c,status:'idle'}:c.id==='tess.png'?{...c,muted:true}:c);
assert.deepEqual(reactionCandidates(mixed,done,0).roster.map(c=>c.id),['ivy.png']);
const blocked=parsePlan('{"speakers":["nora.png"],"updates":[{"id":"nora.png","status":"present","evidence":"Nora arrived"}]}',mixed,{...states,'nora.png':'absent'}, {},5,'');
assert.deepEqual(blocked.queue,[]);
console.log('Participation tests passed: mode prompts, personality/lore context, mocked follow-up selection, no duplicate/absent/idle/muted speakers, cap, empty reactions.');
