import { ListItem, ListingFilter, ParsedDirectory, LatestZip, FolderListing } from './types.js';

const BASE_URL = 'https://nemweb.com.au';

/** Edge cache lifetimes in seconds. */
const EDGE_TTL_FILE = 86400;
const EDGE_TTL_LISTING = 15;
export const EDGE_TTL_LIVE = 2;

/** Zips with a timestamp in the name are never rewritten by AEMO. */
export function isImmutableFile(url: string): boolean {
    return /_\d{12,14}[_.][^/]*zip$/i.test(url);
}

/** The dispatch folder is where each new 5 minute price first appears. */
export function isLiveListing(url: string): boolean {
    return /\/DispatchIS_Reports\/?$/i.test(url);
}

/**
 * Fetch from nemweb through Cloudflare's edge cache, so many clients polling the
 * same folder cost one upstream request (nemweb answers bursts with 403s).
 * Errors are never cached.
 */
export function fetchUpstream(
    url: string,
    ttl = isImmutableFile(url) ? EDGE_TTL_FILE : isLiveListing(url) ? EDGE_TTL_LIVE : EDGE_TTL_LISTING,
): Promise<Response> {
    return fetch(url, {
        cf: {
            cacheEverything: true,
            cacheTtlByStatus: { '200-299': ttl, '300-599': -1 },
          },
      } as RequestInit);
}

/**
 * Parse the HTML directory listing from nemweb.
 * Format: "Day, Month Date, Year HH:MM AM/PM <size> <A HREF=\"...\">filename</A>"
 * Directories use: "Day, Month Date, Year HH:MM AM/PM &lt;dir&gt; <A HREF=\"...\">filename</A>"
 * Returns all items (zip files, regular files, and subdirectories), narrowed by
 * the optional filter: `match` keeps names containing any of the given strings,
 * `limit` keeps the newest N files.
 */
export function parseDirectoryListing(
    html: string,
    folderName: string,
    filter: ListingFilter = {},
): ParsedDirectory {
    const items: ListItem[] = [];

      // Two patterns:
      // Files:   "... 1234 <A HREF=..."
      // Dirs:    "... &lt;dir&gt; <A HREF=..."
    const fileRegex = /(\w+),\s+(\w+\s+\d+,\s+\d+\s+\d{2}:\d{2}\s+[AP]M)\s+(&lt;dir&gt;|\d+|<dir>)\s+<A\s+HREF="[^"]*\/([^"]+)"[^>]*>/gi;
    let match;

    while ((match = fileRegex.exec(html)) !== null) {
        const dateStr = match[2].trim();
        const dirMarker = match[3];
        const fileName = match[4];
        if (filter.match?.length && !filter.match.some(m => fileName.includes(m))) continue;
        const date = parseDate(dateStr);

        if (date && fileName) {
              // Directory marker indicates a subdirectory
            const isDir = dirMarker === '&lt;dir&gt;' || dirMarker === '<dir>';
            if (isDir) {
                // Strip trailing '/' from name if present
                const cleanName = fileName.endsWith('/') ? fileName.slice(0, -1) : fileName;
                items.push({ name: cleanName, date, size: 0, type: 'directory' as const });
                 } else {
               // Files have numeric size in bytes
               const size = parseInt(dirMarker, 10);
               const ext = fileName.split('.').pop()?.toLowerCase();
               const type = ext === 'zip' ? 'zip' as const : 'file' as const;
               items.push({ name: fileName, date, size: Number.isNaN(size) ? 0 : size, type });
                }
            }
        }

          // Directories first, then files sorted by date descending
    const dirs = items.filter(i => i.type === 'directory');
    const files = items.filter(i => i.type !== 'directory').sort(
        (a, b) => b.date.getTime() - a.date.getTime() || (a.name < b.name ? 1 : -1));

    return { name: folderName, items: [...dirs, ...files.slice(0, filter.limit)] };
}

/** Parse a date string as AEST (+10:00) and return a Date object. */
function parseDate(dateStr: string): Date | null {
          try {
              // nemweb dates are always in AEST (+10:00)
              const d = new Date(dateStr + ' +1000');
              return Number.isNaN(d.getTime()) ? null : d;
          } catch {
              return null;
          }
}

/**
 * Parse the datetime embedded in a nemweb filename.
 * Format: PUBLIC_<FOLDER>_<YYYYMMDDHHMM>_<checksum>.zip
 * Returns null for non-nemweb files or directories.
 */
export function extractFileDatetime(fileName: string): Date | null {
    const match = fileName.match(/_(\d{8})(\d{2})(\d{2})_/);
    if (!match) return null;

    const [_, dateStr, hourStr, minStr] = match;
    const year = parseInt(dateStr.substring(0, 4), 10);
    const month = parseInt(dateStr.substring(4, 6), 10) - 1; // 0-indexed
    const day = parseInt(dateStr.substring(6, 8), 10);
    const hour = parseInt(hourStr, 10);
    const minute = parseInt(minStr, 10);

    try {
        return new Date(year, month, day, hour, minute);
     } catch {
        return null;
          }
}

/**
 * Download any file and return its body as a ReadableStream.
 */
export async function downloadAnyStream(
       folderName: string,
       fileName: string,
): Promise<ReadableStream> {
       const fileUrl = folderName
        ? `${BASE_URL}/Reports/${folderName}/${fileName}`
        : `${BASE_URL}/Reports/${fileName}`;
    const response = await fetchUpstream(fileUrl);

    if (!response.ok) {
        throw new Error(`Failed to download ${fileUrl}: ${response.status} ${response.statusText}`);
       }

    if (!response.body) {
        throw new Error('No response body');
       }

    return response.body as ReadableStream;
}

/**
 * Stream a specific file by name from a folder.
 */
export async function getFile(
    folderName: string,
    fileName: string,
): Promise<ReadableStream> {
    return downloadAnyStream(folderName, fileName);
}

/**
 * Get the latest file in a folder that matches the expected nemweb naming format.
 * Falls back to the first file (sorted by timestamp) if no files match the pattern.
 * Returns null if no files exist.
 */
export async function getLatestZipOnly(
    folderName: string,
): Promise<LatestZip | null> {
       const url = `${BASE_URL}/Reports/${folderName}`;
    const response = await fetchUpstream(url);

    if (!response.ok) {
        return null;
       }

    const html = await response.text();
    const parsed = parseDirectoryListing(html, folderName);

    if (parsed.items.length === 0) {
        return null;
       }

      // Find first file (not directory) matching the nemweb datetime pattern
    const matchIdx = parsed.items.findIndex(
        f => f.type !== 'directory' && extractFileDatetime(f.name) !== null
      );

    if (matchIdx === -1) {
             // No files match the pattern — fall back to first file by timestamp
        const file = parsed.items.find(f => f.type === 'zip' || f.type === 'file');
        if (!file) return null;
        return { fileName: file.name, date: file.date, size: file.size, type: file.type as 'zip' | 'file' };
         }

    const matchItem = parsed.items[matchIdx];
    const fileDate = extractFileDatetime(matchItem.name);
    if (!fileDate) return null;
    if (matchItem.type === 'directory') return null;

    return { fileName: matchItem.name, date: fileDate, size: matchItem.size, type: matchItem.type };
}

/**
 * Get a folder listing as JSON.
 * Works for any folder under /Reports/:
 *   /Reports/CURRENT/ -> BASE_URL/Reports/CURRENT/
 *   /Reports/CURRENT/FOLDER/ -> BASE_URL/Reports/CURRENT/FOLDER/
 */
export async function getFolderListing(
       folderName: string,
): Promise<FolderListing | null> {
       const url = `${BASE_URL}/Reports/${folderName}`;

       const response = await fetchUpstream(url);

       if (!response.ok) {
           return null;
       }

       const html = await response.text();
       const parsed = parseDirectoryListing(html, folderName);

       if (parsed.items.length === 0) {
           return null;
       }

       return {
           folder: folderName,
           items: parsed.items.map((i) => ({
           name: i.name,
           date: i.date.toISOString(),
           size: i.size,
           type: i.type,
         })),
         };
}
