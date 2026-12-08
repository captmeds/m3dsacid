"""Self-contained local-only browser acceptance test; server is always torn down."""
import functools, http.server, json, pathlib, threading
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[1]
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None: pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet,directory=str(ROOT)))
threading.Thread(target=server.serve_forever,daemon=True).start()
artifacts=ROOT/'artifacts'; artifacts.mkdir(exist_ok=True)
results={};errors=[]
try:
  with sync_playwright() as p:
    browser=p.chromium.launch(channel='chrome',headless=True,args=['--autoplay-policy=user-gesture-required'])
    page=browser.new_page(viewport={'width':1440,'height':1100},device_scale_factor=1)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='networkidle')
    assert page.locator('#note-count').inner_text() != '0 NOTES'
    page.locator('#clear').click();assert page.locator('#note-count').inner_text()=='0 NOTES'
    box=page.locator('#score').bounding_box()
    assert box is not None
    page.mouse.move(box['x']+box['width']*.05,box['y']+box['height']*.7);page.mouse.down()
    page.mouse.move(box['x']+box['width']*.28,box['y']+box['height']*.3,steps=20);page.mouse.up()
    page.mouse.move(box['x']+box['width']*.7,box['y']+box['height']*.8);page.mouse.down()
    page.mouse.move(box['x']+box['width']*.87,box['y']+box['height']*.5,steps=15);page.mouse.up()
    drawing=page.evaluate('m3dsacid.getState()');assert drawing['strokes']==2
    assert all(n is None for n in drawing['notes'][11:21]);results['drawing']='two pointer strokes; central rest preserved'
    page.locator('#score').focus();page.keyboard.press('ArrowRight');page.keyboard.press('Enter');assert page.evaluate('m3dsacid.getState().strokes')==3
    page.locator('#undo').click();assert page.evaluate('m3dsacid.getState().strokes')==2
    page.locator('#tempo').fill('137');page.locator('#tempo').press('Tab')
    page.locator('#root').select_option('2');page.locator('#scale').select_option('pentatonic');page.locator('#grid').select_option('16')
    state=page.evaluate('m3dsacid.getState()');assert state['settings']['tempo']==137;assert state['settings']['root']==2;assert state['settings']['scale']=='pentatonic';assert all(n is None or i%2==0 for i,n in enumerate(state['notes']))
    page.locator('[data-voice=piano]').click();assert page.locator('#cutoff').is_disabled();assert page.evaluate('m3dsacid.getState().settings.voice')=='piano'
    page.locator('[data-voice=acid]').click();assert not page.locator('#cutoff').is_disabled()
    for key in ['accent','glide','drums']:
      page.locator('#'+key).click();assert page.locator('#'+key).get_attribute('aria-pressed')=='false';page.locator('#'+key).click()
    step=page.get_by_role('button',name='kick step 1',exact=True);step.click();assert step.get_attribute('aria-pressed')=='false';step.focus();page.keyboard.press('Space');assert step.get_attribute('aria-pressed')=='true'
    page.locator('#play').click();page.wait_for_timeout(450)
    live=page.evaluate('m3dsacid.getState()');assert live['audioState']=='running';assert live['playing'];assert live['step']>=0
    page.locator('#play').click();assert not page.evaluate('m3dsacid.getState().playing')
    page.locator('#play').click();page.wait_for_timeout(150);page.locator('#play').click()
    results['transport']={'audioContext':live['audioState'],'step':live['step'],'restart':'passed'}
    results['offlineAudio']=page.evaluate('''async()=>{const {synthNote,drum,createBus}=await import('./audio.js');const results={};for(const voice of ['acid','piano','kick','snare','hat','clap','silence']){const ctx=new OfflineAudioContext(1,44100,44100);const bus=createBus(ctx,.55);if(['acid','piano'].includes(voice))synthNote(ctx,bus.input,voice==='piano'?60:36,.02,.2,{voice,cutoff:720,resonance:9,envelope:2400,glide:true},38,true);else if(voice!=='silence')drum(ctx,bus.input,voice,.02);const buffer=await ctx.startRendering();const data=buffer.getChannelData(0);let sum=0,peak=0,finite=true;for(const v of data){sum+=v*v;peak=Math.max(peak,Math.abs(v));if(!Number.isFinite(v))finite=false;}results[voice]={rms:Math.sqrt(sum/data.length),peak,finite};}return results;}''')
    for voice,metrics in results['offlineAudio'].items():
      assert metrics['finite'];assert metrics['peak']<1
      if voice!='silence':assert metrics['rms']>0.00001,(voice,metrics)
      else:assert metrics['rms']==0
    page.locator('#demo').click();page.locator('#root').select_option('9');page.locator('#scale').select_option('minor');page.locator('#grid').select_option('32')
    page.screenshot(path=str(artifacts/'desktop.png'),full_page=True)
    results['widths']={}
    for width in [1440,1024,768,390,320]:
      page.set_viewport_size({'width':width,'height':900});page.wait_for_timeout(100)
      dims=page.evaluate('({scroll:document.documentElement.scrollWidth,width:innerWidth,canvas:document.querySelector("canvas").getBoundingClientRect().width})')
      assert dims['scroll']<=width,(width,dims);assert dims['canvas']>180;results['widths'][str(width)]=dims
      if width==390:page.screenshot(path=str(artifacts/'mobile.png'),full_page=True)
    page.emulate_media(reduced_motion='reduce');assert page.locator('#play').is_visible()
    results['keyboard']='canvas arrows + Enter, undo, drum Space passed';results['controls']='tempo/root/scale/grid/voice/accent/glide/drum mute passed';results['errors']=errors;assert not errors
    browser.close()
finally:
  server.shutdown();server.server_close()
(artifacts/'browser-results.json').write_text(json.dumps(results,indent=2)+'\n')
print(json.dumps(results,indent=2))
