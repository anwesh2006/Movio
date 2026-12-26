# Live movie catalog (private preview)

The 45 hand-curated records remain an offline fallback. Once configured,
Discover pages through TMDB. Search types locally and sends a query to TMDB
**only on explicit submission**. Ratings, notes, imports and raw mood prompts
are never included. Discovery transmits the numerical runtime bounds, genre
and language filters needed for the requested results.

`GET /api/catalog?mode=discover&page=1` returns up to 20 records and
`page,totalPages,hasMore`. Optional genre names are comma separated (`genres`
is any-of, `exclude` excludes), `language` is one two-letter original language,
and `minRuntime,maxRuntime` are inclusive minutes. Search uses
`mode=search&q=...&page=1`. The upstream page limit is 500 per query, not an
app-wide film limit. No per-row metadata calls are required to show posters on
either list. Missing exact runtimes on list results remain unknown. Boundaries
from a runtime-filtered discovery query only qualify that particular result
set; they are never shown as an invented actual runtime.

Dynamic IDs are stable `tmdb-N` provider IDs. A cold details request reads the
movie's official record, checks ID and nonadult status, and returns the optional
verified official YouTube trailer key, cast, director, actual runtime and
region-specific offers. All remote routes remain behind the existing private
preview gates and fixed provider origin. Saved dynamic movie descriptors are
stored with the same user's library so saved films still work after a reload;
the browsing/search pages themselves are transient.

A cast row's `imdbLookup` URL retrieves the external ID only on click. The
server checks membership in the movie's displayed credits, verifies the
returned TMDB person ID and IMDb name ID syntax, then redirects to that exact
IMDb person page. If no mapping exists, no redirect is issued. No third-party
person API call is made just to display a cast strip.

The bounded process-local caches coalesce simultaneous reads for the same
key. The source record used to corroborate a curated canonical ID now bundles
credits, regional release dates, videos and region-indexed watch offers, so a
subsequent details request can reuse it. Region changes select their own
offers; they never reuse another region's rendered answer. Catalog pages are
cached 5 minutes, raw movie data 15 minutes, IMDb mappings 24 hours. These are
not shared cache guarantees across serverless instances.

Provider docs: [discover](https://developer.themoviedb.org/reference/discover-movie),
[search](https://developer.themoviedb.org/reference/search-movie),
[person external IDs](https://developer.themoviedb.org/reference/person-external-ids).

## Reproducible local HTTP benchmark

```sh
python tests/bench_backend.py --baseline /path/to/pre-change-source --candidate . --output result.json
```

The baseline source tree is the first cinematic preview
(local e06c673; equivalent published tree in commit 70c4d818).
[Raw measurements](benchmarks/backend-fixed-latency.json) are from 15 fresh
Go application instances per scenario, loopback HTTP with a warm connection,
one synthetic fixture movie, and 50 ms delay on every simulated provider call.
The table reports median milliseconds, not production Vercel, CDN or YouTube
latency. This is a pinned, corroborated movie; unpinned or ambiguous matches
can have a different cold path. The after-artwork and region-switch cases
explicitly exclude the preceding load. Submillisecond changes on fully cached
cases are scheduling noise, not a meaningful regression or speedup.

| Timed action | Before | After | Provider hops | Median ratio |
| --- | ---: | ---: | ---: | ---: |
| Cold full movie details | 104.225 | 52.651 | 2 → 1 | 1.98× |
| Details after artwork | 52.207 | 0.299 | 1 → 0 | 174.56× |
| Region change after details | 51.678 | 0.474 | 1 → 0 | 109.00× |
| Repeat same-region details | 0.307 | 0.335 | 0 → 0 | 0.92× |
| Cold artwork metadata | 52.759 | 53.382 | 1 → 1 | 0.99× |
| Warm artwork metadata | 0.411 | 0.447 | 0 → 0 | 0.92× |

There is **no 10× improvement on every load**. Artwork metadata measures URL
availability, not image decode; trailer metadata is not video playback.
