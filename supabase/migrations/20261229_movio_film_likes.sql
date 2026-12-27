begin;
-- Instagram-style film/reel reactions. These are distinct from comment likes,
-- shared ratings, and all private library/diary state. No existing rows or RPCs
-- are updated by this additive migration. Film identity stays canonical.
create table movio_private.community_film_likes (
 movie_id integer not null references movio_private.community_films(tmdb_id),
 user_id uuid not null references movio_private.community_members(user_id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(movie_id,user_id)
);
create index community_film_like_user on movio_private.community_film_likes(user_id);
alter table movio_private.community_film_likes enable row level security;
revoke all on table movio_private.community_film_likes from public, anon, authenticated, service_role;
-- No raw client table read or write policy: only the narrow aggregate/set
-- functions below access the private, RLS-protected relation.

create function movio_private.community_film_likes_state(n integer)
returns table(like_count bigint,liked boolean)
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=movio_private.community_actor(false);
begin
 if n is null or n<1 then raise exception 'Invalid film' using errcode='22023'; end if;
 -- A deleted account's stale token may not read the new endpoint.
 if not exists(select 1 from auth.users u where u.id=actor) then
  raise exception 'Sign in required' using errcode='42501';
 end if;
 -- Count only currently visible (explicitly opted-in) member reactions. Never
 -- expose other user identifiers, public aliases, private ratings or diary.
 return query
 select count(l.user_id),coalesce(bool_or(l.user_id=actor),false)
 from movio_private.community_film_likes l
 join movio_private.community_members m on m.user_id=l.user_id
 where l.movie_id=n and m.opted_in;
end $$;

create function movio_private.community_film_like_set(n integer,proof text,p_wanted boolean)
returns table(like_count bigint,liked boolean)
language plpgsql volatile security definer set search_path='' as $$
declare actor uuid;
begin
 if n is null or n<1 or p_wanted is null then
  raise exception 'Invalid film reaction' using errcode='22023';
 end if;
 if p_wanted then
  -- Serializes with opt-out, derives the actor from auth.uid(), and requires
  -- explicit social opt-in. First registration requires the existing scoped
  -- HMAC attestation from Go. A client cannot guess or forge a movie ID.
  actor:=movio_private.community_writer();
  perform movio_private.community_limit(actor,'film_like',interval '1 minute',90);
  perform movio_private.community_verify_film(n,proof);
  insert into movio_private.community_film_likes(movie_id,user_id)
  values(n,actor) on conflict(movie_id,user_id) do nothing;
 else
  -- Withdrawal must remain possible after opt-out and when a like quota
  -- has been reached. Lock the same membership row when present to serialize
  -- with like/update/opt-out; an unregistered film is an idempotent no-op.
  actor:=movio_private.community_actor(false);
  perform 1 from movio_private.community_members m where m.user_id=actor for update;
  delete from movio_private.community_film_likes l where l.movie_id=n and l.user_id=actor;
 end if;
 -- Return a fresh, authoritative post-mutation count and caller's own state;
 -- clients submit desired state rather than a non-idempotent toggle.
 return query select s.like_count,s.liked from movio_private.community_film_likes_state(n) s;
end $$;

-- Public API wrappers do not elevate caller privileges. Exact private helpers
-- derive identity internally and have no PUBLIC/anon/service_role EXECUTE.
revoke all on function movio_private.community_film_likes_state(integer),
 movio_private.community_film_like_set(integer,text,boolean) from public, anon, authenticated, service_role;
grant execute on function movio_private.community_film_likes_state(integer),
 movio_private.community_film_like_set(integer,text,boolean) to authenticated;

create function public.movio_community_film_likes(movie_id integer)
returns table(like_count bigint,liked boolean)
language sql stable security invoker set search_path='' as $$
 select * from movio_private.community_film_likes_state(movie_id)
$$;
create function public.movio_community_film_like(movie_id integer,film_proof text,wanted boolean)
returns table(like_count bigint,liked boolean)
language sql volatile security invoker set search_path='' as $$
 select * from movio_private.community_film_like_set(movie_id,film_proof,wanted)
$$;
revoke all on function public.movio_community_film_likes(integer),
 public.movio_community_film_like(integer,text,boolean) from public, anon, authenticated, service_role;
grant execute on function public.movio_community_film_likes(integer),
 public.movio_community_film_like(integer,text,boolean) to authenticated;
commit;
