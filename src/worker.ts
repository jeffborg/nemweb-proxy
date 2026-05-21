import { getLatestZipInfoAndBytes } from './nemweb.js';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Range',
  'Access-Control-Max-Age': '86400',
};

async function generateETag(fileName: string, size: number): Promise<string> {
  let hash = 0;
  for (let i = 0; i < fileName.length; i++) {
    const char = fileName.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return `"${hash}-${size}"`;
}

async function handleApiRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const dir = url.searchParams.get('dir');
  const ts = url.searchParams.get('ts');
  const ifModifiedSince = request.headers.get('If-Modified-Since');
  const ifNoneMatch = request.headers.get('If-None-Match');

  if (!dir) {
    return new Response('', { status: 204, headers: CORS_HEADERS });
  }

  let tsMs: number | null = null;
  if (ts) {
    const date = new Date(ts);
    if (!isNaN(date.getTime())) {
      tsMs = date.getTime();
    }
  }

  let imsMs: number | null = null;
  if (ifModifiedSince) {
    const date = new Date(ifModifiedSince);
    if (!isNaN(date.getTime())) {
      imsMs = date.getTime();
    }
  }

  const folderName = dir.replace(/\/+$/, '');

  try {
    const result = await getLatestZipInfoAndBytes(folderName, tsMs);

    if (!result) {
      return new Response('', { status: 204, headers: CORS_HEADERS });
    }

    const etag = await generateETag(result.fileName, result.size);

    if (ifNoneMatch) {
      if (ifNoneMatch === etag || ifNoneMatch === '*') {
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
    }

    if (imsMs !== null && result.date.getTime() <= imsMs) {
      return new Response('', {
        status: 304,
        headers: {
          'Last-Modified': result.date.toUTCString(),
          ...CORS_HEADERS,
        },
      });
    }

    const content = result.content;
    return new Response(content, {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${result.fileName}"`,
        'Content-Length': String(content.length),
        'Last-Modified': result.date.toUTCString(),
        'ETag': etag,
        'X-File-Name': result.fileName,
        'X-File-Date': result.date.toISOString(),
        'X-File-Size': String(content.length),
        ...CORS_HEADERS,
      },
    });
  } catch {
    return new Response('', { status: 204, headers: CORS_HEADERS });
  }
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response('', {
        status: 204,
        headers: CORS_HEADERS,
      });
    }

    const u = new URL(request.url);
    if (u.pathname === '/api') {
      return await handleApiRequest(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
