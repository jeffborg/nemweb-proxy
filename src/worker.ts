import {
  getFolderListing,
  getZipStream,
  getLatestZipOnly,
} from './nemweb.js';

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

  return new Response(result.stream, {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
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
}

async function handleSpecificZip(
  fileName: string,
  folderName: string,
  request: Request,
): Promise<Response> {
  try {
    // Get file info for headers first
    const listing = await getFolderListing(folderName);
    if (!listing) {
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

    const stream = await getZipStream(fileName, folderName);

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
        'Content-Type': 'application/zip',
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

    // Match: /Reports/CURRENT/<FolderName>
    // Match: /Reports/CURRENT/<FolderName>/latest
    // Match: /Reports/CURRENT/<FolderName>/<filename.zip>
    const match = pathname.match(
      /^\/Reports\/CURRENT\/([^/]+)(?:\/([^/]+))?$/,
    );

    if (match) {
      const folderName = match[1];
      const subPath = match[2];

      if (!subPath) {
        // GET folder listing as JSON
        return await handleFolderListing(folderName);
      }

      if (subPath === 'latest') {
        // Stream latest zip with conditional support
        return await handleLatestZip(folderName, request);
      }

      if (subPath.endsWith('.zip')) {
        // Stream specific zip with conditional support
        return await handleSpecificZip(subPath, folderName, request);
      }
    }

    return new Response('Not Found', {
      status: 404,
      headers: CORS_HEADERS,
    });
  },
};
