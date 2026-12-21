import assert from 'node:assert/strict';
import {bookNames,loreEntries,discoveryPrompt,validateDiscovery,mergeRoster,npcId,npcReplyPrompt,npcMessage,answeredId} from './npc.mjs';
import {readAttendance,latestHeader,effective,eligible,parsePlan,prioritizeContacts,contactTargets} from './core.mjs';
const settings={loreNPCs:true,minorNPCs:true,introductions:true};
const card={id:'Nora.png',name:'Nora Vale',muted:false};
const books=[{name:'Campaign',data:{entries:{
  0:{uid:0,key:['Guild Master','Eldrin'],comment:'Eldrin',content:'Eldrin is the guild master, reserved and practical.'},
  1:{uid:1,key:['Finn'],comment:'Finn',content:'Finn is a named companion with a playful personality.'},
  2:{uid:2,key:['market'],comment:'Market rules',content:'The market closes at dusk.'},
  3:{uid:3,key:['secret'],comment:'Secret',content:'disabled',disable:true},
  4:{uid:4,key:['Guild Master'],comment:'Hidden filter',content:'private character filter',characterFilter:{names:['other']}}
}}}];
const world={selected_world_info:['Campaign'],getWorldInfoSettings:()=>({world_info:{globalSelect:['Extra'],charLore:[{name:'Nora',extraBooks:['Nora auxiliary']}]}})};
assert.deepEqual(bookNames(world,{chatMetadata:{world_info:'Chat lore'},characters:[{avatar:'Nora.png',data:{extensions:{world:'Nora lore'}}}]},{members:['Nora.png']}),['Campaign','Extra','Chat lore','Nora lore','Nora auxiliary']);
const latest='We enter the guild hall and approach the Guild Master Eldrin. What quests are available?';
const lore=loreEntries(books,latest);
assert.equal(lore.length,1);
const chat=[{is_user:true,mes:latest}];
const prompt=discoveryPrompt({chat,roster:[card],lore,settings,userName:'Rowan',userIndex:0});
const raw=JSON.stringify({npcs:[
 {name:'Eldrin',source:'lore',ref:'Campaign:0',status:'present',evidence:'Guild Master Eldrin',introduction:false},
 {name:'Guild clerk',source:'minor',status:'entering',evidence:'We enter the guild hall',introduction:true,profile:'Records quests'},
 {name:'Nora',source:'minor',status:'present',evidence:'Guild Master Eldrin',introduction:false},
 {name:'Unknown remote',source:'minor',status:'remote',evidence:'Guild Master Eldrin',introduction:true}
]});
const found=validateDiscovery(raw,{...prompt,roster:[card],lore,settings,userName:'Rowan'});
assert.deepEqual(found.map(c=>[c.name,c.source,c.status]),[['Eldrin','lore','present'],['Guild clerk','minor','entering']]);
assert.ok(found[0].description.includes('reserved and practical'));
const roster=mergeRoster([card],found,settings);
assert.equal(roster.length,3);
assert.equal(mergeRoster([card],found,{...settings,minorNPCs:false}).length,2);
assert.equal(mergeRoster([card,{id:'el.png',name:'Eldrin'}],found,settings).length,3);
const states=Object.fromEntries(roster.map(c=>[c.id,c.status??'present']));
assert.equal(eligible(effective(roster,states,{})).length,3);
assert.deepEqual(parsePlan(JSON.stringify({speakers:[npcId('Eldrin'),npcId('Guild clerk')],updates:[]}),roster,states,{},1,'').queue,[npcId('Eldrin')]);
assert.equal(validateDiscovery(raw,{...prompt,roster:[card],lore,settings:{...settings,introductions:false},userName:'Rowan'}).length,1);
const call='I call Finn. Hello Finn, how are you?';
const callLore=loreEntries(books,call);
const callPrompt=discoveryPrompt({chat:[{is_user:true,mes:call}],roster:[card],lore:callLore,settings,userName:'Rowan',userIndex:0});
const finn=validateDiscovery(JSON.stringify({npcs:[{name:'Finn',source:'lore',ref:'Campaign:1',status:'remote',evidence:'I call Finn',introduction:false}]}),{...callPrompt,roster:[card],lore:callLore,settings,userName:'Rowan'})[0];
assert.ok(finn);
const mix=mergeRoster([card],[finn],settings);
assert.deepEqual(prioritizeContacts({states:{'Nora.png':'present',[finn.id]:'absent'},queue:['Nora.png']},mix,{}, {},contactTargets(call,mix),1).queue,[finn.id]);
assert.equal(readAttendance(latestHeader([{mes:'[Present: Nora | Cast status: Finn remote by phone]'}]),mix)[finn.id],'remote');
const m=npcMessage(finn,'"Hello!"');
assert.equal(m.name,'Finn');assert.equal(m.is_user,false);assert.equal(answeredId(m,mix),finn.id);assert.ok(!m.original_avatar);
assert.throws(()=>npcMessage(finn,'[character=Finn]'));
assert.ok(npcReplyPrompt({npc:finn,chat:[{is_user:true,mes:call}],roster:mix,words:35,contact:{channel:'phone'},userName:'Rowan',lore:callLore}).prompt.includes('do not enter'));
const bad=validateDiscovery(JSON.stringify({npcs:[{name:'Receptionist',source:'minor',status:'entering',introduction:true,evidence:'made up quote'}]}),{...prompt,roster:[card],lore,settings,userName:'Rowan'});
assert.deepEqual(bad,[]);
console.log('Hybrid NPC tests passed: scoped lore, arbitrary fantasy/modern NPCs, no duplicate cards, optional arrivals, remote lore NPC, separate speaker message, evidence validation.');
