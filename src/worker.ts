import { getLatestFileInfoSince } from './nemweb.js';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

async function handleApiRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const dir = url.searchParams.get('dir');
  const ts = url.searchParams.get('ts');

  // Validate required params
  if (!dir) {
    return new Response('', { status: 204 });
  }

  // Parse timestamp if provided
  let tsMs: number | null = null;
  if (ts) {
    const date = new Date(ts);
    if (!isNaN(date.getTime())) {
      tsMs = date.getTime();
    }
  }

  // Clean folder name (strip trailing slash)
  const folderName = dir.replace(/\/+$/, '');

  try {
    const result = await getLatestFileInfoSince(folderName, tsMs);

    if (!result) {
      // Nothing newer than timestamp
      return new Response('', { status: 204 });
    }

    const body = JSON.stringify({
      name: result.name,
      url: `https://nemweb.com.au/Reports/CURRENT/${folderName}/${result.name}`,
      size: result.size,
    });

    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        ...CORS_HEADERS,
      },
    });
  } catch {
    // Error fetching or parsing
    return new Response('', { status: 204 });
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

    // Only handle GET /api
    const url = new URL(request.url);
    if (url.pathname === '/api') {
      return await handleApiRequest(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
