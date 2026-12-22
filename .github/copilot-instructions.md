# nemweb-proxy — Copilot Instructions

## Project Overview

Cloudflare Worker + TypeScript library for streaming NEMWeb data files from AEMO (Australian Energy Market Operator).

## Commands

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Cloudflare Workers dev server (wrangler) |
| `npx tsc --noEmit` | Type-check (returns 0 on success) |
| `npm run build` | Compile to dist/ |
| `npm test` | Worker tests with a mocked upstream |
| `npm run test:live` | Print results from live nemweb.com.au |

## Architecture

```
src/worker.ts            ← Cloudflare Worker fetch() — URL routing, CORS, conditional caching
src/nemweb.ts            ← Core library — HTML directory parsing, file streaming, listing
src/types.ts             ← Interfaces: ListItem, ParsedDirectory, LatestZip, FolderListing
src/index.ts             ← Public exports
src/test.ts              ← Integration tests (tsx)
```

## Routing (worker.ts)

All routes under `/Reports/`. **Everything** except `/latest` goes through a single `handleFlexible()` function that:

1. Fetches the nemweb.com.au URL
2. Inspects `Content-Type` of the response
3. **`text/html`** → parses HTML as folder listing, returns JSON
4. **Anything else** → streams the file directly

### Routing summary

| Path | Handler |
|------|---------|
| `/Reports/` | `handleFlexible(BASE_URL/Reports/)` → HTML → folder listing |
| `/Reports/FOLDER/` | `handleFlexible(BASE_URL/Reports/FOLDER/)` → HTML → folder listing |
| `/Reports/FOLDER/NAME` | `handleFlexible(...)` → HTML → listing, otherwise → stream |
| `/Reports/FOLDER/latest` | `handleLatestZip()` → find latest zip, stream with conditional caching |

### Routing details

- `/latest` is the only special case: fetches listing, finds latest matching file by datetime pattern, streams with ETag/If-Modified-Since support
- All other paths are uniform: fetch, inspect content type, adapt response
- Every path validated to start with `/Reports` — everything else returns 404
- All paths include trailing slash removal via `.replace(/\/+$/, '')`

## Response Format

### Folder listing

```json
{
       "folder": "FolderName",
       "items": [
           { "name": "file.zip", "type": "zip", "date": "...", "size": 123 },
           { "name": "SUBFOLDER", "type": "directory", "date": "...", "size": 0 }
       ]
}
```

Items include both files and directories. Directories have `type: "directory"`. Files are `type: "zip"` or `type: "file"`.
Directories are listed first, then files sorted by date descending.

### Latest file

Streams the file with `Content-Type: application/zip` or `application/octet-stream`.
Supports `If-Modified-Since` and `If-None-Match` → `304 Not Modified`.

Includes `Content-Disposition: attachment; filename="..."`.

## Key Conventions

- **Single unified routing** — `handleFlexible()` fetches once, adapts response based on content type
- **Directory listings** parsed from nemweb.com.au HTML responses
- **All responses include CORS headers** — `Access-Control-Allow-Origin: *`
- **Conditional caching** via ETag + `If-Modified-Since` / `If-None-Match` → `304`
- **All timestamps are AEST (+10:00)** — dates parsed with `+1000` suffix

## nemweb.ts Core Functions

- `parseDirectoryListing(html, folderName)` → `ParsedDirectory` — parses all item types
- `extractFileDatetime(fileName)` → `Date | null` — extracts datetime from nemweb naming pattern
- `downloadAnyStream(fileName, folderName)` → `ReadableStream` — streams any file
- `getFile(fileName, folderName)` → `ReadableStream` — public stream endpoint
- `getLatestZipOnly(folderName)` → `LatestZip | null` — latest matching file (+ fallback)
- `getFolderListing(folderName)` → `FolderListing | null` — JSON listing for a folder

## Type Definitions (types.ts)

```ts
ListItem      { name, date, size, type: 'zip'|'file'|'directory' }
ParsedDirectory { name, items: ListItem[] }
LatestZip     { fileName, date, size, type: 'zip'|'file' }
FolderListing { folder, items: { name, date, size, type }[] }
```

## Testing

Worker tests: `npm test`. Against live nemweb.com.au: `npm run test:live`
Test locally: `npm run dev` then `curl http://localhost:8787/Reports/CURRENT/PREDISPATCHFCST/latest`
