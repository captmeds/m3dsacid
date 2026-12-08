import {HandInput} from './hand-input.js';
const $=id=>document.getElementById(id);

export function setupWebcam({onGesture,canDraw}){
  const input=new HandInput(),video=$('camera-video'),overlay=$('camera-overlay'),ctx=overlay.getContext('2d');
  let generation=0,stream=null,tracker=null,raf=0,lastTime=-1,lastFrame=0,busy=false,running=false;
  const status=text=>{if($('camera-status').textContent!==text)$('camera-status').textContent=text;};
  function reset(){input.reset();onGesture({phase:'end',down:false,point:null});}
  function stop(message='Camera off. Mouse, touch and keyboard still work.'){
    generation++;busy=false;running=false;cancelAnimationFrame(raf);reset();
    if(stream){for(const track of stream.getTracks())track.stop();stream=null;}
    video.pause();video.srcObject=null;
    if(tracker){tracker.close();tracker=null;}
    ctx.clearRect(0,0,overlay.width,overlay.height);
    $('camera-preview').hidden=true;$('camera-start').disabled=false;$('camera-stop').disabled=true;
    status(message);
  }
  // Race timeouts do not cancel browser permission dialogs or CDN downloads. The
  // token checks below dispose late results and never attach a cancelled stream.
  async function wait(promise,milliseconds=30000){
    let timer;
    try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Startup timed out. Check camera permission and your connection, then retry.')),milliseconds);})]);}
    finally{clearTimeout(timer);}
  }
  async function start(){
    if(busy||running)return;
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){status('Camera unavailable. Use HTTPS or localhost; mouse and touch still work.');return;}
    const token=++generation;busy=true;$('camera-start').disabled=true;$('camera-stop').disabled=false;
    status('Loading hand model / WASM from jsDelivr and Google (no frames uploaded)…');
    try{
      const loading=import('./hand-tracker.js').then(m=>m.createHandTracker()).then(result=>{
        if(token!==generation){result.close();return null;}return result;
      });
      const model=await wait(loading);
      if(token!==generation)return;
      tracker=model;status('Allow camera permission in your browser. No microphone requested.');
      const acquiring=navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:640},height:{ideal:480},frameRate:{ideal:24,max:30}}}).then(result=>{
        if(token!==generation){result.getTracks().forEach(t=>t.stop());return null;}return result;
      });
      const acquired=await wait(acquiring);
      if(token!==generation)return;
      stream=acquired;
      for(const track of stream.getVideoTracks()){
        track.addEventListener('ended',()=>{if(token===generation)stop('Camera disconnected. Restart camera or continue drawing manually.');},{once:true});
        track.addEventListener('mute',()=>{if(token===generation)stop('Camera interrupted. Restart camera when available.');},{once:true});
      }
      video.srcObject=stream;await wait(video.play(),15000);
      if(token!==generation)return;
      overlay.width=video.videoWidth||640;overlay.height=video.videoHeight||480;
      $('camera-preview').style.aspectRatio=`${overlay.width} / ${overlay.height}`;
      $('camera-preview').hidden=false;busy=false;running=true;lastTime=-1;lastFrame=0;reset();
      status('Camera on · show one open hand, then pinch thumb + index to draw.');
      raf=requestAnimationFrame(frame);
    }catch(error){
      if(token!==generation)return;
      const text=error.name==='NotAllowedError'?'Camera permission denied. Allow camera in browser settings or draw manually.':error.name==='NotFoundError'?'No camera found. Mouse and touch still work.':error.name==='NotReadableError'?'Camera busy or unavailable. Close other camera apps and retry.':`Camera failure: ${error.message}. Mouse and touch still work.`;
      stop(text);
    }
  }
  function drawOverlay(hand,result){
    const w=overlay.width,h=overlay.height,mirror=$('camera-mirror').checked,margin=Number($('camera-margin').value);
    video.style.transform=mirror?'scaleX(-1)':'none';ctx.clearRect(0,0,w,h);
    ctx.strokeStyle='#c5fa6388';ctx.lineWidth=2;ctx.setLineDash([8,6]);ctx.strokeRect(margin*w,margin*h,(1-2*margin)*w,(1-2*margin)*h);ctx.setLineDash([]);
    if(!hand)return;
    const p=i=>({x:(mirror?1-hand[i].x:hand[i].x)*w,y:hand[i].y*h});
    const a=p(4),b=p(8);ctx.strokeStyle=result.down?'#c5fa63':'#ffad73';ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    for(const i of [4,8]){const q=p(i);ctx.beginPath();ctx.arc(q.x,q.y,i===8?10:6,0,Math.PI*2);ctx.fillStyle=result.down?'#c5fa63':'#ffad73';ctx.fill();}
  }
  function frame(now){
    if(!running)return;
    try{
      if(video.readyState>=2&&video.currentTime!==lastTime&&now-lastFrame>=50){
        lastTime=video.currentTime;lastFrame=now;
        const hand=tracker.detectForVideo(video,now).landmarks?.[0]||null;
        if(!canDraw())reset();
        const result=input.next(canDraw()?hand:null,{mirror:$('camera-mirror').checked,margin:Number($('camera-margin').value),threshold:Number($('camera-pinch').value),aspect:overlay.width/overlay.height});
        onGesture(result);drawOverlay(hand,result);
        status(!hand?'Camera on · no hand found. Show one hand in good light.':!canDraw()?'Camera on · manual drawing has priority.':result.down?'Camera on · DRAWING — release pinch to leave a rest.':result.armed?'Camera on · pen up / move freely; pinch to draw.':'Camera on · open thumb + index first to arm drawing.');
      }
      raf=requestAnimationFrame(frame);
    }catch(error){stop(`Camera failure: ${error.message}. Mouse and touch still work.`);}
  }
  $('camera-start').onclick=start;$('camera-stop').onclick=()=>stop();
  for(const id of ['camera-mirror','camera-margin','camera-pinch'])$(id).addEventListener('change',reset);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&(running||busy))stop('Camera off while tab is hidden. Press Start camera to resume.');});
  window.addEventListener('pagehide',()=>stop());
  return {reset,stop};
}
