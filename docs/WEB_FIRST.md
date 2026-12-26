# Movio web-first direction

Movio is a responsive web app. The Android pilot remains historical and is not part of ongoing releases. The Go HTTP server embeds the web frontend. Local guest mode works without hosted credentials.

- The discovery screen is one immersive portrait card with vertical next/previous gestures, physical spring motion, poster artwork, compact actions and a detail view.
- IMDb links resolve only a verified person identifier belonging to the film's cast. Missing identifiers are not guessed.
- Dynamic discovery and explicit title search use optional server-side TMDB access. The 45 locally curated films remain an offline fallback, not the cap. Personal ratings, notes, and raw imports are not sent to TMDB. A live query is subject to provider limits and unavailable fields.
- Official trailer references open on the provider's site. A local preview player is intended only for eligible silent or authorized material supplied by its user; the app never fetches, downloads, republishes or automatically embeds ordinary protected movie trailers.
- Accounts use optional email/password through Supabase Auth, eligible user-controlled library data is synced via row-level security and version-checked writes. Setup is required before accounts can be used on the deployed preview; no service key belongs in the browser or repository.
- Retain an owner-only private Preview deployment while the present personal, noncommercial TMDB token is configured. Do not make it publicly available, even if a Supabase account can sign into the app. Public release requires suitable provider approval and licensing.
- The performance report distinguishes actual measured local controlled benchmarks from the live provider and does not promise a uniform multiplier; network, cache state, and animation settings affect results.

See the main README, implementation tests, and the account setup guide for the concrete configuration.
