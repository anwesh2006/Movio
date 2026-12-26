begin;
-- Social data is completely separate from the private library and diary. These
-- normalized base relations stay in the UNEXPOSED movio_private schema.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create table movio_private.community_film_secret (
 singleton boolean primary key check(singleton is true),
 secret bytea not null check(octet_length(secret)=32)
);
-- Intentional empty secret table until server-side provision. No default key.
create table movio_private.community_films (
 tmdb_id integer primary key check(tmdb_id>0),
 verified_at timestamptz not null default now()
);
create table movio_private.community_members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 alias text not null default '' check(char_length(alias)<=40 and octet_length(alias)<=160),
 avatar text check(avatar in ('orbit','clapper','spark','moon','ghost','reel','mountain','cat')),
 opted_in boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index community_alias_unique on movio_private.community_members(lower(alias)) where alias<>'';
create table movio_private.community_comments (
 id bigint generated always as identity primary key,
 movie_id integer not null references movio_private.community_films(tmdb_id),
 author_id uuid references movio_private.community_members(user_id) on delete set null,
 parent_id bigint,
 body text check(body is null or (char_length(body) between 1 and 1000 and octet_length(body)<=4000)),
 spoiler boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 deleted_at timestamptz,
 moderation_state text not null default 'visible' check(moderation_state in ('visible','hidden')),
 moderated_at timestamptz,
 unique(movie_id,id),
 foreign key(movie_id,parent_id) references movio_private.community_comments(movie_id,id) on delete cascade,
 check(parent_id is null or parent_id<>id),
 check((deleted_at is null and author_id is not null and body is not null) or (deleted_at is not null and body is null))
);
create index community_comment_feed on movio_private.community_comments(movie_id,parent_id,id desc);
create index community_comment_author on movio_private.community_comments(author_id);
create table movio_private.community_ratings (
 movie_id integer not null references movio_private.community_films(tmdb_id),
 user_id uuid not null references movio_private.community_members(user_id) on delete cascade,
 rating numeric(2,1) not null check(rating between .5 and 5 and mod(rating,.5)=0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 primary key(movie_id,user_id)
);
create index community_rating_user on movio_private.community_ratings(user_id);
create table movio_private.community_likes (
 comment_id bigint not null references movio_private.community_comments(id) on delete cascade,
 user_id uuid not null references movio_private.community_members(user_id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(comment_id,user_id)
);
create index community_like_user on movio_private.community_likes(user_id);
create table movio_private.community_reports (
 comment_id bigint not null references movio_private.community_comments(id) on delete cascade,
 reporter_id uuid not null references movio_private.community_members(user_id) on delete cascade,
 reason text not null check(char_length(reason) between 1 and 200 and octet_length(reason)<=800),
 status text not null default 'pending' check(status in ('pending','resolved','dismissed')),
 created_at timestamptz not null default now(), reviewed_at timestamptz,
 primary key(comment_id,reporter_id)
);
create index community_report_reporter on movio_private.community_reports(reporter_id);
create index community_report_queue on movio_private.community_reports(status,created_at);
create table movio_private.community_limits (
 user_id uuid not null references auth.users(id) on delete cascade,
 action text not null,
 window_start timestamptz not null,
 count integer not null check(count>0),
 primary key(user_id,action)
);
-- For defense in depth enable RLS on every private table; no raw relation,
-- sequence, moderation queue or secret access is granted to any client role.
do $$
declare t text;
begin
 foreach t in array array['community_film_secret','community_films','community_members','community_comments',
 'community_ratings','community_likes','community_reports','community_limits'] loop
  execute format('alter table movio_private.%I enable row level security',t);
  execute format('revoke all on table movio_private.%I from public, anon, authenticated, service_role',t);
 end loop;
end $$;
revoke all on sequence movio_private.community_comments_id_seq from public, anon, authenticated, service_role;

-- Only the private definer entry points below are executable by authenticated
-- and they derive actor from the session, never from a caller-supplied owner.
create function movio_private.community_actor(require_opt_in boolean) returns uuid
 language plpgsql stable security invoker set search_path='' as $$
declare actor uuid := auth.uid();
begin
 if actor is null or auth.role() is distinct from 'authenticated' or coalesce(auth.jwt()->>'is_anonymous','false')='true' then
  raise exception 'Sign in required' using errcode='42501';
 end if;
 if require_opt_in and not exists(select 1 from movio_private.community_members m where m.user_id=actor and m.opted_in) then
  raise exception 'Community opt-in required' using errcode='42501';
 end if;
 return actor;
end $$;

-- Atomic, concurrency-safe per-account counters; fixed number of actions, not
-- one row per request. Fixed-window rate limiting, not a claim of anti-spam AI.
create function movio_private.community_limit(actor uuid, op text, span interval, capacity integer) returns void
 language plpgsql security invoker set search_path='' as $$
declare ts timestamptz:=clock_timestamp(); n integer;
begin
 insert into movio_private.community_limits as lim(user_id,action,window_start,count)
 values(actor,op,ts,1)
 on conflict(user_id,action) do update
 set window_start=case when lim.window_start<=ts-span then ts else lim.window_start end,
 count=case when lim.window_start<=ts-span then 1 else lim.count+1 end
 where lim.window_start<=ts-span or lim.count<capacity
 returning count into n;
 if n is null then raise exception 'Too many community requests; try again later' using errcode='P0001'; end if;
end $$;

-- Serialize mutating actions with opt-out and account deletion. Returned actor
-- comes only from auth.uid(). Caller cannot post after a concurrent opt-out.
create function movio_private.community_writer() returns uuid
 language plpgsql security invoker set search_path='' as $$
declare actor uuid:=movio_private.community_actor(false); permitted boolean;
begin
 select m.opted_in into permitted from movio_private.community_members m where m.user_id=actor for update;
 if permitted is distinct from true then raise exception 'Community opt-in required' using errcode='42501'; end if;
 return actor;
end $$;

-- Register an official canonical TMDB ID only with a scoped, unexpired HMAC
-- from Go after verifying movie details. This is not an auth token or service key.
create function movio_private.community_verify_film(n integer, proof text) returns void
 language plpgsql security invoker set search_path='' as $$
declare k bytea; expected bytea; actual bytea; expires bigint; ts bigint:=floor(extract(epoch from clock_timestamp())); diff integer:=0; i integer;
begin
 if n is null or n<1 then raise exception 'Invalid film' using errcode='22023'; end if;
 if exists(select 1 from movio_private.community_films f where f.tmdb_id=n) then return; end if;
 if proof is null or char_length(proof)>90 or proof !~ '^v1\.[0-9]{1,12}\.[0-9a-f]{64}$' then
  raise exception 'Verified film proof required' using errcode='22023';
 end if;
 expires:=split_part(proof,'.',2)::bigint;
 if expires<=ts or expires>ts+3600 then raise exception 'Film proof expired or invalid; reopen movie' using errcode='22023'; end if;
 select s.secret into k from movio_private.community_film_secret s where s.singleton;
 if k is null then raise exception 'Community film verification unavailable' using errcode='55000'; end if;
 expected:=extensions.hmac(convert_to('movio-community-film:v1:'||n::text||':'||expires::text,'UTF8'),k,'sha256');
 actual:=decode(split_part(proof,'.',3),'hex');
 for i in 0..31 loop diff:=diff | (get_byte(expected,i) # get_byte(actual,i)); end loop;
 if diff<>0 then raise exception 'Invalid film proof' using errcode='22023'; end if;
 insert into movio_private.community_films(tmdb_id) values(n) on conflict do nothing;
end $$;

create function movio_private.community_me() returns table(alias text,avatar text,opted_in boolean)
 language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=movio_private.community_actor(false);
begin
 return query select m.alias,m.avatar,m.opted_in from movio_private.community_members m where m.user_id=actor;
end $$;
create function movio_private.community_profile(p_alias text,p_avatar text) returns boolean
 language plpgsql security definer set search_path='' as $$
declare actor uuid:=movio_private.community_actor(false); a text:=btrim(coalesce(p_alias,'')); av text:=nullif(p_avatar,'');
begin
 if char_length(a)>40 or octet_length(a)>160 or a ~ '[[:cntrl:]@]' or a ~* '(https?://|www\.)'
  or lower(a)='anonymous viewer' then raise exception 'Invalid public display alias' using errcode='22023'; end if;
 if av is not null and av not in ('orbit','clapper','spark','moon','ghost','reel','mountain','cat') then
  raise exception 'Invalid avatar preset' using errcode='22023'; end if;
 perform movio_private.community_limit(actor,'profile',interval '1 hour',10);
 insert into movio_private.community_members(user_id,alias,avatar,opted_in)
 values(actor,a,av,true) on conflict(user_id) do update set alias=excluded.alias,avatar=excluded.avatar,opted_in=true,updated_at=now();
 return true;
exception when unique_violation then raise exception 'Display alias already in use' using errcode='23505';
end $$;
create function movio_private.community_opt_out() returns boolean
 language plpgsql security definer set search_path='' as $$
declare actor uuid:=movio_private.community_actor(false);
begin
 -- No rate limit on withdrawing visibility. Keep history until owner deletes.
 update movio_private.community_members m set opted_in=false,updated_at=now() where m.user_id=actor;
 return true;
end $$;

create function movio_private.community_comment_add(n integer,proof text,p_body text,p_spoiler boolean,p_parent bigint) returns bigint
 language plpgsql security definer set search_path='' as $$
declare actor uuid:=movio_private.community_writer(); b text:=btrim(coalesce(p_body,'')); cid bigint;
begin
 if n is null or n<1 or b='' or char_length(b)>1000 or octet_length(b)>4000 or b ~ '^[[:space:]]*$' or p_spoiler is null then
  raise exception 'Invalid comment' using errcode='22023'; end if;
 perform movio_private.community_limit(actor,'post_minute',interval '1 minute',6);
 perform movio_private.community_limit(actor,'post_hour',interval '1 hour',40);
 perform movio_private.community_verify_film(n,proof);
 if p_parent is not null and not exists(
  select 1 from movio_private.community_comments c join movio_private.community_members m on m.user_id=c.author_id
  where c.id=p_parent and c.movie_id=n and c.parent_id is null and c.deleted_at is null and c.moderation_state='visible' and m.opted_in
 ) then raise exception 'Reply target not available on this movie' using errcode='22023'; end if;
 insert into movio_private.community_comments(movie_id,author_id,parent_id,body,spoiler)
 values(n,actor,p_parent,b,p_spoiler) returning id into cid;
 return cid;
end $$;
create function movio_private.community_comment_edit(cid bigint,p_body text,p_spoiler boolean) returns boolean
 language plpgsql security definer set search_path='' as $$
declare actor uuid:=movio_private.community_writer(); b text:=btrim(coalesce(p_body,''));
begin
 if b='' or char_length(b)>1000 or octet_length(b)>4000 or b ~ '^[[:space:]]*$' or p_spoiler is null then
  raise exception 'Invalid comment' using errcode='22023'; end if;
 perform movio_private.community_limit(actor,'edit',interval '1 hour',60);
 update movio_private.community_comments c set body=b,spoiler=p_spoiler,updated_at=now()
 where c.id=cid and c.author_id=actor and c.deleted_at is null and c.moderation_state='visible';
 return found;
end $$;
create function movio_private.community_comment_delete(cid bigint) returns boolean
 language plpgsql security definer set search_path='' as $$
declare actor uuid:=movio_private.community_actor(false);
begin
 -- Delete works even after opt-out and for moderated posts; clear body, not
 -- the thread identifier, so surviving replies by other people can remain.
 update movio_private.community_comments c set body=null,spoiler=false,deleted_at=now(),updated_at=now()
 where c.id=cid and c.author_id=actor and c.deleted_at is null;
 if not found then return false; end if;
 delete from movio_private.community_likes l where l.comment_id=cid;
 return true;
end $$;

-- Helper checks comment AND its top-level parent's moderation state; never
-- reveals the reason or author's private account ID to another user.
create function movio_private.community_visible_comment(cid bigint) returns boolean
 language sql stable security invoker set search_path='' as $$
 select exists(select 1 from movio_private.community_comments c
 join movio_private.community_members m on m.user_id=c.author_id
 left join movio_private.community_comments p on p.id=c.parent_id and p.movie_id=c.movie_id
 where c.id=cid and c.deleted_at is null and c.moderation_state='visible' and m.opted_in
 and (p.id is null or p.moderation_state='visible'))
$$;
create function movio_private.community_like(cid bigint,wanted boolean) returns boolean
 language plpgsql security definer set search_path='' as $$
declare actor uuid:=movio_private.community_writer();
begin
 if wanted is null then raise exception 'Invalid reaction' using errcode='22023'; end if;
 perform movio_private.community_limit(actor,'like',interval '1 minute',90);
 if wanted then
  if not movio_private.community_visible_comment(cid) then return false; end if;
  insert into movio_private.community_likes(comment_id,user_id) values(cid,actor) on conflict do nothing;
 else delete from movio_private.community_likes l where l.comment_id=cid and l.user_id=actor; end if;
 return true;
end $$;
create function movio_private.community_rate(n integer,proof text,p_rating numeric) returns boolean
 language plpgsql security definer set search_path='' as $$
declare actor uuid;
begin
 if n is null or n<1 or (p_rating is not null and (p_rating<.5 or p_rating>5 or mod(p_rating,.5)<>0)) then
  raise exception 'Invalid community rating' using errcode='22023'; end if;
 if p_rating is null then
  actor:=movio_private.community_actor(false);
  delete from movio_private.community_ratings r where r.movie_id=n and r.user_id=actor;
  return true;
 end if;
 actor:=movio_private.community_writer();
 perform movio_private.community_limit(actor,'rating',interval '1 minute',30);
 perform movio_private.community_verify_film(n,proof);
 insert into movio_private.community_ratings(movie_id,user_id,rating) values(n,actor,p_rating)
 on conflict(movie_id,user_id) do update set rating=excluded.rating,updated_at=now();
 return true;
end $$;
create function movio_private.community_report(cid bigint,p_reason text) returns boolean
 language plpgsql security definer set search_path='' as $$
declare actor uuid:=movio_private.community_writer(); r text:=btrim(coalesce(p_reason,''));
begin
 if r='' or char_length(r)>200 or octet_length(r)>800 or r ~ '^[[:space:]]*$' then raise exception 'Invalid report reason' using errcode='22023'; end if;
 perform movio_private.community_limit(actor,'report',interval '1 hour',10);
 if not movio_private.community_visible_comment(cid) or exists(select 1 from movio_private.community_comments c where c.id=cid and c.author_id=actor) then return false; end if;
 insert into movio_private.community_reports(comment_id,reporter_id,reason) values(cid,actor,r) on conflict do nothing;
 return true;
end $$;

create function movio_private.community_summary(n integer)
 returns table(comment_count bigint,rating_count bigint,average_rating numeric,own_rating numeric)
 language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=movio_private.community_actor(false);
begin
 if n is null or n<1 then raise exception 'Invalid film' using errcode='22023'; end if;
 return query select
 (select count(*) from movio_private.community_comments c join movio_private.community_members m on m.user_id=c.author_id
  left join movio_private.community_comments p on p.id=c.parent_id and p.movie_id=c.movie_id
  where c.movie_id=n and c.deleted_at is null and c.moderation_state='visible' and m.opted_in and (p.id is null or p.moderation_state='visible')),
 count(r.rating),round(avg(r.rating),2), max(r.rating) filter(where r.user_id=actor)
 from movio_private.community_ratings r join movio_private.community_members m on m.user_id=r.user_id
 where r.movie_id=n and m.opted_in;
end $$;

create function movio_private.community_comments_page(n integer,p_parent bigint,p_before bigint,p_limit integer)
 returns table(id bigint,parent_id bigint,body text,spoiler boolean,alias text,avatar text,created_at timestamptz,updated_at timestamptz,mine boolean,like_count bigint,liked boolean,reply_count bigint,reported boolean,deleted boolean)
 language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=movio_private.community_actor(false);
begin
 if n is null or n<1 or p_limit is null or p_limit<1 or p_limit>50 or p_before is not null and p_before<1 then raise exception 'Invalid comment page' using errcode='22023'; end if;
 if p_parent is not null and not exists(select 1 from movio_private.community_comments c where c.id=p_parent and c.movie_id=n and c.parent_id is null and c.moderation_state='visible') then return; end if;
 return query
 with page as (
  select c.*,m.alias as display_alias,m.avatar as display_avatar,
    (c.deleted_at is not null or not coalesce(m.opted_in,false)) as tombstone
  from movio_private.community_comments c left join movio_private.community_members m on m.user_id=c.author_id
  where c.movie_id=n and c.parent_id is not distinct from p_parent and c.moderation_state='visible'
    and (p_before is null or c.id<p_before)
    and ((c.deleted_at is null and m.opted_in) or (c.parent_id is null and exists(
      select 1 from movio_private.community_comments k join movio_private.community_members km on km.user_id=k.author_id
      where k.movie_id=c.movie_id and k.parent_id=c.id and k.deleted_at is null and k.moderation_state='visible' and km.opted_in)))
  order by c.id desc limit p_limit
 )
 select c.id,c.parent_id,case when c.tombstone then null else c.body end,
 case when c.tombstone then false else c.spoiler end,
 case when c.tombstone then null else coalesce(nullif(c.display_alias,''),'Anonymous viewer') end,
 case when c.tombstone then null else c.display_avatar end,
 c.created_at,case when c.tombstone then c.created_at else c.updated_at end,
 not c.tombstone and coalesce(c.author_id=actor,false),
 case when c.tombstone then 0::bigint else likes.n end,
 not c.tombstone and coalesce(likes.mine,false),
 replies.n,not c.tombstone and exists(select 1 from movio_private.community_reports rp where rp.reporter_id=actor and rp.comment_id=c.id),
 c.tombstone
 from page c
 left join lateral (
  select count(*) n,bool_or(l.user_id=actor) mine
  from movio_private.community_likes l join movio_private.community_members m on m.user_id=l.user_id
  where l.comment_id=c.id and m.opted_in
 ) likes on true
 left join lateral (
  select count(*) n from movio_private.community_comments k join movio_private.community_members km on km.user_id=k.author_id
  where k.movie_id=c.movie_id and k.parent_id=c.id and k.deleted_at is null and k.moderation_state='visible' and km.opted_in
 ) replies on true
 order by c.id desc;
end $$;

-- Preserve other people's replies when an auth account is deleted, but erase
-- authored comments' bodies and detach the removed identity before FK actions.
create function movio_private.community_member_delete() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 delete from movio_private.community_likes l using movio_private.community_comments c
 where l.comment_id=c.id and c.author_id=old.user_id;
 update movio_private.community_comments c set body=null,spoiler=false,author_id=null,deleted_at=coalesce(c.deleted_at,now()),updated_at=now()
 where c.author_id=old.user_id;
 return old;
end $$;
create trigger community_member_removed before delete on movio_private.community_members
 for each row execute function movio_private.community_member_delete();

-- No private helper has implicit PUBLIC execution. Only exact user-facing
-- validated operations get EXECUTE; public wrappers themselves are INVOKER.
revoke all on function movio_private.community_actor(boolean) from public, anon, authenticated, service_role;
revoke all on function movio_private.community_limit(uuid,text,interval,integer) from public, anon, authenticated, service_role;
revoke all on function movio_private.community_writer() from public, anon, authenticated, service_role;
revoke all on function movio_private.community_verify_film(integer,text) from public, anon, authenticated, service_role;
revoke all on function movio_private.community_visible_comment(bigint) from public, anon, authenticated, service_role;
revoke all on function movio_private.community_member_delete() from public, anon, authenticated, service_role;
revoke all on function movio_private.community_me() from public, anon, authenticated, service_role;
grant execute on function movio_private.community_me() to authenticated;
create function public.movio_community_me() returns table(alias text,avatar text,opted_in boolean)
 language sql stable security invoker set search_path='' as $$
 select * from movio_private.community_me()
$$;
revoke all on function public.movio_community_me() from public, anon, authenticated, service_role;
grant execute on function public.movio_community_me() to authenticated;
revoke all on function movio_private.community_profile(text,text) from public, anon, authenticated, service_role;
grant execute on function movio_private.community_profile(text,text) to authenticated;
create function public.movio_community_profile(public_alias text,avatar_id text) returns boolean
 language sql volatile security invoker set search_path='' as $$
 select movio_private.community_profile(public_alias,avatar_id)
$$;
revoke all on function public.movio_community_profile(text,text) from public, anon, authenticated, service_role;
grant execute on function public.movio_community_profile(text,text) to authenticated;
revoke all on function movio_private.community_opt_out() from public, anon, authenticated, service_role;
grant execute on function movio_private.community_opt_out() to authenticated;
create function public.movio_community_opt_out() returns boolean
 language sql volatile security invoker set search_path='' as $$
 select movio_private.community_opt_out()
$$;
revoke all on function public.movio_community_opt_out() from public, anon, authenticated, service_role;
grant execute on function public.movio_community_opt_out() to authenticated;
revoke all on function movio_private.community_summary(integer) from public, anon, authenticated, service_role;
grant execute on function movio_private.community_summary(integer) to authenticated;
create function public.movio_community_summary(movie_id integer) returns table(comment_count bigint,rating_count bigint,average_rating numeric,own_rating numeric)
 language sql stable security invoker set search_path='' as $$
 select * from movio_private.community_summary(movie_id)
$$;
revoke all on function public.movio_community_summary(integer) from public, anon, authenticated, service_role;
grant execute on function public.movio_community_summary(integer) to authenticated;
revoke all on function movio_private.community_comments_page(integer,bigint,bigint,integer) from public, anon, authenticated, service_role;
grant execute on function movio_private.community_comments_page(integer,bigint,bigint,integer) to authenticated;
-- Named RPC parent_id overlaps a returned field, so use an explicit sanitized
-- composite result instead of duplicate OUT parameter names.
create type public.movio_community_comment_row as (
 id bigint,parent_id bigint,body text,spoiler boolean,alias text,avatar text,created_at timestamptz,
 updated_at timestamptz,mine boolean,like_count bigint,liked boolean,reply_count bigint,reported boolean,deleted boolean
);
revoke all on type public.movio_community_comment_row from public, anon, authenticated, service_role;
grant usage on type public.movio_community_comment_row to authenticated;
create function public.movio_community_comments(movie_id integer,parent_id bigint default null,before_id bigint default null,limit_count integer default 20) returns setof public.movio_community_comment_row
 language sql stable security invoker set search_path='' as $$
 select * from movio_private.community_comments_page(movie_id,parent_id,before_id,limit_count)
$$;
revoke all on function public.movio_community_comments(integer,bigint,bigint,integer) from public, anon, authenticated, service_role;
grant execute on function public.movio_community_comments(integer,bigint,bigint,integer) to authenticated;
revoke all on function movio_private.community_comment_add(integer,text,text,boolean,bigint) from public, anon, authenticated, service_role;
grant execute on function movio_private.community_comment_add(integer,text,text,boolean,bigint) to authenticated;
create function public.movio_community_comment_add(movie_id integer,film_proof text,body text,spoiler boolean,parent_id bigint default null) returns bigint
 language sql volatile security invoker set search_path='' as $$
 select movio_private.community_comment_add(movie_id,film_proof,body,spoiler,parent_id)
$$;
revoke all on function public.movio_community_comment_add(integer,text,text,boolean,bigint) from public, anon, authenticated, service_role;
grant execute on function public.movio_community_comment_add(integer,text,text,boolean,bigint) to authenticated;
revoke all on function movio_private.community_comment_edit(bigint,text,boolean) from public, anon, authenticated, service_role;
grant execute on function movio_private.community_comment_edit(bigint,text,boolean) to authenticated;
create function public.movio_community_comment_edit(comment_id bigint,body text,spoiler boolean) returns boolean
 language sql volatile security invoker set search_path='' as $$
 select movio_private.community_comment_edit(comment_id,body,spoiler)
$$;
revoke all on function public.movio_community_comment_edit(bigint,text,boolean) from public, anon, authenticated, service_role;
grant execute on function public.movio_community_comment_edit(bigint,text,boolean) to authenticated;
revoke all on function movio_private.community_comment_delete(bigint) from public, anon, authenticated, service_role;
grant execute on function movio_private.community_comment_delete(bigint) to authenticated;
create function public.movio_community_comment_delete(comment_id bigint) returns boolean
 language sql volatile security invoker set search_path='' as $$
 select movio_private.community_comment_delete(comment_id)
$$;
revoke all on function public.movio_community_comment_delete(bigint) from public, anon, authenticated, service_role;
grant execute on function public.movio_community_comment_delete(bigint) to authenticated;
revoke all on function movio_private.community_like(bigint,boolean) from public, anon, authenticated, service_role;
grant execute on function movio_private.community_like(bigint,boolean) to authenticated;
create function public.movio_community_like(comment_id bigint,liked boolean) returns boolean
 language sql volatile security invoker set search_path='' as $$
 select movio_private.community_like(comment_id,liked)
$$;
revoke all on function public.movio_community_like(bigint,boolean) from public, anon, authenticated, service_role;
grant execute on function public.movio_community_like(bigint,boolean) to authenticated;
revoke all on function movio_private.community_rate(integer,text,numeric) from public, anon, authenticated, service_role;
grant execute on function movio_private.community_rate(integer,text,numeric) to authenticated;
create function public.movio_community_rate(movie_id integer,film_proof text,rating numeric) returns boolean
 language sql volatile security invoker set search_path='' as $$
 select movio_private.community_rate(movie_id,film_proof,rating)
$$;
revoke all on function public.movio_community_rate(integer,text,numeric) from public, anon, authenticated, service_role;
grant execute on function public.movio_community_rate(integer,text,numeric) to authenticated;
revoke all on function movio_private.community_report(bigint,text) from public, anon, authenticated, service_role;
grant execute on function movio_private.community_report(bigint,text) to authenticated;
create function public.movio_community_report(comment_id bigint,reason text) returns boolean
 language sql volatile security invoker set search_path='' as $$
 select movio_private.community_report(comment_id,reason)
$$;
revoke all on function public.movio_community_report(bigint,text) from public, anon, authenticated, service_role;
grant execute on function public.movio_community_report(bigint,text) to authenticated;
commit;
