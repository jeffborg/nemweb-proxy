import { FileInfo, ParsedDirectory, LatestZipInfo } from './types.js';

const BASE_URL = 'https://nemweb.com.au';
const CURRENT_DIR = `${BASE_URL}/Reports/CURRENT`;

/**
 * Parse the HTML directory listing from nemweb.
 * Format: "Day, Month Date, Year HH:MM AM/PM <size> <A HREF=\"...\">filename</A>"
 */
export function parseDirectoryListing(html: string, folderName: string): ParsedDirectory {
    const files: ParsedDirectory['files'] = [];

    const fileRegex = /(\w+),\s+(\w+\s+\d+,\s+\d+\s+\d{2}:\d{2}\s+[AP]M)\s+(\d+)\s+<A\s+HREF="[^"]*\/([^"]+\.zip)"/gi;
    let match;

    while ((match = fileRegex.exec(html)) !== null) {
      const dateStr = match[2].trim();
      const size = parseInt(match[3], 10);
      const fileName = match[4];
      const date = parseDate(dateStr);

      if (date && fileName) {
        files.push({ name: fileName, date, size });
      }
    }

    files.sort((a, b) => b.date.getTime() - a.date.getTime());

    return { name: folderName, files };
}

function parseDate(dateStr: string): Date | null {
    try {
      const d = new Date(dateStr);
      return Number.isNaN(d.getTime()) ? null : d;
    } catch {
      return null;
    }
}

/**
 * Parse the datetime embedded in a nemweb filename.
 * Format: PUBLIC_<FOLDER>_<YYYYMMDDHHMM>_<checksum>.zip
 * Extracts the 8-digit date (YYYYMMDD) + 4-digit time (HHMM).
 */
function extractFileDatetime(fileName: string): Date | null {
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
 * Download a zip file and return its body as a ReadableStream.
 */
export async function downloadZipStream(
    fileName: string,
    folderName: string,
): Promise<ReadableStream> {
    const zipUrl = `${CURRENT_DIR}/${folderName}/${fileName}`;
    const response = await fetch(zipUrl);

    if (!response.ok) {
      throw new Error(`Failed to download ${zipUrl}: ${response.status} ${response.statusText}`);
      }

    if (!response.body) {
      throw new Error('No response body');
      }

    return response.body as ReadableStream;
}

/**
 * Get the latest file in a folder that is newer than the given timestamp,
 * and return a stream of its zip content.
 * Returns null if no file is newer than the timestamp.
 */
export async function getLatestZipStream(
    folderName: string,
    sinceMs: number | null = null,
): Promise<(LatestZipInfo & { stream: ReadableStream }) | null> {
    const url = `${CURRENT_DIR}/${folderName}`;
    const response = await fetch(url);

    if (!response.ok) {
      return null;
      }

    const html = await response.text();
    const parsed = parseDirectoryListing(html, folderName);

    if (parsed.files.length === 0) {
      return null;
      }

    // Files are sorted descending. Find first one newer than timestamp.
    for (const file of parsed.files) {
      const fileDate = extractFileDatetime(file.name);
      if (!fileDate) continue;

      if (sinceMs === null) {
          // No filter, stream the latest
          try {
              const stream = await downloadZipStream(file.name, folderName);
              return {
                  fileName: file.name,
                  date: fileDate,
                  size: file.size,
                  stream,
                  };
              } catch {
                  return null;
                  }
              }

      if (fileDate.getTime() > sinceMs) {
          // Found a newer file, stream it
          try {
              const stream = await downloadZipStream(file.name, folderName);
              return {
                  fileName: file.name,
                  date: fileDate,
                  size: file.size,
                  stream,
                  };
              } catch {
                  return null;
                  }
              }
          }

    return null; // Nothing newer
}
