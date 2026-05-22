#!/usr/bin/env node
/**
 * Test script: verify latest file resolution and listing
 */
import { getLatestZipOnly } from './nemweb.js';

async function main() {
    console.log('Testing getLatestZipOnly...\n');

     // Test 1: Get latest file (nemweb datetime pattern)
    console.log('=== Test 1: Latest PREDISPATCHFCST ===');
    try {
        const result = await getLatestZipOnly('PREDISPATCHFCST');
        if (result) {
            console.log('File:', result.fileName);
            console.log('Date:', result.date.toISOString());
            console.log('Size:', result.size);
            console.log('Type:', result.type);
          } else {
            console.log('No files found.');
          }
       } catch (error) {
        console.error('Error:', error);
       }
    console.log();

     // Test 2: Non-zip fallback
    console.log('=== Test 2: Latest Market_Notice (non-zip) ===');
    try {
        const result = await getLatestZipOnly('Market_Notice');
        if (result) {
            console.log('File:', result.fileName);
            console.log('Date:', result.date.toISOString());
            console.log('Size:', result.size);
            console.log('Type:', result.type);
          } else {
            console.log('No files found.');
          }
       } catch (error) {
        console.error('Error:', error);
       }
    console.log();

     // Test 3: parseDirectoryListing returns all types
    console.log('=== Test 3: parseDirectoryListing ===');
    try {
        const { parseDirectoryListing, extractFileDatetime } = await import('./nemweb.js');
        const url = 'https://nemweb.com.au/Reports/CURRENT/PREDISPATCHFCST';
        const resp = await fetch(url);
        if (resp.ok) {
            const html = await resp.text();
            const parsed = parseDirectoryListing(html, 'PREDISPATCHFCST');
            const dirs = parsed.items.filter(i => i.type === 'directory');
            const files = parsed.items.filter(i => i.type !== 'directory');
            console.log('Total items:', parsed.items.length);
            console.log('Directories:', dirs.length);
            console.log('Files:', files.length);
            if (files.length > 0) {
                console.log('Latest file:', files[0].name);
                console.log('Has datetime:', extractFileDatetime(files[0].name) !== null);
              }
          }
       } catch (error) {
        console.error('Error:', error);
       }
    console.log();
}

main();
