package main

import (
	"net/url"
	"os"
	"regexp"
	"strings"
)

type cloudConfig struct {
	URL            string `json:"url"`
	Key            string `json:"key"`
	RedirectOrigin string `json:"redirectOrigin,omitempty"`
}

var supabaseURL = regexp.MustCompile(`^https://[a-z0-9]{20}\.supabase\.co$`)
var publishableKey = regexp.MustCompile(`^sb_publishable_[A-Za-z0-9_-]{15,256}$`)

// Only the public project origin and a new-style publishable key may reach the browser.
// No secret, service-role JWT or database credentials are accepted here.
func getCloudConfig() *cloudConfig {
	u := strings.TrimSuffix(strings.TrimSpace(os.Getenv("MOVIO_SUPABASE_URL")), "/")
	k := strings.TrimSpace(os.Getenv("MOVIO_SUPABASE_PUBLISHABLE_KEY"))
	if !supabaseURL.MatchString(u) || !publishableKey.MatchString(k) {
		return nil
	}
	r := strings.TrimRight(strings.TrimSpace(os.Getenv("MOVIO_AUTH_REDIRECT_ORIGIN")), "/")
	if r != "" {
		parsed, err := url.Parse(r)
		if err != nil || parsed.User != nil || parsed.Opaque != "" || parsed.Hostname() == "" || parsed.Path != "" || parsed.RawQuery != "" || parsed.Fragment != "" || strings.ContainsAny(r, "*\\") || (parsed.Scheme != "https" && !(parsed.Scheme == "http" && (parsed.Hostname() == "localhost" || parsed.Hostname() == "127.0.0.1"))) {
			return nil
		}
	}
	return &cloudConfig{u, k, r}
}
func cloudPolicy(base string) string {
	if c := getCloudConfig(); c != nil {
		return strings.Replace(base, "connect-src 'self'", "connect-src 'self' "+c.URL, 1)
	}
	return base
}
