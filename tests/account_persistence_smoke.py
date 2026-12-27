"""Real vendored Supabase Auth SDK in an actual Chromium persistent user-data
directory. Browser process fully closes/reopens; upstream endpoints are mocked
and use inert test identities/passwords only."""
import base64,json,os,subprocess,time,urllib.request,tempfile
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright,expect
base='http://127.0.0.1:43861/'
origin='https://abcdefghijklmnopqrst.supabase.co'
key='sb_publishable_inert_fixture_key'
session_key='movio.auth.abcdefghijklmnopqrst.session-v2'
A='10000000-0000-4000-8000-000000000001'
B='20000000-0000-4000-8000-000000000002'
password='fixture-only-good-password'
emails={A:'persist-a@example.invalid',B:'persist-b@example.invalid'}
names={A:'Account Alpha',B:'Account Beta'}
def person(uid):
 return {'id':uid,'aud':'authenticated','role':'authenticated','email':emails[uid],'email_confirmed_at':'2026-01-01T00:00:00Z','app_metadata':{'provider':'email','providers':['email']},'user_metadata':{},'identities':[],'created_at':'2026-01-01T00:00:00Z','updated_at':'2026-01-01T00:00:00Z'}
def enc(v):return base64.urlsafe_b64encode(json.dumps(v,separators=(',',':')).encode()).rstrip(b'=').decode()
def library(uid):
 return {'version':1,'profile':{'name':names[uid],'region':'IN','genres':[],'traits':[],'languages':[],'avoid':[],'favorites':[]},'library':{},'imports':[]}
calls=[];access={};refresh={};seq=0;errors=[]
def issue(uid):
 global seq
 seq+=1;now=int(time.time())
 token=enc({'alg':'HS256','typ':'JWT'})+'.'+enc({'sub':uid,'aud':'authenticated','iat':now,'exp':now+3600,'role':'authenticated','jti':'fixture-'+str(seq)})+'.'+enc('fixture-no-signature')
 rt='fixture-refresh-'+str(seq);access[token]=(uid,rt);refresh[rt]=uid
 return {'access_token':token,'token_type':'bearer','expires_in':3600,'refresh_token':rt,'user':person(uid)}
def provider(r):
 req=r.request;u=urlparse(req.url);q=parse_qs(u.query)
 hdr={'Access-Control-Allow-Origin':base[:-1], 'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Content-Type':'application/json','X-Supabase-Api-Version':'2024-01-01','Access-Control-Expose-Headers':'X-Supabase-Api-Version'}
 if req.method=='OPTIONS':r.fulfill(status=204,headers=hdr);return
 if u.path=='/auth/v1/token':
  kind=q['grant_type'][0];d=req.post_data_json;calls.append(kind)
  if kind=='password':
   uid=next((i for i,e in emails.items() if e==d['email']),None)
   if uid and d['password']==password:r.fulfill(headers=hdr,json=issue(uid));return
  elif kind=='refresh_token':
   uid=refresh.get(d['refresh_token'])
   if uid:r.fulfill(headers=hdr,json=issue(uid));return
   r.fulfill(status=400,headers=hdr,json={'code':'refresh_token_not_found','msg':'Invalid Refresh Token'});return
  r.fulfill(status=400,headers=hdr,json={'code':'invalid_credentials','msg':'Invalid login'});return
 token=req.headers.get('authorization','').removeprefix('Bearer ');session=access.get(token)
 if not session:
  r.fulfill(status=401,headers=hdr,json={'code':'session_not_found','msg':'Invalid session'});return
 uid,rt=session
 if u.path=='/auth/v1/user':r.fulfill(headers=hdr,json=person(uid));return
 if u.path=='/auth/v1/logout':
  assert q['scope']==['local'];calls.append('logout');refresh.pop(rt,None);r.fulfill(status=204,headers=hdr);return
 if u.path.endswith('/rpc/movio_read_library'):
  calls.append('library-'+uid);assert req.headers['apikey']==key
  r.fulfill(headers=hdr,json=[{'revision':1,'document':library(uid)}]);return
 # No private state writes are made in this test.
 raise AssertionError(u.path)
server=subprocess.Popen([os.environ['MOVIO_TEST_BINARY']],env={**os.environ,'HOST':'127.0.0.1','PORT':'43861','TMDB_TOKEN':'','MOVIO_PREVIEW_PASSWORD':'','MOVIO_SUPABASE_URL':origin,'MOVIO_SUPABASE_PUBLISHABLE_KEY':key,'MOVIO_AUTH_REDIRECT_ORIGIN':base[:-1]},stdout=subprocess.DEVNULL)
try:
 for _ in range(80):
  try:urllib.request.urlopen(base,timeout=1);break
  except Exception:time.sleep(.08)
 else:raise RuntimeError('Go server failed')
 with tempfile.TemporaryDirectory(prefix='movio-chrome-profile-') as profile,sync_playwright() as p:
  ctx=None
  def open_browser():
   c=p.chromium.launch_persistent_context(profile,executable_path=os.environ.get('CHROMIUM_EXECUTABLE','/tmp/chromium'),headless=True,args=['--no-sandbox'],viewport={'width':390,'height':844},service_workers='block',reduced_motion='reduce')
   c.route(origin+'/**',provider)
   page=c.pages[0];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(base,wait_until='domcontentloaded');return c,page
  def profile_page(page):
   page.get_by_role('navigation').get_by_role('button',name='Profile',exact=True).click()
  def open_auth(page):
   profile_page(page);page.get_by_role('button',name='Sign in or create an account').click()
  def signin(page,uid):
   open_auth(page);page.locator('#account-email').fill(emails[uid]);page.locator('#account-password').fill(password);page.locator('#movio-auth-form [value=signin]').click()
   expect(page.locator('.profile-head strong')).to_have_text(names[uid],timeout=10000)
  def stored(page):
   return page.evaluate("k=>JSON.parse(localStorage.getItem(k)||'null')",session_key)
  def no_password(page):
   assert not page.evaluate("s=>JSON.stringify(localStorage).includes(s)||JSON.stringify(sessionStorage).includes(s)",password)
  ctx,pg=open_browser()
  # Start a guest browser with an unrelated local identity; never overwrite it.
  pg.evaluate("localStorage.setItem('movio.local.v1', JSON.stringify({version:1,profile:{name:'Private guest',region:'IN',genres:[],traits:[],languages:[],avoid:[],favorites:[]},library:{},imports:[]}))")
  signin(pg,A);assert stored(pg)['user']['id']==A
  assert pg.evaluate("k=>sessionStorage.getItem(k)",session_key) is None;no_password(pg)
  ctx.close();ctx,pg=open_browser()
  expect(pg.locator('.profile-head strong')).to_have_text(names[A],timeout=10000)
  assert calls.count('password')==1,'browser reopen requested password unexpectedly'
  # Expire the persisted access token. Another complete browser reopen must
  # refresh using the persisted refresh token, not ask for a password.
  pg.evaluate("k=>{const x=JSON.parse(localStorage.getItem(k));x.expires_at=Math.floor(Date.now()/1000)-60;localStorage.setItem(k,JSON.stringify(x))}",session_key)
  ctx.close();ctx,pg=open_browser()
  expect(pg.locator('.profile-head strong')).to_have_text(names[A],timeout=20000)
  assert calls.count('refresh_token')>=1 and calls.count('password')==1
  # Another tab shares the same persisted session and will observe logout.
  other=ctx.new_page();other.on('pageerror',lambda e:errors.append(str(e)));other.goto(base)
  expect(other.locator('.profile-head strong')).to_have_text(names[A],timeout=10000)
  pg.get_by_role('button',name='Sign out',exact=True).click()
  expect(pg.get_by_role('button',name='Sign in or create an account')).to_be_visible(timeout=10000)
  expect(other.get_by_role('button',name='Sign in or create an account')).to_be_visible(timeout=10000)
  assert stored(pg) is None and stored(other) is None
  ctx.close();ctx,pg=open_browser();profile_page(pg)
  expect(pg.get_by_role('button',name='Sign in or create an account')).to_be_visible(timeout=10000)
  expect(pg.locator('.profile-head strong')).to_have_text('Private guest')
  # A different user on the same browser is isolated from the prior account.
  signin(pg,B);assert stored(pg)['user']['id']==B and names[A] not in pg.locator('#main').inner_text();no_password(pg)
  assert calls.count('password')==2
  # Invalidate this expired session's refresh token. It must not reopen as B
  # or fall back to A. The SDK clears invalid session storage.
  pg.evaluate("k=>{const x=JSON.parse(localStorage.getItem(k));x.expires_at=Math.floor(Date.now()/1000)-60;x.refresh_token='fixture-invalid-refresh';localStorage.setItem(k,JSON.stringify(x))}",session_key)
  ctx.close();ctx,pg=open_browser();profile_page(pg)
  expect(pg.get_by_role('button',name='Sign in or create an account')).to_be_visible(timeout=20000)
  expect(pg.locator('.profile-head strong')).to_have_text('Private guest')
  pg.wait_for_function("k=>localStorage.getItem(k)===null",arg=session_key,timeout=20000)
  no_password(pg);assert not errors,errors
  ctx.close()
 print('PASS full Chromium close/reopen: persistent sign-in, SDK refresh after expiry, cross-tab local logout, no resurrection, different-user isolation, invalid refresh clears session, guest data intact, password never stored. Mock server only.')
finally:
 server.terminate();server.wait(timeout=5)
