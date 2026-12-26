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

const matchJSON = `{"results":[{"id":1,"title":"Arrival","original_title":"Arrival","release_date":"2016-11-01","original_language":"en","poster_path":"/fixture.jpg","backdrop_path":"https://evil.invalid/fake.png"},{"id":2,"title":"Arrival","release_date":"1996-01-01","original_language":"en"}]}`
const detailJSON = `{"id":1,"poster_path":"/fixture.jpg","backdrop_path":"/fixture2.jpg","videos":{"results":[{"official":false,"site":"YouTube","type":"Trailer","key":"12345678901"},{"official":true,"site":"YouTube","type":"Trailer","key":"invalid"},{"official":true,"site":"YouTube","type":"Trailer","key":"abcdefghijk"}]},"watch/providers":{"results":{"IN":{"link":"https://www.themoviedb.org/movie/1/watch","flatrate":[{"provider_name":"Fixture provider"}]}}}}`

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
			if r.URL.Query().Get("append_to_response") != "videos,watch/providers" {
				t.Error("invalid details query")
			}
			fmt.Fprint(w, detailJSON)
		default:
			t.Error("unexpected path", r.URL.Path)
			w.WriteHeader(404)
		}
	}))
	defer s.Close()
	a := newApp(settings{token: "fixture-token", base: s.URL + "/"})
	if code, _ := call(t, a, "/api/artwork?id=made-up"); code != 400 {
		t.Fatal(code)
	}
	if code, _ := call(t, a, "/api/movie?id=arrival-2016&region=ZZ"); code != 400 {
		t.Fatal(code)
	}
	if code, p := call(t, a, "/api/artwork?id=arrival-2016"); code != 200 || p["poster"] != "https://image.tmdb.org/t/p/w342/fixture.jpg" || p["backdrop"] != nil {
		t.Fatal(code, p)
	}
	if code, p := call(t, a, "/api/movie?id=arrival-2016&region=IN"); code != 200 || p["trailer"] != "abcdefghijk" || p["backdrop"] != "https://image.tmdb.org/t/p/w780/fixture2.jpg" || p["link"] != "https://www.themoviedb.org/movie/1/watch" || len(p["offers"].([]any)) != 1 {
		t.Fatal(code, p)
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
		a := newApp(settings{token: "fixture", base: s.URL + "/"})
		if code, p := call(t, a, "/api/artwork?id=arrival-2016"); code != 200 || p["poster"] != nil || p["backdrop"] != nil {
			t.Fatal(code, p)
		}
		if code, p := call(t, a, "/api/movie?id=arrival-2016&region=IN"); code != 200 || !strings.Contains(fmt.Sprint(p["error"]), "unambiguous") {
			t.Fatal(code, p)
		}
		if n.Load() != 1 {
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
		a := newApp(settings{token: "fixture-token", base: s.URL + "/"})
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
	a := newApp(settings{token: "fixture", base: s.URL + "/"})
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
