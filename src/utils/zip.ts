import type { Folder, Note } from '../types/vault';
import { sanitizeFilename } from './vault';

export interface ZipFileEntry {
  path: string;
  content: string;
}

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeUint16LE(view: DataView, offset: number, value: number): void {
  view.setUint16(offset, value & 0xffff, true);
}

function writeUint32LE(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value >>> 0, true);
}

/**
 * Pure TypeScript ZIP archive generator using STORE (uncompressed) entries with CRC-32.
 * Produces valid ZIP files readable by Windows Explorer, macOS Archive Utility, and unzip.
 */
export function buildZipArchive(entries: ZipFileEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const dataBytes = encoder.encode(entry.content);
    const checksum = crc32(dataBytes);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    writeUint32LE(lv, 0, 0x04034b50); // signature
    writeUint16LE(lv, 4, 20); // version needed
    writeUint16LE(lv, 6, 0x0800); // UTF-8 filename flag
    writeUint16LE(lv, 8, 0); // STORE compression
    writeUint16LE(lv, 10, 0); // mod time
    writeUint16LE(lv, 12, 0x21); // mod date
    writeUint32LE(lv, 14, checksum);
    writeUint32LE(lv, 18, dataBytes.length);
    writeUint32LE(lv, 22, dataBytes.length);
    writeUint16LE(lv, 26, nameBytes.length);
    writeUint16LE(lv, 28, 0); // extra length
    localHeader.set(nameBytes, 30);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    writeUint32LE(cv, 0, 0x02014b50); // signature
    writeUint16LE(cv, 4, 20); // version made by
    writeUint16LE(cv, 6, 20); // version needed
    writeUint16LE(cv, 8, 0x0800); // UTF-8 filename flag
    writeUint16LE(cv, 10, 0); // STORE compression
    writeUint16LE(cv, 12, 0); // mod time
    writeUint16LE(cv, 14, 0x21); // mod date
    writeUint32LE(cv, 16, checksum);
    writeUint32LE(cv, 20, dataBytes.length);
    writeUint32LE(cv, 24, dataBytes.length);
    writeUint16LE(cv, 28, nameBytes.length);
    writeUint16LE(cv, 30, 0); // extra length
    writeUint16LE(cv, 32, 0); // comment length
    writeUint16LE(cv, 34, 0); // disk start
    writeUint16LE(cv, 36, 0); // internal attr
    writeUint32LE(cv, 38, 0); // external attr
    writeUint32LE(cv, 42, offset); // relative offset
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, dataBytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  writeUint32LE(ev, 0, 0x06054b50); // EOCD signature
  writeUint16LE(ev, 4, 0);
  writeUint16LE(ev, 6, 0);
  writeUint16LE(ev, 8, entries.length);
  writeUint16LE(ev, 10, entries.length);
  writeUint32LE(ev, 12, centralSize);
  writeUint32LE(ev, 16, offset);
  writeUint16LE(ev, 20, 0);

  const totalSize = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of localParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  output.set(eocd, cursor);
  return output;
}

export function buildNotesZipEntries(notes: Note[], folders: Folder[]): ZipFileEntry[] {
  const folderMap = new Map(folders.map((f) => [f.id, f]));
  const usedPaths = new Set<string>();

  const getFolderPath = (folderId: string | null): string => {
    const segments: string[] = [];
    let current = folderId ? folderMap.get(folderId) : undefined;
    const seen = new Set<string>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      segments.unshift(sanitizeFilename(current.name));
      current = current.parentId ? folderMap.get(current.parentId) : undefined;
    }
    return segments.join('/');
  };

  return notes.map((note) => {
    const dir = getFolderPath(note.folderId);
    const base = sanitizeFilename(note.title);
    let candidate = dir ? `${dir}/${base}.md` : `${base}.md`;
    let counter = 2;
    while (usedPaths.has(candidate.toLowerCase())) {
      candidate = dir ? `${dir}/${base} ${counter}.md` : `${base} ${counter}.md`;
      counter += 1;
    }
    usedPaths.add(candidate.toLowerCase());
    return {
      path: candidate,
      content: note.content,
    };
  });
}
