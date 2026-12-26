"""Actual Go UI, delayed fixture metadata, explicit-only official ratings iframe, no live providers."""
import os,subprocess,time,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1];os.chdir(ROOT)
base='http://127.0.0.1:43735/'
server=subprocess.Popen([os.environ['MOVIO_TEST_BINARY']],env={**os.environ,'HOST':'127.0.0.1','PORT':'43735','TMDB_TOKEN':'','MOVIO_PREVIEW_PASSWORD':''},stdout=subprocess.DEVNULL)
good={'imdbUrl':'https://www.imdb.com/title/tt2543164/','letterboxdUrl':'https://letterboxd.com/tmdb/329865','letterboxdEmbedUrl':'https://embed.letterboxd.com/tmdb/329865/embed-histogram/','rottenTomatoesSearchUrl':'https://www.rottentomatoes.com/search?search=Arrival+2016'}
try:
 for _ in range(100):
  try:urllib.request.urlopen(base,timeout=1);break
  except Exception:time.sleep(.05)
 else:raise RuntimeError('Server failed to start')
 assert 'frame-src https://embed.letterboxd.com' in urllib.request.urlopen(base).headers['Content-Security-Policy']
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
  for w,h in [(320,640),(390,844),(1280,900)]:
   page=browser.new_page(viewport={'width':w,'height':h},reduced_motion='reduce')
   calls=[];errors=[];pending=[];page.on('request',lambda r:calls.append(r.url));page.on('pageerror',lambda e:errors.append(str(e)))
   page.route('**/api/config',lambda r:r.fulfill(json={'tmdb':True}))
   page.route('**/api/catalog?*',lambda r:r.fulfill(json={'films':[],'page':1,'totalPages':1,'hasMore':False}))
   page.route('**/api/artwork?*',lambda r:r.fulfill(json={}))
   page.route('**/api/movie?*',lambda r:pending.append(r))
   page.route('https://embed.letterboxd.com/**',lambda r:r.fulfill(content_type='text/html',body='<html><body>TEST ONLY: official histogram fixture</body></html>'))
   page.goto(base);page.get_by_role('navigation').get_by_role('button',name='Discover',exact=True).click()
   assert not page.locator('#detail-ratings,iframe').count()
   assert not any(u.startswith(('https://www.imdb.com','https://letterboxd.com','https://embed.letterboxd.com','https://www.rottentomatoes.com')) for u in calls)
   page.get_by_role('button',name='Reveal film details').click();expect(page.get_by_role('heading',name='Movie Details')).to_be_visible()
   page.locator('[name=review]').fill('Unsaved private diary sentinel')
   for _ in range(100):
    if pending:break
    page.wait_for_timeout(25)
   movie_id=page.locator('[data-action=provider]').get_attribute('data-id') if page.locator('[data-action=provider]').count() else page.locator('[data-action=watchlist]').get_attribute('data-id')
   chosen=next(r for r in pending if 'id='+movie_id in r.request.url)
   chosen.fulfill(json={'region':'IN','checkedAt':'2099-01-01T00:00:00Z','tmdbId':329865,'score':{'value':8.1,'count':44},'offers':[],'externalRatings':good})
   expect(page.locator('#detail-ratings')).to_contain_text('Ratings elsewhere')
   expect(page.locator('#detail-ratings a[href="https://www.imdb.com/title/tt2543164/"]')).to_be_visible()
   expect(page.locator('#detail-ratings a[href="https://letterboxd.com/tmdb/329865"]')).to_be_visible()
   expect(page.locator('#detail-ratings a[href="https://www.rottentomatoes.com/search?search=Arrival+2016"]')).to_be_visible()
   expect(page.locator('.detail-title .film-score')).to_have_text('★ 8.1 / 10 · TMDB')
   expect(page.locator('[name=review]')).to_have_value('Unsaved private diary sentinel')
   assert not page.locator('iframe').count() and not any(u.startswith('https://') for u in calls),calls
   for a in page.locator('#detail-ratings a').all():
    assert a.get_attribute('target')=='_blank' and 'noreferrer' in a.get_attribute('rel')
   load=page.get_by_role('button',name='Load Letterboxd rating')
   load.click();frame=page.locator('.letterboxd-ratings-frame')
   expect(frame).to_have_attribute('src',good['letterboxdEmbedUrl'])
   expect(frame).to_have_attribute('sandbox','')
   expect(frame).to_have_attribute('referrerpolicy','no-referrer')
   expect(page.frame_locator('.letterboxd-ratings-frame').locator('body')).to_contain_text('TEST ONLY')
   assert [u for u in calls if u.startswith('https://')]==[good['letterboxdEmbedUrl']],calls
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
   page.get_by_role('button',name='Hide Letterboxd rating').click();expect(frame).to_have_count(0)
   load.click();expect(frame).to_be_visible();page.get_by_role('navigation').get_by_role('button',name='Home').click();expect(frame).to_have_count(0)
   assert not errors,errors
   for r in pending:
    if r is not chosen:
     try:r.abort()
     except Exception:pass
   page.close()
  # Forged or mismatched provider fields must render unavailable links, never frames.
  page=browser.new_page(reduced_motion='reduce');outside=[];page.on('request',lambda r:outside.append(r.url) if r.url.startswith('https:') else None)
  page.route('**/api/config',lambda r:r.fulfill(json={'tmdb':True}))
  page.route('**/api/catalog?*',lambda r:r.fulfill(json={'films':[],'page':1,'totalPages':1,'hasMore':False}))
  page.route('**/api/artwork?*',lambda r:r.fulfill(json={}))
  bad={'imdbUrl':'https://www.imdb.com.evil.invalid/title/tt2543164/','letterboxdUrl':'https://letterboxd.com/tmdb/1','letterboxdEmbedUrl':'https://embed.letterboxd.com/tmdb/1/embed-histogram/','rottenTomatoesSearchUrl':'https://www.rottentomatoes.com/search?search=Arrival&redirect=https://evil.invalid'}
  page.route('**/api/movie?*',lambda r:r.fulfill(json={'region':'IN','checkedAt':'2099-01-01T00:00:00Z','tmdbId':329865,'score':{'value':7.3,'count':2},'externalRatings':bad}))
  page.goto(base);page.get_by_role('navigation').get_by_role('button',name='Discover',exact=True).click();page.get_by_role('button',name='Reveal film details').click()
  expect(page.locator('.detail-title .film-score')).to_have_text('★ 7.3 / 10 · TMDB')
  expect(page.locator('#detail-ratings')).to_contain_text('No verified external links')
  assert page.locator('#detail-ratings a,iframe,[data-action=letterboxd-rating]').count()==0 and not outside,outside
  page.close();browser.close()
 print('PASS: metadata patches without losing unsaved diary; verified IMDb, Letterboxd, RT search links; explicit sandboxed ratings-only iframe, no external provider fetch before click; teardown and invalid link rejection, 320/390/desktop.')
finally:server.terminate();server.wait(timeout=5)
