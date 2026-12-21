import assert from 'node:assert/strict';
import {direct,route,channelNote,finishLink,withChannels} from './channels.mjs';
import {makePrompt,DEFAULTS,prioritizeContacts} from './core.mjs';
import {combinedPlan} from './economy.mjs';
const roster=['Aria','Ben','Cleo'].map((name,i)=>({name,id:name+'.png',status:i?'absent':'present'}));
const id='Ben.png';
const one=text=>direct(text,roster)[0];
assert.equal(one('I send Ben a picture').channel,'message');
assert.equal(one('I video call Ben').channel,'video');
assert.equal(one('I dial Ben’s number').channel,'phone');
assert.equal(one('Ben calls me').action,'incoming');
assert.equal(one('Ben texts me').channel,'message');
assert.equal(one('I might call Ben'),undefined);
assert.equal(one('Ben is staying with Cleo.'),undefined);
let state={...DEFAULTS},chat=[];
function step(text,action,channel='phone',subject=id){
 chat.push({is_user:true,mes:text});
 const plan={states:Object.fromEntries(roster.map(c=>[c.id,c.status])),queue:[],updates:[]};
 const raw=JSON.stringify({links:action?[{id:subject,action,channel,evidence:text}]:[]});
 const routed=route({raw,chat,index:chat.length-1,roster,state,plan,explicit:direct(text,roster)});
 state.links=routed.links;
 return prioritizeContacts(plan,roster,plan.states,{},routed.contacts,0);
}
assert.deepEqual(step('Ben calls me').queue,[id]);
assert.ok(state.links[id].pending);
assert.match(channelNote(state.links,id),/No conversation yet/);
step('I pick up. Hello?');assert.ok(!state.links[id].pending);
assert.equal(step('I put him on speaker.').states[id],'remote');
assert.ok(state.links[id].shared);
step('I take him off speakerphone.');assert.ok(!state.links[id].shared);
step('I send Cleo a photo.');assert.equal(state.links['Cleo.png'].channel,'message');
assert.equal(step('I hang up.').states[id],'absent');
assert.ok(!state.links[id]&&state.links['Cleo.png']);
step('I close the chat.');assert.equal(Object.keys(state.links).length,0);
step('Ben is at the station.');
assert.deepEqual(step('I dial his number.','outgoing').queue,[id]);
assert.deepEqual(step('How was the train?','continue').queue,[id]);
assert.ok(finishLink('Ben hangs up.',state.links[id]));
step('I hang up.');
assert.deepEqual(step('Ben was mentioned.','initiate').queue,[]);
assert.deepEqual(step('I am waiting for an update from Ben.','initiate','message').queue,[id]);
assert.equal(state.links[id].channel,'message');
assert.deepEqual(step('I send her a message.','outgoing','message','unknown').queue,[]);
for(const economy of [true,false]){
 const opts={chat,roster,allRoster:roster,lore:[],lastUserIndex:chat.length-1};
 const p=withChannels(economy?combinedPlan(opts,state,'Player'):makePrompt(opts),state);
 assert.ok(p.prompt.includes('"links":[]')&&p.prompt.includes('"channel":"message"'));
}
console.log('Channel context, incoming, outgoing, speakerphone, indirect contact, independent hangups and both planner modes passed.');
