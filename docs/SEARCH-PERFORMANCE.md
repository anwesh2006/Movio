# Search optimization: controlled before/after

The root cause was a fixed 320 ms debounce plus hiding available matching titles until the upstream response and rebuilding the index on each keystroke. This patch immediately renders known results from a cached title/alias/year index, reuses bounded same-browser in-memory query pages, leaves existing matching result DOM intact, shortens the debounce for ordinary short title input, and cancels abandoned provider requests. Long prose-like inputs retain the previous conservative 320 ms delay. Raw title queries are not cached or coalesced across viewers on the backend; public movie-ID metadata and structured discovery caching are unchanged.

## Real Chromium + Go mock-provider benchmark

Six samples per path, median milliseconds, same mobile-sized Chromium viewport and same actual Go server with a 120 ms synthetic upstream movie search. Local resource timings, **not live TMDB or physical-device results**. Browser rows are timed until an actual matching row is visible in a rendered frame.

| Path | Before | After | Ratio |
|---|---:|---:|---:|
| Known title, typing → visible | 476.25 ms | 6.80 ms | 70.04× before/after |
| New provider-only title, typing → visible | 460.10 ms | 290.60 ms | 1.58× before/after |
| Same-browser repeated title, typing → visible | 342.25 ms | 3.80 ms | 90.07× before/after |
| Raw cold backend HTTP | 122.87 ms | 123.63 ms | 0.99× before/after |
| Raw repeated backend HTTP (without browser cache) | 1.10 ms | 128.54 ms | 0.01× before/after |
| Abandoned backend request, cancel → return | 122.39 ms | 0.21 ms | 582.81× before/after |

Browser title-search HTTP requests: **18 → 12 (33% fewer)** for this sequence. Cold unknown-film results still depend on actual network/provider latency and are not 10× faster. The raw repeated backend endpoint intentionally no longer shares arbitrary user title text in a process-level cache; repeat searches in the browser use its ephemeral cache and send no HTTP request.

## Local CPU-only index fixture

With 500 synthetic titles and 500 query operations, index build took 9.03 ms once; repeated normalization/filtering median 1.326 ms vs indexed matching median 0.051 ms. Unlike the browser benchmark, this excludes rendering/network and uses generated data. Both paths returned identical title IDs for every query.

## Reproduce

Run `node tests/search_index_bench.mjs`, `go test ./...`, and `node --test tests/search-fast.test.mjs`. For the before/after fixture, run `python tests/search_benchmark.py --baseline /path/to/unchanged-source` with Go, Playwright and Chromium available (set `CHROMIUM_EXECUTABLE` if needed). The fixture never contacts a real provider. Raw fixture samples are in search-benchmark.json and search-index-benchmark.json. Search cache is in-memory, bounded, and cleared on account scope switch; no query or private diary is written to persistent browser storage.
