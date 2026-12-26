"""Cold startup comparison with synthetic movie metadata/artwork, fixed latency."""
import asyncio, io, json, os, statistics, subprocess, time
from pathlib import Path
from urllib.parse import urlparse
from PIL import Image
from playwright.async_api import async_playwright
IMG=io.BytesIO();Image.new('RGB',(342,513),'#854457').save(IMG,format='PNG');IMG=IMG.getvalue()
FILMS=[{"id":f"tmdb-{i+100}","title":f"Fixture Film {i}","year":2025,"runtime":100,"language":"en","genres":["Drama"],"description":"Test fixture.","poster":f"https://image.tmdb.org/t/p/w342/fixture{i}.png","backdrop":f"https://image.tmdb.org/t/p/w780/fixture{i}.png"} for i in range(20)]
async def bench(browser,binary,port):
 server=subprocess.Popen([binary],env={**os.environ,'HOST':'127.0.0.1','PORT':str(port),'TMDB_TOKEN':'','MOVIO_PREVIEW_PASSWORD':''},stdout=subprocess.DEVNULL)
 try:
  await asyncio.sleep(.15);results=[]
  for _ in range(3):
   ctx=await browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,service_workers='block',reduced_motion='reduce')
   page=await ctx.new_page();reqs=[];errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   async def route(r):
    p=urlparse(r.request.url);reqs.append(p.path);await asyncio.sleep(.25)
    if p.hostname=='image.tmdb.org':await r.fulfill(body=IMG,content_type='image/png');return
    if p.path=='/api/config':await r.fulfill(json={'tmdb':True});return
    if p.path=='/api/catalog':await r.fulfill(json={'films':FILMS,'page':1,'totalPages':1,'hasMore':False});return
    if p.path.startswith('/api/'):await r.fulfill(json={'poster':FILMS[0]['poster'],'backdrop':FILMS[0]['backdrop'],'region':'IN'});return
    await r.continue_()
   await page.route('**/*',route)
   t=time.perf_counter();await page.goto(f'http://127.0.0.1:{port}/',wait_until='commit');await page.locator('.home-poster[data-current=true]').wait_for();shell=(time.perf_counter()-t)*1000
   await page.locator('.home-poster[data-current=true] h2').filter(has_text='Fixture Film 0').wait_for()
   await page.locator('.home-poster[data-current=true] [data-art-state=loaded] img').wait_for();poster=(time.perf_counter()-t)*1000
   results.append({'shell_ms':round(shell,1),'live_poster_ms':round(poster,1),'critical_js_requests':sum(p.endswith('.mjs') for p in reqs),'config_calls':reqs.count('/api/config'),'catalog_calls':reqs.count('/api/catalog'),'errors':errors})
   await ctx.close()
  return {'samples':results,'median':{k:round(statistics.median(r[k] for r in results),1) for k in ('shell_ms','live_poster_ms','critical_js_requests')}}
 finally:server.terminate();server.wait()
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE','/tmp/chromium'),args=['--no-sandbox'])
  print(json.dumps({'before':await bench(b,os.environ['MOVIO_BEFORE'],43955),'after':await bench(b,os.environ['MOVIO_AFTER'],43956)},indent=2));await b.close()
asyncio.run(main())
