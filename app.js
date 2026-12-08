import {compile,defaultDrums,demoStrokes,clamp,SCALES} from './music.js';
import {Transport} from './audio.js';
import {setupWebcam} from './webcam.js';
const $=id=>document.getElementById(id);
const state={strokes:demoStrokes(),voice:'acid',accent:true,glide:true,drumsOn:true,drums:defaultDrums(),step:-1,cursor:{x:.02,y:.5},keyboard:false};
const settings=()=>({voice:state.voice,root:Number($('root').value),scale:$('scale').value,grid:Number($('grid').value),tempo:clamp(Number($('tempo').value)||124,50,180),cutoff:Number($('cutoff').value),resonance:Number($('resonance').value),envelope:Number($('envelope').value),accent:state.accent,glide:state.glide,volume:Number($('volume').value)/100,drumsOn:state.drumsOn,drums:state.drums});
let notes=[];
function update(){notes=compile(state.strokes,settings());$('note-count').textContent=`${notes.filter(Boolean).length} NOTES`;$('empty').hidden=state.strokes.length>0;paint();}
const transport=new Transport(()=>({...settings(),notes}),step=>{state.step=step;$('position').textContent=`${String(Math.max(0,step)+1).padStart(2,'0')} / 32`;document.querySelectorAll('.step').forEach(b=>b.classList.toggle('playing',step>=0&&Number(b.dataset.step)===step%16));paint();});
const canvas=$('score'),ctx=canvas.getContext('2d');let w=0,h=0;
function resize(){const rect=canvas.getBoundingClientRect();w=rect.width;h=rect.height;canvas.width=Math.round(w*devicePixelRatio);canvas.height=Math.round(h*devicePixelRatio);ctx.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);paint();}
function paint(){if(!w)return;ctx.clearRect(0,0,w,h);const count=Number($('grid').value);for(let i=0;i<=count;i++){ctx.strokeStyle=i%(count/8)===0?'#3a4830':'#263020';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(i*w/count,0);ctx.lineTo(i*w/count,h);ctx.stroke();}for(let i=0;i<=14;i++){ctx.strokeStyle='#263020';ctx.beginPath();ctx.moveTo(0,i*h/14);ctx.lineTo(w,i*h/14);ctx.stroke();}
  for(const stroke of state.strokes){ctx.strokeStyle='#768b55';ctx.lineWidth=2;ctx.lineJoin='round';ctx.beginPath();stroke.forEach((p,i)=>i?ctx.lineTo(p.x*w,p.y*h):ctx.moveTo(p.x*w,p.y*h));ctx.stroke();}
  const s=settings();notes.forEach((n,i)=>{if(!n)return;const bottom=(s.voice==='piano'?48:24)+s.root;const offset=n.midi-bottom,intervals=SCALES[s.scale],index=Math.floor(offset/12)*intervals.length+intervals.indexOf(offset%12);const y=h*(1-index/(intervals.length*2-1));ctx.fillStyle=i===state.step?'#f6ffe3':'#c5fa63';ctx.shadowColor='#c5fa63';ctx.shadowBlur=state.step===i?12:0;ctx.fillRect(i*w/32+2,clamp(y-3,2,h-8),Math.max(3,n.length*w/32-4),6);ctx.shadowBlur=0;});
  if(state.step>=0){const x=(state.step/32)*w;ctx.fillStyle='#c5fa6312';ctx.fillRect(x,0,w/32,h);ctx.strokeStyle='#f3ffd7';ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();}
  if(handCursor){ctx.strokeStyle=handCursor.down?'#c5fa63':'#ffad73';ctx.lineWidth=2;ctx.beginPath();ctx.arc(handCursor.x*w,handCursor.y*h,8,0,Math.PI*2);ctx.stroke();}
  if(state.keyboard){ctx.strokeStyle='#ffad73';ctx.lineWidth=2;ctx.strokeRect(state.cursor.x*w-7,state.cursor.y*h-7,14,14);}
}
let active=null,handStroke=null,handCursor=null;
const webcam=setupWebcam({canDraw:()=>active===null,onGesture:r=>{
  handCursor=r.point?{...r.point,down:r.down}:null;
  if(r.phase==='start'){
    state.keyboard=false;handStroke=[r.point];state.strokes.push(handStroke);update();
  }else if(r.phase==='move'&&handStroke&&state.strokes.includes(handStroke)){
    const last=handStroke.at(-1);
    if(Math.abs(r.point.x-last.x)+Math.abs(r.point.y-last.y)>.002){handStroke.push(r.point);update();}
  }else if(!r.down)handStroke=null;
  paint();
}});
function point(e){const r=canvas.getBoundingClientRect();return{x:clamp((e.clientX-r.left)/r.width,0,.9999),y:clamp((e.clientY-r.top)/r.height,0,1)};}
canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;webcam.reset();active=e.pointerId;canvas.setPointerCapture(e.pointerId);canvas.focus();state.keyboard=false;state.strokes.push([point(e)]);update();});
canvas.addEventListener('pointermove',e=>{if(active!==e.pointerId)return;const stroke=state.strokes.at(-1);if(!stroke)return;const p=point(e),last=stroke.at(-1);if(Math.abs(p.x-last.x)+Math.abs(p.y-last.y)>.002){stroke.push(p);update();}});
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>{active=null;});
canvas.addEventListener('keydown',e=>{const delta=1/Number($('grid').value);if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter','Backspace'].includes(e.key)){e.preventDefault();webcam.reset();state.keyboard=true;if(e.key==='ArrowLeft')state.cursor.x=clamp(state.cursor.x-delta,.001,.999);if(e.key==='ArrowRight')state.cursor.x=clamp(state.cursor.x+delta,.001,.999);if(e.key==='ArrowUp')state.cursor.y=clamp(state.cursor.y-.07,0,1);if(e.key==='ArrowDown')state.cursor.y=clamp(state.cursor.y+.07,0,1);if(e.key==='Enter')state.strokes.push([{...state.cursor}]);if(e.key==='Backspace')state.strokes.pop();update();}});
$('clear').onclick=()=>{webcam.reset();active=null;state.strokes=[];update();};$('undo').onclick=()=>{webcam.reset();active=null;state.strokes.pop();update();};$('demo').onclick=()=>{webcam.reset();active=null;state.strokes=demoStrokes();update();};
for(const id of ['root','scale','grid'])$(id).addEventListener('change',update);
$('tempo').addEventListener('change',()=>{$('tempo').value=settings().tempo;});
for(const id of ['cutoff','resonance','envelope'])$(id).oninput=()=>{$(`${id}-value`).textContent=`${$(id).value}${id==='resonance'?'':' Hz'}`;};
document.querySelectorAll('[data-voice]').forEach(b=>b.onclick=()=>{state.voice=b.dataset.voice;document.querySelectorAll('[data-voice]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn===b)));$('voice-description').textContent=state.voice==='acid'?'303-inspired bass · saw / resonant envelope':'Harmonic piano · synthesized, not sampled';for(const id of ['cutoff','resonance','envelope','accent','glide'])$(id).disabled=state.voice==='piano';update();});
for(const id of ['accent','glide','drums'])$(id).onclick=()=>{const key=id==='drums'?'drumsOn':id;state[key]=!state[key];$(id).setAttribute('aria-pressed',String(state[key]));$(id).textContent=`${id[0].toUpperCase()+id.slice(1)} ${state[key]?'on':'off'}`;};
const seq=$('sequencer');seq.append(document.createElement('span'));for(let i=0;i<16;i++){const n=document.createElement('span');n.className='step-number';n.textContent=String(i+1).padStart(2,'0');seq.append(n);}
for(const [kind,pattern]of Object.entries(state.drums)){const label=document.createElement('span');label.className='track-name';label.textContent=kind.toUpperCase();seq.append(label);pattern.forEach((on,i)=>{const b=document.createElement('button');b.className='step';b.dataset.track=kind;b.dataset.step=i;b.setAttribute('aria-label',`${kind} step ${i+1}`);b.setAttribute('aria-pressed',String(on));b.onclick=()=>{pattern[i]=!pattern[i];b.setAttribute('aria-pressed',String(pattern[i]));};seq.append(b);});}
async function toggle(){const button=$('play');if(button.disabled)return;if(transport.playing){stop();return;}button.disabled=true;try{await transport.start();button.textContent='■ Stop loop';button.setAttribute('aria-pressed','true');$('status').textContent='Audio running';}catch(error){$('status').textContent=error.message;transport.stop();}finally{button.disabled=false;}}
function stop(){transport.stop();$('play').textContent='▶ Play loop';$('play').setAttribute('aria-pressed','false');$('status').textContent='Stopped';}
$('play').onclick=toggle;document.addEventListener('keydown',e=>{if(e.code==='Space'&&!e.repeat&&!['INPUT','SELECT','BUTTON','SUMMARY'].includes(document.activeElement.tagName)){e.preventDefault();toggle();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&transport.playing){stop();$('status').textContent='Paused while tab is hidden';}});window.addEventListener('pagehide',()=>transport.stop());
new ResizeObserver(resize).observe(canvas);update();
function frame(){transport.visualStep();requestAnimationFrame(frame);}requestAnimationFrame(frame);
// Read-only diagnostics expose no user data; useful for browser/audio smoke tests.
window.m3dsacid={getState:()=>({settings:settings(),notes:notes.map(n=>n?{...n}:null),strokes:state.strokes.length,playing:transport.playing,audioState:transport.ctx?.state||'not-started',step:state.step})};
