package main

import (
	"archive/zip"
	"encoding/json"
	"errors"
	"io"
	"log"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"
)

type Appearance struct {
	Name, Theme, Accent, Font, Cover string
}

type Backup struct {
	Destination string
	Method      string // "copy", "sync" (two-way) or "zip"
	Minutes     int    // 0 means only on demand
	Last        time.Time
}

type Settings struct {
	Appearance Appearance
	Backup     Backup
}

var settingsMu, backupMu sync.Mutex

func loadSettings(lib string) Settings {
	settingsMu.Lock()
	defer settingsMu.Unlock()
	s := Settings{Appearance{"Memory scrapbook", "system", "#2a9d8f", "sans", "medium"}, Backup{Method: "copy"}}
	if data, err := os.ReadFile(filepath.Join(lib, ".settings.json")); err == nil {
		if err := json.Unmarshal(data, &s); err != nil {
			log.Print(err)
		}
	}
	return s
}

func storeSettings(lib string, s Settings) error {
	settingsMu.Lock()
	defer settingsMu.Unlock()
	data, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(lib, ".settings.json"), data, 0o600)
}

// real resolves symlinks in the part of a path that exists.
func real(p string) string {
	p, _ = filepath.Abs(p)
	if r, err := filepath.EvalSymlinks(p); err == nil {
		return r
	}
	if parent := filepath.Dir(p); parent != p {
		return filepath.Join(real(parent), filepath.Base(p))
	}
	return p
}

func checkDestination(lib, dest string) error {
	if !filepath.IsAbs(dest) {
		return errors.New("enter a full folder path")
	}
	for _, pair := range [][2]string{{lib, dest}, {dest, lib}} {
		if rel, err := filepath.Rel(real(pair[0]), real(pair[1])); err == nil && (rel == "." || filepath.IsLocal(rel)) {
			return errors.New("the backup folder and the library cannot contain each other")
		}
	}
	return nil
}

// files lists the photos and book.json files of a library, never its keys or settings.
func files(root string) (out []string) {
	books, _ := os.ReadDir(root)
	for _, b := range books {
		if !b.IsDir() || !valid(b.Name()) {
			continue
		}
		entries, _ := os.ReadDir(filepath.Join(root, b.Name()))
		for _, f := range entries {
			image := slices.Contains([]string{".jpg", ".jpeg", ".png", ".gif", ".webp"}, strings.ToLower(filepath.Ext(f.Name())))
			if f.Type().IsRegular() && valid(f.Name()) && (image || f.Name() == "book.json") {
				out = append(out, filepath.Join(b.Name(), f.Name()))
			}
		}
	}
	return
}

// merge adds what `to` is missing. Nothing is deleted; the newer copy of a file wins.
func merge(from, to string) error {
	for _, name := range files(from) {
		src, dst := filepath.Join(from, name), filepath.Join(to, name)
		info, err := os.Stat(src)
		if err != nil {
			return err
		}
		if old, err := os.Lstat(dst); err == nil && (!old.Mode().IsRegular() || !info.ModTime().After(old.ModTime())) {
			continue
		}
		data, err := os.ReadFile(src)
		if err != nil {
			return err
		}
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return err
		}
		if err := os.WriteFile(dst+".tmp", data, 0o644); err != nil {
			return err
		}
		if err := os.Chtimes(dst+".tmp", info.ModTime(), info.ModTime()); err != nil {
			return err
		}
		if err := os.Rename(dst+".tmp", dst); err != nil {
			return err
		}
	}
	return nil
}

func snapshot(lib, dest string) (err error) {
	if err = os.MkdirAll(dest, 0o755); err != nil {
		return
	}
	out, err := os.Create(filepath.Join(dest, "scrapbook-"+time.Now().Format("20060102-150405")+".zip"))
	if err != nil {
		return
	}
	z := zip.NewWriter(out)
	defer func() { err = errors.Join(err, z.Close(), out.Close()) }()
	for _, name := range files(lib) {
		in, err := os.Open(filepath.Join(lib, name))
		if err != nil {
			return err
		}
		w, err := z.Create(filepath.ToSlash(name))
		if err == nil {
			_, err = io.Copy(w, in)
		}
		in.Close()
		if err != nil {
			return err
		}
	}
	return
}

func runBackup(lib string) error {
	backupMu.Lock()
	defer backupMu.Unlock()
	b := loadSettings(lib).Backup
	if err := checkDestination(lib, b.Destination); err != nil {
		return err
	}
	var err error
	switch b.Method {
	case "zip":
		err = snapshot(lib, b.Destination)
	case "sync":
		if err = merge(b.Destination, lib); err == nil {
			err = merge(lib, b.Destination)
		}
	default:
		err = merge(lib, b.Destination)
	}
	if err != nil {
		return err
	}
	s := loadSettings(lib)
	s.Backup.Last = time.Now()
	return storeSettings(lib, s)
}

func schedule(lib string) {
	for range time.Tick(time.Minute) {
		b := loadSettings(lib).Backup
		if b.Minutes > 0 && b.Destination != "" && time.Since(b.Last) >= time.Duration(b.Minutes)*time.Minute {
			if err := runBackup(lib); err != nil {
				log.Print("backup: ", err)
			}
		}
	}
}
