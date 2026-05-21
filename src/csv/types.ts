export type AemcRecordType = 'C' | 'I' | 'D';

/**
 * Control/Context row - first row of the file.
 * Contains report metadata: market, report name, date, run info.
 */
export interface AemcControlRow {
  type: 'C';
  market: string;
  reportName: string;
  aemo: string;
  public: string;
  date: string;
  time: string;
  runNo: string;
  sectionCode: string;
  prevRunNo: string;
}

/**
 * Header row - defines column names for a table within the CSV.
 */
export interface AemcHeaderRow {
  type: 'I';
  sectionCode: string;
  tableName: string;
  rowNo: number;
  columns: string[];
}

/**
 * Data row - actual data values belonging to a table.
 */
export interface AemcDataRow {
  type: 'D';
  sectionCode: string;
  tableName: string;
  rowNo: number;
  values: Record<string, string>;
}

/**
 * Parsed table - a grouped set of data rows with their headers.
 */
export interface AemcTable {
  sectionCode: string;
  tableName: string;
  rowNo: number;
  columns: string[];
  rows: AemcDataRow[];
}

/**
 * Full parsed result from a nemweb CSV file.
 */
export interface AemcParsedFile {
  control: AemcControlRow;
  tables: AemcTable[];
}
