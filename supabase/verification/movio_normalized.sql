-- ADMIN-ONLY verification. Returns aggregate counts and booleans, no account
-- IDs, film names, notes, ratings, preference values or stored documents.
select count(*) as library_accounts,
 count(*) filter(where p.user_id is not null) as normalized_profiles,
 count(*) filter(where l.revision=r.revision and l.document=r.document) as exact_roundtrip_accounts,
 coalesce(bool_and(l.revision is not distinct from r.revision and l.document is not distinct from r.document),true) as all_roundtrips_exact
from public.movio_libraries l
left join public.movio_profiles p on p.user_id=l.user_id
left join lateral movio_private.reassemble_library(l.user_id) r on true;
select 'profiles' as entity,count(*) as rows from public.movio_profiles
union all select 'recommendation_preferences',count(*) from public.movio_recommendation_preferences
union all select 'favorites',count(*) from public.movio_favorites
union all select 'movie_state',count(*) from public.movio_movie_state
union all select 'ratings',count(*) from public.movio_ratings
union all select 'watchlists',count(*) from public.movio_watchlists
union all select 'diary_watch_dates',count(*) from public.movio_diary
union all select 'diary_notes',count(*) from public.movio_diary_notes
union all select 'imports',count(*) from public.movio_imports
union all select 'import_keys',count(*) from public.movio_import_keys
union all select 'import_before',count(*) from public.movio_import_before
union all select 'import_changes',count(*) from public.movio_import_changes
union all select 'remote_films',count(*) from public.movio_remote_films
union all select 'remote_film_tags',count(*) from public.movio_remote_film_tags
order by entity;
-- Security grants check. Each relation should have RLS true, authenticated
-- read permission true, and all other displayed client privilege flags false.
select c.relname,c.relrowsecurity,
 has_table_privilege('authenticated',c.oid,'SELECT') as auth_select,
 has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE') as auth_write,
 has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') as anon_access,
 has_table_privilege('service_role',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') as service_access
from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r' and c.relname like 'movio_%'
order by c.relname;
