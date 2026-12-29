package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSync(t *testing.T) {
	lib, dest := t.TempDir(), t.TempDir()
	os.Mkdir(filepath.Join(lib, "a"), 0o755)
	os.WriteFile(filepath.Join(lib, "a", "1.png"), []byte("x"), 0o644)
	os.WriteFile(filepath.Join(lib, ".access.json"), []byte("secret"), 0o600)
	if err := merge(lib, dest); err != nil || len(files(dest)) != 1 {
		t.Fatal("photo not copied", err)
	}
	if _, err := os.Stat(filepath.Join(dest, ".access.json")); err == nil {
		t.Fatal("keys must never leave the library")
	}
	if checkDestination(lib, filepath.Join(lib, "backup")) == nil || checkDestination(lib, dest) != nil {
		t.Fatal("destination check")
	}
}
