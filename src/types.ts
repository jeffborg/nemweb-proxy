export interface FileInfo {
  name: string;
  date: Date;
  size: number;
  type: 'zip' | 'file';
}

export interface ParsedDirectory {
  name: string;
  files: FileInfo[];
}

export interface LatestZip {
  fileName: string;
  date: Date;
  size: number;
  type: 'zip' | 'file';
}

export interface LatestZipInfo {
  fileName: string;
  date: Date;
  size: number;
}

export interface FolderListing {
  folder: string;
  files: { name: string; date: string; size: number; type: string }[];
}
