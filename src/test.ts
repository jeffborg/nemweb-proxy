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
        const result = await getLatestZipOnly('CURRENT/PREDISPATCHFCST');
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
        const result = await getLatestZipOnly('CURRENT/Market_Notice');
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
    console.log('=== Test 3: parseDirectoryListing (PREDISPATCHFCST) ===');
    try {
        const { parseDirectoryListing } = await import('./nemweb.js');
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
            }
        }
    } catch (error) {
        console.error('Error:', error);
    }
    console.log();

    // Test 4: CURRENT folder — all entries are directories
    console.log('=== Test 4: CURRENT folder (all directories) ===');
    try {
        const { parseDirectoryListing } = await import('./nemweb.js');
        const url = 'https://nemweb.com.au/Reports/CURRENT/';
        const resp = await fetch(url);
        if (resp.ok) {
            const html = await resp.text();
            const parsed = parseDirectoryListing(html, 'CURRENT');
            const dirs = parsed.items.filter(i => i.type === 'directory');
            const files = parsed.items.filter(i => i.type !== 'directory');
            console.log('Total items:', parsed.items.length);
            console.log('Directories:', dirs.length);
            console.log('Files:', files.length);
            if (dirs.length > 0) {
                console.log('First dir:', dirs[0].name);
            }
            if (files.length > 0) {
                console.log('WARNING: unexpected files:', files[0].name);
            }
        }
    } catch (error) {
        console.error('Error:', error);
    }
    console.log();

    // Test 5: Market_Notice folder — should be zips
    console.log('=== Test 5: Market_Notice folder (zips) ===');
    try {
        const { parseDirectoryListing } = await import('./nemweb.js');
        const url = 'https://nemweb.com.au/Reports/CURRENT/Market_Notice/';
        const resp = await fetch(url);
        if (resp.ok) {
            const html = await resp.text();
            const parsed = parseDirectoryListing(html, 'Market_Notice');
            const dirs = parsed.items.filter(i => i.type === 'directory');
            const files = parsed.items.filter(i => i.type !== 'directory');
            const zips = files.filter(f => f.type === 'zip');
            console.log('Total items:', parsed.items.length);
            console.log('Directories:', dirs.length);
            console.log('Files:', files.length);
            console.log('Zips:', zips.length);
            if (zips.length > 0) {
                console.log('First zip:', zips[0].name);
            }
        }
    } catch (error) {
        console.error('Error:', error);
    }
    console.log();
}

main();
