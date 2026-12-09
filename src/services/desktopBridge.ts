import type {DesktopWalkResult, FocalMatchDesktopBridge} from '../types/face';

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
        walkDirectory: (rootPath: string) =>
          invoke<DesktopWalkResult>('walk_directory', {rootPath}),
        readFileWithHash: async (fullPath: string) => {
          const raw = await invoke<ArrayBuffer | Uint8Array | number[]>(
            'read_file_with_hash',
            {fullPath}
          );
          const payload =
            raw instanceof Uint8Array
              ? raw
              : raw instanceof ArrayBuffer
                ? new Uint8Array(raw)
                : new Uint8Array(raw);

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
      };
    }
    return cachedTauriBridge;
  }

  if (window.focalMatchDesktop?.isDesktop) {
    return window.focalMatchDesktop;
  }

  return null;
}
