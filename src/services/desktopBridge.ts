import type {
  DesktopWalkResult,
  FocalMatchDesktopBridge,
  RenameFileResult,
} from '../types/face';

interface TauriCoreGlobal {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

interface TauriGlobalWindow {
  __TAURI__?: {
    core?: TauriCoreGlobal;
  };
  __TAURI_INTERNALS__?: {
    invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  };
}

function getTauriInvoke(): TauriCoreGlobal['invoke'] | null {
  const w = window as unknown as TauriGlobalWindow;
  if (typeof w.__TAURI__?.core?.invoke === 'function') {
    return w.__TAURI__.core.invoke;
  }
  if (typeof w.__TAURI_INTERNALS__?.invoke === 'function') {
    return w.__TAURI_INTERNALS__.invoke;
  }
  return null;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function toUint8Array(raw: ArrayBuffer | Uint8Array | number[]): Uint8Array {
  if (raw instanceof Uint8Array) return raw;
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  return new Uint8Array(raw);
}

function mimeFromFilename(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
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

let cachedTauriBridge: FocalMatchDesktopBridge | null = null;

/**
 * Returns the native desktop IPC bridge when running inside the Tauri v2
 * Windows portable .exe (or legacy Electron), or null when running in a browser.
 */
export function getDesktopBridge(): FocalMatchDesktopBridge | null {
  const invoke = getTauriInvoke();
  if (invoke) {
    if (!cachedTauriBridge) {
      cachedTauriBridge = {
        isDesktop: true,
        runtime: 'tauri',
        selectFolder: () =>
          invoke<{rootPath: string; rootName: string} | null>('select_folder'),
        selectReferencePhoto: async () => {
          const raw = await invoke<ArrayBuffer | Uint8Array | number[]>(
            'select_reference_photo'
          );
          const payload = toUint8Array(raw);
          if (payload.byteLength === 0) return null;
          if (payload.byteLength < 4) {
            throw new Error('Invalid reference photo response');
          }
          const view = new DataView(
            payload.buffer,
            payload.byteOffset,
            payload.byteLength
          );
          const nameLen = view.getUint32(0, true);
          if (4 + nameLen > payload.byteLength) {
            throw new Error('Malformed reference photo payload');
          }
          const nameBytes = payload.subarray(4, 4 + nameLen);
          const name = new TextDecoder('utf-8').decode(nameBytes) || 'reference.jpg';
          const imageBytes = payload.slice(4 + nameLen);
          return new File([imageBytes], name, {type: mimeFromFilename(name)});
        },
        readClipboardImage: async () => {
          const raw = await invoke<ArrayBuffer | Uint8Array | number[]>(
            'read_clipboard_image'
          );
          const payload = toUint8Array(raw);
          if (payload.byteLength === 0) return null;
          const copy = payload.slice();
          return new File([copy], 'pasted-reference.png', {type: 'image/png'});
        },
        walkDirectory: (rootPath: string) =>
          invoke<DesktopWalkResult>('walk_directory', {rootPath}),
        readFileWithHash: async (fullPath: string) => {
          const raw = await invoke<ArrayBuffer | Uint8Array | number[]>(
            'read_file_with_hash',
            {fullPath}
          );
          const payload = toUint8Array(raw);
          if (payload.byteLength < 32) {
            throw new Error('Invalid binary file response from desktop runtime');
          }
          const sha256 = bytesToHex(payload.subarray(0, 32));
          const bytes = payload.subarray(32);
          return {bytes, sha256};
        },
        openOriginalPhoto: (fullPath: string) =>
          invoke<{ok: boolean; error?: string}>('open_original_photo', {fullPath}),
        openContainingFolder: (fullPath: string) =>
          invoke<{ok: boolean; error?: string}>('open_containing_folder', {fullPath}),
        renamePhotoFile: (fullPath: string, newStem: string) =>
          invoke<RenameFileResult>('rename_photo_file', {fullPath, newStem}),
      };
    }
    return cachedTauriBridge;
  }

  if (window.focalMatchDesktop?.isDesktop) {
    return window.focalMatchDesktop;
  }

  return null;
}
