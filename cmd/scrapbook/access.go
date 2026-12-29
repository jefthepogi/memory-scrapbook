package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"log"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"sync"
	"time"
)

// Relations, weakest first. A higher one includes the lower ones.
var ranks = map[string]int{"viewer": 1, "editor": 2, "owner": 3}

const workspace = "workspace"

// Tuple reads "user is relation of object"; object is workspace or journal:<id>.
type Tuple struct{ User, Relation, Object string }

type invite struct {
	Relation, Object string
	Expires          time.Time
}

type access struct {
	mu       sync.Mutex
	path     string
	OwnerKey string
	Names    map[string]string // key hash (user id) -> display name
	Tuples   []Tuple
	Invites  map[string]invite // code hash -> invite
}

func hash(s string) string {
	h := sha256.Sum256([]byte(s))
	return hex.EncodeToString(h[:])
}

func openAccess(lib, ownerKey string) *access {
	a := &access{path: filepath.Join(lib, ".access.json"), Names: map[string]string{}, Invites: map[string]invite{}}
	if data, err := os.ReadFile(a.path); err == nil {
		if err := json.Unmarshal(data, a); err != nil {
			log.Fatalf("%s: %v", a.path, err)
		}
	}
	if ownerKey != "" {
		a.OwnerKey = ownerKey
	} else if a.OwnerKey == "" {
		a.OwnerKey = random() + random()
	}
	if err := a.save(); err != nil {
		log.Fatal(err)
	}
	return a
}

func (a *access) save() error {
	data, err := json.MarshalIndent(a, "", "  ")
	if err != nil {
		return err
	}
	if err := os.WriteFile(a.path+".tmp", data, 0o600); err != nil {
		return err
	}
	return os.Rename(a.path+".tmp", a.path)
}

// user turns a key into a user id, or "" if the key is unknown or revoked.
func (a *access) user(key string) string {
	a.mu.Lock()
	defer a.mu.Unlock()
	if hmac.Equal([]byte(hash(key)), []byte(hash(a.OwnerKey))) {
		return "owner"
	}
	if _, ok := a.Names[hash(key)]; ok {
		return hash(key)
	}
	return ""
}

// role is the user's strongest relation to a journal, directly or through the workspace.
// An empty book asks about the workspace itself.
func (a *access) role(user, book string) (best int) {
	if user == "owner" {
		return ranks["owner"]
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	for _, t := range a.Tuples {
		if t.User == user && (t.Object == workspace || book != "" && t.Object == "journal:"+book) {
			best = max(best, ranks[t.Relation])
		}
	}
	return
}

func (a *access) invite(relation, object string) (string, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	code := random() + random()
	a.Invites[hash(code)] = invite{relation, object, time.Now().Add(7 * 24 * time.Hour)}
	return code, a.save()
}

// join spends an invite. An existing user keeps their key and gains one relation.
func (a *access) join(code, key, name string) (string, bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if key == a.OwnerKey {
		return key, true // the owner opening a link keeps the owner key
	}
	in, ok := a.Invites[hash(code)]
	if !ok || time.Now().After(in.Expires) {
		return "", false
	}
	if _, known := a.Names[hash(key)]; !known {
		key = random() + random()
		a.Names[hash(key)] = name
	}
	delete(a.Invites, hash(code))
	a.Tuples = append(a.Tuples, Tuple{hash(key), in.Relation, in.Object})
	return key, a.save() == nil
}

func (a *access) remove(user string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	delete(a.Names, user)
	a.Tuples = slices.DeleteFunc(a.Tuples, func(t Tuple) bool { return t.User == user })
	return a.save()
}

func (a *access) members() []map[string]string {
	a.mu.Lock()
	defer a.mu.Unlock()
	out := []map[string]string{}
	for _, t := range a.Tuples {
		out = append(out, map[string]string{"user": t.User, "name": a.Names[t.User], "relation": t.Relation, "object": t.Object})
	}
	return out
}

// sign makes an image URL that expires, because <img> cannot send a key.
func (a *access) sign(path, expires string) string {
	m := hmac.New(sha256.New, []byte(a.OwnerKey))
	m.Write([]byte(path + "\n" + expires))
	return hex.EncodeToString(m.Sum(nil))
}

func (a *access) signed(escaped string) string {
	path, _ := url.PathUnescape(escaped)
	e := strconv.FormatInt(time.Now().Truncate(time.Hour).Add(2*time.Hour).Unix(), 10)
	return escaped + "?e=" + e + "&s=" + a.sign(path, e)
}

func (a *access) verify(path, expires, sig string) bool {
	n, err := strconv.ParseInt(expires, 10, 64)
	return err == nil && time.Now().Unix() < n && hmac.Equal([]byte(sig), []byte(a.sign(path, expires)))
}
