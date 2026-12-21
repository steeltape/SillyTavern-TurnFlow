// Node 24. Reuse the mobile suite's in-memory UI. No network calls.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {requestPlan,needsReaction,combinedPlan} from './economy.mjs';
import {DEFAULTS} from './core.mjs';
const entry=new URL('./index.js',import.meta.url).href;
registerHooks({
 resolve(id,ctx,next){
  if(id==='/script.js')return {url:'data:text/javascript,export const Generate=globalThis.mockGenerate',shortCircuit:true};
  return next(id,ctx);
 },
 load(url,ctx,next){
  if(url===entry)return {format:'module',shortCircuit:true,source:readFileSync(new URL(entry),'utf8')+'\nexport {runTurn,session,view};'};
  return next(url,ctx);
 }
});
await import('./mobile.test.mjs');
const mod=await import('./index.js');
const c=SillyTavern.getContext();
c.characters.push({name:'Ben',avatar:'b.png'},{name:'Cleo',avatar:'c.png'});
c.groups[0].members=c.characters.map(x=>x.avatar);
let calls,notes,answer,response;
const header='[ 8 PM | Present: Aria, Ben, Cleo | Cast status: all present ]';
c.setExtensionPrompt=(id,value)=>{if(value)notes.push(value);};
globalThis.mockGenerate=async(type,{force_chid})=>{
 const card=c.characters[force_chid];
 calls.push(card.name);
 c.chat.push({name:card.name,original_avatar:card.avatar,mes:(notes.length===1?header+'\n':'')+answer});
};
c.addOneMessage=()=>{};
c.generateRaw=async({systemPrompt})=>{
 if(systemPrompt.startsWith('You identify')){calls.push('discover');return '{"npcs":[]}';}
 if(systemPrompt.includes('optional follow-up')){calls.push('follow-up');return '{"speakers":[]}';}
 if(systemPrompt.startsWith('Write a single')){calls.push('virtual');return 'Room twelve, upstairs.';}
 calls.push('plan');return JSON.stringify(response);
};
function reset(economy){
 calls=[];notes=[];answer='Sounds good.';
 response={speakers:['a.png','b.png'],npcs:[]};
 c.chat=[{is_user:true,mes:'Aria and Ben, what do you think?'}];
 c.chatMetadata.sceneDirectorV1={enabled:true,economy,loreNPCs:false};
}
async function run(){await mod.runTurn(mod.session(),c.chat.length-1);assert.equal(mod.view.error,'');}
reset(false);await run();
assert.deepEqual(calls,['discover','plan','Aria','Ben','follow-up']);
console.log('Standard:',calls);
reset(true);await run();
assert.deepEqual(calls,['plan','Aria','Ben']);
assert.ok(notes[1].includes('header override')&&!notes[0].includes('header override'));
console.log('Economy:',calls);
reset(true);answer='Cleo, do you agree?';await run();
assert.deepEqual(calls,['plan','Aria','Ben','follow-up']);
assert.ok(needsReaction([{mes:'Anyone else coming?'}],[c.characters[2]],c.characters));
reset(true);
c.extensionSettings={connectionManager:{profiles:[{id:'small',name:'Small model'}]},turnFlowPlanners:{'chat:g|':'small'}};
c.ConnectionManagerRequestService={sendRequest:async(id,messages,length,opts)=>{
 assert.equal(id,'small');assert.equal(messages[0].role,'system');assert.equal(opts.stream,false);
 calls.push('small');return {content:JSON.stringify(response)};
}};
c.chat[0].mes='I ask the receptionist for the room number.';
response={speakers:['Receptionist'],npcs:[{name:'Receptionist',source:'minor',status:'present',evidence:'ask the receptionist',profile:'Hotel staff'}]};
await run();
assert.deepEqual(calls,['small','virtual']);
assert.equal(c.chat[1].name,'Receptionist');
const npc=c.chatMetadata.sceneDirectorV1.npcs[0];
c.chat.push({is_user:true,mes:'Thanks. Which floor?'});
response={speakers:[npc.id],npcs:[]};
await run();
assert.equal(c.chatMetadata.sceneDirectorV1.npcs.length,1);
assert.deepEqual(calls,['small','virtual','small','virtual']);
c.extensionSettings.connectionManager.profiles=[];
await assert.rejects(requestPlan(c,'g|',{economy:true},{},700),/unavailable/);
const opts={chat:[{is_user:true,mes:'I call Finn by phone.'}],lastUserIndex:0,lore:[{ref:'l1',keys:['Finn'],title:'Finn',content:'Finn works nights.'}],allRoster:[],roster:[],max:0};
const p=combinedPlan(opts,DEFAULTS,'Player');
assert.equal(p.discover(JSON.stringify({npcs:[{source:'lore',name:'Finn',status:'remote',ref:'l1',evidence:'I call Finn by phone.'}]}))[0].description,'Finn works nights.');
console.log('Economy turn counts, header, follow-up, profile separation, NPC reuse and remote discovery passed.');
reset(true);
c.extensionSettings={connectionManager:{profiles:[{id:'test',name:'Planner'}]}};
c.chatMetadata.sceneDirectorV1.max=1;
await run();
assert.deepEqual(calls,['plan','Aria']);
const controls=()=>document.body.children[0].children.find(x=>x.className==='sd-controls').children;
const field=name=>controls().find(x=>x.children[0]?.textContent===name)?.children[1];
const profile=field('Planning profile');
assert.ok(profile&&!profile.disabled);
profile.value='test';profile.events.change();
assert.equal(c.extensionSettings.turnFlowPlanners['chat:g|'],'test');
const toggle=field('Economy Mode');
toggle.checked=false;toggle.events.change();
assert.equal(c.chatMetadata.sceneDirectorV1.economy,false);
assert.equal(field('Planning profile'),undefined);
console.log('Economy UI, planner selection and speaker cap passed.');
// Full turn loop with one connection, indirect contact and a shared call.
reset(true);
c.extensionSettings={};
c.chatMetadata.sceneDirectorV1.reactionCheck=false;
c.chat=[{is_user:true,mes:'Ben is at home.'},{is_user:true,mes:'I dial his number.'}];
response={npcs:[],speakers:[],links:[{id:'b.png',action:'outgoing',channel:'phone',evidence:'dial his number'}]};
answer='[ Present: Aria, Cleo | Cast status: Ben remote by phone ] Hi.';
await run();
assert.deepEqual(calls,['plan','Ben']);
assert.match(notes.at(-1),/remote by phone/);
assert.equal(c.chatMetadata.sceneDirectorV1.links['b.png'].channel,'phone');
c.chat.push({is_user:true,mes:'I put him on speaker.'});
response={npcs:[],speakers:['a.png']};
await run();
assert.match(notes.at(-1),/"shared":true/);
c.chat.push({is_user:true,mes:'I hang up.'});
response={npcs:[],speakers:['b.png']};
await run();
assert.equal(c.chatMetadata.sceneDirectorV1.attendance['b.png'],'absent');
assert.deepEqual(calls,['plan','Ben','plan','Aria','plan']);
reset(true);c.extensionSettings={};
c.chat=[{is_user:true,mes:'I text the receptionist for a room number.'}];
response={speakers:[],npcs:[{name:'Receptionist',source:'minor',status:'remote',evidence:'text the receptionist',profile:'Hotel staff'}]};
await run();assert.deepEqual(calls,['plan','virtual']);
assert.equal(Object.values(c.chatMetadata.sceneDirectorV1.links)[0].channel,'message');
console.log('Single-connection call lifecycle and remote cardless text passed.');
// Header injection defaults on in existing chats and can be disabled independently.
for(const economy of [false,true]){
 reset(economy);await run();
 assert.match(notes[0],/exactly one compact cast line/);
 assert.match(notes[1],/skip the header/);
 const box=field('Inject compact cast header');
 assert.equal(box.checked,true);
 box.checked=false;box.events.change();
 assert.equal(c.chatMetadata.sceneDirectorV1.compactHeader,false);
 c.chat.push({is_user:true,mes:'One more question.'});notes=[];await run();
 assert.equal(notes.length,2);
 assert.ok(notes.every(n=>!n.includes('compact cast line')&&!n.includes('header override')));
}
console.log('Per-chat compact header on and off passed for both planning modes.');
// Exercise the actual chat-bar click, including the review-only exception.
reset(true);
const quickPanel=document.body.children[0];
if(quickPanel.open)quickPanel.children[0].children[1].events.click();
assert.ok(quickPanel.hidden);
const quickRun=bar.children[2].events.click();
assert.equal(bar.children[2].textContent,'Stop queue');
assert.ok(quickPanel.hidden);
await quickRun;
assert.deepEqual(calls,['plan','Aria','Ben']);
assert.ok(quickPanel.hidden);
reset(true);
c.chatMetadata.sceneDirectorV1.mode='review';
const reviewed=bar.children[2].events.click();
assert.ok(quickPanel.hidden);
for(let i=0;i<100&&!quickPanel.open;i++)await new Promise(r=>setTimeout(r,10));
assert.ok(quickPanel.open);
assert.deepEqual(calls,['plan']);
bar.children[2].events.click();
await reviewed;
assert.deepEqual(calls,['plan']);
console.log('Chat-bar quick run and review approval passed.');
