package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
)

func TestExternalRatingsVerifiedLinksAndNoExtraProviderRequests(t *testing.T) {
	var calls atomic.Int32
	body := strings.Replace(dynamicMovie, `"id":451`, `"id":451,"imdb_id":"tt1234567"`, 1)
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/movie/451" {
			t.Errorf("Unexpected provider request %s", r.URL.Path)
			w.WriteHeader(404)
			return
		}
		calls.Add(1)
		fmt.Fprint(w, body)
	}))
	defer s.Close()
	a := newApp(settings{token: "test", base: s.URL + "/"})
	for _, region := range []string{"IN", "US"} {
		code, v := call(t, a, "/api/movie?id=tmdb-451&region="+region)
		if code != 200 {
			t.Fatal(code, v)
		}
		links, ok := v["externalRatings"].(map[string]any)
		if !ok {
			t.Fatal("no links", v)
		}
		for k, want := range map[string]string{
			"imdbUrl":            "https://www.imdb.com/title/tt1234567/",
			"letterboxdUrl":      "https://letterboxd.com/tmdb/451",
			"letterboxdEmbedUrl": "https://embed.letterboxd.com/tmdb/451/embed-histogram/",
		} {
			if links[k] != want {
				t.Errorf("%s: %v", k, links[k])
			}
		}
		r, e := url.Parse(links["rottenTomatoesSearchUrl"].(string))
		if e != nil || r.Scheme != "https" || r.Host != "www.rottentomatoes.com" || r.Path != "/search" || len(r.Query()) != 1 || r.Query().Get("search") == "" {
			t.Fatal("incorrect RT search", r, e)
		}
		if len(links) != 4 {
			t.Fatal("unexpected score or additional provider data", links)
		}
	}
	if calls.Load() != 1 {
		t.Fatal("extra provider requests", calls.Load())
	}
	r := httptest.NewRecorder()
	a.ServeHTTP(r, httptest.NewRequest("GET", "/", nil))
	if !strings.Contains(r.Header().Get("Content-Security-Policy"), "frame-src https://embed.letterboxd.com;") {
		t.Fatal("ratings widget not explicitly scoped")
	}
	if strings.Contains(r.Header().Get("Content-Security-Policy"), "frame-src https:;") {
		t.Fatal("broad frame permission")
	}
}

func TestExternalRatingsStrictIMDbAndSearchEncoding(t *testing.T) {
	adult := false
	d := &upstreamMovie{ID: 451, Adult: &adult, Title: "A & B? # Film", Date: "2024-01-02", IMDbID: "https://evil.example/tt1234567"}
	got := movieRatingLinks(d)
	if got == nil || got.IMDbURL != "" {
		t.Fatal("unverified IMDb ID accepted", got)
	}
	u, e := url.Parse(got.RottenTomatoesSearchURL)
	if e != nil || u.Host != "www.rottentomatoes.com" || u.Query().Get("search") != "A & B? # Film 2024" || len(u.Query()) != 1 {
		t.Fatal("UT query not safely encoded", u, e)
	}
	for _, bad := range []string{"", "nm1234567", "tt12", "tt1234567/../../bad", "tt9876543?x=evil", " tt1234567", "tt1234567890123"} {
		d.IMDbID = bad
		if movieRatingLinks(d).IMDbURL != "" {
			t.Fatalf("invalid IMDb ID accepted %q", bad)
		}
	}
	d.IMDbID = "tt123456789"
	if movieRatingLinks(d).IMDbURL != "https://www.imdb.com/title/tt123456789/" {
		t.Fatal("valid id rejected")
	}
	d.Adult = nil
	if movieRatingLinks(d) != nil {
		t.Fatal("unverified adult state")
	}
	ad := true
	d.Adult = &ad
	if movieRatingLinks(d) != nil {
		t.Fatal("adult record linked")
	}
	d.Adult = &adult
	d.ID = 0
	if movieRatingLinks(d) != nil {
		t.Fatal("invalid TMDB id linked")
	}
	d.ID = 451
	d.Title = ""
	if movieRatingLinks(d) != nil {
		t.Fatal("missing title linked")
	}
}
