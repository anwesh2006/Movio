# Film/reel likes

`supabase/migrations/20261229_movio_film_likes.sql` adds one normalized
private relation, `movio_private.community_film_likes`. It references the
verified canonical film and the opted-in community member; the composite
primary key prevents duplicate reactions; member deletion cascades. It is
entirely separate from comment likes, ratings and private account/diary state.

Both RPCs are POST endpoints through the authenticated Supabase client:

| RPC | Body | Result |
| --- | --- | --- |
| `movio_community_film_likes` | `{movie_id}` | `[{like_count,liked}]` |
| `movio_community_film_like` | `{movie_id,film_proof,wanted}` | `[{like_count,liked}]` |

Use the verified canonical numeric TMDB ID (`tmdbId`) and optional short-lived
`communityProof` from the movie-details API. Adding a like to a film not yet
registered requires valid proof. An existing verified film does not require
another proof. Unlike is a no-op on an unknown film; it does not create a film.
Send boolean `wanted`, not a non-idempotent toggle. Use returned aggregate
count and own flag rather than fabricating counts. Serialize pending reactions
in the browser and discard stale account/film responses after changes.

Read requires a non-anonymous authenticated account; adding requires explicit
community opt-in. Count includes opted-in members only. Opting out suppresses
likes from the visible count; explicitly re-opting in restores retained reactions.
Unliking always remains possible after opt-out and even after an add-rate limit.
A non-member or signed-in non-opted-in member does not automatically share
private identity or data. No actor IDs or likes list are exposed.

Rate limit for add attempts is 90 per account per minute, using the existing
atomic fixed-window helper. The member row lock serializes desired-state
mutations with opt-out. The new table has RLS enabled, no raw role grants,
and no client write policies. Public wrappers are SECURITY INVOKER. Private
definer functions derive identity from the existing guarded actor helper,
have empty search paths and only authenticated execution grants. Deleted
accounts' stale tokens cannot read this new endpoint. No service-role
browser credential.

Test locally using `node tests/film_likes_db_test.mjs` with the pinned PGlite
dependency (install via `npm ci` under tools/auth-client if missing).
No real likes, accounts, keys or external calls used in the test.
For live verification after an administrator applies the migration, execute
`supabase/verification/movio_film_likes.sql` and check the Supabase security
advisors. The verification queries only report schema/grant flags and aggregate
counts, never rows or private account documents.
