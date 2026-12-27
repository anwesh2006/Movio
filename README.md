# Movio

A contextual movie discovery and recommendation engine: learn someone's taste from ratings and favorite films, then use the current mood to pick an eligible shortlist.

**Status:** web-first, noncommercial public pilot at the owner-approved getmovio.vercel.app alias; generated deployment URLs remain protected. The native Android pilot is historical. See [web direction](docs/WEB_FIRST.md) and [catalog behavior](docs/CATALOG.md).

## Run the app

Requirements: **Go 1.27.5+** for the HTTP server; **Node.js 22+** only for the frontend/catalog development and JavaScript tests. No third-party Go packages or paid service is required for the offline catalog.

```bash
go run .
```

Open http://127.0.0.1:4173/. For a standalone executable, run `go build -trimpath -o movio .` (Windows: `movio.exe`). The Go server embeds the exact reviewed frontend; no Node runtime is needed on the server. After editing frontend modules, run `npm ci && npm run build` to regenerate the content-hashed launch bundle and export `dist/`. The checked-in launcher reduces the initial module request chain without replacing modular source.

Open Tune and try "atmospheric slow-burn sci-fi under two hours", swipe up or pass a recommendation, undo, select Interested and save it to your watchlist. Search for a familiar film, mark it watched and give it a rating to change your recommendations. My Movies and the Taste Profile use your own saved data only. Import your own Letterboxd ZIP/CSV or the synthetic export in `tests/fixtures/` to preview, choose matches, confirm and undo.

## What is implemented

- Responsive monochrome web design with full-height Reels-style discovery, four labeled tabs, immersive movie details, weighted gestures, and a spring-driven half-star rating slider.
- **45** locally curated films as an offline fallback plus paginated TMDB discovery and explicit title search when configured. The provider-backed metadata catalog expands the available films; unknown fields and unsupported constraints remain explicit. Runtimes can vary by edition.
- Deterministic intent grammar, editable filters, strict runtime/language/genre checks, explicit unsupported-provider/safety review, content-based taste, diversified ranking, genuine reasons, session Pass/Interested with undo. No LLM is required and no collaborative model is trained yet.
- Guest-local diary, half-star ratings, rewatch dates, private notes, favorites, saved watchlist, durable exclusions, search/aliases, profile, export JSON and data deletion. Optional email/password accounts use Supabase Auth and the private, revision-checked library schema. Guest mode stays local, with explicit migration and validated JSON restore.
- Bounded local ZIP/CSV import with standard deflate or store, CRC verification, exact title/year matching, manual ambiguity resolution, duplicate detection, explicit conflict handling, reversible batches. Imported movie titles outside the pilot catalog are unresolved, not silently added. Raw Letterboxd exports never leave the browser; account sync includes only the resulting saved library when you sign in and choose to copy it. Private reviews are opt-in and **not analyzed**.
- PWA shell works offline after first successful load. Browser installation UI is controlled by each browser.

## Optional approved TMDB metadata integration

Obtain the API read-access token only for permitted use. See https://developer.themoviedb.org/docs/faq for noncommercial terms and required attribution. Set `TMDB_TOKEN` and `MOVIO_PREVIEW_PASSWORD` as **server-only** environment variables using the host's secret settings. The password must be at least 16 characters. Start the private preview with `go run .` or the compiled executable. For HTTPS preview behind a trusted proxy, the username is `movio` and the password is the secret configured by the owner. The same authentication guards the static UI and every metadata route. Do not expose Basic auth over plain HTTP on the Internet. Direct loopback-only development may explicitly set `MOVIO_LOCAL_ONLY=1` instead of a password; never proxy or share that local-only instance.

Never commit a token or send it in a chat. In movie details, **Check trailer & availability** requests a title/year/language-matched record from the official endpoint. It rejects ambiguous matches and shows only official YouTube trailer links, licensed/authorized metadata artwork and country-specific offers from the approved API; it does not download/rehost media. Availability from JustWatch via TMDB is not a playback deep link. The app points at the supplied TMDB watch-options URL. The client sends a known movie ID (and the selected country only for watch options) to the Go adapter. The adapter sends the catalog title/year, not a user history or review, to TMDB. Current offerings are not promised, and stale results are excluded. API access without a live key has been tested with mocked responses only; actual access, metadata correctness depend on the provider. The offline app makes no external requests. Ordinary verified trailer links open on YouTube; only user-selected eligible, authorized clips can autoplay as a local temporary preview.

## Verification

```bash
npm test
go test -race ./...
npm ci
npm run build
# optional local browser test: python -m pip install playwright; python -m playwright install chromium
python tests/browser_smoke.py
```

The JavaScript suite tests parser, runtime boundaries, constraints, recommendation reasoning, reimport/undo/conflicts, safe ZIP handling and motion. Go tests use a local mock upstream to verify strict matching, artwork caching, concurrent deduplication, auth, redirect rejection, response bounds and rate limits; no live credential is needed. Browser smoke covers actual UI, persistence, import, offline, viewport layout and privacy. Results are engineering tests, not measured recommender quality or production performance.

## Next steps (not shipped)

The original [engineering blueprint](docs/ARCHITECTURE.md) remains a historical roadmap. Next: broader licensed catalog enrichment, recommender evaluation, multilingual intent/metadata, production licensing and hosting, privacy reviews and end-to-end multi-user QA. Do not market this local-first demo as a production service or guarantee provider links.

The working name Movio remains subject to branding review. No affiliation with other products using the name; no movie streaming or media rehosting. No private data, provider keys, user reference images, raw benchmark datasets or copyrighted media in this repository.

### Polished discovery preview

The monochrome Lights Out interface uses a small, cancellable damped-spring
helper (stiffness/damping/mass 400/28/0.6 for controls, 240/26/1.1 for the card).
Drag left/right directly, or choose Pass/Interested; distance and velocity
determine acceptance. A short/cancelled/vertical gesture does not consume a
choice. Navigation enters in a capped stagger; reduced-motion settings
disable spring travel and stagger. All motion is transform/opacity/scale.

When the server's optional `TMDB_TOKEN` is set, artwork for visible catalog
films loads using `GET /api/artwork?id=…`. This sends known film IDs only;
reviews, notes, ratings, watch dates, and names stay on-device. The server
strictly matches title, year and original language and accepts only actual
image paths on TMDB's CDN. Ambiguous or unavailable results stay text-only.
Actual images are reserved in stable aspect-ratio surfaces; the dark edge
overlay appears only once a genuine image loads. Trailer and regional watch
options remain separately verified via the existing movie-details adapter.
Never put the token into the browser bundle, client configs or repository.

Run `npm test`, `tests/browser_smoke.py`, and `tests/motion_artwork_smoke.py`
with Playwright and Pillow installed. For both browser suites, provide the compiled Go executable path in `MOVIO_TEST_BINARY` (absolute path). The latter intercepts its network for
synthetic image fixtures and exercises real CDP touch events, lazy artwork,
cancellation, pass/undo, navigation and reduced motion. The prior standalone
Android pilot is still offline-only; this branch is for web design review,
not an Android or public production release.


### Go deployment / security boundary

`go build -trimpath -o movio .` produces one executable with the curated app.
For a small private preview, use an owner-controlled HTTPS tunnel or a host
that accepts a Go binary; keep the service private and inject the token and
password at runtime. The server defaults to loopback. Set HOST only as the
chosen host requires; token-enabled startup fails closed without a password
unless explicitly running loopback-only development or the protected Vercel
Preview mode described below.

An authorized request resolves curated or provider-validated TMDB IDs. Dynamic discovery and explicit search accept only bounded, validated parameters; arbitrary upstream URLs and personal history are rejected. Each matching result is cached for an hour, regional
details for fifteen minutes. There is a per-peer budget, overall request
budget, max five simultaneous provider requests and a seven-second upstream
timeout. The server trusts the socket peer, not supplied forwarding headers.
Metadata response bodies are bounded to 2 MiB. Account configuration, search, filtered discovery and movie-detail responses are no-store; only the generic first page of popular films is briefly cached for startup speed. The token is never returned or logged.

The allowlist is generated from the single frontend catalog. After changing
`public/catalog.mjs`, run `npm run catalog:sync`; builds check drift. The
Go backend replaces the Node HTTP server completely; JavaScript remains only
for the browser UI and frontend/test tooling. Keep generated preview URLs protected. The owner may designate a single noncommercial public alias after verifying attribution, rate bounds and private account isolation. Native Android development has been paused.


#### Personal Vercel Hobby preview

The Go framework preset builds `main.go` + `go.mod`; the server listens on
Vercel's PORT, with the frontend embedded. In your own Vercel project, enable
**All Deployments + Vercel Authentication** and verify an anonymous browser
is denied the homepage and each API route **before enabling TMDB**.

Scope `TMDB_TOKEN` and `MOVIO_PLATFORM_PROTECTED=1` strictly to the Preview
environment. This explicit opt-in works only when Vercel's runtime identifies
itself as `VERCEL=1` and `VERCEL_ENV=preview`. It relies on Vercel's verified
project-level owner access gate, avoiding a second login. A production
runtime, other host or missing opt-in still requires a strong app-level
preview password or loopback-only development. The owner has explicitly authorized a narrowly scoped Deployment Protection Exception for `getmovio.vercel.app`; the project-wide Vercel Authentication setting remains enabled for generated preview URLs. Do not disable protection for all deployments. This public pilot is noncommercial and uses TMDB attribution in About/Credits. Supabase authentication and row-level security still control account records. Secrets should be
sensitive server-side environment variables, never source files. Verify the
signed-out protections on every generated preview, including direct API paths,
then verify the intended public alias separately. The in-memory
limits/cache are per function process/instance, not a cross-instance quota.

TMDB approved compact SVG is stored unmodified in `public/tmdb-attribution.svg`, from the provider's official [Logos & Attribution](https://www.themoviedb.org/about/logos-attribution) page; used in About/Credits only when metadata is enabled.


Canonical identity resolution: Arrival (2016) is pinned to the verified
[official TMDB record 329865](https://www.themoviedb.org/movie/329865-arrival).
Even pinned IDs must match runtime provider title, original language, director
and release year (including official regional release-date records). Generic
ambiguous searches verify at most four candidates by credits; if the initial
year-scoped search finds none, exactly one title-only search is allowed before
strict verification. A missing, contradictory, ambiguous or failed identity
lookup never produces guessed art. Upstream requests remain bounded.

### Cinematic poster-deck preview

The private preview adapts the supplied movie-app reference into a monochrome
portrait ticket: a single pale frame, actual catalog poster, genuine adjacent
recommendations, title, genres, TMDB audience score when available and direct
Pass/Interested controls. A compact height-aware version fits short devices;
Undo appears in the header after a choice. Movie details use full-bleed
artwork with edge fade, the verified official trailer, local diary/watchlist
actions and a horizontal cast strip. Cast names and headshots are returned
only from the same verified TMDB movie details response (at most eight).
No watch, ticket or cast feature is fabricated. Metadata is loaded only for
visible artwork or an opened film, and late metadata patches media/credits
without destroying an unsaved diary draft. All scoring is explicitly labeled
TMDB /10 or the viewer's local /5; unavailable scores are omitted.

Run `tests/reference_layout_smoke.py` with the same Go binary environment as
the browser smoke tests. It verifies real rendered layouts and touch targets
at 320×640, 390×844, 430×932 and desktop, using intentionally labeled
synthetic fixture media. Those fixture images are never shipped.


## Web-first update

- [Reels-style interface and rating physics](docs/WEB_REELS.md)
- [Dynamic catalog and verified IMDb links](docs/CATALOG.md)
- [Supabase email/password accounts setup](docs/SUPABASE-ACCOUNTS.md)
- [Performance benchmarks](docs/benchmarks/README.md)

This preview remains private under the owner’s personal/noncommercial TMDB access. Google OAuth and further Android releases are deliberately out of scope.

### Account and search refinement

The Profile header contains only a circular avatar and a clear profile identity. A signed-in user without a chosen display name is shown as "Your profile", not a guest. Email sign-up and sign-in are dedicated screens, with an explicit confirmation screen; display name and optional preset avatar are account preferences. Search automatically debounces intentional title queries and presents one catalog without local-count badges; offline results remain available if configured metadata is unavailable.

The live database is backward-compatibly normalized: see [normalized database](docs/NORMALIZED_DATABASE.md). All existing revision-checked writes update normalized owner tables in the same transaction, and new browsers read via the normalized RPC. The original library snapshot remains the lossless rollback/compatibility source. Account and media access remain owner-only for the private preview.

### Cinematic Home, blind Discover and community

The approved plum-to-black and pink-purple theme applies to Home, category browsing, the floating navigation, the blind Discover feed, revealed Details, account screens and Community. Home's movie posters and carousel use the actual configured catalog; no fictional prototype data is deployed. Discover hides title, cast, reasons and provider links until right-swipe/reveal, advances vertically and has no left-swipe choice. A real official trailer remains an external link; only eligible user-authorized local clips can autoplay inline. Community is a separate authenticated, explicitly opted-in social layer, with [normalized tables and privacy safeguards](docs/COMMUNITY_DATABASE.md); private diary ratings and notes are never published.

Revealed details show the existing TMDB rating and separately labeled community rating. Verified IMDb and Letterboxd links and Rotten Tomatoes title/year search links are navigation, not fabricated scores. The [official Letterboxd rating histogram](https://letterboxd.com/about/embed-our-ratings/) appears only after deliberate click and is isolated in a rating-only sandboxed frame. No IMDb or Rotten Tomatoes score scraping or automatic provider-page requests are performed.
