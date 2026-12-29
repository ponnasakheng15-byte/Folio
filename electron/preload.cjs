'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('folioDesktop', {
  isDesktop: true,
  platform: process.platform,
  saveMarkdown: (filename, content) =>
    ipcRenderer.invoke('folio:save-markdown', { filename, content }),
  setTitleBarTheme: (color, symbolColor) =>
    ipcRenderer.send('set-title-bar-theme', { color, symbolColor }),
  onShortcut: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, action) => callback(action);
    ipcRenderer.on('folio:shortcut', listener);
    return () => ipcRenderer.removeListener('folio:shortcut', listener);
  },
  saveVaultFile: (storageKey, originalName, data) =>
    ipcRenderer.invoke('folio:save-vault-file', { storageKey, originalName, data }),
  readVaultFile: (storageKey) =>
    ipcRenderer.invoke('folio:read-vault-file', storageKey),
  deleteVaultFile: (storageKey) =>
    ipcRenderer.invoke('folio:delete-vault-file', storageKey),
  openVaultFileExternal: (storageKey) =>
    ipcRenderer.invoke('folio:open-vault-file-external', storageKey),
  setHardwareAcceleration: (enabled) =>
    ipcRenderer.send('folio:set-hardware-acceleration', Boolean(enabled)),
});
