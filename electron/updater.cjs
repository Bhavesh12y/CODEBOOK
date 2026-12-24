// Auto-update via electron-updater and GitHub Releases.
//
// Windows (NSIS) and Linux (AppImage): the update downloads in the background
// and the user is asked to restart; if they choose "Later" it installs when
// the app quits.  macOS builds are not code-signed, and Squirrel.Mac refuses
// unsigned updates, so there the app only announces the new version and
// opens the release page.

const { app, dialog, ipcMain, shell } = require('electron');

const STATUS_CHANNEL = 'codebook:update-status';
const FIRST_CHECK_DELAY_MS = 10 * 1000;
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

let autoUpdater = null;
let getWindow = () => null;
let status = { state: 'idle' };
let readyPrompted = false;
let availableNotified = null;
let checkInFlight = null;
let releasesUrl = '';

function manualInstallOnly() {
  return process.platform === 'darwin';
}

function unsupportedReason() {
  if (!app.isPackaged) return 'Updates are checked only in the installed app.';
  if (process.env.CODEBOOK_DISABLE_UPDATES === '1') return 'Updates are turned off (CODEBOOK_DISABLE_UPDATES=1).';
  if (!autoUpdater) return 'The updater is not included in this build.';
  if (process.platform === 'linux' && !process.env.APPIMAGE) {
    return 'Only the AppImage build updates itself; update this install with your package manager.';
  }
  return null;
}

function publish(next) {
  status = { ...next };
  const window = getWindow();
  if (window && !window.isDestroyed()) {
    window.webContents.send(STATUS_CHANNEL, status);
  }
}

function errorMessage(error) {
  const text = (error && (error.message || String(error))) || 'unknown error';
  // GitHub answers 404 for private repositories and missing releases.
  if (/404|HttpError: 404/.test(text)) return 'No published release was found.';
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|net::ERR_/.test(text)) return 'You appear to be offline.';
  return text.split('\n')[0].slice(0, 200);
}

async function promptRestart(version) {
  if (readyPrompted) return;
  readyPrompted = true;
  const window = getWindow();
  const { response } = await dialog.showMessageBox(window && !window.isDestroyed() ? window : undefined, {
    type: 'info',
    buttons: ['Restart now', 'Later'],
    defaultId: 0,
    cancelId: 1,
    title: 'Update ready',
    message: `CodeBook ${version || ''} is ready to install.`.replace('  ', ' '),
    detail: 'Restart now to finish updating. Save your work first. If you choose Later, the update installs when you quit CodeBook.',
  });
  if (response === 0) {
    // before-quit stops the backend, so the installer can replace it.
    setImmediate(() => autoUpdater.quitAndInstall(false, true));
  }
}

async function announceManualUpdate(version) {
  if (availableNotified === version) return;
  availableNotified = version;
  const window = getWindow();
  const { response } = await dialog.showMessageBox(window && !window.isDestroyed() ? window : undefined, {
    type: 'info',
    buttons: ['Download', 'Later'],
    defaultId: 0,
    cancelId: 1,
    title: 'Update available',
    message: `CodeBook ${version} is available.`,
    detail: 'Download the new version and replace the app in your Applications folder.',
  });
  if (response === 0 && releasesUrl) shell.openExternal(releasesUrl);
}

function wireEvents() {
  autoUpdater.on('checking-for-update', () => publish({ state: 'checking' }));
  autoUpdater.on('update-not-available', (info) => publish({ state: 'none', version: info && info.version }));
  autoUpdater.on('update-available', (info) => {
    const version = info && info.version;
    publish({ state: manualInstallOnly() ? 'available' : 'downloading', version, percent: 0 });
    if (manualInstallOnly()) void announceManualUpdate(version);
  });
  autoUpdater.on('download-progress', (progress) => {
    publish({ state: 'downloading', version: status.version, percent: progress && progress.percent });
  });
  autoUpdater.on('update-downloaded', (info) => {
    const version = info && info.version;
    publish({ state: 'ready', version });
    void promptRestart(version);
  });
  autoUpdater.on('error', (error) => publish({ state: 'error', message: errorMessage(error) }));
}

async function check() {
  const reason = unsupportedReason();
  if (reason) {
    publish({ state: 'unsupported', message: reason });
    return status;
  }
  if (status.state === 'ready') return status;
  if (!checkInFlight) {
    checkInFlight = autoUpdater
      .checkForUpdates()
      .catch((error) => publish({ state: 'error', message: errorMessage(error) }))
      .finally(() => {
        checkInFlight = null;
      });
  }
  await checkInFlight;
  return status;
}

function initUpdater(options) {
  getWindow = options.getWindow;
  releasesUrl = options.releasesUrl || '';
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch (_) {
    autoUpdater = null;
  }

  ipcMain.handle('codebook:check-for-updates', () => check());
  ipcMain.handle('codebook:update-status', () => status);
  ipcMain.handle('codebook:open-external', (_event, url) => {
    if (typeof url === 'string' && /^https:\/\//i.test(url)) return shell.openExternal(url);
    return undefined;
  });

  if (unsupportedReason()) {
    status = { state: 'unsupported', message: unsupportedReason() };
    return;
  }

  autoUpdater.autoDownload = !manualInstallOnly();
  autoUpdater.autoInstallOnAppQuit = !manualInstallOnly();
  autoUpdater.allowPrerelease = false;
  wireEvents();

  setTimeout(() => void check(), FIRST_CHECK_DELAY_MS);
  setInterval(() => void check(), CHECK_INTERVAL_MS).unref();
}

module.exports = { initUpdater };
