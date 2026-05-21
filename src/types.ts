export interface FileInfo {
  name: string;
  date: Date;
  size: number;
}

export interface ParsedDirectory {
  name: string;
  files: FileInfo[];
}

export interface LatestFileResult {
  folderName: string;
  fileName: string;
  date: Date;
  size: number;
}
