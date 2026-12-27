"""Rendered layout regression for the cinematic reference design.

The imagery in this automated browser test is conspicuously labeled synthetic
test art, never included in the shipped app. Actual TMDB artwork is tested
separately in the protected live preview.
"""
import io,os,subprocess,time,urllib.request
from pathlib import Path
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1];os.chdir(ROOT)
base="http://127.0.0.1:43726/"
out=Path(os.environ.get("MOVIO_LAYOUT_SCREENSHOTS","screenshots/reference-layout"));out.mkdir(parents=True,exist_ok=True)
server=subprocess.Popen([os.environ["MOVIO_TEST_BINARY"]],env={**os.environ,"PORT":"43726","HOST":"127.0.0.1","TMDB_TOKEN":"","MOVIO_PREVIEW_PASSWORD":""},stdout=subprocess.DEVNULL)
def fixture(size,label,shade):
 im=Image.new("RGB",size,shade);d=ImageDraw.Draw(im)
 # Original geometric test art, intentionally non-cinematic and clearly marked.
 d.rectangle((size[0]*.1,size[1]*.1,size[0]*.9,size[1]*.9),outline="#aaaaaa",width=5)
 d.line((0,size[1]*.8,size[0],size[1]*.2),fill="#383838",width=20)
 d.text((size[0]/2,size[1]*.48),label,fill="#ffffff",anchor="mm")
 b=io.BytesIO();im.save(b,"PNG");return b.getvalue()
poster=fixture((342,513),"TEST POSTER · NOT A MOVIE IMAGE","#343434");backdrop=fixture((780,439),"TEST BACKDROP · LAYOUT ONLY","#565656");portrait=fixture((185,247),"TEST HEADSHOT","#464646")
try:
 for _ in range(100):
  try:urllib.request.urlopen(base,timeout=1);break
  except Exception:time.sleep(.05)
 else:raise RuntimeError("Go preview not ready")
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_EXECUTABLE"),args=["--no-sandbox"])
  for width,height in [(320,640),(390,844),(430,932),(1280,900)]:
   page=browser.new_page(viewport={"width":width,"height":height},device_scale_factor=1,is_mobile=width<600,has_touch=width<600,reduced_motion="reduce")
   errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
   page.route("**/api/config",lambda r:r.fulfill(json={"tmdb":True}))
   page.route("**/api/catalog?*",lambda r:r.fulfill(json={"films":[],"page":1,"totalPages":1,"hasMore":False}))
   page.route("**/api/artwork?*",lambda r:r.fulfill(json={"poster":"https://image.tmdb.org/t/p/w342/fixture.png","backdrop":"https://image.tmdb.org/t/p/w780/fixture.png","score":{"value":7.9,"count":123}}))
   page.route("**/api/movie?*",lambda r:r.fulfill(json={"region":"IN","checkedAt":"2099-01-01T00:00:00Z","poster":"https://image.tmdb.org/t/p/w342/fixture.png","backdrop":"https://image.tmdb.org/t/p/w780/fixture.png","score":{"value":8.1,"count":500},"trailer":"abcdefghijk","offers":[],"cast":[{"name":"Fixture Actor","character":"Lead","profile":"https://image.tmdb.org/t/p/w185/fixture.png"},{"name":"Fixture Actor 2","character":"Role","profile":"https://image.tmdb.org/t/p/w185/fixture.png"},{"name":"No-photo actor","character":"","profile":None}]}))
   page.route("https://image.tmdb.org/**",lambda r:r.fulfill(content_type="image/png",body=poster if "/w342/" in r.request.url else backdrop if "/w780/" in r.request.url else portrait))
   page.goto(base);page.get_by_role('navigation').get_by_role('button',name='Discover',exact=True).click()
   def no_overflow():assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
   def hit(locator):
    locator.scroll_into_view_if_needed()
    return locator.evaluate("""e=>{e.scrollIntoView({block:'center',inline:'center'});const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}""")
   page.get_by_role("button",name="Edit filters").click();page.locator("#mood").fill("atmospheric slow-burn sci-fi under two hours")
   page.get_by_role("button",name="Find movies").click()
   expect(page.locator("#swipe-card #reel-trailer")).to_contain_text("available after reveal")
   expect(page.locator("#swipe-card .blind-fallback")).to_be_visible();assert page.locator("#swipe-card img").count()==0
   page.evaluate("window.scrollTo(0,0)");no_overflow()
   deck=page.locator("#swipe-card")
   bounds=deck.bounding_box();app_width=page.locator('.app').bounding_box()['width']
   if width<600: assert bounds['width']>=width-2 and bounds['height']>=height*.82,(width,bounds)
   else: assert bounds['width']>=300 and bounds['height']>500 and page.locator('.desktop-context').is_visible()
   # All primary controls live inside the reel, above the always-visible nav.
   nav_top=page.locator("nav").bounding_box()["y"]
   for name in ["Pass","Reveal film details","Save to Watchlist"]:
    button=page.get_by_role("button",name=name,exact=True);bound=button.bounding_box()
    assert bound['height']>=44 and bound['width']>=44 and bound['y']+bound['height']<=nav_top
    assert hit(button)
   page.screenshot(path=str(out/f"{width}-discover-fixture.png"))
   for label in ("Pass","Reveal film details","Undo last choice","Edit filters"):
    button=page.get_by_role("button",name=label,exact=True)
    if button.count() and button.is_enabled():assert hit(button),(width,label)
   page.get_by_role("button",name="Reveal film details").click()
   expect(page.locator("#detail-cast .cast-card")).to_have_count(3)
   expect(page.locator("#detail-media img")).to_be_visible()
   expect(page.get_by_role("link",name="Watch official trailer",exact=False)).to_be_visible()
   page.evaluate("window.scrollTo(0,0)");no_overflow()
   media=page.locator("#detail-media .hero").bounding_box()
   app=page.locator(".app").bounding_box()
   assert abs(media["width"]-app["width"])<=2,(media,app)
   page.screenshot(path=str(out/f"{width}-details-fixture.png"))
   for label in ("Save to Watchlist","Mark as watched (unrated)","Check trailer & availability","Save diary entry"):
    assert hit(page.get_by_role("button",name=label,exact=True)),(width,label)
   page.get_by_role("navigation").get_by_role("button",name="Home").click();page.get_by_role("button",name="Search movies").click();no_overflow()
   page.get_by_role('searchbox',name='Search films').fill('Arrival');expect(page.locator('.film-row').first).to_be_visible()
   page.get_by_role("navigation").get_by_role("button",name="My Movies").click();no_overflow()
   page.get_by_role("navigation").get_by_role("button",name="Profile").click();no_overflow()
   page.get_by_role("button",name="Letterboxd import").click();no_overflow()
   assert not errs,errs
   page.close()
  browser.close()
 print("PASS: full-height reel + full-bleed details, honest fixture scores and cast, 320/390/430 phone and 1280 desktop views, reachable controls and no horizontal document overflow.")
finally:
 server.terminate();server.wait(timeout=5)
