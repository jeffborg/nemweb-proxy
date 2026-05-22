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

/** Probe a nemweb URL with HEAD to determine if it's HTML (folder) or a file. */
async function probeContentType(path: string): Promise<'html' | 'file'> {
    const url = `${BASE_URL}${path}`;
    try {
        const resp = await fetch(url, { method: 'HEAD' });
        const ct = resp.headers.get('Content-Type') || '';
        return ct.includes('text/html') ? 'html' : 'file';
    } catch {
        return 'file';
    }
}

/** Stream a nemweb URL directly, honouring conditional headers. */
async function streamURL(
    url: string,
    request: Request,
): Promise<Response> {
    const resp = await fetch(url, {
        method: request.method,
        headers: {
            'If-Modified-Since': request.headers.get('If-Modified-Since') || '',
            'If-None-Match': request.headers.get('If-None-Match') || '',
        },
    });

    const headers = new Headers();
    for (const [key, val] of resp.headers.entries()) {
        headers.set(key, val);
    }

    if (resp.ok) {
        headers.set('Access-Control-Allow-Origin', '*');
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

/** List folder contents as JSON (works for any folder under /Reports/). */
async function handleListing(folderName: string): Promise<Response> {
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

/** Fetch directory listing and find the latest matching file */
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
        return await streamURL(url, request);
    } catch {
        return new Response('Failed to stream file', {
            status: 500,
            headers: CORS_HEADERS,
        });
    }
}

/** Stream a nemweb URL, returning HTML as a parsed folder listing. */
async function handleAmbiguous(
    parts: string[],
    request: Request,
): Promise<Response> {
    const folderName = parts[0];
    const name = parts[1];

    // Probe: is /Reports/FOLDER/NAME HTML (folder) or a file?
    const contentType = await probeContentType(
        `/Reports/${folderName}/${name}`,
    );

    if (contentType === 'html') {
        // It's a subfolder — list it
        return await handleListing(`${folderName}/${name}`);
    }

    // It's a file — stream it directly
    return await streamURL(`/Reports/${folderName}/${name}`, request);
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

        // Strip /Reports prefix — the rest is the relative path
        const relative = pathname.slice('/Reports'.length).replace(/\/+$/, '');

        // /Reports/FOLDER/latest
        if (relative.endsWith('/latest')) {
            const folderName = relative.slice(0, -'/latest'.length);
            return await handleLatestZip(folderName, request);
        }

        const parts = relative.split('/').filter(Boolean);

        // /Reports — list root
        if (parts.length === 0) {
            return await handleListing('');
        }

        // /Reports/FOLDER — list folder
        if (parts.length === 1) {
            return await handleListing(parts[0]);
        }

        // /Reports/FOLDER/NAME — ambiguous: could be file or subfolder
        // Probe content type to decide
        if (parts.length === 2) {
            return await handleAmbiguous(parts, request);
        }

        // /Reports/FOLDER1/FOLDER2/... — deeper nesting is a folder listing
        const folderName = parts.join('/');
        return await handleListing(folderName);
    },
};
