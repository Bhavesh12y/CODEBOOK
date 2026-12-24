const { app, BrowserWindow, dialog, Menu, shell } = require('electron');
const { spawn, spawnSync } = require('child_process');
const crypto = require('crypto');
const http = require('http');
const net = require('net');
const path = require('path');
const fs = require('fs');
const { initUpdater } = require('./updater.cjs');
const { initSecrets } = require('./secrets.cjs');

// A fresh secret per launch: the backend rejects every API call (HTTP and
// WebSocket) that does not carry it, so web pages cannot reach the local
// code-execution API.
const authToken = crypto.randomBytes(32).toString('hex');

let backendPort = Number(process.env.CODEBOOK_BACKEND_PORT || 0);
let apiBaseUrl = '';
let backendProcess = null;
let quitting = false;
let restartCount = 0;
let mainWindow = null;
const MAX_RESTARTS = 3;

function releasesUrl() {
  try {
    const pkg = JSON.parse(fs.readFileSync(appPath('package.json'), 'utf8'));
    const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository && pkg.repository.url;
    const match = repo && repo.match(/github\.com[/:]([^/]+\/[^/.]+)/);
    return match ? `https://github.com/${match[1]}/releases/latest` : '';
  } catch (_) {
    return '';
  }
}

function resourcePath(...segments) {
  return app.isPackaged ? path.join(process.resourcesPath, ...segments) : path.join(__dirname, '..', ...segments);
}

function appPath(...segments) {
  return app.isPackaged ? path.join(app.getAppPath(), ...segments) : path.join(__dirname, '..', ...segments);
}

function frontendIndexPath() {
  const candidates = [appPath('dist', 'index.html')];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error(`Frontend build not found. Run "npm run build" first. Checked: ${candidates.join(', ')}`);
  }
  return found;
}

function backendCommand() {
  if (app.isPackaged) {
    const exeName = process.platform === 'win32' ? 'codebook-backend.exe' : 'codebook-backend';
    const bundledExe = resourcePath('backend', exeName);
    if (fs.existsSync(bundledExe)) {
      if (process.platform !== 'win32') {
        try {
          fs.chmodSync(bundledExe, 0o755);
        } catch (_) {
          // read-only image (e.g. mounted dmg): already executable
        }
      }
      return { command: bundledExe, args: [] };
    }
  }

  const venvPython =
    process.platform === 'win32'
      ? path.join(__dirname, '..', '.venv', 'Scripts', 'python.exe')
      : path.join(__dirname, '..', '.venv', 'bin', 'python');
  const python = fs.existsSync(venvPython) ? venvPython : process.platform === 'win32' ? 'python' : 'python3';
  return { command: python, args: [path.join(__dirname, '..', 'backend', 'serve.py')] };
}

function findAvailablePort(preferredPort) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', (error) => {
      if (preferredPort && error.code === 'EADDRINUSE') {
        findAvailablePort(0).then(resolve, reject);
        return;
      }
      reject(error);
    });
    server.listen(preferredPort || 0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : preferredPort;
      server.close(() => resolve(port));
    });
  });
}

function waitForBackend(timeoutMs = 45000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const request = http.get(`${apiBaseUrl}/health`, (response) => {
        response.resume();
        if (response.statusCode === 200) {
          resolve();
          return;
        }
        retry();
      });
      request.on('error', retry);
      request.setTimeout(1000, () => {
        request.destroy();
        retry();
      });
    };
    const retry = () => {
      if (backendProcess && backendProcess.exitCode !== null) {
        reject(new Error(`CodeBook backend exited during startup (code ${backendProcess.exitCode}). See ${logFilePath()}`));
        return;
      }
      if (Date.now() - started > timeoutMs) {
        reject(new Error(`CodeBook backend did not start in time. See ${logFilePath()}`));
        return;
      }
      setTimeout(attempt, 300);
    };
    attempt();
  });
}

function logFilePath() {
  return path.join(app.getPath('userData'), 'logs', 'backend.log');
}

function openLogStream() {
  const file = logFilePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    // Keep the log from growing forever: rotate once it passes 5 MB.
    if (fs.existsSync(file) && fs.statSync(file).size > 5 * 1024 * 1024) {
      fs.renameSync(file, `${file}.1`);
    }
  } catch (_) {
    // ignore rotation errors
  }
  return fs.createWriteStream(file, { flags: 'a' });
}

function startBackend() {
  const { command, args } = backendCommand();
  const env = {
    ...process.env,
    BACKEND_PORT: String(backendPort),
    CODEBOOK_BACKEND_PORT: String(backendPort),
    CODEBOOK_AUTH_TOKEN: authToken,
    WORKSPACE_DIR: app.getPath('userData'),
  };
  const examplesDir = resourcePath('examples');
  if (fs.existsSync(examplesDir)) {
    env.CODEBOOK_EXAMPLES_DIR = examplesDir;
  }
  // Offline official docs (cppreference + Python), built by tools/docs/build_reference.py.
  const docsPack = app.isPackaged ? resourcePath('docs', 'reference.sqlite') : path.join(__dirname, '..', 'docs-data', 'reference.sqlite');
  if (fs.existsSync(docsPack)) {
    env.CODEBOOK_REFERENCE_DB = docsPack;
  }

  const child = spawn(command, args, {
    env,
    windowsHide: true,
    // Own process group on POSIX so the whole tree can be killed on quit.
    detached: process.platform !== 'win32',
    stdio: app.isPackaged ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
  if (app.isPackaged) {
    const log = openLogStream();
    log.write(`\n=== backend start ${new Date().toISOString()} port=${backendPort} ===\n`);
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
  }
  child.on('exit', (code, signal) => {
    if (backendProcess === child) {
      backendProcess = null;
    }
    if (quitting) return;
    if (restartCount < MAX_RESTARTS) {
      restartCount += 1;
      startBackend();
      return;
    }
    dialog.showErrorBox(
      'CodeBook backend stopped',
      `The execution backend exited (code ${code ?? signal}) and could not be restarted.\nLog: ${logFilePath()}`,
    );
  });
  backendProcess = child;
}

function stopBackend() {
  const child = backendProcess;
  backendProcess = null;
  if (!child || child.exitCode !== null) return;
  try {
    if (process.platform === 'win32') {
      // PyInstaller onefile runs a bootloader + child; kill the whole tree.
      spawnSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { windowsHide: true });
    } else {
      process.kill(-child.pid, 'SIGTERM');
    }
  } catch (_) {
    try {
      child.kill();
    } catch (_) {
      // already gone
    }
  }
}

async function createWindow() {
  backendPort = await findAvailablePort(backendPort || 8765);
  apiBaseUrl = `http://127.0.0.1:${backendPort}/api`;
  // Read by preload.cjs (renderer processes inherit this environment).
  process.env.CODEBOOK_API_BASE_URL = apiBaseUrl;
  process.env.CODEBOOK_AUTH_TOKEN = authToken;
  process.env.CODEBOOK_APP_VERSION = app.getVersion();
  startBackend();
  await waitForBackend();
  restartCount = 0;

  Menu.setApplicationMenu(null);
  const isMac = process.platform === 'darwin';

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 980,
    minHeight: 680,
    title: 'CodeBook',
    backgroundColor: '#0b0d10',
    autoHideMenuBar: true,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    ...(isMac
      ? { trafficLightPosition: { x: 16, y: 16 } }
      : { titleBarOverlay: { color: '#00000000', symbolColor: '#94a3b8', height: 48 } }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.removeMenu();
  // Links from markdown cells / AI answers open in the real browser, never
  // inside the privileged app window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://') && !url.startsWith('http://127.0.0.1:5173')) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  if (process.env.CODEBOOK_ELECTRON_DEV === '1') {
    await mainWindow.loadURL('http://127.0.0.1:5173/');
  } else {
    await mainWindow.loadFile(frontendIndexPath());
  }
}

let updaterStarted = false;
function startUpdater() {
  if (updaterStarted) return;
  updaterStarted = true;
  initUpdater({ getWindow: () => mainWindow, releasesUrl: releasesUrl() });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    initSecrets();
    createWindow().then(startUpdater).catch((error) => {
      dialog.showErrorBox('CodeBook failed to start', error.message);
      quitting = true;
      stopBackend();
      app.quit();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  quitting = true;
  stopBackend();
});
