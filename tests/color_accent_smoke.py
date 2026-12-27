"""Purposeful brand and interaction accents on the real Go app with fixture metadata."""
import os,subprocess,time,urllib.request
from pathlib import Path
from PIL import Image,ImageDraw
from io import BytesIO
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1];os.chdir(ROOT)
base='http://127.0.0.1:43737/'
out=Path(os.environ.get('MOVIO_COLOR_SCREENSHOTS','/tmp/movio-color-layout'));out.mkdir(exist_ok=True,parents=True)
server=subprocess.Popen([os.environ['MOVIO_TEST_BINARY']],env={**os.environ,'HOST':'127.0.0.1','PORT':'43737','TMDB_TOKEN':'','MOVIO_PREVIEW_PASSWORD':''},stdout=subprocess.DEVNULL)
film={'id':'tmdb-329865','title':'Arrival fixture','year':2016,'runtime':116,'language':'en','director':'Fixture Director','genres':['Drama','Sci-fi'],'traits':[],'description':'Synthetic fixture film for color testing.','aliases':[],'source':'TMDB','poster':'https://image.tmdb.org/t/p/w342/fixture.png','backdrop':'https://image.tmdb.org/t/p/w780/fixture.png'}
ratings={'imdbUrl':'https://www.imdb.com/title/tt2543164/','letterboxdUrl':'https://letterboxd.com/tmdb/329865','letterboxdEmbedUrl':'https://embed.letterboxd.com/tmdb/329865/embed-histogram/','rottenTomatoesSearchUrl':'https://www.rottentomatoes.com/search?search=Arrival+2016'}
def art(size):
 im=Image.new('RGB',size,'#383839');d=ImageDraw.Draw(im);w,h=size;d.ellipse((w*.18,h*.12,w*.82,h*.61),fill='#9e9e9f');d.polygon([(0,h),(w*.47,h*.45),(w,h)],fill='#121212');d.text((w*.5,h*.66),'TEST ART',fill='white',anchor='mm');b=BytesIO();im.save(b,'PNG');return b.getvalue()
poster,backdrop=art((342,513)),art((780,440))
def rgb(v):
 import re
 m=re.search(r'rgba?\((\d+),\s*(\d+),\s*(\d+)',v)
 assert m,v
 return tuple(map(int,m.groups()))
def lum(c):
 out=[]
 for n in c:
  n=n/255
  out.append(n/12.92 if n<=.04045 else ((n+.055)/1.055)**2.4)
 return .2126*out[0]+.7152*out[1]+.0722*out[2]
def contrast(a,b):
 a,b=sorted([lum(a),lum(b)]);return (b+.05)/(a+.05)
def colors(loc):
 return loc.evaluate("e=>{let s=getComputedStyle(e);return [s.color,s.backgroundColor,s.backgroundImage,s.borderColor]}")
def check_text(loc):
 fg,bg,grad,_=colors(loc)
 if grad!='none':
  import re
  stops=[tuple(map(int,m)) for m in re.findall(r'rgba?\((\d+),\s*(\d+),\s*(\d+)',grad)]
  assert stops and all(contrast(rgb(fg),stop)>=4.5 for stop in stops),(fg,grad)
 else:assert contrast(rgb(fg),rgb(bg))>=4.5,(fg,bg)
try:
 for _ in range(100):
  try:urllib.request.urlopen(base,timeout=1);break
  except Exception:time.sleep(.05)
 else:raise RuntimeError('Server unavailable')
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
  for w,h in [(320,640),(390,844),(430,932),(1280,900)]:
   page=browser.new_page(viewport={'width':w,'height':h},device_scale_factor=1,reduced_motion='reduce',service_workers='block')
   errors=[];requests=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:requests.append(r.url))
   page.route('**/api/config',lambda r:r.fulfill(json={'tmdb':True}))
   page.route('**/api/catalog?*',lambda r:r.fulfill(json={'films':[film],'page':1,'totalPages':1,'hasMore':False}))
   page.route('**/api/artwork?*',lambda r:r.fulfill(json={'poster':film['poster'],'backdrop':film['backdrop']}))
   page.route('**/api/movie?*',lambda r:r.fulfill(json={'region':'IN','checkedAt':'2099-01-01T00:00:00Z','tmdbId':329865,'poster':film['poster'],'backdrop':film['backdrop'],'score':{'value':8.1,'count':500},'trailer':'abcdefghijk','offers':[],'externalRatings':ratings}))
   page.route('https://image.tmdb.org/**',lambda r:r.fulfill(content_type='image/png',body=poster if '/w342/' in r.request.url else backdrop))
   page.goto(base);expect(page.locator('.home-poster[data-current=true] img')).to_be_visible()
   check_text(page.locator('#home-actions .primary'));check_text(page.locator('.home-pill[aria-pressed=true]'))
   home_save=page.get_by_role('button',name='Save to Watchlist');before=colors(home_save);home_save.click()
   saved=page.get_by_role('button',name='Remove from watchlist');expect(saved).to_have_attribute('aria-pressed','true');now=colors(saved)
   assert before[1]!=now[1] and rgb(now[0])[1]>rgb(now[0])[0],now
   check_text(saved);expect(page.locator('#toast')).to_have_attribute('data-tone','success')
   if w==390:page.screenshot(path=str(out/'home-390.png'))
   saved.click();expect(page.get_by_role('button',name='Save to Watchlist')).to_have_attribute('aria-pressed','false')
   page.get_by_role('navigation').get_by_role('button',name='Discover',exact=True).click()
   expect(page.locator('#reel-trailer')).to_contain_text('available after reveal')
   check_text(page.get_by_role('button',name='Reveal film details'))
   assert page.locator('#swipe-card img,iframe,video').count()==0
   if w==390:page.screenshot(path=str(out/'discover-390.png'))
   page.get_by_role('button',name='Reveal film details').click()
   expect(page.locator('.rating-provider.imdb')).to_be_visible()
   for provider in ('imdb','rt'):
    check_text(page.locator('.rating-provider.'+provider))
   im=rgb(colors(page.locator('.rating-provider.imdb'))[1]);rt=rgb(colors(page.locator('.rating-provider.rt'))[1])
   assert im[0]>180 and im[1]>130 and im[2]<90;assert rt[0]>140 and rt[1]<90 and rt[2]<90
   dots=[rgb(colors(el)[1]) for el in page.locator('.rating-provider.letterboxd i').all()]
   assert dots==[(255,128,0),(0,224,84),(64,188,244)],dots
   assert not page.locator('iframe').count()
   expect(page.locator('.detail-title .film-score')).to_have_text('★ 8.1 / 10 · TMDB')
   if w==390:
    page.locator('#detail-ratings').scroll_into_view_if_needed();page.screenshot(path=str(out/'ratings-390.png'))
   fav=page.get_by_role('button',name='Add favorite');expect(fav).to_have_attribute('aria-pressed','false');fav.click()
   f=page.get_by_role('button',name='Remove favorite');expect(f).to_have_attribute('aria-pressed','true');check_text(f)
   assert rgb(colors(f)[0])[0]>rgb(colors(f)[0])[1]+30
   assert not any(u.startswith(('https://www.imdb.com','https://www.rottentomatoes.com','https://letterboxd.com','https://embed.letterboxd.com','https://www.youtube.com')) for u in requests)
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
   assert not errors,errors
   page.close()
  browser.close()
 print('PASS: 320/390/430/desktop, 4.5:1 text contrast for gold/selected jade/IMDb/RT/favorite states; real provider brand accents, pressed semantics, solid neutral foundation, no unsolicited external-provider requests.')
finally:server.terminate();server.wait(timeout=5)
