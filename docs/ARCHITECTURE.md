# Product and engineering blueprint

**Goal:** help someone find a film they actually want to watch in under a minute, using long-term taste plus what they want right now. The distinguishing feature is the quality and faithfulness of recommendations, measured against simpler systems, rather than merely the presence of AI.

**Design principle:** suggest a small, adaptive deck, not an overwhelming catalog. The film is always the focus. The product is a movie discovery/diary app, not a video streaming service. Movio is the working project name; public branding remains subject to review.

**Scope:** responsive installable web app; optional account; Letterboxd export import; watch history, ratings, personal reviews, watchlist, swipe discovery, legitimate where-to-watch links, preference controls. TV shows, social feeds, group mode and live third-party sync are later phases.

# 1. Product experience

**First visit:** choose country, optional streaming subscriptions, choose import or rate a handful of familiar films. Guests may skip onboarding and immediately enter a mood prompt.

**Import:** download one's own Letterboxd export ZIP, upload it, choose categories, preview matched/unmatched titles and confirm. Generate taste profile from ratings, with optional private review analysis. Do not require the user to start over.

**Discover:** one editable prompt (e.g., “a clever Hindi thriller under two hours, no horror”), editable filter chips, and the first movie card of a ranked shortlist. The card has an official trailer preview above title, release year, runtime, language, spoiler-free synopsis, availability and one or two grounded match reasons. No autoplay; load the provider's official embedded player only on tap. If no trailer is available, use permitted artwork or a clean text card. Pause the player whenever the card changes.

**Swipe left:** pass for this session. Offer optional “Not for me” as explicit durable negative feedback. **Swipe right:** show Watch Now (legitimate provider links, if verified available) or Save to Watchlist. Right swipe signals interest, not a completed watch. Buttons and keyboard equivalents offer the same actions. Undo an accidental swipe. No duplicate films within an active deck. Refresh after feedback without emitting redundant cards.

**My movies:** watched, diary with dated rewatches, half-star ratings, notes/reviews and watchlist; delete and edit. Show private taste profile, rating history and editable preference factors.

**Search:** identify movie by localized/original title, year, language and director. Distinguish remakes. Movie detail opens from any card. Near-term focus: fewer decisions, more precise results.

# 2. Functional requirements and acceptance criteria

- FR01 — Optional account and guest session. Guest can get recommendations without rating; signed-in diary syncs across devices. Explicitly confirm guest-state transfer, including potential conflicts.
- FR02 — Cold-start onboarding. Five searchable favorite films, optional likes/dislikes and skip. “Not seen” never counts as dislike.
- FR03 — Catalog and search. Resolve aliases, remakes and localized title searches against canonical IDs. Unknown runtime or language remains null.
- FR04 — Library. Mark watched unrated, rate 0.5–5 stars, log rewatches, save/un-save and edit private review. A rating edit replaces, not duplicates, current preference. Watchlist is distinct from history.
- FR05 — Letterboxd import. Support user-provided ZIP and individual watched, ratings, diary, reviews and watchlist CSV files. Opt in to review analysis separately; preview and correct ambiguous mappings. Repeated import never duplicates a watch or silently overwrites a newer local edit. Report imported, skipped, unresolved counts; batch undo.
- FR06 — Intent request. Convert plain text or structured filters into validated hard and soft criteria; display editable interpretation. Request one clarification only if ambiguity affects eligibility.
- FR07 — Adaptive card deck. Generate up to three initial eligible films; replenish on demand, updating for session feedback. Exclude watched by default unless rewatch explicitly enabled. No repeated, hidden or permanently rejected film.
- FR08 — Trailer. Show official trailer when available, with consent-aware external embed and poster fallback. Never download, rehost, guarantee playback, or auto-open a streaming site on swipe.
- FR09 — Swipe/right action. Left passes for this session; right indicates interest and presents Watch Now or Save. Permanent dislikes require explicit choice. Undo restores card eligibility and reverses its signal. No swipe misinterpreted as rating or watch completion.
- FR10 — Evidence-backed explanations. Reasons come from actual matched preferences, rated anchors and known metadata. Unrated watch cannot be described as loved. No fake match percentage or fabricated story facts.
- FR11 — Empty results. Return fewer cards or ask permission to relax a specified criterion. Never silently relax hard rules or assume missing metadata passes.
- FR12 — Where to watch. Country-specific subscription, rent, buy or ad-supported type; source and timestamp. Strict provider filter requires currently valid evidence.
- FR13 — Privacy controls. Export and delete personal records; undo imported batch; private-by-default preferences and reviews. Keep prompts out of analytics; optional private session does not update long-term profile.
- FR14 — Operator tools. Inspect ingestion failures, stale offers, ambiguous matches and model performance; roll back ranker artifacts without reverting personal diary.
- FR15 (later) — Social features. Explicit audiences for sharing, spoiler controls, block/report, group watch constraints/vetoes. Private history not disclosed to other members.

# 3. Architecture

```mermaid
flowchart TD
  A[Responsive React PWA] --> B[Authenticated application API]
  A --> I[Client-side Letterboxd ZIP preview]
  I --> B
  B --> C[Catalog and library modules]
  B --> D[Validated intent parser]
  B --> E[Feedback and import modules]
  C --> P[(PostgreSQL)]
  E --> P
  D --> F[Hard eligibility filter]
  F --> G[Candidate retrieval]
  P --> G
  G --> H[Context and taste scoring]
  H --> J[Diversity and final constraint check]
  J --> K[Evidence-backed explanations]
  K --> A
  L[Metadata adapter and offline Python jobs] --> P
  M[Offline evaluation and model registry] --> P
```

**Proposed stack:** React + TypeScript PWA, accessible swipe controls with ordinary buttons, Supabase Auth/Postgres/Edge Functions, Cloudflare static assets. Python CLI for batch ingestion, offline research evaluation and later model training. SQL full-text and conventional indexes first; pgvector only when semantic retrieval demonstrates improvement. No always-on GPU, Kafka, Redis or dedicated vector service for the initial 2,000–5,000-film prototype.

Use a modular monolith and well-defined boundaries: catalog, identity, importer, library, recommendation, sessions, feedback, evaluation. All provider keys server-side. Cache allowed metadata; do not make expensive external calls on every swipe. Provider adapters are replaceable; explicit schema/version for each artifact. A local synthetic catalog and seeded profile should run without any API-key dependency.

# 4. Letterboxd import and review signals

Letterboxd's [current API access page](https://letterboxd.com/api-beta/access/) excludes recommendation and LLM projects. Its official [account export](https://letterboxd.com/user/exportdata/) returns a ZIP with CSV documents. User-approved plan: **CSV-first, no scraping or account credentials; API only if access terms later permit this use.** An import is not automatic sync. Users can re-export and upload later.

Pipeline:

1. Parse on the client when practical; inspect only allowlisted categories. Reject unsafe ZIP paths, excessive compressed/decompressed size, entry counts, malformed CSV and unsupported versions. Ignore account/profile data, deleted content, unrelated private lists, and files the user did not select. Do not persist the archive. Treat imported text and HTML as untrusted.
2. Normalize Unicode titles, release years, dates, ratings in half-stars, source identifiers and record types. Distinguish the date a film was marked watched from an actual diary watch date; do not invent dates. Source identifiers are opaque strings: never automatically fetch arbitrary URLs embedded in an import.
3. Identify titles using existing verified mappings or authorized TMDB searches; use title/year/original title for candidates. Quarantine ambiguous records including remakes, untranslated titles and missing dates. Let user resolve or skip; never silently map a plausible wrong film.
4. Preview exact import plan: new records, conflicts, unmatched titles, fields selected. Commit selected normalized records transactionally in bounded chunks. Stable fingerprints and owner-scoped provenance make retry/reimport safe. Import never overwrites a newer local rating or deleted record without user confirmation. Batch undo removes only changes owned by that batch and preserves subsequent edits.
5. Build taste anchors from explicit ratings and optional reviews. Review text is private and excluded from analytics. Optional review interpretation extracts *opinion about specific traits* (e.g. praised slow suspense, disliked ending), not generic sentiment. Negation, mixed opinions, sarcasm, multiple languages and lack of confidence are explicit uncertainty cases. Low-confidence text signals get no weight. Raw review text never leaves the system for external inference unless the user explicitly opts in and knows the provider/data sent. No training on private reviews without separate opt-in.
6. Rebuild profile and show first recommendations. Imported watched-but-unrated films are used to exclude repeats, not automatically treated as liked.

Tests: quoted multiline CSV, Unicode and comma titles, partial missing files, null rating, diary rewatches, two imports of same ZIP, changed source ratings, local conflict, duplicate same-day rewatches, deleted-content exclusion, hostile archive/HTML, no cross-account leakage, and cancellation/retry. Report successful and unresolved row counts, not fabricated 100% match.

# 5. The recommendation engine

## A. Validated intent contract

Turn “a clever Hindi thriller under two hours, no horror” into hard runtime <120, original language hi (clarify dubbed vs original if needed), thriller include, horror exclude, seen exclude; soft trait puzzle-like. Exact boundary: 119 passes, 120 fails, null fails strict filter. “At most two hours” uses ≤120; “around two hours” is soft. “Not tonight” never persists to long-term taste. Unknown/unverifiable criteria (such as absence of jump scares) cannot be certified from missing tags.

Start with dictionary/grammar, structured controls and a small curated mood taxonomy (light/heavy, warm/bleak, tense/relaxed, slow/fast, dialogue/action). Test Hinglish and multilingual synonyms. Later an LLM or local model may parse language into the exact validated schema with timeout/fallback to chips. It may not invent films, generate executable queries, decide availability or silently relax rules.

## B. Candidate retrieval

1. Hard-filter eligible movies by known metadata, seen policy, exclusion list, region/access and session passes. For large catalogs prefilter retrieval or deliberately overfetch/recheck; a globally chosen top 100 followed by filtering biases niche languages.
2. Retrieve and union independently: nearest content matches to multiple positively rated anchors; mood/theme/tag similarity; language/region-aware quality-adjusted popular films; optional consented item-to-item collaborative neighbors. Exclude duplicate canonical IDs.
3. For new releases, content features work before ratings exist. For sparse users, rely primarily on current request; avoid guessing based on demographics.
4. Maintain a positive and negative profile, multiple taste clusters (rather than one averaged vector), recent and durable preferences. Explicit ratings outweigh clicks. Correct for each user's rating scale and shrink estimates with few observations. Normalize prolific people/genres and popularity. Rating confidence rises with number of distinct observations; a single watch is not a love signal.

## C. Ranking and adaptive swipe

Normalize each candidate score into comparable ranges. A transparent first hypothesis:

`score = 0.50 * session_match + 0.30 * taste_match + 0.10 * collaborative_support + 0.10 * quality_prior - exposure_penalty`

Weights are a starting point, **not measured optimal weights or probabilities**. Redistribute missing-channel weight. Change priority for vague/discovery requests and sparse history. Smooth audience ratings by vote count. Collaborative score remains disabled if sparsity or testing shows no improvement. Optional review features affect taste only when supported by evidence. Use content features for item cold start.

Rerank with maximal marginal relevance: reward candidate score and penalize similarity to already-selected cards, within relevance floor. Make diversity adjustable with “Surprise me.” Do final hard constraint assertion after reranking. Keep the high-ranked first card; if user passes, choose a meaningfully different direction while maintaining all constraints. Session pass signal is weak/temporary; explicit durable dislike strongest negative. Right swipe is mild interest; explicit rating after watch is strong evidence. Replay/retry idempotent. On watch/rating/hide, immediately increment profile version; cache key includes user, intent, session feedback, model/catalog/profile versions. Avoid stale cross-user results.

## D. Explain

Record actual reason codes, source and confidence for every result. Render one or two factual explanations: “You've rated several dialogue-led mysteries highly,” “118 minutes and original Hindi,” or “Matches your current slow-burn request.” Quote or expose private reviews only to their owner and only if deliberately enabled. No invented metrics or false promise of enjoyment.

# 6. Data model, API and operational boundaries

**Catalog:** movies(id, title, original_title, release_year, runtime, language, metadata_version); external_ids(source, external_id unique, movie_id); aliases; facets(movie_id, facet, value, confidence, provenance, updated_at); people/credits; trailers(movie_id, provider, external_id, language, official, verified_at); offers(movie_id, country, provider, monetization, checked_at, expires_at, source_url). Null ≠ absent/zero; use canonical IDs. Index title FTS, external IDs and offers(country, provider, kind, expires_at).

**Owner data:** library(user_id, movie_id unique-per-owner, watched, rating, watchlist, hidden, updated_at, version); watch_events(id, user_id, movie_id, actual_watch_date nullable, source, idempotency_key); reviews(id, user_id, movie_id, text, spoiler, optional interpretation, provenance); preferences; import_batches(id, owner, status, manifest_summary); import_records(batch_id, fingerprint, target_id, prior_version, status).

**Recommendation:** sessions(id, owner or ephemeral guest, expires_at, intent); requests(id, session, catalog/model/profile versions, outcome); impressions(request_id, movie_id, rank, reason_codes); feedback(event_id, impression_id, owner, scope, type, idempotency_key); model_artifacts(version, schema, snapshot, built_at, evaluation_ref, status); ingestion_runs(source, cursor, outcome).

API surface:

- GET /movies/search?q=&cursor=; GET /movies/:id; GET /movies/:id/offers?country=
- PUT /me/library/:id (rating, seen, watchlist, hide); POST /me/watches; DELETE /me/watches/:id; PUT/DELETE /me/reviews/:id
- POST /imports/preview, POST /imports/:id/confirm, GET /imports/:id/status, POST /imports/:id/undo (owner-authenticated; upload only selected records after client preview)
- POST /recommendations with validated intent and session; return eligible card IDs + reasons, actual model/catalog version, availability, optional relaxation suggestions
- POST /recommendations/:id/feedback (pass, interested, save, choose, dislike, undo). Server validates membership in deck; idempotency key per action.
- GET /me/taste; PATCH /me/preferences; GET /me/export; DELETE /me

Auth provider derives owner ID from validated token, never submitted ID. Row-level security for all personal tables. Validate constraints both at API and storage; version/ETag for updates and idempotency for retryable events. Guests can use local storage until consented sync. Private responses non-shared cache. No public access to raw archives, reviews or profile vectors.

# 7. Metadata, cost and rights

- [TMDB API](https://developer.themoviedb.org/docs/faq): noncommercial use with required attribution; commercial rights require separate agreement. Confirm allowed retention, derived features and model training before bulk ingestion or monetization. Do not commit posters/raw metadata/keys or imply partnership. [Watch providers](https://developer.themoviedb.org/reference/movie-watch-providers) use country-specific JustWatch data with additional attribution; not full playback links. Use supplied source links; no unsupported claims about dubbing. Official trailer embeds use provider-supported player rather than downloading/rehosting.
- Build 2,000–5,000-film balanced pilot, not comprehensive-catalog claims. Respect [TMDB rate limits](https://developer.themoviedb.org/docs/rate-limiting); exponential backoff on 429, checkpoints, last-known permitted cache with freshness. [Daily ID exports](https://developer.themoviedb.org/docs/daily-id-exports) are not complete metadata dumps; [change lists](https://developer.themoviedb.org/docs/tracking-content-changes) can support incremental pulls. Refresh availability separately.
- [MovieLens](https://grouplens.org/datasets/movielens/) is historical research data, not evidence of current availability or mood quality. Select fixed dataset release with checksum, document license. [MovieLens 1M README](https://files.grouplens.org/datasets/movielens/ml-1m-README.txt) restricts commercial use and redistribution; keep research artifacts separate, only use within permission. Private user reviews not a training corpus by default.
- [Supabase Free](https://supabase.com/pricing) advertises 500 MB database and [pausing for low activity](https://supabase.com/docs/guides/platform/free-project-pausing); [Cloudflare static assets](https://developers.cloudflare.com/workers/platform/pricing/) include free static requests, separate dynamic limits. A low-volume, noncommercial pilot can plausibly run without recurring provider fees; not an SLA or guarantee. Track database/index sizes, requests, egress, compute and quota; no automatic plan upgrades. Domain, paid inference, production uptime and commercial metadata license are separate costs.

# 8. Nonfunctional requirements and verification

All numbers below are **proposed acceptance targets**, not achieved metrics.

- NFR01 Eligibility: zero known hard-filter violations on boundary, missing-data, contradiction and stale-offer fixtures; block release on failure.
- NFR02 Latency: warm backend p95 <=800 ms recs and <=300 ms search at 5k films/20 concurrent users; cold starts measured separately. No external synchronous metadata call in card path. Measure mobile UX on realistic connection.
- NFR03 Freshness: next request reflects explicit rating/hide; candidate artifact within 24h initial target. Expired provider records ineligible for strict filter.
- NFR04 Integrity: repeat import/retry/replayed swipe idempotent; prevent lost concurrent updates. Catalog/model artifacts atomically published; preserve last good.
- NFR05 Privacy/security: TLS, proven auth, owner authorization, private-by-default, sanitized rendering, input and ZIP limits, parameterized SQL, no keys or raw prompt/reviews in logs, separate operator audit, request limits and CSP. Test horizontal access attempts; external links and embeds only allowed hosts.
- NFR06 Retention: archive never retained; transient session intent 24h, identifiable impressions 30 days by default proposed; user deletion immediately removes access and schedules linked event/profile/cache purge. Define backup expiry, consent and downstream artifact handling before beta.
- NFR07 Accessibility: target WCAG 2.2 AA, functional keyboard and button alternative to swipe, screen-reader names, visible focus, not color-only, zoom and reduced motion. No autoplay or forced motion.
- NFR08 Reliability: cached permitted catalog if source unavailable; fallback ranker if artifact missing; structured controls if parser unavailable; offline guest diary only; never say unsaved write saved.
- NFR09 Operations: request IDs and versions, stage latency, no-result reasons, stale-offer share, language coverage, blocked imports and persistence errors. Test restore and rollback; no claimed uptime/RPO/RTO beyond measured hosting capability.
- NFR10 Cost: quota alerts and graceful degradation, no automatic paid services. Import bounds and precomputed features limit load.

# 9. Evaluation: make recommendation quality the differentiator

**North-star:** share of valid sessions where user explicitly chooses a listed film for tonight. Measure time-to-decision, empty results, abandonment, saves, watch-link clicks and voluntary post-watch satisfaction separately. A click is not proof they watched.

**Taste ranking:** fixed chronological train/validation/test split. Build user profiles, popularity and neighbors exclusively from prior records. Candidate universe same across baselines; report unavailable historical constraints. Compare popularity-only, content-only, collaborative-only and hybrid with/without review features. Use Recall@10, NDCG@10, coverage, intra-list diversity, popularity concentration and cold/warm/title/language cohort metrics. Include sample size/uncertainty; unlabeled films not known negatives. [LensKit top-N evaluation guidance](https://lenskit.org/latest/guide/evaluation/rankings.html).

**Context quality:** independently label 60–100 mood/constraint prompts spanning Hinglish, exact boundaries, strict vs soft, negation, contradictions, unknown metadata, provider region and rewatch. Score exact hard extraction, strict violations, appropriate clarification/empty results, top-three human relevance, evidence faithfulness. Test examples differing in just one condition. MovieLens cannot evaluate tonight's mood. Blind evaluators to algorithm identity; track disagreement.

**Swipe and review study:** compare ranker with/without session feedback and optional review features on same allowed candidate pool. Review labels include negation, mixed feelings, language and sarcasm. Test first card accuracy and after two passes, not only top-10 recall. Monitor tunnel vision and exposure concentration. In a 10–20-person consented formative pilot compare personalized vs same UI baseline in counterbalanced sessions; record qualified choice, time and later satisfaction. No claim of “best” until measured evidence supports it.

**Competitive benchmark:** [Perfery](https://www.perfery.com/), [Unscored](https://unscored.app/), [What2WatchAI](https://apps.apple.com/in/app/what2watchai-movie-tracker/id6757456389) already overlap with imports and mood/taste discovery; [Movio](https://apps.apple.com/us/app/movio-swipe-your-next-movie/id6795900059) already has a swipe-led movie recommender. Differentiate by evaluating actual quality and adaptation to subjective reviews, preserving hard constraints, and making the next watch decision simpler. Do not claim category first.

# 10. Implementation milestones

1. **Foundation:** settle public branding before launch; establish repository, architecture decisions, fixture catalog, consent and catalog rights. Design cards, taste profile, import preview. Write first 20 intent fixtures and core schema.
2. **Vertical slice:** search -> rate/watch/save -> contextual shortlist -> card reasons -> pass/right/undo -> new results. Owner isolation, guest path, accessible controls, synthetic local run with no service keys.
3. **Letterboxd import:** client ZIP/CSV parsing, reconciliation, preview/confirm, dedup/undo, matched/ambiguous counts, private review handling. Test fixtures and permission isolation. Profile immediately affects cards.
4. **Context and ranking:** structured/grammar parser, candidate engine, content and taste anchors, diversity, provider freshness and optional official trailer embeds. Expand intent gold suite. Baseline vs hybrid benchmarks, tune on validation only. Optional CF and text model behind feature flags.
5. **Beta hardening:** allowed ingestion refresh, budget telemetry, backup/restore, accessibility, deletion, rate limiting, concurrency and load tests. Public beta only after data rights and security gates.
6. **Evaluation & presentation:** small consented pilot, ablations, failure analysis and honest measured results. Demo: import sample history, same user with two different moods gets different eligible cards; pass changes next choice; impossible combination yields transparent relaxation option. Document reproducible benchmark and limitations.

Future: friends/group choice, private shared lists, verified external OAuth adapters when provider grants permission, scalable vector retrieval if justified. Do not expand to scraping, hosting full movies, paid API dependencies or training on imported private text by default.

**Résumé story once measured:** Built a contextual hybrid recommender combining long-term taste and session intent, with a privacy-preserving watch-history import and adaptive swipe feedback. Evaluated against popularity/content baselines using chronological holdout and an independently labeled intent benchmark. Include actual dataset size, latency, strict constraint pass rate, choice-time or ranking lift only after tests and study; no performance metrics or deployment are claimed now.