import assert from 'node:assert/strict';
import {DEFAULTS,replyTarget,lengthRule} from './core.mjs';
import {npcReplyPrompt} from './npc.mjs';
class Element {
 constructor(tag){this.tag=tag;this.children=[];this.events={};this.attrs={};this.style={setProperty:(k,v)=>this[k]=parseFloat(v)};}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(){this.children=[];}
 before(el){globalThis.bar=el;}
 addEventListener(k,f){this.events[k]=f;}
 setAttribute(k,v){this.attrs[k]=v;}
 hasAttribute(k){return k in this.attrs;}
 matches(){return this.open;}
 showPopover(){this.open=true;}
 hidePopover(){this.open=false;}
}
const form=new Element('form');
globalThis.document={body:new Element('body'),createElement:t=>new Element(t),querySelector:s=>s==='#send_form'?form:null,addEventListener(){}};
globalThis.window=new Element('window');window.visualViewport=new Element('viewport');
globalThis.requestAnimationFrame=cb=>cb();
const c={groupId:'g',groups:[{id:'g',activation_strategy:2,generation_mode:0,members:['a.png']}],characters:[{name:'Aria',avatar:'a.png'}],chat:[{is_user:true,mes:'Hello'}],chatMetadata:{sceneDirectorV1:{enabled:true,words:65}},eventSource:{on(){}},eventTypes:{MESSAGE_SENT:'send'},generateRaw(){},saveMetadata(){}};
globalThis.SillyTavern={getContext:()=>c};
await import('./index.js');
const panel=document.body.children[0];
bar.children[0].events.click();
assert.ok(panel.open&&!panel.hidden);
for(const [width,height,offsetTop] of [[360,780,0],[780,360,0],[320,550,0],[412,364,155]]){
 Object.assign(window.visualViewport,{width,height,offsetTop});window.visualViewport.events.resize();
 assert.ok(panel.height>200&&panel.top>=offsetTop&&panel.height+panel.top<=height+offsetTop&&panel.left>=0&&panel.width+panel.left<=width);
}
const length=panel.children.find(x=>x.className==='sd-controls').children[2].children[1];
assert.equal(length.value,'65');length.value='0';length.events.change();
assert.equal(c.chatMetadata.sceneDirectorV1.words,0);
panel.children[0].children[1].events.click();assert.ok(panel.hidden&&!panel.open);
bar.children[0].events.click();assert.ok(panel.open&&!panel.hidden);
assert.equal(replyTarget(DEFAULTS,6),0);
assert.equal(replyTarget({...DEFAULTS,words:200},6),200);
assert.equal(replyTarget({...DEFAULTS,words:200,shareBudget:true},4),65);
assert.ok(npcReplyPrompt({npc:{name:'Clerk'},chat:[],roster:[],words:0}).prompt.includes(lengthRule(0)));
console.log('Mock DOM and viewport tests passed. Adaptive, fixed, shared and virtual targets passed.');
