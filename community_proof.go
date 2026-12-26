package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"time"
)

// Dedicated, scoped 256-bit secret, provisioned only in the server Preview
// environment and private DB. Neither secrets nor raw provider identities
// are exposed: this signs numeric verified movie IDs only.
func communityFilmProof(tmdbID int64, now time.Time) string {
	if tmdbID <= 0 || tmdbID > 2147483647 {
		return ""
	}
	raw := os.Getenv("MOVIO_COMMUNITY_FILM_SECRET")
	if len(raw) != 64 {
		return ""
	}
	key, err := hex.DecodeString(raw)
	if err != nil || len(key) != 32 {
		return ""
	}
	expiry := now.Add(30 * time.Minute).Unix()
	h := hmac.New(sha256.New, key)
	fmt.Fprintf(h, "movio-community-film:v1:%d:%d", tmdbID, expiry)
	return fmt.Sprintf("v1.%d.%x", expiry, h.Sum(nil))
}
