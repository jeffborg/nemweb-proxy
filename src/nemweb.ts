import { fetch } from 'undici';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';
import yauzl from 'yauzl';
import { ParsedDirectory, ZipFileContent } from './types';

const BASE_URL = 'https://nemweb.com.au';
const CURRENT_DIR = `${BASE_URL}/Reports/CURRENT`;

/**
 * Parse the HTML directory listing from nemweb.
 * Format: "Day, Month Date, Year HH:MM AM/PM <size> <A HREF=\"...\">filename</A>"
 */
export function parseDirectoryListing(html: string, folderName: string): ParsedDirectory {
  const files: ParsedDirectory['files'] = [];
  
  // Match file rows (skip directory entries like "[To Parent Directory]")
  // The pattern captures: date, size (numeric only), and filename from href
  const fileRegex = /(\w+),\s+(\w+\s+\d+,\s+\d+\s+\d+:\d+\s+[AP]M)\s+<\d+>\s+<A\s+HREF="([^"]+\.zip)">/gi;
  let match;
  
  while ((match = fileRegex.exec(html)) !== null) {
   const [, , dateStr, fileName] = match;
    const date = parseDate(dateStr.trim());
    
    if (date && fileName) {
     files.push({ name: fileName, date, size: 0 });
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
    return isNaN(d.getTime()) ? null : d;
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
 * Get the latest file from a folder
 */
export async function getLatestFile(folderName: string): Promise<string> {
  const listing = await fetchDirectoryListing(folderName);
  
  if (listing.files.length === 0) {
    throw new Error(`No files found for folder: ${folderName}`);
  }
  
  return listing.files[0].name;
}

/**
 * Download a zip file and extract its contents.
 * Returns the extracted file content.
 */
export async function downloadAndExtractZip(
  fileName: string,
  folderName: string,
  tempDir: string
): Promise<ZipFileContent> {
  const zipUrl = `${CURRENT_DIR}/${folderName}/${fileName}`;
  
  // Download zip buffer
  const response = await fetch(zipUrl);
  
  if (!response.ok) {
    throw new Error(`Failed to download ${zipUrl}: ${response.status} ${response.statusText}`);
  }
  
  const zipBuffer = Buffer.from(await response.arrayBuffer());
  
  // Extract zip in-memory using yauzl
  return new Promise((resolve, reject) => {
   yauzl.fromBuffer(zipBuffer, { lazyStats: true }, async (err, zip) => {
     if (err) return reject(err);
      
     let extracted: ZipFileContent | null = null;
      
     zip.on('entry', (entry) => {
        // Skip directories
       if (entry.isDirectory) return;
        
       zip.openReadStream(entry, (openErr, readStream) => {
         if (openErr) return reject(openErr);
          
         const chunks: Buffer[] = [];
         readStream!.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
         readStream!.on('end', () => {
           extracted = {
             fileName: path.basename(entry.fileName),
             data: Buffer.concat(chunks),
            };
           zip.close();
            // Resolve once we've processed all entries
            // (typically just one file per zip)
            if (extracted) {
              resolve(extracted);
            }
          });
        });
      });
       
      zip.on('error', (err) => reject(err));
       
      // Handle empty zips
      if (zip.entryCount === 0) {
        reject(new Error('Zip file is empty'));
      }
    });
  });
}

/**
 * Clean up a temporary directory
 */
export async function cleanupTempDir(tempDir: string): Promise<void> {
  try {
    await fs.rm(tempDir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors
  }
}

/**
 * Main function: Get the latest file from a nemweb folder.
 * Downloads, unzips, and returns the content.
 */
export async function getLatestZipContent(
  folderName: string
): Promise<ZipFileContent> {
  const listing = await fetchDirectoryListing(folderName);
  const latestFile = listing.files[0];
  
  if (!latestFile) {
    throw new Error(`No files found for folder: ${folderName}`);
  }
  
  // Create temp directory
  const tempDir = path.join(os.tmpdir(), `nemweb_${crypto.randomBytes(4).toString('hex')}`);
  await fs.mkdir(tempDir, { recursive: true });
  
  try {
    return await downloadAndExtractZip(latestFile.name, folderName, tempDir);
  } finally {
    // Always clean up temp files
    await cleanupTempDir(tempDir);
  }
}
