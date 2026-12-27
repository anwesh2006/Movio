"""Responsive actual Go web app rendered against locally mocked public metadata (no protected media)."""
import io,os,subprocess,time,urllib.request
from pathlib import Path
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1];os.chdir(ROOT)
base='http://127.0.0.1:43734/'
out=Path(os.environ.get('MOVIO_COMMUNITY_SCREENSHOTS','/tmp/movio-community-layout'));out.mkdir(exist_ok=True,parents=True)
srv=subprocess.Popen([os.environ['MOVIO_TEST_BINARY']],env={**os.environ,'HOST':'127.0.0.1','PORT':'43734','TMDB_TOKEN':'','MOVIO_PREVIEW_PASSWORD':''},stdout=subprocess.DEVNULL)
def artwork(n,size):
 im=Image.new('RGB',size,['#403257','#5a3b43','#25444e','#665551'][n%4]);d=ImageDraw.Draw(im);w,h=size
 d.ellipse((w*.14,h*.08,w*.86,h*.58),fill=['#b4a0dd','#df969e','#6cbcc4','#cb9b79'][n%4]);d.polygon([(0,h),(w*.5,h*.46),(w,h)],fill='#191321')
 d.text((w/2,h*.7),'SYNTHETIC TEST ART',fill='#ffffff',anchor='mm');b=io.BytesIO();im.save(b,'PNG');return b.getvalue()
films=[{'id':f'tmdb-{9001+n}','title':f'Fixture Film {n+1}','year':2024+n,'runtime':102,'language':'en','director':'Fixture Director','genres':['Drama','Sci-fi'],'traits':[],'description':'A synthetic movie used only for UI testing.','aliases':[],'source':'TMDB','poster':f'https://image.tmdb.org/t/p/w342/fixture{n}.png','backdrop':f'https://image.tmdb.org/t/p/w780/fixture{n}.png'} for n in range(4)]
def provider(r):
 n=0;id=r.request.url.split('id=')[-1].split('&')[0]
 if id.startswith('tmdb-900'):n=(int(id[-1])-1)%4
 data={'region':'IN','checkedAt':'2099-01-01T00:00:00Z','poster':f'https://image.tmdb.org/t/p/w342/fixture{n}.png','backdrop':f'https://image.tmdb.org/t/p/w780/fixture{n}.png','trailer':'abcdefghijk','score':{'value':8.1,'count':500},'offers':[],'cast':[{'name':'Fixture Actor','character':'Lead'}]}
 r.fulfill(json=data)
try:
 for _ in range(100):
  try:urllib.request.urlopen(base,timeout=1);break
  except Exception:time.sleep(.05)
 else:raise RuntimeError('Server failed to start')
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
  for w,h in [(320,640),(390,844),(430,932),(1280,900)]:
   pg=b.new_page(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=w<600,is_mobile=w<600,reduced_motion='reduce',service_workers='block')
   err=[];req=[];pg.on('pageerror',lambda e:err.append(str(e)));pg.on('request',lambda r:req.append(r.url))
   pg.route('**/api/config',lambda r:r.fulfill(json={'tmdb':True}))
   pg.route('**/api/catalog?*',lambda r:r.fulfill(json={'films':films,'page':1,'totalPages':1,'hasMore':False}))
   pg.route('**/api/movie?*',provider)
   pg.route('**/api/artwork?*',lambda r:r.fulfill(json={'poster':films[0]['poster'],'backdrop':films[0]['backdrop']}))
   pg.route('https://image.tmdb.org/**',lambda r:r.fulfill(content_type='image/png',body=artwork(int(r.request.url[-5]),(342,513) if '/w342/' in r.request.url else (780,440))))
   pg.goto(base)
   expect(pg.get_by_role('button',name='Show Fixture Film 1')).to_be_visible();pg.get_by_role('button',name='Show Fixture Film 1').click()
   expect(pg.locator('.home-poster[data-current=true] h2')).to_have_text('Fixture Film 1')
   expect(pg.locator('.home-poster[data-current=true] img')).to_be_visible()
   expect(pg.locator('#home-actions a')).to_have_count(1)
   no_overflow=lambda:pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
   assert no_overflow(),(w,'home')
   pg.screenshot(path=str(out/f'{w}-home-fixture.png'))
   pg.locator("#home-carousel").focus();pg.keyboard.press('ArrowRight')
   expect(pg.locator('.home-poster[data-current=true] h2')).to_have_text('Fixture Film 2')
   pg.get_by_role('button',name='Save to Watchlist').click()
   expect(pg.get_by_role('button',name='Remove from watchlist')).to_be_visible()
   pg.locator('.home-pill[data-id="Sci-fi"]').click();expect(pg.locator('.home-pill[data-id="Sci-fi"]')).to_have_attribute('aria-pressed','true')
   pg.get_by_role('button',name='Search movies').click();expect(pg.get_by_role('searchbox',name='Search films')).to_be_visible()
   pg.get_by_role('navigation').get_by_role('button',name='Discover',exact=True).click()
   card=pg.locator('#swipe-card');expect(card).to_be_visible()
   expect(card.locator('#reel-trailer')).to_contain_text('available after reveal')
   assert card.locator('.title-button,.cast-card,.film-score,img[alt]:not([alt=""])').count()==0
   assert card.locator('.blind-art .art-initial,.blind-art img').count()==0
   expect(card.locator('.blind-fallback')).to_be_visible()
   assert not any(f['title'] in pg.locator('main').inner_text() for f in films)
   assert not pg.locator('iframe,video').count()
   expect(card.get_by_role('button',name='Reveal film details')).to_be_visible()
   first=card.locator('[data-action=interested]').get_attribute('data-id')
   def reachable(label):
    control=pg.get_by_role('button',name=label,exact=True);r=control.bounding_box();assert r['width']>=44 and r['height']>=44,(w,label,r)
    assert control.evaluate('e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}'),(w,label)
   for label in ('Pass','Reveal film details','Open film comments','Open community rating'):reachable(label)
   assert no_overflow(),(w,'discover')
   pg.screenshot(path=str(out/f'{w}-discover-fixture.png'))
   card.focus();pg.keyboard.press('ArrowLeft');expect(card.locator('[data-action=interested]')).to_have_attribute('data-id',first)
   pg.keyboard.press('ArrowDown');expect(card.locator('[data-action=interested]')).not_to_have_attribute('data-id',first)
   card.focus();pg.keyboard.press('ArrowUp');expect(card.locator('[data-action=interested]')).to_have_attribute('data-id',first)
   # Right swipe reveals. At desktop use pointer mouse; mobile CDP touch events.
   rect=card.bounding_box();x=rect['x']+rect['width']*.40;y=rect['y']+rect['height']*.32
   if w<600:
    cdp=pg.context.new_cdp_session(pg);cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
    for j in range(1,7):cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x+100*j/6,'y':y}]})
    cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});cdp.detach()
   else:pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(x+100,y,steps=6);pg.mouse.up()
   expect(pg.get_by_role('heading',name='Movie Details')).to_be_visible()
   expect(pg.locator('.detail-title h2')).to_be_visible()
   expect(pg.get_by_role('link',name='Watch official trailer',exact=False)).to_be_visible()
   assert not pg.locator('iframe,video').count()
   pg.screenshot(path=str(out/f'{w}-details-fixture.png'))
   pg.get_by_role('navigation').get_by_role('button',name='Community',exact=True).click()
   expect(pg.get_by_role('heading',name='Community',exact=True)).to_be_visible()
   expect(pg.locator('.community-picker .film-row').first).to_be_visible()
   pg.get_by_role('navigation').get_by_role('button',name='Profile',exact=True).click()
   assert no_overflow(),(w,'profile')
   assert not any('youtube.com/' in r for r in req),req
   assert not err,err
   pg.close()
  b.close()
 print('PASS: actual Go UI at 320/390/430/desktop; live fixture Home, poster carousel, filter/search/save, concealed Discover incl. left no-op, vertical next/back, touch/pointer right reveal, verified external-only trailer, Community and auth/profile entry, no playback or external video request.')
finally:srv.terminate();srv.wait(timeout=5)
