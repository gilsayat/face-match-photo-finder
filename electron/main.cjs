const {app, BrowserWindow, dialog, ipcMain, shell} = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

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

// Tracks only user-selected root folders so IPC stays strictly scoped & read-only
const authorizedRoots = new Set();

function isPathAuthorized(targetPath) {
  if (typeof targetPath !== 'string' || targetPath.length === 0) return false;
  const resolved = path.resolve(targetPath);
  for (const root of authorizedRoots) {
    const rel = path.relative(root, resolved);
    if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) {
      return true;
    }
  }
  return false;
}

function getExtension(filename) {
  const idx = filename.lastIndexOf('.');
  return idx === -1 ? '' : filename.slice(idx + 1).toLowerCase();
}

function registerIpcHandlers() {
  ipcMain.handle('focal:select-folder', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      title: 'Select Target Photo Folder',
    });
    if (result.canceled || !result.filePaths.length) {
      return null;
    }
    const rootPath = path.resolve(result.filePaths[0]);
    authorizedRoots.add(rootPath);
    return {
      rootPath,
      rootName: path.basename(rootPath) || rootPath,
    };
  });

  ipcMain.handle('focal:walk-directory', async (_event, rootPath) => {
    if (!isPathAuthorized(rootPath)) {
      throw new Error('Unauthorized folder path');
    }

    const resolvedRoot = path.resolve(rootPath);
    const rootName = path.basename(resolvedRoot) || resolvedRoot;
    const files = [];
    const issues = [];
    const visitedFolders = new Set([resolvedRoot]);

    async function walk(currentDir, relPrefix) {
      let entries;
      try {
        entries = await fs.promises.readdir(currentDir, {withFileTypes: true});
      } catch (err) {
        const code = err && err.code ? err.code : 'ERROR';
        issues.push({
          kind: code === 'EACCES' || code === 'EPERM' ? 'permission' : 'error',
          path: currentDir,
          folderPath: currentDir,
          reason:
            code === 'EACCES' || code === 'EPERM'
              ? 'Permission denied — folder could not be read'
              : `Could not open folder (${code})`,
        });
        return;
      }

      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.name === 'Thumbs.db') continue;
        const fullPath = path.join(currentDir, entry.name);
        const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;

        if (entry.isDirectory()) {
          visitedFolders.add(fullPath);
          await walk(fullPath, relPath);
        } else if (entry.isFile()) {
          const ext = getExtension(entry.name);
          if (SUPPORTED_EXTENSIONS.has(ext)) {
            try {
              const stat = await fs.promises.stat(fullPath);
              files.push({
                name: entry.name,
                fullPath,
                relativePath: `${rootName}/${relPath}`,
                folderPath: currentDir,
                size: stat.size,
                lastModified: stat.mtimeMs,
              });
            } catch (err) {
              const code = err && err.code ? err.code : 'ERROR';
              issues.push({
                kind: code === 'EACCES' || code === 'EPERM' ? 'permission' : 'unreadable',
                path: fullPath,
                folderPath: currentDir,
                reason: `Unable to read file metadata (${code})`,
              });
            }
          } else if (KNOWN_UNSUPPORTED_MEDIA.has(ext)) {
            issues.push({
              kind: 'unsupported',
              path: fullPath,
              folderPath: currentDir,
              reason:
                ext === 'heic' || ext === 'heif'
                  ? 'HEIC/HEIF skipped by configuration'
                  : `Unsupported format (.${ext})`,
            });
          }
        }
      }
    }

    await walk(resolvedRoot, '');

    return {
      rootPath: resolvedRoot,
      rootName,
      folderCount: visitedFolders.size,
      files,
      issues,
    };
  });

  ipcMain.handle('focal:read-file-with-hash', async (_event, fullPath) => {
    if (!isPathAuthorized(fullPath)) {
      throw new Error('Unauthorized file path');
    }
    const buffer = await fs.promises.readFile(fullPath);
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    return {
      bytes: new Uint8Array(buffer),
      sha256,
    };
  });

  ipcMain.handle('focal:open-photo', async (_event, fullPath) => {
    if (!isPathAuthorized(fullPath)) {
      return {ok: false, error: 'Unauthorized path'};
    }
    const errMsg = await shell.openPath(fullPath);
    return errMsg ? {ok: false, error: errMsg} : {ok: true};
  });

  ipcMain.handle('focal:open-folder', async (_event, fullPath) => {
    if (!isPathAuthorized(fullPath)) {
      return {ok: false, error: 'Unauthorized path'};
    }
    shell.showItemInFolder(fullPath);
    return {ok: true};
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1220,
    height: 780,
    minWidth: 880,
    minHeight: 600,
    backgroundColor: '#0B0C0E',
    autoHideMenuBar: true,
    title: 'PhotoLab Focal Match v1.0',
    icon: path.join(__dirname, '..', 'dist', 'pwa-512x512.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.ELECTRON_START_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
