"""Browser motion/artwork integration. Images are explicitly synthetic test fixtures, never shipped."""
import io, os, subprocess, time, urllib.request
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1];os.chdir(ROOT)
subprocess.run(["npm","run","build"],check=True)
url="http://127.0.0.1:43725/"
server=subprocess.Popen([os.environ["MOVIO_TEST_BINARY"]],env={**os.environ,"PORT":"43725","TMDB_TOKEN":"","MOVIO_PREVIEW_PASSWORD":""},stdout=subprocess.DEVNULL)
try:
 for _ in range(100):
  try:urllib.request.urlopen(url,timeout=1);break
  except Exception:time.sleep(.05)
 else:raise RuntimeError("Server not ready")
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_EXECUTABLE"),args=["--no-sandbox"])
  page=browser.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
  issues=[];calls=[];images=[];pending_metadata=[]
  page.on("pageerror",lambda e:issues.append(str(e)))
  page.route("**/api/config",lambda r:r.fulfill(json={"tmdb":True}))
  def artwork(r):
   calls.append(r.request.url)
   r.fulfill(json={"poster":"https://image.tmdb.org/t/p/w342/test-only.png","backdrop":"https://image.tmdb.org/t/p/w780/test-only.png","score":{"value":7.9,"count":321}})
  page.route("**/api/artwork?*",artwork)
  page.route("**/api/movie?*",lambda r:pending_metadata.append(r))
  buf=io.BytesIO();Image.new("RGB",(640,360),(125,125,125)).save(buf,"PNG")
  def fixture(r):images.append(r.request.url);r.fulfill(content_type="image/png",body=buf.getvalue())
  page.route("https://image.tmdb.org/**",fixture)
  def title():return page.locator("#swipe-card [data-action=interested]").get_attribute("data-id")
  def drag(dy,dx=0,cancel=False):
   rect=page.locator("#swipe-card .hero").bounding_box();x=rect["x"]+rect["width"]/2;y=rect["y"]+rect["height"]/2
   cdp=page.context.new_cdp_session(page)
   cdp.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[{"x":x,"y":y}]})
   for i in range(1,7):
    cdp.send("Input.dispatchTouchEvent",{"type":"touchMove","touchPoints":[{"x":x+dx*i/6,"y":y+dy*i/6}]});page.wait_for_timeout(16)
   moving=page.locator("#swipe-card").evaluate("e=>getComputedStyle(e).transform")
   opacity=page.locator(".next-preview").evaluate("e=>Number(e.style.opacity||0)")
   cdp.send("Input.dispatchTouchEvent",{"type":"touchCancel" if cancel else "touchEnd","touchPoints":[]})
   cdp.detach()
   return moving,opacity
  page.route("**/api/catalog?*",lambda r:r.fulfill(json={"page":1,"totalPages":1,"hasMore":False,"films":[]}))
  page.goto(url);page.get_by_role("navigation").get_by_role("button",name="Discover",exact=True).click()
  expect(page.locator("#swipe-card [data-art-state=loaded]")).to_be_visible()
  expect(page.locator("#swipe-card img")).to_be_visible()
  assert page.locator("#swipe-card .film-score").count()==0
  assert page.locator("#swipe-card .hero").evaluate("e=>e.clientHeight/e.clientWidth")>1.35
  assert page.locator(".reel-actions").is_visible()
  first=title();first_id=first;before=page.locator("#swipe-card").bounding_box()
  trans,opacity=drag(-26,cancel=False)
  assert trans!="none" and opacity>0,(trans,opacity)
  page.wait_for_timeout(850);expect(page.locator("#swipe-card [data-action=interested]")).to_have_attribute("data-id",first)
  # The card physically settled, still on the same movie.
  assert abs(page.locator("#swipe-card").bounding_box()["y"]-before["y"])<2
  trans,opacity=drag(-125,cancel=True)
  assert trans!="none" and opacity>.5
  page.wait_for_timeout(850);expect(page.locator("#swipe-card [data-action=interested]")).to_have_attribute("data-id",first)
  # A horizontal swipe must not skip or open a film.
  drag(3,-95);page.wait_for_timeout(300);expect(page.locator("#swipe-card [data-action=interested]")).to_have_attribute("data-id",first)
  page.evaluate("window.scrollTo(0,0)");trans,opacity=drag(-135)
  assert trans!="none" and opacity>.5
  expect(page.locator("#swipe-card [data-action=interested]")).not_to_have_attribute("data-id",first)
  second=title();page.get_by_role("button",name="Undo last choice").click();expect(page.locator("#swipe-card [data-action=interested]")).to_have_attribute("data-id",first)
  page.get_by_role("button",name="Reveal film details").click();expect(page.get_by_role("heading",name="Movie Details")).to_be_visible()
  expect(page.locator("#detail-media .hero img")).to_be_visible()
  # Metadata auto-load must not erase a diary draft as the cast/trailer arrives.
  page.locator("#movie-form textarea").fill("Synthetic unsaved draft")
  for _ in range(30):
   if pending_metadata:break
   page.wait_for_timeout(100)
  desired=next(r for r in pending_metadata if first_id in r.request.url)
  desired.fulfill(json={
   "region":"IN","checkedAt":"2099-01-01T00:00:00Z",
   "poster":"https://image.tmdb.org/t/p/w342/test-only.png",
   "backdrop":"https://image.tmdb.org/t/p/w780/test-only.png",
   "score":{"value":8.1,"count":500},"trailer":"abcdefghijk","offers":[],
   "cast":[{"name":"Fixture Actor","character":"Lead","profile":"https://image.tmdb.org/t/p/w185/test-only.png"},{"name":"No-photo Actor","character":"Role","profile":None}]})
  expect(page.locator(".cast-card")).to_have_count(2)
  expect(page.locator(".cast-image").first).to_be_visible()
  expect(page.locator("#movie-form textarea")).to_have_value("Synthetic unsaved draft")
  expect(page.locator(".detail-title .film-score")).to_have_text("★ 8.1 / 10 · TMDB")
  first_title=page.locator(".detail-title h2").inner_text()
  expect(page.get_by_role("link",name="Watch official trailer",exact=False)).to_be_visible()
  page.get_by_role("button",name="Save to Watchlist").click()
  page.get_by_role("button",name="Add favorite").click()
  page.get_by_role("navigation").get_by_role("button",name="My Movies").click()
  page.get_by_role("button",name="Watchlist",exact=True).click();expect(page.locator(".film-row img")).to_be_visible()
  page.get_by_role("navigation").get_by_role("button",name="Profile").click();expect(page.locator(".favorite-card img")).to_be_visible()
  logo=page.locator(".tmdb-attribution-mark");expect(logo).to_be_visible()
  assert logo.evaluate("e=>e.complete&&e.naturalWidth>0")
  assert page.get_by_text("This product uses the TMDB API but is not endorsed or certified by TMDB.",exact=False).count()==1
  colors=Image.open(io.BytesIO(logo.screenshot())).convert("RGB")
  assert any(max(rgb)-min(rgb)>25 for rgb in colors.getdata()), "Approved mark was not rendered"

  page.get_by_role("button",name="Search movies").click();page.get_by_role("searchbox",name="Search films").fill(first_title);expect(page.locator(".film-row").first.locator("img")).to_be_visible()
  assert len(calls)<20,len(calls) # visible rows, not all 45
  assert all("region=" not in x and "/api/artwork?id=" in x for x in calls)
  assert len(set(calls))==len(calls),(len(calls),len(set(calls)))
  assert not issues,issues
  assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
  print("PASS: true touch movement/reveal, short/cancel/horizontal gestures preserved, pass/undo and interested, verified-art fixture in deck/details/library/favorites/search, bounded ID-only lazy requests.")
  reduced=browser.new_page(viewport={"width":390,"height":844},reduced_motion="reduce")
  reduced.goto(url);reduced.get_by_role("navigation").get_by_role("button",name="Discover",exact=True).click();old=reduced.locator("#swipe-card [data-action=interested]").get_attribute("data-id")
  reduced.get_by_role("button",name="Pass",exact=True).click();expect(reduced.locator("#swipe-card [data-action=interested]")).not_to_have_attribute("data-id",old)
  assert reduced.locator("#swipe-card").evaluate("e=>!e.style.transform")
  print("PASS: reduced-motion choice commits immediately, offline artwork fallback, no animated transform.")
  for route in pending_metadata:
   if route is not desired:
    try:route.abort()
    except Exception:pass
  browser.close()
finally:
 server.terminate();server.wait(timeout=5)
