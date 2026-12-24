// API keys kept out of localStorage: encrypted with the OS credential store
// (DPAPI on Windows, Keychain on macOS, libsecret/kwallet on Linux) through
// Electron's safeStorage, and written to <userData>/secrets.json.

const { app, clipboard, ipcMain, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');

const ALLOWED = new Set(['groqApiKey', 'geminiApiKey']);
const MAX_SECRET_LENGTH = 512;

function secretsFile() {
  return path.join(app.getPath('userData'), 'secrets.json');
}

function readAll() {
  try {
    const data = JSON.parse(fs.readFileSync(secretsFile(), 'utf8'));
    return data && typeof data === 'object' ? data : {};
  } catch (_) {
    return {};
  }
}

function writeAll(data) {
  const file = secretsFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(data), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(temp, file);
}

function available() {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch (_) {
    return false;
  }
}

/** How strong the storage is: 'os' (real credential store) or 'basic'
 * (Linux without a keyring: obfuscated only). */
function backend() {
  if (!available()) return 'none';
  if (process.platform === 'linux' && typeof safeStorage.getSelectedStorageBackend === 'function') {
    const selected = safeStorage.getSelectedStorageBackend();
    if (selected === 'basic_text' || selected === 'unknown') return 'basic';
  }
  return 'os';
}

function initSecrets() {
  ipcMain.handle('codebook:secrets-status', () => ({ available: available(), backend: backend() }));

  ipcMain.handle('codebook:secret-get', (_event, name) => {
    if (!ALLOWED.has(name) || !available()) return null;
    const stored = readAll()[name];
    if (typeof stored !== 'string' || !stored) return '';
    try {
      return safeStorage.decryptString(Buffer.from(stored, 'base64'));
    } catch (_) {
      return ''; // encrypted by another user/machine: treat as missing
    }
  });

  ipcMain.handle('codebook:secret-set', (_event, name, value) => {
    if (!ALLOWED.has(name) || !available()) return false;
    const text = typeof value === 'string' ? value.trim() : '';
    if (text.length > MAX_SECRET_LENGTH) return false;
    const data = readAll();
    if (text) {
      data[name] = safeStorage.encryptString(text).toString('base64');
    } else {
      delete data[name];
    }
    writeAll(data);
    return true;
  });

  // Read on an explicit "Paste" click in the AI setup dialog.
  ipcMain.handle('codebook:read-clipboard', () => {
    const text = clipboard.readText();
    return typeof text === 'string' ? text.slice(0, 2048) : '';
  });
}

module.exports = { initSecrets };
