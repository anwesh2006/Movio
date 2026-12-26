# Movio normalized community schema

Migration `supabase/migrations/20261228_movio_community.sql` creates independent
normalized private relations. It never reads or changes existing private movie
ratings, profile name, email, diary notes, taste preferences or library snapshots.
Do not expose the `movio_private` schema through the Data API.

- `community_films`: verified canonical numeric TMDB film (one ID per movie;
  alias/seed IDs map to the same official ID).
- `community_members`: explicitly opted-in display alias, selected preset avatar
  and visibility; no account email or private profile fields.
- `community_comments`: body, spoiler, film FK, top-level parent FK constrained
  to same film, edit time, soft deletion, moderation state.
- `community_ratings`: one explicitly shared half-star rating per user/film,
  entirely separate from the private rating.
- `community_likes`: unique owner/comment reaction.
- `community_reports`: private unique reporter/comment, reason, moderation status.
- `community_limits`: fixed-window atomic counters per account/action.
- `community_film_secret`: singleton scoped signing key, not social content
  and never exposed. No JSON state table.

## Provision (administrator only)

Install migration then securely configure the same random 32-byte signing secret
as bytes in `movio_private.community_film_secret(singleton,secret)` (singleton
true) and hex in the Go Preview environment `MOVIO_COMMUNITY_FILM_SECRET`.
Do not log it, commit it, send it to browsers or reuse any other service secret.
No default secret is committed. The app continues to serve verified movie
metadata without it. Unregistered film writes fail closed if the key is absent.
No service-role browser key or credential is needed.

Go's `GET /api/movie` provides `tmdbId` only for an official unambiguous verified
non-adult record and returns a short-lived `communityProof` only with a valid
key. Proof format `v1.<expiry_unix>.<hex_hmac_sha256>`, HMAC message
`movio-community-film:v1:<tmdb_id>:<expiry_unix>`. It expires in 30 minutes,
generated on the HTTP response rather than stored metadata cache. PostgreSQL
checks expiry, bounds, canonical binding and pgcrypto HMAC using a dedicated
secret. Only an already-registered film can accept mutations without proof.

## RPCs (POST /rest/v1/rpc/<name>)

Signed-in non-anonymous accounts can see sanitized community counts/comments
even before opt-in; writing public content requires deliberate opt-in. Each
public function is security invoker, executes a narrow private security definer
with an empty search path and server-derived auth UID, and has explicit
EXECUTE grant only for authenticated users. All private relations have RLS
enabled and no raw client grants. No arbitrary actor-supplied owner parameter.
No reports, user IDs, auth metadata, private profile values or private viewing
history appear in community read results.

| RPC | JSON inputs | Return |
|---|---|---|
| movio_community_me | {} | zero rows or alias, avatar, opted_in |
| movio_community_profile | public_alias, avatar_id | boolean (blank = anonymous) |
| movio_community_opt_out | {} | boolean |
| movio_community_summary | movie_id | one row comment_count (including replies), rating_count, average_rating (null if none), own_rating |
| movio_community_comments | movie_id, parent_id (null root), before_id (null first), limit_count (1–50) | newest-first paginated comment IDs, parent_id, body, spoiler, alias, avatar, created_at, updated_at, mine, like_count, liked, reply_count, reported, deleted |
| movio_community_comment_add | movie_id, film_proof, body, spoiler, parent_id | bigint comment ID |
| movio_community_comment_edit | comment_id, body, spoiler | boolean |
| movio_community_comment_delete | comment_id | boolean |
| movio_community_like | comment_id, liked | boolean |
| movio_community_rate | movie_id, film_proof, rating (null removes) | boolean |
| movio_community_report | comment_id, reason | boolean |

Comment body is 1–1000 characters / 4000 UTF-8 bytes. Reports 1–200 characters /
800 bytes; alias max 40 characters, no control chars, email or URL, unique
case-insensitively when nonanonymous. Comments/replies max 6/minute and 40/hour;
edits 60/hour; likes 90/minute; public ratings 30/minute; reports 10/hour;
profile updates 10/hour. Counters are concurrency-safe. Read pagination max 50.
Do not portray these controls as automated content moderation.

Opt-out hides the account's social alias, ratings, likes, comments immediately;
a root comment with active replies becomes an anonymized tombstone. Explicit
re-opt-in restores remaining non-deleted content. Soft delete clears a body,
keeps replies, and suppresses likes. Auth account removal anonymizes/erases
authored bodies without removing other people's replies. Owner can delete
their own comment and remove their own shared rating even after opt-out.
Moderation administrators may hide a comment and mark a report reviewed via
trusted administrative DB operations only. Hiding a root hides its replies.
No client moderation role or automated review is provided in this private
preview.

## Verify

`node tests/community_db_test.mjs` uses PostgreSQL via PGlite with pgcrypto
and synthetic identities only. `go test ./...` verifies canonical seed/dynamic
mapping, proof scope, expiry and disabled-without-key details. After live
provision, run aggregate-only `supabase/verification/movio_community.sql`
to verify signing-key configured boolean, unchanged private library
round-trip count, no raw client access and safe wrapper grants. Never return
the signing key or actual records. Check Supabase advisors before release.
