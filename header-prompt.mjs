// Only replace explicit, identifiable header-format conflicts in outbound instruction
// messages. Never touch saved presets, chat history, user-role prompts or story rules.
const delegated='Follow TurnFlow’s current compact header policy for whether a header is needed and its format.';
export function alignHeaderInstruction(content){
 const sceneLock=content.includes('[MANDATORY COMPACT SCENE CLOCK AND CAST]');
 const aligned=content
  .replace(/\[MANDATORY COMPACT SCENE CLOCK AND CAST\]/gi,'[SCENE CONTINUITY — TurnFlow controls displayed header]')
  .replace(/Unless continuing a truncated reply or following a TurnFlow header override, begin with one complete, compact, plain-text header:\s*\n\s*\[[^\]\n]*Present:[^\]\n]*Cast status:[^\]\n]*\]/gi,delegated)
  .replace(/When a TurnFlow header override is active, omit an unchanged header\. If the scene changes, write a complete updated header\./gi,delegated)
  .replace(/Every displayed header requires all seven fields\./gi,'')
  .replace(/Never reduce it to time\/date only\./gi,'')
  .replace(/Preserve all seven fields every new character reply\./gi,delegated)
  .replace(/Never omit a required field to meet the prose target\./gi,delegated)
  .replace(/The only allowed structured line is the scene header specified in Chronological Scene Lock\./gi,'The only allowed structured line is a header when TurnFlow requests one.')
  .replace(/Mandatory full scene header:\s*start every new reply with all seven fields specified in Chronological Scene Lock, including Present and Cast status\.?/gi,delegated)
  .replace(/EVERY new character reply begins with exactly one COMPLETE, compact, plain-text header:\s*\n\s*\[[^\]\n]*Present:[^\]\n]*Cast status:[^\]\n]*\]/gi,delegated)
  .replace(/All seven fields are mandatory, even if unchanged; only a continuation of a truncated message omits the header\./gi,delegated)
  .replace(/Begin every new character reply with the COMPLETE seven-field scene header \(time, date, Day\/Night, Weather, Location, Present, Cast status\), followed by the active character's short natural response\./gi,delegated+' Write the active character’s short natural response.')
  .replace(/Never abbreviate the header or leave out Present or Cast status\./gi,'')
  .replace(/Only a continuation of an already truncated message omits the header\./gi,'Omit the header when continuing a truncated reply.')
  .replace(/Begin with the complete seven-field scene header(?:, including Present and Cast status)?\.?/gi,delegated)
  .replace(/Keep the prose short too, but never omit a required field to meet the target\./gi,'Keep the prose short too.');
 return sceneLock?aligned.replace(/^(\s*[-*]\s*)(Day\/Night|Weather|Location):(?=\s*(?:one short phase|a brief condition|the shortest unambiguous established place))/gim,'$1$2 (continuity only; do not print as a field):'):aligned;
}
const own=s=>typeof s==='string'&&s.includes('No routing tags or speaker labels.')&&/TurnFlow header (?:policy|override):/.test(s);
// ST's Chat Completion payload is ephemeral. Only modify a native reply containing
// our actual injection, while compact mode is active. Do not change planner/other requests.
export function alignHeaderMessages(messages){
 if(!Array.isArray(messages))return 0;
 const instruction=m=>['system','developer'].includes(m?.role);
 const parts=m=>typeof m.content==='string'?[m.content]:Array.isArray(m.content)?m.content.filter(p=>p?.type==='text').map(p=>p.text):[];
 if(!messages.some(m=>instruction(m)&&parts(m).some(own)))return 0;
 let changed=0;
 for(let i=0;i<messages.length;i++){
  const m=messages[i];
  if(!instruction(m))continue;
  const fix=s=>{if(typeof s!=='string')return s;const fixed=alignHeaderInstruction(s);if(fixed!==s)changed++;return fixed;};
  if(typeof m.content==='string'){
   const content=fix(m.content);
   if(content!==m.content)messages[i]={...m,content};
  }else if(Array.isArray(m.content)){
   const content=m.content.map(p=>{if(p?.type!=='text')return p;const text=fix(p.text);return text===p.text?p:{...p,text};});
   if(content.some((p,j)=>p!==m.content[j]))messages[i]={...m,content};
  }
 }
 return changed;
}
