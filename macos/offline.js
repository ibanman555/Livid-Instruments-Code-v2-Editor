/* Code 2 offline adapter, v0.8 test build. Loaded after upstream editor. */
(function () {
'use strict';
const HEADER=[240,0,1,97,4], FLIP=55;
const oldProc=window.procSysex, oldEnd=window.endrequests, oldProduct=window.product;
let access=null, input=null, output=null, phase='idle', timer=0, generation=0, wanted=[], pending=null, attempts=0, events=[], bar;
const hex=a=>Array.from(a,b=>Number(b).toString(16).padStart(2,'0').toUpperCase()).join(' ');
function log(kind,a){ events.push(new Date().toISOString()+' '+kind+' '+(typeof a==='string'?a:hex(a))); if(events.length>6000)events.shift(); }
function status(s){ if(bar)bar.textContent=s; log('STATUS',s); }
function stop(){ if(saving)finishSave("Save interrupted."); clearTimeout(timer); clearInterval(window.qreq); clearInterval(window.inquisition); generation++; pending=null; }
function fail(s){ stop(); phase='error'; window.requesting=1; window.timedreq=0; status(s+' — click Reconnect.'); }
function send(a){ if(!output||output.state!=='connected')throw Error('MIDI output disconnected'); output.send(a); log('TX',a); }
function isCode(a){return HEADER.every((b,i)=>a[i]===b)&&a[a.length-1]===247;}
function guard(a){
 if(phase!=='ready'||window.requesting){log('BLOCKED (not ready)',a);return false;}
 if(isCode(a)&&(a[5]===FLIP||(a[5]===7&&a[6]===FLIP))){log('BLOCKED (encoder flip)',a);return false;}
 return true;
}
function userSend(a){
 if(!guard(a))return false;
 // Reject malformed user input without invalidating a working connection.
 if(!a.length||a[0]<128||a.some(b=>!Number.isInteger(b)||b<0||b>255)||
   (a[0]===240&&(a.length<2||a[a.length-1]!==247||a.slice(1,-1).some(b=>b>127)))){
  log('REJECTED (invalid MIDI)',a);status('Invalid MIDI message — connection remains ready. Use decimal bytes for legacy SysEx.');return false;
 }
 try{send(a);return true;}catch(e){
  log('SEND ERROR',e.message);
  if(output&&output.state==='connected'&&e.name==='TypeError')status('Invalid MIDI message — connection remains ready: '+e.message);
  else fail(e.message);
  return false;
 }
}
window.midi_o=function(...args){const a=Array.from(args.length===1&&typeof args[0]!=='number'?args[0]:args,Number);userSend(a);};
function clearRings(){if(userSend([...HEADER,31,...Array(64).fill(0),247]))status('Clear Rings command sent — check the controller.');}
// Only explicit, confirmed hardware flip is permitted. The upstream firmware command uses payload 1.
function manualFlip(){if(phase!=='ready'||window.requesting)return;try{send([...HEADER,FLIP,1,247]);status('Encoder flip sent once. Test clockwise rotation; save if correct.');}catch(e){fail(e.message);}}
window.enc_flip=function(){log('BLOCKED','Use the explicit Flip Encoders button');};
// Avoid treating a skipped hardware-toggle query as readable state.
delete window.sxToObj[4][FLIP];
// Capture native clicks before legacy Raphael handlers can consume them.
let controlPicker;
function selectControl(name,source){
 log('UI CLICK',source+' '+name+' phase='+phase+' requesting='+window.requesting);
 if(phase!=='ready'||window.requesting){status('Selection unavailable — wait for settings or click Reconnect.');return;}
 const shape=window.controller?.[4]?.[name];if(!shape)return;
 const [type,id]=name.split('_');
 try{
  clearTimeout(window.fadeout);
  const old=window.previous;
  if(old&&old!==shape){old.stop();old.attr({fill:window.color_off,stroke:window.color_stroke,'fill-opacity':0,'stroke-opacity':0});}
  shape.stop();shape.attr({fill:window.color_on,stroke:window.color_on,'stroke-width':window.strokewidth,'fill-opacity':0.5,'stroke-opacity':0.5});
  window.selected=name;window.previous=shape;window.current=name;window.last=name;
  // Open the original inspector tab even if a previous tab was active.
  const tab=document.getElementById('inspector_tab');if(tab)tab.click();
  window.updatectlinspector(type,Number(id));
  // Complete pending legacy fades and explicitly show the selected inspector.
  if(window.jQuery){
   const $=window.jQuery;
   $('.ctlinspector').stop(true,true).hide();
   $('#'+type+'_div').stop(true,true).show();
   if(type==='btn')$('#led_div').stop(true,true).show();
   $('#inspectors_container').stop(true,true).show();
  }
  if(controlPicker)controlPicker.value=name;
  status('Selected '+type+' '+id+' — edit in the inspector.');
  log('UI SELECT',name);
  fitEditor();
 }catch(err){log('UI ERROR',name+': '+err.message);status('Control selection error: '+err.message+' — export MIDI log.');}
}
// Each original vector shape has its own stable target, even after a bank refresh.
document.addEventListener('pointerdown', event => {
 const target = event.target.closest?.('[data-code-control]');
 if (!target || event.button !== 0 || !event.isPrimary) return;
 if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
 event.preventDefault();
 selectControl(target.dataset.codeControl, 'mouse');
});
function installFaceplate(){
 const shapes=window.controller&&window.controller[4];
 if(!shapes){log('UI ERROR','Code 2 faceplate shapes unavailable');return;}
 let count=0;
 if(controlPicker)controlPicker.replaceChildren(new Option('Select control…',''));
 for(const [name,shape] of Object.entries(shapes)){
  if(!/^(enc|ledring|btn)_\d+$/.test(name))continue;
  const node=shape.node||shape[0];if(!node)continue;
  count++;node.style.pointerEvents='fill';node.style.cursor='pointer';node.dataset.codeControl=name;
  if(controlPicker){const [type,id]=name.split('_');controlPicker.add(new Option(({enc:'Knob',ledring:'Ring',btn:'Button / LED'})[type]+' ID '+id,name));}
 }
 if(controlPicker){controlPicker.disabled=!count;controlPicker.value=window.selected||'';}
 log('UI','v0.8 native click controls mapped: '+count+' (expected 109)');
}
function finishFaceplate(){
 // Stop any in-flight fade animations before hiding startup-only input shields.
 for(const id of ['midiio','midiioscrim','fetchsettings']){
  const el=document.getElementById(id);if(!el)continue;
  if(window.jQuery)window.jQuery(el).stop(true,true).hide();else el.style.display='none';
 }
 installFaceplate();
 fitEditor();
}
window.addEventListener('error',e=>{if(e.message)log('UI ERROR',e.message);});
window.addEventListener('unhandledrejection',e=>log('UI ERROR',String(e.reason)));
function next(g){
 if(g!==generation||phase!=='reading')return;
 if(!wanted.length){
  phase='finishing'; clearTimeout(timer); window.timedreq=0;
  try{oldEnd();phase='ready';finishFaceplate();status('Connected — Code 2 settings loaded (v0.8).');}catch(e){fail('Cannot decode settings: '+e.message);}return;
 }
 pending=wanted.shift(); attempts=0; ask(g);
}
function ask(g){
 if(g!==generation||phase!=='reading')return;
 try{attempts++;send([...HEADER,7,pending,247]);status('Reading settings: '+pending+' ('+wanted.length+' remaining)');}catch(e){fail(e.message);return;}
 timer=setTimeout(()=>{if(g!==generation)return;if(attempts<3)ask(g);else fail('No response to settings request '+pending);},1000);
}
window.request=function(){
 if(!output||phase==='error')return;
 stop();editedMaps.clear();phase='reading';window.requesting=1;window.timedreq=1;
 wanted=window.requests[4].filter(c=>c!==FLIP);const g=generation;next(g);
};
window.inquire=function(){
 stop();phase='identifying';window.requesting=1;window.timedreq=1;const g=generation;
 let tries=0;function poll(){if(g!==generation||phase!=='identifying')return;if(++tries>4){fail('No Code 2 identity response');return;}try{send([240,126,127,6,1,247]);}catch(e){fail(e.message);return;}timer=setTimeout(poll,1000);}
 poll();
};
window.product=function(v){if(v!==4){fail('This build supports only Code 2');return;}oldProduct(v);};
// Edit only the assignment bytes for this switch. Code 2 reports the 45
// switches in wire order, which differs from their visual row order.
let editedMaps=new Set(), saving=null;
const legacySubmit=window.submit_one;
window.submit_one=function(index,type,param,value,formType){
 if(type!=='btn'||!['nn','mode'].includes(param))
  return legacySubmit.apply(this,arguments);
 if(phase!=='ready'||window.requesting||saving)return;
 const id=Number(index), slot=window.posi[4].btn.indexOf(id);
 const button=window.livid.btn[id];
 const note=param==='nn'?Number(Object.hasOwn(window.notehash,value)?window.notehash[value]:value):Number(button.nn);
 const mode=param==='mode'?['note','cc'].indexOf(value):Number(button.mode);
 if(slot<0||String(value).trim()===''||!Number.isInteger(note)||note<0||note>127||![0,1].includes(mode)){
  window.updatectlinspector('btn',id);status('Enter a note or CC number from 0 to 127.');return;
 }
 const map=window.sx[11].slice();
 map[slot*2]=note;map[slot*2+1]=mode;
 const changes=new Map([[11,map]]);
 if(window.lock){
  const address=window.IDtocr[4][id];
  for(const command of [35,36]){
   const before=window.sx[command];
   const after=before.map(byte=>byte===address?127:byte);
   if(command===35+mode)after[note]=address;
   if(after.some((byte,i)=>byte!==before[i]))changes.set(command,after);
  }
 }
 for(const [command,bytes] of changes){
  if(!userSend([...HEADER,command,...bytes,247])){fail('Button assignment was not fully sent');return;}
  window.sx[command]=bytes;editedMaps.add(command);
 }
 window.sxToObj[4][11]();
 if(window.lock){
  // Refresh LED ownership from the two returned-format tables, including a
  // previous owner displaced by assigning its note/CC to this locked LED.
  for(const group of ['led','ledring'])for(const item of Object.values(window.livid[group])){
   delete item.nn;delete item.mode;
  }
  window.sxToObj[4][35]();window.sxToObj[4][36]();
 }
 window.dumpmap();
 window.updatectlinspector('btn',id);
 status('Button '+id+' assigned to '+(mode?'CC ':'note ')+note+' — click Save to device.');
};
function finishSave(message){
 clearTimeout(timer);saving=null;
 document.querySelector('.create_container').inert=false;
 document.querySelector('#topmiddle').inert=false;
 status(message);
}
function waitSave(message){
 clearTimeout(timer);timer=setTimeout(()=>finishSave(message),3500);
}
function nextMap(){
 const command=saving.commands.shift();
 if(command===undefined){
  saving.stage='store';
  waitSave('Save sent. The controller did not confirm it.');
  send([...HEADER,25,247]);return;
 }
 saving.command=command;
 waitSave('Save stopped. No readback for command '+command+'.');
 send([...HEADER,7,command,247]);
}
window.savetobrain=function(){
 window.saveclicked=0;
 if(phase!=='ready'||window.requesting||saving)return;
 document.activeElement?.blur();
 saving={stage:'verify',commands:Array.from(editedMaps)};
 document.querySelector('.create_container').inert=true;
 document.querySelector('#topmiddle').inert=true;
 status('Saving to device…');
 try{nextMap();}catch(e){finishSave('Save interrupted: '+e.message);}
};
function saveResponse(a){
 if(!saving||!isCode(a))return false;
 const cmd=a[5];
 if(cmd===126){finishSave('Controller rejected the operation. Changes are unconfirmed.');return true;}
 if(saving.stage==='verify'&&cmd===saving.command){
  const expected=window.sx[cmd],actual=a.slice(6,-1);
  if(expected.length!==actual.length||expected.some((v,i)=>Number(v)!==actual[i])){
   finishSave('Save stopped. The controller returned different '+({11:'button assignments',35:'LED note assignments',36:'LED CC assignments'})[cmd]+'.');return true;
  }
  nextMap();return true;
 }
 if(cmd===127){
  if(saving.stage==='store'){editedMaps.clear();finishSave('Settings saved — controller acknowledged.');}
  return true;
 }
 return false;
}

function receive(e){
 const a=Array.from(e.data);log('RX',a);
 try{
  if(saveResponse(a))return;
  if(phase==='identifying'){
   if(a.length===17&&a[0]===240&&a[1]===126&&a[3]===6&&a[4]===2&&a[5]===0&&a[6]===1&&a[7]===97&&a[8]===1&&a[9]===0&&a[10]===4&&a[11]===0&&a[16]===247){clearTimeout(timer);oldProc(a);}return;
  }
  if(phase==='reading'){
   if(!isCode(a)||a[5]!==pending)return;
   clearTimeout(timer); oldProc(a); pending=null;const g=generation;timer=setTimeout(()=>next(g),20);return;
  }
  if(phase!=='ready')return;
  if(isCode(a)){if(a[5]!==7&&a[5]!==FLIP)oldProc(a);}
  else if(a[0]>=128&&a[0]<240){window.highlight(a[0],a[1],a[2]);window.viewmidi(window.midiString(a));}
 }catch(err){fail('MIDI processing error: '+err.message);}
}
function list(){
 const out=document.getElementById('outports'), inMenu=document.getElementById('inports');
 window.outports=out;window.inports=inMenu;
 out.replaceChildren(new Option('-- Select Code 2 --',''));
 inMenu.replaceChildren(new Option('-- Select Code 2 input --',''));
 for(const port of access.outputs.values())if(port.state==='connected')out.add(new Option(port.name,port.id));
 for(const port of access.inputs.values())if(port.state==='connected')inMenu.add(new Option(port.name,port.id));
 document.getElementById('midiout').className='';
 document.getElementById('midiin').className='hidden';
}
function selectedOutput(){
 return access.outputs.get(document.getElementById('outports').value);
}
async function openPorts(inPort,outPort){
 input=inPort;output=outPort;phase='opening';window.requesting=1;
 try{
  await input.open();
  await output.open();
  if(phase!=='opening')return;
  input.onmidimessage=receive;window.input_port=top.input_port=input;window.output_port=top.output_port=output;window.current_in=input.name;window.inselected();
 }catch(e){fail('Cannot open MIDI ports: '+e.message);}
}
window.midioutports=function(){
 if(phase!=='idle'||!access)return;
 const port=selectedOutput();
 const inMenu=document.getElementById('inports');
 const inField=document.getElementById('midiin');
 inMenu.value='';
 inField.className='hidden';
 if(!port||port.state!=='connected')return;
 const matches=Array.from(access.inputs.values()).filter(i=>i.name===port.name&&i.state==='connected');
 if(matches.length===1){inMenu.value=matches[0].id;return openPorts(matches[0],port);}
 // CoreMIDI can give the two endpoints different display names.
 inField.className='';
 status('Select the Code 2 MIDI input.');
};
window.midiinports=function(){
 if(phase!=='idle'||!access)return;
 const outPort=selectedOutput(), inPort=access.inputs.get(document.getElementById('inports').value);
 if(outPort?.state==='connected'&&inPort?.state==='connected')return openPorts(inPort,outPort);
};
// Keep MIDI ports open when a dialog or another window takes focus.
window.connectMidiIn=function(){};window.disconnectMidiIn=function(){};window.onfocus=null;window.onblur=null;
window.makemidimenu=async function(){
 try{if(!navigator.requestMIDIAccess)throw Error('Web MIDI is unavailable');access=await navigator.requestMIDIAccess({sysex:true});if(!access.sysexEnabled)throw Error('SysEx permission denied');list();status('Select the Code 2 MIDI port.');access.onstatechange=()=>{if(phase==='idle')list();else if((input&&input.state==='disconnected')||(output&&output.state==='disconnected'))fail('USB MIDI disconnected');};}catch(e){status('MIDI access unavailable: '+e.message+'. Click Enable MIDI.');}
};
function button(label,fn){const b=document.createElement('button');b.textContent=label;b.type='button';b.style.cssText='margin:0 4px;padding:4px 9px;cursor:pointer';b.onclick=fn;return b;}
const strip=document.createElement('div');strip.style.cssText='position:fixed;bottom:0;left:0;right:0;z-index:100000;background:#20252b;color:white;font:12px Segoe UI,Arial;padding:7px;display:flex;align-items:center;gap:6px';
bar=document.createElement('span');bar.style.flex='1';controlPicker=document.createElement('select');controlPicker.title='Select a control by its original Livid ID';controlPicker.disabled=true;controlPicker.add(new Option('Select control…',''));controlPicker.onchange=()=>{if(controlPicker.value)selectControl(controlPicker.value,'picker');};strip.append(bar,controlPicker,button('Enable MIDI',()=>{if(phase==='idle')window.makemidimenu();}),button('Reconnect',()=>location.reload()),button('Clear Rings',clearRings),button('MIDI log',()=>{const url=URL.createObjectURL(new Blob([events.join('\r\n')],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download='Code2-MIDI-log.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}),button('Exit',()=>{if(confirm('Close the Code 2 editor?')){fetch('/__quit',{method:'POST'}).catch(()=>{});window.close();}}));document.body.append(strip);strip.id='offline-toolbar';status('Starting offline editor…');
// Keep the flip button usable even on firmware without command 75. Capture only a real user click.
document.addEventListener('click',e=>{if(e.isTrusted&&e.target.id==='encflip'){e.preventDefault();e.stopImmediatePropagation();if(phase==='ready'&&confirm('Reverse all encoder hardware directions once?'))manualFlip();}},true);
// Disallow remote navigation from legacy footer links and forms.
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a[href]');if(a&&/^https?:/i.test(a.href)&&new URL(a.href).origin!==location.origin){e.preventDefault();status('External link disabled in offline mode.');}},true);
window.addEventListener('pagehide',()=>{stop();if(input){input.onmidimessage=null;input.close();}if(output)output.close();});
// Expose only pure guard for test harness, not the privileged raw send.
if(window.__CODE2_TEST__)window.__code2Test={guard,isCode,setReady:()=>{phase='ready';window.requesting=0;}};
})();

function fitEditor(){
 const doc=document.documentElement, toolbar=document.getElementById('offline-toolbar');
 const panels=['left_container','right_container','canvas'].map(id=>document.getElementById(id));
 // Measure the original layout at its design size so repeated resizes do not accumulate rounding errors.
 doc.style.zoom='1';
 const height=Math.max(648,...panels.map(panel=>panel.getBoundingClientRect().bottom));
 const width=Math.max(1120,...panels.map(panel=>panel.getBoundingClientRect().right));
 doc.style.zoom=String(Math.min(window.innerWidth/(width+10),window.innerHeight/(height+toolbar.offsetHeight+14),1.5));
}
window.addEventListener('resize',fitEditor);
window.addEventListener('load',fitEditor);
