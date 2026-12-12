# Aura Sound Glass

A PWA music player built around AI-music triage: Shazam-style recognition, a folder radar scan, a library, search, playlists, favourites and an endless **Flow** mode.

## Run it

Service workers, installation and the microphone all need a secure context, so use `localhost` or HTTPS.

```bash
cd aura-sound-glass
python3 -m http.server 8080
# open http://localhost:8080
```

For phones, host the folder on any HTTPS static host (Netlify, Vercel, GitHub Pages, Cloudflare Pages). Then use the browser's "Install app" / "Add to Home Screen" option.

## Pages

| Page | What it does |
| --- | --- |
| Home | Start Flow, recently added, favourites, AI-flagged tracks, playlists |
| Search | Filters your library by title, artist, album, file name, tags. Chips for All / Favourites / AI-flagged |
| Library | Add music (picker or drag and drop), **Scan storage** (radar animation), Analyse |
| Playlists | Create, open, play, Flow a playlist. Favourites appear as a built-in playlist |
| Echo | Listen for 8 s to identify a track already in your library, check a single file, or analyse the whole library for AI traits |

## How the pieces work

- **Storage.** Metadata lives in IndexedDB (`tracks`, `playlists`, `fps`). Audio blobs live in `blobs`. Nothing is uploaded.
- **Folder scan.** On Chromium desktop, `showDirectoryPicker()` walks folders recursively. Elsewhere (phones, Firefox), the app falls back to a folder picker where the browser supports it. Duplicates are skipped by file name and size.
- **Recognition (Echo → Listen).** Audio is recorded, decoded to 44.1 kHz mono, and turned into a constellation fingerprint: spectral peaks are paired into hashes and matched by time-offset voting, the same idea as Shazam. It identifies tracks that have been analysed in your library. It does not search an online catalogue.
- **AI triage (Echo → Analyse).** Each track gets a heuristic score from metadata keywords (for example "suno", "udio"), a sharp high-frequency cutoff, and unusually steady spectral texture and loudness. The UI labels it a triage score, not proof. No detector is reliable enough to decide authorship on its own.
- **Flow.** Picks the next track by similarity in loudness and brightness, prefers the same artist and favourites, avoids recent repeats, and keeps the queue filled.

## Adding a stronger AI detector

`js/audio.js` → `heuristicAI()` is the single place to change. To plug in a model or a cloud service, return an extra `{score, signals}` from it, or call an endpoint after `analyzeBuffer()`. To recognise tracks outside your library, add a licensed fingerprint service (for example ACRCloud or AudD) and call it from `echoListen()` in `js/app.js`.

## Files

```
index.html            app shell (sidebar, pages, player, now-playing sheet, radar overlay)
css/styles.css        Aura glass theme, responsive layout
js/app.js             UI, library, playlists, Flow, Echo
js/audio.js           tags, decoding, FFT, AI triage, fingerprint + matcher
js/db.js              IndexedDB wrapper
sw.js                 offline app shell
manifest.webmanifest  install metadata
icons/                192 and 512 px icons
```
