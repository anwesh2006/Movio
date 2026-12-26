package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAccountPublicConfigOnly(t *testing.T) {
	t.Setenv("MOVIO_SUPABASE_URL", "https://abcdefghijklmnopqrst.supabase.co")
	t.Setenv("MOVIO_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_example_for_mock_tests")
	t.Setenv("MOVIO_AUTH_REDIRECT_ORIGIN", "https://movio.example")
	a := newApp(settings{})
	w := httptest.NewRecorder()
	a.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/config", nil))
	if !strings.Contains(w.Body.String(), "sb_publishable_example_for_mock_tests") || !strings.Contains(w.Header().Get("Content-Security-Policy"), "connect-src 'self' https://abcdefghijklmnopqrst.supabase.co;") {
		t.Fatal("missing exact public configuration or scoped CSP")
	}
	for _, v := range []string{"sb_secret_private_fixture", "eyJ.service_role.placeholder", ""} {
		t.Setenv("MOVIO_SUPABASE_PUBLISHABLE_KEY", v)
		if getCloudConfig() != nil || cloudPolicy(policy) != policy {
			t.Fatal("unsafe or incomplete key exposed")
		}
	}
	t.Setenv("MOVIO_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_example_for_mock_tests")
	t.Setenv("MOVIO_AUTH_REDIRECT_ORIGIN", "https://*.example.com")
	if getCloudConfig() != nil {
		t.Fatal("wildcard redirect should be rejected")
	}
	t.Setenv("MOVIO_AUTH_REDIRECT_ORIGIN", "")
	t.Setenv("MOVIO_SUPABASE_URL", "https://bad.example")
	if getCloudConfig() != nil {
		t.Fatal("unexpected provider origin")
	}
}
