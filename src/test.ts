#!/usr/bin/env node
/**
 * Test script: fetch latest PREDISPATCHFCST and show metadata
 */
import { getLatestZipStream } from './nemweb.js';

async function main() {
  console.log('Testing getLatestZipStream...\n');

   // Test 1: Get latest file (no timestamp filter)
  console.log('=== Test 1: Latest PREDISPATCHFCST ===');
  try {
   const result = await getLatestZipStream('PREDISPATCHFCST', null);
   if (result) {
     console.log('File:', result.fileName);
     console.log('Date:', result.date.toISOString());
     console.log('Size:', result.size);
     console.log('Has stream:', result.stream instanceof ReadableStream);
    } else {
     console.log('No files found.');
     }
   } catch (error) {
   console.error('Error:', error);
   }
  console.log();

   // Test 2: Get file newer than timestamp
  console.log('=== Test 2: PREDISPATCHFCST since 2026-05-20 ===');
  try {
   const ts = new Date('2026-05-20T00:00:00+10:00').getTime();
   const result = await getLatestZipStream('PREDISPATCHFCST', ts);
   if (result) {
     console.log('File:', result.fileName);
     console.log('Date:', result.date.toISOString());
     console.log('Size:', result.size);
    } else {
     console.log('No files newer than timestamp.');
     }
   } catch (error) {
   console.error('Error:', error);
   }
  console.log();

   // Test 3: Market_Notice folder
  console.log('=== Test 3: Latest Market_Notice ===');
  try {
   const result = await getLatestZipStream('Market_Notice', null);
   if (result) {
     console.log('File:', result.fileName);
     console.log('Date:', result.date.toISOString());
     console.log('Size:', result.size);
    } else {
     console.log('No files found.');
     }
   } catch (error) {
   console.error('Error:', error);
   }
}

main();
