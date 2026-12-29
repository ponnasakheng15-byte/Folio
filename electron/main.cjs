'use strict';

const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const APP_TITLE = 'Folio';
const BG_COLOR = '#09090b';
const WINDOW_STATE_FILE = 'window-state.json';
const APP_PREFS_FILE = 'app-prefs.json';

function getAppPrefsPath() {
  return path.join(app.getPath('userData'), APP_PREFS_FILE);
}

function loadAppPrefs() {
  try {
    const raw = fs.readFileSync(getAppPrefsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      hardwareAcceleration: typeof parsed.hardwareAcceleration === 'boolean' ? parsed.hardwareAcceleration : true,
    };
  } catch {
    return { hardwareAcceleration: true };
  }
}

function saveAppPrefs(prefs) {
  try {
    fs.writeFileSync(getAppPrefsPath(), JSON.stringify(prefs, null, 2), 'utf8');
  } catch {
    // Ignore non-fatal write errors
  }
}

// Apply saved hardware acceleration preference BEFORE Electron creates GPU process
if (!loadAppPrefs().hardwareAcceleration) {
  app.disableHardwareAcceleration();
}

let mainWindow = null;

function getWindowStatePath() {
  return path.join(app.getPath('userData'), WINDOW_STATE_FILE);
}

function loadWindowState() {
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number' &&
      parsed.width >= 600 &&
      parsed.height >= 420
    ) {
      return parsed;
    }
  } catch {
    // Use defaults when no saved state exists
  }
  return { width: 1360, height: 860, isMaximized: false };
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const bounds = win.getBounds();
    const state = {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized: win.isMaximized(),
    };
    fs.writeFileSync(getWindowStatePath(), JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // Ignore non-fatal write errors
  }
}

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'mailto:'
    );
  } catch {
    return false;
  }
}

function sanitizeMdFilename(input) {
  const base = path.basename(String(input || 'note.md')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '-');
  const trimmed = base.trim().replace(/\.+$/, '');
  if (!trimmed) return 'note.md';
  return trimmed.toLowerCase().endsWith('.md') ? trimmed : `${trimmed}.md`;
}

function sendShortcut(action) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('folio:shortcut', action);
}

function isValidHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

function buildAppMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'New Note',
          accelerator: 'CmdOrCtrl+N',
          click: () => sendShortcut('new-note'),
        },
        {
          label: 'New Tab',
          accelerator: 'CmdOrCtrl+T',
          click: () => sendShortcut('new-tab'),
        },
        {
          label: 'Close Tab',
          accelerator: 'CmdOrCtrl+W',
          click: () => sendShortcut('close-tab'),
        },
        { type: 'separator' },
        {
          label: 'Quick Open / Search',
          accelerator: 'CmdOrCtrl+P',
          click: () => sendShortcut('quick-search'),
        },
        {
          label: 'Open Note Search',
          accelerator: 'CmdOrCtrl+O',
          click: () => sendShortcut('quick-search'),
        },
        {
          label: 'Save Now',
          accelerator: 'CmdOrCtrl+S',
          click: () => sendShortcut('save'),
        },
        { type: 'separator' },
        {
          label: 'Settings',
          accelerator: 'CmdOrCtrl+,',
          click: () => sendShortcut('settings'),
        },
        { type: 'separator' },
        {
          label: isMac ? 'Close Window' : 'Exit',
          role: isMac ? 'close' : 'quit',
        },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Cycle Editor Mode',
          accelerator: 'CmdOrCtrl+E',
          click: () => sendShortcut('cycle-mode'),
        },
        {
          label: 'Toggle Graph View',
          accelerator: 'CmdOrCtrl+G',
          click: () => sendShortcut('graph'),
        },
        {
          label: 'Open Calendar',
          accelerator: 'CmdOrCtrl+Shift+C',
          click: () => sendShortcut('calendar'),
        },
        {
          label: 'Toggle File Explorer',
          accelerator: 'CmdOrCtrl+\\',
          click: () => sendShortcut('toggle-sidebar'),
        },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }]),
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'close' }],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow() {
  const state = loadWindowState();
  const publicIconPath = path.join(__dirname, '..', 'public', 'icon.png');
  const buildIconPath = path.join(__dirname, '..', 'build', 'icon.png');
  const iconPath = fs.existsSync(publicIconPath) ? publicIconPath : buildIconPath;
  const isMac = process.platform === 'darwin';

  mainWindow = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: typeof state.x === 'number' ? state.x : undefined,
    y: typeof state.y === 'number' ? state.y : undefined,
    minWidth: 640,
    minHeight: 460,
    title: APP_TITLE,
    backgroundColor: BG_COLOR,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: isMac
      ? true
      : {
          color: '#0d0d0f',
          symbolColor: '#fafafa',
          height: 48,
        },
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      spellcheck: true,
    },
  });

  // Enable English spellchecking by default in Chromium session
  try {
    mainWindow.webContents.session.setSpellCheckerLanguages(['en-US']);
  } catch {
    // Non-fatal if OS spellchecker dictionary unavailable
  }

  // Native right-click context menu with spelling suggestions & Add to Dictionary
  mainWindow.webContents.on('context-menu', (_event, params) => {
    const template = [];

    if (params.misspelledWord) {
      if (params.dictionarySuggestions && params.dictionarySuggestions.length > 0) {
        for (const suggestion of params.dictionarySuggestions.slice(0, 6)) {
          template.push({
            label: suggestion,
            click: () => mainWindow && mainWindow.webContents.replaceMisspelling(suggestion),
          });
        }
      } else {
        template.push({ label: 'No spelling suggestions', enabled: false });
      }
      template.push({ type: 'separator' });
      template.push({
        label: `Add "${params.misspelledWord}" to Dictionary`,
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord);
          }
        },
      });
      template.push({ type: 'separator' });
    }

    if (params.isEditable) {
      template.push(
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { type: 'separator' },
        { role: 'selectAll' }
      );
    } else if (params.selectionText) {
      template.push({ role: 'copy' });
    }

    if (template.length > 0 && mainWindow && !mainWindow.isDestroyed()) {
      Menu.buildFromTemplate(template).popup({ window: mainWindow });
    }
  });

  if (state.isMaximized) {
    mainWindow.maximize();
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('close', () => {
    saveWindowState(mainWindow);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Open external links safely in the user's default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Prevent navigating the Electron shell away from the bundled app
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL;
    if (devUrl && targetUrl.startsWith(devUrl)) return;
    if (targetUrl.startsWith('file://')) return;
    event.preventDefault();
    if (isSafeExternalUrl(targetUrl)) {
      void shell.openExternal(targetUrl);
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

ipcMain.on('set-title-bar-theme', (_event, payload) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (typeof mainWindow.setTitleBarOverlay !== 'function') return;
  if (!payload || typeof payload !== 'object') return;
  const color = isValidHexColor(payload.color) ? payload.color : '#1b1b1e';
  const symbolColor = isValidHexColor(payload.symbolColor) ? payload.symbolColor : '#dcddde';
  try {
    mainWindow.setTitleBarOverlay({ color, symbolColor, height: 48 });
  } catch {
    // Ignore on platforms where dynamic overlay isn't supported
  }
});

ipcMain.on('folio:set-hardware-acceleration', (_event, enabled) => {
  saveAppPrefs({ hardwareAcceleration: Boolean(enabled) });
});

ipcMain.handle('folio:save-markdown', async (_event, payload) => {
  if (!payload || typeof payload !== 'object') {
    return { saved: false, cancelled: true };
  }
  const safeName = sanitizeMdFilename(payload.filename);
  const content = typeof payload.content === 'string' ? payload.content : '';
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { saved: false, cancelled: true };
  }

  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export Markdown Note',
    defaultPath: path.join(app.getPath('documents'), safeName),
    filters: [
      { name: 'Markdown Files', extensions: ['md'] },
      { name: 'Text Files', extensions: ['txt'] },
    ],
  });

  if (result.canceled || !result.filePath) {
    return { saved: false, cancelled: true };
  }

  fs.writeFileSync(result.filePath, content, 'utf8');
  return { saved: true, cancelled: false, filename: path.basename(result.filePath) };
});

function getVaultFilesDir() {
  const dir = path.join(app.getPath('userData'), 'vault-files');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function safeVaultFilePath(storageKey) {
  const safe = path.basename(String(storageKey || '')).replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!safe || safe === '.' || safe === '..') return null;
  const dir = getVaultFilesDir();
  const full = path.resolve(dir, safe);
  if (!full.startsWith(path.resolve(dir) + path.sep)) return null;
  return full;
}

ipcMain.handle('folio:save-vault-file', async (_event, payload) => {
  if (!payload || typeof payload !== 'object') return false;
  const filePath = safeVaultFilePath(payload.storageKey);
  if (!filePath || !payload.data) return false;
  try {
    const buf = Buffer.from(payload.data);
    fs.writeFileSync(filePath, buf);
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('folio:read-vault-file', async (_event, storageKey) => {
  const filePath = safeVaultFilePath(storageKey);
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const buf = fs.readFileSync(filePath);
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  } catch {
    return null;
  }
});

ipcMain.handle('folio:delete-vault-file', async (_event, storageKey) => {
  const filePath = safeVaultFilePath(storageKey);
  if (!filePath || !fs.existsSync(filePath)) return false;
  try {
    fs.unlinkSync(filePath);
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('folio:open-vault-file-external', async (_event, storageKey) => {
  const filePath = safeVaultFilePath(storageKey);
  if (!filePath || !fs.existsSync(filePath)) return false;
  try {
    const err = await shell.openPath(filePath);
    return err === '';
  } catch {
    return false;
  }
});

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
    buildAppMenu();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
