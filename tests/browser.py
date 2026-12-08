"""Self-contained local-only browser acceptance test; server is always torn down."""
import functools, http.server, json, math, os, pathlib, threading
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[1]
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None: pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet,directory=str(ROOT)))
threading.Thread(target=server.serve_forever,daemon=True).start()
artifacts=pathlib.Path(os.environ.get('M3DSACID_ARTIFACTS', ROOT/'artifacts'/'current')); artifacts.mkdir(parents=True,exist_ok=True)
results={};errors=[]
try:
  with sync_playwright() as p:
    browser=p.chromium.launch(channel=os.environ.get('M3DSACID_BROWSER_CHANNEL', 'chrome'),headless=True,args=['--autoplay-policy=user-gesture-required'])
    page=browser.new_page(viewport={'width':1440,'height':1100},device_scale_factor=1)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='networkidle')
    assert page.locator('#note-count').inner_text() != '0 NOTES'
    page.screenshot(path=str(artifacts/'m3dsacid-desktop.png'),full_page=True)
    audit=page.evaluate(r"""() => {
      const ids=[...document.querySelectorAll('[id]')].map(el=>el.id);
      const badDescriptions=[...document.querySelectorAll('[aria-describedby],[aria-labelledby]')]
        .flatMap(el=>['aria-describedby','aria-labelledby'].flatMap(key=>(el.getAttribute(key)||'').split(/\s+/)
        .filter(id=>id&&!document.getElementById(id))));
      const unlabeled=[...document.querySelectorAll('input,select')].filter(el=>!el.labels?.length&&!el.hasAttribute('aria-label'));
      return {title:document.title,language:document.documentElement.lang,description:!!document.querySelector('meta[name=description]'),
        canonical:!!document.querySelector('link[rel=canonical]'),noindex:document.querySelector('meta[name=robots]').content.includes('noindex'),
        duplicateIds:ids.length-new Set(ids).size,brokenReferences:badDescriptions,unlabeledControls:unlabeled.length,
        h1:document.querySelectorAll('h1').length,main:document.querySelectorAll('main').length};
    }""")
    assert audit['description'] and audit['canonical'] and audit['noindex'] and audit['language']=='en'
    assert audit['h1']==audit['main']==1 and audit['duplicateIds']==audit['unlabeledControls']==0 and not audit['brokenReferences'],audit
    results['document']=audit
    page.keyboard.press('Tab');assert page.locator('.skip').evaluate('el=>el===document.activeElement')
    page.keyboard.press('Enter');assert page.locator('#instrument').evaluate('el=>el===document.activeElement')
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
    page.locator('#clear').click()
    page.locator('#score').scroll_into_view_if_needed()
    box=page.locator('#score').bounding_box()
    x,y=box['x']+box['width']*.52,box['y']+box['height']*.5
    r=min(box['width'],box['height'])*.22
    # Nearly closed is not enough if the stroke does not turn all the way around.
    for phase in [math.pi, math.tau]:
      page.mouse.move(x+r,y);page.mouse.down()
      for i in range(1,61):
        a=phase*i/60
        page.mouse.move(x+r*math.cos(a),y+r*math.sin(a))
      page.mouse.up()
      page.wait_for_function(f'm3dsacid.getState().circles.length=={int(phase==math.tau)}')
    assert 'arpeggio' in page.locator('#gesture-status').inner_text().lower()
    assert page.evaluate('m3dsacid.getState().circleSteps.some(step=>step.length)')
    page.locator('#undo').click();assert page.evaluate('m3dsacid.getState().circles.length')==0
    page.locator('#add-circle').click();assert page.evaluate('m3dsacid.getState().circles.length')==1
    results['circle']='open stroke rejected; closed mouse O and starter O accepted; undo removes its arpeggio'

    touch=browser.new_page(viewport={'width':1280,'height':900},has_touch=True)
    touch.on('pageerror',lambda e:errors.append(str(e)))
    touch.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='networkidle')
    touch.locator('#clear').click()
    touch.locator('#sound').click()
    touch.wait_for_function('m3dsacid.getState().audioState==="running"')
    touch.locator('#score').scroll_into_view_if_needed()
    box=touch.locator('#score').bounding_box()
    cdp=touch.context.new_cdp_session(touch)
    points=[dict(x=box['x']+.22*box['width'],y=box['y']+(.10+i*.085)*box['height'],id=i,force=.4+i*.055) for i in range(10)]
    cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':points})
    touch.wait_for_function('m3dsacid.getState().activePointers===10 && m3dsacid.getState().activeLiveVoices===10')
    assert touch.evaluate('m3dsacid.getState().strokes')==10
    for offset in [.02,.04,.075,.125]:
      cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{**p,'x':p['x']+offset*box['width']} for p in points]})
    cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    touch.wait_for_function('m3dsacid.getState().activePointers===0 && m3dsacid.getState().activeLiveVoices===0')
    assert touch.evaluate('m3dsacid.getState().strokes')==10
    assert touch.evaluate('Math.max(...m3dsacid.getState().layers.map(notes=>notes.length))')==10
    results['tenTouch']='real Chrome touch events: ten concurrent contacts, ten compiled layers, ten held voices and full release'
    touch.close()

    page.reload(wait_until='networkidle');page.locator('#root').select_option('9');page.locator('#scale').select_option('minor');page.locator('#grid').select_option('32')
    page.screenshot(path=str(artifacts/'m3dsacid-sequencer.png'),full_page=True)
    results['widths']={}
    for width in [1440,1024,768,390,320]:
      page.set_viewport_size({'width':width,'height':900});page.wait_for_timeout(100)
      dims=page.evaluate('({scroll:document.documentElement.scrollWidth,width:innerWidth,canvas:document.querySelector("canvas").getBoundingClientRect().width})')
      assert dims['scroll']<=width,(width,dims);assert dims['canvas']>180;results['widths'][str(width)]=dims
      if width==390:page.screenshot(path=str(artifacts/'m3dsacid-mobile.png'),full_page=True)
    page.emulate_media(reduced_motion='reduce');assert page.locator('#play').is_visible()
    results['keyboard']='canvas arrows + Enter, undo, drum Space passed';results['controls']='tempo/root/scale/grid/voice/accent/glide/drum mute passed';results['errors']=errors;assert not errors
    browser.close()
finally:
  server.shutdown();server.server_close()
(artifacts/'browser-results.json').write_text(json.dumps(results,indent=2)+'\n')
print(json.dumps(results,indent=2))
