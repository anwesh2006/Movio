// Executes the actual migration in embedded PostgreSQL with Supabase-style roles
// and a stub auth.uid() setting (not a live Supabase/Google login).
import {PGlite} from '../tools/auth-client/node_modules/@electric-sql/pglite/dist/index.js';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const db=new PGlite();
try{
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth;create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role',true),'') $$;
 grant usage on schema auth to authenticated,anon;`);
 const [a,b]=['10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002'];
 await db.query('insert into auth.users values($1),($2)',[a,b]);
 await db.exec(await readFile(new URL('../supabase/migrations/20261226_movio_library.sql',import.meta.url),'utf8'));
 const set=async(role,uid,claimRole=role)=>{await db.exec('reset role;set role '+role);await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false)",[uid,claimRole]);};
 const save=async(r,d)=>(await db.query('select public.movio_save_library($1::bigint,$2::jsonb) as n',[r,JSON.stringify(d)])).rows[0].n;
 const doc={version:1,profile:{name:'private'},library:{notes:'private'},imports:[]};
 await set('authenticated',a);assert.equal(await save(0,doc),1);assert.equal(await save(0,doc),0);assert.equal(await save(1,doc),2);assert.equal(await save(1,doc),0);
 assert.equal((await db.query('select user_id from movio_libraries')).rows[0].user_id,a);
 await assert.rejects(()=>db.exec('delete from movio_libraries'));
 await assert.rejects(()=>db.exec("update movio_libraries set revision=999"));
 await assert.rejects(()=>db.query('insert into public.movio_libraries(user_id,revision,document) values($1,1,$2::jsonb)',[b,JSON.stringify(doc)]));
 assert.equal((await db.query("select p.prosecdef, n.nspname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname='movio_save_library'")).rows[0].prosecdef,false);
 assert.equal((await db.query("select p.prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname='save_library' and n.nspname='movio_private'")).rows[0].prosecdef,true);
 await set('authenticated',b);assert.equal((await db.query('select * from movio_libraries')).rows.length,0);
 assert.equal(await save(2,{...doc,profile:{name:'B'}}),0);assert.equal(await save(0,doc),1);
 assert.deepEqual((await db.query('select user_id from movio_libraries')).rows.map(x=>x.user_id),[b]);
 await assert.rejects(()=>save(1,{bad:true}));await assert.rejects(()=>save(1,{...doc,profile:{name:'a'.repeat(2097153)}}));
 await set('anon',a);await assert.rejects(()=>db.query('select * from movio_libraries'));await assert.rejects(()=>save(0,doc));
 await assert.rejects(()=>db.query('select movio_private.save_library($1,$2::jsonb)',[2,JSON.stringify(doc)]));
 await set('service_role',a);await assert.rejects(()=>save(2,doc));
 await set('authenticated','');await assert.rejects(()=>save(0,doc));
 await set('authenticated',a,'anon');await assert.rejects(()=>save(2,doc));
 await set('authenticated',a);assert.equal(await save(2,doc),3);
 console.log('PASS PostgreSQL: RLS owner-only reads, authenticated own writes, stale/new CAS conflicts, rejected direct writes, bounds, invoker/definer schema separation and role denial.');
}finally{await db.close();}
