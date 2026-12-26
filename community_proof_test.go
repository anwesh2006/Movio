package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestCommunityProof(t *testing.T) {
	now := time.Unix(1700000000, 0)
	t.Setenv("MOVIO_COMMUNITY_FILM_SECRET", "")
	if communityFilmProof(451, now) != "" {
		t.Fatal("unexpected proof without key")
	}
	t.Setenv("MOVIO_COMMUNITY_FILM_SECRET", "bad")
	if communityFilmProof(451, now) != "" {
		t.Fatal("unexpected malformed key proof")
	}
	k := strings.Repeat("ab", 32)
	t.Setenv("MOVIO_COMMUNITY_FILM_SECRET", k)
	p := communityFilmProof(451, now)
	key, _ := hex.DecodeString(k)
	h := hmac.New(sha256.New, key)
	fmt.Fprintf(h, "movio-community-film:v1:451:1700001800")
	if p != fmt.Sprintf("v1.1700001800.%x", h.Sum(nil)) {
		t.Fatal("unexpected proof format")
	}
	if p == communityFilmProof(452, now) || p == communityFilmProof(451, now.Add(time.Second)) || communityFilmProof(0, now) != "" || communityFilmProof(2147483648, now) != "" {
		t.Fatal("proof binding or bounds failure")
	}
}
func TestVerifiedCommunityIDSeedAndDynamic(t *testing.T) {
	t.Setenv("MOVIO_COMMUNITY_FILM_SECRET", strings.Repeat("ab", 32))
	good := strings.Replace(pinnedArrival, `"id":329865`, `"id":329865,"adult":false`, 1)
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/movie/329865" {
			t.Errorf("unexpected provider path %s", r.URL.Path)
			w.WriteHeader(404)
			return
		}
		fmt.Fprint(w, good)
	}))
	defer s.Close()
	a := newApp(settings{token: "fixture", base: s.URL + "/"})
	_, seed := call(t, a, "/api/movie?id=arrival-2016&region=IN")
	_, remote := call(t, a, "/api/movie?id=tmdb-329865&region=US")
	for _, got := range []map[string]any{seed, remote} {
		if got["tmdbId"] != float64(329865) {
			t.Fatal("wrong verified id", got)
		}
		proof, ok := got["communityProof"].(string)
		if !ok {
			t.Fatal("proof unavailable", got)
		}
		parts := strings.Split(proof, ".")
		if len(parts) != 3 {
			t.Fatal("invalid proof")
		}
		expiry, e := strconv.ParseInt(parts[1], 10, 64)
		if e != nil || expiry <= time.Now().Unix() || expiry > time.Now().Unix()+1801 {
			t.Fatal("nonfresh proof")
		}
	}
	t.Setenv("MOVIO_COMMUNITY_FILM_SECRET", "")
	_, unconfigured := call(t, a, "/api/movie?id=arrival-2016&region=IN")
	if unconfigured["tmdbId"] != float64(329865) || unconfigured["communityProof"] != nil {
		t.Fatal("uncfg should still yield normal details", unconfigured)
	}
}
