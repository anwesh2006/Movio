"""Exercise files from the signed APK in Chromium, with Android's origin/policy and synthetic local data.
This complements (but does not replace) a native device test. No HTTP listener, site or Android account.
"""
import io, json, os, sys, zipfile
from pathlib import Path
from playwright.sync_api import expect,sync_playwright
apk=Path(sys.argv[1] if len(sys.argv)>1 else 'android/build/Movio-0.1.0-test.3.apk')
src=Path(__file__).resolve().parents[2]; HOST='https://appassets.androidplatform.net'
android_java=next((src/'android/src').rglob('MainActivity.java')).read_text()
import re
csp=re.search(r'headers.put\("Content-Security-Policy","([^"]+)"\);',android_java).group(1)
with zipfile.ZipFile(apk) as z:
    assert z.testzip() is None and z.read('classes.dex')[:4]==b'dex\n'
    files={n.removeprefix('assets/www/'):z.read(n) for n in z.namelist() if n.startswith('assets/www/')}
for n in ['app.mjs','motion.mjs','engine.mjs','importer.mjs','catalog.mjs','style.css','icon.svg','manifest.webmanifest']:
    assert files[n]==(src/'public'/n).read_bytes(),n
assert files['android-shell.js']==(src/'android/android-shell.js').read_bytes()
mime={'.html':'text/html','.mjs':'application/javascript','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'}
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    errors=[];external=[];backups=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    def route(r):
        if not r.request.url.startswith(HOST+'/'):external.append(r.request.url);return r.abort()
        path=r.request.url[len(HOST)+1:]
        if path=='api/config':return r.fulfill(content_type='application/json',body='{"tmdb":false}')
        if path not in files:return r.abort()
        r.fulfill(body=files[path],content_type=mime[Path(path).suffix],headers={'Content-Security-Policy':csp,'X-Content-Type-Options':'nosniff'})
    def dialog(d):
        if d.type=='prompt':
            assert d.message=='movio:save-backup'
            backups.append(json.loads(d.default_value))
        d.accept()
    page.route('**/*',route);page.on('dialog',dialog)
    page.goto(HOST+'/index.html')
    expect(page.get_by_role('heading',name='Movio.')).to_be_visible()
    page.get_by_role('button',name='Interested').click()
    expect(page.get_by_role('heading',name='Movie Details')).to_be_visible()
    page.get_by_role('button',name='Save to Watchlist').click()
    assert page.evaluate('window.movioBack()')
    expect(page.get_by_role('heading',name='Movio.')).to_be_visible()
    page.get_by_role('button',name='Edit filters').click()
    expect(page.locator('#filter-form')).to_be_visible();assert page.evaluate('window.movioBack()')
    expect(page.locator('#filter-form')).to_have_count(0)
    page.get_by_role('navigation').get_by_role('button',name='Profile').click()
    page.get_by_role('button',name='Letterboxd import').click()
    b=io.BytesIO()
    with zipfile.ZipFile(b,'w',compression=zipfile.ZIP_DEFLATED) as z:z.writestr('ratings.csv','Name,Year,Rating\nParasite,2019,4.5\n')
    page.locator('#import-file').set_input_files({'name':'demo.zip','mimeType':'application/zip','buffer':b.getvalue()})
    page.get_by_role('button',name='Preview import').click()
    page.get_by_role('button',name='Confirm Import (1 ready)').click()
    expect(page.locator('main .panel p').filter(has_text='1 records imported')).to_be_visible()
    assert page.evaluate('window.movioBack()')
    page.get_by_role('button',name='Export my data').click()
    assert any(row.get('rating')==4.5 for row in backups[0]['library'].values()) and len(backups[0]['imports'])==1
    page.reload();page.get_by_role('navigation').get_by_role('button',name='My Movies').click()
    expect(page.get_by_role('button',name='Watched (1)')).to_be_visible()
    assert page.evaluate('window.movioBack()') and not page.evaluate('window.movioBack()')
    assert not errors and not external,(errors,external)
    browser.close()
print('PASS: Signed APK asset integrity, actual bundled offline startup, watchlist, native back/backup hooks, synthetic ZIP import, persistence, zero external requests.')
