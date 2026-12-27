package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync/atomic"
	"testing"
	"time"
)

func TestSearchNoSharedQueryCacheAndCancellation(t *testing.T) {
	var calls atomic.Int32
	started := make(chan struct{}, 1)
	canceled := make(chan struct{}, 1)
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.URL.Query().Get("query") == "abandoned fixture text" {
			started <- struct{}{}
			select {
			case <-r.Context().Done():
				canceled <- struct{}{}
				return
			case <-time.After(time.Second):
				t.Error("provider request was not canceled")
				return
			}
		}
		fmt.Fprint(w, `{"page":1,"total_pages":1,"results":[{"id":451,"title":"Public Movie","original_language":"en","poster_path":"/public.jpg"}]}`)
	}))
	defer provider.Close()
	a := newApp(settings{token: "fixture", base: provider.URL + "/"})
	q := url.Values{"mode": {"search"}, "q": {"private fixture title"}}
	for i := 0; i < 2; i++ {
		if _, status := a.catalog(context.Background(), "test", q); status != 200 {
			t.Fatal(status)
		}
	}
	if calls.Load() != 2 {
		t.Fatal("query result was shared across calls", calls.Load())
	}
	a.remote.pages.mu.Lock()
	if len(a.remote.pages.entries) != 0 || len(a.remote.pages.pending) != 0 {
		t.Fatal("private search text retained in shared page cache")
	}
	a.remote.pages.mu.Unlock()
	if code, v := call(t, a, "/api/artwork?id=tmdb-451"); code != 200 || v["poster"] != "https://image.tmdb.org/t/p/w342/public.jpg" {
		t.Fatal("public ID metadata cache not reused", code, v)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan struct{})
	go func() {
		defer close(done)
		a.catalog(ctx, "test", url.Values{"mode": {"search"}, "q": {"abandoned fixture text"}})
	}()
	select {
	case <-started:
	case <-time.After(time.Second):
		t.Fatal("provider did not start")
	}
	cancel()
	select {
	case <-canceled:
	case <-time.After(time.Second):
		t.Fatal("provider cancellation not propagated")
	}
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("app request remained active")
	}
}
