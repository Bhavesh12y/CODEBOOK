const { contextBridge, ipcRenderer } = require('electron');

// Sandboxed preload: only `process.env`/`process.platform` and the electron
// renderer modules are available.  main.cjs sets these variables before the
// window is created, so the renderer process inherits them.
const bridgeApi = Object.freeze({
  apiBaseUrl: process.env.CODEBOOK_API_BASE_URL || 'http://127.0.0.1:8765/api',
  authToken: process.env.CODEBOOK_AUTH_TOKEN || '',
  version: process.env.CODEBOOK_APP_VERSION || '',
  desktop: true,
  platform: process.platform,
  checkForUpdates: () => ipcRenderer.invoke('codebook:check-for-updates'),
  onUpdateStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('codebook:update-status', listener);
    ipcRenderer.invoke('codebook:update-status').then(callback, () => undefined);
    return () => ipcRenderer.removeListener('codebook:update-status', listener);
  },
  openExternal: (url) => ipcRenderer.invoke('codebook:open-external', url),
  readClipboard: () => ipcRenderer.invoke('codebook:read-clipboard'),
  secrets: Object.freeze({
    status: () => ipcRenderer.invoke('codebook:secrets-status'),
    get: (name) => ipcRenderer.invoke('codebook:secret-get', name),
    set: (name, value) => ipcRenderer.invoke('codebook:secret-set', name, value),
  }),
});

contextBridge.exposeInMainWorld('codebook', bridgeApi);
// Legacy name kept for older frontend builds.
contextBridge.exposeInMainWorld('cppbook', bridgeApi);
