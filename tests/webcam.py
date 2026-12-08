"""SIMULATION ONLY: synthetic video, mocked getUserMedia and hand tracker. No physical camera."""
import functools, http.server, json, math, os, pathlib, threading
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
artifacts=pathlib.Path(os.environ.get('M3DSACID_ARTIFACTS', ROOT/'artifacts'/'current')); artifacts.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None: pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT)))
threading.Thread(target=server.serve_forever,daemon=True).start()
MOCK='''export async function createHandTracker(){
 if(window.modelFail)throw Error('Simulated model download failure');
 if(window.modelWait)await new Promise(r=>window.finishModel=r);
 window.modelsCreated=(window.modelsCreated||0)+1;
 return {detectForVideo(){if(window.detectFail)throw Error('Simulated inference failure');return window.handFrame || {landmarks:window.simHand?[window.simHand]:[]};},close(){window.modelsClosed=(window.modelsClosed||0)+1;}};
}'''
MEDIA='''window.mediaCalls=0;window.tracksStopped=0;
navigator.mediaDevices.getUserMedia=async request=>{
 if(request.audio!==false)throw Error('Only video expected');
 window.mediaCalls++;
 if(window.deny)throw new DOMException('Simulated denial','NotAllowedError');
 const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
 const ctx=canvas.getContext('2d');const timer=setInterval(()=>{ctx.fillStyle='#20291b';ctx.fillRect(0,0,640,480);ctx.fillStyle='#c5fa63';ctx.font='22px monospace';ctx.fillText('SIMULATED CAMERA / NO WEBCAM',45,230);},30);
 const stream=canvas.captureStream(30);window.simStream=stream;
 for(const track of stream.getTracks()){const stop=track.stop.bind(track);track.stop=()=>{window.tracksStopped++;clearInterval(timer);stop();};}
 if(window.mediaWait)await new Promise(r=>window.finishMedia=r);
 return stream;
};
window.hand=(x=.3,y=.4,gap=.12)=>{const h=Array.from({length:21},()=>({x:.5,y:.5}));h[0]={x:.5,y:.8};h[9]={x:.5,y:.5};h[8]={x,y};h[4]={x:x+gap,y};window.simHand=h;};
window.setHands=hands=>{
 window.handFrame={
   landmarks:hands.map(({x,y,pinch})=>{
     const points=Array.from({length:21},()=>({x,y}));
     points[0]={x,y:y+.33};points[9]={x,y:y+.14};points[4]={x:x+(pinch?.015:.13),y};
     points[12]={x:x+.036,y:y-.04};points[16]={x:x+.08,y:y+.03};points[20]={x:x+.11,y:y+.08};
     return points;
   }),
   handedness:hands.map(({side})=>[{categoryName:side}]),
 };
};
window.setPerformanceHands=hands=>{
 window.handFrame={
   landmarks:hands.map(({x,extended=[],dy=0})=>{
     const points=Array.from({length:21},()=>({x,y:.7+dy}));
     const put=(index,px,py)=>{points[index]={x:px,y:py+dy,z:0};};
     put(0,x,.79);
     [8,12,16,20].forEach((tip,i)=>{
       const px=x+[-.045,0,.045,.085][i];
       const levels=extended.includes(i+1)?[.60,.55,.50,.45]:[.60,.55,.56,.605];
       levels.forEach((py,j)=>put(tip-3+j,px,py));
     });
     put(1,x-.025,.74);put(2,x-.067,.71);put(3,x-.110,.68);
     if(extended.includes(0))put(4,x-.155,.65);
     else put(4,x-.060,.645);
     return points;
   }),
   handedness:hands.map(({side})=>[{categoryName:side}]),
 };
};'''
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel=os.environ.get('M3DSACID_BROWSER_CHANNEL', 'chrome'),headless=True)
  page=browser.new_page(viewport={'width':1440,'height':1200});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.add_init_script(MEDIA)
  page.route('**/hand-tracker.js',lambda route:route.fulfill(body=MOCK,content_type='application/javascript'))
  page.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='networkidle')
  assert page.evaluate('mediaCalls')==0
  assert page.locator('#camera-start').is_visible()
  assert page.locator('#camera-mode').input_value()=='all'
  page.locator('#clear').click();page.locator('#camera-start').click()
  page.evaluate('setHands([{side:"Left",x:.21,y:.36},{side:"Right",x:.61,y:.44}])')
  page.wait_for_function('m3dsacid.getState().activeCameraFingers===10')
  assert 'Both hands tracked' in page.locator('#camera-status').inner_text()
  page.locator('#camera-mode').select_option('pinch')
  page.evaluate('window.handFrame=null')
  page.locator('#clear').click()
  page.wait_for_function('document.querySelector("#camera-status").textContent.includes("Camera on")')
  assert page.evaluate('mediaCalls')==1
  assert page.evaluate('m3dsacid.getState().strokes')==0
  page.evaluate('hand()');page.wait_for_timeout(140)
  page.evaluate('hand(.2,.3,.01)');page.wait_for_timeout(180)
  page.evaluate('hand(.3,.4,.01)');page.wait_for_timeout(180)
  assert page.evaluate('m3dsacid.getState().strokes')==1
  page.evaluate('hand()');page.wait_for_timeout(180)
  page.evaluate('hand(.85,.4,.01)');page.wait_for_timeout(180)
  assert page.evaluate('m3dsacid.getState().strokes')==2
  assert page.evaluate('m3dsacid.getState().notes.slice(9,23).every(n=>n===null)')
  page.evaluate('hand()');page.wait_for_timeout(100)
  # Test-only unmirrored badge: screenshots must not be mistaken for hardware evidence.
  page.locator('.camera-live').evaluate("el=>el.textContent='SIMULATION / NO PHYSICAL CAMERA'")
  page.screenshot(path=str(artifacts/'webcam-simulation.png'),full_page=True)
  page.locator('.camera-panel').screenshot(path=str(artifacts/'camera-panel-simulation.png'))
  for width in [390,320]:
   page.set_viewport_size({'width':width,'height':950});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.screenshot(path=str(artifacts/'webcam-mobile-simulation.png'),full_page=True)
  page.locator('.camera-panel').screenshot(path=str(artifacts/'camera-panel-mobile-simulation.png'))
  page.locator('#camera-stop').click();assert page.evaluate('tracksStopped')==1;assert page.evaluate('modelsClosed')==1
  assert page.evaluate('document.querySelector("#camera-video").srcObject===null')
  # Manual input still works after camera stop.
  page.locator('#score').focus();page.keyboard.press('Enter');assert page.evaluate('m3dsacid.getState().strokes')==3
  # Camera geometry uses a simulated stream and generated MediaPipe-format landmarks.
  page.set_viewport_size({'width':1440,'height':1100})
  page.locator('#clear').click()
  page.locator('#camera-start').click()
  page.wait_for_function('document.querySelector("#camera-status").textContent.includes("Camera on")')
  page.evaluate('setHands([{side:"Left",x:.60,y:.4,pinch:false}])')
  page.wait_for_function('document.querySelector("#camera-status").textContent.includes("Pinch thumb")')
  for i in range(38):
   theta=min(34,max(0,i-2))*math.tau/34
   page.evaluate('tip=>setHands([tip])',{'side':'Left','x':.48+.12*math.cos(theta),'y':.45+.13*math.sin(theta),'pinch':True})
   page.wait_for_timeout(74)
  page.evaluate('setHands([{side:"Left",x:.60,y:.45,pinch:false}])')
  page.wait_for_function('m3dsacid.getState().circles.length===1')
  assert sum(map(len,page.evaluate('m3dsacid.getState().circleSteps')))==1
  page.locator('#clear').click()
  page.locator('#camera-mode').select_option('all')
  page.evaluate('setHands([{side:"Left",x:.21,y:.36},{side:"Right",x:.61,y:.44}])')
  page.wait_for_function('document.querySelector("#camera-status").textContent.includes("Both hands tracked")')
  page.locator('#sound').click()
  page.wait_for_function('m3dsacid.getState().activeCameraFingers===10 && m3dsacid.getState().activeLiveVoices===10')
  for i in range(6):
   page.evaluate('i=>setHands([{side:"Right",x:.61+i*.013,y:.44},{side:"Left",x:.21+i*.013,y:.36}])',i)
   page.wait_for_timeout(72)
  assert page.evaluate('m3dsacid.getState().strokes')==10
  page.evaluate('setHands([{side:"Right",x:.66,y:.35}])')
  page.wait_for_function('m3dsacid.getState().activeCameraFingers===5 && m3dsacid.getState().activeLiveVoices===5')
  page.locator('#camera-ink').focus();page.keyboard.press('Alt+i')
  page.wait_for_function('m3dsacid.getState().activeCameraFingers===0 && m3dsacid.getState().activeLiveVoices===0')
  page.locator('#camera-stop').click()
  assert page.evaluate('modelsCreated===modelsClosed && simStream.getTracks().every(t=>t.readyState==="ended")')

  # A fresh load ensures audio starts via the actual Performance control.
  page.reload(wait_until='networkidle')
  page.locator('#camera-mode').select_option('performance')
  assert page.evaluate('mediaCalls')==0
  page.locator('#camera-start').click()
  page.wait_for_function('document.querySelector("#camera-status").textContent.includes("Camera on")')
  assert page.evaluate('m3dsacid.getState().audioState')=='not-started'
  original=page.evaluate('({layers:m3dsacid.getState().layers,drums:m3dsacid.getState().settings.drums})')
  page.evaluate('setPerformanceHands([{side:"Left",x:.28,extended:[0,1,2,3,4]},{side:"Right",x:.72,extended:[0,1,2,3,4]}])')
  page.get_by_role('button',name='Start performing').click()
  assert page.evaluate('m3dsacid.getState().audioState')=='running'
  page.wait_for_timeout(250)
  assert page.evaluate('m3dsacid.getState().performanceRoles')==[]
  page.evaluate('setPerformanceHands([{side:"Left",x:.28},{side:"Right",x:.72}])')
  page.wait_for_timeout(250)
  page.evaluate('setPerformanceHands([{side:"Left",x:.28,extended:[1]},{side:"Right",x:.72,extended:[3]}])')
  page.wait_for_function('m3dsacid.getState().performanceAudio.activeFingers===2')
  playing=page.evaluate('m3dsacid.getState().performanceAudio')
  assert [(c['role'],len(c['midi'])) for c in playing['contacts']]==[('kick',0),('chord',3)]
  page.evaluate('setPerformanceHands([{side:"Right",x:.72,extended:[3],dy:-.10},{side:"Left",x:.28}])')
  page.wait_for_function('old=>{const p=m3dsacid.getState().performanceAudio;return p.activeFingers===1 && p.contacts[0].midi[0]>old}',arg=playing['contacts'][1]['midi'][0])
  assert page.evaluate('m3dsacid.getState().performanceRoles')==['chord']
  page.evaluate('setPerformanceHands([{side:"Right",x:.72,extended:[3],dy:-.10},{side:"Left",x:.28,extended:[1]}])')
  page.wait_for_function('m3dsacid.getState().performanceAudio.activeFingers===2')
  page.evaluate('setPerformanceHands([{side:"Left",x:.28,extended:[1]}])')
  page.wait_for_function('m3dsacid.getState().performanceAudio.activeFingers===1 && m3dsacid.getState().performanceAudio.activeVoices===0')
  page.get_by_role('button',name='Stop performing').click()
  page.wait_for_function('m3dsacid.getState().performanceAudio.activeFingers===0 && m3dsacid.getState().performanceRoles.length===0')
  assert page.evaluate('({layers:m3dsacid.getState().layers,drums:m3dsacid.getState().settings.drums})')==original
  for width in (390,320):
   page.set_viewport_size({'width':width,'height':950})
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.locator('#camera-stop').click()
  page.locator('#camera-mode').select_option('pinch')
  page.evaluate('window.handFrame=null;window.deny=true');page.locator('#camera-start').click();page.wait_for_function('document.querySelector("#camera-status").textContent.includes("permission denied")')
  assert not page.locator('#camera-start').is_disabled()
  page.evaluate('window.deny=false;window.modelFail=true');page.locator('#camera-start').click();page.wait_for_function('document.querySelector("#camera-status").textContent.includes("failure")')
  # Any stream acquired while a model fails is released; implementation loads model first.
  page.evaluate('window.modelFail=false;window.modelWait=true');page.locator('#camera-start').click();page.wait_for_function('!!window.finishModel')
  page.locator('#camera-stop').click();page.evaluate('finishModel()');page.wait_for_timeout(200)
  assert page.locator('#camera-start').is_enabled()
  assert page.evaluate('modelsCreated===modelsClosed')
  page.evaluate('window.modelWait=false');page.locator('#camera-start').click();page.wait_for_function('document.querySelector("#camera-status").textContent.includes("Camera on")')
  page.evaluate('simStream.getTracks()[0].dispatchEvent(new Event("ended"))')
  page.wait_for_function('document.querySelector("#camera-start").disabled===false')
  page.locator('#camera-start').click();page.wait_for_function('document.querySelector("#camera-status").textContent.includes("Camera on")')
  page.evaluate('window.detectFail=true');page.wait_for_function('document.querySelector("#camera-status").textContent.includes("failure")')
  assert page.evaluate('modelsCreated===modelsClosed')
  assert page.evaluate('document.querySelector("#camera-video").srcObject===null')
  # Pending permission cancellation: late synthetic tracks must be stopped, not attached.
  page.evaluate('window.detectFail=false;window.mediaWait=true');page.locator('#camera-start').click();page.wait_for_function('!!window.finishMedia')
  page.locator('#camera-stop').click();page.evaluate('finishMedia()');page.wait_for_timeout(150)
  assert page.evaluate('simStream.getTracks().every(t=>t.readyState==="ended")')
  assert page.evaluate('document.querySelector("#camera-video").srcObject===null')
  page.evaluate('window.mediaWait=false');page.locator('#camera-start').click();page.wait_for_function('document.querySelector("#camera-status").textContent.includes("Camera on")')
  page.evaluate('Object.defineProperty(document,"hidden",{configurable:true,get:()=>true});document.dispatchEvent(new Event("visibilitychange"))')
  assert page.locator('#camera-start').is_enabled();assert page.evaluate('modelsCreated===modelsClosed')
  page.evaluate('Object.defineProperty(document,"hidden",{configurable:true,get:()=>false})')
  page.locator('#camera-start').click();page.wait_for_function('document.querySelector("#camera-status").textContent.includes("Camera on")')
  page.evaluate('window.dispatchEvent(new Event("pagehide"))')
  assert page.locator('#camera-start').is_enabled();assert page.evaluate('modelsCreated===modelsClosed')
  assert page.evaluate('simStream.getTracks().every(t=>t.readyState==="ended")')
  assert not errors,errors
  results={'type':'SIMULATION — not a physical camera test','noAutoStart':True,'pinchStrokesAndRests':True,'pinchCircleArpeggio':True,'tenFingertipsWithReorderAndPartialLoss':True,'tenLiveVoices':True,'altIInkToggle':True,'performanceLostHandRelease':True,'performancePitchAndDrumRetrigger':True,'performanceScorePreserved':True,'stopReleasesResources':True,'permissionDenial':True,'modelFailure':True,'cancelDuringLoad':True,'cancelDuringPermission':True,'hiddenTabStop':True,'pagehideStop':True,'trackEnded':True,'inferenceFailure':True,'manualFallback':True,'responsive':[390,320],'errors':errors}
  (artifacts/'webcam-results.json').write_text(json.dumps(results,indent=2)+'\n');print(json.dumps(results,indent=2))
  browser.close()
finally:
 server.shutdown();server.server_close()
