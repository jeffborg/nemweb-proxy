import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import worker from '../src/worker.js';

const NAMES = [
    ['December 22, 2026 04:50 PM', 20443, 'PUBLIC_DISPATCHIS_202612221655_0000000555459496.zip'],
    ['December 22, 2026 04:56 PM', 20727, 'PUBLIC_DISPATCHIS_202612221700_0000000555460128.zip'],
    ['December 21, 2026 11:56 PM', 20001, 'PUBLIC_DISPATCHIS_202612220000_0000000555000000.zip'],
] as const;
const FOLDER = '/Reports/CURRENT/DispatchIS_Reports';
const LATEST = NAMES[1][2];

const LISTING = `<html><body><pre><A HREF="/Reports/CURRENT/">[To Parent Directory]</A><br><br>
 Monday, October 12, 2026 09:02 PM        &lt;dir&gt; <A HREF="${FOLDER}/DUPLICATE/">DUPLICATE</A><br>
${NAMES.map(([date, size, name]) => ` Tuesday, ${date} ${size} <A HREF="${FOLDER}/${name}">${name}</A><br>`).join('\n')}
</pre></body></html>`;

const NO_STORE = 'no-cache, no-store, must-revalidate';
let upstream: { url: string; init: any }[];
let respond: (url: string) => Response;
const realFetch = globalThis.fetch;

beforeEach(() => {
    upstream = [];
    respond = (url) =>
        url.endsWith('.zip')
            ? new Response('zip bytes', { headers: { 'Content-Type': 'application/x-zip-compressed', 'Cache-Control': NO_STORE } })
            : new Response(LISTING, { headers: { 'Content-Type': 'text/html' } });
    globalThis.fetch = (async (url: string, init: any) => {
        upstream.push({ url: String(url), init });
        return respond(String(url));
    }) as typeof fetch;
});
afterEach(() => {
    globalThis.fetch = realFetch;
});

const get = (path: string, headers = {}, method = 'GET') =>
    worker.fetch(new Request(`https://proxy.test${path}`, { headers, method }));
const names = async (path: string) => ((await (await get(path)).json()) as any).items.map((i: any) => i.name);

test('lists a folder as JSON, directories first then newest files', async () => {
    const response = await get(`${FOLDER}/`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=2');
    const { items } = (await response.json()) as any;
    assert.deepEqual(items.map((i: any) => i.name), ['DUPLICATE', NAMES[1][2], NAMES[0][2], NAMES[2][2]]);
    assert.equal(items[0].type, 'directory');
    // Listing times are AEST
    assert.deepEqual(items[1], { name: LATEST, date: '2026-12-22T06:56:00.000Z', size: 20727, type: 'zip' });
});

test('limit keeps the newest files', async () => {
    assert.deepEqual(await names(`${FOLDER}/?limit=1`), ['DUPLICATE', LATEST]);
});

test('an invalid limit is ignored', async () => {
    for (const limit of ['0', '-1', 'abc', '']) assert.equal((await names(`${FOLDER}/?limit=${limit}`)).length, 4);
});

test('match keeps names containing any of the strings', async () => {
    assert.deepEqual(await names(`${FOLDER}/?match=_202612221655`), [NAMES[0][2]]);
    assert.equal((await names(`${FOLDER}/?match=_202612221655,_202612220000`)).length, 2);
});

test('a match with no results is an empty list, but an empty folder is a 404', async () => {
    assert.deepEqual(await names(`${FOLDER}/?match=nothing`), []);
    respond = () => new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } });
    assert.equal((await get(`${FOLDER}/`)).status, 404);
});

test('streams a timestamped zip and lets browsers keep it', async () => {
    const response = await get(`${FOLDER}/${LATEST}`);
    assert.equal(await response.text(), 'zip bytes');
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
});

test('files without a timestamp keep the upstream caching', async () => {
    assert.equal((await get('/Reports/CURRENT/X/README.zip')).headers.get('Cache-Control'), NO_STORE);
});

test('edge caching is long for zips, short for listings, shortest for dispatch and off for errors', async () => {
    await get(`${FOLDER}/${LATEST}`);
    await get('/Reports/CURRENT/TradingIS_Reports/');
    await get(`${FOLDER}/`);
    const ttl = upstream.map((call) => call.init.cf.cacheTtlByStatus);
    assert.deepEqual(ttl, [
        { '200-299': 86400, '300-599': -1 },
        { '200-299': 15, '300-599': -1 },
        { '200-299': 2, '300-599': -1 },
    ]);
});

test('passes upstream errors through without making them cacheable', async () => {
    respond = () => new Response('throttled', { status: 403, headers: { 'Content-Type': 'text/html', 'Cache-Control': NO_STORE } });
    for (const path of [`${FOLDER}/`, `${FOLDER}/${LATEST}`]) {
        const response = await get(path);
        assert.equal(response.status, 403);
        assert.equal(response.headers.get('Cache-Control'), NO_STORE);
    }
});

test('latest streams the newest file with its validators', async () => {
    const response = await get(`${FOLDER}/latest`);
    assert.equal(response.status, 200);
    assert.ok(upstream.at(-1)!.url.endsWith(`/${LATEST}`));
    assert.equal(response.headers.get('X-File-Name'), LATEST);
    assert.equal(response.headers.get('Last-Modified'), 'Tue, 22 Dec 2026 06:56:00 GMT');
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=15');
    assert.match(response.headers.get('Access-Control-Expose-Headers')!, /ETag.*X-File-Name/);
});

test('latest answers 304 to its own ETag and Last-Modified', async () => {
    const first = await get(`${FOLDER}/latest`);
    upstream = [];
    assert.equal((await get(`${FOLDER}/latest`, { 'If-None-Match': first.headers.get('ETag')! })).status, 304);
    assert.equal((await get(`${FOLDER}/latest`, { 'If-Modified-Since': first.headers.get('Last-Modified')! })).status, 304);
    assert.ok(upstream.every((call) => !call.url.endsWith('.zip')), 'no file should be downloaded');
    assert.equal((await get(`${FOLDER}/latest`, { 'If-None-Match': '"stale"' })).status, 200);
});

test('latest is a 404 when the folder is missing', async () => {
    respond = () => new Response('', { status: 404 });
    assert.equal((await get('/Reports/CURRENT/Missing/latest')).status, 404);
});

test('live passes on the dashboard summary using its public key', async () => {
    respond = (url) => url.endsWith('config.json') ? Response.json({ xApiKey: 'public-key' }) : Response.json({ data: { summary: [] } });
    const response = await get('/live');
    assert.deepEqual(await response.json(), { data: { summary: [] } });
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=2');
    assert.equal(upstream[1].init.headers['x-api-key'], 'public-key');
});

test('live shares a throttled reply instead of asking again', async () => {
    respond = (url) => url.endsWith('config.json') ? Response.json({ xApiKey: 'k' }) : new Response('', { status: 429 });
    assert.equal((await get('/live')).status, 429);
    assert.deepEqual(upstream[1].init.cf.cacheTtlByStatus, { '200-599': 2 });
});

test('live is a 502 when the dashboard is broken', async () => {
    respond = () => Response.json({});
    assert.equal((await get('/live')).status, 502);
    respond = () => new Response('', { status: 500 });
    assert.equal((await get('/live')).status, 502);
});

test('answers CORS preflight and refuses paths outside /Reports without going upstream', async () => {
    const preflight = await get(`${FOLDER}/`, {}, 'OPTIONS');
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal((await get('/other')).status, 404);
    assert.equal(upstream.length, 0);
});
