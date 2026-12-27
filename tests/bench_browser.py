"""Comparable browser timing under a fixed simulated upstream, not production latency.
Measure visible readiness using mock movie metadata and synthetic still images.
Usage: MOVIO_TEST_BINARY=/absolute/path/to/binary python browser_loads.py
"""
import asyncio, io, json, os, re, statistics, subprocess, time, urllib.request
from urllib.parse import urlparse, parse_qs
from PIL import Image, ImageDraw
from playwright.async_api import async_playwright
PORT=os.environ.get("MOVIO_BENCH_PORT","43800")
URL="http://127.0.0.1:"+PORT+"/"
TRIALS=int(os.environ.get("MOVIO_BENCH_TRIALS","5"))
def fixture(dim):
 im=Image.new("RGB",dim,"#444");d=ImageDraw.Draw(im);d.rectangle((20,20,dim[0]-20,dim[1]-20),outline="#aaa",width=3);d.text((25,30),"SYNTHETIC TEST ART",fill="white")
 b=io.BytesIO();im.save(b,"PNG");return b.getvalue()
images={k:fixture(d) for k,d in [("w342",(342,513)),("w780",(780,439)),("w185",(185,247))]}
def image_url(size,id):return f"https://image.tmdb.org/t/p/{size}/{id}.png"
def metadata(id):
 return {"poster":image_url("w342",id),"backdrop":image_url("w780",id),"score":{"value":8,"count":123},
 "cast":[{"name":"Fixture Cast","character":"Test role","profile":image_url("w185","person"),"imdbLookup":"/api/cast-imdb?movie=arrival-2016&region=IN&person=123"}],"trailer":"abcdefghijk","region":"IN","checkedAt":"2099-01-01T00:00:00Z","offers":[]}
async def once(browser):
 ctx=await browser.new_context(viewport={"width":390,"height":844},has_touch=True,is_mobile=True,reduced_motion="reduce",service_workers="block")
 page=await ctx.new_page()
 counts={}
 async def route(r):
  path=urlparse(r.request.url).path;id=parse_qs(urlparse(r.request.url).query).get("id",["arrival-2016"])[0];counts[path]=counts.get(path,0)+1
  if path=="/api/config":await asyncio.sleep(.06);await r.fulfill(json={"tmdb":True});return
  if path=="/api/artwork":await asyncio.sleep(.20);await r.fulfill(json=metadata(id));return
  if path=="/api/movie":await asyncio.sleep(.50);await r.fulfill(json=metadata(id));return
  if path.startswith("/api/catalog"):await asyncio.sleep(.20);await r.fulfill(json={"films":[],"page":1,"hasMore":False,"totalPages":1});return
  await r.continue_()
 async def img(r):
  await asyncio.sleep(.12);size=urlparse(r.request.url).path.split("/")[3];await r.fulfill(body=images.get(size,images["w342"]),content_type="image/png")
 await page.route("**/api/**",route);await page.route("https://image.tmdb.org/**",img)
 def ms(t):return round((time.perf_counter()-t)*1000,1)
 out={}
 t=time.perf_counter();await page.goto(URL);await page.locator('.home-poster[data-current=true]').wait_for();out['initial_home_shell_ms']=ms(t)
 t=time.perf_counter();await page.get_by_role('navigation').get_by_role('button',name='Discover',exact=True).click();await page.locator('#swipe-card').wait_for();out['discover_card_shell_ms']=ms(t)
 if not await page.locator("#mood").is_visible():await page.get_by_role("button",name="Edit filters",exact=True).click()
 await page.locator("#mood").fill("atmospheric slow-burn sci-fi under two hours");await page.get_by_role("button",name="Find movies").click()
 t=time.perf_counter();await page.locator("#reel-trailer").filter(has_text="available after reveal").wait_for();out["active_trailer_status_ms"]=ms(t)
 first=await page.locator("#swipe-card [data-action=interested]").get_attribute("data-id")
 t=time.perf_counter();await page.get_by_role("button",name="Pass",exact=True).click();await page.locator("#swipe-card [data-action=interested]:not([data-id="+json.dumps(first)+"])").wait_for();out["next_card_shell_ms"]=ms(t)
 await page.locator("#reel-trailer").filter(has_text="available after reveal").wait_for();out["next_card_trailer_status_ms"]=ms(t)
 await page.get_by_role("button",name="Undo last choice").click()
 t=time.perf_counter();await page.get_by_role("button",name="Reveal film details",exact=True).click();await page.get_by_role("heading",name="Movie Details").wait_for();out["details_shell_ms"]=ms(t)
 await page.locator("#detail-cast .cast-card").first.wait_for();out["details_cast_ms"]=ms(t)
 await page.locator("#detail-media [data-art-state=loaded] img").first.wait_for();out["details_backdrop_ms"]=ms(t)
 await page.get_by_role("button",name="Save to Watchlist").click()
 t=time.perf_counter();await page.get_by_role("navigation").get_by_role("button",name="My Movies").click();await page.get_by_role("button",name="Watchlist",exact=True).click();await page.locator(".film-row").first.wait_for();out["library_row_ms"]=ms(t)
 t=time.perf_counter();await page.locator(".film-row").first.click();await page.locator("#detail-cast .cast-card").first.wait_for();out["warm_detail_cast_ms"]=ms(t)
 out["api_calls"]=counts.copy();await ctx.close();return out
async def main():
 with subprocess.Popen([os.environ["MOVIO_TEST_BINARY"]],env={**os.environ,"PORT":PORT,"HOST":"127.0.0.1","TMDB_TOKEN":"","MOVIO_PREVIEW_PASSWORD":""},stdout=subprocess.DEVNULL) as server:
  try:
   for _ in range(100):
    try:urllib.request.urlopen(URL,timeout=1);break
    except Exception:await asyncio.sleep(.05)
   async with async_playwright() as p:
    browser=await p.chromium.launch(executable_path=os.environ.get("CHROMIUM_EXECUTABLE","/tmp/chromium"),args=["--no-sandbox"])
    samples=[]
    for _ in range(TRIALS):samples.append(await once(browser))
    await browser.close()
    print(json.dumps({"scenario":"60ms config, 200ms artwork, 500ms detail, 120ms image; reduced motion; fresh browser per trial", "medians":{k:round(statistics.median(s[k] for s in samples),1) for k in samples[0] if k!="api_calls"},"trials":samples},indent=2))
  finally:server.terminate();server.wait(timeout=5)
if __name__=="__main__":asyncio.run(main())
