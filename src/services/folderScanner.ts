import type {
  ScanIntegrityIssue,
  ScannedPhoto,
  StagedFolderSelection,
  StagedTargetFile,
} from '../types/face';
import {getDesktopBridge} from './desktopBridge';

const SUPPORTED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'bmp']);

const KNOWN_UNSUPPORTED_MEDIA = new Set([
  'heic',
  'heif',
  'raw',
  'cr2',
  'cr3',
  'nef',
  'arw',
  'dng',
  'orf',
  'rw2',
  'tif',
  'tiff',
  'psd',
  'gif',
  'avif',
  'svg',
  'mp4',
  'mov',
  'avi',
  'mkv',
]);

let issueSeq = 0;
function nextIssueId(): string {
  issueSeq += 1;
  return `issue-${Date.now()}-${issueSeq}`;
}

export function getFileExtension(filename: string): string {
  const dotIdx = filename.lastIndexOf('.');
  return dotIdx === -1 ? '' : filename.slice(dotIdx + 1).toLowerCase();
}

export function isSupportedPhotoExtension(filename: string): boolean {
  if (filename.startsWith('.') || filename.startsWith('._') || filename === 'Thumbs.db') {
    return false;
  }
  return SUPPORTED_EXTENSIONS.has(getFileExtension(filename));
}

export function getUnsupportedReason(filename: string): string | null {
  if (filename.startsWith('.') || filename.startsWith('._') || filename === 'Thumbs.db') {
    return null;
  }
  const ext = getFileExtension(filename);
  if (!ext || SUPPORTED_EXTENSIONS.has(ext)) return null;
  if (ext === 'heic' || ext === 'heif') {
    return 'HEIC/HEIF skipped by configuration';
  }
  if (KNOWN_UNSUPPORTED_MEDIA.has(ext)) {
    return `Unsupported format (.${ext})`;
  }
  return null;
}

function splitFolderPath(relativePath: string): string {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const idx = normalized.lastIndexOf('/');
  return idx === -1 ? '/' : normalized.slice(0, idx);
}

function mimeFromName(filename: string): string {
  const ext = getFileExtension(filename);
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'bmp':
      return 'image/bmp';
    default:
      return 'image/jpeg';
  }
}

/**
 * Selects a local folder natively via Tauri v2 IPC (preferred on Windows portable .exe)
 * or Browser File System Access API. Throws 'FALLBACK_REQUIRED' when browser input fallback is needed.
 */
export async function selectAndDiscoverTargetFolder(): Promise<StagedFolderSelection | null> {
  // 1. Native Windows/Desktop IPC (lazy filesystem reads, real permission errors)
  const desktop = getDesktopBridge();
  if (desktop?.isDesktop) {
    const picked = await desktop.selectFolder();
    if (!picked) return null;

    const walked = await desktop.walkDirectory(picked.rootPath);
    const files: StagedTargetFile[] = walked.files.map((f, idx) => ({
      id: `dt-${idx}-${f.size}-${f.lastModified}`,
      name: f.name,
      relativePath: f.relativePath,
      fullPath: f.fullPath,
      folderPath: f.folderPath,
      size: f.size,
      lastModified: f.lastModified,
      source: 'desktop',
    }));

    const discoveryIssues: ScanIntegrityIssue[] = walked.issues.map((iss) => ({
      id: nextIssueId(),
      kind: iss.kind,
      path: iss.path,
      folderPath: iss.folderPath,
      reason: iss.reason,
    }));

    return {
      rootName: walked.rootName,
      rootPath: walked.rootPath,
      folderCount: walked.folderCount,
      files,
      discoveryIssues,
    };
  }

  // 2. Chromium File System Access API
  const picker = (
    window as unknown as {
      showDirectoryPicker?: (opts?: {mode?: 'read'}) => Promise<FileSystemDirectoryHandle>;
    }
  ).showDirectoryPicker;

  if (typeof picker !== 'function') {
    throw new Error('FALLBACK_REQUIRED');
  }

  let dirHandle: FileSystemDirectoryHandle;
  try {
    dirHandle = await picker({mode: 'read'});
  } catch (err) {
    const error = err as DOMException;
    if (error?.name === 'AbortError') {
      return null;
    }
    throw new Error('FALLBACK_REQUIRED');
  }

  const files: StagedTargetFile[] = [];
  const discoveryIssues: ScanIntegrityIssue[] = [];
  const folders = new Set<string>([dirHandle.name]);

  async function walk(handle: FileSystemDirectoryHandle, prefix: string): Promise<void> {
    try {
      const iterator = (
        handle as unknown as {
          values: () => AsyncIterable<FileSystemHandle>;
        }
      ).values();

      for await (const entry of iterator) {
        if (entry.name.startsWith('.') || entry.name === 'Thumbs.db') continue;
        const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;

        if (entry.kind === 'directory') {
          folders.add(relPath);
          await walk(entry as FileSystemDirectoryHandle, relPath);
        } else if (entry.kind === 'file') {
          if (isSupportedPhotoExtension(entry.name)) {
            try {
              const fileHandle = entry as FileSystemFileHandle;
              const file = await fileHandle.getFile();
              files.push({
                id: `fsa-${files.length}-${file.size}-${file.lastModified}`,
                name: file.name,
                relativePath: relPath,
                fullPath: relPath,
                folderPath: splitFolderPath(relPath),
                size: file.size,
                lastModified: file.lastModified,
                source: 'web',
                fileHandle,
              });
            } catch (err) {
              discoveryIssues.push({
                id: nextIssueId(),
                kind: 'permission',
                path: relPath,
                folderPath: splitFolderPath(relPath),
                reason:
                  err instanceof Error
                    ? err.message
                    : 'Permission denied reading file',
              });
            }
          } else {
            const unsupportedReason = getUnsupportedReason(entry.name);
            if (unsupportedReason) {
              discoveryIssues.push({
                id: nextIssueId(),
                kind: 'unsupported',
                path: relPath,
                folderPath: splitFolderPath(relPath),
                reason: unsupportedReason,
              });
            }
          }
        }
      }
    } catch (err) {
      discoveryIssues.push({
        id: nextIssueId(),
        kind: 'permission',
        path: prefix,
        folderPath: prefix,
        reason:
          err instanceof Error
            ? `Folder inaccessible: ${err.message}`
            : 'Folder inaccessible (permission error)',
      });
    }
  }

  await walk(dirHandle, dirHandle.name);

  return {
    rootName: dirHandle.name,
    rootPath: dirHandle.name,
    folderCount: folders.size,
    files,
    discoveryIssues,
  };
}

/**
 * Fallback discovery from `<input type="file" webkitdirectory multiple />`.
 */
export function discoverFromFileList(fileList: FileList | File[]): StagedFolderSelection {
  const arr = Array.from(fileList);
  const files: StagedTargetFile[] = [];
  const discoveryIssues: ScanIntegrityIssue[] = [];
  const folders = new Set<string>();
  let rootName = 'Selected Folder';

  for (let i = 0; i < arr.length; i++) {
    const file = arr[i];
    if (file.name.startsWith('.') || file.name === 'Thumbs.db') continue;

    const rawRel =
      (file as File & {webkitRelativePath?: string}).webkitRelativePath || file.name;
    const relativePath = rawRel.replace(/\\/g, '/').replace(/^\/+/, '');
    const folderPath = splitFolderPath(relativePath);
    if (relativePath.includes('/')) {
      rootName = relativePath.split('/')[0];
    }
    folders.add(folderPath);

    if (isSupportedPhotoExtension(file.name)) {
      files.push({
        id: `web-${i}-${file.size}-${file.lastModified}`,
        name: file.name,
        relativePath,
        fullPath: relativePath,
        folderPath,
        size: file.size,
        lastModified: file.lastModified,
        source: 'web',
        file,
      });
    } else {
      const unsupportedReason = getUnsupportedReason(file.name);
      if (unsupportedReason) {
        discoveryIssues.push({
          id: nextIssueId(),
          kind: 'unsupported',
          path: relativePath,
          folderPath,
          reason: unsupportedReason,
        });
      }
    }
  }

  return {
    rootName,
    rootPath: rootName,
    folderCount: Math.max(1, folders.size),
    files,
    discoveryIssues,
  };
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    const bytes = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  // Deterministic non-crypto fallback only if Web Crypto is unavailable in an insecure context
  const view = new Uint8Array(buffer);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const step = Math.max(1, Math.floor(view.length / 4096));
  for (let i = 0; i < view.length; i += step) {
    h1 = Math.imul(h1 ^ view[i], 0x01000193);
    h2 = Math.imul(h2 ^ view[view.length - 1 - i], 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0)
    .toString(16)
    .padStart(8, '0')}-${view.length}`;
}

/**
 * Lazily reads ONE file on demand and computes its exact SHA-256 content hash,
 * preventing full photo collections from being held in RAM.
 */
export async function readTargetFileWithHash(
  target: StagedTargetFile
): Promise<{blob: Blob; sha256: string}> {
  const desktop = getDesktopBridge();
  if (target.source === 'desktop' && desktop?.readFileWithHash) {
    const res = await desktop.readFileWithHash(target.fullPath);
    const bytes = new Uint8Array(res.bytes);
    const blob = new Blob([bytes], {type: mimeFromName(target.name)});
    return {blob, sha256: res.sha256};
  }

  const file = target.fileHandle ? await target.fileHandle.getFile() : target.file;
  if (!file) {
    throw new Error(`File handle unavailable for ${target.name}`);
  }
  const buffer = await file.arrayBuffer();
  const sha256 = await computeSha256Hex(buffer);
  return {blob: file, sha256};
}

/**
 * Resolves the original full-resolution Blob on demand for Lightbox preview, face cropping, or ZIP export.
 */
export async function resolvePhotoBlob(photo: ScannedPhoto): Promise<Blob> {
  const desktop = getDesktopBridge();
  if (photo.source === 'desktop' && desktop?.readFileWithHash) {
    const res = await desktop.readFileWithHash(photo.fullPath);
    return new Blob([new Uint8Array(res.bytes)], {type: mimeFromName(photo.name)});
  }
  if (photo.fileHandle) {
    return await photo.fileHandle.getFile();
  }
  if (photo.file) {
    return photo.file;
  }
  throw new Error(`Original file unavailable for ${photo.name}`);
}
