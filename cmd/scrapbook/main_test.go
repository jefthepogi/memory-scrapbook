package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestGuards(t *testing.T) {
	dir := t.TempDir()
	s := server(dir, http.Dir(t.TempDir()), openAccess(dir, "secret"), nil, []string{"localhost"})
	for _, c := range []struct {
		method, url, token string
		want               int
	}{
		{"GET", "http://localhost/api/books", "", 401},
		{"GET", "http://localhost/assets/a/b.jpg", "", 403},
		{"GET", "http://evil.test/api/books", "", 403},
		{"POST", "http://localhost/api/books", "", 401},
		{"POST", "http://localhost/api/books", "secret", 200},
		{"PUT", "http://localhost/api/books/.hidden", "secret", 400},
	} {
		r := httptest.NewRequest(c.method, c.url, strings.NewReader(`{"title":"t"}`))
		r.Header.Set("Authorization", "Bearer "+c.token)
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		if w.Code != c.want {
			t.Errorf("%s %s = %d, want %d", c.method, c.url, w.Code, c.want)
		}
	}
}

func TestInviteScope(t *testing.T) {
	a := openAccess(t.TempDir(), "secret")
	code, _ := a.invite("editor", "journal:a")
	key, ok := a.join(code, "", "Sam")
	if _, again := a.join(code, "", "Eve"); !ok || again {
		t.Fatal("an invite must work exactly once")
	}
	u := a.user(key)
	if a.role(u, "a") != ranks["editor"] || a.role(u, "b") != 0 || a.role(u, "") != 0 {
		t.Fatal("access leaked beyond the shared journal")
	}
	if a.remove(u); a.user(key) != "" {
		t.Fatal("removed member still has access")
	}
}

func TestDiscard(t *testing.T) {
	lib := t.TempDir()
	os.Mkdir(filepath.Join(lib, "a"), 0o755)
	if err := discard(lib, filepath.Join(lib, "a")); err != nil {
		t.Fatal(err)
	}
	if books, _ := list(lib); len(books) != 0 {
		t.Fatal("deleted journal is still listed")
	}
}
