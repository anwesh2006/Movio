package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
)

// The exact reviewed public frontend is embedded in the executable. The
// explicit static paths below exclude source, .env files and arbitrary files.
//
//go:embed public/* catalog-data.json
var assets embed.FS

const policy = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https://image.tmdb.org; connect-src 'self'; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
const tmdbBase = "https://api.themoviedb.org/3/"

var imgPath = regexp.MustCompile(`(?i)^/[a-z0-9_.-]+\.(jpg|jpeg|png|webp)$`)
var trailerKey = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)
var staticTypes = map[string]string{
	"/index.html": "text/html; charset=utf-8", "/app.mjs": "application/javascript; charset=utf-8",
	"/motion.mjs": "application/javascript; charset=utf-8", "/catalog.mjs": "application/javascript; charset=utf-8",
	"/engine.mjs": "application/javascript; charset=utf-8", "/importer.mjs": "application/javascript; charset=utf-8",
	"/style.css": "text/css; charset=utf-8", "/icon.svg": "image/svg+xml",
	"/tmdb-attribution.svg": "image/svg+xml", "/manifest.webmanifest": "application/manifest+json", "/sw.js": "application/javascript; charset=utf-8",
}

type film struct {
	ID       string
	Title    string
	Year     int
	Language string
	Director string
	Aliases  []string
}
type searchFilm struct {
	ID            int64   `json:"id"`
	Adult         bool    `json:"adult"`
	Title         string  `json:"title"`
	OriginalTitle string  `json:"original_title"`
	Language      string  `json:"original_language"`
	Date          string  `json:"release_date"`
	VoteAverage   float64 `json:"vote_average"`
	VoteCount     int     `json:"vote_count"`
	Poster        string  `json:"poster_path"`
	Backdrop      string  `json:"backdrop_path"`
}
type searchResults struct {
	Results    []searchFilm `json:"results"`
	TotalPages int          `json:"total_pages"`
}

// Only this pinned record was confirmed directly in TMDB's official site:
// https://www.themoviedb.org/movie/329865-arrival (2016, Denis Villeneuve, English).
// The provider must still corroborate the pinned identity before art is returned.
var verifiedCatalogPins = map[string]int64{"arrival-2016": 329865}

type verificationMovie struct {
	searchFilm
	Credits      struct{ Crew []struct{ Name, Job string } } `json:"credits"`
	ReleaseDates struct {
		Results []struct {
			Dates []struct {
				Date string `json:"release_date"`
			} `json:"release_dates"`
		}
	} `json:"release_dates"`
}
type video struct {
	Official        bool
	Site, Type, Key string
}
type watchProvider struct {
	Name string `json:"provider_name"`
}
type watchResult struct {
	Link         string          `json:"link"`
	Subscription []watchProvider `json:"flatrate"`
	Rental       []watchProvider `json:"rent"`
	Purchase     []watchProvider `json:"buy"`
	Ads          []watchProvider `json:"ads"`
	Free         []watchProvider `json:"free"`
}
type upstreamCast struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	Character string `json:"character"`
	Profile   string `json:"profile_path"`
}
type scoreRecord struct {
	Value float64 `json:"value"`
	Count int     `json:"count"`
}
type castRecord struct {
	Name      string  `json:"name"`
	Character string  `json:"character"`
	Profile   *string `json:"profile"`
}

func realScore(value float64, count int) *scoreRecord {
	if value > 0 && value <= 10 && count > 0 {
		return &scoreRecord{value, count}
	}
	return nil
}

type upstreamMovie struct {
	VoteAverage float64 `json:"vote_average"`
	VoteCount   int     `json:"vote_count"`
	Credits     struct {
		Cast []upstreamCast `json:"cast"`
	} `json:"credits"`
	ID       int64  `json:"id"`
	Poster   string `json:"poster_path"`
	Backdrop string `json:"backdrop_path"`
	Videos   struct {
		Results []video `json:"results"`
	} `json:"videos"`
	Watch struct {
		Results map[string]watchResult `json:"results"`
	} `json:"watch/providers"`
}
type artRecord struct {
	Score    *scoreRecord `json:"score"`
	Poster   *string      `json:"poster"`
	Backdrop *string      `json:"backdrop"`
}
type offer struct {
	Name string `json:"name"`
	Kind string `json:"kind"`
}
type movieRecord struct {
	Score     *scoreRecord `json:"score"`
	Cast      []castRecord `json:"cast"`
	Region    string       `json:"region"`
	CheckedAt time.Time    `json:"checkedAt"`
	Poster    *string      `json:"poster"`
	Backdrop  *string      `json:"backdrop"`
	Trailer   *string      `json:"trailer"`
	Link      *string      `json:"link"`
	Offers    []offer      `json:"offers"`
}
type matchEntry struct {
	at    time.Time
	value *searchFilm
}
type detailsEntry struct {
	at    time.Time
	value movieRecord
}
type matchFlight struct {
	done   chan struct{}
	result *searchFilm
	err    error
}
type rateEntry struct {
	since time.Time
	count int
}
type settings struct {
	token, password, base string
	client                *http.Client
	pins                  map[string]int64 // internal fixture override; production uses reviewed pins
}
type app struct {
	cfg          settings
	films        map[string]film
	regions      map[string]bool
	mu           sync.Mutex
	matches      map[string]matchEntry
	details      map[string]detailsEntry
	flights      map[string]*matchFlight
	rates        map[string]rateEntry
	globalRate   rateEntry
	providerRate rateEntry
	slots        chan struct{}
}

func newApp(cfg settings) *app {
	if cfg.pins == nil {
		cfg.pins = verifiedCatalogPins
	}
	if cfg.base == "" {
		cfg.base = tmdbBase
	}
	if cfg.client == nil {
		cfg.client = &http.Client{Timeout: 7 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	}
	var c struct {
		Films   []film
		Regions []string
	}
	raw, err := assets.ReadFile("catalog-data.json")
	if err != nil || json.Unmarshal(raw, &c) != nil {
		panic("invalid embedded catalog")
	}
	a := &app{cfg: cfg, films: make(map[string]film), regions: make(map[string]bool), matches: make(map[string]matchEntry), details: make(map[string]detailsEntry), flights: make(map[string]*matchFlight), rates: make(map[string]rateEntry), slots: make(chan struct{}, 5)}
	for _, f := range c.Films {
		a.films[f.ID] = f
	}
	for _, r := range c.Regions {
		a.regions[r] = true
	}
	return a
}
func jsonResponse(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
func problem(w http.ResponseWriter, status int, message string) {
	jsonResponse(w, status, map[string]string{"error": message})
}
func checkedImage(path, size string) *string {
	if !imgPath.MatchString(path) {
		return nil
	}
	v := "https://image.tmdb.org/t/p/" + size + path
	return &v
}
func normalizeTitle(s string) string {
	// Conservative matching: only case, spaces and punctuation are normalized.
	// Ambiguous Unicode variants are rejected rather than guessed.
	return strings.Join(strings.Fields(strings.Map(func(r rune) rune {
		if r >= 0xFF01 && r <= 0xFF5E {
			r -= 0xFEE0
		}
		if unicode.IsLetter(r) || unicode.IsNumber(r) {
			return unicode.ToLower(r)
		}
		return ' '
	}, s)), " ")
}
func sameIdentity(f film, v searchFilm) bool {
	if v.Adult || v.ID <= 0 || v.Language != f.Language {
		return false
	}
	for _, name := range append([]string{f.Title}, f.Aliases...) {
		n := normalizeTitle(name)
		if n != "" && (n == normalizeTitle(v.Title) || n == normalizeTitle(v.OriginalTitle)) {
			return true
		}
	}
	return false
}
func inYear(date string, year int) bool {
	return len(date) >= 5 && date[:4] == strconv.Itoa(year) && date[4] == '-'
}
func sameTitle(f film, v searchFilm) bool { return sameIdentity(f, v) && inYear(v.Date, f.Year) }
func verifiedDirector(f film, v verificationMovie) bool {
	seen := map[string]bool{}
	for _, c := range v.Credits.Crew {
		if c.Job == "Director" {
			seen[normalizeTitle(c.Name)] = true
		}
	}
	names := strings.Split(strings.TrimSpace(f.Director), " and ")
	if len(names) == 0 {
		return false
	}
	for _, n := range names {
		if !seen[normalizeTitle(n)] {
			return false
		}
	}
	return true
}
func verifiedYear(f film, v verificationMovie) bool {
	if inYear(v.Date, f.Year) {
		return true
	}
	for _, region := range v.ReleaseDates.Results {
		for _, r := range region.Dates {
			if inYear(r.Date, f.Year) {
				return true
			}
		}
	}
	return false
}
func (a *app) verifyMovieID(ctx context.Context, f film, id int64) (*searchFilm, error) {
	if id <= 0 {
		return nil, nil
	}
	var record verificationMovie
	err := a.upstream(ctx, "movie/"+strconv.FormatInt(id, 10)+"?append_to_response=credits%2Crelease_dates", &record)
	if err != nil {
		return nil, err
	}
	if record.ID != id || !sameIdentity(f, record.searchFilm) || !verifiedYear(f, record) || !verifiedDirector(f, record) {
		return nil, nil
	}
	return &record.searchFilm, nil
}
func (a *app) resolveMatch(work context.Context, f film) (*searchFilm, error) {
	// A reviewed canonical ID avoids search-date ambiguity, without skipping
	// identity validation. No user-supplied provider ID is ever accepted.
	if id := a.cfg.pins[f.ID]; id > 0 {
		return a.verifyMovieID(work, f, id)
	}
	q := url.Values{"include_adult": {"false"}, "query": {f.Title}, "year": {strconv.Itoa(f.Year)}}
	var result searchResults
	if err := a.upstream(work, "search/movie?"+q.Encode(), &result); err != nil {
		return nil, err
	}
	exact := map[int64]searchFilm{}
	for _, v := range result.Results {
		if sameTitle(f, v) {
			exact[v.ID] = v
		}
	}
	if len(exact) == 1 && result.TotalPages <= 1 {
		for _, v := range exact {
			m := v
			return &m, nil
		}
	}
	if len(exact) == 0 {
		// Some releases have different regional years. Try one unqualified
		// title search, but require verified year and director before choosing.
		q.Del("year")
		if err := a.upstream(work, "search/movie?"+q.Encode(), &result); err != nil {
			return nil, err
		}
		for _, v := range result.Results {
			if sameIdentity(f, v) {
				exact[v.ID] = v
			}
		}
	}
	// More candidates would be slow and increase the provider request budget.
	// Do not silently choose the first candidate, including on a failed lookup.
	if len(exact) == 0 || len(exact) > 4 {
		return nil, nil
	}
	var chosen *searchFilm
	matches := 0
	for id := range exact {
		v, err := a.verifyMovieID(work, f, id)
		if err != nil {
			return nil, err
		}
		if v != nil {
			chosen = v
			matches++
		}
	}
	if matches != 1 {
		return nil, nil
	}
	return chosen, nil
}
func (a *app) limit(peer, scope string, n int) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	now := time.Now()
	if now.Sub(a.globalRate.since) >= time.Minute {
		a.globalRate = rateEntry{since: now}
	}
	if a.globalRate.count >= 90 {
		return false
	}
	k := peer + "|" + scope
	v := a.rates[k]
	if now.Sub(v.since) >= time.Minute {
		v = rateEntry{since: now}
	}
	if v.count >= n {
		return false
	}
	if len(a.rates) >= 5000 {
		for k, v := range a.rates {
			if now.Sub(v.since) >= time.Minute {
				delete(a.rates, k)
			}
		}
	}
	if _, exists := a.rates[k]; !exists && len(a.rates) >= 5000 {
		return false
	}
	v.count++
	a.rates[k] = v
	a.globalRate.count++
	return true
}
func (a *app) upstream(ctx context.Context, path string, dst any) error {
	// The base is fixed in main. Only known fixed API paths and verified numeric IDs are supplied.
	ctx, cancel := context.WithTimeout(ctx, 7*time.Second)
	defer cancel()
	select {
	case a.slots <- struct{}{}:
		defer func() { <-a.slots }()
	case <-ctx.Done():
		return ctx.Err()
	}
	a.mu.Lock()
	now := time.Now()
	if now.Sub(a.providerRate.since) >= time.Minute {
		a.providerRate = rateEntry{since: now}
	}
	if a.providerRate.count >= 120 {
		a.mu.Unlock()
		return errors.New("provider request budget exhausted")
	}
	a.providerRate.count++
	a.mu.Unlock()
	req, e := http.NewRequestWithContext(ctx, http.MethodGet, a.cfg.base+path, nil)
	if e != nil {
		return errors.New("provider request failed")
	}
	req.Header.Set("Authorization", "Bearer "+a.cfg.token)
	req.Header.Set("Accept", "application/json")
	res, e := a.cfg.client.Do(req)
	if e != nil {
		return errors.New("provider unavailable")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return errors.New("provider unavailable")
	}
	raw, e := io.ReadAll(io.LimitReader(res.Body, 2*1024*1024+1))
	if e != nil || len(raw) > 2*1024*1024 || json.Unmarshal(raw, dst) != nil {
		return errors.New("invalid provider response")
	}
	return nil
}
func (a *app) freshMatch(id string) (*searchFilm, bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	v, ok := a.matches[id]
	return v.value, ok && time.Since(v.at) < time.Hour
}
func (a *app) findMatch(ctx context.Context, f film) (*searchFilm, error) {
	a.mu.Lock()
	if v, ok := a.matches[f.ID]; ok && time.Since(v.at) < time.Hour {
		a.mu.Unlock()
		return v.value, nil
	}
	if pending := a.flights[f.ID]; pending != nil {
		a.mu.Unlock()
		select {
		case <-pending.done:
			return pending.result, pending.err
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	pending := &matchFlight{done: make(chan struct{})}
	a.flights[f.ID] = pending
	a.mu.Unlock()
	// The first client disconnect does not invalidate other requests sharing the
	// same bounded lookup; a seven-second context still caps its lifetime.
	work, cancel := context.WithTimeout(context.WithoutCancel(ctx), 7*time.Second)
	defer cancel()
	match, err := a.resolveMatch(work, f)
	a.mu.Lock()
	pending.result, pending.err = match, err
	if err == nil {
		a.matches[f.ID] = matchEntry{time.Now(), match}
	}
	delete(a.flights, f.ID)
	close(pending.done)
	a.mu.Unlock()
	return match, err
}
func safeLink(raw string) *string {
	u, e := url.Parse(raw)
	if e != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" || (u.Host != "www.themoviedb.org" && u.Host != "themoviedb.org") {
		return nil
	}
	s := u.String()
	return &s
}
func shortName(s string) string {
	s = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, strings.TrimSpace(s))
	rr := []rune(s)
	if len(rr) > 100 {
		s = string(rr[:100])
	}
	return s
}
func (a *app) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
	w.Header().Set("Content-Security-Policy", policy)
	w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
	w.Header().Set("X-Frame-Options", "DENY")
	if a.cfg.password != "" {
		user, pass, ok := r.BasicAuth()
		expected := sha256.Sum256([]byte(a.cfg.password))
		actual := sha256.Sum256([]byte(pass))
		if !ok || user != "movio" || subtle.ConstantTimeCompare(expected[:], actual[:]) != 1 {
			w.Header().Set("WWW-Authenticate", `Basic realm="Movio private preview", charset="UTF-8"`)
			problem(w, 401, "Private preview: authentication required.")
			return
		}
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		problem(w, 405, "Method not allowed")
		return
	}
	if len(r.URL.RawQuery) > 1024 {
		problem(w, 400, "Invalid request")
		return
	}
	peer, _, _ := net.SplitHostPort(r.RemoteAddr)
	if peer == "" {
		peer = "local"
	}
	switch r.URL.Path {
	case "/api/config":
		jsonResponse(w, 200, map[string]bool{"tmdb": a.cfg.token != ""})
		return
	case "/api/artwork", "/api/movie":
		if a.cfg.token == "" {
			problem(w, 503, "Metadata provider not configured.")
			return
		}
		q := r.URL.Query()
		id := q.Get("id")
		f, ok := a.films[id]
		region := q.Get("region")
		details := r.URL.Path == "/api/movie"
		if !ok || (details && !a.regions[region]) {
			problem(w, 400, "Invalid movie or region")
			return
		}
		if !details {
			_, hit := a.freshMatch(id)
			if !hit && !a.limit(peer, "art", 30) {
				problem(w, 429, "Artwork rate limited; retry later.")
				return
			}
			v, e := a.findMatch(r.Context(), f)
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
		key := id + "|" + region
		a.mu.Lock()
		hit, ok := a.details[key]
		a.mu.Unlock()
		if ok && time.Since(hit.at) < 15*time.Minute {
			jsonResponse(w, 200, hit.value)
			return
		}
		if !a.limit(peer, "details", 12) {
			problem(w, 429, "Too many requests; try again in one minute.")
			return
		}
		found, e := a.findMatch(r.Context(), f)
		if e != nil {
			problem(w, 502, "Could not verify metadata provider.")
			return
		}
		if found == nil {
			jsonResponse(w, 200, map[string]string{"error": "No unambiguous provider match. No trailer or offers shown.", "region": region})
			return
		}
		var d upstreamMovie
		e = a.upstream(r.Context(), "movie/"+strconv.FormatInt(found.ID, 10)+"?append_to_response=videos%2Cwatch%2Fproviders%2Ccredits", &d)
		if e != nil || d.ID != found.ID {
			problem(w, 502, "Could not verify metadata provider.")
			return
		}
		at := time.Now().UTC()
		out := movieRecord{Region: region, CheckedAt: at, Poster: checkedImage(d.Poster, "w342"), Backdrop: checkedImage(d.Backdrop, "w780"), Offers: []offer{}, Cast: []castRecord{}, Score: realScore(d.VoteAverage, d.VoteCount)}
		seenCast := map[int64]bool{}
		for _, person := range d.Credits.Cast {
			if len(out.Cast) >= 8 {
				break
			}
			if person.ID <= 0 || seenCast[person.ID] {
				continue
			}
			name := shortName(person.Name)
			if name == "" {
				continue
			}
			seenCast[person.ID] = true
			out.Cast = append(out.Cast, castRecord{Name: name, Character: shortName(person.Character), Profile: checkedImage(person.Profile, "w185")})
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
		for _, group := range []struct {
			values []watchProvider
			kind   string
		}{{opt.Subscription, "Subscription"}, {opt.Rental, "Rental"}, {opt.Purchase, "Purchase"}, {opt.Ads, "With ads"}, {opt.Free, "Free"}} {
			for i, v := range group.values {
				if i >= 20 {
					break
				}
				if name := shortName(v.Name); name != "" {
					out.Offers = append(out.Offers, offer{name, group.kind})
				}
			}
		}
		a.mu.Lock()
		a.details[key] = detailsEntry{at, out}
		a.mu.Unlock()
		jsonResponse(w, 200, out)
		return
	}
	if strings.HasPrefix(r.URL.Path, "/api/") {
		problem(w, 404, "Not found")
		return
	}
	path := r.URL.Path
	if path == "/" {
		path = "/index.html"
	}
	mime, ok := staticTypes[path]
	if !ok {
		problem(w, 404, "Not found")
		return
	}
	content, e := assets.ReadFile("public" + path)
	if e != nil {
		problem(w, 404, "Not found")
		return
	}
	w.Header().Set("Content-Type", mime)
	// The approved standalone SVG includes its own CSS. Never relax the app's CSP.
	if path == "/tmdb-attribution.svg" {
		w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox")
	}
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeContent(w, r, path, time.Time{}, bytes.NewReader(content))
}

// Vercel's access gate must be configured for All Deployments and verified
// externally by the owner. This opt-in is accepted only in a real Vercel
// Preview runtime, never for production or an arbitrary external host.
func platformProtected() bool {
	return os.Getenv("VERCEL") == "1" && os.Getenv("VERCEL_ENV") == "preview" && os.Getenv("MOVIO_PLATFORM_PROTECTED") == "1"
}

func main() {
	host := os.Getenv("HOST")
	if host == "" {
		host = "127.0.0.1"
		if os.Getenv("VERCEL") == "1" {
			host = "0.0.0.0"
		}
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "4173"
	}
	cfg := settings{token: strings.TrimSpace(os.Getenv("TMDB_TOKEN")), password: os.Getenv("MOVIO_PREVIEW_PASSWORD")}
	// Credentials may be used only through the owner-authenticated preview.
	// A local-only developer can explicitly opt out while bound to loopback.
	ip := net.ParseIP(host)
	loopback := host == "localhost" || (ip != nil && ip.IsLoopback())
	if cfg.token != "" && cfg.password == "" && !platformProtected() && !(loopback && os.Getenv("MOVIO_LOCAL_ONLY") == "1") {
		log.Fatal("Live metadata requires a strong preview password, an explicitly protected Vercel Preview runtime, or explicit loopback-only development.")
	}
	if cfg.password != "" && len(cfg.password) < 16 {
		log.Fatal("Preview password must contain at least 16 characters.")
	}
	addr := net.JoinHostPort(host, port)
	s := &http.Server{Addr: addr, Handler: newApp(cfg), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 20 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 << 10}
	fmt.Println("Movio Go preview listening on " + addr)
	log.Fatal(s.ListenAndServe())
}
