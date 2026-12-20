'use strict';
// Developer-only: starts the real main process, clicks the social buttons and logs what would open.
const electron = require('electron');
electron.shell.openExternal = async (u) => console.log('OPEN', u);
process.env.CREATOR_LAUNCHER_HOME = '/tmp/cl-links-home';
require('../src/main/main.js');
electron.app.whenReady().then(() => setTimeout(async () => {
  const win = electron.BrowserWindow.getAllWindows()[0];
  for (const id of ['btn-discord', 'btn-yt', 'btn-tt']) {
    await win.webContents.executeJavaScript(`document.getElementById('${id}').click()`);
    await new Promise((r) => setTimeout(r, 800));
  }
  electron.app.exit(0);
}, 5000));
