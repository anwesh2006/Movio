package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
)

func call(t *testing.T, h http.Handler, path string) (int, map[string]any) {
	t.Helper()
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
	out := map[string]any{}
	_ = json.Unmarshal(w.Body.Bytes(), &out)
	return w.Code, out
}
func TestStaticAndMissingProvider(t *testing.T) {
	a := newApp(settings{})
	if len(a.films) != 45 || len(a.regions) != 10 {
		t.Fatal("backend allowlist diverged")
	}
	w := httptest.NewRecorder()
	a.ServeHTTP(w, httptest.NewRequest("GET", "/", nil))
	if w.Code != 200 || !strings.Contains(w.Body.String(), "Movio") || !strings.Contains(w.Header().Get("Content-Security-Policy"), "script-src 'self'") {
		t.Fatal("invalid frontend/security headers")
	}
	if code, p := call(t, a, "/api/config"); code != 200 || p["tmdb"] != false {
		t.Fatal(code, p)
	}
	for _, p := range []string{"/api/movie?id=arrival-2016&region=IN", "/api/artwork?id=arrival-2016"} {
		if code, _ := call(t, a, p); code != 503 {
			t.Fatal(code, p)
		}
	}
	for _, p := range []string{"/.env", "/backend.go", "/catalog-data.json", "/../README.md", "/api/whatever"} {
		if code, _ := call(t, a, p); code != 404 {
			t.Fatal(code, p)
		}
	}
	w = httptest.NewRecorder()
	a.ServeHTTP(w, httptest.NewRequest("POST", "/api/config", nil))
	if w.Code != 405 {
		t.Fatal(w.Code)
	}
}
func TestPrivatePreviewGate(t *testing.T) {
	a := newApp(settings{password: "synthetic-preview-password"})
	for _, p := range []string{"/", "/api/config", "/api/artwork?id=arrival-2016", "/app.mjs", "/sw.js"} {
		if code, _ := call(t, a, p); code != 401 {
			t.Fatal(p, code)
		}
	}
	r := httptest.NewRequest("GET", "/api/config", nil)
	r.SetBasicAuth("movio", "wrong")
	w := httptest.NewRecorder()
	a.ServeHTTP(w, r)
	if w.Code != 401 {
		t.Fatal(w.Code)
	}
	r = httptest.NewRequest("GET", "/api/config", nil)
	r.SetBasicAuth("movio", "synthetic-preview-password")
	w = httptest.NewRecorder()
	a.ServeHTTP(w, r)
	if w.Code != 200 {
		t.Fatal(w.Code)
	}
}

const matchJSON = `{"results":[{"id":1,"title":"Arrival","original_title":"Arrival","release_date":"2016-11-01","original_language":"en","poster_path":"/fixture.jpg","backdrop_path":"https://evil.invalid/fake.png","vote_average":8.2,"vote_count":300},{"id":2,"title":"Arrival","release_date":"1996-01-01","original_language":"en"}]}`
const detailJSON = `{"id":1,"poster_path":"/fixture.jpg","backdrop_path":"/fixture2.jpg","vote_average":8.3,"vote_count":360,"credits":{"cast":[{"id":10,"name":"Fixture actor","character":"Lead","profile_path":"/fixture-head.jpg"},{"id":11,"name":"Actor without photo","profile_path":"https://evil.invalid/x.jpg"}]},"videos":{"results":[{"official":false,"site":"YouTube","type":"Trailer","key":"12345678901"},{"official":true,"site":"YouTube","type":"Trailer","key":"invalid"},{"official":true,"site":"YouTube","type":"Trailer","key":"abcdefghijk"}]},"watch/providers":{"results":{"IN":{"link":"https://www.themoviedb.org/movie/1/watch","flatrate":[{"provider_name":"Fixture provider"}]}}}}`

func TestVerifiedMetadataArtworkAndCache(t *testing.T) {
	var calls atomic.Int32
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.Header.Get("Authorization") != "Bearer fixture-token" {
			t.Error("missing server token")
		}
		switch r.URL.Path {
		case "/search/movie":
			if r.URL.Query().Get("query") != "Arrival" || r.URL.Query().Get("year") != "2016" || r.URL.Query().Get("include_adult") != "false" {
				t.Error("invalid match query")
			}
			fmt.Fprint(w, matchJSON)
		case "/movie/1":
			if r.URL.Query().Get("append_to_response") != "videos,watch/providers,credits,release_dates" {
				t.Error("invalid details query")
			}
			fmt.Fprint(w, detailJSON)
		default:
			t.Error("unexpected path", r.URL.Path)
			w.WriteHeader(404)
		}
	}))
	defer s.Close()
	a := newApp(settings{token: "fixture-token", base: s.URL + "/", pins: map[string]int64{}})
	if code, _ := call(t, a, "/api/artwork?id=made-up"); code != 400 {
		t.Fatal(code)
	}
	if code, _ := call(t, a, "/api/movie?id=arrival-2016&region=ZZ"); code != 400 {
		t.Fatal(code)
	}
	if code, p := call(t, a, "/api/artwork?id=arrival-2016"); code != 200 || p["poster"] != "https://image.tmdb.org/t/p/w342/fixture.jpg" || p["backdrop"] != nil || p["score"].(map[string]any)["value"] != 8.2 {
		t.Fatal(code, p)
	}
	if code, p := call(t, a, "/api/movie?id=arrival-2016&region=IN"); code != 200 || p["trailer"] != "abcdefghijk" || p["backdrop"] != "https://image.tmdb.org/t/p/w780/fixture2.jpg" || p["link"] != "https://www.themoviedb.org/movie/1/watch" || len(p["offers"].([]any)) != 1 {
		t.Fatal(code, p)
	}
	_, p := call(t, a, "/api/movie?id=arrival-2016&region=IN")
	cast := p["cast"].([]any)
	if len(cast) != 2 || cast[0].(map[string]any)["profile"] != "https://image.tmdb.org/t/p/w185/fixture-head.jpg" || cast[1].(map[string]any)["profile"] != nil || p["score"].(map[string]any)["value"] != 8.3 {
		t.Fatal(p)
	}

	for i := 0; i < 20; i++ {
		call(t, a, "/api/artwork?id=arrival-2016")
		call(t, a, "/api/movie?id=arrival-2016&region=IN")
	}
	if calls.Load() != 2 {
		t.Fatal("unexpected provider lookup count", calls.Load())
	}
}
func TestAmbiguousAndMismatchDoNotInventArt(t *testing.T) {
	for _, response := range []string{`{"results":[{"id":1,"title":"Arrival","release_date":"2016-11-01","original_language":"en"},{"id":2,"title":"Arrival","release_date":"2016-11-01","original_language":"en"}]}`, `{"results":[{"id":1,"title":"Arrival","release_date":"2016-11-01","original_language":"hi","poster_path":"/bad.jpg"}]}`} {
		var n atomic.Int32
		s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { n.Add(1); fmt.Fprint(w, response) }))
		a := newApp(settings{token: "fixture", base: s.URL + "/", pins: map[string]int64{}})
		if code, p := call(t, a, "/api/artwork?id=arrival-2016"); code != 200 || p["poster"] != nil || p["backdrop"] != nil {
			t.Fatal(code, p)
		}
		if code, p := call(t, a, "/api/movie?id=arrival-2016&region=IN"); code != 200 || !strings.Contains(fmt.Sprint(p["error"]), "unambiguous") {
			t.Fatal(code, p)
		}
		if n.Load() < 2 || n.Load() > 3 {
			t.Fatal(n.Load())
		}
		s.Close()
	}
}
func TestUpstreamRedirectAndOversizeRejected(t *testing.T) {
	var redirected atomic.Int32
	bad := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { redirected.Add(1) }))
	defer bad.Close()
	for _, mode := range []string{"redirect", "oversize", "error"} {
		s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch mode {
			case "redirect":
				http.Redirect(w, r, bad.URL, 302)
			case "oversize":
				fmt.Fprint(w, strings.Repeat("x", 2*1024*1024+2))
			case "error":
				fmt.Fprint(w, "not JSON; fixture-token")
			}
		}))
		a := newApp(settings{token: "fixture-token", base: s.URL + "/", pins: map[string]int64{}})
		code, p := call(t, a, "/api/artwork?id=arrival-2016")
		if code != 502 || strings.Contains(fmt.Sprint(p), "fixture-token") {
			t.Fatal(code, p)
		}
		s.Close()
	}
	if redirected.Load() != 0 {
		t.Fatal("followed unexpected redirect")
	}
}
func TestConcurrentMatchesDeduplicateAndRateLimit(t *testing.T) {
	var n atomic.Int32
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { n.Add(1); fmt.Fprint(w, matchJSON) }))
	defer s.Close()
	a := newApp(settings{token: "fixture", base: s.URL + "/", pins: map[string]int64{}})
	var group sync.WaitGroup
	for i := 0; i < 15; i++ {
		group.Add(1)
		go func() {
			defer group.Done()
			w := httptest.NewRecorder()
			a.ServeHTTP(w, httptest.NewRequest("GET", "/api/artwork?id=arrival-2016", nil))
			if w.Code != 200 {
				t.Error(w.Code)
			}
		}()
	}
	group.Wait()
	if n.Load() != 1 {
		t.Fatal(n.Load())
	}
	for i := 0; i < 12; i++ {
		if !a.limit("client", "details", 12) {
			t.Fatal("premature limit")
		}
	}
	if a.limit("client", "details", 12) {
		t.Fatal("rate limit bypassed")
	}
}
func TestMetadataURLs(t *testing.T) {
	for _, link := range []string{"http://www.themoviedb.org/movie/1/watch", "https://www.themoviedb.org.evil.invalid/", "https://user@www.themoviedb.org/", "https://www.themoviedb.org:444/"} {
		if safeLink(link) != nil {
			t.Fatal(link)
		}
	}
	if safeLink("https://www.themoviedb.org/movie/1/watch") == nil {
		t.Fatal("allowed URL rejected")
	}
}

func TestPlatformProtectionOptIn(t *testing.T) {
	t.Setenv("VERCEL", "1")
	t.Setenv("VERCEL_ENV", "preview")
	t.Setenv("MOVIO_PLATFORM_PROTECTED", "1")
	if !platformProtected() {
		t.Fatal("verified preview opt-in rejected")
	}
	t.Setenv("VERCEL_ENV", "production")
	if platformProtected() {
		t.Fatal("production opt-in allowed")
	}
	t.Setenv("VERCEL_ENV", "preview")
	t.Setenv("VERCEL", "")
	if platformProtected() {
		t.Fatal("arbitrary host opt-in allowed")
	}
	t.Setenv("VERCEL", "1")
	t.Setenv("MOVIO_PLATFORM_PROTECTED", "")
	if platformProtected() {
		t.Fatal("operator opt-in absent")
	}
}

const pinnedArrival = `{"id":329865,"title":"Arrival","original_title":"Arrival","original_language":"en","release_date":"2017-01-12","poster_path":"/fixture-arrival.jpg","backdrop_path":"/fixture-arrival-wide.jpg","credits":{"crew":[{"name":"Denis Villeneuve","job":"Director"}]},"release_dates":{"results":[{"release_dates":[{"release_date":"2016-11-11T00:00:00.000Z"}]}]}}`

func TestPinnedArrivalRevalidatesIdentityAndRegionalYear(t *testing.T) {
	for _, test := range []struct {
		name, record string
		good         bool
	}{
		{"verified", pinnedArrival, true},
		{"wrong id", strings.Replace(pinnedArrival, "329865", "77777", 1), false},
		{"wrong director", strings.Replace(pinnedArrival, "Denis Villeneuve", "Another Director", 1), false},
		{"wrong language", strings.Replace(pinnedArrival, `"original_language":"en"`, `"original_language":"fr"`, 1), false},
		{"wrong year", strings.Replace(pinnedArrival, "2016-11-11", "2018-11-11", 1), false},
		{"adult", strings.Replace(pinnedArrival, `"id":329865`, `"adult":true,"id":329865`, 1), false},
	} {
		t.Run(test.name, func(t *testing.T) {
			var calls atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls.Add(1)
				if r.URL.Path != "/movie/329865" {
					t.Error("unexpected path", r.URL.Path)
					w.WriteHeader(404)
					return
				}
				switch r.URL.Query().Get("append_to_response") {
				case "videos,watch/providers,credits,release_dates":
					var rec, extra map[string]any
					json.Unmarshal([]byte(test.record), &rec)
					json.Unmarshal([]byte(detailJSON), &extra)
					rec["videos"] = extra["videos"]
					rec["watch/providers"] = extra["watch/providers"]
					json.NewEncoder(w).Encode(rec)
				default:
					t.Error("unexpected append")
					w.WriteHeader(404)
				}
			}))
			defer server.Close()
			a := newApp(settings{token: "fixture", base: server.URL + "/"})
			code, p := call(t, a, "/api/artwork?id=arrival-2016")
			if code != 200 {
				t.Fatal(code, p)
			}
			if test.good {
				if p["backdrop"] != "https://image.tmdb.org/t/p/w780/fixture-arrival-wide.jpg" {
					t.Fatal(p)
				}
				code, d := call(t, a, "/api/movie?id=arrival-2016&region=IN")
				if code != 200 || d["trailer"] != "abcdefghijk" {
					t.Fatal(code, d)
				}
				if calls.Load() != 1 {
					t.Fatal("combined response not reused", calls.Load())
				}
			} else {
				if p["poster"] != nil || p["backdrop"] != nil {
					t.Fatal("unverified pinned image", p)
				}
				if _, d := call(t, a, "/api/movie?id=arrival-2016&region=IN"); d["trailer"] != nil || d["error"] == nil {
					t.Fatal("unverified trailer", d)
				}
				if calls.Load() != 1 {
					t.Fatal(calls.Load())
				}
			}
		})
	}
}
func TestAmbiguousCandidatesAreCheckedByDirector(t *testing.T) {
	for _, both := range []bool{false, true} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.URL.Path {
			case "/search/movie":
				fmt.Fprint(w, `{"results":[{"id":1,"title":"Arrival","original_language":"en","release_date":"2016-11-01","poster_path":"/wrong-search.jpg"},{"id":2,"title":"Arrival","original_language":"en","release_date":"2016-11-01"}]}`)
			case "/movie/1", "/movie/2":
				id := strings.TrimPrefix(r.URL.Path, "/movie/")
				director := "Wrong Director"
				if id == "2" || both {
					director = "Denis Villeneuve"
				}
				fmt.Fprintf(w, `{"id":%s,"title":"Arrival","original_language":"en","release_date":"2016-11-01","poster_path":"/candidate-%s.jpg","credits":{"crew":[{"name":"%s","job":"Director"}]}}`, id, id, director)
			default:
				t.Error("unexpected path", r.URL.Path)
				w.WriteHeader(404)
			}
		}))
		a := newApp(settings{token: "fixture", base: server.URL + "/", pins: map[string]int64{}})
		code, p := call(t, a, "/api/artwork?id=arrival-2016")
		server.Close()
		if code != 200 {
			t.Fatal(code, p)
		}
		if both && p["poster"] != nil {
			t.Fatal("ambiguous director match", p)
		}
		if !both && p["poster"] != "https://image.tmdb.org/t/p/w342/candidate-2.jpg" {
			t.Fatal("must not choose first candidate", p)
		}
	}
}
func TestYearlessFallbackRequiresCorroboration(t *testing.T) {
	var count atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		count.Add(1)
		switch r.URL.Path {
		case "/search/movie":
			if r.URL.Query().Get("year") != "" {
				fmt.Fprint(w, `{"results":[]}`)
			} else {
				fmt.Fprint(w, `{"results":[{"id":91,"title":"Arrival","original_language":"en","release_date":"2017-01-12"}]}`)
			}
		case "/movie/91":
			fmt.Fprint(w, strings.Replace(pinnedArrival, "329865", "91", 1))
		default:
			t.Error("unexpected lookup", r.URL.Path)
			w.WriteHeader(404)
		}
	}))
	defer server.Close()
	a := newApp(settings{token: "fixture", base: server.URL + "/", pins: map[string]int64{}})
	code, p := call(t, a, "/api/artwork?id=arrival-2016")
	if code != 200 || p["poster"] != "https://image.tmdb.org/t/p/w342/fixture-arrival.jpg" || count.Load() != 3 {
		t.Fatal(code, p, count.Load())
	}
}
func TestAmbiguousLookupFailureIsNotAFirstMatch(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/search/movie":
			fmt.Fprint(w, `{"results":[{"id":1,"title":"Arrival","original_language":"en","release_date":"2016-11-01"},{"id":2,"title":"Arrival","original_language":"en","release_date":"2016-11-01"}]}`)
		case "/movie/1":
			fmt.Fprint(w, strings.Replace(pinnedArrival, "329865", "1", 1))
		case "/movie/2":
			w.WriteHeader(503)
		default:
			w.WriteHeader(404)
		}
	}))
	defer server.Close()
	a := newApp(settings{token: "fixture", base: server.URL + "/", pins: map[string]int64{}})
	code, p := call(t, a, "/api/artwork?id=arrival-2016")
	if code != 502 || p["poster"] != nil {
		t.Fatal(code, p)
	}
}
