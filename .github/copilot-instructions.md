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
src/worker.ts           ← Cloudflare Worker fetch() — URL routing, CORS, conditional caching
src/nemweb.ts           ← Core library — HTML directory parsing, file streaming, listing
src/types.ts            ← Interfaces: ListItem, ParsedDirectory, LatestZip, FolderListing
src/index.ts            ← Public exports
src/test.ts             ← Integration tests (tsx)
```

## Routing (worker.ts)

All routes under `/Reports/`. The API is generic — any folder path works.

| Pattern | Handler |
|---------|---------|
| `/Reports/` or `/Reports` | List subdirectories under /Reports/ |
| `/Reports/FOLDER` | List folder contents (JSON) |
| `/Reports/FOLDER/NAME` | Probe: HTML → folder listing, else → stream file |
| `/Reports/FOLDER/latest` | Stream latest file (with conditional caching) |

### Routing details

- **2-part ambiguity**: `/Reports/FOLDER/NAME` could be a file or subfolder
- `probeContentType()` does a `HEAD` request to nemweb.com.au to check MIME type
- `text/html` → parse as folder listing via `handleListing()`
- anything else → stream directly via `streamURL()`
- `latest` route matched before generic 2-part route
- All paths validated to start with `/Reports` — everything else returns 404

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

### Specific file

Streams any file by name, proxied directly from nemweb.com.au. Same conditional caching support.

## Key Conventions

- **Files proxied** directly from nemweb.com.au — `streamURL()` forwards the response body
- **Directory listings** parsed from nemweb.com.au HTML responses
- **Probe for ambiguity**: 2-part paths use HEAD request to decide folder vs file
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
ListItem     { name, date, size, type: 'zip'|'file'|'directory' }
ParsedDirectory { name, items: ListItem[] }
LatestZip    { fileName, date, size, type: 'zip'|'file' }
FolderListing { folder, items: { name, date, size, type }[] }
```

## Testing

Run against live nemweb.com.au: `npm test`
Test locally: `npm run dev` then `curl http://localhost:8787/Reports/CURRENT/PREDISPATCHFCST/latest`
