package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

// Public provider metadata and structured discovery pages use bounded process-local caches.
// Free-form title queries are never retained or shared by the Go server. No viewer's diary is sent to TMDB.
type cacheEntry[T any] struct {
	v  T
	at time.Time
}
type flight[T any] struct {
	done chan struct{}
	v    T
	err  error
}
type memo[T any] struct {
	mu      sync.Mutex
	entries map[string]cacheEntry[T]
	pending map[string]*flight[T]
	limit   int
	ttl     time.Duration
}

func newMemo[T any](limit int, ttl time.Duration) *memo[T] {
	return &memo[T]{entries: map[string]cacheEntry[T]{}, pending: map[string]*flight[T]{}, limit: limit, ttl: ttl}
}
func (m *memo[T]) get(k string) (T, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	v, ok := m.entries[k]
	return v.v, ok && time.Since(v.at) < m.ttl
}
func (m *memo[T]) putLocked(k string, v T) {
	if _, ok := m.entries[k]; !ok && len(m.entries) >= m.limit {
		var oldest string
		var t time.Time
		for key, e := range m.entries {
			if t.IsZero() || e.at.Before(t) {
				oldest, t = key, e.at
			}
		}
		delete(m.entries, oldest)
	}
	m.entries[k] = cacheEntry[T]{v, time.Now()}
}
func (m *memo[T]) put(k string, v T) { m.mu.Lock(); defer m.mu.Unlock(); m.putLocked(k, v) }

var errLimited = errors.New("limit reached")

func (m *memo[T]) load(ctx context.Context, k string, fn func(context.Context) (T, error)) (T, error) {
	m.mu.Lock()
	if hit, ok := m.entries[k]; ok && time.Since(hit.at) < m.ttl {
		m.mu.Unlock()
		return hit.v, nil
	}
	if f, ok := m.pending[k]; ok {
		m.mu.Unlock()
		select {
		case <-f.done:
			return f.v, f.err
		case <-ctx.Done():
			var z T
			return z, ctx.Err()
		}
	}
	if len(m.pending) >= 32 {
		m.mu.Unlock()
		var z T
		return z, errLimited
	}
	f := &flight[T]{done: make(chan struct{})}
	m.pending[k] = f
	m.mu.Unlock()
	work, cancel := context.WithTimeout(context.WithoutCancel(ctx), 8*time.Second)
	defer cancel()
	v, err := fn(work)
	m.mu.Lock()
	if err == nil {
		m.putLocked(k, v)
	}
	f.v, f.err = v, err
	delete(m.pending, k)
	close(f.done)
	m.mu.Unlock()
	return v, err
}

type remoteStore struct {
	raw         *memo[*upstreamMovie]
	pages       *memo[catalogPage]
	summaries   *memo[searchFilm]
	movies      *memo[movieRecord]
	imdb        *memo[string]
	searchSlots chan struct{}
}

func newRemoteStore() remoteStore {
	return remoteStore{
		raw: newMemo[*upstreamMovie](80, 15*time.Minute), pages: newMemo[catalogPage](96, 5*time.Minute), summaries: newMemo[searchFilm](1000, time.Hour), movies: newMemo[movieRecord](350, 15*time.Minute), imdb: newMemo[string](750, 24*time.Hour), searchSlots: make(chan struct{}, 16),
	}
}

var idRE = regexp.MustCompile(`^[1-9][0-9]{0,9}$`)
var imdbRE = regexp.MustCompile(`^nm[0-9]{7,12}$`)
var langRE = regexp.MustCompile(`^[a-z]{2}$`)

func movieNumber(input string) (int64, bool) {
	if !idRE.MatchString(input) {
		return 0, false
	}
	n, e := strconv.ParseInt(input, 10, 32)
	return n, e == nil && n > 0
}
func dynamicID(id string) (int64, bool) {
	if !strings.HasPrefix(id, "tmdb-") {
		return 0, false
	}
	return movieNumber(strings.TrimPrefix(id, "tmdb-"))
}
func boundedText(s string, n int) string {
	s = strings.TrimSpace(strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return ' '
		}
		return r
	}, s))
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}

type catalogFilm struct {
	ID          string       `json:"id"`
	Title       string       `json:"title"`
	Year        int          `json:"year,omitempty"`
	Runtime     *int         `json:"runtime"`
	Language    string       `json:"language"`
	Director    string       `json:"director"`
	Genres      []string     `json:"genres"`
	Traits      []string     `json:"traits"`
	Description string       `json:"description"`
	Aliases     []string     `json:"aliases"`
	Source      string       `json:"source"`
	Poster      *string      `json:"poster"`
	Backdrop    *string      `json:"backdrop"`
	Score       *scoreRecord `json:"score"`
}
type catalogPage struct {
	Films      []catalogFilm `json:"films"`
	Page       int           `json:"page"`
	TotalPages int           `json:"totalPages"`
	HasMore    bool          `json:"hasMore"`
}

var genreCodes = map[int]string{28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy", 80: "Crime", 99: "Documentary", 18: "Drama", 10751: "Family", 14: "Fantasy", 36: "History", 27: "Horror", 10402: "Music", 9648: "Mystery", 10749: "Romance", 878: "Sci-fi", 10770: "TV Movie", 53: "Thriller", 10752: "War", 37: "Western"}

func genreParam(s, join string) (string, bool) {
	var out []string
	seen := map[int]bool{}
	for _, v := range strings.Split(s, ",") {
		found := false
		for n, g := range genreCodes {
			if v == g {
				if !seen[n] {
					out = append(out, strconv.Itoa(n))
					seen[n] = true
				}
				found = true
				break
			}
		}
		if !found {
			return "", false
		}
	}
	sort.Strings(out)
	return strings.Join(out, join), len(out) > 0
}
func enrich(s searchFilm) catalogFilm {
	out := catalogFilm{ID: "tmdb-" + strconv.FormatInt(s.ID, 10), Title: boundedText(s.Title, 250), Language: s.Language, Description: boundedText(s.Overview, 1800), Genres: []string{}, Traits: []string{}, Aliases: []string{}, Source: "TMDB", Poster: checkedImage(s.Poster, "w342"), Backdrop: checkedImage(s.Backdrop, "w780"), Score: realScore(s.VoteAverage, s.VoteCount)}
	if !langRE.MatchString(out.Language) {
		out.Language = ""
	}
	if d, e := time.Parse("2006-01-02", s.Date); e == nil {
		out.Year = d.Year()
	}
	seen := map[string]bool{}
	for _, id := range s.GenreIDs {
		if g := genreCodes[id]; g != "" && !seen[g] {
			seen[g] = true
			out.Genres = append(out.Genres, g)
		}
	}
	if o := boundedText(s.OriginalTitle, 250); o != "" && o != out.Title {
		out.Aliases = append(out.Aliases, o)
	}
	return out
}
func (d upstreamMovie) summary() searchFilm {
	s := searchFilm{ID: d.ID, Adult: d.Adult != nil && *d.Adult, Title: d.Title, OriginalTitle: d.OriginalTitle, Language: d.Language, Date: d.Date, Overview: d.Overview, VoteAverage: d.VoteAverage, VoteCount: d.VoteCount, Poster: d.Poster, Backdrop: d.Backdrop}
	for _, g := range d.Genres {
		s.GenreIDs = append(s.GenreIDs, g.ID)
	}
	return s
}
func (a *app) rawMovie(ctx context.Context, n int64) (*upstreamMovie, error) {
	key := strconv.FormatInt(n, 10)
	return a.remote.raw.load(ctx, key, func(ctx context.Context) (*upstreamMovie, error) {
		var d upstreamMovie
		if err := a.upstream(ctx, "movie/"+key+"?append_to_response=videos%2Cwatch%2Fproviders%2Ccredits%2Crelease_dates", &d); err != nil {
			return nil, err
		}
		if d.ID != n {
			return nil, errUnverified
		}
		// Keep only the fields/results the app can display. Upstream body and cache
		// cardinality are additionally bounded; do not retain arbitrary raw bodies.
		if len(d.Credits.Cast) > 40 {
			d.Credits.Cast = d.Credits.Cast[:40]
		}
		if len(d.Credits.Crew) > 500 {
			d.Credits.Crew = d.Credits.Crew[:500]
		}
		return &d, nil
	})
}
func (a *app) validMovie(id string) bool {
	_, curated := a.films[id]
	_, dynamic := dynamicID(id)
	return curated || dynamic
}
func (a *app) catalog(ctx context.Context, peer string, q url.Values) (catalogPage, int) {
	var zero catalogPage
	mode := q.Get("mode")
	p := 1
	if s := q.Get("page"); s != "" {
		var e error
		p, e = strconv.Atoi(s)
		if e != nil || p < 1 || p > 500 || strconv.Itoa(p) != s {
			return zero, 400
		}
	}
	params := url.Values{"page": {strconv.Itoa(p)}, "include_adult": {"false"}, "language": {"en-US"}}
	var path string
	allowed := map[string]bool{"mode": true, "page": true}
	switch mode {
	case "search":
		allowed["q"] = true
		s := strings.TrimSpace(q.Get("q"))
		if !utf8.ValidString(s) || len([]rune(s)) < 1 || len([]rune(s)) > 120 || strings.IndexFunc(s, unicode.IsControl) >= 0 {
			return zero, 400
		}
		params.Set("query", s)
		path = "search/movie"
	case "discover":
		path = "discover/movie"
		params.Set("include_video", "false")
		params.Set("sort_by", "popularity.desc")
		for k, up := range map[string]string{"genres": "with_genres", "exclude": "without_genres"} {
			allowed[k] = true
			if v := q.Get(k); v != "" {
				sep := "|"
				if k == "exclude" {
					sep = ","
				}
				res, ok := genreParam(v, sep)
				if !ok {
					return zero, 400
				}
				params.Set(up, res)
			}
		}
		allowed["language"] = true
		if v := q.Get("language"); v != "" {
			if !langRE.MatchString(v) {
				return zero, 400
			}
			params.Set("with_original_language", v)
		}
		lo, hi := 1, 1000
		for k, up := range map[string]string{"minRuntime": "with_runtime.gte", "maxRuntime": "with_runtime.lte"} {
			allowed[k] = true
			if s := q.Get(k); s != "" {
				n, e := strconv.Atoi(s)
				if e != nil || n < 1 || n > 1000 {
					return zero, 400
				}
				if k == "minRuntime" {
					lo = n
				} else {
					hi = n
				}
				params.Set(up, strconv.Itoa(n))
			}
		}
		if lo > hi {
			return zero, 400
		}
		if q.Get("maxRuntime") != "" && q.Get("minRuntime") == "" {
			params.Set("with_runtime.gte", "1")
		}
	default:
		return zero, 400
	}
	for k, v := range q {
		if !allowed[k] || len(v) != 1 {
			return zero, 400
		}
	}
	key := path + "?" + params.Encode()
	loadPage := func(ctx context.Context) (catalogPage, error) {
		if !a.limit(peer, "catalog", 35) {
			return zero, errLimited
		}
		var src searchResults
		if e := a.upstream(ctx, key, &src); e != nil {
			return zero, e
		}
		if src.Page != p {
			return zero, errors.New("provider page mismatch")
		}
		max := min(500, max(0, src.TotalPages))
		out := catalogPage{Films: []catalogFilm{}, Page: p, TotalPages: max, HasMore: p < max}
		seen := map[int64]bool{}
		for i, v := range src.Results {
			if i >= 20 {
				break
			}
			if v.ID < 1 || v.ID > 2147483647 || seen[v.ID] || v.Adult || boundedText(v.Title, 250) == "" {
				continue
			}
			seen[v.ID] = true
			row := enrich(v)
			a.remote.summaries.put(row.ID, v)
			out.Films = append(out.Films, row)
		}
		return out, nil
	}
	var rows catalogPage
	var err error
	if mode == "search" {
		// Query text may include something sensitive despite the title-only UX.
		// Do not memoize, singleflight-share or keep doing abandoned title search
		// work. Bound concurrency while allowing the client to cancel upstream.
		select {
		case <-ctx.Done():
			return zero, 502
		case a.remote.searchSlots <- struct{}{}:
			defer func() { <-a.remote.searchSlots }()
		default:
			return zero, 429
		}
		work, cancel := context.WithTimeout(ctx, 8*time.Second)
		defer cancel()
		rows, err = loadPage(work)
	} else {
		rows, err = a.remote.pages.load(ctx, key, loadPage)
	}
	if err != nil {
		return zero, failureStatus(err)
	}
	return rows, 200
}
func failureStatus(err error) int {
	if errors.Is(err, errLimited) {
		return 429
	}
	return 502
}
func (a *app) movie(ctx context.Context, peer, id, region string) (movieRecord, error) {
	key := id + "|" + region
	return a.remote.movies.load(ctx, key, func(ctx context.Context) (movieRecord, error) {
		var zero movieRecord
		var n int64
		if d, ok := dynamicID(id); ok {
			n = d
		} else {
			if _, hit := a.freshMatch(id); !hit && !a.limit(peer, "identity", 30) {
				return zero, errLimited
			}
			f, e := a.findMatch(ctx, a.films[id])
			if e != nil {
				return zero, e
			}
			if f == nil {
				return zero, errUnverified
			}
			n = f.ID
		}
		rawKey := strconv.FormatInt(n, 10)
		if _, ok := a.remote.raw.get(rawKey); !ok && !a.limit(peer, "details", 30) {
			return zero, errLimited
		}
		d, e := a.rawMovie(ctx, n)
		if e != nil {
			return zero, e
		}
		if d.Adult != nil && *d.Adult {
			return zero, errUnverified
		}
		_, dynamic := dynamicID(id)
		if dynamic && (d.Adult == nil || boundedText(d.Title, 250) == "") {
			return zero, errUnverified
		}
		out := movieRecord{Region: region, CheckedAt: time.Now().UTC(), Poster: checkedImage(d.Poster, "w342"), Backdrop: checkedImage(d.Backdrop, "w780"), Offers: []offer{}, Cast: []castRecord{}, Score: realScore(d.VoteAverage, d.VoteCount)}
		// Only a fully verified, explicitly non-adult official response may
		// establish the community identity. Seed aliases and dynamic results
		// consequently share one canonical TMDB film ID.
		if d.ID == n && d.ID > 0 && d.ID <= 2147483647 && d.Adult != nil && !*d.Adult && boundedText(d.Title, 250) != "" {
			out.TMDBID = d.ID
			out.ExternalRatings = movieRatingLinks(d)
		}
		if dynamic {
			f := enrich(d.summary())
			if d.Runtime > 0 && d.Runtime <= 1000 {
				f.Runtime = &d.Runtime
			}
			directors := []string{}
			for _, c := range d.Credits.Crew {
				if c.Job == "Director" && len(directors) < 4 && shortName(c.Name) != "" {
					directors = append(directors, shortName(c.Name))
				}
			}
			f.Director = strings.Join(directors, " and ")
			out.Film = &f
		}
		seen := map[int64]bool{}
		for _, c := range d.Credits.Cast {
			if len(out.Cast) >= 8 {
				break
			}
			if c.ID <= 0 || c.ID > 2147483647 || seen[c.ID] || shortName(c.Name) == "" {
				continue
			}
			seen[c.ID] = true
			out.Cast = append(out.Cast, castRecord{PersonID: c.ID, Name: shortName(c.Name), Character: shortName(c.Character), Profile: checkedImage(c.Profile, "w185"), IMDbLookup: "/api/cast-imdb?" + url.Values{"movie": {id}, "person": {strconv.FormatInt(c.ID, 10)}, "region": {region}}.Encode()})
		}
		for _, v := range d.Videos.Results {
			if v.Official && v.Site == "YouTube" && v.Type == "Trailer" && trailerKey.MatchString(v.Key) {
				s := v.Key
				out.Trailer = &s
				break
			}
		}
		opt := d.Watch.Results[region]
		out.Link = safeLink(opt.Link)
		for _, g := range []struct {
			v []watchProvider
			k string
		}{{opt.Subscription, "Subscription"}, {opt.Rental, "Rental"}, {opt.Purchase, "Purchase"}, {opt.Ads, "With ads"}, {opt.Free, "Free"}} {
			for i, v := range g.v {
				if i >= 20 {
					break
				}
				if name := shortName(v.Name); name != "" {
					out.Offers = append(out.Offers, offer{name, g.k})
				}
			}
		}
		return out, nil
	})
}

var errUnverified = errors.New("no verified identity")

func (a *app) serveMovieAPI(w http.ResponseWriter, r *http.Request, peer string) {
	if a.cfg.token == "" {
		problem(w, 503, "Metadata provider not configured.")
		return
	}
	q := r.URL.Query()
	id := q.Get("id")
	region := q.Get("region")
	ctx := r.Context()
	switch r.URL.Path {
	case "/api/catalog":
		rows, code := a.catalog(ctx, peer, q)
		if code != 200 {
			problem(w, code, "Catalog query unavailable or invalid.")
			return
		}
		if a.cfg.password == "" && q.Get("mode") == "discover" && q.Get("page") == "1" && len(q) == 2 {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.Header().Set("Cache-Control", "public, max-age=60, s-maxage=120, stale-while-revalidate=60")
			_ = json.NewEncoder(w).Encode(rows)
		} else {
			jsonResponse(w, 200, rows)
		}
		return
	case "/api/cast-imdb":
		id = q.Get("movie")
		n, ok := movieNumber(q.Get("person"))
		if !ok || !a.validMovie(id) || !a.regions[region] {
			problem(w, 400, "Invalid cast member or movie.")
			return
		}
		out, e := a.movie(ctx, peer, id, region)
		if e != nil {
			problem(w, failureStatus(e), "Movie credits unavailable.")
			return
		}
		member := false
		for _, c := range out.Cast {
			if c.PersonID == n {
				member = true
				break
			}
		}
		if !member {
			problem(w, 404, "No matching cast credit.")
			return
		}
		result, e := a.remote.imdb.load(ctx, strconv.FormatInt(n, 10), func(ctx context.Context) (string, error) {
			if !a.limit(peer, "imdb", 24) {
				return "", errLimited
			}
			var ext struct {
				ID   int64
				IMDb string `json:"imdb_id"`
			}
			if e := a.upstream(ctx, fmt.Sprintf("person/%d/external_ids", n), &ext); e != nil {
				return "", e
			}
			if ext.ID != n || !imdbRE.MatchString(ext.IMDb) {
				return "", nil
			}
			return "https://www.imdb.com/name/" + ext.IMDb + "/", nil
		})
		if e != nil {
			problem(w, failureStatus(e), "IMDb lookup temporarily unavailable.")
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		if result == "" {
			http.Error(w, "This cast member has no verified IMDb profile available. You can close this tab.", 404)
			return
		}
		http.Redirect(w, r, result, http.StatusFound)
		return
	}
	if !a.validMovie(id) {
		problem(w, 400, "Invalid movie or region")
		return
	}
	if r.URL.Path == "/api/artwork" {
		var v *searchFilm
		var e error
		if _, dynamic := dynamicID(id); dynamic {
			if row, hit := a.remote.summaries.get(id); hit {
				v = &row
			} else {
				out, err := a.movie(ctx, peer, id, "IN")
				if err != nil {
					if errors.Is(err, errUnverified) {
						problem(w, 404, "Film unavailable.")
						return
					}
					problem(w, failureStatus(err), "Movie unavailable.")
					return
				}
				jsonResponse(w, 200, artRecord{out.Score, out.Poster, out.Backdrop})
				return
			}
		} else {
			if _, hit := a.freshMatch(id); !hit && !a.limit(peer, "art", 30) {
				problem(w, 429, "Artwork rate limited; retry later.")
				return
			}
			v, e = a.findMatch(ctx, a.films[id])
		}
		if e != nil {
			problem(w, 502, "Artwork provider unavailable.")
			return
		}
		out := artRecord{}
		if v != nil {
			out.Poster = checkedImage(v.Poster, "w342")
			out.Backdrop = checkedImage(v.Backdrop, "w780")
			out.Score = realScore(v.VoteAverage, v.VoteCount)
		}
		jsonResponse(w, 200, out)
		return
	}
	if !a.regions[region] {
		problem(w, 400, "Invalid movie or region")
		return
	}
	out, e := a.movie(ctx, peer, id, region)
	if errors.Is(e, errUnverified) {
		jsonResponse(w, 200, map[string]string{"error": "No unambiguous provider match. No trailer or offers shown.", "region": region})
		return
	}
	if e != nil {
		problem(w, failureStatus(e), "Could not verify metadata provider.")
		return
	}
	// Sign on response, not at metadata-cache creation, so cached details
	// never replay an expired proof. No configured key means proof omitted.
	out.CommunityProof = communityFilmProof(out.TMDBID, time.Now())
	jsonResponse(w, 200, out)
}
