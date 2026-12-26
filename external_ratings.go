package main

import (
	"fmt"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// These are verified navigation destinations, not harvested vendor scores.
// The Letterboxd embed is their documented ratings-only widget. No network
// request to these sites occurs in Go; the user explicitly opens/loads it.
type externalRatings struct {
	IMDbURL                 string `json:"imdbUrl,omitempty"`
	LetterboxdURL           string `json:"letterboxdUrl,omitempty"`
	LetterboxdEmbedURL      string `json:"letterboxdEmbedUrl,omitempty"`
	RottenTomatoesSearchURL string `json:"rottenTomatoesSearchUrl,omitempty"`
}

var imdbTitleID = regexp.MustCompile(`^tt[0-9]{7,12}$`)

// Call only on the official, identity-verified TMDB top-level movie response.
// The upstreamMovie imdb_id is documented directly by TMDB's v3 OpenAPI.
func movieRatingLinks(d *upstreamMovie) *externalRatings {
	if d == nil || d.ID <= 0 || d.ID > 2147483647 || d.Adult == nil || *d.Adult {
		return nil
	}
	title := boundedText(d.Title, 250)
	if title == "" {
		return nil
	}
	o := &externalRatings{
		LetterboxdURL:      fmt.Sprintf("https://letterboxd.com/tmdb/%d", d.ID),
		LetterboxdEmbedURL: fmt.Sprintf("https://embed.letterboxd.com/tmdb/%d/embed-histogram/", d.ID),
	}
	if imdbTitleID.MatchString(d.IMDbID) {
		o.IMDbURL = "https://www.imdb.com/title/" + d.IMDbID + "/"
	}
	// Prefer the earliest validated public release year; avoid creating a
	// guessed direct slug. RT title/year query is expressly labeled a search.
	var earliest time.Time
	for _, g := range d.ReleaseDates.Results {
		for _, rd := range g.Dates {
			t, e := time.Parse(time.RFC3339Nano, rd.Date)
			if e == nil && t.Year() > 0 && (earliest.IsZero() || t.Before(earliest)) {
				earliest = t
			}
		}
	}
	t, e := time.Parse("2006-01-02", d.Date)
	if e == nil && t.Year() > 0 && (earliest.IsZero() || t.Before(earliest)) {
		earliest = t
	}
	if !earliest.IsZero() && earliest.Year() <= 9999 {
		title += " " + strconv.Itoa(earliest.Year())
	}
	// URL-encode metadata as the sole search parameter, never splice it into
	// host/path. No private user input, notes or profile details are sent.
	o.RottenTomatoesSearchURL = "https://www.rottentomatoes.com/search?" + url.Values{"search": {strings.TrimSpace(title)}}.Encode()
	return o
}
