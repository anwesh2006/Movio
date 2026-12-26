-- ADMIN-ONLY aggregate verification. No actor IDs, notes, aliases, report
-- reasons, film proof or signing key are returned by these checks.
select count(*)=1 and coalesce(bool_and(octet_length(secret)=32),false) as signing_key_configured
from movio_private.community_film_secret;

select count(*) as private_library_accounts,
 count(*) filter(where l.revision=r.revision and l.document=r.document) as exact_roundtrip_accounts,
 coalesce(bool_and(l.revision is not distinct from r.revision and l.document is not distinct from r.document),true) as all_private_roundtrips_exact
from public.movio_libraries l
left join lateral movio_private.reassemble_library(l.user_id) r on true;

select c.relname,c.relrowsecurity as rls_enabled,
 has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') as auth_raw_access,
 has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') as anon_raw_access,
 has_table_privilege('service_role',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') as service_raw_access
from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
where n.nspname='movio_private' and c.relkind='r' and c.relname like 'community_%'
order by c.relname;

select n.nspname as schema_name,p.proname,p.prosecdef as security_definer,
 has_function_privilege('authenticated',p.oid,'EXECUTE') as auth_execute,
 has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
 has_function_privilege('service_role',p.oid,'EXECUTE') as service_execute
from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
where (n.nspname='public' and p.proname like 'movio_community_%')
   or (n.nspname='movio_private' and p.proname like 'community_%')
order by schema_name,p.proname;

select 'verified_films' as entity,count(*) as rows from movio_private.community_films
union all select 'members',count(*) from movio_private.community_members
union all select 'comments',count(*) from movio_private.community_comments
union all select 'community_ratings',count(*) from movio_private.community_ratings
union all select 'likes',count(*) from movio_private.community_likes
union all select 'reports',count(*) from movio_private.community_reports
union all select 'rate_limit_counters',count(*) from movio_private.community_limits
order by entity;
