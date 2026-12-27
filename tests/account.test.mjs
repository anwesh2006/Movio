import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../public/engine.mjs';
import {AccountSync,validConfig} from '../public/account.mjs';
const userA={id:'10000000-0000-4000-8000-000000000001',email:'a@example.invalid',email_confirmed_at:'2026-01-01T00:00:00Z'},userB={id:'20000000-0000-4000-8000-000000000002',email:'b@example.invalid',email_confirmed_at:'2026-01-01T00:00:00Z'};
const conf={url:'https://abcdefghijklmnopqrst.supabase.co',key:'sb_publishable_mocked_public_only'};
const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
function fakeServer(){const rows=new Map(),calls=[];let fail=false,readFailure=null;return {rows,calls,setFailure:b=>fail=b,setReadFailure:x=>readFailure=x,async fetcher(url,opts){
 const id=opts.headers.Authorization.slice(7);calls.push([id,url,opts.method||'GET']);
 if(fail)return {ok:false};if(![userA.id,userB.id].includes(id))return {ok:false};
 if(url.includes('/rpc/movio_read_library')){
  assert.equal(opts.method,'POST');assert.equal(opts.body,'{}');
  if(readFailure)return {ok:false,status:readFailure.status,json:async()=>({code:readFailure.code})};
  return {ok:true,json:async()=>rows.has(id)?[structuredClone(rows.get(id))]:[]};
 }
 if(url.includes('/rpc/movio_save_library')){let {expected_revision:r,new_document:d}=JSON.parse(opts.body);let n=0;if((rows.get(id)?.revision||0)===r){n=r+1;rows.set(id,{revision:n,document:d});}return {ok:true,json:async()=>n};}
 assert.ok(url.includes('user_id=eq.'+id));return {ok:true,json:async()=>rows.has(id)?[structuredClone(rows.get(id))]:[]};}}}
async function setup(server,u=userA,opts={}){
 let session=u?{access_token:u.id,user:u}:null,s=opts.storage||mem(),current;
 const auth={getSession:async()=>({data:{session}}),getUser:async()=>({data:{user:session?.user}}),onAuthStateChange:()=>{},signOut:async()=>{session=null;return{}},signInWithPassword:async()=>({})};
 const guest=initialState();guest.profile.name='local private note owner';
 const m=new AccountSync({loadGuest:()=>structuredClone(guest),applyState:d=>current=d,storage:s,fetcher:server.fetcher,locationObj:{href:'https://movio.example/'},historyObj:{replaceState(){}},authFactory:()=>auth,confirmAction:()=>true});
 await m.setup(conf);return {m,guest,s,current:()=>current,setUser:v=>session=v?{access_token:v.id,user:v}:null};
}
test('missing config stays offline; unsafe key rejected',async()=>{assert.ok(!validConfig({...conf,key:'sb_secret_private_example'}));assert.ok(!validConfig({...conf,url:'https://example.org'}));
 const f=fakeServer(),{m}=await setup(f,null);assert.equal(m.accountMode,false);assert.equal(f.calls.length,0);});
test('guest library copy requires deliberate approval, leaves original intact, and sign-out restores guest',async()=>{
 const f=fakeServer(),{m,guest,current}=await setup(f);assert.equal(m.doc.profile.name,'');assert.equal(f.rows.size,0);
 m.confirmAction=()=>false;await m.copyGuest();assert.equal(f.rows.size,0);
 m.confirmAction=()=>true;await m.copyGuest();assert.equal(f.rows.get(userA.id).document.profile.name,guest.profile.name);
 const next=structuredClone(m.doc);next.profile.name='signed in only';m.record(next);await m.flush();await m.logout();
 assert.equal(current().profile.name,guest.profile.name);assert.notEqual(f.rows.get(userA.id).document.profile.name,guest.profile.name);
});
test('two devices: stale edits paused, remote not overwritten, explicit conflict resolution',async()=>{
 const f=fakeServer(),{m:a}=await setup(f),{m:b}=await setup(f);const x=initialState(),y=initialState();x.profile.name='A';y.profile.name='B';
 a.record(x);await a.flush();b.record(y);await b.flush();assert.equal(b.phase,'conflict');assert.equal(f.rows.get(userA.id).document.profile.name,'A');assert.equal(b.doc.profile.name,'B');
 b.confirmAction=()=>false;await b.resolve('cloud');assert.equal(b.doc.profile.name,'B');
 b.confirmAction=()=>true;await b.resolve('tab');assert.equal(b.rev,2);assert.equal(f.rows.get(userA.id).document.profile.name,'B');
 await a.refresh();assert.equal(a.doc.profile.name,'B');
});
test('offline pending draft survives reload in same tab, account B does not inherit A edits',async()=>{
 const f=fakeServer(),s=mem(),{m:a}=await setup(f,userA,{storage:s});let d=initialState();d.profile.name='pending A';a.record(d);f.setFailure(true);await a.flush();assert.equal(a.phase,'error');clearTimeout(a.timer);
 f.setFailure(false);const {m:b}=await setup(f,userB,{storage:s});assert.equal(b.doc.profile.name,'');await b.logout();
 const {m:restored}=await setup(f,userA,{storage:s});assert.equal(restored.doc.profile.name,'pending A');await restored.flush();assert.equal(f.rows.get(userA.id).document.profile.name,'pending A');assert.equal(f.rows.has(userB.id),false);
});
test('session changed during pending save does not copy A data to new owner',async()=>{
 const f=fakeServer(),{m,setUser}=await setup(f);let d=initialState();d.profile.name='A only';m.record(d);setUser(userB);await m.flush();assert.equal(f.rows.size,0);await m.resume();assert.equal(m.account.id,userB.id);assert.equal(m.doc.profile.name,'');assert.equal(f.rows.has(userB.id),false);
});
test('backup restore validates structure, IDs, unsafe keys and byte bounds without guessing',async()=>{
 const {parseBackup}=await import('../public/account.mjs');const d=initialState();d.profile.name='Guest export';assert.deepEqual(parseBackup(JSON.stringify(d)),d);
 for(const x of ['bad JSON','{"version":2}',JSON.stringify({...d,imports:[{id:'bad'}]}),
  JSON.stringify({...d,library:{test:{review:'x'}}}),JSON.stringify({...d,remoteFilms:{'bad-id':{}}}),
  '{"version":1,"profile":{"__proto__":{}},"library":{},"imports":[]}', ' '.repeat(4*1024*1024+1)]){
  assert.throws(()=>parseBackup(x));
 }
});
test('optional exact canonical redirect allows no cross-origin login or config leak',async()=>{
 const m=new AccountSync({loadGuest:initialState,applyState(){},storage:mem(),locationObj:{href:'https://temporary.example/'},historyObj:{},confirmAction:()=>true,authFactory:()=>{throw Error('should not be reached');}});
 await m.setup({...conf,redirectOrigin:'https://saved.example'});assert.equal(m.canonicalMismatch,true);await m.credentials('signin','a@example.invalid','valid-passphrase');assert.equal(m.accountMode,false);
});

test('email/password input validation, confirmation-required and explicit-only resend',async()=>{
 const f=fakeServer(),{m}=await setup(f,null);const calls=[];
 const fn=async name=>{calls.push(name);return {data:{session:null}};};
 m.auth.signUp=async()=>fn('signup');m.auth.resend=async()=>fn('resend');
 await m.credentials('signup','invalid','long-password');await m.credentials('signup','a@example.invalid','short',{name:'Fixture Name'});
 assert.equal(calls.length,0);await m.credentials('signup','a@example.invalid','valid-passphrase',{name:'Fixture Name',avatar:'moon'});
 assert.deepEqual(calls,['signup']);assert.match(m.message,/confirm/i);assert.equal(m.accountMode,false);assert.equal(f.calls.length,0);
 await m.credentials('resend','a@example.invalid');assert.deepEqual(calls,['signup','resend']);
 m.auth.signInWithPassword=async()=>({error:{code:'email_not_confirmed',status:400,message:'secret should not echo'}});
 await m.credentials('signin','a@example.invalid','valid-passphrase');assert.match(m.message,/confirm your email/i);assert.ok(!m.message.includes('secret'));assert.equal(m.accountMode,false);
});
test('an unconfirmed session returned by provider cannot open or write account data',async()=>{
 const f=fakeServer(),{m}=await setup(f,{...userA,email_confirmed_at:undefined});assert.equal(m.accountMode,false);assert.equal(f.calls.length,0);assert.match(m.message,/confirm your email/i);
});

test('signup submits display metadata but never persists password in the application document',async()=>{
 const f=fakeServer(),{m,s}=await setup(f,null);let args;
 m.auth.signUp=async value=>{args=value;return {data:{session:null}};};
 await m.credentials('signup','a@example.invalid','valid-passphrase',{name:'',avatar:''});assert.equal(args,undefined);
 await m.credentials('signup','a@example.invalid','valid-passphrase',{name:'Alice',avatar:'https://invalid.example'});assert.equal(args,undefined);
 await m.credentials('signup','a@example.invalid','valid-passphrase',{name:' Alice ',avatar:'moon'});
 assert.deepEqual(args.options.data,{movio_display_name:'Alice',movio_avatar:'moon'});assert.equal(m.authMode,'confirm');assert.equal(m.doc,null);assert.equal(f.calls.length,0);
});
test('first confirmed signup seeds identity once, guest copy remains explicit and preserves the account name and avatar',async()=>{
 const f=fakeServer(),signed={...userA,user_metadata:{movio_display_name:'Alice',movio_avatar:'moon'}};
 const {m}=await setup(f,signed);assert.equal(m.doc.profile.name,'Alice');assert.equal(m.doc.profile.avatar,'moon');
 await m.flush();assert.equal(f.rows.get(userA.id).revision,1);assert.equal(m.canCopyGuest(),true);
 m.confirmAction=()=>false;await m.copyGuest();assert.equal(f.rows.get(userA.id).revision,1);
 m.confirmAction=()=>true;await m.copyGuest();assert.equal(f.rows.get(userA.id).revision,2);
 assert.equal(m.doc.profile.name,'Alice');assert.equal(m.doc.profile.avatar,'moon');
 const edited=structuredClone(m.doc);edited.profile.name='Edited';edited.profile.avatar='cat';m.record(edited);await m.flush();
 const {m:next}=await setup(f,signed);assert.equal(next.doc.profile.name,'Edited');assert.equal(next.doc.profile.avatar,'cat');assert.equal(next.rev,3);
});
test('display identity fallback never renders guest/email for signed-in users and rejects unsafe avatars',async()=>{
 const {displayName,profileAvatar,validDocument}=await import('../public/account.mjs');
 assert.equal(displayName({name:''},userA),'Your profile');assert.equal(displayName({name:''},null),'Guest viewer');
 assert.equal(profileAvatar({avatar:'javascript:bad'}),'orbit');
 const d=initialState();d.profile.avatar='javascript:bad';assert.equal(validDocument(d),false);d.profile.avatar='moon';assert.equal(validDocument(d),true);
});

test('new read uses normalized RPC; fallback only for missing PostgREST function',async()=>{
 const f=fakeServer(),d=initialState();d.profile.name='Fixture';
 f.rows.set(userA.id,{revision:1,document:d});
 const {m}=await setup(f);assert.equal(m.rev,1);assert.equal(m.doc.profile.name,'Fixture');
 assert.equal(f.calls.some(c=>c[1].includes('/rpc/movio_read_library')),true);
 assert.equal(f.calls.some(c=>c[1].includes('/movio_libraries?')),false);
 f.setReadFailure({status:404,code:'PGRST202'});await m.refresh();
 assert.equal(m.phase,'synced');assert.equal(f.calls.at(-1)[1].includes('/movio_libraries?'),true);
 for(const failure of [{status:401,code:'PGRST301'},{status:500,code:'XX000'},{status:404,code:'unrelated'}]){
  f.setReadFailure(failure);const start=f.calls.length;await m.refresh();
  assert.equal(m.phase,'error');assert.equal(m.doc.profile.name,'Fixture');
  assert.equal(f.calls.slice(start).some(c=>c[1].includes('/movio_libraries?')),false);
 }
});
test('stable persistent session adapter leaves PKCE and pending draft data tab-local',async()=>{
 const {splitAuthStorage}=await import('../public/account.mjs');const p=mem(),a=mem(),b=mem(),key='project-session';
 const first=splitAuthStorage(p,a,key),second=splitAuthStorage(p,b,key);
 first.setItem(key,'session');first.setItem(key+'-code-verifier','verifier');first.setItem(key+'-flow-test-code-verifier','flow-verifier');
 assert.equal(second.getItem(key),'session');assert.equal(second.getItem(key+'-code-verifier'),null);
 assert.equal(p.getItem(key+'-flow-test-code-verifier'),null);assert.equal(a.getItem(key+'-flow-test-code-verifier'),'flow-verifier');
 second.removeItem(key);assert.equal(first.getItem(key),null);
});
test('legacy same-tab session migrates once and cannot be restored after explicit logout',async()=>{
 const prefix='movio.auth.abcdefghijklmnopqrst.',p=mem(),a=mem(),b=mem();
 const fake={access_token:'fixture-access',refresh_token:'fixture-refresh',expires_at:9999999999,user:{id:userA.id},password:'not-a-real-password'};
 a.setItem(prefix+'tab','oldA');a.setItem(prefix+'oldA',JSON.stringify(fake));a.setItem(prefix+'oldA-code-verifier','fixture-verifier');a.setItem(prefix+'started','1');
 const f=fakeServer(),create=async(tab)=>{
 const m=new AccountSync({loadGuest:initialState,applyState(){},storage:tab,authStorage:p,fetcher:f.fetcher,locationObj:{href:'https://movio.example/'},historyObj:{},confirmAction:()=>true,
 authFactory:(c,store,k)=>({getSession:async()=>({data:{session:JSON.parse(store.getItem(k)||'null')}}),getUser:async()=>({data:{user:userA}}),onAuthStateChange(){},signOut:async()=>{store.removeItem(k);return {}}})});
 await m.setup(conf);return m;
 };
 const m=await create(a);assert.equal(JSON.parse(p.getItem(prefix+'session-v2')).user.id,userA.id);assert.equal(JSON.parse(p.getItem(prefix+'session-v2')).password,undefined);
 assert.equal(a.getItem(prefix+'oldA'),null);assert.equal(a.getItem(prefix+'session-v2-code-verifier'),'fixture-verifier');assert.equal(p.getItem(prefix+'session-v2-code-verifier'),null);
 await m.logout();assert.equal(p.getItem(prefix+'session-v2'),null);
 b.setItem(prefix+'tab','oldB');b.setItem(prefix+'oldB',JSON.stringify(fake));const n=await create(b);
 assert.equal(n.accountMode,false);assert.equal(p.getItem(prefix+'session-v2'),null);assert.equal(b.getItem(prefix+'oldB'),null);
});
