export interface FileInfo {
  name: string;
  date: Date;
  size: number;
}

export interface ParsedDirectory {
  name: string;
  files: FileInfo[];
}

export interface LatestZipInfo {
  fileName: string;
  date: Date;
  size: number;
}

export interface FolderListing {
  folder: string;
  files: { name: string; date: string; size: number }[];
}
