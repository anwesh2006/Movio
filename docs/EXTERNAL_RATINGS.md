# Other rating sources

The movie-details endpoint returns optional `externalRatings` navigation/widget
URLs only for a verified official TMDB movie response:

- `imdbUrl`: `https://www.imdb.com/title/tt…/`, only when TMDB supplies a valid
  IMDb title identifier (not a name/person identifier). IMDb score is not fetched.
- `letterboxdUrl`: official direct ID mapping
  `https://letterboxd.com/tmdb/<verified_tmdb_id>`.
- `letterboxdEmbedUrl`: official **ratings-only** embed
  `https://embed.letterboxd.com/tmdb/<verified_tmdb_id>/embed-histogram/`.
  Offer this on explicit user click only. Sandbox without script, form, popup,
  or same-origin privileges; use referrerpolicy=no-referrer. Give the chart
  adequate width/height without hiding the title or logo. Provide independent
  fallback link if the third-party frame is blocked or a film is not represented.
- `rottenTomatoesSearchUrl`: `https://www.rottentomatoes.com/search?search=…`.
  Search uses URL-encoded verified metadata title and, when available, earliest
  release year. It is a **search**, not a verified Rotten Tomatoes film identity.
  Never construct a guessed direct slug. Rotten Tomatoes score is not fetched.

Sources and access rules checked December 2026:

- [TMDB movie-details reference](https://developer.themoviedb.org/reference/movie-details)
  and [official v3 OpenAPI schema](https://developer.themoviedb.org/openapi/tmdb-api.json)
  define the top-level `imdb_id` field. Metadata lookup is already licensed
  for the existing non-commercial personal preview.
- [Letterboxd FAQ](https://letterboxd.com/faq/) documents movie ID redirects;
  [ratings embed guide](https://letterboxd.com/about/embed-our-ratings/) explicitly
  permits the small ratings-only iframe by TMDB ID. The guide permits width
  in pixels or percent and adequate auto/fixed height. The official sample
  returns the film title/year, histogram, weighted rating and links in
  server-rendered HTML; no need to request third-party scripts on our page.
  Use a sandboxed frame and a fallback link. [Letterboxd terms](https://letterboxd.com/terms-of-use/)
  prohibit automated data collection outside authorized uses. No scraping.
- [IMDb software data rules](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX)
  permit limited personal non-commercial use only from official datasets,
  restrict republication/database uses, and prohibit scraping.
  [IMDb Ratings Plugin guidance](https://help.imdb.com/article/imdb/track-movies-tv/can-i-use-your-ratings-on-my-website/GU66FTMF7DHVZBHZ)
  says the old widget is no longer maintained/supported and is on a deprecation
  path. An IMDb dataset re-publication on a shared community application is
  not implemented. Licensing would be needed for a supported score feed.
- [Rotten Tomatoes licensing](https://www.rottentomatoes.com/help_desk/licensing)
  requires a proposal for data/brand use. Its
  [terms](https://www.rottentomatoes.com/policies/terms-of-use) prohibit
  automated data extraction without approval. Only user-initiated website
  search offered; no score, logo, or critic review copied.

Movie-details builds URLs locally from the **same** verified TMDB data already
fetched and cached. It makes zero additional upstream requests; no visitor's
data or private library information is sent. No fake score placeholders;
label missing IMDb/Rotten Tomatoes scores explicitly and distinguish both
from live TMDB vote average and Movio's own community rating. No DB changes.
