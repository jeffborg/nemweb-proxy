import yauzl, { Entry } from 'yauzl';
import { ReadStream } from 'fs';
import { FileInfo, ParsedDirectory, ZipFileContent } from './types.js';

const BASE_URL = 'https://nemweb.com.au';
const CURRENT_DIR = `${BASE_URL}/Reports/CURRENT`;

/**
 * Parse the HTML directory listing from nemweb.
 * Format: "Day, Month Date, Year HH:MM AM/PM <size> <A HREF=\"...\">filename</A>"
 *
 * Example line:
 * "       Thursday, May 21, 2026 01:37 PM       587997 <A HREF=\".../PUBLIC_...zip\">PUBLIC_...zip</A>"
 */
export function parseDirectoryListing(html: string, folderName: string): ParsedDirectory {
  const files: ParsedDirectory['files'] = [];

  // Match file rows with zip extension and numeric size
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

  // Sort by date descending (latest first)
  files.sort((a, b) => b.date.getTime() - a.date.getTime());

  return {
    name: folderName,
    files,
  };
}

/**
 * Parse a date string like "Thursday, May 21, 2026 01:37 PM"
 */
function parseDate(dateStr: string): Date | null {
  try {
    const d = new Date(dateStr);
    return Number.isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
}

/**
 * Fetch the directory listing HTML for a folder
 */
export async function fetchDirectoryListing(folderName: string): Promise<ParsedDirectory> {
  const url = `${CURRENT_DIR}/${folderName}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
  }

  const html = await response.text();
  return parseDirectoryListing(html, folderName);
}

/**
 * Get the latest file info from a folder (name, date, size).
 */
export async function getLatestFileInfo(folderName: string): Promise<FileInfo> {
  const listing = await fetchDirectoryListing(folderName);

  if (listing.files.length === 0) {
    throw new Error(`No files found for folder: ${folderName}`);
  }

  const file = listing.files[0];
  return { name: file.name, date: file.date, size: file.size };
}

/**
 * Download a zip file and extract its contents.
 * Uses yauzl for in-memory zip extraction.
 */
export async function downloadAndExtractZip(
  fileName: string,
  folderName: string,
): Promise<ZipFileContent> {
  const zipUrl = `${CURRENT_DIR}/${folderName}/${fileName}`;

  // Download zip buffer
  const response = await fetch(zipUrl);

  if (!response.ok) {
    throw new Error(`Failed to download ${zipUrl}: ${response.status} ${response.statusText}`);
  }

  const zipBuffer = Buffer.from(await response.arrayBuffer());

  // Extract zip in-memory using yauzl
  return new Promise<ZipFileContent>((resolve, reject) => {
    yauzl.fromBuffer(zipBuffer, { lazyStat: true }, (err, zip) => {
      if (err) return reject(err);
      if (!zip) return reject(new Error('Failed to open zip'));

      let resolved = false;
      const entries: Entry[] = [];

      zip.on('entry', (entry) => {
        if (!entry.isDirectory) {
          entries.push(entry);
        }
      });

      zip.on('end', () => {
        if (entries.length === 0) {
          return reject(new Error('Zip file is empty'));
        }

        // Extract the first file (CSV files are typically the only content)
        const targetEntry = entries[0];
        zip.openReadStream(targetEntry, (openErr, readStream) => {
          if (openErr) return reject(openErr);
          if (!readStream) return reject(new Error('Failed to open read stream'));

          const chunks: Buffer[] = [];
          readStream.on('data', (chunk) =>
            chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk),
          );
          readStream.on('end', () => {
            if (!resolved) {
              resolved = true;
              resolve({
                fileName: targetEntry.fileName.replace(/.*\//, ''),
                data: Buffer.concat(chunks),
              });
            }
          });
          readStream.on('error', (e) => {
            if (!resolved) {
              resolved = true;
              reject(e);
            }
          });
        });
      });

      zip.on('error', (err) => reject(err));
    });
  });
}

/**
 * Main function: Get the latest file from a nemweb folder.
 * Downloads, unzips, and returns the content.
 */
export async function getLatestZipContent(
  folderName: string,
): Promise<ZipFileContent> {
  const listing = await fetchDirectoryListing(folderName);
  const latestFile = listing.files[0];

  if (!latestFile) {
    throw new Error(`No files found for folder: ${folderName}`);
  }

  return downloadAndExtractZip(latestFile.name, folderName);
}
