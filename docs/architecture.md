# Architecture

    Browser (Vite build, local or Vercel)
       |  JSON and images over HTTP
    Go server on your machine  -->  library/<book>/{book.json, images}

- The folder tree is the database. There is nothing to migrate or sync.
- Vercel hosts static files only. It cannot read your disk and never stores photos.
- Paths use `path/filepath`, so the server is OS independent.
- Page turning uses the `page-flip` package. Links look like `#book/page`.

## API
| Route | Purpose |
|---|---|
| `GET /api/books` | List journals and page URLs |
| `POST /api/books`, `PUT /api/books/{id}` | Create or edit |
| `POST /api/books/{id}/pages` | Upload one image (25 MB limit) |
| `GET /assets/...` | Image files |

## Security
Writes need the token. The Host check blocks DNS rebinding, and CORS limits which sites can read the API.
Reads have no login. Symlinks inside the library are followed.

## Why no Blood
[Blood](https://github.com/anomalyco/blood) is a pre-alpha language with breaking changes expected. Go already covers the server, so the app has no `.blood` code.
To try it, follow that repository's README and agent skill (`skills/blood/SKILL.md`). Native builds need Clang 16+.
