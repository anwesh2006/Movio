// Browser library sync: guest localStorage is never automatically uploaded or replaced.
import {initialState} from './engine.mjs';
import {AVATARS,avatarGraphic} from './avatars.mjs';
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const strList=x=>Array.isArray(x)&&x.every(v=>typeof v==='string');
const safeId=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,179}$/.test(s)&&!['__proto__','constructor','prototype'].includes(s);
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);
const clone=x=>structuredClone(x);
const error=(s)=>new Error(s);
const stamp=()=>Date.now();
export function cleanName(value){return typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,40):'';}
const validAvatar=id=>typeof id==='string'&&AVATARS.includes(id);
export function profileAvatar(profile){return validAvatar(profile?.avatar)?profile.avatar:'orbit';}
export function displayName(profile,account){return cleanName(profile?.name)||(account?'Your profile':'Guest viewer');}
function identityFromUser(user){
 const m=user?.user_metadata||{};return {name:cleanName(m.movio_display_name),avatar:validAvatar(m.movio_avatar)?m.movio_avatar:''};
}
const emailAddress=v=>typeof v==='string'&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export function validateCredentials(action,email,password,{name='',avatar=''}={}){
 if(!emailAddress(email))return 'Enter a valid email address.';
 if(action==='resend')return '';
 if(typeof password!=='string'||!password.length)return 'Enter your password.';
 if(action==='signup'&&!cleanName(name))return 'Enter a display name.';
 if(action==='signup'&&avatar&&!validAvatar(avatar))return 'Choose an available avatar.';
 if(action==='signup'&&(password.length<10||new TextEncoder().encode(password).length>72))return 'Choose a password with at least 10 characters and no more than 72 UTF-8 bytes.';
 if(password.length>512)return 'Password is too long.';
 return '';
}
function authMessage(action,err){
 if(err?.status===429||['over_request_rate_limit','over_email_send_rate_limit'].includes(err?.code))return 'Too many attempts. Wait before trying again.';
 if(err?.code==='email_not_confirmed')return 'Check your inbox and confirm your email before signing in. You can request a new confirmation email.';
 if(action==='signup'&&(err?.code==='weak_password'||err?.code==='password_strength'))return 'Choose a longer, harder-to-guess password.';
 if(action==='signin'&&(err?.status===400||err?.status===401||err?.code==='invalid_credentials'))return 'Could not sign in with that email and password.';
 if(action==='signup'||action==='resend')return 'Could not complete the email request. Check the address and try again later.';
 return 'Could not sign in right now. Try again later.';
}
export function validConfig(c){return obj(c)&&/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(c.url)&&/^sb_publishable_[A-Za-z0-9_-]{15,256}$/.test(c.key);}
function cleanKeys(value,depth=0){
 if(depth>16)return false;
 if(!value||typeof value!=='object')return true;
 return Object.entries(value).every(([k,v])=>!['__proto__','constructor','prototype'].includes(k)&&cleanKeys(v,depth+1));
}
function goodRow(r){return obj(r)&&strList(r.watchDates)&&typeof r.review==='string'&&typeof r.updatedAt==='string'&&
 ['watched','watchlist','hidden'].every(k=>typeof r[k]==='boolean')&&Number.isInteger(r.revision)&&r.revision>0&&
 (r.rating===null||Number.isFinite(r.rating)&&r.rating>=.5&&r.rating<=5&&Number.isInteger(r.rating*2));}
export function validDocument(s){
 if(!obj(s)||s.version!==1||!obj(s.profile)||!obj(s.library)||!Array.isArray(s.imports))return false;
 const p=s.profile; if(typeof p.name!=='string'||typeof p.region!=='string'||!['genres','traits','languages','avoid','favorites'].every(k=>strList(p[k])))return false;
 if(!p.favorites.every(safeId)||p.avatar!==undefined&&p.avatar!==null&&p.avatar!==''&&!validAvatar(p.avatar))return false;
 if(!cleanKeys(s))return false;
 for(const [id,r] of Object.entries(s.library))if(!safeId(id)||!goodRow(r))return false;
 for(const b of s.imports)if(!obj(b)||!safeId(b.id)||!strList(b.keys)||!Number.isInteger(b.imported)||typeof b.at!=='string'||!obj(b.before)||!obj(b.changed)||
  !Object.entries(b.before).every(([id,r])=>safeId(id)&&(r===null||goodRow(r)))||
  !Object.entries(b.changed).every(([id,n])=>safeId(id)&&Number.isInteger(n)&&n>=1))return false;
 if(s.remoteFilms!==undefined&&(!obj(s.remoteFilms)||!Object.entries(s.remoteFilms).every(([id,f])=>/^tmdb-\d+$/.test(id)&&obj(f)&&f.id===id&&typeof f.title==='string'&&Array.isArray(f.genres))))return false;
 return true;
}
export function parseBackup(text){
 if(typeof text!=='string'||new TextEncoder().encode(text).length>4*1024*1024)throw Error('Use a Movio JSON export smaller than 4 MB.');
 let x;try{x=JSON.parse(text);}catch{throw Error('This file is not a Movio JSON export.');}
 if(!validDocument(x))throw Error('This Movio backup is malformed or its version is unsupported.');
 const {version,profile,library,imports,remoteFilms}=x;return {version,profile,library,imports,...(remoteFilms?{remoteFilms}:{})};
}
function same(a,b){
 if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
}
const meaningful=s=>!!s&&(Object.keys(s.library||{}).length||s.imports?.length||!same(s.profile,initialState().profile));
function libraryContent(s){
 if(!s)return false;
 const p={...s.profile},base={...initialState().profile};delete p.name;delete p.avatar;delete base.name;delete base.avatar;
 return !!(Object.keys(s.library||{}).length||s.imports?.length||!same(p,base));
}
// Supabase's session must outlive a tab. Only the SDK's authenticated session
// and optional user key are persistent; email-confirmation PKCE and library
// proposals remain tab-scoped. Passwords never pass through this adapter.
export function splitAuthStorage(persistent,tab,key){
 const target=k=>k===key||k===key+'-user'?persistent:tab;
 return {getItem:k=>target(k).getItem(k),setItem:(k,v)=>target(k).setItem(k,v),removeItem:k=>target(k).removeItem(k)};
}
function usableStorage(store){
 if(!store)return false;
 try{const probe='movio.auth.storage-probe';store.setItem(probe,'1');store.removeItem(probe);return true;}catch{return false;}
}
function storedSession(raw){
 try{const v=JSON.parse(raw||'null');return v&&typeof v.access_token==='string'&&v.access_token&&typeof v.refresh_token==='string'&&v.refresh_token&&Number.isFinite(v.expires_at)&&uuid(v.user?.id)?v:null;}
 catch{return null;}
}
function migrateLegacySession(persistent,tab,prefix,key,legacyKey){
 const marker=prefix+'session-v2-migrated';
 // Once per origin/project. The marker prevents an old tab from resurrecting
 // the pre-upgrade session after the user explicitly signed out.
 if(!persistent.getItem(marker)){
  if(!persistent.getItem(key)){
   const v=storedSession(tab.getItem(legacyKey));
   if(v)persistent.setItem(key,JSON.stringify({access_token:v.access_token,refresh_token:v.refresh_token,expires_at:v.expires_at,
      expires_in:Number.isFinite(v.expires_in)?v.expires_in:0,token_type:'bearer',user:{id:v.user.id}}));
  }
  persistent.setItem(marker,'1');
 }
 // An email confirmation already underway keeps its verifier in its original
 // tab. Do not put the verifier in persistent storage or reuse it in another tab.
 const oldVerifier=tab.getItem(legacyKey+'-code-verifier');
 if(oldVerifier&&tab.getItem(prefix+'started')&&!tab.getItem(key+'-code-verifier'))tab.setItem(key+'-code-verifier',oldVerifier);
 for(const k of [legacyKey,legacyKey+'-user',legacyKey+'-code-verifier'])tab.removeItem(k);
}
function terminalAuthError(err){
 return !!err&&([400,401,403,422].includes(err.status)||['refresh_token_not_found','refresh_token_already_used','session_not_found','bad_jwt'].includes(err.code)||err.name==='AuthSessionMissingError');
}
export class AccountSync {
 constructor({loadGuest,applyState,onStatus=()=>{},fetcher=(...args)=>globalThis.fetch(...args),storage,authStorage,now=stamp,authFactory,confirmAction,locationObj,historyObj}){
  Object.assign(this,{loadGuest,applyState,onStatus,fetcher,storage,authStorage,now,authFactory,confirmAction,locationObj,historyObj});
  this.enabled=false;this.phase='guest';this.authBusy=false;this.authMode='signin';this.emailInput='';this.nameInput='';this.avatarInput='';this.account=null;this.rev=0;this.dirty=false;this.seq=0;this.epoch=0;this.busy=false;this.message='';this.doc=null;
 }
 emit(){this.onStatus();}
 get accountMode(){return !!this.account&&this.doc!==null;}
 isLive(e,u){return this.epoch===e&&this.account?.id===u;}
 async setup(c){
  if(!validConfig(c)||this.enabled)return;
  this.c=c;this.storage=this.storage||window.sessionStorage;
  this.loc=this.locationObj||window.location;this.hist=this.historyObj||window.history;
  this.confirmAction=this.confirmAction||window.confirm.bind(window);
  if(c.redirectOrigin && c.redirectOrigin!==new URL(this.loc.href).origin){
   // Email confirmation PKCE verifier is origin-bound. Never redirect across origins with it.
   this.message='Sign-in is available on the configured Movio address.';this.canonicalMismatch=true;this.enabled=true;this.emit();return;
  }
  const prefix='movio.auth.'+new URL(c.url).hostname.split('.')[0]+'.';
  this.prefix=prefix;
  let tab=this.storage.getItem(prefix+'tab');
  if(!tab){tab=crypto.randomUUID();this.storage.setItem(prefix+'tab',tab);}
  const key=prefix+'session-v2';this.sessionKey=key;
  let durable=this.authStorage;
  if(!durable&&typeof window!=='undefined'){try{durable=window.localStorage;}catch{/* browser disabled storage */}}
  if(!durable&&typeof window==='undefined')durable=this.storage;
  this.persistentSession=usableStorage(durable);
  let persistent=this.persistentSession?durable:this.storage;
  try{migrateLegacySession(persistent,this.storage,prefix,key,prefix+tab);}
  catch(err){
   // A quota or storage restriction must not strand a previously valid tab session.
   if(persistent===this.storage)throw err;
   this.persistentSession=false;persistent=this.storage;migrateLegacySession(persistent,this.storage,prefix,key,prefix+tab);
  }
  this.authStorage=persistent;
  const factory=this.authFactory||(await import('./auth-client.mjs')).createAuth;
  this.auth=factory(c,splitAuthStorage(persistent,this.storage,key),key);this.enabled=true;
  const url=new URL(this.loc.href),code=url.searchParams.get('code'),fragment=new URLSearchParams(url.hash.slice(1));
  const authFragment=['error','error_description','access_token','refresh_token'].some(k=>fragment.has(k));
  const failed=authFragment||url.searchParams.has('error')||url.searchParams.has('error_description');
  if(code||failed){
   this.didReceiveCallback=true;
   for(const k of ['code','error','error_description','error_code'])url.searchParams.delete(k);
   if(authFragment)url.hash='';this.hist.replaceState(null,'',url.pathname+url.search+url.hash);
   const started=Number(this.storage.getItem(prefix+'started'));this.storage.removeItem(prefix+'started');
   if(failed||!started||this.now()<started||this.now()-started>24*60*60*1000){this.message='If you just confirmed your email, sign in with your password. This tab cannot complete the confirmation automatically.';}
   else {const {error:err}=await this.auth.exchangeCodeForSession(code);if(err)this.message='Confirmation could not be completed in this tab. If you have verified your email, sign in with your password.';}
  }
  const reconcile=()=>{clearTimeout(this.authReconcileTimer);this.authReconcileTimer=setTimeout(()=>this.resume().catch(()=>{}),0);};
  this.auth.onAuthStateChange((event)=>{
   // The SDK coordinates refresh and broadcasts on the shared storage key.
   // Do not trust the broadcast user payload or call the SDK inside its callback.
   if(['SIGNED_OUT','SIGNED_IN','TOKEN_REFRESHED','USER_UPDATED'].includes(event))reconcile();
  });
  if(typeof window!=='undefined'){
   // Also reconcile if another tab cleared/rotated the session but BroadcastChannel
   // was unavailable, and retry a transient failure when the network returns.
   window.addEventListener('storage',e=>{if(e.storageArea===persistent&&(e.key===key||e.key===null))reconcile();});
   window.addEventListener('online',reconcile);
   document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')reconcile();});
  }
  await this.resume();this.emit();
 }
 setAuthMode(mode){
  if(this.authBusy||this.account||this.canonicalMismatch)return;
  this.authMode=mode==='signup'?'signup':'signin';this.message='';this.emit();
 }
 async credentials(action,email,password='',identity={}){
  if(!this.enabled||this.canonicalMismatch||this.account||this.busy||this.authBusy||!['signup','signin','resend'].includes(action))return;
  email=String(email||'').trim();this.emailInput=email.slice(0,254);
  if(action==='signup'){this.nameInput=cleanName(identity.name);this.avatarInput=String(identity.avatar||'');}
  const validation=validateCredentials(action,email,password,{name:this.nameInput,avatar:this.avatarInput});if(validation){this.message=validation;this.emit();return;}
  this.authBusy=true;this.message='';this.emit();
  const redirect=new URL('./',this.loc.href);redirect.search='';redirect.hash='';
  try{
   if(action==='signup'||action==='resend')this.storage.setItem(this.prefix+'started',String(this.now()));
   let result;
   if(action==='signup')result=await this.auth.signUp({email,password,options:{emailRedirectTo:redirect.href,
      data:{movio_display_name:this.nameInput,...(this.avatarInput?{movio_avatar:this.avatarInput}:{})}}});
   else if(action==='resend')result=await this.auth.resend({type:'signup',email,options:{emailRedirectTo:redirect.href}});
   else result=await this.auth.signInWithPassword({email,password});
   // Never persist a password or display provider responses, which can contain private data.
   if(result.error){
    if(action!=='signin')this.storage.removeItem(this.prefix+'started');
    this.message=authMessage(action,result.error);if(result.error?.code==='email_not_confirmed')this.authMode='confirm';return;
   }
   if(action==='resend'||action==='signup'&&!result.data?.session){
    this.authMode='confirm';this.message=action==='signup'?'If confirmation is needed, we sent a confirmation email. Check your inbox and follow the link before signing in.':'If this address needs confirmation, check your inbox for a new email.';return;
   }
   await this.resume();
  }catch{this.message=authMessage(action,null);}
  finally{this.authBusy=false;this.emit();}
 }
 async resume(){
  const run=(this.resumeRun||0)+1;this.resumeRun=run;
  const {data:{session},error:err}=await this.auth.getSession();
  if(this.resumeRun!==run)return;
  if(err){
   if(terminalAuthError(err)&&this.account)this.toGuest();
   this.message=terminalAuthError(err)?'Your session expired. Please sign in again.':'Could not check your account session. Try again when connected.';this.emit();return;
  }
  if(!session){if(this.account)this.toGuest();return;}
  // Another tab may sign in to a different account: remove this tab’s old
  // visible library immediately, before waiting for server verification.
  if(this.account&&this.account.id!==session.user?.id)this.toGuest();
  if(this.account?.id===session.user?.id&&this.accountMode)return;
  // Supabase Auth /user verifies the token. RLS remains the actual authorization boundary.
  const verified=await this.auth.getUser(session.access_token);
  if(this.resumeRun!==run)return;
  if(!verified.error&&uuid(verified.data?.user?.id)&&verified.data.user.id===session.user?.id&&!verified.data.user.email_confirmed_at){
   await this.auth.signOut({scope:'local'});if(this.account)this.toGuest();this.message='Confirm your email before signing in.';this.emit();return;
  }
  if(verified.error||!uuid(verified.data?.user?.id)||verified.data.user.id!==session.user?.id){
   if(this.account)this.toGuest();this.message='Account verification is unavailable. Guest data has not been uploaded.';this.emit();return;
  }
  if(this.account?.id!==verified.data.user.id){if(this.account)this.toGuest();this.account={id:verified.data.user.id,email:verified.data.user.email||'',...identityFromUser(verified.data.user)};this.epoch++;}
  await this.load();
 }
 toGuest(){
  this.epoch++;clearTimeout(this.timer);this.account=null;this.doc=null;this.rev=0;this.dirty=false;this.busy=false;this.phase='guest';this.authMode='signin';this.emailInput='';this.nameInput='';this.avatarInput='';this.message='';
  this.applyState(clone(this.loadGuest()),'guest');this.emit();
 }
 key(){return this.prefix+'draft.'+this.account.id;}
 saveDraft(){
  // Each tab owns its pending proposal: another device or tab cannot overwrite it locally.
  try{this.storage.setItem(this.key(),JSON.stringify({revision:this.rev,doc:this.doc}));return true;}catch{return false;}
 }
 clearDraft(){try{this.storage.removeItem(this.key());}catch{/* existing remote data unaffected */}}
 async api(path,opts={}){
  const uid=this.account?.id;if(!uid)throw error('Sign-in required');
  const {data:{session},error:sessionError}=await this.auth.getSession();
  if(sessionError||!session||session.user?.id!==uid||this.account?.id!==uid)throw error('Session changed');
  const response=await this.fetcher(this.c.url+'/rest/v1/'+path,{...opts,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
   headers:{apikey:this.c.key,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'}});
  if(!response.ok){
   const err=error('Cloud request failed');
   // Only a missing normalized RPC allows the compatibility read. A network,
   // authorization or database failure must remain visible rather than masked.
   if(response.status===404){try{err.normalizedRPCMissing=(await response.json())?.code==='PGRST202';}catch{/* not a missing-RPC response */}}
   throw err;
  }
  return response.json();
 }
 async read(){
  const uid=this.account.id;
  let rows;
  try{rows=await this.api('rpc/movio_read_library',{method:'POST',body:'{}'});}
  catch(err){
   if(!err?.normalizedRPCMissing)throw err;
   rows=await this.api('movio_libraries?select=revision,document&user_id=eq.'+encodeURIComponent(uid)+'&limit=1');
  }
  if(!Array.isArray(rows)||rows.length>1)throw error('Unexpected cloud result');
  if(!rows.length)return {revision:0,document:initialState()};
  const r=rows[0];if(!Number.isSafeInteger(r.revision)||r.revision<1||!validDocument(r.document))throw error('Unsupported cloud data');
  return r;
 }
 async load({discard=false}={}){
  if(this.busy||!this.account)return;
  const e=this.epoch,u=this.account.id,before=this.seq;this.busy=true;this.phase='loading';this.emit();
  try{
   const remote=await this.read();if(!this.isLive(e,u))return;
   const stored=this.storage.getItem(this.key());const draft=(discard&&before===this.seq)||!stored?null:JSON.parse(stored);
   if(draft&&(!validDocument(draft.doc)||!Number.isSafeInteger(draft.revision)||draft.revision<0))throw error('Unsupported local draft');
   if(draft&&(!same(draft.doc,remote.document)||draft.revision===remote.revision)){
    this.rev=draft.revision;this.doc=draft.doc;this.dirty=true;this.phase=this.rev===remote.revision?'pending':'conflict';
   }else{this.rev=remote.revision;this.doc=remote.document;this.dirty=false;this.clearDraft();this.phase='synced';}
   this.message='';
   if(!draft&&this.rev===0&&this.account&&(this.account.name||this.account.avatar)){
    const seeded=clone(this.doc);
    if(this.account.name)seeded.profile.name=this.account.name;
    if(this.account.avatar)seeded.profile.avatar=this.account.avatar;
    // The account row remains owner-bound; user_metadata is presentation only.
    // A CAS protects even this first-write identity seed against concurrent logins.
    this.record(seeded);
   }
   this.applyState(clone(this.doc),'account');this.emit();
  }catch{if(this.isLive(e,u)){this.phase='error';this.message='Could not load your account copy. Your data was not overwritten.';this.emit();}}
  finally{if(this.isLive(e,u)){this.busy=false;this.emit();if(this.phase==='pending')this.queue();}}
 }
 record(next){
  if(!this.accountMode)return false;
  if(!validDocument(next))throw error('Unsupported library data. Export your data before continuing.');
  const old=this.doc;this.doc=clone(next);
  if(!this.saveDraft()){this.doc=old;this.message='Tab storage is full. Export a copy before closing.';this.emit();return false;}
  this.seq++;this.dirty=true;const durable=true;
  if(this.phase!=='conflict')this.phase='pending';
  this.message=durable?'':'Browser storage is full. Keep this tab open and export a copy.';
  this.emit();if(this.phase!=='conflict')this.queue();return durable;
 }
 queue(){clearTimeout(this.timer);this.timer=setTimeout(()=>this.flush(),180);}
 async flush(){
  if(!this.dirty||this.busy||!this.accountMode||this.phase==='conflict')return;
  const e=this.epoch,u=this.account.id,s=this.seq,rev=this.rev,doc=clone(this.doc);
  this.busy=true;this.phase='saving';this.emit();
  try{
   const n=await this.api('rpc/movio_save_library',{method:'POST',body:JSON.stringify({expected_revision:rev,new_document:doc})});
   if(!this.isLive(e,u))return;
   if(n===0){this.phase='conflict';this.message='Another device saved changes. Your edits are still in this tab.';return;}
   if(!Number.isSafeInteger(n)||n!==rev+1)throw error('Unexpected revision');
   this.rev=n;this.dirty=s!==this.seq;
   if(this.dirty){this.saveDraft();this.phase='pending';}else{this.clearDraft();this.phase='synced';this.message='';}
  }catch{if(this.isLive(e,u)){this.phase='error';this.message='Cloud save failed. Keep this tab open and retry or export.';}}
  finally{if(this.isLive(e,u)){this.busy=false;this.emit();if(this.phase==='pending')this.queue();}}
 }
 async refresh(){if(this.dirty||this.busy)return;await this.load();}
 canCopyGuest(){return !!(this.accountMode&&!this.dirty&&!libraryContent(this.doc)&&meaningful(this.loadGuest()));}
 async copyGuest(){
  if(this.busy||!this.canCopyGuest())return;
  const guest=this.loadGuest();if(!validDocument(guest)||!meaningful(guest))return;
  if(!this.confirmAction('Copy your guest library, including private diary notes, ratings, preferences and import history, to your signed-in Supabase account? The guest copy stays on this device.'))return;
  // Identity belongs to the signed-in account, not the old guest browser.
  const next=clone(guest);const p=this.doc.profile;next.profile.name=cleanName(p.name)||cleanName(this.account.name)||cleanName(next.profile.name);
  if(validAvatar(p.avatar))next.profile.avatar=p.avatar;
  else if(validAvatar(this.account.avatar))next.profile.avatar=this.account.avatar;
  if(!this.record(next))return;this.applyState(clone(next),'account');await this.flush();
 }
 async resolve(which){
  if(!this.accountMode||this.phase!=='conflict'||this.busy)return;
  if(which==='cloud'){
   if(this.confirmAction('Replace this tab’s unsynced edits with the cloud copy? Export this tab’s data first if you want to keep both.'))await this.load({discard:true});
  }else if(which==='tab'){
   if(!this.confirmAction('Replace the latest cloud library with this tab’s entire library? Changes saved on another device may be lost.'))return;
   const e=this.epoch,u=this.account.id;this.busy=true;this.emit();
   try{const row=await this.read();if(!this.isLive(e,u))return;this.rev=row.revision;this.saveDraft();this.phase='pending';this.message='';}
   catch{if(this.isLive(e,u))this.message='Could not check the latest revision. No cloud data was replaced.';}
   finally{if(this.isLive(e,u)){this.busy=false;this.emit();if(this.phase==='pending')await this.flush();}}
  }
 }
 async logout(){
  if(!this.account||this.busy)return;
  if(this.dirty&&!this.confirmAction('Sign out and discard unsynced edits from this tab? Cancel and export them first to keep a copy.'))return;
  const e=this.epoch,u=this.account.id,draftKey=this.key();this.busy=true;clearTimeout(this.timer);this.emit();
  try{
   const result=await this.auth.signOut({scope:'local'});if(result.error)throw result.error;
   // Official signOut removes the persisted session and broadcasts to every
   // tab sharing it. Only discard the explicitly signed-out account's draft.
   try{this.storage.removeItem(draftKey);}catch{/* remote library unaffected */}
   if(this.isLive(e,u))this.toGuest();
  }catch{if(this.isLive(e,u)){this.message='Sign-out could not finish. Please try again.';}}
  finally{if(this.isLive(e,u)){this.busy=false;this.emit();}}
 }
}
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(t,a,off=false)=>'<button type="button" class="secondary" data-movio-account="'+a+'" '+(off?'disabled':'')+'>'+t+'</button>';
function avatarOptions(m,disabledAttr){
 return '<fieldset class="auth-avatar-pickers"><legend>Avatar <span class="muted">(optional)</span></legend><div class="auth-avatar-grid">'+
 [''].concat(AVATARS.filter(id=>id!=='orbit')).map(id=>'<label class="auth-avatar-option"><input type="radio" name="avatar" value="'+h(id)+'"'+(id===m.avatarInput?' checked':'')+disabledAttr+' aria-label="'+h(id||'Use default avatar')+'"><span class="auth-avatar-circle">'+avatarGraphic(id||'orbit')+'</span><small>'+h(id||'Default')+'</small></label>').join('')+'</div></fieldset>';
}
export function mountAccount(el,m,{screen=false}={}){
 if(!el)return;if(!m.enabled){el.replaceChildren();return;}
 const signed=!!m.account,disabled=m.busy||m.authBusy,register=m.authMode==='signup',checkInbox=m.authMode==='confirm';
 const statuses={synced:'Up to date',pending:'Changes queued',saving:'Saving…',conflict:'Sync paused: conflicting edits',loading:'Loading account…',error:'Sync unavailable'};
 const disabledAttr=disabled||m.canonicalMismatch?' disabled':'';
 const persistenceNotice=m.persistentSession===false?'<p class="footnote" role="status">This browser blocks persistent sign-in. You may need to sign in again when you close it.</p>':'';

 if(!signed&&!screen){
  el.innerHTML='<section class="panel privacy auth-entry"><h3>Sync across devices</h3><p class="muted">Keep a private movie library across your devices. Guest data is never uploaded automatically.</p><button type="button" class="primary full" data-action="auth-screen"'+disabledAttr+'>Sign in or create an account</button>'+persistenceNotice+(m.message?'<p role="status">'+h(m.message)+'</p>':'')+'</section>';return;
 }
 if(!signed){
  const email='<label>Email<input id="account-email" name="email" type="email" autocomplete="username" autocapitalize="none" maxlength="254" required value="'+h(m.emailInput||'')+'"'+disabledAttr+'></label>';
  const action=register?'signup':'signin';
  const submitText=m.authBusy?'Please wait…':register?'Create account':'Sign in';
  const form='<form id="movio-auth-form" class="stack auth-form" method="post">'+
   (register?'<label>Display name<input id="account-name" name="name" type="text" autocomplete="nickname" maxlength="40" required value="'+h(m.nameInput||'')+'"'+disabledAttr+'></label>':'')+
   email+'<label>Password<input id="account-password" name="password" type="password" autocomplete="'+(register?'new-password':'current-password')+'" maxlength="512" required'+disabledAttr+'></label>'+
   (register?'<p class="footnote">Use at least 10 characters. A unique passphrase works well.</p>'+avatarOptions(m,disabledAttr):'')+
   '<button type="submit" name="auth" value="'+action+'" class="primary full"'+disabledAttr+'>'+submitText+'</button>'+
   btn(register?'Already have an account? Sign in':'Create an account',register?'mode-signin':'mode-signup',disabled||m.canonicalMismatch)+
   (!register?'<button type="submit" name="auth" value="resend" class="text-button" formnovalidate'+disabledAttr+'>Resend confirmation email</button>':'')+'</form>';
  const confirmForm='<form id="movio-auth-form" class="stack auth-form" method="post">'+email+'<button type="submit" name="auth" value="resend" class="secondary full"'+disabledAttr+'>Resend confirmation email</button>'+btn('Sign in after confirming','mode-signin',disabled||m.canonicalMismatch)+'</form>';
  el.innerHTML='<section class="auth-screen"><p class="auth-kicker">MOVIO ACCOUNT</p><h2 class="auth-title">'+(checkInbox?'Check your inbox':register?'Create your account':'Welcome back')+'</h2><p class="auth-lead">'+(checkInbox?'Confirm your email first. Then return here and sign in.':register?'Build a film diary that follows you to every screen.':'Sign in to pick up where you left off.')+'</p><div class="auth-card">'+
   (checkInbox?'<div class="auth-inbox" role="status"><strong>Check your inbox</strong><p>'+h(m.message||'Open the confirmation link from Supabase, then sign in with your email and password.')+'</p></div>'+confirmForm:form+(m.message?'<p class="auth-inbox" role="status">'+h(m.message)+'</p>':''))+'</div>'+persistenceNotice+'<p class="footnote">Your guest library stays on this device until you explicitly copy it to your account.</p></section>';return;
 }
 el.innerHTML='<section class="panel privacy"><h3>Your account</h3><p class="muted">'+h(m.account.email||'Signed in')+' · '+h(statuses[m.phase]||'')+'</p><div class="stack">'+
 (m.phase==='conflict'?btn('Use cloud copy','cloud',disabled)+btn('Use this tab’s copy','tab',disabled):m.phase==='error'?btn('Retry sync','retry',disabled):m.accountMode?btn('Refresh from cloud','refresh',disabled||m.dirty):'')+
 (m.canCopyGuest()?btn('Copy guest library to empty account','guest',disabled):'')+btn('Sign out','logout',disabled)+
 '</div>'+persistenceNotice+(m.message?'<p role="status">'+h(m.message)+'</p>':'')+'</section>';
}
export async function accountAction(m,a){
 if(a==='mode-signup'||a==='mode-signin')return m.setAuthMode(a.slice(5));
 if(a==='logout')return m.logout();if(a==='guest')return m.copyGuest();
 if(a==='refresh')return m.refresh();if(a==='retry')return m.dirty?m.flush():m.load();if(a==='tab'||a==='cloud')return m.resolve(a);
}
export async function accountSubmit(m,form,action){
 const email=form.elements.namedItem('email').value;
 const input=form.elements.namedItem('password'),password=action==='resend'?'':input?.value||'';
 if(input)input.value=''; // The plaintext stays only in this short-lived function call.
 const identity={name:form.elements.namedItem('name')?.value||'',avatar:form.elements.namedItem('avatar')?.value||''};
 return m.credentials(action,email,password,identity);
}
