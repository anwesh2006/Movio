"""Run with Python Playwright installed, Chromium executable available (or playwright install chromium)."""
import io, json, os, shutil, subprocess, time, urllib.request, zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
os.chdir(ROOT)
subprocess.run(['npm','run','build'],check=True)
port='43721'
server=subprocess.Popen([os.environ['MOVIO_TEST_BINARY']],env={**os.environ,'PORT':port,'HOST':'127.0.0.1','TMDB_TOKEN':'','MOVIO_PREVIEW_PASSWORD':''},stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
url='http://127.0.0.1:'+port+'/'
try:
 for _ in range(100):
  try:
   with urllib.request.urlopen(url,timeout=1) as r:
    if r.status==200:break
  except Exception: time.sleep(.05)
 else:raise RuntimeError('Server failed to start')
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),headless=True,args=['--no-sandbox'])
  ctx=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1)
  page=ctx.new_page();errors=[];requests=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('request',lambda req:requests.append(req.url))
  page.on('dialog',lambda d:d.accept())
  def nav(name):
   if name=='Search':
    page.get_by_role('navigation').get_by_role('button',name='Home',exact=True).click();page.get_by_role('button',name='Search movies').click()
   else:page.get_by_role('navigation').get_by_role('button',name=name,exact=True).click()
  def no_overflow(): assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'), 'Horizontal overflow'
  def snapshot(name):
   if os.environ.get('MOVIO_SCREENSHOTS'):
    Path('screenshots').mkdir(exist_ok=True)
    page.screenshot(path='screenshots/'+name+'.png',full_page=True)
  page.goto(url);expect(page.get_by_role('heading',name='Movio.')).to_be_visible();no_overflow()
  nav('Discover');page.get_by_role('button',name='Edit filters').click();page.locator('#mood').fill('atmospheric slow-burn sci-fi under two hours')
  page.get_by_role('button',name='Find movies').click()
  first=page.locator('[data-action=interested]').get_attribute('data-id');assert first in ['arrival-2016','ex-machina-2014','coherence-2013','moon-2009']
  assert page.locator('#swipe-card .title-button').count()==0
  snapshot('01-discover')
  page.get_by_role('button',name='Pass',exact=True).click();expect(page.locator('[data-action=interested]')).not_to_have_attribute('data-id',first)
  page.get_by_role('button',name='Undo last choice').click();expect(page.locator('[data-action=interested]')).to_have_attribute('data-id',first)
  page.get_by_role('button',name='Reveal film details').click();expect(page.get_by_role('heading',name='Movie Details')).to_be_visible()
  expect(page.get_by_text('Live availability unavailable',exact=False)).to_be_visible();expect(page.locator('.reason-box')).to_contain_text('mood')
  expect(page.get_by_role('button',name='Save to Watchlist')).to_be_visible();no_overflow();snapshot('02-details')
  page.get_by_role('button',name='Save to Watchlist').click()
  page.get_by_role('slider',name='Your rating').fill('4.5')
  page.locator('[name=date]').fill('2026-12-20')
  page.locator('[name=review]').fill('Loved the atmosphere.')
  page.get_by_role('button',name='Save diary entry').click()
  expect(page.locator('[name=rating]')).to_have_value('4.5')
  page.get_by_role('button',name='Add favorite').click()
  nav('My Movies');expect(page.get_by_role('button',name='Watched',exact=True)).to_be_visible()
  expect(page.locator('.film-row')).to_have_count(1);expect(page.locator('.film-row')).to_contain_text('4.5')
  snapshot('03-library');no_overflow()
  page.get_by_role('button',name='Watchlist',exact=True).click();expect(page.locator('.film-row')).to_have_count(1)
  page.get_by_role('button',name='Ratings',exact=True).click();expect(page.locator('.film-row')).to_have_count(1)
  page.reload();nav('My Movies');expect(page.locator('.film-row')).to_have_count(1)
  nav('Search');page.locator('#film-search').fill('Drishyam');expect(page.locator('.film-row')).to_have_count(2)
  nav('Profile');expect(page.get_by_role('heading',name='Profile',exact=True)).to_be_visible();assert ' watched · ' not in page.locator('.profile-head').inner_text()
  page.get_by_role('button',name='Edit Profile').click();page.locator('[name=name]').fill('Test Viewer');page.get_by_role('button',name='Save profile').click();expect(page.get_by_text('Test Viewer',exact=True)).to_be_visible()
  page.get_by_role('button',name='Edit Favorite Genres').click();page.locator('[data-id="genres|Mystery"]').click();expect(page.locator('[data-id="genres|Mystery"]')).to_have_attribute('aria-pressed','true');page.get_by_role('button',name='Done editing Favorite Genres').click();snapshot('04-profile');no_overflow()
  page.get_by_role('button',name='Letterboxd import',exact=False).click()
  expect(page.locator('#notes-opt-in')).not_to_be_checked()
  b=io.BytesIO()
  with zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED) as z:
   z.writestr('ratings.csv','Name,Year,Rating\nParasite,2019,5\nDrishyam,,4\nUnknown invented title,2022,3\n')
   z.writestr('watchlist.csv','Name,Year\nPaddington 2,2017\n')
   z.writestr('reviews.csv','Name,Year,Review\nParasite,2019,private review sentinel\n')
  page.locator('#import-file').set_input_files({'name':'letterboxd-data.zip','mimeType':'application/zip','buffer':b.getvalue()})
  page.get_by_role('button',name='Preview import').click();expect(page.get_by_text('Matched History Preview')).to_be_visible()
  expect(page.get_by_text('2 unresolved',exact=False)).to_be_visible()
  expect(page.locator('[data-match="1"]')).to_be_visible()
  page.locator('[data-match="1"]').select_option('drishyam-2015')
  expect(page.get_by_text('1 unresolved',exact=False)).to_be_visible()
  snapshot('05-import');no_overflow()
  page.get_by_role('button',name='Confirm Import (3 ready)').click();expect(page.locator('main .panel p').filter(has_text='3 records imported')).to_be_visible()
  nav('My Movies');expect(page.locator('.film-row')).to_have_count(3)
  nav('Profile');page.get_by_role('button',name='Undo batch').click();expect(page.get_by_text('Undo completed',exact=False)).to_be_visible()
  nav('My Movies');expect(page.locator('.film-row')).to_have_count(1)
  nav('Discover');page.get_by_role('button',name='Edit filters').click();page.locator('#mood').fill('Hindi thriller under two hours no horror');page.get_by_role('button',name='Find movies').click()
  assert page.locator('[data-action=interested]').get_attribute('data-id') in ['a-wednesday-2008','badla-2019']
  page.get_by_role('button',name='Edit filters').click();expect(page.locator('#filter-form')).to_be_visible()
  page.locator('[name=max]').fill('30');page.get_by_role('button',name='Apply filters').click();expect(page.get_by_text('No matches right now')).to_be_visible()
  page.get_by_role('button',name='Clear tonight’s filters').click()
  page.get_by_role('button',name='Edit filters').click();page.locator('#mood').fill('Netflix only');page.get_by_role('button',name='Find movies').click();expect(page.get_by_text('No matches right now')).to_be_visible()
  page.get_by_role('button',name='Review filters').click();expect(page.get_by_role('button',name='Apply supported filters only')).to_be_visible()
  page.get_by_role('button',name='Apply supported filters only').click();expect(page.locator('#swipe-card')).to_be_visible()
  assert not errors,errors
  assert not [r for r in requests if not r.startswith(url)],requests
  # Offline shell and independent context.
  page.evaluate('navigator.serviceWorker.ready.then(()=>true)')
  ctx.set_offline(True);page.reload();expect(page.get_by_role('heading',name='Movio.')).to_be_visible();ctx.set_offline(False)
  nav('Profile');page.get_by_role('button',name='Delete all local data').click();expect(page.get_by_text('Guest viewer',exact=True)).to_be_visible()
  ctx.close()
  desktop=browser.new_page(viewport={'width':1280,'height':900});desktop.goto(url);assert desktop.evaluate('document.documentElement.scrollWidth<=window.innerWidth');expect(desktop.locator('.home-poster[data-current=true]')).to_be_visible();desktop.close()
  browser.close()
  print('PASS: Chromium mobile workflow, five views, strict constraints, pass/undo, diary, reload, search, real ZIP match/confirm/undo, profile, offline shell, delete, privacy request check, desktop layout.')
finally:
 server.terminate();server.wait(timeout=5)
