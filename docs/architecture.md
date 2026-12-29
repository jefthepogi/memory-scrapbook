# Architecture

    Browser (Vite build, local or Vercel)
       |  JSON and images over HTTP
    Go server on your machine  -->  library/<book>/{book.json, images}

- The folder tree is the database. There is nothing to migrate or sync.
- Vercel hosts static files only. It cannot read your disk and never stores photos.
- Paths use `path/filepath`, so the server is OS independent.
- Page turning uses our own engine, below. Links look like `#book/page`.

## API
| Route | Purpose |
|---|---|
| `GET /api/books` | List journals and page URLs |
| `POST /api/books`, `PUT /api/books/{id}` | Create or edit |
| `POST /api/books/{id}/pages` | Upload one image (25 MB limit) |
| `GET /assets/...` | Image files |

## Access control (ReBAC)
Stored tuples read "user, relation, object", e.g. `(sam, editor, journal:abc)`.
`viewer` < `editor` < `owner`. A relation on `workspace` applies to every journal.
Only the owner invites and removes. Routes: `POST /api/invites`, `POST /api/join`, `GET /api/members`, `DELETE /api/members/{user}`.

## Security
API calls send `Authorization: Bearer <key>`. Image URLs are signed and last up to 2 hours, so a removed member can still open already-issued links until then.
The Host check blocks DNS rebinding. Symlinks inside the library are followed. Use HTTPS when sharing.

## Flip engine
`engine/flip` (Blood, compiled to WASM) computes the curled sheet and the spring. `src/flip.js` draws it with WebGL2 and handles dragging. Blood is pre-alpha, so the built `.wasm` is committed.

## Editing pages
- Page order is stored as `order` in `book.json`. Files not listed follow, sorted by name.
- Deleting moves files to `library/.trash` (copied first in folder mode). Empty it by hand.
- `PUT /api/books/{id}/order` and `DELETE /api/books/{id}/pages/{name}` need editor. `DELETE /api/books/{id}` needs owner.
- Sync never copies deletions, so two-way sync can bring a deleted page back.

The front end is TypeScript (`npm run typecheck`). Icons are [Lucide](https://lucide.dev) (ISC license).
