# Performance benchmark

These are measured local engineering benchmarks, not live internet speed guarantees. Lower times are better; a factor below 1 means a slowdown. The base is e06c673 (previous private preview). Browser measurements use a 390×844 mobile viewport, reduced motion, five fresh contexts, a fixed 60 ms config, 200 ms artwork, 500 ms detail and 120 ms image fixture; timing includes Playwright interactions and visible-readiness waits. New feed includes additional catalog requests and metadata prefetch. No ordinary copyrighted trailer is played, so third-party trailer startup is not benchmarked.

| Browser workflow | Before (ms) | After (ms) | Speedup |
|---|---:|---:|---:|
| Initial card shell | 197.6 | 228.2 | 0.87× |
| Active poster | 801.6 | 802.1 | 1.00× |
| Next card shell | 69.4 | 79.3 | 0.88× |
| Next card poster | 85.2 | 100.0 | 0.85× |
| Movie details shell | 211.7 | 112.3 | 1.89× |
| Details with cast | 1066.4 | 125.5 | 8.50× |
| Details with artwork | 1078.9 | 308.0 | 3.50× |
| Library row | 124.7 | 160.0 | 0.78× |
| Reopen cached cast | 69.9 | 73.0 | 0.96× |

The controlled server benchmark uses 15 fresh instances per case and a fixed 50 ms mock provider hop; timed loads after prefill exclude setup.

| Go HTTP workflow | Before (ms) | After (ms) | Speedup |
|---|---:|---:|---:|
| app module | 2.928 | 0.533 | 5.49× |
| configuration | 0.239 | 0.171 | 1.40× |
| entry HTML | 0.443 | 0.393 | 1.13× |
| full film info cold | 104.225 | 52.651 | 1.98× |
| info after artwork | 52.207 | 0.299 | 174.56× |
| info after region change | 51.678 | 0.474 | 109.00× |
| info after same-region detail | 0.307 | 0.335 | 0.92× |
| poster metadata cold | 52.759 | 53.382 | 0.99× |
| poster metadata warm | 0.411 | 0.447 | 0.92× |

The large warm-path gains reflect removing a provider round trip; cold details nearly halve upstream hops. This is not a universal 10× speedup. Some warm interactions are marginally slower, and real mobile networks, TMDB or CDN latency, serverless instance cold starts, account sync, and reduced-motion settings affect results. Raw samples and methods are checked in alongside the reproduction scripts. For browser reproduction run `MOVIO_TEST_BINARY=/absolute/path/to/binary CHROMIUM_EXECUTABLE=/path/to/chromium python tests/bench_browser.py` on both trees.
