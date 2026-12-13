'use strict';
/*
 * BloxIt Studio — Electron main process.
 *
 * Loads the shared web app (index.html) with ?mode=studio, which skips the
 * start screen and opens the creator Studio directly (see js/main.js).
 * When packaged, this file lives at apps/studio/main.js inside app.asar and
 * index.html at the asar root, so ../.. from here is the asar root.
 * Unpackaged (dev, from the repo) ../.. is the repo root — the same relative
 * path works both ways.
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');

let mainWindow = null;

function createWindow() {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    return mainWindow;
  }

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 650,
    title: 'BloxIt Studio',
    autoHideMenuBar: true,
    show: false,
    backgroundColor: '#0d1117',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.once('ready-to-show', function () {
    if (mainWindow) mainWindow.show();
  });
  mainWindow.on('closed', function () {
    mainWindow = null;
  });

  mainWindow.loadFile(path.join(__dirname, '..', '..', 'index.html'), {
    query: { mode: 'studio' },
  });

  return mainWindow;
}

// Single instance: a second launch just focuses the existing window.
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', function () {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  // Hardware acceleration stays ON (default) — BloxIt renders with WebGL.
  app.whenReady().then(createWindow);

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on('window-all-closed', function () {
    if (process.platform !== 'darwin') app.quit();
  });
}
