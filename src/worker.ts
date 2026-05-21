import {
    getFolderListing,
    getLatestZipOnly,
    getFile,
} from './nemweb.js';
import { parseDirectoryListing } from './nemweb.js';

const BASE_URL = 'https://nemweb.com.au';
const CURRENT_DIR = `${BASE_URL}/Reports/CURRENT`;

const CORS_HEADERS: Record<string, string> = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Range, If-Modified-Since, If-None-Match',
    'Access-Control-Max-Age': '86400',
};

function generateETag(fileName: string, size: number): string {
    let hash = 0;
    for (let i = 0; i < fileName.length; i++) {
        const char = fileName.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
    }
    return `"${hash}-${size}"`;
}

/** Fetch and list subdirectories of /Reports/ */
async function handleReportsRoot(): Promise<Response> {
    const url = `${BASE_URL}/Reports`;
    const response = await fetch(url);

    if (!response.ok) {
        return new Response('Reports not found', {
            status: 404,
            headers: CORS_HEADERS,
        });
    }

    const html = await response.text();
    const files: { name: string; date: string; size: number }[] = [];

    // Parse <A HREF> entries, filter to non-zip (directories)
    const dirRegex = /(\w+),\s+(\w+\s+\d+,\s+\d+\s+\d{2}:\d{2}\s+[AP]M)\s+(\d+)\s+<A\s+HREF="[^"]*\/([^"]+)"[^>]*>/gi;
    let match;
    while ((match = dirRegex.exec(html)) !== null) {
        const dateStr = match[2].trim();
        const size = parseInt(match[3], 10);
        const name = match[4];
        if (!name.endsWith('.zip')) {
            const date = parseDate(dateStr);
            if (date) {
                files.push({ name, date: date.toISOString(), size });
            }
        }
    }

    files.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return new Response(
        JSON.stringify({ reports: files }),
        {
            status: 200,
            headers: {
                'Content-Type': 'application/json',
                ...CORS_HEADERS,
            },
        },
    );
}

function parseDate(dateStr: string): Date | null {
    try {
        const d = new Date(dateStr);
        return Number.isNaN(d.getTime()) ? null : d;
    } catch {
        return null;
    }
}

async function handleLatestZip(
    folderName: string,
    request: Request,
): Promise<Response> {
    const result = await getLatestZipOnly(folderName);

    if (!result) {
        return new Response('No files found', {
            status: 404,
            headers: CORS_HEADERS,
        });
    }

    const etag = generateETag(result.fileName, result.size);
    const ifNoneMatch = request.headers.get('If-None-Match');
    const ifModifiedSince = request.headers.get('If-Modified-Since');

    // Check If-None-Match
    if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === '*')) {
        return new Response('', {
            status: 304,
            headers: {
                'ETag': etag,
                'X-File-Name': result.fileName,
                'X-File-Size': String(result.size),
                ...CORS_HEADERS,
            },
        });
    }

    // Check If-Modified-Since
    if (ifModifiedSince) {
        const imsDate = new Date(ifModifiedSince);
        if (!isNaN(imsDate.getTime()) && result.date.getTime() <= imsDate.getTime()) {
            return new Response('', {
                status: 304,
                headers: {
                    'Last-Modified': result.date.toUTCString(),
                    ...CORS_HEADERS,
                },
            });
        }
    }

    try {
        const stream = await getFile(result.fileName, folderName);
        const contentType = result.type === 'zip' ? 'application/zip' : 'application/octet-stream';

        return new Response(stream, {
            status: 200,
            headers: {
                'Content-Type': contentType,
                'Content-Disposition': `attachment; filename="${result.fileName}"`,
                'Content-Length': String(result.size),
                'Last-Modified': result.date.toUTCString(),
                'ETag': etag,
                'X-File-Name': result.fileName,
                'X-File-Date': result.date.toISOString(),
                'X-File-Size': String(result.size),
                ...CORS_HEADERS,
            },
        });
    } catch {
        return new Response('Failed to stream file', {
            status: 500,
            headers: CORS_HEADERS,
        });
    }
}

async function handleSpecificFile(
    fileName: string,
    folderName: string,
    request: Request,
): Promise<Response> {
    try {
        // Check if file exists in folder listing
        const listing = await getFolderListing(folderName);
        if (!listing || listing.files.length === 0) {
            return new Response('Folder not found', {
                status: 404,
                headers: CORS_HEADERS,
            });
        }

        const fileInfo = listing.files.find((f: { name: string }) => f.name === fileName);
        if (!fileInfo) {
            return new Response('File not found', {
                status: 404,
                headers: CORS_HEADERS,
            });
        }

        const stream = await getFile(fileName, folderName);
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
                        ...CORS_HEADERS,
                    },
                });
            }
        }

        return new Response(stream, {
            status: 200,
            headers: {
                'Content-Type': fileInfo.type === 'zip' ? 'application/zip' : 'application/octet-stream',
                'Content-Disposition': `attachment; filename="${fileName}"`,
                'Content-Length': String(fileInfo.size),
                'Last-Modified': fileDate.toUTCString(),
                'ETag': etag,
                'X-File-Name': fileName,
                'X-File-Size': String(fileInfo.size),
                ...CORS_HEADERS,
            },
        });
    } catch {
        return new Response('Failed to stream file', {
            status: 500,
            headers: CORS_HEADERS,
        });
    }
}

async function handleLatestForFolder(
    folderName: string,
    request: Request,
): Promise<Response> {
    return handleLatestZip(folderName, request);
}

async function handleFolderListing(
    folderName: string,
): Promise<Response> {
    const listing = await getFolderListing(folderName);

    if (!listing || listing.files.length === 0) {
        return new Response('Folder not found or empty', {
            status: 404,
            headers: CORS_HEADERS,
        });
    }

    return new Response(
        JSON.stringify({
            folder: listing.folder,
            files: listing.files,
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

async function handleCurrentListingTrailing(): Promise<Response> {
    // Fetch the CURRENT directory listing (not a subfolder)
    const url = `${BASE_URL}/Reports/CURRENT/`;
    const response = await fetch(url);

    if (!response.ok) {
        return new Response('Current directory not found', {
            status: 404,
            headers: CORS_HEADERS,
        });
    }

    const html = await response.text();
    const parsed = parseDirectoryListing(html, 'CURRENT');

    if (parsed.files.length === 0) {
        return new Response('Current directory is empty', {
            status: 404,
            headers: CORS_HEADERS,
        });
    }

    return new Response(
        JSON.stringify({
            folder: 'CURRENT',
            files: parsed.files.map(f => ({
                name: f.name,
                date: f.date.toISOString(),
                size: f.size,
                type: f.type,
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

        // Pattern A: /Reports/ — list subdirectories
        if (pathname === '/Reports/' || pathname === '/Reports') {
            return await handleReportsRoot();
        }

        // Pattern B: /Reports/CURRENT (exact, no trailing slash) — list CURRENT folder
        if (pathname === '/Reports/CURRENT') {
            return await handleFolderListing('CURRENT');
        }

        // Pattern C: /Reports/CURRENT/ (trailing slash) — list files in CURRENT
        if (pathname.match(/^\/Reports\/CURRENT\//)) {
            return await handleCurrentListingTrailing();
        }

        // Pattern D: /Reports/CURRENT/FolderName (no trailing slash) — JSON listing
        const matchD = pathname.match(/^\/Reports\/CURRENT\/([^\/]+)\/?$/);
        if (matchD) {
            const folderName = matchD[1];
            return await handleFolderListing(folderName);
        }

        // Pattern E: /Reports/CURRENT/FolderName/latest — stream latest
        const matchE = pathname.match(/^\/Reports\/CURRENT\/([^\/]+)\/latest\/?$/);
        if (matchE) {
            const folderName = matchE[1];
            return await handleLatestForFolder(folderName, request);
        }

        // Pattern F: /Reports/CURRENT/FolderName/ (trailing slash) — list that folder
        const matchF = pathname.match(/^\/Reports\/CURRENT\/([^\/]+)\/$/);
        if (matchF) {
            const folderName = matchF[1];
            return await handleFolderListing(folderName);
        }

        // Pattern G: /Reports/CURRENT/FolderName/FileName — stream specific file
        const matchG = pathname.match(/^\/Reports\/CURRENT\/([^\/]+)\/([^\/]+)$/);
        if (matchG) {
            const folderName = matchG[1];
            const fileName = matchG[2];
            return await handleSpecificFile(fileName, folderName, request);
        }

        return new Response('Not Found', {
            status: 404,
            headers: CORS_HEADERS,
        });
    },
};
