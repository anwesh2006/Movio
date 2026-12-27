"""Verify the actual distributed public-domain video files, not synthetic media."""
import os,subprocess,time,urllib.request,pathlib,json
from playwright.sync_api import sync_playwright,expect
BASE='http://127.0.0.1:43872/'
ROOT=pathlib.Path(__file__).resolve().parents[1]
known={'tmdb-961','tmdb-775','tmdb-144432','tmdb-134750'}
expected={'amber-track.mp4','chalk-motion.mp4','ink-trick.mp4','lunar-workshop.mp4'}
for f in (ROOT/'public/reel-clips').glob('*.mp4'):
 data=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=codec_type,width,height','-of','json',str(f)]))
 assert data['streams']==[{'codec_type':'video','width':432,'height':768}],(f,data)
server=subprocess.Popen([os.environ['MOVIO_TEST_BINARY']],env={**os.environ,'HOST':'127.0.0.1','PORT':'43872','TMDB_TOKEN':'','MOVIO_PREVIEW_PASSWORD':''},stdout=subprocess.DEVNULL)
try:
 for _ in range(100):
  try:urllib.request.urlopen(BASE,timeout=1);break
  except Exception:time.sleep(.05)
 for name in expected:
  with urllib.request.urlopen(urllib.request.Request(BASE+'reel-clips/'+name,headers={'Range':'bytes=0-499'})) as r:
   assert r.status==206 and len(r.read())==500 and r.headers.get('Content-Type')=='video/mp4'
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE','/tmp/chromium'),args=['--no-sandbox'])
  page=browser.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,service_workers='block')
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(BASE)
  page.get_by_role('navigation').get_by_role('button',name='Discover',exact=True).click()
  seen=set()
  for _ in range(4):
   card=page.locator('#swipe-card');vid=card.locator('video')
   expect(vid).to_have_count(1)
   page.wait_for_function("()=>{const v=document.querySelector('#swipe-card video');return v&&!v.paused&&v.currentTime>.05&&v.readyState>=2}")
   assert vid.evaluate('v=>v.muted&&v.videoWidth===432&&v.videoHeight===768')
   id=card.locator('[data-action=interested]').get_attribute('data-id')
   assert id in known and id not in seen,id
   seen.add(id);assert vid.get_attribute('src').split('/')[-1] in expected
   assert not any(x in card.inner_text() for x in ['The General','A Trip to the Moon','The Enchanted Drawing','Humorous Phases of Funny Faces'])
   assert card.get_by_role('button',name='Like this film').is_visible()
   assert card.get_by_role('button',name='Open film comments').is_visible()
   assert card.get_by_role('button',name='Share spoiler-free clip').is_visible()
   if len(seen)==1:page.screenshot(path='/tmp/movio-approved-reel.png')
   if len(seen)<4:page.get_by_role('button',name='Pass',exact=True).click()
  page.get_by_role('button',name='Reveal film details').click()
  expect(page.locator('.clip-attribution')).to_be_visible()
  assert not page.locator('video').count()
  assert not errors,errors
  browser.close()
 print('PASS all four actual public-domain portrait MP4s: video-only, HTTP 206, muted auto advance, four distinct films, identity concealed, controls, attribution after reveal.')
finally:server.terminate();server.wait()
