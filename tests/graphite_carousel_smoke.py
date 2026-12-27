"""Real native touch scroll-snap, desktop pointer drag, neutral theme and image aspect ratios."""
import os,subprocess,time,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1];os.chdir(ROOT)
base='http://127.0.0.1:43736/'
srv=subprocess.Popen([os.environ['MOVIO_TEST_BINARY']],env={**os.environ,'HOST':'127.0.0.1','PORT':'43736','TMDB_TOKEN':'','MOVIO_PREVIEW_PASSWORD':''},stdout=subprocess.DEVNULL)
try:
 for _ in range(100):
  try:urllib.request.urlopen(base,timeout=1);break
  except Exception:time.sleep(.05)
 else:raise RuntimeError('Go preview not ready')
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
  for w,h in [(320,640),(390,844),(430,932),(1280,900)]:
   page=browser.new_page(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=w<600,is_mobile=w<600)
   errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(base);page.wait_for_timeout(280)
   stage=page.locator('#home-carousel');card=page.locator('.home-poster[data-current=true]');first=card.get_attribute('data-home-card')
   expect(card).to_be_visible()
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
   assert stage.evaluate("e=>getComputedStyle(e).scrollSnapType")=='x mandatory'
   assert stage.evaluate("e=>e.scrollWidth>e.clientWidth")
   ratio=card.evaluate('e=>e.offsetWidth/e.offsetHeight');assert abs(ratio-.8)<.015,(w,ratio)
   ratio=page.locator('.home-shelf-card .poster').first.evaluate('e=>e.offsetWidth/e.offsetHeight');assert abs(ratio-2/3)<.015,(w,ratio)
   assert abs(float(page.locator('.home-poster[data-current=false]').first.evaluate('e=>getComputedStyle(e).opacity'))-.55)<.05
   assert page.locator('.home-poster[data-current=false]').first.evaluate('e=>getComputedStyle(e).transform').startswith('matrix(0.88')
   for selector in ['body','.header','.bottom-nav','.home-pill[aria-pressed=true]','.home-actions .primary']:
    # RGB values can differ by at most 1 for the chosen near-black neutrals.
    colors=page.locator(selector).evaluate(r"""e=>{let s=getComputedStyle(e);return [s.backgroundColor,s.backgroundImage,s.color,s.borderColor].flatMap(v=>[...v.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/g)].map(m=>m.slice(1).map(Number)))}""")
    assert all(max(c)-min(c)<=2 for c in colors),(selector,colors)
   assert 'blur(12px)' in page.locator('#nav').evaluate("e=>getComputedStyle(e).backdropFilter")
   b=card.bounding_box();x=b['x']+b['width']*.88;y=b['y']+b['height']*.35;dx=round(b['width']*.76)
   if w<600:
    cdp=page.context.new_cdp_session(page);cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
    for i in range(1,10):
     cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x-dx*i/9,'y':y}]});page.wait_for_timeout(13)
    cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});cdp.detach()
   else:
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x-dx,y,steps=9);page.mouse.up()
   print('Checking gesture',w,flush=True);expect(page.locator('.home-poster[data-current=true]')).not_to_have_attribute('data-home-card',first)
   page.wait_for_function("""first=>{let s=document.querySelector('#home-carousel'),c=s.querySelector('[data-current=true]');let a=s.getBoundingClientRect(),b=c.getBoundingClientRect();return !s.dataset.scrolling && c.dataset.homeCard!==first && c.querySelector('[data-art-id]').dataset.artId===document.querySelector('#home-actions [data-action=details]').dataset.id && Math.abs(a.x+a.width/2-b.x-b.width/2)<3}""",arg=first)
   # Real selected action follows the snapped poster, not the previously visible film.
   active=page.locator('.home-poster[data-current=true] h2').inner_text()
   page.get_by_role('button',name='Movie details & trailer').click()
   expect(page.locator('.detail-title h2')).to_have_text(active)
   page.get_by_role('navigation').get_by_role('button',name='Discover',exact=True).click()
   expect(page.locator('#swipe-card .blind-fallback')).to_be_visible()
   assert page.locator('#swipe-card img,iframe,video').count()==0
   assert page.locator('#swipe-card .blind-art').evaluate("e=>getComputedStyle(e).filter")=='none'
   page.get_by_role('button',name='Reveal film details').click();expect(page.get_by_role('heading',name='Movie Details')).to_be_visible()
   assert not errors,errors
   page.close()
  browser.close()
 print('PASS: native horizontal snap on 3 mobile viewport touch surfaces, desktop pointer drag, centered selected film and correct reveal, neutral UI palette, 4:5 hero/2:3 shelf, 12px nav blur, no image/filter in hidden no-clip feed.')
finally:srv.terminate();srv.wait(timeout=5)
