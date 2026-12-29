# Setup

Needs Go 1.22+ and Node 20.19+ or 22.12+. Commands are the same on Linux, macOS and Windows.

## Run locally
    npm install
    npm run build
    go run ./cmd/scrapbook
Open the **owner link** the server prints. That browser remembers you. Keep the link private.
The key is stored in `library/.access.json`; `SCRAPBOOK_TOKEN` overrides it.

For development, keep the server running, start `npm run dev` in a second terminal, and open the `localhost:5173` link the server prints.

## Flip engine (only if you edit it)
`public/flip.wasm` is committed, so normal builds need no Blood. To rebuild, install [Blood](https://github.com/anomalyco/blood) 0.0.26 with Clang and LLD 16+, then run `npm run build:engine`. On Windows use WSL.

## Your library
    library/
      japan-2026/
        book.json    {"title": "Japan", "color": "#2a9d8f", "ratio": "portrait"}
        001.jpg
        002.jpg
Pages sort by file name, so pad numbers. `book.json` is optional. Use `-library /path/to/folder` to keep it elsewhere.
To delete a journal or page, delete its folder or file. Back up by copying the folder.

## Move data from the old app
Export from the old app **before** replacing it, then run `go run ./cmd/scrapbook -import backup.json` once.

## Standalone binary
    go build -o bin/ ./cmd/scrapbook
To cross-compile, set `GOOS` (`linux`, `darwin`, `windows`) and `GOARCH` first. Ship `dist/` with the binary.

## Vercel
1. Import the repository in Vercel. The Vite preset is set in `vercel.json`.
2. Run `go run ./cmd/scrapbook -origin https://YOUR-APP.vercel.app` on your machine.
3. Open the site with `#key=...` from the owner link added to its address, and allow local network access if the browser asks.

This shows *your* library only on the machine running the server. Safari may block an HTTPS page from calling `http://localhost`; use the local address there.
For a custom domain, set `VITE_API_BASE=http://localhost:8787` in Vercel.

### Other devices
Put the server behind an HTTPS tunnel (Cloudflare Tunnel, Tailscale), run with `-host TUNNEL_DOMAIN`, and enter the tunnel URL on the Connect screen (or set `VITE_API_BASE`).
Visitors need an invite. Open the owner link on the tunnel URL, then use Share so invite links carry that address.

## Sharing
Use **Share workspace** (all journals) or **Share** inside a journal. Links work once and expire after 7 days. Remove people in the same dialog.

## Commit author
    sh scripts/set-author.sh "Your Name" "you@example.com"
Rewrites commits after `origin/master`; run before pushing.
