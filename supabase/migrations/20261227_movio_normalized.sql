begin;
-- Keep the immediate write/read compatibility contract for existing clients.
-- Lock excludes concurrent saves during backfill; existing snapshot rows/revisions are untouched.
lock table public.movio_libraries in share row exclusive mode;

create table public.movio_profiles (
 user_id uuid primary key references public.movio_libraries(user_id) on delete cascade,
 display_name text, region text, avatar text
);
create table public.movio_recommendation_preferences (
 user_id uuid not null references public.movio_profiles(user_id) on delete cascade,
 kind text not null check (kind in ('genres','traits','languages','avoid')),
 position bigint not null check (position>0),
 value text not null,
 primary key(user_id,kind,position)
);
create table public.movio_favorites (
 user_id uuid not null references public.movio_profiles(user_id) on delete cascade,
 position bigint not null check(position>0),
 film_id text not null check(length(film_id)<=180),
 primary key(user_id,position)
);
-- One record per film in the library, preserving the original per-film revision.
create table public.movio_movie_state (
 user_id uuid not null references public.movio_profiles(user_id) on delete cascade,
 film_id text not null check(length(film_id)<=180),
 watched boolean, hidden boolean,
 film_revision numeric,
 updated_at timestamptz, updated_at_text text,
 primary key(user_id,film_id)
);
create table public.movio_ratings (
 user_id uuid not null, film_id text not null,
 rating numeric(2,1) not null check(rating between 0.5 and 5 and mod(rating*2,1)=0),
 primary key(user_id,film_id),
 foreign key(user_id,film_id) references public.movio_movie_state(user_id,film_id) on delete cascade
);
-- Membership only. The old app did not record a watchlist creation timestamp.
create table public.movio_watchlists (
 user_id uuid not null, film_id text not null,
 primary key(user_id,film_id),
 foreign key(user_id,film_id) references public.movio_movie_state(user_id,film_id) on delete cascade
);
-- One row per recorded watch date, with original spelling/order retained. A note
-- belongs to a movie, not a particular watch date in the current product.
create table public.movio_diary (
 user_id uuid not null, film_id text not null,
 position bigint not null check(position>0), watched_on date, original_date_text text not null,
 primary key(user_id,film_id,position),
 foreign key(user_id,film_id) references public.movio_movie_state(user_id,film_id) on delete cascade
);
create index movio_diary_user_date_idx on public.movio_diary(user_id,watched_on desc);
create table public.movio_diary_notes (
 user_id uuid not null, film_id text not null, note text not null,
 primary key(user_id,film_id),
 foreign key(user_id,film_id) references public.movio_movie_state(user_id,film_id) on delete cascade
);
create table public.movio_imports (
 user_id uuid not null references public.movio_profiles(user_id) on delete cascade,
 position bigint not null check(position>0), batch_id text, imported_at timestamptz, imported_at_text text,
 imported numeric, skipped numeric, unmatched numeric, duplicates numeric, conflicts numeric, undone boolean,
 primary key(user_id,position)
);
create table public.movio_import_keys (
 user_id uuid not null, batch_position bigint not null, position bigint not null check(position>0), import_key text not null,
 primary key(user_id,batch_position,position),
 foreign key(user_id,batch_position) references public.movio_imports(user_id,position) on delete cascade
);
create table public.movio_import_before (
 user_id uuid not null, batch_position bigint not null, film_id text not null check(length(film_id)<=180),
 -- Historical undo checkpoint, not a second active library record; JSON retains future fields too.
 before_document jsonb not null,
 primary key(user_id,batch_position,film_id),
 foreign key(user_id,batch_position) references public.movio_imports(user_id,position) on delete cascade
);
create table public.movio_import_changes (
 user_id uuid not null, batch_position bigint not null, film_id text not null check(length(film_id)<=180),
 changed_revision numeric not null,
 primary key(user_id,batch_position,film_id),
 foreign key(user_id,batch_position) references public.movio_imports(user_id,position) on delete cascade
);
-- Owner-scoped descriptor snapshots are intentionally not trusted shared TMDB metadata.
create table public.movio_remote_films (
 user_id uuid not null references public.movio_profiles(user_id) on delete cascade,
 film_id text not null check(length(film_id)<=180), title text, release_year numeric, runtime_minutes numeric,
 language text, director text, description text, source text, poster_url text, backdrop_url text,
 score_value numeric, score_count numeric,
 primary key(user_id,film_id)
);
create table public.movio_remote_film_tags (
 user_id uuid not null, film_id text not null, kind text not null check(kind in ('genres','traits','aliases')),
 position bigint not null check(position>0), value text not null,
 primary key(user_id,film_id,kind,position),
 foreign key(user_id,film_id) references public.movio_remote_films(user_id,film_id) on delete cascade
);

-- All exposed relations have explicit owner-only SELECT grants/policies. No
-- client role (including service_role) may directly mutate projections.
do $$
declare t text;
begin
 foreach t in array array['movio_profiles','movio_recommendation_preferences','movio_favorites',
  'movio_movie_state','movio_ratings','movio_watchlists','movio_diary','movio_diary_notes',
  'movio_imports','movio_import_keys','movio_import_before','movio_import_changes',
  'movio_remote_films','movio_remote_film_tags'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on table public.%I from public, anon, authenticated, service_role',t);
  execute format('grant select on table public.%I to authenticated',t);
  execute format('create policy read_own on public.%I for select to authenticated using ((select auth.uid()) = user_id)',t);
 end loop;
end $$;

-- Small pure helpers: tolerate old snapshots with malformed nested types without
-- inventing values. Original data remains byte-equivalent JSONB in movio_libraries.
create function movio_private.as_object(j jsonb) returns jsonb
 language sql immutable security invoker set search_path='' as $$
 select case when jsonb_typeof(j)='object' then j else '{}'::jsonb end $$;
create function movio_private.as_array(j jsonb) returns jsonb
 language sql immutable security invoker set search_path='' as $$
 select case when jsonb_typeof(j)='array' then j else '[]'::jsonb end $$;
create function movio_private.as_string(j jsonb) returns text
 language sql immutable security invoker set search_path='' as $$
 select case when jsonb_typeof(j)='string' then j#>>'{}' end $$;
create function movio_private.as_number(j jsonb) returns numeric
 language sql immutable security invoker set search_path='' as $$
 select case when jsonb_typeof(j)='number' then (j#>>'{}')::numeric end $$;
create function movio_private.as_boolean(j jsonb) returns boolean
 language sql immutable security invoker set search_path='' as $$
 select case when jsonb_typeof(j)='boolean' then (j#>>'{}')::boolean end $$;
create function movio_private.valid_string_array(j jsonb) returns boolean
 language sql immutable security invoker set search_path='' as $$
 select coalesce(jsonb_typeof(j)='array' and not exists (
  select 1 from jsonb_array_elements(movio_private.as_array(j)) x(v) where jsonb_typeof(v)<>'string'),false) $$;
create function movio_private.iso_date(s text) returns date
 language plpgsql immutable strict security invoker set search_path='' as $$
 begin
  if s !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return null; end if;
  return s::date;
 exception when datetime_field_overflow or invalid_datetime_format then return null;
 end $$;
create function movio_private.iso_time(s text) returns timestamptz
 language plpgsql stable strict security invoker set search_path='' as $$
 begin
  if s !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?Z$' then return null; end if;
  return s::timestamptz;
 exception when datetime_field_overflow or invalid_datetime_format then return null;
 end $$;
-- Use normalized fields when they have the same outer type as the original.
-- Preserve missing fields, unexpected legacy types, and unknown extensions.
create function movio_private.overlay_known(original jsonb, replacement jsonb) returns jsonb
 language sql immutable security invoker set search_path='' as $$
 select case when jsonb_typeof(original)='object' then original || coalesce((
   select jsonb_object_agg(e.key,e.value) from jsonb_each(replacement) e
   where original ? e.key and jsonb_typeof(original->e.key)=jsonb_typeof(e.value)
 ),'{}'::jsonb) else original end $$;

-- No caller-controlled owner at the RPC boundary. Project a particular snapshot
-- only from the internal table trigger or the privileged migration backfill.
create function movio_private.project_library(owner_id uuid, doc jsonb) returns void
 language plpgsql security invoker set search_path='' as $$
begin
 -- One owner's projection is replaced under the same lock/transaction as the
 -- optimistic CAS update. Cascaded child deletes cannot touch another owner.
 delete from public.movio_profiles where user_id=owner_id;
 insert into public.movio_profiles(user_id,display_name,region,avatar)
 values(owner_id,movio_private.as_string(doc#>'{profile,name}'),movio_private.as_string(doc#>'{profile,region}'),
 movio_private.as_string(doc#>'{profile,avatar}'));
 insert into public.movio_recommendation_preferences
 select owner_id,k.kind,a.pos,movio_private.as_string(a.v)
 from unnest(array['genres','traits','languages','avoid']) k(kind)
 cross join lateral jsonb_array_elements(movio_private.as_array(doc->'profile'->k.kind)) with ordinality a(v,pos)
 where jsonb_typeof(a.v)='string';
 insert into public.movio_favorites
 select owner_id,a.pos,movio_private.as_string(a.v)
 from jsonb_array_elements(movio_private.as_array(doc#>'{profile,favorites}')) with ordinality a(v,pos)
 where jsonb_typeof(a.v)='string' and length(a.v#>>'{}')<=180;
 insert into public.movio_movie_state
 select owner_id,l.key,movio_private.as_boolean(l.value->'watched'),movio_private.as_boolean(l.value->'hidden'),
 movio_private.as_number(l.value->'revision'),
 movio_private.iso_time(movio_private.as_string(l.value->'updatedAt')),movio_private.as_string(l.value->'updatedAt')
 from jsonb_each(doc->'library') l where length(l.key)<=180 and jsonb_typeof(l.value)='object';
 insert into public.movio_ratings
 select owner_id,l.key,r.n from jsonb_each(doc->'library') l
 cross join lateral (select movio_private.as_number(l.value->'rating') n) r
 where length(l.key)<=180 and r.n between 0.5 and 5 and mod(r.n,0.5)=0;
 insert into public.movio_watchlists
 select owner_id,l.key from jsonb_each(doc->'library') l
 where length(l.key)<=180 and l.value->'watchlist'='true'::jsonb;
 insert into public.movio_diary
 select owner_id,l.key,a.pos,movio_private.iso_date(movio_private.as_string(a.v)),movio_private.as_string(a.v)
 from jsonb_each(doc->'library') l
 cross join lateral jsonb_array_elements(movio_private.as_array(l.value->'watchDates')) with ordinality a(v,pos)
 where length(l.key)<=180 and jsonb_typeof(a.v)='string';
 insert into public.movio_diary_notes
 select owner_id,l.key,movio_private.as_string(l.value->'review') from jsonb_each(doc->'library') l
 where length(l.key)<=180 and jsonb_typeof(l.value->'review')='string';
 insert into public.movio_imports
 select owner_id,b.pos,movio_private.as_string(b.v->'id'),
 movio_private.iso_time(movio_private.as_string(b.v->'at')),movio_private.as_string(b.v->'at'),
 movio_private.as_number(b.v->'imported'),movio_private.as_number(b.v->'skipped'),movio_private.as_number(b.v->'unmatched'),
 movio_private.as_number(b.v->'duplicates'),movio_private.as_number(b.v->'conflicts'),movio_private.as_boolean(b.v->'undone')
 from jsonb_array_elements(doc->'imports') with ordinality b(v,pos) where jsonb_typeof(b.v)='object';
 insert into public.movio_import_keys
 select owner_id,b.pos,a.pos,movio_private.as_string(a.v)
 from jsonb_array_elements(doc->'imports') with ordinality b(v,pos)
 cross join lateral jsonb_array_elements(movio_private.as_array(b.v->'keys')) with ordinality a(v,pos)
 where jsonb_typeof(a.v)='string';
 insert into public.movio_import_before
 select owner_id,b.pos,e.key,e.value
 from jsonb_array_elements(doc->'imports') with ordinality b(v,pos)
 cross join lateral jsonb_each(movio_private.as_object(b.v->'before')) e
 where length(e.key)<=180;
 insert into public.movio_import_changes
 select owner_id,b.pos,e.key,movio_private.as_number(e.value)
 from jsonb_array_elements(doc->'imports') with ordinality b(v,pos)
 cross join lateral jsonb_each(movio_private.as_object(b.v->'changed')) e
 where length(e.key)<=180 and jsonb_typeof(e.value)='number';
 insert into public.movio_remote_films
 select owner_id,f.key,movio_private.as_string(f.value->'title'),movio_private.as_number(f.value->'year'),
 movio_private.as_number(f.value->'runtime'),movio_private.as_string(f.value->'language'),movio_private.as_string(f.value->'director'),
 movio_private.as_string(f.value->'description'),movio_private.as_string(f.value->'source'),
 movio_private.as_string(f.value->'poster'),movio_private.as_string(f.value->'backdrop'),
 movio_private.as_number(f.value#>'{score,value}'),movio_private.as_number(f.value#>'{score,count}')
 from jsonb_each(movio_private.as_object(doc->'remoteFilms')) f where length(f.key)<=180 and jsonb_typeof(f.value)='object';
 insert into public.movio_remote_film_tags
 select owner_id,f.key,k.kind,a.pos,movio_private.as_string(a.v)
 from jsonb_each(movio_private.as_object(doc->'remoteFilms')) f
 cross join unnest(array['genres','traits','aliases']) k(kind)
 cross join lateral jsonb_array_elements(movio_private.as_array(f.value->k.kind)) with ordinality a(v,pos)
 where length(f.key)<=180 and jsonb_typeof(a.v)='string';
end $$;
create function movio_private.project_library_trigger() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 -- This function is a trigger only, never a callable API. No free owner input.
 perform movio_private.project_library(new.user_id,new.document);
 return new;
end $$;
revoke all on function movio_private.project_library(uuid,jsonb), movio_private.project_library_trigger() from public, anon, authenticated, service_role;
create trigger movio_normalize_document after insert or update of document on public.movio_libraries
 for each row execute function movio_private.project_library_trigger();
do $$
declare r record;
begin
 for r in select user_id,document from public.movio_libraries loop
  perform movio_private.project_library(r.user_id,r.document);
 end loop;
end $$;

-- The new read path uses only SECURITY INVOKER functions and RLS-protected
-- relations. Legacy envelope carries unrecognized extension fields (and any
-- original malformed data), not a separately writable normalized copy.
create function movio_private.reassemble_library(owner_id uuid)
returns table(revision bigint, document jsonb)
language sql stable security invoker set search_path='' as $$
 with own as (
  select l.user_id,l.revision,l.document from public.movio_libraries l
  where l.user_id=owner_id
 )
 select o.revision,movio_private.overlay_known(o.document,jsonb_build_object(
   'profile',movio_private.overlay_known(o.document->'profile',jsonb_build_object(
     'name',p.display_name,'region',p.region,'avatar',p.avatar,
     'genres',case when movio_private.valid_string_array(o.document#>'{profile,genres}') then coalesce(prefs.genres,'[]'::jsonb) end,
     'traits',case when movio_private.valid_string_array(o.document#>'{profile,traits}') then coalesce(prefs.traits,'[]'::jsonb) end,
     'languages',case when movio_private.valid_string_array(o.document#>'{profile,languages}') then coalesce(prefs.languages,'[]'::jsonb) end,
     'avoid',case when movio_private.valid_string_array(o.document#>'{profile,avoid}') then coalesce(prefs.avoid,'[]'::jsonb) end,
     'favorites',case when movio_private.valid_string_array(o.document#>'{profile,favorites}')
      and not exists(select 1 from jsonb_array_elements(movio_private.as_array(o.document#>'{profile,favorites}')) q(v) where length(q.v#>>'{}')>180)
      then coalesce(favs.ids,'[]'::jsonb) end)),
   'library',coalesce(lib.rows,'{}'::jsonb),
   'imports',coalesce(im.batches,'[]'::jsonb),
   'remoteFilms',case when jsonb_typeof(o.document->'remoteFilms')='object' then coalesce(rf.films,'{}'::jsonb) end
 ))
 from own o
 join public.movio_profiles p on p.user_id=o.user_id
 left join lateral (
  select
   jsonb_agg(t.value order by t.position) filter(where t.kind='genres') genres,
   jsonb_agg(t.value order by t.position) filter(where t.kind='traits') traits,
   jsonb_agg(t.value order by t.position) filter(where t.kind='languages') languages,
   jsonb_agg(t.value order by t.position) filter(where t.kind='avoid') avoid
  from public.movio_recommendation_preferences t where t.user_id=o.user_id
 ) prefs on true
 left join lateral (
  select jsonb_agg(f.film_id order by f.position) ids from public.movio_favorites f where f.user_id=o.user_id
 ) favs on true
 left join lateral (
  select jsonb_object_agg(e.key,case when s.film_id is null then e.value else
   movio_private.overlay_known(e.value,jsonb_build_object(
    'watched',s.watched,'hidden',s.hidden,'watchlist',w.film_id is not null,
    'rating',r.rating,'revision',s.film_revision,'updatedAt',s.updated_at_text,
    'review',n.note,
    'watchDates',case when movio_private.valid_string_array(e.value->'watchDates') then coalesce(d.dates,'[]'::jsonb) end
   )) end) rows
  from jsonb_each(o.document->'library') e
  left join public.movio_movie_state s on s.user_id=o.user_id and s.film_id=e.key
  left join public.movio_ratings r on r.user_id=s.user_id and r.film_id=s.film_id
  left join public.movio_watchlists w on w.user_id=s.user_id and w.film_id=s.film_id
  left join public.movio_diary_notes n on n.user_id=s.user_id and n.film_id=s.film_id
  left join lateral (
   select jsonb_agg(v.original_date_text order by v.position) dates from public.movio_diary v
   where v.user_id=s.user_id and v.film_id=s.film_id
  ) d on true
 ) lib on true
 left join lateral (
  select jsonb_agg(case when b.position is null then e.v else movio_private.overlay_known(e.v,jsonb_build_object(
   'id',b.batch_id,'at',b.imported_at_text,'imported',b.imported,'skipped',b.skipped,'unmatched',b.unmatched,
   'duplicates',b.duplicates,'conflicts',b.conflicts,'undone',b.undone,
   'keys',case when movio_private.valid_string_array(e.v->'keys') then coalesce(k.ids,'[]'::jsonb) end,
   'before',case when jsonb_typeof(e.v->'before')='object' then (e.v->'before')||coalesce(bef.rows,'{}'::jsonb) end,
   'changed',case when jsonb_typeof(e.v->'changed')='object' then (e.v->'changed')||coalesce(chg.rows,'{}'::jsonb) end
  )) end order by e.pos) batches
  from jsonb_array_elements(o.document->'imports') with ordinality e(v,pos)
  left join public.movio_imports b on b.user_id=o.user_id and b.position=e.pos
  left join lateral (
   select jsonb_agg(v.import_key order by v.position) ids from public.movio_import_keys v
   where v.user_id=b.user_id and v.batch_position=b.position
  ) k on true
  left join lateral (
   select jsonb_object_agg(v.film_id,v.before_document) rows from public.movio_import_before v
   where v.user_id=b.user_id and v.batch_position=b.position
  ) bef on true
  left join lateral (
   select jsonb_object_agg(v.film_id,v.changed_revision) rows from public.movio_import_changes v
   where v.user_id=b.user_id and v.batch_position=b.position
  ) chg on true
 ) im on true
 left join lateral (
  select jsonb_object_agg(e.key,case when f.film_id is null then e.value else
   movio_private.overlay_known(e.value,jsonb_build_object(
   'title',f.title,'year',f.release_year,'runtime',f.runtime_minutes,'language',f.language,'director',f.director,
   'description',f.description,'source',f.source,'poster',f.poster_url,'backdrop',f.backdrop_url,
   'score',movio_private.overlay_known(e.value->'score',jsonb_build_object('value',f.score_value,'count',f.score_count)),
   'genres',case when movio_private.valid_string_array(e.value->'genres') then coalesce(tags.genres,'[]'::jsonb) end,
   'traits',case when movio_private.valid_string_array(e.value->'traits') then coalesce(tags.traits,'[]'::jsonb) end,
   'aliases',case when movio_private.valid_string_array(e.value->'aliases') then coalesce(tags.aliases,'[]'::jsonb) end
   )) end) films
  from jsonb_each(movio_private.as_object(o.document->'remoteFilms')) e
  left join public.movio_remote_films f on f.user_id=o.user_id and f.film_id=e.key
  left join lateral (
   select
    jsonb_agg(t.value order by t.position) filter(where t.kind='genres') genres,
    jsonb_agg(t.value order by t.position) filter(where t.kind='traits') traits,
    jsonb_agg(t.value order by t.position) filter(where t.kind='aliases') aliases
   from public.movio_remote_film_tags t where t.user_id=f.user_id and t.film_id=f.film_id
  ) tags on true
 ) rf on true
$$;
-- Admin-only backfill verification runs in the same migration transaction.
-- It checks exact old/new document equality without exposing any account details.
do $$
begin
 if exists(
  select 1 from public.movio_libraries l
  left join lateral movio_private.reassemble_library(l.user_id) r on true
  where l.revision is distinct from r.revision or l.document is distinct from r.document
 ) then raise exception 'Normalized Movio backfill failed lossless verification'; end if;
end $$;
revoke all on function movio_private.reassemble_library(uuid) from public, anon, authenticated, service_role;
grant execute on function movio_private.reassemble_library(uuid) to authenticated;
create function public.movio_read_library()
returns table(revision bigint, document jsonb)
language sql stable security invoker set search_path='' as $$
 select r.revision,r.document from movio_private.reassemble_library((select auth.uid())) r
$$;
revoke all on function public.movio_read_library() from public, anon, authenticated, service_role;
grant execute on function public.movio_read_library() to authenticated;
-- Helpers used by the invoker are pure JSON transformations, not privileged readers.
revoke all on function movio_private.as_object(jsonb), movio_private.as_array(jsonb),
 movio_private.as_string(jsonb), movio_private.as_number(jsonb), movio_private.as_boolean(jsonb),
 movio_private.valid_string_array(jsonb), movio_private.iso_date(text), movio_private.iso_time(text),
 movio_private.overlay_known(jsonb,jsonb) from public, anon, authenticated, service_role;
grant execute on function movio_private.as_object(jsonb), movio_private.as_array(jsonb),
 movio_private.valid_string_array(jsonb), movio_private.overlay_known(jsonb,jsonb) to authenticated;
commit;
