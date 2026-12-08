"""Real pinned MediaPipe runtime/model network + blank-canvas inference; NO camera permission or hardware."""
import functools, http.server, json, os, pathlib, threading
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
artifacts=pathlib.Path(os.environ.get('M3DSACID_ARTIFACTS', ROOT/'artifacts'/'current')); artifacts.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None: pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT)))
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel=os.environ.get('M3DSACID_BROWSER_CHANNEL', 'chrome'),headless=True)
  page=browser.new_page();page.set_default_timeout(90000)
  downloads=[]
  page.on('response',lambda r:downloads.append({'url':r.url,'status':r.status}) if r.url.startswith(('https://cdn.jsdelivr.net/','https://storage.googleapis.com/')) else None)
  page.add_init_script("navigator.mediaDevices.getUserMedia=()=>{throw Error('Camera must not be requested in model smoke test');}")
  page.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='networkidle')
  assert not downloads,'External assets must not load before opt-in'
  result=page.evaluate('''async()=>{
   const {createHandTracker}=await import('./hand-tracker.js');const model=await createHandTracker();
   try{const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
    canvas.getContext('2d').fillRect(0,0,640,480);
    const result=model.detectForVideo(canvas,performance.now());
    return {runtimeLoaded:true,inferenceCompleted:true,blankFrameHands:result.landmarks.length,physicalCameraTested:false};
   }finally{model.close();}
  }''')
  assert result['blankFrameHands']==0
  result['downloads']=downloads
  assert all(r['status']==200 for r in downloads),downloads
  (artifacts/'model-load-results.json').write_text(json.dumps(result,indent=2)+'\n')
  print(json.dumps(result,indent=2));browser.close()
finally:
 server.shutdown();server.server_close()
