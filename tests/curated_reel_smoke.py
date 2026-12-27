"""Actual range-served portrait, silent synthetic test clips. Test data exists only in a temporary build."""
import os,subprocess,time,urllib.request,shutil,tempfile,json,pathlib,re
from playwright.sync_api import sync_playwright,expect
ROOT=pathlib.Path(__file__).resolve().parents[1]
base='http://127.0.0.1:43738/'
def wait_for_play(pg,video):
 for _ in range(120):
  if video.evaluate('e=>!e.paused && e.currentTime>0.015 && e.readyState>=2'):return
  pg.wait_for_timeout(50)
 raise AssertionError(video.evaluate('e=>({paused:e.paused,time:e.currentTime,ready:e.readyState,error:e.error?.message})'))
with tempfile.TemporaryDirectory(prefix='movio-reels-fixture-') as td:
 tmp=pathlib.Path(td)/'app';tmp.mkdir()
 for f in ROOT.glob('*.go'):shutil.copy2(f,tmp/f.name)
 for name in ('go.mod','go.sum','catalog-data.json','vercel.json'):
  if (ROOT/name).exists():shutil.copy2(ROOT/name,tmp/name)
 shutil.copytree(ROOT/'public',tmp/'public',ignore=shutil.ignore_patterns('reel-clips'))
 shutil.copytree(ROOT/'scripts',tmp/'scripts')
 media=tmp/'public'/'reel-clips';media.mkdir()
 rows=[]
 for i,key in enumerate(('test-a','test-b')):
  path=media/(key+'.mp4');subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=size=180x320:rate=12:duration=2','-an','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart','-threads','1',str(path)],check=True)
  rows.append({'id':f'tmdb-{900001+i}','tmdbId':900001+i,'title':f'Synthetic Fixture Clip {i+1}','year':1920,'language':'en','runtime':10,'genres':['Drama'],'clip':f'/reel-clips/{key}.mp4','mime':'video/mp4','sourceTitle':'SYNTHETIC TEST PATTERN, NOT A MOVIE','sourceUrl':'https://example.invalid/fixture','rights':'Original silent synthetic test pattern. Never included in production.','silent':True,'spoilerSafe':True,'orientation':'portrait'})
 manifest=tmp/'public'/'reel-clips.mjs';s=manifest.read_text();s,n=re.subn(r'export const approvedClips = \[.*?\];',lambda _: 'export const approvedClips = '+json.dumps(rows)+';',s,count=1,flags=re.S);assert n==1;manifest.write_text(s)
 subprocess.run(['node','scripts/build-web-launch.mjs'],cwd=tmp,check=True)
 binary=pathlib.Path(td)/'preview';subprocess.run(['go','build','-buildvcs=false','-o',str(binary),'.'],cwd=tmp,check=True)
 server=subprocess.Popen([str(binary)],cwd=tmp,env={**os.environ,'HOST':'127.0.0.1','PORT':'43738','TMDB_TOKEN':'','MOVIO_PREVIEW_PASSWORD':''},stdout=subprocess.DEVNULL)
 try:
  for _ in range(100):
   try:urllib.request.urlopen(base,timeout=1);break
   except Exception:time.sleep(.05)
  else:raise RuntimeError('Fixture server not ready')
  with urllib.request.urlopen(urllib.request.Request(base+'reel-clips/test-a.mp4',headers={'Range':'bytes=0-199'})) as r:
   assert r.status==206 and r.headers['Content-Type']=='video/mp4' and len(r.read())==200
  for w,h in [(320,640),(390,844),(1280,900)]:
   with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=w<600,is_mobile=w<600)
    errors=[];requests=[];pg.on('pageerror',lambda e:errors.append(str(e)));pg.on('request',lambda r:requests.append(r.url))
    pg.add_init_script("Object.defineProperty(navigator,'share',{value:async d=>{window.testShared=d;},configurable:true});")
    pg.goto(base);pg.get_by_role('navigation').get_by_role('button',name='Discover',exact=True).click()
    card=pg.locator('#swipe-card');video=card.locator('video');expect(video).to_have_count(1);wait_for_play(pg,video)
    first=card.locator('[data-action=interested]').get_attribute('data-id');src=video.get_attribute('src')
    assert first in ['tmdb-900001','tmdb-900002'] and src.startswith('/reel-clips/test-'),(first,src)
    assert video.evaluate("e=>e.muted && e.videoWidth===180 && e.videoHeight===320 && getComputedStyle(e).objectFit==='contain'")
    assert 'Synthetic Fixture Clip' not in pg.locator('main').inner_text()
    assert not any('Synthetic Fixture Clip' in (x.get_attribute('aria-label') or '') for x in pg.locator('#swipe-card [aria-label]').all())
    assert not pg.locator('iframe').count()
    for name in ['Like this film','Open film comments','Share spoiler-free clip','Save to Watchlist','Open community rating','Reveal film details','Pass']:
     r=pg.get_by_role('button',name=name,exact=True).bounding_box();assert r['width']>=44 and r['height']>=44 and r['y']>=0 and r['y']+r['height']<=pg.locator('#nav').bounding_box()['y']+1,(w,name,r)
    pg.get_by_role('button',name='Share spoiler-free clip').click()
    shared=pg.evaluate('window.testShared');assert shared['url'].startswith(base+'#clip=test-') and 'Synthetic' not in str(shared) and '?' not in shared['url']
    pg.get_by_role('button',name='Pause clip').click();assert video.evaluate('e=>e.paused')
    pg.get_by_role('button',name='Play clip').click();wait_for_play(pg,video)
    if w==390:
     pg.screenshot(path='/tmp/movio-reels-curated-fixture.png')
    prior=video.element_handle();pg.get_by_role('button',name='Pass',exact=True).click();expect(card.locator('[data-action=interested]')).not_to_have_attribute('data-id',first)
    video=card.locator('video');expect(video).to_have_count(1);wait_for_play(pg,video)
    assert prior.evaluate('e=>e.paused&&!e.isConnected&&!e.hasAttribute("src")')
    # Right reveal shows source attribution; next/back remain vertical and the title stays absent before reveal.
    card.focus();pg.keyboard.press('ArrowLeft');expect(card).to_be_visible()
    pg.keyboard.press('ArrowRight');expect(pg.get_by_role('heading',name='Movie Details')).to_be_visible()
    expect(pg.locator('.clip-attribution')).to_contain_text('SYNTHETIC TEST PATTERN')
    assert not pg.locator('video').count()
    pg.goto(shared['url']);expect(pg.locator('#swipe-card [data-action=interested]')).to_have_attribute('data-id',first)
    wait_for_play(pg,pg.locator('#swipe-card video'))
    pg.emulate_media(reduced_motion='reduce');expect(pg.get_by_role('button',name='Play clip')).to_be_visible();assert pg.locator('#swipe-card video').evaluate('e=>e.paused')
    assert not errors and not [r for r in requests if not r.startswith(base)],(errors,requests)
    b.close()
  print('PASS: real same-origin Range served portrait silent synthetic clips on 320/390/desktop, one autoplay, pause/resume/cleanup, full rail reachable, spoiler-free share deep link, right reveal attribution, left no-op, reduced motion, zero remote video requests.')
 finally:server.terminate();server.wait(timeout=5)
