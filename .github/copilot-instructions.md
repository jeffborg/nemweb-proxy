# aemo-tool — Copilot Instructions

## Project Overview

Cloudflare Worker + TypeScript library for streaming NEMWeb data files from AEMO (Australian Energy Market Operator).

## Commands

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Cloudflare Workers dev server (wrangler) |
| `npx tsc --noEmit` | Type-check (returns 0 on success) |
| `npm run build` | Compile to dist/ |
| `npm test` | Integration tests against live nemweb.com.au |

## Architecture

```
src/worker.ts         ← Cloudflare Worker fetch() — URL routing, CORS, conditional caching
src/nemweb.ts         ← Core library — HTML directory parsing, file streaming, listing
src/types.ts          ← Interfaces: ListItem, ParsedDirectory, LatestZip, FolderListing
src/index.ts          ← Public exports
src/test.ts           ← Integration tests (tsx)
```

## Routing (worker.ts)

All routes under `/Reports/`. Routes are matched in order:

| Pattern | Handler |
|---------|---------|
| `/Reports/` or `/Reports` | List report subdirectories (JSON) |
| `/Reports/CURRENT` or `/Reports/CURRENT/` | **Consolidated**: List CURRENT folder (JSON) |
| `/Reports/CURRENT/FolderName` or `/Reports/CURRENT/FolderName/` | **Consolidated**: List folder (JSON) |
| `/Reports/CURRENT/FolderName/latest` | Stream latest file (with conditional caching) |
| `/Reports/CURRENT/FolderName/FileName` | Stream specific file (any type) |

### Routing details

- **Single handler** `handleListing(folderName)` for both `/Reports/CURRENT/Folder` and `/Reports/CURRENT/Folder/`
- Uses a single regex: `^/Reports/CURRENT/([^/]+)/?$` with trailing-slash opt-out
- **/latest** route is matched before generic file route to avoid conflicts
- `CURRENT` folder is special — it fetches from `/Reports/CURRENT/` URL

## Response Format

### Folder listing (`GET /Reports/CURRENT/FolderName`)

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

### Latest file (`GET /Reports/CURRENT/FolderName/latest`)

Streams the file with `Content-Type: application/zip` or `application/octet-stream`.
Supports `If-Modified-Since` and `If-None-Match` → `304 Not Modified`.

### Specific file (`GET /Reports/CURRENT/FolderName/FileName`)

Streams any file by name. Same conditional caching support.

## Key Conventions

- **All files streamed** via `response.body` as `ReadableStream` — never loaded into memory
- **Directory listings** parsed from nemweb.com.au HTML responses (not JSON APIs)
- **`getLatestZipOnly`** finds files matching `<YYYYMMDDHHMM>` pattern first, falls back to first file by timestamp
- **All responses include CORS headers** — `Access-Control-Allow-Origin: *`
- **Conditional caching** via ETag + `If-Modified-Since` / `If-None-Match` → `304`
- **Unified `items` field** — folder responses include both directories and files, each tagged with `type`

## nemweb.ts Core Functions

- `parseDirectoryListing(html, folderName)` → `ParsedDirectory` — parses all item types (zip, file, directory)
- `extractFileDatetime(fileName)` → `Date \| null` — extracts datetime from nemweb naming pattern
- `downloadAnyStream(fileName, folderName)` → `ReadableStream` — streams any file
- `getFile(fileName, folderName)` → `ReadableStream` — public stream endpoint
- `getLatestZipOnly(folderName)` → `LatestZip \| null` — latest matching file (+ fallback)
- `getFolderListing(folderName)` → `FolderListing \| null` — JSON listing for a folder

## Type Definitions (types.ts)

```ts
ListItem        { name, date, size, type: 'zip'|'file'|'directory' }
ParsedDirectory { name, items: ListItem[] }
LatestZip       { fileName, date, size, type: 'zip'|'file' }
FolderListing   { folder, items: { name, date, size, type }[] }
```

## Testing

Run against live nemweb.com.au: `npm test`
Test locally: `npm run dev` then `curl http://localhost:8787/Reports/CURRENT/PREDISPATCHFCST/latest`
