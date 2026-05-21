export interface FileInfo {
  name: string;
  date: Date;
  size: number;
}

export interface ParsedDirectory {
  name: string;
  files: FileInfo[];
}

export interface ZipFileContent {
  fileName: string;
  data: Buffer;
}

export interface LatestFileResult {
  folderName: string;
  fileName: string;
  date: Date;
  content: Buffer;
}
