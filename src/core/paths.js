'use strict';
// Where the launcher keeps game files. Separate from the official .minecraft folder.
const path = require('path');
const os = require('os');

function rootDir() {
  if (process.env.CREATOR_LAUNCHER_HOME) return process.env.CREATOR_LAUNCHER_HOME;
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, '.creatorlauncher');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'CreatorLauncher');
  }
  return path.join(os.homedir(), '.creatorlauncher');
}

function dirs(root = rootDir()) {
  return {
    root,
    versions: path.join(root, 'versions'),
    libraries: path.join(root, 'libraries'),
    assets: path.join(root, 'assets'),
    runtime: path.join(root, 'runtime'),
    instances: path.join(root, 'instances'),
    natives: path.join(root, 'natives'),
    logs: path.join(root, 'launcher-logs'),
  };
}

module.exports = { rootDir, dirs };
