const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('focalMatchDesktop', {
  isElectron: true,
  platform: process.platform,
  selectFolder: () => ipcRenderer.invoke('focal:select-folder'),
  walkDirectory: (rootPath) => ipcRenderer.invoke('focal:walk-directory', rootPath),
  readFileWithHash: (fullPath) => ipcRenderer.invoke('focal:read-file-with-hash', fullPath),
  openOriginalPhoto: (fullPath) => ipcRenderer.invoke('focal:open-photo', fullPath),
  openContainingFolder: (fullPath) => ipcRenderer.invoke('focal:open-folder', fullPath),
});
