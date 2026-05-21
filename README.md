# aemo-tool

Cloudflare Worker and TypeScript library for fetching and streaming NEMWeb data files from AEMO (Australian Energy Market Operator).

## Overview

This project provides a programmatic interface to [nemweb.com.au](https://nemweb.com.au/Reports/CURRENT), which serves NEMWeb market data as a web server directory listing of zip files containing CSV data.

The worker fetches directory listings via HTTP, parses the HTML to extract filenames and timestamps, and streams zip files directly to clients — no in-memory buffering. It supports conditional HTTP caching with ETags and `If-Modified-Since` headers.

## API

Deployed as a Cloudflare Worker. All routes are prefixed with `/Reports/CURRENT/`.

### List folder contents

```
GET /Reports/CURRENT/<FolderName>
```

Returns a JSON array of files in the folder:

```json
{
  "folder": "PREDISPATCHFCST",
  "files": [
    {
      "name": "PUBLIC_PREDISPATCHFCST_202605211400_0000000518700246.zip",
      "date": "2026-05-21T14:00:00.000Z",
      "size": 587997
    }
  ]
}
```

### Get latest file

```
GET /Reports/CURRENT/<FolderName>/latest
```

Streams the latest zip file from the folder. Supports conditional requests:

- `If-Modified-Since` — returns `304 Not Modified` if the file hasn't changed
- `If-None-Match` — returns `304 Not Modified` if the ETag matches

Returns zip content with `application/zip` content type.

### Get specific file

```
GET /Reports/CURRENT/<FolderName>/<filename.zip>
```

Streams a specific zip file by name. Supports the same conditional headers as `/latest`.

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

# Run integration tests against live data
npm test
```

Run `npm run dev` and visit `http://localhost:8787/Reports/CURRENT/PREDISPATCHFCST/latest` to test the API.

## Project Structure

```
src/worker.ts          ← Cloudflare Worker entry point (routing, CORS, caching)
src/nemweb.ts          ← Core library (HTML parsing, zip streaming, folder listing)
src/types.ts           ← Interface definitions
src/test.ts            ← Integration tests against live nemweb.com.au
src/index.ts           ← Library exports
```

## Data Format

NEMWeb data is served as zip files containing CSV with a special multi-line header format:

- **C** (Comment) — Metadata row (folder info, timestamps)
- **I** (Info) — Table header definition
- **D** (Data) — Actual data rows

The library focuses on fetching and streaming; CSV parsing is handled separately.

## License

ISC
