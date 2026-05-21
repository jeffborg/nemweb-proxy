# AEMO Tool — Copilot Instructions

## Project
Cloudflare Worker and TypeScript library for fetching and streaming NEMWeb (AEMO) data files.
See [README.md](README.md) for API docs and setup.
See [CHANGELOG.md](CHANGELOG.md) for release history.
Retrieves zip files from a web server directory listing and streams them with conditional HTTP caching support.

## Commands
| Command | Description |
|---------|-------------|
| `npm run dev` | Start local Cloudflare Workers dev server via `wrangler dev` |
| `npm run build` | Compile TypeScript to `./dist/` |
| `npm test` | Run integration tests against live nemweb.com.au (`tsx src/test.ts`) |
| `npx tsc --noEmit` | Type-check only (no output) |

No linter is configured. Focus on `tsc --noEmit` passing and manual testing via `npm run dev`.

## Architecture

```
src/worker.ts        ← Cloudflare Worker entry point (fetch handler, routing, CORS, conditional headers)
src/nemweb.ts        ← Core library (HTML parsing, zip streaming, folder listing)
src/types.ts         ← Thin interface definitions (FileInfo, ParsedDirectory, FolderListing, etc.)
src/test.ts          ← Manual integration tests against live data
```

### Routing (worker.ts)
All routes under `/Reports/CURRENT/...`:

| Route | Response |
|-------|----------|
| `GET /Reports/CURRENT/<FolderName>` | JSON listing of files |
| `GET /Reports/CURRENT/<FolderName>/latest` | Stream latest zip |
| `GET /Reports/CURRENT/<FolderName>/<filename.zip>` | Stream specific zip |

The worker is the only public entry. All routing, CORS, and conditional header logic lives in `worker.ts`. The handler function for each route type is:
- `handleFolderListing()` — calls `getFolderListing()`, returns JSON
- `handleLatestZip()` — calls `getLatestZipOnly()`, streams with ETag/If-Modified-Since
- `handleSpecificZip()` — calls `getZipStream()`, streams with ETag/If-Modified-Since

### Core Library (nemweb.ts)
- `parseDirectoryListing(html, folderName)` — parses HTML from nemweb.com.au directory listings, extracts filenames and timestamps
- `extractFileDatetime(fileName)` — extracts datetime from filenames: `PUBLIC_<FOLDER>_<YYYYMMDDHHMM>_<checksum>.zip`
- `downloadZipStream(fileName, folderName)` — streams zip body directly via `response.body` (no in-memory buffering)
- `getFolderListing(folderName)` — fetches folder HTML, returns structured listing
- `getLatestZipOnly(folderName)` — fetches listing, streams the latest file

## Key Conventions

**HTML parsing:** nemweb directory listings use the format `Day, Month Date, Year HH:MM AM/PM <size> <A HREF="...">filename</A>`. Regex in `parseDirectoryListing()` matches this directly.

**Filename datetime extraction:** Files follow the pattern `XXX_<FOLDER>_<YYYYMMDDHHMM>_<checksum>.zip`. The 12-digit timestamp (YYYYMMDDHHMM) is extracted via regex `_(\d{8})(\d{2})(\d{2})_`.

**Streaming:** All zip downloads go through `response.body` as a `ReadableStream`. Never buffer entire zip files in memory — the worker runs on Cloudflare Workers with strict memory limits.

**Caching:** ETags are simple hash strings (`"hash-size"`). Both `If-None-Match` and `If-Modified-Since` are supported on all zip routes.

**CORS:** Every response includes `Access-Control-Allow-Origin: *` and a shared `CORS_HEADERS` object in `worker.ts`.

## Adding New Features

1. **New API endpoints** → Add routing in `worker.ts` `fetch()` handler, add handler functions
2. **New parsing logic** → Add to `nemweb.ts`, update exports in `src/index.ts`
3. **New types** → Add to `src/types.ts`

Keep the worker lean: business logic belongs in `nemweb.ts`, not `worker.ts`.
