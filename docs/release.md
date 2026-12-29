# Release and install experience

## Maintainer
    git tag v0.1.0 && git push origin v0.1.0
GitHub Actions tests, builds five packages with the website inside, and publishes them with `SHA256SUMS`.

## New user
No Go, Node, Blood, Vercel or account needed.

1. Download the file for your system from **Releases**:
   Windows `windows-amd64.zip`; Mac `darwin-arm64` (Apple chip) or `darwin-amd64` (Intel); Linux `linux-amd64` or `linux-arm64`.
2. Extract it and run `scrapbook` (`./scrapbook` in a terminal on Mac and Linux).
3. The browser opens, already signed in. Photos live in `~/MemoryScrapbook` (or `./library` if that folder exists where you start it).
4. In **Settings**, pick a backup folder.

Leave the window open while using it. To update, replace the program; your library is separate.

## Friction to expect
| Step | What happens |
|---|---|
| First run, Windows | SmartScreen warns about the unsigned program: More info, then Run anyway |
| First run, Mac | Gatekeeper blocks it: allow it in System Settings, Privacy & Security |
| After reboot | Start it again; there is no auto-start or tray icon |
| Sharing outside your computer | Needs an HTTPS tunnel (see setup.md) |

Removing the warnings needs paid code signing and Apple notarization.

## Local-first: how far it goes
- Your folder is the master copy and works offline. No central service is required.
- **Sync both ways** with a drive or a Syncthing/Dropbox folder lets two computers converge when each syncs to it.
- It is not Git: no history or branches. If two computers edit the same journal settings, the newer one wins. Deleted files can come back from the other side. Use zip snapshots for history.
- Members and keys do not sync; each computer has its own.

## Reproducibility
`npm ci` uses the lock file and `flip.wasm` is committed. Tool versions are pinned only by major version or `go.mod`, so binaries are not guaranteed to be bit-identical.

## Checklist before announcing a release
- [ ] Download each package on a clean machine and run it
- [ ] Verify `SHA256SUMS`
- [ ] Back up, delete a photo, restore with Sync
