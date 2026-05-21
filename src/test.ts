#!/usr/bin/env node
/**
 * Test script: fetch latest PREDISPATCHFCST and show metadata
 */
import { getLatestFileInfoSince } from './nemweb.js';

async function main() {
  console.log('Testing getLatestFileInfoSince...\n');

   // Test 1: Get latest file (no timestamp filter)
  console.log('=== Test 1: Latest PREDISPATCHFCST ===');
  try {
    const latest = await getLatestFileInfoSince('PREDISPATCHFCST', null);
    if (latest) {
      console.log('File:', latest.name);
      console.log('Date:', latest.date.toISOString());
      console.log('Size:', latest.size);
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
    const newer = await getLatestFileInfoSince('PREDISPATCHFCST', ts);
    if (newer) {
      console.log('File:', newer.name);
      console.log('Date:', newer.date.toISOString());
      console.log('Size:', newer.size);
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
    const latest = await getLatestFileInfoSince('Market_Notice', null);
    if (latest) {
      console.log('File:', latest.name);
      console.log('Date:', latest.date.toISOString());
      console.log('Size:', latest.size);
     } else {
      console.log('No files found.');
     }
   } catch (error) {
    console.error('Error:', error);
   }
}

main();
