import {
    getFolderListing,
    extractFileDatetime,
} from './nemweb.js';

const BASE_URL = 'https://nemweb.com.au';

const CORS_HEADERS: Record<string, string> = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Range, If-Modified-Since, If-None-Match',
      'Access-Control-Max-Age': '86400',
};

/** List folder contents as JSON. */
async function listFromListing(folderName: string): Promise<Response> {
    const listing = await getFolderListing(folderName);

    if (!listing || listing.items.length === 0) {
        return new Response('Folder not found or empty', {
            status: 404,
            headers: CORS_HEADERS,
        });
    }

    return new Response(
        JSON.stringify({
            folder: listing.folder,
            items: listing.items,
        }),
        {
            status: 200,
            headers: {
                'Content-Type': 'application/json',
                ...CORS_HEADERS,
            },
        },
    );
}

/** Fetch directory listing and stream the latest matching file. */
async function handleLatestZip(
    folderName: string,
    request: Request,
): Promise<Response> {
    const listing = await getFolderListing(folderName);

    if (!listing || listing.items.length === 0) {
        return new Response('Folder not found or empty', {
            status: 404,
            headers: CORS_HEADERS,
        });
    }

    // Find the latest file matching the nemweb datetime pattern
    const matchIdx = listing.items.findIndex(
        (i) => i.type === 'zip' && extractFileDatetime(i.name) !== null,
    );

    const fileInfo = matchIdx >= 0
        ? listing.items[matchIdx]
        : listing.items.find((i) => i.type === 'zip' || i.type === 'file');

    if (!fileInfo) {
        return new Response('No files found', {
            status: 404,
            headers: CORS_HEADERS,
        });
    }

    const fileName = fileInfo.name;
    const fileDate = new Date(fileInfo.date);
    const etag = generateETag(fileName, fileInfo.size);
    const ifNoneMatch = request.headers.get('If-None-Match');
    const ifModifiedSince = request.headers.get('If-Modified-Since');

    // Check If-None-Match
    if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === '*')) {
        return new Response('', {
            status: 304,
            headers: {
                'ETag': etag,
                'X-File-Name': fileName,
                'X-File-Size': String(fileInfo.size),
                ...CORS_HEADERS,
            },
        });
    }

    // Check If-Modified-Since
    if (ifModifiedSince) {
        const imsDate = new Date(ifModifiedSince);
        if (!isNaN(imsDate.getTime()) && fileDate.getTime() <= imsDate.getTime()) {
            return new Response('', {
                status: 304,
                headers: {
                    'Last-Modified': fileDate.toUTCString(),
                    'X-File-Name': fileName,
                    ...CORS_HEADERS,
                },
            });
        }
    }

    try {
        const url = `${BASE_URL}/Reports/${folderName}/${fileName}`;
        const resp = await fetch(url);
        const headers = new Headers();
        for (const [key, val] of resp.headers.entries()) {
            headers.set(key, val);
        }
        headers.set('Access-Control-Allow-Origin', '*');
        headers.set('Content-Disposition', `attachment; filename="${fileName}"`);

        if (resp.ok) {
            return new Response(resp.body, {
                status: resp.status,
                statusText: resp.statusText,
                headers,
            });
        }

        return new Response(resp.statusText, {
            status: resp.status,
            headers,
        });
    } catch {
        return new Response('Failed to stream file', {
            status: 500,
            headers: CORS_HEADERS,
        });
    }
}

/** Single entry point for all /Reports/ paths except /latest.
 *  Probes the nemweb URL and routes based on content type.
 *  In Cloudflare Workers, fetch() only waits for headers — body is a ReadableStream. */
async function handleFlexible(url: string, request: Request): Promise<Response> {
    const resp = await fetch(url);
    const contentType = resp.headers.get('Content-Type') || '';

    // HTML → parse as folder listing, return JSON
    if (contentType.includes('text/html')) {
       const html = await resp.text();
       const { parseDirectoryListing } = await import('./nemweb.js');
       const folderName = url.split('/Reports/')[1]?.replace(/\/?$/, '');
       const parsed = parseDirectoryListing(html, folderName || '');

       if (parsed.items.length === 0) {
           return new Response('Folder not found or empty', {
               status: 404,
               headers: CORS_HEADERS,
           });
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
           {
               status: 200,
               headers: {
                   'Content-Type': 'application/json',
                   ...CORS_HEADERS,
               },
           },
       );
    }

    // Non-HTML → stream body immediately (resp.body is a ReadableStream, not read)
    const headers = new Headers();
    for (const [key, val] of resp.headers.entries()) {
       headers.set(key, val);
    }
    headers.set('Access-Control-Allow-Origin', '*');

    return new Response(resp.body, {
       status: resp.status,
       statusText: resp.statusText,
       headers,
    });
}

function generateETag(fileName: string, size: number): string {
    let hash = 0;
    for (let i = 0; i < fileName.length; i++) {
        const char = fileName.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
    }
    return `"${hash}-${size}"`;
}

export default {
    async fetch(request: Request): Promise<Response> {
        // Handle CORS preflight
        if (request.method === 'OPTIONS') {
            return new Response('', {
                status: 204,
                headers: CORS_HEADERS,
            });
        }

        const u = new URL(request.url);
        const pathname = u.pathname;

        // All paths must start with /Reports
        if (!pathname.startsWith('/Reports')) {
            return new Response('Not Found', {
                status: 404,
                headers: CORS_HEADERS,
            });
        }

        // Strip /Reports prefix
        const relative = pathname.slice('/Reports'.length).replace(/\/+$/, '');

        // /Reports/FOLDER/latest — special: stream latest zip with caching
        if (relative.endsWith('/latest')) {
            const folderName = relative.slice(0, -'/latest'.length);
            return await handleLatestZip(folderName, request);
        }

        // Everything else: fetch from nemweb, route based on content type
        return await handleFlexible(`${BASE_URL}/Reports/${relative}`, request);
    },
};
