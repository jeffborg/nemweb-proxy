#!/usr/bin/env node
/**
 * Test script: fetch latest PREDISPATCHFCST and parse CSV
 */
import { getLatestFileInfo, downloadAndExtractZip } from './nemweb.js';
import { parseAemcCsv } from './csv/parser.js';

async function main() {
  console.log('Fetching latest PREDISPATCHFCST file...\n');

  try {
    const fileInfo = await getLatestFileInfo('PREDISPATCHFCST');
    console.log('Latest file:', fileInfo.name);
    console.log('Date:', fileInfo.date);
    console.log('Size:', fileInfo.size);
    console.log();

    console.log('Downloading and extracting...\n');
    const zipContent = await downloadAndExtractZip(fileInfo.name, 'PREDISPATCHFCST');
    console.log('Extracted:', zipContent.fileName);
    console.log('Size:', zipContent.data.length, 'bytes');
    console.log();

    console.log('Parsing CSV...\n');
    const parsed = parseAemcCsv(zipContent.data);
    console.log('Control:');
    console.log('  Market:', parsed.control.market);
    console.log('  Report:', parsed.control.reportName);
    console.log('  Date:', parsed.control.date, parsed.control.time);
    console.log('  Tables:', parsed.tables.length);
    console.log();

    for (const table of parsed.tables.slice(0, 3)) {
      console.log(`Table: ${table.sectionCode}.${table.tableName} (${table.rows.length} rows)`);
      console.log(`  Columns: ${table.columns.join(', ')}`);
      if (table.rows.length > 0) {
        console.log('  First row:');
        for (const [key, value] of Object.entries(table.rows[0].values).slice(0, 4)) {
          console.log(`     ${key}: ${value}`);
         }
        }
      console.log();
       }
      } catch (error) {
    console.error('Error:', error);
    process.exit(1);
      }
     }

main();
