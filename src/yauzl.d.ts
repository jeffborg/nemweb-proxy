declare module 'yauzl' {
  import { EventEmitter } from 'events';
  import { ReadStream } from 'fs';
  
  export interface Entry {
    fileName: string;
    isDirectory: boolean;
    versionMadeBy: number;
    generalPurposeBitFlag: number;
    compressionMethod: number;
    lastModifiedDate: Date;
    lastModified_time: number;
    crc32: number;
    compressedSize: number;
    uncompressedSize: number;
    fileNameLength: number;
    extraFieldLength: number;
    comment: string;
    commentLength: number;
    offset: number;
  }
  
  export interface Options {
    decodeText?: (buffer: Buffer) => string | undefined;
    lazyStat?: boolean;
    maxCommentLength?: number;
    checkCRC32s?: boolean;
  }
  
  export interface ZipFile extends EventEmitter {
    entryCount: number;
    openReadStream(entry: Entry, callback: (error: Error | null, readStream: ReadStream | null) => void): void;
    close(): void;
    destroy(error?: Error): void;
  }
  
  export function fromBuffer(
    buffer: Buffer,
    options: Options,
    callback: (error: Error | null, zip: ZipFile | null) => void
  ): void;
}
