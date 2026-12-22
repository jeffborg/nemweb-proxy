# nemweb-proxy

Cloudflare Worker and TypeScript library for fetching and streaming NEMWeb data files from AEMO (Australian Energy Market Operator).

## Overview

This project provides a programmatic interface to [nemweb.com.au](https://nemweb.com.au/Reports), which serves NEMWeb market data as a web server directory listing of zip files (and other formats) containing CSV data.

The worker fetches directory listings via HTTP, parses the HTML to extract filenames and timestamps, and streams files directly to clients — no in-memory buffering. It supports conditional HTTP caching with ETags and `If-Modified-Since` headers.

## API

All routes are prefixed with `/Reports/`. The API is generic — any folder path works.

### Routing

Every path under `/Reports/` is fetched from nemweb.com.au and the response is adapted based on content type:

- **`text/html`** → parsed as a folder listing, returned as JSON
- **anything else** → streamed directly (zip, csv, etc.)

### Routes

| Path | Response |
|------|----------|
| `/Reports/` | List all subdirectories (CURRENT, ARCHIVE, etc.) |
| `/Reports/FOLDER/` | List folder contents |
| `/Reports/FOLDER/NAME` | HTML → list, otherwise → stream file |
| `/Reports/FOLDER/latest` | Stream the latest zip from the folder |
| `/live` | Current 5 minute prices, demand and flows from AEMO's dashboard |

`/live` comes from the API behind AEMO's public dashboard, which browsers can't call directly. That API answers bursts with `429`, which is passed on.

### Folder listing response

```json
{
        "folder": "PREDISPATCHFCST",
        "items": [
            {
                "name": "PUBLIC_PREDISPATCHFCST_202605211400_0000000518700246.zip",
                "date": "2026-05-21T14:00:00.000Z",
                "size": 587997,
                "type": "zip"
            },
            {
                "name": "SUBFOLDER",
                "date": "2026-05-20T10:00:00.000Z",
                "size": 0,
                "type": "directory"
            }
        ]
}
```

Items are ordered: directories first, then files sorted by date descending.

Large folders can be narrowed with query parameters:

- `?limit=N` - only the newest N files
- `?match=A,B` - only names containing any of the comma-separated strings, e.g. `?match=_20261222`

### Caching

Upstream sends `no-store` on everything. The worker overrides this:

| Resource | Edge | Browser |
|----------|------|---------|
| Timestamped zips (immutable) | 1 day | 1 year, `immutable` |
| Listings, `/latest`, other files | 15 seconds | 15 seconds (other files: upstream headers) |
| `/live` and the `DispatchIS_Reports` listing | 2 seconds | 2 seconds |
| Errors | not cached (`/live`: 2 seconds) | not cached |

### Latest file

`GET /Reports/<FolderName>/latest` streams the latest matching file. Supports conditional requests:

- `If-Modified-Since` → `304 Not Modified` if unchanged
- `If-None-Match` → `304 Not Modified` if ETag matches

Prioritizes files matching the nemweb datetime pattern (`<PREFIX>_<FOLDER>_<YYYYMMDDHHMM>_<CHECKSUM>.zip`), falling back to the most recent file by timestamp.

### CORS

All responses include `Access-Control-Allow-Origin: *`. Preflight `OPTIONS` requests are supported.

## Frontend Usage

This is a **CORS-enabled proxy** — all requests go to the same origin as your SPA. No CORS headaches.

### Browsing folders

```ts
// List all top-level report directories
const resp = await fetch('/Reports/');
const data = await resp.json();
console.log(data.items);
// → [{ name: "CURRENT", type: "directory", ... }, ...]

// List contents of a subfolder
const subfolder = data.items.find(i => i.name === 'CURRENT');
const folderResp = await fetch(`/Reports/${subfolder.name}/`);
const folder = await folderResp.json();
```

### Downloading a file

```ts
// Stream a zip file (or any file type)
const zipUrl = `/Reports/${subfolder.name}/FILENAME.zip`;
const fileResp = await fetch(zipUrl);
const blob = await fileResp.blob();

// Or trigger a download
const a = document.createElement('a');
a.href = URL.createObjectURL(blob);
a.download = blob.name;
a.click();
```

### Getting the latest file

```ts
// Get latest zip from a folder
const latestUrl = `/Reports/${subfolder.name}/latest`;
const latestResp = await fetch(latestUrl);
const blob = await latestResp.blob();
```

### Browser DevTools

All routes work directly in the browser — useful for quick inspection before writing code:
- `http://localhost:8787/Reports/` — JSON list of directories
- `http://localhost:8787/Reports/CURRENT/PREDISPATCHFCST/` — JSON folder listing
- `http://localhost:8787/Reports/CURRENT/PREDISPATCHFCST/latest` — stream latest zip (downloads in browser)

## Local Development

```bash
# Install dependencies
npm install

# Start dev server (wrangler)
npm run dev

# Type-check (no output)
npx tsc --noEmit

# Build to dist/
npm run build

# Run the tests (no network needed)
npm test

# Print results from live nemweb.com.au
npm run test:live
```

Run `npm run dev` and visit:
- `http://localhost:8787/Reports/` — list report directories
- `http://localhost:8787/Reports/CURRENT/` — list CURRENT folder
- `http://localhost:8787/Reports/CURRENT/PREDISPATCHFCST/` — list PREDISPATCHFCST folder
- `http://localhost:8787/Reports/CURRENT/PREDISPATCHFCST/latest` — stream latest zip
- `http://localhost:8787/Reports/CURRENT/PREDISPATCHFCST/<filename>` — stream specific file

## Project Structure

```
src/worker.ts             ← Cloudflare Worker fetch() — URL routing, CORS, conditional caching
src/nemweb.ts             ← Core library — HTML directory parsing, file streaming, listing
src/types.ts              ← Interface definitions
src/test.ts               ← Live check against nemweb.com.au (npm run test:live)
test/worker.test.ts       ← Worker tests with a mocked upstream
src/index.ts              ← Library exports
```

## Data Format

NEMWeb data is served as zip files containing CSV with a special multi-line header format:

- **C** (Comment) — Metadata row (folder info, timestamps)
- **I** (Info) — Table header definition
- **D** (Data) — Actual data rows

The library focuses on fetching and streaming; CSV parsing is handled separately.

## License

ISC
