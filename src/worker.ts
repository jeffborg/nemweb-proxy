import {
    getFolderListing,
    extractFileDatetime,
    fetchUpstream,
    EDGE_TTL_LIVE,
    isImmutableFile,
    isLiveListing,
    parseDirectoryListing
} from './nemweb.js';
import { ListingFilter } from './types.js';

const BASE_URL = 'https://nemweb.com.au';

/** Shared CORS headers for all responses. */
const CORS_HEADERS: Record<string, string> = {
       'Access-Control-Allow-Origin': '*',
       'Access-Control-Allow-Methods': 'GET, OPTIONS',
       'Access-Control-Allow-Headers': 'Content-Type, Range, If-Modified-Since, If-None-Match',
       'Access-Control-Expose-Headers': 'ETag, Last-Modified, Content-Length, X-File-Name, X-File-Size',
       'Access-Control-Max-Age': '86400',
};

/** AEMO's public dashboard. Its page reads the API key from its own public config. */
const DASHBOARD_URL = 'https://dashboards.public.aemo.com.au';
const DASHBOARD_CONFIG_URL = `${DASHBOARD_URL}/config.json`;
const DASHBOARD_SUMMARY_URL = `${DASHBOARD_URL}/NEM/v1/PWS/NEMDashboard/elecSummary`;

/** Browser cache lifetimes. Timestamped zips never change once published. */
const CACHE_FILE = 'public, max-age=31536000, immutable';
const CACHE_LISTING = 'public, max-age=15';
const CACHE_LIVE = 'public, max-age=2';

/** Add CORS to an existing Headers object. */
function withCors(headers: Headers): Headers {
    for (const [key, val] of Object.entries(CORS_HEADERS)) {
        headers.set(key, val);
      }
    return headers;
}

/** Error response with CORS headers and no body. */
function errResp(status: number): Response {
    return new Response(null, { status, headers: CORS_HEADERS });
}

/** Stream a remote body with CORS, copying original headers + merging extra. */
function streamResp(
    resp: Response,
    extraHeaders?: Record<string, string>,
): Response {
    const headers = new Headers();
    for (const [key, val] of resp.headers.entries()) {
        headers.set(key, val);
       }
    withCors(headers);
    if (extraHeaders) {
        for (const [key, val] of Object.entries(extraHeaders)) {
            headers.set(key, val);
         }
      }
    return new Response(resp.body, {
        status: resp.status,
        statusText: resp.statusText,
        headers,
       });
}

/** Generate an ETag from filename and size. */
function generateETag(fileName: string, size: number): string {
    let hash = 0;
    for (let i = 0; i < fileName.length; i++) {
        const char = fileName.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
     }
    return `"${hash}-${size}"`;
}

/** Stream a nemweb URL, routing based on content type.
 * HTML → folder listing (JSON), anything else → direct stream.
 * Cloudflare Workers: fetch() only waits for headers, body is ReadableStream. */
async function handleFlexible(
    url: string,
    request: Request,
    extraHeaders?: Record<string, string>,
): Promise<Response> {
    const resp = await fetchUpstream(url);
    const contentType = resp.headers.get('Content-Type') || '';

       // HTML → parse as folder listing, return JSON
    if (resp.ok && contentType.includes('text/html')) {
        const html = await resp.text();
        const folderName = url.split('/Reports/')[1]?.replace(/\/?$/, '');
        const parsed = parseDirectoryListing(html, folderName || '', listingFilter(request));

           // An empty result is only a 404 when nothing was filtered out
        if (parsed.items.length === 0 && !new URL(request.url).searchParams.has('match')) {
            return errResp(404);
          }

        return new Response(
            JSON.stringify({
                folder: parsed.name,
                items: parsed.items.map(i => ({
                    name: i.name,
                    date: i.date.toISOString(),
                    size: i.size,
                    type: i.type,
                 })),
               }),
               { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': isLiveListing(url) ? CACHE_LIVE : CACHE_LISTING, ...CORS_HEADERS } },
           );
      }

       // Non-HTML → stream body immediately (ReadableStream, not consumed)
       // Upstream sends no-store on everything, so override it for immutable files
    const cacheHeaders: Record<string, string> = resp.status === 200 && isImmutableFile(url)
          ? { 'Cache-Control': CACHE_FILE }
          : {};
    return streamResp(resp, { ...cacheHeaders, ...extraHeaders });
}

/** Read the ?match= and ?limit= listing filters from the request. */
function listingFilter(request: Request): ListingFilter {
    const params = new URL(request.url).searchParams;
    const match = (params.get('match') || '').split(',').filter(Boolean);
    const limit = parseInt(params.get('limit') || '', 10);
    return { match, limit: limit > 0 ? limit : undefined };
}

/** Find the latest file in a folder and stream it with caching.
 * Honours If-None-Match / If-Modified-Since for conditional 304 responses. */
async function handleLatestZip(
    folderName: string,
    request: Request,
): Promise<Response> {
    const listing = await getFolderListing(folderName);

    if (!listing || listing.items.length === 0) {
        return errResp(404);
      }

       // Find the latest file matching the nemweb datetime pattern
    const matchIdx = listing.items.findIndex(
          (i) => i.type === 'zip' && extractFileDatetime(i.name) !== null,
      );

    const fileInfo = matchIdx >= 0
          ? listing.items[matchIdx]
          : listing.items.find((i) => i.type === 'zip' || i.type === 'file');

    if (!fileInfo) {
        return errResp(404);
      }

    const fileName = fileInfo.name;
    const fileDate = new Date(fileInfo.date);
    const etag = generateETag(fileName, fileInfo.size);
    const ifNoneMatch = request.headers.get('If-None-Match');
    const ifModifiedSince = request.headers.get('If-Modified-Since');

       // Conditional 304: ETag
    if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === '*')) {
        const headers = new Headers();
        headers.set('ETag', etag);
        headers.set('X-File-Name', fileName);
        headers.set('X-File-Size', String(fileInfo.size));
        withCors(headers);
        return new Response(null, { status: 304, headers });
      }

       // Conditional 304: Last-Modified
    if (ifModifiedSince) {
        const imsDate = new Date(ifModifiedSince);
        if (!isNaN(imsDate.getTime()) && fileDate.getTime() <= imsDate.getTime()) {
            const headers = new Headers();
            headers.set('Last-Modified', fileDate.toUTCString());
            headers.set('X-File-Name', fileName);
            withCors(headers);
            return new Response(null, { status: 304, headers });
          }
      }

    try {
        const url = `${BASE_URL}/Reports/${folderName}/${fileName}`;
        return await handleFlexible(url, request, {
            'Content-Disposition': `attachment; filename="${fileName}"`,
            'Cache-Control': CACHE_LISTING,
            'ETag': etag,
            'Last-Modified': fileDate.toUTCString(),
            'X-File-Name': fileName,
            'X-File-Size': String(fileInfo.size),
        });
      } catch {
        return errResp(500);
      }
}

/**
 * The current 5 minute dispatch summary, as AEMO's dashboard shows it.
 * The dashboard answers bursts with 429s, so every reply, good or bad, is shared
 * from the edge cache for a couple of seconds.
 */
async function handleLive(): Promise<Response> {
    const config = await fetchUpstream(DASHBOARD_CONFIG_URL, 300);
    const { xApiKey } = config.ok ? await config.json() as { xApiKey?: string } : {};
    if (!xApiKey) {
        return errResp(502);
      }
    const resp = await fetch(DASHBOARD_SUMMARY_URL, {
        headers: { 'x-api-key': xApiKey },
        cf: { cacheEverything: true, cacheTtlByStatus: { '200-599': EDGE_TTL_LIVE } },
      } as RequestInit);
    if (!resp.ok) {
        return errResp(resp.status === 429 ? 429 : 502);
      }
    return new Response(resp.body, {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': CACHE_LIVE, ...CORS_HEADERS },
      });
}

export default {
    async fetch(request: Request): Promise<Response> {
           // CORS preflight
        if (request.method === 'OPTIONS') {
            return errResp(204);
          }

        const u = new URL(request.url);
        const pathname = u.pathname;

        if (pathname === '/live') {
            return await handleLive();
          }

           // All other paths must start with /Reports
        if (!pathname.startsWith('/Reports')) {
            return errResp(404);
          }

           // Strip /Reports prefix
        const relative = pathname.slice('/Reports'.length).replace(/\/+$/, '');

           // /Reports/FOLDER/latest → stream latest zip with caching
        if (relative.endsWith('/latest')) {
            const folderName = relative.slice(0, -'/latest'.length);
            return await handleLatestZip(folderName, request);
          }

           // Everything else → probe content type, route accordingly
        return await handleFlexible(`${BASE_URL}/Reports/${relative}`, request);
      },
};
