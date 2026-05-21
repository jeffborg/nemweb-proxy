#!/usr/bin/env node
/**
 * Test script: fetch latest PREDISPATCHFCST and show metadata
 */
import { getLatestZipOnly } from './nemweb.js';

async function main() {
    console.log('Testing getLatestZipOnly...\n');

    // Test 1: Get latest file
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

    // Test 2: Market_Notice folder
    console.log('=== Test 2: Latest Market_Notice ===');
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

    // Test 3: Check parsing includes all file types
    console.log('=== Test 3: parseDirectoryListing ===');
    try {
        const { parseDirectoryListing } = await import('./nemweb.js');
        const url = 'https://nemweb.com.au/Reports/CURRENT/PREDISPATCHFCST';
        const resp = await fetch(url);
        if (resp.ok) {
            const html = await resp.text();
            const parsed = parseDirectoryListing(html, 'PREDISPATCHFCST');
            console.log('Total files:', parsed.files.length);
            if (parsed.files.length > 0) {
                console.log('Latest file:', parsed.files[0].name);
                console.log('File type:', parsed.files[0].type);
            }
        }
    } catch (error) {
        console.error('Error:', error);
    }
    console.log();
}

main();
