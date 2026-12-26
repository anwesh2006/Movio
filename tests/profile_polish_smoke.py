"""Verify action affordances, avatar choice persistence, title-only online lookup, and offline fallback."""
import os, pathlib, subprocess, time, urllib.request
from urllib.parse import parse_qs,urlsplit
from playwright.sync_api import sync_playwright,expect
ROOT=pathlib.Path(__file__).resolve().parents[1]; os.chdir(ROOT)
base='http://127.0.0.1:43730/'
server=subprocess.Popen([os.environ['MOVIO_TEST_BINARY']],env={**os.environ,'HOST':'127.0.0.1','PORT':'43730','TMDB_TOKEN':'','MOVIO_PREVIEW_PASSWORD':''},stdout=subprocess.DEVNULL)
out=pathlib.Path(os.environ.get('MOVIO_POLISH_SCREENSHOTS','/tmp/movio-profile-polish'));out.mkdir(exist_ok=True,parents=True)
try:
 for _ in range(100):
  try:urllib.request.urlopen(base,timeout=1);break
  except Exception:time.sleep(.05)
 else:raise RuntimeError('Server not ready')
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
  for width,height in [(320,640),(390,844),(430,932),(1280,900)]:
   pg=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1,reduced_motion='reduce',is_mobile=width<600,has_touch=width<600,service_workers='block')
   page_errors=[];searches=[]
   pg.on('pageerror',lambda exc:page_errors.append(str(exc)))
   def catalog(route):
    params=parse_qs(urlsplit(route.request.url).query)
    if params.get('mode')==['search']:
     searches.append(params)
     if params['q']==['Arrival']:route.fulfill(status=503,json={'error':'offline'});return
     if params['q']==['Orbital Harbor']:
      route.fulfill(json={'page':1,'totalPages':1,'hasMore':False,'films':[{'id':'tmdb-9999','title':'Orbital Harbor','year':2024,'runtime':None,'language':'en','director':'','genres':[],'traits':[],'description':'Synthetic test movie.','aliases':[],'source':'TMDB'}]});return
    route.fulfill(json={'page':1,'totalPages':1,'hasMore':False,'films':[]})
   pg.route('**/api/config',lambda r:r.fulfill(json={'tmdb':True}))
   pg.route('**/api/catalog?*',catalog)
   pg.route('**/api/artwork?*',lambda r:r.fulfill(json={}))
   pg.route('**/api/movie?*',lambda r:r.fulfill(json={'region':'IN','checkedAt':'2099-01-01T00:00:00Z','offers':[]}))
   pg.goto(base)
   def no_overflow():assert pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),width
   def reachable(locator):
    locator.scroll_into_view_if_needed();bounds=locator.bounding_box()
    assert bounds['width']>=44 and bounds['height']>=44,(width,bounds)
    assert locator.evaluate("""e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}""")
   header_avatar=pg.locator('#header .avatar-button')
   reachable(header_avatar);header_avatar.click()
   expect(pg.get_by_role('heading',name='Profile',exact=True)).to_be_visible()
   expect(pg.get_by_role('button',name='Orbit avatar')).to_have_attribute('aria-pressed','true')
   for name in ('Orbit','Clapper','Spark','Moon','Ghost','Reel','Mountain','Cat'):reachable(pg.get_by_role('button',name=name+' avatar'))
   pg.get_by_role('button',name='Cat avatar').click()
   expect(pg.get_by_role('button',name='Cat avatar')).to_have_attribute('aria-pressed','true')
   assert pg.evaluate("JSON.parse(localStorage['movio.local.v1']).profile.avatar")=='cat'
   cat=header_avatar.inner_html()
   pg.screenshot(path=str(out/f'{width}-avatar.png'))
   pg.locator('#avatar-picker').get_by_role('button',name='Done').click()
   expect(pg.locator('#avatar-picker')).to_have_count(0)
   edit=pg.get_by_role('button',name='Edit Favorite Genres')
   reachable(edit);assert edit.locator('svg').count()==1
   assert edit.evaluate("el=>parseFloat(getComputedStyle(el).borderTopWidth)")>=1
   edit.click();pg.locator('[data-id="genres|Mystery"]').click()
   expect(pg.locator('[data-id="genres|Mystery"]')).to_have_attribute('aria-pressed','true')
   pg.get_by_role('button',name='Done editing Favorite Genres').click()
   expect(pg.locator('.profile-section .static-chip').first).to_have_text('Mystery');no_overflow()
   assert ' watched · ' not in pg.locator('.profile-head').inner_text()
   pg.evaluate('window.scrollTo(0,0)');pg.screenshot(path=str(out/f'{width}-profile.png'))
   pg.reload();expect(header_avatar).to_be_visible();assert header_avatar.inner_html()==cat
   pg.get_by_role('navigation').get_by_role('button',name='My Movies').click()
   for label in ('Watched','Watchlist','Ratings'):reachable(pg.get_by_role('button',name=label,exact=True))
   no_overflow()
   pg.get_by_role('navigation').get_by_role('button',name='Search',exact=True).click()
   inp=pg.locator('#film-search');inp.fill('Or');inp.fill('Orbital');inp.fill('Orbital Harbor')
   expect(pg.get_by_text('Orbital Harbor',exact=True)).to_be_visible()
   assert len(searches)==1 and searches[0]['q']==['Orbital Harbor'],searches
   assert set(searches[0])=={'mode','q','page'},searches
   pg.screenshot(path=str(out/f'{width}-search.png'))
   no_overflow()
   inp.fill('Arrival');expect(pg.get_by_text('Online search is unavailable.',exact=False)).to_be_visible();expect(pg.get_by_text('Arrival',exact=True)).to_be_visible()
   assert len(searches)==2,searches
   assert 'local matches' not in pg.locator('main').inner_text()
   inp.fill('private note should never leave after leaving this page');pg.get_by_role('navigation').get_by_role('button',name='My Movies').click()
   pg.wait_for_timeout(500);assert len(searches)==2,searches
   assert not page_errors,page_errors
   pg.close()
  browser.close()
 print('PASS: responsive 320/390/430/desktop, circular avatar controls and persistent preset, visible pencil actions, preference selection, no count labels, debounced title-only search and offline fallback without sending an abandoned field.')
finally:
 server.terminate();server.wait(timeout=5)
