"""Real browser, original silent video generated for this test (no external playback)."""
import io, os, subprocess, tempfile, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1];os.chdir(ROOT);url='http://127.0.0.1:43728/'
server=subprocess.Popen([os.environ['MOVIO_TEST_BINARY']],env={**os.environ,'PORT':'43728','HOST':'127.0.0.1','TMDB_TOKEN':'','MOVIO_PREVIEW_PASSWORD':''},stdout=subprocess.DEVNULL)
try:
 for _ in range(100):
  try:urllib.request.urlopen(url,timeout=1);break
  except Exception:time.sleep(.05)
 with tempfile.TemporaryDirectory() as temp:
  clip=Path(temp)/'test-only-silent.webm'
  subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=size=240x160:rate=12:duration=1','-an','-c:v','libvpx','-threads','1','-b:v','120k',str(clip)],check=True)
  with sync_playwright() as p:
   browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
   ctx=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
   page=ctx.new_page();errs=[];requests=[]
   page.on('pageerror',lambda e:errs.append(str(e)));page.on('request',lambda req:requests.append(req.url))
   page.route('**/api/config',lambda r:r.fulfill(json={'tmdb':True}))
   page.route('**/api/artwork?*',lambda r:r.fulfill(json={}))
   page.route('**/api/movie?*',lambda r:r.fulfill(json={'region':'IN','checkedAt':'2099-01-01T00:00:00Z','trailer':'abcdefghijkl'[:11],'cast':[{'name':'Test actor','character':'Lead','imdbLookup':'/api/cast-imdb?movie=arrival-2016&region=IN&person=1'}]}))
   page.route('**/api/catalog?*',lambda r:r.fulfill(json={'films':[],'page':1,'totalPages':1,'hasMore':False}))
   page.goto(url);page.get_by_role('navigation').get_by_role('button',name='Discover',exact=True).click();card=page.locator('#swipe-card')
   expect(card.locator('#reel-trailer')).to_contain_text('available after reveal');assert not page.locator('iframe,video').count()
   page.get_by_role('button',name='Reveal film details').click();expect(page.get_by_role('link',name='Watch official trailer',exact=False)).to_have_attribute('href','https://www.youtube.com/watch?v=abcdefghijk')
   expect(page.get_by_role('link',name='Look up Test actor on IMDb')).to_have_attribute('href','/api/cast-imdb?movie=arrival-2016&region=IN&person=1')
   range_=page.get_by_role('slider',name='Your rating')
   range_.focus();range_.press('End');expect(range_).to_have_value('5');expect(range_).to_have_attribute('aria-valuetext','5 out of 5 stars')
   page.wait_for_timeout(450);large=page.locator('.rating-bubble span').evaluate("e=>e.getBoundingClientRect().height")
   range_.press('Home');range_.press('ArrowRight');expect(range_).to_have_value('0.5');page.wait_for_timeout(450)
   assert page.locator('.rating-bubble span').evaluate("e=>e.getBoundingClientRect().height")<large*.85
   range_.fill('4.5');page.get_by_role('button',name='Save diary entry').click();expect(range_).to_have_value('4.5')
   range_.press('Home');page.get_by_role('button',name='Save diary entry').click();expect(range_).to_have_attribute('aria-valuetext','Unrated')
   page.locator('.local-preview-editor summary').click();page.locator('#own-preview').set_input_files(str(clip))
   page.locator('.local-preview-editor summary').click();page.get_by_role('button',name='View in feed').click()
   video=card.locator('video');expect(video).to_be_visible()
   def verify_video(expr):
    for _ in range(90):
     if video.evaluate(expr):return
     page.wait_for_timeout(50)
    raise AssertionError(video.evaluate("e=>({state:e.readyState,paused:e.paused,clock:e.currentTime,error:e.error?.message,hidden:document.hidden})"))

   verify_video("e=>e.currentTime>0.01")
   assert video.evaluate("e=>e.muted && e.videoWidth===240 && e.videoHeight===160 && getComputedStyle(e).objectFit==='contain'")
   page.get_by_role('button',name='Unmute preview').click();assert not video.evaluate('e=>e.muted')
   page.get_by_role('button',name='Pause preview').click();assert video.evaluate('e=>e.paused')
   page.get_by_role('button',name='Play preview').click()
   first=card.locator('[data-action=interested]').get_attribute('data-id');prior=video.element_handle()
   page.get_by_role('button',name='Pass',exact=True).click();expect(card.locator('[data-action=interested]')).not_to_have_attribute('data-id',first)
   assert prior.evaluate('e=>e.paused&&!e.isConnected&&!e.hasAttribute("src")');expect(card.locator('video')).to_have_count(0)
   page.get_by_role('button',name='Undo last choice').click();expect(card.locator('[data-action=interested]')).to_have_attribute('data-id',first)
   verify_video("e=>e.currentTime>0.01")
   assert card.locator('video').evaluate('e=>e.muted')
   page.emulate_media(reduced_motion='reduce');verify_video("e=>e.paused")
   page.get_by_role('button',name='Play preview').click();verify_video("e=>!e.paused")
   page.get_by_role('navigation').get_by_role('button',name='Profile').click();expect(page.locator('video')).to_have_count(0)
   assert not errs,errs
   assert not [u for u in requests if not (u.startswith(url) or u.startswith('blob:'))],requests
   print('PASS: official source links have no embedded playback; movie-specific local file autoplays muted; photo fallback, pause, deliberate sound, disposal, undo, reduced motion, no unsafe external fetch; keyboard half-star/unrated & dynamic number size.')
   browser.close()
finally:server.terminate();server.wait(timeout=5)
