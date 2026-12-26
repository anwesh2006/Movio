# Movio

A contextual movie discovery and recommendation engine: learn someone's tastes from their ratings and viewing history, then match their current mood to films worth watching.

**Status:** engineering specification / initial project planning. No production app or benchmark results yet.

## Product direction

- A minimal, swipe-first Discover screen with official trailer previews, short explanations and real Pass / Interested actions.
- Right swipe offers legitimate Watch Now links and Save to Watchlist; left swipe is session-only, not a permanent dislike.
- Personal diary, ratings, reviews, watchlist and preference controls.
- User-approved Letterboxd ZIP/CSV history import, with preview, conflict resolution and privacy controls. No live Letterboxd API integration unless future approved access permits this use.
- Testable hybrid recommendation model combining content, long-term taste, context, explicit feedback, ranking and diversity.

## Design standard

Every visible control performs its stated action, and is usable without swiping via ordinary accessible controls. Keep the interface purposeful: no gratuitous gradients, glow, animation, decorative charts, or dead buttons. Use a consistent theme and prioritize the movie artwork and text. Never show unfinished controls as if they work. A user-supplied design reference will guide the first implementation.

## Engineering

Read [the architecture and requirements](docs/ARCHITECTURE.md) for detailed functional & nonfunctional requirements, importer design, data model, ranking, evaluation and milestones.

The name Movio is a working project name; this project is not affiliated with other products or companies using that name. Public branding needs a separate review before launch. No movie streaming or media rehosting. No private account exports, secrets, or dataset files are committed.

