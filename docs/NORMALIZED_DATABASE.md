# Movio cloud database: normalized library

Migration: `supabase/migrations/20261227_movio_normalized.sql`.

## Tables and data model

Every relation is owner scoped and cascades with account deletion. Film IDs are the
same stable catalog IDs used by Movio, including `tmdb-...`. No new shared,
client-authored film catalog is created.

| Relation | Stored fields |
|---|---|
| movio_profiles | Account library owner, display name, region, optional avatar preset |
| movio_recommendation_preferences | One preference value (genre, story trait, language, or avoided genre) per row |
| movio_favorites | Ordered favorite film IDs |
| movio_movie_state | Movie ID, watched/hidden state, individual row revision and last edit timestamp |
| movio_ratings | One half-star-step personal rating per rated movie |
| movio_watchlists | One row per watchlist membership |
| movio_diary | One row per viewing date; typed PostgreSQL date for analytics, original string and ordering for round-trip |
| movio_diary_notes | One private note per movie |
| movio_imports | One import batch with date, metrics and undo state |
| movio_import_keys | Ordered deduplication keys per import |
| movio_import_before | Historical per-film undo checkpoint (JSON only for the historical checkpoint, not the current film data) |
| movio_import_changes | Film and post-import revision used by safe undo |
| movio_remote_films | Account-scoped cached TMDB descriptor fields, not authoritative provider data |
| movio_remote_film_tags | Ordered genres, aliases, and traits of cached remote descriptors |

The existing product only records one review/note per movie, not a note per
screening, and does not record a watchlist insertion date. The migration does
not invent these values.

## Compatibility and integrity

`movio_libraries` remains the exact legacy revision-checked write envelope and
lossless compatibility snapshot. Existing browser versions continue to read it
and use the unchanged `movio_save_library(expected_revision,new_document)` RPC.
The new browser reads `movio_read_library()` (POST to PostgREST with `{}`), a
security-invoker reconstruction using the normalized profile, preference,
rating, watchlist, diary, movie-state, import and remote-descriptor data.
Unknown future fields and unexpected legacy nested types are retained
unchanged in the original envelope. New clients fall back to the old owner
read only when PostgREST reports the read RPC absent (404/PGRST202), **not** on
an authorization, network or database failure.

Every successful legacy or new save atomically updates the corresponding
normalized tables via the internal AFTER trigger. A stale revision performs
no write. A failed child write rolls back both the old document and all
projection changes. The migration holds a SHARE ROW EXCLUSIVE lock on the
small library table throughout backfill, excluding saves while installing the
trigger. It verifies exact JSONB and revision reconstruction of each existing
row before committing. It never changes existing revisions or timestamps.

The browser roles have explicit SELECT grants only on normalized relations.
Each table enables RLS with a policy comparing the authenticated user ID to
the row owner. No direct client mutation is granted; the original save RPC
is the sole client mutation route. The internal trigger function has an empty
search_path, references qualified objects, takes owner ID from NEW, and has
no client EXECUTE grant. Keep the private schema out of Data API exposure.
The new read functions do not bypass RLS. Service-role direct relation
permissions are not enabled.

This is the backward-compatible normalization phase: the original JSON
snapshot is intentionally retained, and projections are refreshed per owner
on the revision-checked save. They are directly queryable relational data
and the new browser reads their values. At larger scale, replace full-owner
refresh with differential updates and eventually retire the compatibility
envelope **only after** old-client retirement, audited backfill and a
separate backup/migration. No such removal is part of this migration.

## Verification

Run the original schema and the new migration in PGlite using inert fixtures:

```sh
cd tools/auth-client
npm ci
cd ../..
node tests/cloud_db_test.mjs
node tests/normalized_db_test.mjs
node --test tests/account.test.mjs
```

The normalized DB test covers pre-existing snapshots and revisions, explicit
avatar/ratings/preferences/watchlist/date/note/import/remote descriptor rows,
date parsing and legacy malformed field retention, unknown-extension roundtrip,
two-account isolation across every relation, anonymous/service denial, private
helper denial, verified projection-backed reads, stale and successful CAS,
deletes/undo-state changes, failed-trigger rollback, and account deletion.

After deployment, run `supabase/verification/movio_normalized.sql` as the DB
administrator to verify exact reconstruction counts, aggregate entity counts
and RLS/grants. The query returns no account IDs or document contents. Run the
Supabase security/performance advisors and test the live signed-in application
through the new read RPC (not with a service-role key).
