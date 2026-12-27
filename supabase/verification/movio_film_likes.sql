-- ADMIN aggregate checks only; never return account IDs, film IDs, likes
-- contents or signing material. The migration itself must already be applied.
select c.relname,c.relrowsecurity as rls_enabled,
 has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') as auth_raw_access,
 has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') as anon_raw_access,
 has_table_privilege('service_role',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') as service_raw_access
from pg_catalog.pg_class c where c.oid='movio_private.community_film_likes'::regclass;

select n.nspname as schema_name,p.proname,p.prosecdef as security_definer,
 has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
 has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
 has_function_privilege('service_role',p.oid,'EXECUTE') as service_execute
from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
where (n.nspname='public' and p.proname in ('movio_community_film_like','movio_community_film_likes'))
or (n.nspname='movio_private' and p.proname in ('community_film_like_set','community_film_likes_state'))
order by schema_name,p.proname;

select count(*) as stored_film_likes,
 count(*) filter(where m.opted_in) as visible_film_likes
from movio_private.community_film_likes l
join movio_private.community_members m on m.user_id=l.user_id;

-- Verify the pre-existing normalized account data still reconstructs exactly.
select count(*) as private_library_accounts,
 count(*) filter(where l.revision=r.revision and l.document=r.document) as exact_roundtrip_accounts,
 coalesce(bool_and(l.revision is not distinct from r.revision and l.document is not distinct from r.document),true) as all_private_roundtrips_exact
from public.movio_libraries l
left join lateral movio_private.reassemble_library(l.user_id) r on true;
