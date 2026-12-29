package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestGuards(t *testing.T) {
	s := server(t.TempDir(), t.TempDir(), "secret", nil, []string{"localhost"})
	for _, c := range []struct {
		method, url, token string
		want               int
	}{
		{"GET", "http://localhost/api/books", "", 200},
		{"GET", "http://evil.test/api/books", "", 403},
		{"POST", "http://localhost/api/books", "", 401},
		{"POST", "http://localhost/api/books", "secret", 200},
		{"PUT", "http://localhost/api/books/.hidden", "secret", 400},
	} {
		r := httptest.NewRequest(c.method, c.url, strings.NewReader(`{"title":"t"}`))
		r.Header.Set("X-Token", c.token)
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		if w.Code != c.want {
			t.Errorf("%s %s = %d, want %d", c.method, c.url, w.Code, c.want)
		}
	}
}
