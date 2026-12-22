export interface ListItem {
    name: string;
    date: Date;
    size: number;
    type: 'zip' | 'file' | 'directory';
}

export interface ListingFilter {
    match?: string[];
    limit?: number;
}

export interface ParsedDirectory {
    name: string;
    items: ListItem[];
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
    items: { name: string; date: string; size: number; type: string }[];
}
