#!/usr/bin/env node
/**
 * Test script: fetch the latest PREDISPATCHFCST zip from nemweb
 */
import { getLatestZipContent } from './nemweb.js';

async function main() {
  console.log('Fetching latest PREDISPATCHFCST file...\n');

  try {
    const result = await getLatestZipContent('PREDISPATCHFCST');

    console.log('Downloaded:', result.fileName);
    console.log('Size:', result.data.length, 'bytes');
    console.log('First 200 chars:');
    console.log(result.data.toString('utf-8').slice(0, 200));
   } catch (error) {
    console.error('Error:', error);
    process.exit(1);
   }
  }

main();
