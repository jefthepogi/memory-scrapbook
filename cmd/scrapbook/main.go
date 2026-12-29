// Command scrapbook serves a folder of photo books.
package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

type Book struct {
	ID    string   `json:"id"`
	Title string   `json:"title"`
	Color string   `json:"color"`
	Ratio string   `json:"ratio"`
	Pages []string `json:"pages,omitempty"`
}

var exts = map[string]string{"image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif", "image/webp": ".webp"}

func random() string {
	b := make([]byte, 8)
	rand.Read(b)
	return hex.EncodeToString(b)
}

func valid(id string) bool {
	return filepath.IsLocal(id) && !strings.ContainsAny(id, `/\`) && !strings.HasPrefix(id, ".")
}

func list(lib string) ([]Book, error) {
	dirs, err := os.ReadDir(lib)
	books := []Book{}
	for _, d := range dirs {
		if !d.IsDir() || !valid(d.Name()) {
			continue
		}
		b := Book{Title: d.Name(), Color: "#2a9d8f", Ratio: "portrait"}
		if data, err := os.ReadFile(filepath.Join(lib, d.Name(), "book.json")); err == nil {
			if err := json.Unmarshal(data, &b); err != nil {
				log.Printf("%s/book.json: %v", d.Name(), err)
			}
		}
		b.ID, b.Pages = d.Name(), nil
		files, _ := os.ReadDir(filepath.Join(lib, d.Name()))
		for _, f := range files { // ReadDir sorts by name, which is the page order.
			ext := strings.ToLower(filepath.Ext(f.Name()))
			if f.Type().IsRegular() && !strings.HasPrefix(f.Name(), ".") && slices.Contains([]string{".jpg", ".jpeg", ".png", ".gif", ".webp"}, ext) {
				b.Pages = append(b.Pages, "/assets/"+url.PathEscape(b.ID)+"/"+url.PathEscape(f.Name()))
			}
		}
		books = append(books, b)
	}
	return books, err
}

func saveMeta(dir string, b Book) error {
	b.ID, b.Pages = "", nil
	data, err := json.MarshalIndent(b, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, "book.json"), data, 0o644)
}

func savePage(dir string, n int, data []byte) error {
	ext, ok := exts[http.DetectContentType(data)]
	if !ok {
		return fmt.Errorf("only JPEG, PNG, GIF and WebP images are accepted")
	}
	name := fmt.Sprintf("%d-%04d-%s%s", time.Now().Unix(), n, random(), ext)
	return os.WriteFile(filepath.Join(dir, name), data, 0o644)
}

// importBackup converts the Export file of the previous browser-only app.
func importBackup(lib, file string) error {
	data, err := os.ReadFile(file)
	if err != nil {
		return err
	}
	var books []struct {
		Title, Color, Ratio string
		Pages               []string
	}
	if err := json.Unmarshal(data, &books); err != nil {
		return err
	}
	colors := map[string]string{"bg-rose-300": "#fda4af", "bg-amber-300": "#fcd34d", "bg-teal-300": "#5eead4", "bg-sky-300": "#7dd3fc", "bg-indigo-300": "#a5b4fc", "bg-stone-300": "#d6d3d1"}
	for _, b := range books {
		dir := filepath.Join(lib, random())
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
		color := colors[b.Color]
		if color == "" {
			color = "#2a9d8f"
		}
		if err := saveMeta(dir, Book{Title: b.Title, Color: color, Ratio: b.Ratio}); err != nil {
			return err
		}
		for i, p := range b.Pages {
			_, enc, _ := strings.Cut(p, ",")
			img, err := base64.StdEncoding.DecodeString(enc)
			if err == nil {
				err = savePage(dir, i, img)
			}
			if err != nil {
				log.Printf("skipped page %d of %q: %v", i+1, b.Title, err)
			}
		}
	}
	return nil
}

func server(lib, web, token string, origins, hosts []string) http.Handler {
	mux := http.NewServeMux()
	fail := func(w http.ResponseWriter, err error, code int) { http.Error(w, err.Error(), code) }
	mux.HandleFunc("GET /api/books", func(w http.ResponseWriter, r *http.Request) {
		books, err := list(lib)
		if err != nil {
			fail(w, err, 500)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(books)
	})
	// put creates or updates a book's settings.
	put := func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		if id == "" {
			id = random()
		}
		var b Book
		if !valid(id) || json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&b) != nil {
			http.Error(w, "bad book", 400)
			return
		}
		dir := filepath.Join(lib, id)
		if err := os.MkdirAll(dir, 0o755); err != nil {
			fail(w, err, 500)
		} else if err := saveMeta(dir, b); err != nil {
			fail(w, err, 500)
		}
	}
	mux.HandleFunc("POST /api/books", put)
	mux.HandleFunc("PUT /api/books/{id}", put)
	mux.HandleFunc("POST /api/books/{id}/pages", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		dir := filepath.Join(lib, id)
		if info, err := os.Stat(dir); !valid(id) || err != nil || !info.IsDir() {
			http.NotFound(w, r)
			return
		}
		data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 25<<20))
		if err == nil {
			err = savePage(dir, 0, data)
		}
		if err != nil {
			fail(w, err, 400)
		}
	})
	assets := http.StripPrefix("/assets/", http.FileServer(http.Dir(lib)))
	mux.HandleFunc("GET /assets/", func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/") || strings.Contains(r.URL.Path, "/.") {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		assets.ServeHTTP(w, r)
	})
	mux.Handle("GET /", http.FileServer(http.Dir(web)))

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.Host)
		if err != nil {
			host = r.Host
		}
		if !slices.Contains(hosts, host) { // blocks DNS rebinding
			http.Error(w, "unknown host; see -host", 403)
			return
		}
		h := w.Header()
		h.Set("Vary", "Origin")
		if o := r.Header.Get("Origin"); slices.Contains(origins, o) {
			h.Set("Access-Control-Allow-Origin", o)
			h.Set("Access-Control-Allow-Methods", "GET, POST, PUT")
			h.Set("Access-Control-Allow-Headers", "Content-Type, X-Token")
			h.Set("Access-Control-Allow-Private-Network", "true")
		}
		if r.Method == http.MethodOptions {
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead && subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Token")), []byte(token)) != 1 {
			http.Error(w, "wrong token", 401)
			return
		}
		mux.ServeHTTP(w, r)
	})
}

func main() {
	lib := flag.String("library", "library", "folder that holds your books")
	web := flag.String("web", "dist", "built front end")
	addr := flag.String("addr", "127.0.0.1:8787", "listen address")
	origin := flag.String("origin", "", "extra allowed web origin, e.g. https://you.vercel.app")
	host := flag.String("host", "", "extra allowed host name, e.g. a tunnel domain")
	backup := flag.String("import", "", "import an old Export .json file, then exit")
	flag.Parse()
	if err := os.MkdirAll(*lib, 0o755); err != nil {
		log.Fatal(err)
	}
	if *backup != "" {
		if err := importBackup(*lib, *backup); err != nil {
			log.Fatal(err)
		}
		return
	}
	token := os.Getenv("SCRAPBOOK_TOKEN")
	if token == "" {
		token = random()
	}
	log.Printf("http://%s  token: %s", *addr, token)
	log.Fatal(http.ListenAndServe(*addr, server(*lib, *web, token,
		[]string{"http://localhost:5173", strings.TrimRight(*origin, "/")},
		[]string{"localhost", "127.0.0.1", "::1", *host})))
}
