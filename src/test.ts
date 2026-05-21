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
     console.log('Has stream:', result.stream instanceof ReadableStream);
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
     } else {
     console.log('No files found.');
     }
   } catch (error) {
   console.error('Error:', error);
   }
  console.log();
}

main();
