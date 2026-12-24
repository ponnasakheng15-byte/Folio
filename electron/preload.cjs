'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('folioDesktop', {
  isDesktop: true,
  platform: process.platform,
  saveMarkdown: (filename, content) =>
    ipcRenderer.invoke('folio:save-markdown', { filename, content }),
});
