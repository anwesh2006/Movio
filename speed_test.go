package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
)

func TestPublicLaunchAndCatalogCaching(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, `{"page":1,"total_pages":1,"results":[]}`) }))
	defer upstream.Close()
	a := newApp(settings{token: "fixture", base: upstream.URL + "/"})
	get := func(path string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		a.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		return w
	}
	html := get("/")
	path := regexp.MustCompile(`launch-[a-f0-9]{16}\.mjs`).FindString(html.Body.String())
	if path == "" {
		t.Fatal("missing launch bundle")
	}
	asset := get("/" + path)
	if asset.Code != 200 || !strings.Contains(asset.Header().Get("Cache-Control"), "immutable") || asset.Header().Get("ETag") == "" {
		t.Fatal("bundle cache", asset.Code, asset.Header())
	}
	if !strings.Contains(get("/api/catalog?mode=discover&page=1").Header().Get("Cache-Control"), "s-maxage=120") {
		t.Fatal("public catalog not cached")
	}
	for _, p := range []string{"/api/config", "/api/catalog?mode=discover&page=1&genres=Drama", "/api/catalog?mode=search&page=1&q=film"} {
		if !strings.Contains(get(p).Header().Get("Cache-Control"), "no-store") {
			t.Fatal("private request must not be cached", p)
		}
	}
}
