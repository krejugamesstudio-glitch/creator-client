'use strict';
// Developer-only: starts the real main process and screenshots the first window.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
app.on('browser-window-created', (e, win) => {
  win.webContents.on('console-message', (ev) => console.log('[page]', ev.message || ''));
  setTimeout(async () => {
    await win.webContents.executeJavaScript("document.getElementById('btn-login').click()");
    setTimeout(async () => {
      fs.writeFileSync(path.join(__dirname, 'tmp', 'real-login.png'), (await win.webContents.capturePage()).toPNG());
      console.log('versions via IPC:', await win.webContents.executeJavaScript('window.launcher.listVersions().then(r => r.versions.filter(v => v.curated).map(v => v.id).join(" "))'));
      app.quit();
    }, 1500);
  }, 2500);
});
require('../src/main/main.js');
