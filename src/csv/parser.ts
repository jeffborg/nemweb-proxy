import {
  AemcControlRow,
  AemcDataRow,
  AemcHeaderRow,
  AemcParsedFile,
  AemcTable,
  AemcRecordType,
} from './types.js';

/**
 * Parse a CSV line, handling quoted fields with commas.
 * The first character is the record type (C/I/D), then the rest is CSV.
 */
function parseLine(line: string): [AemcRecordType, string[]] {
  const type = line[0] as AemcRecordType;
  const csv = line.substring(1);
  const fields = parseCsvFields(csv);
  return [type, fields];
}

/**
 * Parse CSV fields, handling quoted values.
 */
function parseCsvFields(csv: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    const next = i + 1 < csv.length ? csv[i + 1] : '';

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i++; // Skip escaped quote
        } else if (ch === '"') {
        inQuotes = false;
        } else {
        current += ch;
        }
      } else if (ch === '"') {
      inQuotes = true;
      } else if (ch === ',') {
      fields.push(current.trim());
      current = '';
      } else {
      current += ch;
      }
    }

    fields.push(current.trim());
    return fields;
  }

/**
 * Parse a complete nemweb CSV file.
 *
 * Format:
 * - C rows: Control/Context header (report metadata)
 * - I rows: Table header (column names for following D rows)
 * - D rows: Data rows
 *
 * Tables are grouped by (sectionCode, tableName, rowNo).
 */
export function parseAemcCsv(content: string | Buffer): AemcParsedFile {
  const lines = content.toString().split(/\r?\n/);
  const parsedLines = lines.map((line) => parseLine(line));

  // First row must be C
  if (parsedLines.length === 0 || parsedLines[0][0] !== 'C') {
    throw new Error('Expected C row as first row');
     }

   const control: AemcControlRow = {
     type: 'C',
     market: parsedLines[0][1][1] ?? '',
     reportName: parsedLines[0][1][2] ?? '',
     aemo: parsedLines[0][1][3] ?? '',
     public: parsedLines[0][1][4] ?? '',
     date: parsedLines[0][1][5] ?? '',
     time: parsedLines[0][1][6] ?? '',
     runNo: parsedLines[0][1][7] ?? '',
     sectionCode: parsedLines[0][1][8] ?? '',
     prevRunNo: parsedLines[0][1][9] ?? '',
     };

   // Group I and D rows by table key
   const tablesMap = new Map<string, AemcTable>();
   let currentHeader: AemcHeaderRow | null = null;

   for (let i = 1; i < parsedLines.length; i++) {
     const [recordType, fields] = parsedLines[i];
     if (!recordType || recordType === 'C') continue;
     if (fields.length === 0) continue;

     const sectionCode = fields[0] ?? '';
     const tableName = fields[1] ?? '';
     const rowNo = parseInt(fields[2] ?? '0', 10);

     if (recordType === 'I') {
       // Start of a new table
       currentHeader = {
         type: 'I',
         sectionCode,
         tableName,
         rowNo,
         columns: fields.slice(3),
         };

         const key = `${sectionCode}::${tableName}::${rowNo}`;
         tablesMap.set(key, {
           sectionCode,
           tableName,
           rowNo,
           columns: fields.slice(3),
           rows: [],
           });
         } else if (recordType === 'D' && currentHeader) {
           // Add row to current table
           const values: Record<string, string> = {};
           for (let j = 0; j < currentHeader.columns.length; j++) {
             values[currentHeader.columns[j] ?? `col_${j}`] =
               fields[j + 3] ?? '';
             }

           const key = `${sectionCode}::${tableName}::${rowNo}`;
           const table = tablesMap.get(key);
           if (table) {
             table.rows.push({
               type: 'D',
               sectionCode,
               tableName,
               rowNo,
               values,
               });
             }
           }
         }

       const tables: AemcTable[] = [];
       for (const table of tablesMap.values()) {
         tables.push(table);
        }

       return { control, tables };
     }
