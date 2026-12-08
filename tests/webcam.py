"""SIMULATION ONLY: synthetic video, mocked getUserMedia and hand tracker. No physical camera."""
import functools, http.server, json, pathlib, threading
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None: pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT)))
threading.Thread(target=server.serve_forever,daemon=True).start()
MOCK='''export async function createHandTracker(){
 if(window.modelFail)throw Error('Simulated model download failure');
 if(window.modelWait)await new Promise(r=>window.finishModel=r);
 window.modelsCreated=(window.modelsCreated||0)+1;
 return {detectForVideo(){if(window.detectFail)throw Error('Simulated inference failure');return {landmarks:window.simHand?[window.simHand]:[]};},close(){window.modelsClosed=(window.modelsClosed||0)+1;}};
}'''
MEDIA='''window.mediaCalls=0;window.tracksStopped=0;
navigator.mediaDevices.getUserMedia=async()=>{
 window.mediaCalls++;
 if(window.deny)throw new DOMException('Simulated denial','NotAllowedError');
 const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
 const ctx=canvas.getContext('2d');const timer=setInterval(()=>{ctx.fillStyle='#20291b';ctx.fillRect(0,0,640,480);ctx.fillStyle='#c5fa63';ctx.font='22px monospace';ctx.fillText('SIMULATED CAMERA / NO WEBCAM',45,230);},30);
 const stream=canvas.captureStream(30);window.simStream=stream;
 for(const track of stream.getTracks()){const stop=track.stop.bind(track);track.stop=()=>{window.tracksStopped++;clearInterval(timer);stop();};}
 if(window.mediaWait)await new Promise(r=>window.finishMedia=r);
 return stream;
};
window.hand=(x=.3,y=.4,gap=.12)=>{const h=Array.from({length:21},()=>({x:.5,y:.5}));h[0]={x:.5,y:.8};h[9]={x:.5,y:.5};h[8]={x,y};h[4]={x:x+gap,y};window.simHand=h;};'''
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='chrome',headless=True)
  page=browser.new_page(viewport={'width':1440,'height':1200});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.add_init_script(MEDIA)
  page.route('**/hand-tracker.js',lambda route:route.fulfill(body=MOCK,content_type='application/javascript'))
  page.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='networkidle')
  assert page.evaluate('mediaCalls')==0
  assert page.locator('#camera-start').is_visible()
  page.locator('#clear').click();page.locator('#camera-start').click()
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
  assert page.evaluate('m3dsacid.getState().notes.slice(8,25).every(n=>n===null)')
  page.evaluate('hand()');page.wait_for_timeout(100)
  # Test-only unmirrored badge: screenshots must not be mistaken for hardware evidence.
  page.locator('.camera-live').evaluate("el=>el.textContent='SIMULATION / NO PHYSICAL CAMERA'")
  page.screenshot(path=str(ROOT/'artifacts'/'webcam-simulation.png'),full_page=True)
  page.locator('.camera-panel').screenshot(path=str(ROOT/'artifacts'/'camera-panel-simulation.png'))
  for width in [390,320]:
   page.set_viewport_size({'width':width,'height':950});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.screenshot(path=str(ROOT/'artifacts'/'webcam-mobile-simulation.png'),full_page=True)
  page.locator('.camera-panel').screenshot(path=str(ROOT/'artifacts'/'camera-panel-mobile-simulation.png'))
  page.locator('#camera-stop').click();assert page.evaluate('tracksStopped')==1;assert page.evaluate('modelsClosed')==1
  assert page.evaluate('document.querySelector("#camera-video").srcObject===null')
  # Manual input still works after camera stop.
  page.locator('#score').focus();page.keyboard.press('Enter');assert page.evaluate('m3dsacid.getState().strokes')==3
  page.evaluate('window.deny=true');page.locator('#camera-start').click();page.wait_for_function('document.querySelector("#camera-status").textContent.includes("permission denied")')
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
  results={'type':'SIMULATION — not a physical camera test','noAutoStart':True,'pinchStrokesAndRests':True,'stopReleasesResources':True,'permissionDenial':True,'modelFailure':True,'cancelDuringLoad':True,'cancelDuringPermission':True,'hiddenTabStop':True,'pagehideStop':True,'trackEnded':True,'inferenceFailure':True,'manualFallback':True,'responsive':[390,320],'errors':errors}
  (ROOT/'artifacts'/'webcam-results.json').write_text(json.dumps(results,indent=2)+'\n');print(json.dumps(results,indent=2))
  browser.close()
finally:
 server.shutdown();server.server_close()
