// Embedded PostgreSQL + pgcrypto. No live database, account, secret or posts.
import {PGlite} from '../tools/auth-client/node_modules/@electric-sql/pglite/dist/index.js';
import {pgcrypto} from '../tools/auth-client/node_modules/@electric-sql/pglite/dist/contrib/pgcrypto.js';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const db=new PGlite({extensions:{pgcrypto}});
const A='10000000-0000-4000-8000-000000000001',B='20000000-0000-4000-8000-000000000002',C='30000000-0000-4000-8000-000000000003';
const key=Buffer.alloc(32,0xab); // inert fixture secret
const proof=(id,expires=Math.floor(Date.now()/1000)+1800)=>'v1.'+expires+'.'+crypto.createHmac('sha256',key).update('movio-community-film:v1:'+id+':'+expires).digest('hex');
const rows=async(s,p)=> (await db.query(s,p)).rows;
const val=async(s,p)=>Object.values((await rows(s,p))[0])[0];
const set=async(role,uid,claimRole=role,anon=false)=>{
 await db.exec('reset role;set role '+role);
 await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false),set_config('request.jwt.claims',$3,false)",[uid,claimRole,JSON.stringify({is_anonymous:anon})]);
};
const readSql=f=>readFile(new URL('../supabase/migrations/'+f,import.meta.url),'utf8');
const migrations=['20261226_movio_library.sql','20261227_movio_normalized.sql','20261228_movio_community.sql','20261229_movio_film_likes.sql'];
const rpc=(n,args=[])=>val('select public.movio_community_'+n+'('+args.map((_,i)=>'$'+(i+1)).join(',')+')',args);
const status=async(id)=>(await rows('select * from public.movio_community_film_likes($1)',[id]))[0];
const react=async(id,p,w)=>(await rows('select * from public.movio_community_film_like($1,$2,$3)',[id,p,w]))[0];
const s=(like_count,liked)=>({like_count,liked});
const profile=a=>rpc('profile',[a,null]);

try{
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth; create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;
 create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 grant usage on schema auth to authenticated,anon;`);
 await db.query('insert into auth.users values($1),($2),($3)',[A,B,C]);
 for(const f of migrations.slice(0,3))await db.exec(await readSql(f));
 const privateDoc={version:1,profile:{name:'Internal profile',region:'IN',genres:[],traits:[],languages:[],avoid:[],favorites:[]},library:{'tmdb-451':{watched:true,watchlist:true,hidden:false,rating:5,watchDates:['2026-12-26'],review:'PRIVATE fixture note',revision:1,updatedAt:'2026-12-26T12:34:56Z'}},imports:[]};
 await set('authenticated',A);assert.equal(await val('select public.movio_save_library(0,$1::jsonb)',[JSON.stringify(privateDoc)]),1);
 await profile('Fixture A');await set('authenticated',B);await profile('Fixture B');
 await db.exec('reset role');
 const old=await rows('select * from public.movio_libraries');
 const before=await rows('select * from movio_private.community_members order by user_id');
 await db.exec(await readSql(migrations[3]));
 assert.deepEqual(await rows('select * from public.movio_libraries'),old);
 assert.deepEqual(await rows('select * from movio_private.community_members order by user_id'),before);
 assert.equal(await val('select count(*) from movio_private.community_film_likes'),0);

 await set('authenticated',C);assert.deepEqual(await status(451),s(0,false));await assert.rejects(()=>react(451,proof(451),true),/opt-in required/);
 assert.deepEqual(await react(451,null,false),s(0,false)); // no ghost film
 await set('authenticated',A);assert.deepEqual(await status(451),s(0,false));
 await assert.rejects(()=>react(451,proof(451),true),/verification unavailable/);
 await db.exec('reset role');await db.query('insert into movio_private.community_film_secret values(true,$1)',[key]);
 await set('authenticated',A);
 const expired=proof(451,Math.floor(Date.now()/1000)-10),tampered=proof(451).replace(/.$/,x=>x==='0'?'1':'0');
 for(const bad of [null,'x',proof(452),expired,tampered,proof(451,Math.floor(Date.now()/1000)+7200)])
  await assert.rejects(()=>react(451,bad,true));
 await assert.rejects(()=>react(0,null,true));await assert.rejects(()=>react(-1,null,false));await assert.rejects(()=>react(2147483648,null,false));await assert.rejects(()=>status(null));await assert.rejects(()=>react(451,proof(451),null));
 // First real fixture like registers the verified canonical ID. Return reflects
 // same statement's write, no client-side count fabrication or stale snapshot.
 assert.deepEqual(await react(451,proof(451),true),s(1,true));
 assert.deepEqual(await react(451,null,true),s(1,true)); // idempotent retries
 assert.deepEqual(await status(451),s(1,true));
 assert.deepEqual(await status(452),s(0,false));
 assert.deepEqual(await react(452,null,false),s(0,false));
 await db.exec('reset role');assert.equal(await val('select count(*) from movio_private.community_films'),1);assert.equal(await val('select count(*) from movio_private.community_film_likes'),1);
 console.log('PASS additive migration, explicit opt-in, proof secret/identity/expiry/tampering, valid film bounds, same-statement status and idempotent like');

 await set('authenticated',B);assert.deepEqual(await status(451),s(1,false));
 assert.deepEqual(await react(451,null,false),s(1,false)); // cannot remove A
 assert.deepEqual(await react(451,null,true),s(2,true));
 const otherComment=await rpc('comment_add',[451,null,'Synthetic comment',false,null]);
 assert.equal(await rpc('like',[otherComment,true]),true);
 assert.equal(await rpc('rate',[451,null,3.5]),true);
 for(const r of await rows('select * from public.movio_community_film_likes($1)',[451]))assert.deepEqual(Object.keys(r).sort(),['like_count','liked']);
 await set('authenticated',A);assert.deepEqual(await status(451),s(2,true));
 assert.equal(Number(await val('select rating from public.movio_ratings')),5);
 assert.equal(await val('select note from public.movio_diary_notes'),'PRIVATE fixture note');
 assert.deepEqual(await react(451,null,false),s(1,false));
 assert.deepEqual(await react(451,null,false),s(1,false));
 await set('authenticated',B);assert.deepEqual(await status(451),s(1,true));
 assert.equal(await val('select like_count from public.movio_community_comments($1,null,null,20)',[451]),1);
 assert.equal(Number(await val('select own_rating from public.movio_community_summary($1)',[451])),3.5);
 // Raw relation and privileged helpers cannot be spoofed/lifted.
 for(const q of ['select * from movio_private.community_film_likes','delete from movio_private.community_film_likes','update movio_private.community_film_likes set user_id=user_id',
 "insert into movio_private.community_film_likes(movie_id,user_id) values(451,'"+A+"')"])
  await assert.rejects(()=>db.exec(q));
 await assert.rejects(()=>db.query('select movio_private.community_verify_film($1,$2)',[452,proof(452)]));
 console.log('PASS cross-account and cross-film isolation, raw relation denial, no leak or mutation of comment likes, shared ratings, private diary/ratings');

 // Opt-out hides all public likes; re-opt-in restores unless explicitly removed.
 await rpc('opt_out');assert.deepEqual(await status(451),s(0,false));await assert.rejects(()=>react(451,null,true),/opt-in required/);
 await set('authenticated',A);assert.deepEqual(await status(451),s(0,false));await set('authenticated',B);
 await profile('Fixture B');assert.deepEqual(await status(451),s(1,true));
 await rpc('opt_out');assert.deepEqual(await react(451,null,false),s(0,false));
 await profile('Fixture B');assert.deepEqual(await status(451),s(0,false));
 // Like budget per user; withdrawal is allowed even after this budget.
 await set('authenticated',A);
 await db.exec('reset role');await db.query("update movio_private.community_limits set window_start=clock_timestamp(),count=90 where user_id=$1 and action='film_like'",[A]);
 await set('authenticated',A);await assert.rejects(()=>react(451,null,true),/Too many community requests/);assert.deepEqual(await status(451),s(0,false));
 await db.exec('reset role');await db.query("update movio_private.community_limits set window_start=clock_timestamp()-interval '2 minutes' where user_id=$1 and action='film_like'",[A]);
 await set('authenticated',A);assert.deepEqual(await react(451,null,true),s(1,true));
 await db.exec('reset role');await db.query("update movio_private.community_limits set count=90 where user_id=$1 and action='film_like'",[A]);
 await set('authenticated',A);assert.deepEqual(await react(451,null,false),s(0,false));
 await set('authenticated',B);assert.deepEqual(await react(451,null,true),s(1,true)); // own quota, A's doesn't affect B
 await db.exec('reset role');
 assert.deepEqual(await rows('select * from public.movio_libraries'),old);
 assert.deepEqual(await rows('select relrowsecurity from pg_class where oid=\'movio_private.community_film_likes\'::regclass'),[{relrowsecurity:true}]);
 // Privileged account-delete fixture: only B's like is cascaded.
 await db.query('delete from auth.users where id=$1',[B]);assert.equal(await val('select count(*) from movio_private.community_film_likes'),0);
 await set('authenticated',B);await assert.rejects(()=>status(451),/Sign in required/);await assert.rejects(()=>react(451,null,true));
 await set('authenticated',A);assert.deepEqual(await status(451),s(0,false));
 console.log('PASS opt-out visibility, re-opt-in, unlike after opt-out/quota, per-account fixed-window budget and cascading account deletion');

 // Explicitly deny all anonymous paths, including anonymous-auth sessions and
 // spoofed role claims, plus service_role raw/execute access.
 for(const [role,uid,claim,anonymous] of [['anon',A,'anon',false],['service_role',A,'service_role',false],['authenticated','','authenticated',false],['authenticated',A,'anon',false],['authenticated',A,'authenticated',true]]){
  await set(role,uid,claim,anonymous);await assert.rejects(()=>status(451));await assert.rejects(()=>react(451,null,true));await assert.rejects(()=>react(451,null,false));await assert.rejects(()=>db.exec('select * from movio_private.community_film_likes'));
 }
 console.log('PASS anonymous, anonymous-auth, missing identity, spoofed role and service-role denial');
} finally {await db.close();}
