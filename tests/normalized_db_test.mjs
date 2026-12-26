// Real local PostgreSQL via PGlite; no real accounts, credentials or remote calls.
import {PGlite} from '../tools/auth-client/node_modules/@electric-sql/pglite/dist/index.js';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {initialState,updateLibrary} from '../public/engine.mjs';
import {validDocument} from '../public/account.mjs';
const db=new PGlite();
const A='10000000-0000-4000-8000-000000000001',B='20000000-0000-4000-8000-000000000002',C='30000000-0000-4000-8000-000000000003';
const tables=['movio_profiles','movio_recommendation_preferences','movio_favorites','movio_movie_state','movio_ratings','movio_watchlists','movio_diary','movio_diary_notes','movio_imports','movio_import_keys','movio_import_before','movio_import_changes','movio_remote_films','movio_remote_film_tags'];
const sql=filename=>readFile(new URL('../supabase/migrations/'+filename,import.meta.url),'utf8');
const rows=async(s,p)=> (await db.query(s,p)).rows;
const val=async(s,p)=>Object.values((await rows(s,p))[0])[0];
const set=async(role,uid,claimRole=role)=>{await db.exec('reset role;set role '+role);await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false)",[uid,claimRole]);};
const save=async(rev,d)=>val('select public.movio_save_library($1::bigint,$2::jsonb)',[rev,JSON.stringify(d)]);
const read=async()=>rows('select * from public.movio_read_library()');
const count=async(t)=>Number(await val('select count(*) from public.'+t));
const complete=initialState();
complete.profile={name:'Test A',region:'IN',avatar:'fixture-avatar',avatarUrl:'https://example.invalid/avatar',genres:['Drama','Mystery','Drama'],traits:['clever'],languages:['en','hi'],avoid:['Horror'],favorites:['seed-film','tmdb-101'],futureProfileField:{nested:true}};
const when='2026-12-26T09:10:11.345Z';
updateLibrary(complete,'seed-film',{watchlist:true,rating:4.5,watchDates:['2026-10-12','2026-09-01','2026-10-12'],review:'Private fictional test note',futureLibraryField:['retained']},when);
updateLibrary(complete,'tmdb-101',{watched:true,hidden:true,review:'No dated viewing yet'},when);
updateLibrary(complete,'unrated',{watchlist:true,review:''},when);
complete.remoteFilms={'tmdb-101':{id:'tmdb-101',title:'Synthetic film',year:2024,runtime:95,language:'en',director:'Test director',description:'Fixture',source:'TMDB',poster:null,backdrop:null,score:{value:7.5,count:42,futureScore:8},genres:['Drama'],traits:[],aliases:['Alias'],futureRemoteMetadata:{a:1}}};
complete.imports=[{id:'batch-1',at:when,keys:['one','two','one'],before:{'seed-film':null,'unrated':complete.library.unrated},changed:{'seed-film':1,unrated:1},imported:2,skipped:1,unmatched:0,duplicates:0,conflicts:0,undone:false,futureImportField:{v:2}},
 {id:'batch-2',at:when,keys:[],before:{},changed:{'seed-film':1},imported:1,skipped:0,unmatched:0,duplicates:0,conflicts:0,undone:true}];
complete.futureRoot={retained:true};
assert.ok(validDocument(complete));
const malformed={version:1,profile:{name:4,genres:['Drama',false],favorites:['x'.repeat(4000)]},library:{['x'.repeat(4000)]:{rating:3},stray:'uncleared',badrow:{watched:'legacy',rating:100,watchDates:['invalid','2026-02-31',2],review:false},legacydate:{watchDates:['2026-02-31']}},imports:[false,{keys:[1,'x'],before:8,changed:{x:'legacy'}}],remoteFilms:['legacy'],future:true};
try {
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth;create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role',true),'') $$;
 grant usage on schema auth to authenticated,anon;`);
 await db.query('insert into auth.users values($1),($2),($3)',[A,B,C]);
 await db.exec(await sql('20261226_movio_library.sql'));
 await set('authenticated',A); assert.equal(await save(0,complete),1);assert.equal(await save(1,complete),2);
 await set('authenticated',C); assert.equal(await save(0,malformed),1);
 await db.exec('reset role');
 const original=await rows('select * from public.movio_libraries order by user_id');
 await db.exec(await sql('20261227_movio_normalized.sql'));
 assert.deepEqual(await rows('select * from public.movio_libraries order by user_id'),original,'backfill must not alter old rows, revisions or timestamps');
 await set('authenticated',A);
 assert.deepEqual(await read(),[{revision:2,document:complete}]);
 assert.equal(await count('movio_profiles'),1);
 assert.equal(await val('select display_name from public.movio_profiles'),'Test A');
 assert.equal(await val('select region from public.movio_profiles'),'IN');assert.equal(await val('select avatar from public.movio_profiles'),'fixture-avatar');
 assert.equal(await count('movio_recommendation_preferences'),7);
 assert.equal(await count('movio_favorites'),2);
 assert.equal(await count('movio_movie_state'),3);
 assert.equal(Number(await val('select rating from public.movio_ratings')),4.5);
 assert.equal(await count('movio_watchlists'),2);
 assert.equal(await count('movio_diary'),3);
 assert.deepEqual((await rows('select watched_on::text as day from public.movio_diary order by position')).map(r=>r.day),complete.library['seed-film'].watchDates);
 assert.equal(await val("select note from public.movio_diary_notes where film_id='seed-film'"),'Private fictional test note');
 assert.equal(await count('movio_imports'),2);
 assert.equal(await count('movio_import_keys'),3);
 assert.equal(await count('movio_import_before'),2);
 assert.equal(await count('movio_import_changes'),3);
 assert.equal(await count('movio_remote_films'),1);
 assert.equal(await val("select title from public.movio_remote_films"),'Synthetic film');
 assert.equal(await count('movio_remote_film_tags'),2);
 console.log('PASS migration backfill, typed rows, date/diary and imports, full unknown-field round-trip');
 // Demonstrate new reader really consults projections, not merely legacy JSON.
 // This intentionally privileged TEMPORARY test perturbation is rolled back.
 await db.exec("reset role;begin;update public.movio_ratings set rating=3 where film_id='seed-film' and user_id='"+A+"'");
 await set('authenticated',A);assert.equal((await read())[0].document.library['seed-film'].rating,3);
 assert.equal((await val('select document from public.movio_libraries')).library['seed-film'].rating,4.5);
 await db.exec('reset role;rollback');await set('authenticated',A);
 assert.deepEqual(await read(),[{revision:2,document:complete}]);
 for(const t of tables){
  assert.equal(await count(t)>0,true,t);
  await assert.rejects(()=>db.exec('delete from public.'+t),undefined,'client direct delete '+t);
  await assert.rejects(()=>db.exec('update public.'+t+' set user_id=user_id'),undefined,'client direct update '+t);
  await assert.rejects(()=>db.exec('insert into public.'+t+'(user_id) values(\''+B+'\')'),undefined,'client direct insert '+t);
 }
 await assert.rejects(()=>db.query('select movio_private.project_library($1,$2::jsonb)',[B,JSON.stringify(complete)]));
 assert.equal(await val("select count(*) from pg_proc p join pg_namespace n on p.pronamespace=n.oid where n.nspname='public' and p.proname='movio_read_library' and not p.prosecdef"),1);
 assert.equal(await save(1,malformed),0);assert.deepEqual(await read(),[{revision:2,document:complete}]); // stale CAS never triggers projection
 await set('authenticated',B);for(const t of tables)assert.equal(await count(t),0,t);assert.deepEqual(await read(),[]);
 assert.deepEqual(await rows('select * from movio_private.reassemble_library($1)',[A]),[]);
 const docB=structuredClone(complete);docB.profile.name='Test B';docB.library['seed-film'].review='B only';assert.equal(await save(0,docB),1);assert.deepEqual(await read(),[{revision:1,document:docB}]);
 for(const t of tables){assert.equal(await val('select count(*) from public.'+t+' where user_id=$1',[A]),0,t);assert.equal(await val('select count(*) from public.'+t+' where user_id=$1',[B])>0,true,t);}
 await set('authenticated',C);assert.deepEqual(await read(),[{revision:1,document:malformed}]);assert.equal(await val("select watched_on from public.movio_diary where film_id='legacydate'"),null);
 console.log('PASS isolation, no direct writes or helper abuse, legacy malformed lossless read, actual normalized read, stale-CAS projection protection');
 await set('authenticated',A);
 const next=structuredClone(complete);delete next.library['seed-film'];delete next.library.unrated;next.profile.genres=['Action'];next.profile.favorites=[];next.imports=[];delete next.remoteFilms;next.library['tmdb-101'].watchlist=true;
 assert.equal(await save(2,next),3);assert.deepEqual(await read(),[{revision:3,document:next}]);assert.deepEqual(await rows('select revision,document from public.movio_libraries'),[{revision:3,document:next}]);
 assert.equal(await count('movio_diary'),0);assert.equal(await count('movio_ratings'),0);assert.equal(await count('movio_watchlists'),1);assert.equal(await count('movio_recommendation_preferences'),5);assert.equal(await count('movio_remote_films'),0);assert.equal(await count('movio_imports'),0);assert.equal(await count('movio_favorites'),0);
 // Inject a downstream constraint violation to prove complete rollback (old row
 // and all rels) when projection fails; privileged local fixture, not production.
 await db.exec("reset role;alter table public.movio_profiles add constraint test_failure check(display_name is distinct from 'force-test-failure')");
 await set('authenticated',A);const failed=structuredClone(next);failed.profile.name='force-test-failure';
 await assert.rejects(()=>save(3,failed));assert.deepEqual(await read(),[{revision:3,document:next}]);assert.deepEqual(await rows('select revision,document from public.movio_libraries'),[{revision:3,document:next}]);
 await db.exec('reset role;alter table public.movio_profiles drop constraint test_failure');
 await set('anon',A);for(const t of tables)await assert.rejects(()=>db.exec('select * from public.'+t));await assert.rejects(()=>read());await assert.rejects(()=>save(3,next));
 await set('service_role',A);for(const t of tables)await assert.rejects(()=>db.exec('select * from public.'+t));await assert.rejects(()=>read());
 await set('authenticated','');assert.deepEqual(await read(),[]);
 await db.exec('reset role');await db.query('delete from auth.users where id=$1',[A]);
 for(const t of tables)assert.equal(await val('select count(*) from public.'+t+' where user_id=$1',[A]),0,t);
 assert.equal(await val('select count(*) from public.movio_libraries where user_id=$1',[A]),0);
 await set('authenticated',B);assert.deepEqual(await read(),[{revision:1,document:docB}]);
 console.log('PASS old-client updates, clears/deletions, transactional rollback, anonymous/service denies, auth account-deletion cascade');
} finally {await db.close();}
