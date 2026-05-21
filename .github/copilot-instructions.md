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
src/worker.ts        ← Cloudflare Worker fetch() — URL routing, CORS, conditional caching
src/nemweb.ts        ← Core library — HTML directory parsing, file streaming, latest file resolution
src/types.ts         ← Interfaces: FileInfo, ParsedDirectory, LatestZip, FolderListing
src/index.ts         ← Public exports
src/test.ts          ← Integration tests (tsx)
```

## Routing (worker.ts)

All routes under `/Reports/`. Order of matching:

| Pattern | Handler |
|---------|---------|
| `/Reports/` or `/Reports` | List report subdirectories (JSON) |
| `/Reports/CURRENT` | List CURRENT folder (JSON) |
| `/Reports/CURRENT/` | List files in CURRENT dir (JSON) |
| `/Reports/CURRENT/<Folder>` | List folder contents (JSON) |
| `/Reports/CURRENT/<Folder>/` | List folder contents (JSON) |
| `/Reports/CURRENT/<Folder>/latest` | Stream latest file (with conditional caching) |
| `/Reports/CURRENT/<Folder>/<file>` | Stream specific file (any type) |

## Key Conventions

- **All files are streamed** via `response.body` as `ReadableStream` — never loaded into memory
- **Directory listings** are parsed from nemweb.com.au HTML responses (not JSON APIs)
- **`getLatestZipOnly`** finds files matching `<YYYYMMDDHHMM>` pattern first, falls back to first file by timestamp
- **All responses include CORS headers** — `Access-Control-Allow-Origin: *`
- **Conditional caching** via ETag + `If-Modified-Since` / `If-None-Match` → `304`
- **Type discriminator**: each file has `type: 'zip' | 'file'` based on extension

## nemweb.ts Core Functions

- `parseDirectoryListing(html, folderName)` → `ParsedDirectory` — parses all file types (zip + non-zip)
- `extractFileDatetime(fileName)` → `Date \| null` — extracts datetime from nemweb naming pattern
- `downloadAnyStream(fileName, folderName)` → `ReadableStream` — streams any file
- `getFile(fileName, folderName)` → `ReadableStream` — public stream endpoint
- `getLatestZipOnly(folderName)` → `LatestZip \| null` — latest matching file (+ fallback)
- `getFolderListing(folderName)` → `FolderListing \| null` — JSON listing for a folder

## Type Definitions (types.ts)

```ts
FileInfo      { name, date, size, type: 'zip'|'file' }
ParsedDirectory { name, files: FileInfo[] }
LatestZip     { fileName, date, size, type: 'zip'|'file' }
FolderListing { folder, files: { name, date, size, type }[] }
```

## Testing

Run against live nemweb.com.au: `npm test`
Test locally: `npm run dev` then `curl http://localhost:8787/Reports/CURRENT/PREDISPATCHFCST/latest`

## Data Format

NEMWeb CSV uses special headers:
- **C** = Comment (metadata)
- **I** = Info (table header)
- **D** = Data (rows)
