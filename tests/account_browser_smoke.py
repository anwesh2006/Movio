"""Full Movio web entry point, real bundled Auth JS, simulated email provider and store.
Only inert fixture identities/credentials; no real mail, hosted account or key."""
import base64,hashlib,json,os,subprocess,time,urllib.request
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright,expect
base='http://127.0.0.1:43859/'
origin='https://abcdefghijklmnopqrst.supabase.co'
key='sb_publishable_inert_fixture_key'
uid='10000000-0000-4000-8000-000000000001'
uid2='20000000-0000-4000-8000-000000000002'
email='fixture@example.invalid'
email2='other@example.invalid'
password='fixture-only-good-password'
def person(id,address):
 return {'id':id,'aud':'authenticated','role':'authenticated','email':address,'email_confirmed_at':'2026-01-01T00:00:00Z','app_metadata':{'provider':'email','providers':['email']},'user_metadata':{},'identities':[],'created_at':'2026-01-01T00:00:00Z','updated_at':'2026-01-01T00:00:00Z'}
def enc(v):return base64.urlsafe_b64encode(json.dumps(v,separators=(',',':')).encode()).rstrip(b'=').decode()
def tok(id):return enc({'alg':'HS256','typ':'JWT'})+'.'+enc({'sub':id,'aud':'authenticated','exp':int(time.time())+3600,'iat':int(time.time()),'role':'authenticated'})+'.'+enc('fixture-only-no-signature')
users={uid:person(uid,email),uid2:person(uid2,email2)}
tokens={i:tok(i) for i in users}
def token_result(id):
 return {'access_token':tokens[id],'token_type':'bearer','expires_in':3600,'refresh_token':'fixture-refresh-'+id,'user':users[id]}
server=subprocess.Popen([os.environ['MOVIO_TEST_BINARY']],env={**os.environ,'HOST':'127.0.0.1','PORT':'43859','TMDB_TOKEN':'','MOVIO_PREVIEW_PASSWORD':'','MOVIO_SUPABASE_URL':origin,'MOVIO_SUPABASE_PUBLISHABLE_KEY':key,'MOVIO_AUTH_REDIRECT_ORIGIN':base[:-1]},stdout=subprocess.DEVNULL)
try:
 for _ in range(80):
  try:urllib.request.urlopen(base,timeout=1);break
  except Exception:time.sleep(.08)
 else:raise RuntimeError('Go test server failed')
 with sync_playwright() as p:
  br=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE','/tmp/chromium'),args=['--no-sandbox'])
  cloud={};all_errors=[];checks=[];confirmed=False;known=False
  def device():
   c=br.new_context(viewport={'width':390,'height':844},service_workers='block',reduced_motion='reduce');page=c.new_page();page.on('pageerror',lambda e:all_errors.append(str(e)))
   flow={};dialogs={'accept':True}
   page.on('dialog',lambda d:d.accept() if dialogs['accept'] else d.dismiss())
   def provider(r):
    global known
    req=r.request;u=urlparse(req.url);q=parse_qs(u.query)
    hdr={'Access-Control-Allow-Origin':base[:-1], 'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Content-Type':'application/json','X-Supabase-Api-Version':'2024-01-01','Access-Control-Expose-Headers':'X-Supabase-Api-Version'}
    if req.method=='OPTIONS':r.fulfill(status=204,headers=hdr);return
    if u.path in ('/auth/v1/signup','/auth/v1/resend'):
     assert req.method=='POST' and q['redirect_to']==[base], 'Unexpected confirmation redirect'
     d=req.post_data_json;assert d['email']==email and d['code_challenge_method'].lower()=='s256'
     flow['challenge']=d['code_challenge']
     if u.path.endswith('/signup'):
      assert d['password']==password, 'Signup received unexpected fixture input'
      assert d['data']=={'movio_display_name':'New Viewer','movio_avatar':'moon'}
      users[uid]['user_metadata']=d['data'];known=True;checks.append('signup')
      unconfirmed={k:v for k,v in users[uid].items() if k!='email_confirmed_at'}
      r.fulfill(headers=hdr,json=unconfirmed);return
     assert d['type']=='signup' and 'password' not in d
     checks.append('resend');r.fulfill(headers=hdr,json={});return
    if u.path=='/auth/v1/token':
     data=req.post_data_json
     if q['grant_type']==['pkce']:
      challenge=base64.urlsafe_b64encode(hashlib.sha256(data['code_verifier'].encode()).digest()).rstrip(b'=').decode()
      assert data['auth_code']=='fixture-auth-code' and challenge==flow['challenge'] and confirmed
      checks.append('PKCE confirmation');r.fulfill(headers=hdr,json=token_result(uid));return
     assert q['grant_type']==['password']
     checks.append('signin')
     if data['password']!=password or data['email'] not in (email,email2):
      r.fulfill(status=400,headers=hdr,json={'code':'invalid_credentials','msg':'Invalid login credentials'});return
     if data['email']==email and not confirmed:
      assert known;r.fulfill(status=400,headers=hdr,json={'code':'email_not_confirmed','msg':'Email not confirmed'});return
     r.fulfill(headers=hdr,json=token_result(uid if data['email']==email else uid2));return
    if u.path=='/auth/v1/logout':r.fulfill(status=204,headers=hdr);return
    owner=next((i for i,t in tokens.items() if req.headers.get('authorization')=='Bearer '+t),None)
    assert owner in users, 'Request lacks verified fixture session'
    if u.path=='/auth/v1/user':
     r.fulfill(headers=hdr,json=users[owner]);return
    if u.path.startswith('/rest/v1/'):
     assert req.headers['apikey']==key
     if u.path.endswith('/rpc/movio_read_library'):
      assert req.method=='POST' and req.post_data_json=={};r.fulfill(headers=hdr,json=[cloud[owner]] if owner in cloud else []);return
     if u.path.endswith('/movio_libraries'):
      assert q['user_id']==['eq.'+owner];r.fulfill(headers=hdr,json=[cloud[owner]] if owner in cloud else []);return
     if u.path.endswith('/rpc/movio_save_library'):
      d=req.post_data_json;old=cloud.get(owner,{}).get('revision',0)
      if d['expected_revision']!=old:n=0
      else:n=old+1;cloud[owner]={'revision':n,'document':d['new_document']}
      r.fulfill(headers=hdr,json=n);return
    raise AssertionError(u.path)
   c.route(origin+'/**',provider)
   page.goto(base,wait_until='domcontentloaded')
   page.get_by_role('navigation').get_by_role('button',name='Profile').click()
   expect(page.get_by_role('button',name='Sign in or create an account')).to_be_visible()
   return c,page,dialogs
  def open_auth(page):
   page.get_by_role('button',name='Sign in or create an account').click()
   expect(page.locator('main')).to_have_attribute('data-page','auth');expect(page.locator('#nav')).to_be_hidden();expect(page.locator('#account-email')).to_be_visible()
   assert page.locator('.profile-head').count()==0
  def sign_in(page,address=email,pw=password):
   page.locator('#account-email').fill(address);page.locator('#account-password').fill(pw)
   page.locator('#movio-auth-form button[type=submit][value=signin]').click()
  def check_no_password(page):
   assert not page.evaluate("s=>JSON.stringify(localStorage).includes(s)||JSON.stringify(sessionStorage).includes(s)",password)
   assert password not in page.url
  a,pg,dialogs=device()
  guest={'version':1,'profile':{'name':'Guest only','region':'IN','genres':[],'traits':[],'languages':[],'avoid':[],'favorites':[]},'library':{},'imports':[]}
  remote=os.environ.get('MOVIO_EXPECT_REMOTE')=='1'
  if remote:
   rid='tmdb-123456'
   guest['library'][rid]={'watchlist':True,'hidden':False,'watched':True,'rating':4.5,'watchDates':['2026-01-01'],'review':'Fixture note','revision':1,'updatedAt':'2026-01-02T00:00:00Z'}
   guest['remoteFilms']={rid:{'id':rid,'title':'Remote Fixture Film','year':2000,'runtime':90,'language':'en','genres':['Drama'],'traits':[],'aliases':[],'director':'Fixture Director','description':'Fixture description','source':'TMDB','poster':None,'backdrop':None,'score':None}}
  pg.locator('#movio-backup-file').set_input_files({'name':'movio-local-data.json','mimeType':'application/json','buffer':json.dumps(guest).encode()})
  expect(pg.locator('.profile-head strong')).to_have_text('Guest only')
  open_auth(pg);pg.get_by_role('button',name='Create an account',exact=True).click()
  pg.locator('#account-name').fill('New Viewer');pg.locator('#account-email').fill(email);pg.locator('#account-password').fill('short');pg.get_by_role('radio',name='moon').check()
  pg.locator('#movio-auth-form [value=signup]').click()
  expect(pg.locator('#movio-account')).to_contain_text('at least 10')
  assert checks==[]
  pg.locator('#account-password').fill(password);pg.locator('#movio-auth-form [value=signup]').click()
  expect(pg.locator('.auth-inbox')).to_contain_text('Check your inbox')
  assert checks==['signup'] and cloud=={};check_no_password(pg)
  # Signup does not silently sign in or send another email.
  pg.get_by_role('button',name='Sign in after confirming').click();sign_in(pg);expect(pg.locator('.auth-inbox')).to_contain_text('confirm your email')
  assert checks==['signup','signin'] and cloud=={}
  pg.get_by_role('button',name='Resend confirmation email').click()
  expect(pg.locator('#movio-account')).to_contain_text('new email')
  assert checks==['signup','signin','resend'] and cloud=={}
  # Simulated verification link: no real email sent. Same tab exchanges PKCE verifier.
  confirmed=True;pg.goto(base+'?code=fixture-auth-code',wait_until='domcontentloaded')
  expect(pg.get_by_role('button',name='Copy guest library to empty account')).to_be_visible(timeout=8000)
  assert '?code=' not in pg.url
  expect(pg.locator('.profile-head strong')).to_have_text('New Viewer')
  expect(pg.locator('#movio-account')).to_contain_text('Up to date')
  assert cloud[uid]['revision']==1 and not cloud[uid]['document']['library']
  assert cloud[uid]['document']['profile']['name']=='New Viewer' and cloud[uid]['document']['profile']['avatar']=='moon'
  dialogs['accept']=False;pg.get_by_role('button',name='Copy guest library to empty account').click();assert cloud[uid]['revision']==1
  dialogs['accept']=True;pg.get_by_role('button',name='Copy guest library to empty account').click()
  expect(pg.locator('#movio-account')).to_contain_text('Up to date')
  assert cloud[uid]['document']['profile']['name']=='New Viewer' and cloud[uid]['document']['profile']['avatar']=='moon'
  pg.get_by_role('button',name='Edit Profile',exact=True).click();pg.locator('#profile-form [name=name]').fill('Cloud only');pg.get_by_role('button',name='Save profile').click()
  expect(pg.locator('#movio-account')).to_contain_text('Up to date')
  expected_avatar='moon'
  if pg.locator('#header .avatar-button').count():
   pg.locator('#header .avatar-button').click()
   pg.get_by_role('button',name='Cat avatar').click()
   expect(pg.locator('#movio-account')).to_contain_text('Up to date')
   expected_avatar='cat';assert cloud[uid]['document']['profile']['avatar']==expected_avatar
   pg.locator('#avatar-picker').get_by_role('button',name='Done').click()
   account_avatar=pg.locator('#header .avatar-button').inner_html()
  b,pb,_=device();open_auth(pb);sign_in(pb,pw='incorrect-password')
  expect(pb.locator('#movio-account')).to_contain_text('Could not sign in with that email and password')
  sign_in(pb);expect(pb.locator('.profile-head strong')).to_have_text('Cloud only');check_no_password(pb);assert cloud[uid]['document']['profile']['avatar']==expected_avatar
  if expected_avatar=='cat':assert pb.locator('#header .avatar-button').inner_html()==account_avatar
  if remote:
   assert cloud[uid]['document']['remoteFilms'][rid]['title']=='Remote Fixture Film'
   pb.get_by_role('navigation').get_by_role('button',name='My Movies').click()
   expect(pb.locator('#library-list')).to_contain_text('Remote Fixture Film')
  c,pc,_=device();open_auth(pc);sign_in(pc,address=email2)
  expect(pc.locator('#movio-account')).to_contain_text('other@example.invalid')
  expect(pc.locator('.profile-head strong')).to_have_text('Your profile')
  # The previous browser has not silently replaced its guest data.
  pg.get_by_role('button',name='Sign out').click()
  expect(pg.locator('.profile-head strong')).to_have_text('Guest only');expect(pg.get_by_role('button',name='Sign in or create an account')).to_be_visible();check_no_password(pg)
  assert checks.count('signup')==1 and checks.count('resend')==1 and checks.count('PKCE confirmation')==1 and not all_errors,all_errors
  b.close();a.close();c.close();br.close()
  if remote:print('PASS dynamic movie descriptor survived export/restore, guest copy, cloud sync and rehydration in an independent browser.')
  print('PASS browser: dedicated auth screens, highlighted inbox, profile identity/optional avatar, email signup, password validation, unconfirmed and invalid credential errors, explicit resend, PKCE confirmation, password sign-in, two isolated devices and an unrelated account, guest migration/sign-out, no password in storage. Provider was mocked.')
finally:
 server.terminate();server.wait(timeout=5)
