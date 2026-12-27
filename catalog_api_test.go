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
	"time"
)

const dynamicMovie = `{"id":451,"adult":false,"title":"Fixture Film","original_language":"en","release_date":"2016-11-01","runtime":103,"genres":[{"id":878,"name":"Science Fiction"}],"poster_path":"/poster.jpg","overview":"A fixture overview.","videos":{"results":[{"official":true,"site":"YouTube","type":"Trailer","key":"fixture0001"}]},"credits":{"cast":[{"id":3101,"name":"Fixture Star"},{"id":3102,"name":"Missing Profile"},{"id":3103,"name":"Malformed Profile"}],"crew":[{"name":"Fixture Director","job":"Director"}]}}`

func TestCatalogPaginationValidationAndPrivacy(t *testing.T) {
	var n atomic.Int32
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n.Add(1)
		q := r.URL.Query()
		if q.Get("include_adult") != "false" || q.Get("page") != "2" || r.Header.Get("Authorization") != "Bearer test" {
			t.Error("query/credential mismatch")
		}
		switch r.URL.Path {
		case "/discover/movie":
			if q.Get("with_genres") != "18|878" || q.Get("without_genres") != "27" || q.Get("with_original_language") != "ko" || q.Get("with_runtime.lte") != "119" || q.Get("with_runtime.gte") != "1" {
				t.Errorf("filters %v", q)
			}
		case "/search/movie":
			if q.Get("query") != "user's precise title" {
				t.Errorf("search %v", q)
			}
		default:
			t.Error("bad path", r.URL.Path)
		}
		fmt.Fprint(w, `{"page":2,"total_pages":1500,"results":[{"id":451,"adult":false,"title":"Fixture Film","original_language":"en","release_date":"2020-02-01","genre_ids":[878],"poster_path":"/a.jpg"},{"id":451,"title":"duplicate"},{"id":452,"adult":true,"title":"Reject"},{"id":0,"title":"Reject"}]}`)
	}))
	defer s.Close()
	a := newApp(settings{token: "test", base: s.URL + "/"})
	for _, p := range []string{"/api/catalog?mode=discover&page=2&genres=Sci-fi,Drama&exclude=Horror&language=ko&maxRuntime=119", "/api/catalog?mode=search&page=2&q=user%27s+precise+title"} {
		for i := 0; i < 2; i++ {
			code, v := call(t, a, p)
			if code != 200 || v["totalPages"] != float64(500) || v["hasMore"] != true || len(v["films"].([]any)) != 1 {
				t.Fatal(code, v)
			}
			f := v["films"].([]any)[0].(map[string]any)
			if f["id"] != "tmdb-451" || f["runtime"] != nil || f["genres"].([]any)[0] != "Sci-fi" || f["director"] != "" {
				t.Error("fabricated/unexpected metadata", f)
			}
		}
	}
	if code, v := call(t, a, "/api/artwork?id=tmdb-451"); code != 200 || v["poster"] != "https://image.tmdb.org/t/p/w342/a.jpg" {
		t.Fatal(code, v)
	}
	for _, p := range []string{"mode=search", "mode=search&q=abc&notes=hello", "mode=search&q=a&q=b", "mode=discover&page=501", "mode=discover&maxRuntime=-1", "mode=discover&genres=Nonsense", "mode=discover&language=zzzz", "mode=discover&more=true", "mode=discover&minRuntime=60&maxRuntime=30"} {
		if code, _ := call(t, a, "/api/catalog?"+p); code != 400 {
			t.Fatalf("%s -> %d", p, code)
		}
	}
	if n.Load() != 3 {
		t.Fatal("wanted 3 calls (one cached discovery and two uncached title searches), got", n.Load())
	}
	without := newApp(settings{})
	for _, p := range []string{"/api/catalog?mode=discover", "/api/cast-imdb?person=3101"} {
		if code, _ := call(t, without, p); code != 503 {
			t.Fatal(code)
		}
	}
	private := newApp(settings{token: "test", password: "test-local-secret"})
	if code, _ := call(t, private, "/api/catalog?mode=discover"); code != 401 {
		t.Fatal("private gate failed")
	}
}
func TestDynamicDetailsRegionSharingAndCastLinks(t *testing.T) {
	var movies, people atomic.Int32
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/movie/451":
			movies.Add(1)
			time.Sleep(15 * time.Millisecond)
			fmt.Fprint(w, dynamicMovie)
		case "/person/3101/external_ids":
			people.Add(1)
			fmt.Fprint(w, `{"id":3101,"imdb_id":"nm0031001"}`)
		case "/person/3102/external_ids":
			people.Add(1)
			fmt.Fprint(w, `{"id":3102,"imdb_id":null}`)
		case "/person/3103/external_ids":
			people.Add(1)
			fmt.Fprint(w, `{"id":1,"imdb_id":"nm0031001"}`)
		default:
			t.Errorf("unexpected request %s", r.URL.Path)
			w.WriteHeader(404)
		}
	}))
	defer s.Close()
	a := newApp(settings{token: "test", base: s.URL + "/"})
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if code, v := call(t, a, "/api/movie?id=tmdb-451&region=IN"); code != 200 || v["film"].(map[string]any)["director"] != "Fixture Director" || v["trailer"] != "fixture0001" {
				t.Error(code, v)
			}
		}()
	}
	wg.Wait()
	_, v := call(t, a, "/api/movie?id=tmdb-451&region=US")
	if v["region"] != "US" || v["film"].(map[string]any)["runtime"] != float64(103) || movies.Load() != 1 || people.Load() != 0 {
		t.Fatal("region sharing or deferred lookup failed", v)
	}
	links := v["cast"].([]any)
	for i, x := range links {
		path := x.(map[string]any)["imdbLookup"].(string)
		for repeat := 0; repeat < 2; repeat++ {
			w := httptest.NewRecorder()
			a.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
			if i == 0 {
				if w.Code != 302 || w.Header().Get("Location") != "https://www.imdb.com/name/nm0031001/" {
					t.Error(w)
				}
			} else if w.Code != 404 || w.Header().Get("Location") != "" {
				t.Error("unverified IMDb redirect")
			}
		}
	}
	if code, _ := call(t, a, "/api/cast-imdb?movie=tmdb-451&region=US&person=999"); code != 404 {
		t.Fatal(code)
	}
	if people.Load() != 3 {
		t.Fatal("wrong person endpoint count", people.Load())
	}
}
func TestDynamicDetailsRejectUnsafeOrUnlinkedRecords(t *testing.T) {
	for _, body := range []string{strings.Replace(dynamicMovie, "\"adult\":false", "\"adult\":true", 1), strings.Replace(dynamicMovie, "\"adult\":false,", "", 1), strings.Replace(dynamicMovie, "\"id\":451", "\"id\":999", 1)} {
		s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, body) }))
		a := newApp(settings{token: "test", base: s.URL + "/"})
		_, v := call(t, a, "/api/movie?id=tmdb-451&region=IN")
		s.Close()
		if v["error"] == nil || v["cast"] != nil || v["poster"] != nil {
			t.Fatal(v)
		}
	}
	a := newApp(settings{token: "test"})
	for _, id := range []string{"tmdb-0", "tmdb-+12", "tmdb-123x", "tmdb-222222222222", "tmdb-001", "tmdb-9%2Fbad"} {
		if code, _ := call(t, a, "/api/movie?id="+id+"&region=IN"); code != 400 {
			t.Error(id, code)
		}
	}
}
func TestMovieDataCacheBound(t *testing.T) {
	m := newMemo[int](3, time.Hour)
	for i := 0; i < 7; i++ {
		m.put(fmt.Sprint(i), i)
	}
	if len(m.entries) != 3 {
		t.Fatal(len(m.entries))
	}
	if v, ok := m.get("6"); !ok || v != 6 {
		t.Fatal("recent entry missing")
	}
}
func TestMovieFixtureJSON(t *testing.T) {
	var v upstreamMovie
	if e := json.Unmarshal([]byte(dynamicMovie), &v); e != nil || v.ID != 451 {
		t.Fatal(e)
	}
}
