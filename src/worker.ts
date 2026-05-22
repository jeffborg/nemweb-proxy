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
    const items: { name: string; date: string; size: number }[] = [];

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
                items.push({ name, date: date.toISOString(), size });
              }
          }
      }

    items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return new Response(
        JSON.stringify({ reports: items }),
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

/** Stream the latest file from a folder. */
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

/** Stream a specific file by name. */
async function handleSpecificFile(
    fileName: string,
    folderName: string,
    request: Request,
): Promise<Response> {
    try {
          // Check if file exists in folder listing
        const listing = await getFolderListing(folderName);
        if (!listing || listing.items.length === 0) {
            return new Response('Folder not found', {
                status: 404,
                headers: CORS_HEADERS,
              });
          }

        const fileInfo = listing.items.find((i: { name: string }) => i.name === fileName);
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

/** Stream the latest file from a folder (entry point for /latest route). */
async function handleLatestForFolder(
    folderName: string,
    request: Request,
): Promise<Response> {
    return handleLatestZip(folderName, request);
}

/** List folder contents as JSON (consolidated handler). */
async function handleListing(folderName: string): Promise<Response> {
    // For CURRENT, fetch from the special URL
    let listing;
    if (folderName === 'CURRENT') {
        const url = `${BASE_URL}/Reports/CURRENT/`;
        const response = await fetch(url);
        if (!response.ok) {
            return new Response('CURRENT directory not found', {
                status: 404,
                headers: CORS_HEADERS,
              });
          }
        const html = await response.text();
        const parsed = parseDirectoryListing(html, folderName);
        if (parsed.items.length === 0) {
            return new Response('CURRENT directory is empty', {
                status: 404,
                headers: CORS_HEADERS,
              });
          }
        listing = {
            folder: folderName,
            items: parsed.items.map(i => ({
                name: i.name,
                date: i.date.toISOString(),
                size: i.size,
                type: i.type,
              })),
          };
      } else {
        listing = await getFolderListing(folderName);
        if (!listing || listing.items.length === 0) {
            return new Response('Folder not found or empty', {
                status: 404,
                headers: CORS_HEADERS,
              });
          }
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

          // Pattern B: /Reports/CURRENT or /Reports/CURRENT/ — listing CURRENT
        if (pathname === '/Reports/CURRENT/' || pathname === '/Reports/CURRENT') {
            return await handleListing('CURRENT');
          }

          // Pattern C: /Reports/CURRENT/FolderName or /Reports/CURRENT/FolderName/ — listing
        const matchRoot = pathname.match(/^\/Reports\/CURRENT\/([^\/]+)\/?$/);
        if (matchRoot) {
            const folderName = matchRoot[1];
            return await handleListing(folderName);
          }

          // Pattern D: /Reports/CURRENT/FolderName/latest — stream latest
        const matchLatest = pathname.match(/^\/Reports\/CURRENT\/([^\/]+)\/latest\/?$/);
        if (matchLatest) {
            const folderName = matchLatest[1];
            return await handleLatestForFolder(folderName, request);
          }

          // Pattern E: /Reports/CURRENT/FolderName/FileName — stream specific file
        const matchFile = pathname.match(/^\/Reports\/CURRENT\/([^\/]+)\/([^\/]+)$/);
        if (matchFile) {
            const folderName = matchFile[1];
            const fileName = matchFile[2];
            return await handleSpecificFile(fileName, folderName, request);
          }

        return new Response('Not Found', {
            status: 404,
            headers: CORS_HEADERS,
          });
      },
};
