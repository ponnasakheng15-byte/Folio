import type { FileKind } from '../types/vault';

const DB_NAME = 'folio-files-db';
const DB_VERSION = 1;
const STORE_NAME = 'blobs';

export const ACCEPTED_IMPORT_EXTENSIONS = [
  'pdf',
  'epub',
  'docx',
  'doc',
  'rtf',
  'odt',
  'xlsx',
  'xls',
  'csv',
  'tsv',
  'ods',
  'pptx',
  'ppt',
  'odp',
  'key',
  'txt',
  'log',
  'md',
  'markdown',
  'js',
  'ts',
  'tsx',
  'jsx',
  'py',
  'html',
  'htm',
  'css',
  'scss',
  'json',
  'xml',
  'yaml',
  'yml',
  'sql',
  'sh',
  'bash',
  'java',
  'cpp',
  'cc',
  'c',
  'h',
  'go',
  'rs',
  'php',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'svg',
  'mp4',
  'webm',
  'mp3',
  'wav',
  'ogg',
  'm4a',
  'zip',
] as const;

export const CODE_EXTENSIONS = new Set([
  'js',
  'mjs',
  'cjs',
  'ts',
  'mts',
  'cts',
  'tsx',
  'jsx',
  'py',
  'html',
  'htm',
  'css',
  'scss',
  'json',
  'xml',
  'yaml',
  'yml',
  'sql',
  'sh',
  'bash',
  'zsh',
  'java',
  'cpp',
  'cc',
  'cxx',
  'c',
  'h',
  'hpp',
  'go',
  'rs',
  'php',
  'rb',
  'kt',
  'swift',
  'toml',
  'ini',
  'env',
  'log',
  'txt',
  'md',
  'markdown',
]);

export function getFileExtension(filename: string): string {
  const parts = filename.trim().split('.');
  if (parts.length < 2) return '';
  return parts[parts.length - 1].toLowerCase();
}

export function classifyFileKind(ext: string, mimeType = ''): FileKind {
  const e = ext.toLowerCase();
  if (e === 'pdf' || mimeType === 'application/pdf') return 'pdf';
  if (e === 'epub' || mimeType === 'application/epub+zip') return 'epub';
  if (e === 'docx' || e === 'doc' || e === 'rtf' || e === 'odt') return 'docx';
  if (e === 'xlsx' || e === 'xls' || e === 'csv' || e === 'tsv' || e === 'ods') return 'xlsx';
  if (e === 'pptx' || e === 'ppt' || e === 'odp' || e === 'key') return 'pptx';
  if (e === 'zip' || mimeType === 'application/zip' || mimeType === 'application/x-zip-compressed') {
    return 'archive';
  }
  if (
    e === 'png' ||
    e === 'jpg' ||
    e === 'jpeg' ||
    e === 'gif' ||
    e === 'webp' ||
    e === 'svg' ||
    mimeType.startsWith('image/')
  ) {
    return 'image';
  }
  if (e === 'mp4' || e === 'webm' || e === 'mov' || mimeType.startsWith('video/')) {
    return 'video';
  }
  if (
    e === 'mp3' ||
    e === 'wav' ||
    e === 'ogg' ||
    e === 'm4a' ||
    e === 'flac' ||
    mimeType.startsWith('audio/')
  ) {
    return 'audio';
  }
  if (CODE_EXTENSIONS.has(e) || mimeType.startsWith('text/')) {
    return 'code';
  }
  return 'other';
}

export function isTextNoteExtension(ext: string): boolean {
  const e = ext.toLowerCase();
  return e === 'md' || e === 'markdown';
}

export function isSupportedImportFile(filename: string): boolean {
  const ext = getFileExtension(filename);
  return (ACCEPTED_IMPORT_EXTENSIONS as readonly string[]).includes(ext);
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getFileBadgeLabel(ext: string): string {
  const clean = ext.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean === 'JPEG') return 'JPG';
  return clean.slice(0, 4) || 'FILE';
}

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  epub: 'application/epub+zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  rtf: 'application/rtf',
  odt: 'application/vnd.oasis.opendocument.text',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ppt: 'application/vnd.ms-powerpoint',
  odp: 'application/vnd.oasis.opendocument.presentation',
  key: 'application/x-iwork-keynote-sffkey',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  zip: 'application/zip',
  json: 'application/json',
  xml: 'application/xml',
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  txt: 'text/plain',
  log: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
};

export function inferMimeTypeFromExt(ext: string, fallback = ''): string {
  if (fallback && fallback !== 'application/octet-stream') return fallback;
  const mapped = MIME_BY_EXT[ext.toLowerCase()];
  if (mapped) return mapped;
  return fallback || 'application/octet-stream';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveBinaryFile(
  storageKey: string,
  originalName: string,
  bytes: Uint8Array,
  mimeType: string
): Promise<boolean> {
  if (window.folioDesktop?.saveVaultFile) {
    try {
      const saved = await window.folioDesktop.saveVaultFile(storageKey, originalName, bytes);
      if (saved) return true;
    } catch {
      // Fallback to IndexedDB
    }
  }
  try {
    const db = await openDb();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: mimeType || 'application/octet-stream' });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, storageKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch {
    return false;
  }
}

export async function readBinaryFile(
  storageKey: string,
  mimeType = 'application/octet-stream'
): Promise<Blob | null> {
  if (window.folioDesktop?.readVaultFile) {
    try {
      const raw = await window.folioDesktop.readVaultFile(storageKey);
      if (raw) {
        const copy = new Uint8Array(raw.byteLength);
        copy.set(raw);
        return new Blob([copy], { type: mimeType });
      }
    } catch {
      // Fallback to IndexedDB
    }
  }
  try {
    const db = await openDb();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(storageKey);
      req.onsuccess = () => resolve((req.result as Blob) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteBinaryFile(storageKey: string): Promise<void> {
  if (window.folioDesktop?.deleteVaultFile) {
    try {
      await window.folioDesktop.deleteVaultFile(storageKey);
    } catch {
      // Ignore
    }
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(storageKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
