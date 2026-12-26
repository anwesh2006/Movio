"""Visual regression against APK-bundled web assets on three phone sizes.
Uses only synthetic data. Screenshots and hit-target checks include all main views.
Run with Playwright and Pillow installed.
"""
import io, re, os, sys, zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from PIL import Image
APK=Path(sys.argv[1] if len(sys.argv)>1 else "android/build/Movio-0.1.0-test.3.apk")
HOST="https://appassets.androidplatform.net"
OUT=Path(os.environ.get("MOVIO_VISUAL_DIR","android/build/monochrome-qa"))
OUT.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(APK) as z:
    files={n.removeprefix("assets/www/"):z.read(n) for n in z.namelist() if n.startswith("assets/www/")}
def assert_gray_hex(data):
    for h in re.findall(r"#[a-fA-F0-9]{3,8}\b",data):
        v=h[1:]
        if len(v) not in (3,4,6,8):continue
        rgb=[n*2 for n in v[:3]] if len(v)<=4 else [v[i:i+2] for i in (0,2,4)]
        assert len(set(x.lower() for x in rgb))==1, "Non-neutral UI color: "+h
for n in ('style.css','icon.svg','manifest.webmanifest','index.html','app.mjs'):assert_gray_hex(files[n].decode())
mime={'.html':'text/html','.mjs':'application/javascript','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'}
def hit_targets(page,label):
    # Every visible, enabled button should have a reachable hit target after scrolling.
    failed=[]
    for el in page.locator("button:visible:enabled, a[href]:visible:not(.skip-link)").all():
        el.evaluate("e=>e.scrollIntoView({block:'center',inline:'center'})")
        ok=el.evaluate("""e=>{
          const r=e.getBoundingClientRect();
          const x=r.x+r.width/2,y=r.y+r.height/2;
          return e.contains(document.elementFromPoint(x,y));
        }""")
        if not ok:failed.append(el.inner_text() or el.get_attribute("aria-label") or "(unnamed)")
    assert not failed,(label,failed)
    page.evaluate("window.scrollTo(0,0)")
def photo(page, name, width):
    page.evaluate("window.scrollTo(0,0)")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),name
    expect(page.locator("nav")).to_be_visible()
    page.wait_for_timeout(200)
    b=page.screenshot(path=OUT/f"{width}-{name}.png",animations='disabled')
    im=Image.open(io.BytesIO(b)).convert("RGB")
    count=sum(1 for r,g,b in im.getdata() if max(r,g,b)-min(r,g,b)>2)
    assert count < 30, (name,width,count) # system glyph antialiasing tolerance (<0.01%)
    hit_targets(page,name)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_EXECUTABLE"),args=["--no-sandbox"])
    for width,height in ((320,640),(390,844),(430,932)):
        page=browser.new_page(viewport={'width':width,'height':height},is_mobile=True,has_touch=True,device_scale_factor=1)
        errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
        def route(r):
            path=r.request.url.removeprefix(HOST+'/')
            if path=="api/config":return r.fulfill(content_type='application/json',body='{"tmdb":false}')
            if path not in files:return r.abort()
            r.fulfill(body=files[path],content_type=mime[Path(path).suffix])
        page.route('**/*',route)
        def nav(name):page.get_by_role('navigation').get_by_role('button',name=name,exact=True).click()
        page.goto(HOST+'/index.html')
        page.locator("#mood").fill("atmospheric slow-burn sci-fi under two hours")
        page.get_by_role('button',name='Find movies').click()
        expect(page.locator('.movie-card')).to_be_visible()
        photo(page,"discover",width)
        page.get_by_role('button',name='Interested').click()
        expect(page.get_by_role('heading',name='Movie Details')).to_be_visible()
        page.get_by_role('button',name='Save to Watchlist').click()
        photo(page,"details",width)
        nav("My Movies");page.get_by_role("button",name="Watchlist (1)").click()
        expect(page.locator('.film-row')).to_be_visible()
        photo(page,"library",width)
        nav("Search");page.locator("#film-search").fill("Arrival")
        photo(page,"search",width)
        nav("Profile")
        photo(page,"profile",width)
        page.get_by_role("button",name="Letterboxd import").click()
        photo(page,"import",width)
        assert not errs,errs
        page.close()
    browser.close()
print("PASS: 18 monochrome screenshots, six views at phone widths 320/390/430, zero colored surfaces, no overflow, reachable enabled controls.")
