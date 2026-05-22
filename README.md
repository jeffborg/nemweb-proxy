# aemo-tool

Cloudflare Worker and TypeScript library for fetching and streaming NEMWeb data files from AEMO (Australian Energy Market Operator).

## Overview

This project provides a programmatic interface to [nemweb.com.au](https://nemweb.com.au/Reports), which serves NEMWeb market data as a web server directory listing of zip files (and other formats) containing CSV data.

The worker fetches directory listings via HTTP, parses the HTML to extract filenames and timestamps, and streams files directly to clients — no in-memory buffering. It supports conditional HTTP caching with ETags and `If-Modified-Since` headers.

## API

All routes are prefixed with `/Reports/`. The API is generic — any folder path works.

### List report directories

```
GET /Reports/
```

Returns a JSON listing of subdirectories under `/Reports/`:

```json
{
       "folder": "",
       "items": [
           { "name": "CURRENT", "date": "2026-05-21T00:00:00.000Z", "size": 0, "type": "directory" },
           { "name": "ARCHIVE", "date": "2026-01-15T00:00:00.000Z", "size": 0, "type": "directory" }
       ]
}
```

### List folder contents

```
GET /Reports/<FolderName>
```

Returns a JSON listing of items (files and/or subdirectories):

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
Both trailing slash and no-slash variants are supported.

Nested paths are supported (e.g., `/Reports/ARCHIVE/PREDISPATCHFCST/`).

### Ambiguous paths (file or folder)

```
GET /Reports/<FolderName>/<Name>
```

The worker probes the nemweb URL with a `HEAD` request:
- **HTML response** → returns a folder listing (JSON)
- **Other content** → streams the file directly

### Get latest file

```
GET /Reports/<FolderName>/latest
```

Streams the latest file from the folder. Supports conditional requests:

- `If-Modified-Since` — returns `304 Not Modified` if the file hasn't changed
- `If-None-Match` — returns `304 Not Modified` if the ETag matches

The `latest` endpoint prioritizes files matching the nemweb datetime naming pattern (`<PREFIX>_<FOLDER>_<YYYYMMDDHHMM>_<CHECKSUM>.zip`), falling back to the most recent file by timestamp if none match.

### CORS

All responses include `Access-Control-Allow-Origin: *`. Preflight `OPTIONS` requests are supported.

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

# Run integration tests against live nemweb.com.au
npm test
```

Run `npm run dev` and visit:
- `http://localhost:8787/Reports/` — list report directories
- `http://localhost:8787/Reports/CURRENT/` — list CURRENT folder
- `http://localhost:8787/Reports/CURRENT/PREDISPATCHFCST/` — list PREDISPATCHFCST folder
- `http://localhost:8787/Reports/CURRENT/PREDISPATCHFCST/latest` — stream latest zip
- `http://localhost:8787/Reports/CURRENT/PREDISPATCHFCST/<filename>` — stream specific file

## Project Structure

```
src/worker.ts            ← Cloudflare Worker fetch() — URL routing, CORS, conditional caching
src/nemweb.ts            ← Core library — HTML directory parsing, file streaming, listing
src/types.ts             ← Interface definitions
src/test.ts              ← Integration tests against live nemweb.com.au
src/index.ts             ← Library exports
```

## Data Format

NEMWeb data is served as zip files containing CSV with a special multi-line header format:

- **C** (Comment) — Metadata row (folder info, timestamps)
- **I** (Info) — Table header definition
- **D** (Data) — Actual data rows

The library focuses on fetching and streaming; CSV parsing is handled separately.

## License

ISC
