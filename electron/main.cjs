'use strict';

const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const APP_TITLE = 'Folio';
const BG_COLOR = '#1e1e1e';
const WINDOW_STATE_FILE = 'window-state.json';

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

function sendShortcutAction(channel, key, shift = false) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const wc = mainWindow.webContents;
  if (channel === 'keydown') {
    wc.focus();
    wc.sendInputEvent({
      type: 'keyDown',
      keyCode: key,
      modifiers: [process.platform === 'darwin' ? 'meta' : 'control', ...(shift ? ['shift'] : [])],
    });
    wc.sendInputEvent({
      type: 'keyUp',
      keyCode: key,
      modifiers: [process.platform === 'darwin' ? 'meta' : 'control', ...(shift ? ['shift'] : [])],
    });
  }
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
          click: () => sendShortcutAction('keydown', 'n'),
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
          click: () => sendShortcutAction('keydown', 'e'),
        },
        {
          label: 'Toggle Graph View',
          accelerator: 'CmdOrCtrl+G',
          click: () => sendShortcutAction('keydown', 'g'),
        },
        {
          label: 'Toggle File Explorer',
          accelerator: 'CmdOrCtrl+\\',
          click: () => sendShortcutAction('keydown', '\\'),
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
  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');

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
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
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
