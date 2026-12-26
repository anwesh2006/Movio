begin;
-- A personal snapshot includes the user's watchlist, ratings, notes, profile and import history.
-- Clients may select only their own row; version-checked RPC is the sole client write path.
create table public.movio_libraries (
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null check (revision > 0),
 document jsonb not null check (
   jsonb_typeof(document) = 'object' and document ?& array['version','profile','library','imports']
   and document->'version' = '1'::jsonb and jsonb_typeof(document->'profile')='object'
   and jsonb_typeof(document->'library')='object' and jsonb_typeof(document->'imports')='array'
   and octet_length(document::text) <= 2097152
 ),
 updated_at timestamptz not null default now()
);
alter table public.movio_libraries enable row level security;
revoke all on public.movio_libraries from public, anon, authenticated, service_role;
grant select on public.movio_libraries to authenticated;
create policy movio_read_own on public.movio_libraries for select to authenticated
 using (user_id = (select auth.uid()));
-- Keep the privileged implementation in a new, unexposed schema.
-- Do NOT add movio_private to PostgREST exposed schemas.
create schema movio_private;
revoke all on schema movio_private from public, anon, authenticated, service_role;
grant usage on schema movio_private to authenticated;
-- Definer is deliberately restricted to a single operation with no caller-supplied owner.
create function movio_private.save_library(expected_revision bigint, new_document jsonb)
returns bigint language plpgsql security definer set search_path='' as $$
declare owner_id uuid := auth.uid(); next_revision bigint;
begin
 if owner_id is null or auth.role() is distinct from 'authenticated' then raise exception 'Sign-in required' using errcode='42501'; end if;
 if expected_revision is null or expected_revision < 0 then raise exception 'Invalid revision' using errcode='22023'; end if;
 if expected_revision = 0 then
  insert into public.movio_libraries(user_id,revision,document) values(owner_id,1,new_document)
   on conflict(user_id) do nothing returning revision into next_revision;
 else
  update public.movio_libraries set revision=revision+1, document=new_document, updated_at=now()
   where user_id=owner_id and revision=expected_revision returning revision into next_revision;
 end if;
 return coalesce(next_revision,0); -- zero means another device won; neither snapshot was overwritten.
end $$;
revoke all on function movio_private.save_library(bigint,jsonb) from public, anon, authenticated, service_role;
grant execute on function movio_private.save_library(bigint,jsonb) to authenticated;
-- The exposed RPC wrapper runs with the caller's privileges, not owner privileges.
create function public.movio_save_library(expected_revision bigint, new_document jsonb)
returns bigint language sql security invoker set search_path='' as $$
 select movio_private.save_library(expected_revision,new_document)
$$;
revoke all on function public.movio_save_library(bigint,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.movio_save_library(bigint,jsonb) to authenticated;
commit;
