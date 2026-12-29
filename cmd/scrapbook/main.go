// Command scrapbook serves a folder of photo books.
package main

import (
	"crypto/rand"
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
	"os/exec"
	"path/filepath"
	"runtime"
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
	Files []string `json:"files,omitempty"`
	Order []string `json:"order,omitempty"`
	Role  int      `json:"role,omitempty"`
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
		b.ID, b.Pages, b.Files = d.Name(), nil, nil
		files, _ := os.ReadDir(filepath.Join(lib, d.Name()))
		for _, f := range files { // ReadDir sorts by name, the default page order.
			ext := strings.ToLower(filepath.Ext(f.Name()))
			if f.Type().IsRegular() && !strings.HasPrefix(f.Name(), ".") && slices.Contains([]string{".jpg", ".jpeg", ".png", ".gif", ".webp"}, ext) {
				b.Files = append(b.Files, f.Name())
			}
		}
		rank := func(name string) int {
			if i := slices.Index(b.Order, name); i >= 0 {
				return i
			}
			return len(b.Order)
		}
		slices.SortStableFunc(b.Files, func(x, y string) int { return rank(x) - rank(y) })
		for _, name := range b.Files {
			b.Pages = append(b.Pages, "/assets/"+url.PathEscape(b.ID)+"/"+url.PathEscape(name))
		}
		books = append(books, b)
	}
	return books, err
}

func saveMeta(dir string, b Book) error {
	b.ID, b.Pages, b.Files, b.Role = "", nil, nil, 0
	data, err := json.MarshalIndent(b, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, "book.json"), data, 0o644)
}

func readMeta(dir string) (b Book) {
	b = Book{Title: filepath.Base(dir), Color: "#2a9d8f", Ratio: "portrait"}
	if data, err := os.ReadFile(filepath.Join(dir, "book.json")); err == nil {
		if err := json.Unmarshal(data, &b); err != nil {
			log.Print(err)
		}
	}
	return
}

// discard moves a journal or page into .trash, so a mistake can be undone by hand.
func discard(lib, path string) error {
	bin := filepath.Join(lib, ".trash")
	if err := os.MkdirAll(bin, 0o755); err != nil {
		return err
	}
	return os.Rename(path, filepath.Join(bin, fmt.Sprintf("%d-%s", time.Now().UnixNano(), filepath.Base(path))))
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

func reply(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	json.NewEncoder(w).Encode(v)
}

func bearer(r *http.Request) string {
	return strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
}

func server(lib string, web http.FileSystem, acl *access, origins, hosts []string) http.Handler {
	mux := http.NewServeMux()
	who := func(r *http.Request) string { return acl.user(bearer(r)) }
	fail := func(w http.ResponseWriter, err error, code int) { http.Error(w, err.Error(), code) }
	mux.HandleFunc("GET /api/books", func(w http.ResponseWriter, r *http.Request) {
		books, err := list(lib)
		if err != nil {
			fail(w, err, 500)
			return
		}
		user := who(r)
		seen := []Book{}
		for _, bk := range books {
			if bk.Role = acl.role(user, bk.ID); bk.Role > 0 {
				for i := range bk.Pages {
					bk.Pages[i] = acl.signed(bk.Pages[i])
				}
				seen = append(seen, bk)
			}
		}
		reply(w, map[string]any{"role": acl.role(user, ""), "books": seen})
	})
	mux.HandleFunc("POST /api/join", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Code, Name string }
		json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&in)
		if key, ok := acl.join(in.Code, bearer(r), in.Name); ok {
			reply(w, map[string]string{"key": key})
		} else {
			http.Error(w, "this invite link is used or expired", 410)
		}
	})
	owner := func(next http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if acl.role(who(r), "") < ranks["owner"] {
				http.Error(w, "only the owner can do that", 403)
				return
			}
			next(w, r)
		}
	}
	mux.HandleFunc("POST /api/invites", owner(func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Relation, Object string }
		json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&in)
		id, journal := strings.CutPrefix(in.Object, "journal:")
		if (in.Relation != "viewer" && in.Relation != "editor") || (in.Object != workspace && !(journal && valid(id))) {
			http.Error(w, "bad invite", 400)
			return
		}
		code, err := acl.invite(in.Relation, in.Object)
		if err != nil {
			fail(w, err, 500)
			return
		}
		reply(w, map[string]string{"code": code})
	}))
	mux.HandleFunc("GET /api/members", owner(func(w http.ResponseWriter, r *http.Request) { reply(w, acl.members()) }))
	mux.HandleFunc("DELETE /api/members/{user}", owner(func(w http.ResponseWriter, r *http.Request) {
		if err := acl.remove(r.PathValue("user")); err != nil {
			fail(w, err, 500)
		}
	}))
	// put creates or updates a book's settings.
	put := func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		if acl.role(who(r), id) < ranks["editor"] {
			http.Error(w, "you can only view this", 403)
			return
		}
		if id == "" {
			id = random()
		}
		var b Book
		if !valid(id) || json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&b) != nil {
			http.Error(w, "bad book", 400)
			return
		}
		dir := filepath.Join(lib, id)
		b.Order = readMeta(dir).Order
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
		if acl.role(who(r), id) < ranks["editor"] {
			http.Error(w, "you can only view this", 403)
			return
		}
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
	// change guards the routes that modify one journal.
	change := func(need string, action func(w http.ResponseWriter, r *http.Request, dir string) error) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			id := r.PathValue("id")
			if !valid(id) || acl.role(who(r), id) < ranks[need] {
				http.Error(w, "you are not allowed to do that", 403)
				return
			}
			if err := action(w, r, filepath.Join(lib, id)); err != nil {
				fail(w, err, 400)
			}
		}
	}
	mux.HandleFunc("PUT /api/books/{id}/order", change("editor", func(w http.ResponseWriter, r *http.Request, dir string) error {
		var in struct{ Order []string }
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&in); err != nil {
			return err
		}
		b := readMeta(dir)
		b.Order = in.Order
		return saveMeta(dir, b)
	}))
	mux.HandleFunc("DELETE /api/books/{id}", change("owner", func(w http.ResponseWriter, r *http.Request, dir string) error {
		return discard(lib, dir)
	}))
	mux.HandleFunc("DELETE /api/books/{id}/pages/{name}", change("editor", func(w http.ResponseWriter, r *http.Request, dir string) error {
		name := r.PathValue("name")
		if !valid(name) || !slices.Contains([]string{".jpg", ".jpeg", ".png", ".gif", ".webp"}, strings.ToLower(filepath.Ext(name))) {
			return fmt.Errorf("not a page")
		}
		return discard(lib, filepath.Join(dir, name))
	}))
	assets := http.StripPrefix("/assets/", http.FileServer(http.Dir(lib)))
	mux.HandleFunc("GET /assets/", func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/") || strings.Contains(r.URL.Path, "/.") {
			http.NotFound(w, r)
			return
		}
		q := r.URL.Query()
		if !acl.verify(r.URL.Path, q.Get("e"), q.Get("s")) {
			http.Error(w, "link expired; reload", 403)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		assets.ServeHTTP(w, r)
	})
	mux.HandleFunc("GET /api/settings", func(w http.ResponseWriter, r *http.Request) {
		s := loadSettings(lib)
		if acl.role(who(r), "") < ranks["owner"] {
			s.Backup = Backup{}
		}
		reply(w, s)
	})
	mux.HandleFunc("PUT /api/settings", owner(func(w http.ResponseWriter, r *http.Request) {
		s := loadSettings(lib)
		last := s.Backup.Last
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&s) != nil {
			http.Error(w, "bad settings", 400)
			return
		}
		s.Backup.Last = last
		if s.Backup.Destination != "" {
			if err := checkDestination(lib, s.Backup.Destination); err != nil {
				fail(w, err, 400)
				return
			}
		}
		if err := storeSettings(lib, s); err != nil {
			fail(w, err, 500)
		}
	}))
	mux.HandleFunc("POST /api/backup", owner(func(w http.ResponseWriter, r *http.Request) {
		if err := runBackup(lib); err != nil {
			fail(w, err, 400)
		}
	}))
	mux.Handle("GET /", http.FileServer(web))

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
			h.Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE")
			h.Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
			h.Set("Access-Control-Allow-Private-Network", "true")
		}
		if r.Method == http.MethodOptions {
			return
		}
		p := r.URL.Path
		if strings.HasPrefix(p, "/api/") && p != "/api/join" && who(r) == "" {
			http.Error(w, "you need an invite or the owner link", 401)
			return
		}
		mux.ServeHTTP(w, r)
	})
}

// defaultLibrary keeps using ./library if present, else a folder in the home directory.
func defaultLibrary() string {
	home, err := os.UserHomeDir()
	if _, local := os.Stat("library"); local == nil || err != nil {
		return "library"
	}
	return filepath.Join(home, "MemoryScrapbook")
}

func openBrowser(link string) {
	name, args := "xdg-open", []string{link}
	switch runtime.GOOS {
	case "darwin":
		name = "open"
	case "windows":
		name, args = "rundll32", []string{"url.dll,FileProtocolHandler", link}
	}
	if err := exec.Command(name, args...).Start(); err != nil {
		log.Print("open the owner link yourself: ", err)
	}
}

func main() {
	lib := flag.String("library", defaultLibrary(), "folder that holds your books")
	open := flag.Bool("open", embedded != nil, "open the browser on start")
	web := flag.String("web", "", "built front end folder (release builds include it)")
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
	acl := openAccess(*lib, os.Getenv("SCRAPBOOK_TOKEN"))
	log.Printf("owner link: http://%s/#key=%s", *addr, acl.OwnerKey)
	log.Printf("with npm run dev: http://localhost:5173/#key=%s", acl.OwnerKey)
	var ui http.FileSystem = http.Dir("dist")
	if *web != "" {
		ui = http.Dir(*web)
	} else if embedded != nil {
		ui = embedded
	}
	listener, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatal(err)
	}
	if *open {
		openBrowser(fmt.Sprintf("http://%s/#key=%s", *addr, acl.OwnerKey))
	}
	go schedule(*lib)
	log.Fatal(http.Serve(listener, server(*lib, ui, acl,
		[]string{"http://localhost:5173", strings.TrimRight(*origin, "/")},
		[]string{"localhost", "127.0.0.1", "::1", *host})))
}
