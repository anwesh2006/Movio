-- Admin-only aggregate checks after installing the community schema.
select count(*) as private_community_tables,
 bool_and(c.relrowsecurity) as every_table_rls,
 bool_and(not has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')) as anon_has_no_raw_access,
 bool_and(not has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')) as authenticated_has_no_raw_access
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='movio_private' and c.relkind='r' and c.relname like 'community_%';
select count(*) as public_rpc_count,
 bool_and(not p.prosecdef) as all_public_rpcs_invoker,
 bool_and(not has_function_privilege('anon',p.oid,'EXECUTE')) as anon_rpc_denied,
 bool_and(has_function_privilege('authenticated',p.oid,'EXECUTE')) as auth_rpc_allowed
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname like 'movio_community_%';
select count(*)=1 as signing_key_provisioned
from movio_private.community_film_secret where singleton and octet_length(secret)=32;
select count(*) as library_accounts,
 count(*) filter(where l.revision=r.revision and l.document=r.document) as exact_roundtrip_accounts
from public.movio_libraries l left join lateral movio_private.reassemble_library(l.user_id) r on true;
