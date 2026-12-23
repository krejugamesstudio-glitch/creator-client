'use strict';
// Electron main process: window, sign-in, settings and starting the game.
const { app, BrowserWindow, ipcMain, safeStorage, shell, session, globalShortcut, Notification, desktopCapturer, clipboard } = require('electron');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const path = require('path');

const { dirs: makeDirs } = require('../core/paths');
const { listReleases, resolveVersion, compareVersions } = require('../core/versions');
const { installVersion } = require('../core/install');
const { startGame } = require('../core/launch');
const { syncBuiltInMods, writeBadgeConfig } = require('../core/mods');
const modrinth = require('../core/modrinth');
const socialauth = require('../core/socialauth');
const { getJson } = require('../core/net');
const { createUpdates } = require('../core/updates');
const { createShop } = require('../core/shop');
const msauth = require('../core/msauth');
const { createCloudSync } = require('../core/cloudsync');

const DIRS = makeDirs();
let mainWindow = null;
let gameProcess = null;
let currentAccount = null; // { msRefreshToken, accessToken, expiresAt, xuid, profile }
let recorderStartedByGame = false;
// 0.15.28: the built-in recorder is switched off for now (the mouse disappeared in fullscreen while it ran).
const RECORDER_AVAILABLE = false;
let recWindow = null; // the built-in recorder (also its preview window)
let quitting = false;
let gameReady = false;
let stopRequested = false;

// ---------- config (editable config.json next to the app) ----------
// Windows keeps the old picture of a shortcut in its icon cache even after the app itself has a new icon.
// Once per new logo: point the desktop, Start menu and pinned taskbar shortcuts at our icon file and refresh the cache.
const ICON_STAMP = 'glass-logo-1';
function refreshWindowsIcons() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  const stampFile = path.join(app.getPath('userData'), 'icon-stamp.txt');
  try {
    if (fs.existsSync(stampFile) && fs.readFileSync(stampFile, 'utf8').trim() === ICON_STAMP) return;
  } catch {}
  const icon = resourcePath('icon.ico');
  if (!fs.existsSync(icon)) return;
  const name = 'Creator Launcher.lnk';
  const appData = app.getPath('appData');
  const links = [
    path.join(app.getPath('desktop'), name),
    path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Desktop', name),
    path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', name),
    path.join(appData, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar', name),
  ];
  for (const link of links) {
    try {
      if (!fs.existsSync(link)) continue;
      const cur = shell.readShortcutLink(link);
      // only our own shortcuts, and only the icon changes
      if (cur.target && path.resolve(cur.target).toLowerCase() === path.resolve(process.execPath).toLowerCase()) {
        shell.writeShortcutLink(link, 'update', { icon, iconIndex: 0 });
      }
    } catch {}
  }
  try {
    const { spawn } = require('child_process');
    spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'ie4uinit.exe'), ['-show'], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
  } catch {}
  try { fs.writeFileSync(stampFile, ICON_STAMP); } catch {}
}

function resourcePath(...parts) {
  return app.isPackaged ? path.join(process.resourcesPath, ...parts) : path.join(__dirname, '..', '..', 'resources', ...parts);
}

function loadConfig() {
  let config = {};
  try {
    config = JSON.parse(fs.readFileSync(resourcePath('config.json'), 'utf8'));
  } catch {
    config = {};
  }
  if (process.env.CREATOR_LAUNCHER_CLIENT_ID) config.azureClientId = process.env.CREATOR_LAUNCHER_CLIENT_ID;
  return config;
}
const CONFIG = loadConfig();
// The cosmetics server (shares the Midas gold between players). Set in config.json, or the default worker address.
// the statracks there are (each counts its own kills)
const STATRACKS = ['midas', 'glitch'];
const cosmetics = require('../core/cosmetics').createCosmetics({
  serverUrl: (CONFIG.cosmetics && CONFIG.cosmetics.serverUrl) || 'https://creator-cosmetics.creatorclient.workers.dev',
});
// Card (wizytowka), friends and chat: the same server, its own 30-day token (signed in like a server join)
const social = require('../core/social').createSocial({
  serverUrl: cosmetics.url,
  getAccount: () => ensureFreshAccount().catch(() => null),
  loadSession: () => readSettings().socialSession || null,
  saveSession: (sess) => writeSettings({ socialSession: sess }),
});
// card styles: 'default' is free, the others are cosmetics bought in the Wardrobe
const CARD_STYLES = ['default', 'nether', 'ocean', 'end', 'gold', 'glitch'];
// What the cosmetics cost (coins). Glitch is legendary, Midas epic; card styles by their rarity.
// The chibi is the limited edition every player of Creator Client has.
const COSMETIC_PRICES = { midas: 1000, glitch: 2000 };
const STYLE_PRICES = { ocean: 100, nether: 250, end: 500, gold: 1000, glitch: 2000 };
const ownsCosmetic = (s, id) => id === 'chibi' || (Array.isArray(s.ownedCosmetics) && s.ownedCosmetics.includes(id));

// ---------- online shop (shop server + Stripe); empty serverUrl = local test mode ----------
const shop = createShop({
  serverUrl: (CONFIG.shop && CONFIG.shop.serverUrl) || process.env.CREATOR_SHOP_URL || '',
  profileServerUrl: (CONFIG.profiles && CONFIG.profiles.serverUrl) || process.env.CREATOR_PROFILES_URL || '',
  // force: Mojang said the Minecraft token is no longer valid, so get a new one now
  getAccount: (opts) => (opts && opts.force ? forceFreshAccount() : ensureFreshAccount()).catch(() => null),
  loadSession: () => readSettings().shopSession || null,
  saveSession: (sess) => writeSettings({ shopSession: sess }),
  loadProfileSession: () => readSettings().profileSession || null,
  saveProfileSession: (sess) => writeSettings({ profileSession: sess }),
});
// After the Stripe payment page opens: check the balance every 5 s (up to 15 min) and show the coins when they arrive.
let paymentWatch = null;
function watchPayment() {
  clearInterval(paymentWatch);
  const before = Number(readSettings().coins) || 0;
  const until = Date.now() + 15 * 60 * 1000;
  paymentWatch = setInterval(async () => {
    if (Date.now() > until) return clearInterval(paymentWatch);
    try {
      const w = await shop.wallet();
      if (w.coins > before) {
        clearInterval(paymentWatch);
        writeSettings({ coins: w.coins });
        send('coins:fromGame', { from: before, to: w.coins });
      }
    } catch {
      // try again in 5 s
    }
  }, 5000);
}
const shopError = (err) => {
  console.warn('[shop]', (err && err.code) || 'SHOP_SERVER', (err && err.message) || '');
  return { error: (err && err.code) || 'SHOP_SERVER', detail: err && err.message };
};

// ---------- settings ----------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
function defaultMemoryMb() {
  const totalGb = os.totalmem() / 1024 ** 3;
  if (totalGb <= 6) return 2048;
  if (totalGb <= 10) return 3072;
  if (totalGb <= 18) return 4096;
  return 6144;
}
function defaultSettings() {
  return {
    language: app.getLocale().toLowerCase().startsWith('pl') ? 'pl' : 'en',
    versionId: null,
    memoryMb: defaultMemoryMb(),
    hideLauncher: false, // the launcher stays open in the background while playing (it goes quiet on its own)
    music: true, // quiet background music in the launcher (silent while the game runs)
    musicVolume: 30, // 0-100 (100 is still quiet: background level)
    showOwnBadge: true,
    pet: '', // the pet worn in the game ('chibi' or ''; the puppy is left out for now)
    statrack: '', // the statrack worn ('midas', 'glitch' or '')
    chibiNick: '', // the chibi wears this player's skin ('' = your own account's skin)
    midasKills: 0, // kills while wearing Midas (the gold level comes from this)
    glitchKills: 0, // kills while wearing Glitch (every statrack counts kills)
    uiSounds: true, // click sounds on buttons, sounds of the start screen and background changes
    autoUpdate: true, // new launcher versions install by themselves (off: the player clicks "Aktualizuj")
    showAllVersions: false,
    recorderEnabled: true,
    recorderPreset: '1080p',
    recorderFps: 60,
    recorderQuality: 'high',
    recorderMicDevice: '',
    recorderGameDb: 0,
    recorderMicDb: 0,
    recorderGameMute: false,
    recorderMicMute: false,
    badgePlatform: '',
    coins: 0,
    giftAt: 0,
    purchases: [],
    heroBg: 'birch',
    offerLocks: {},
    recorderReplay: true,
    recorderMic: false,
    socials: {},
    // the player card (Wardrobe > Wizytowka): style, short bio, pronouns, linked accounts left off the card
    card: { style: 'default', bio: '', pronouns: '', hideSocials: [] },
    ownedCardStyles: ['default'],
    ownedCosmetics: [], // cosmetics bought with coins (the chibi is everyone's)
    playMinutes: 0, // minutes in games started from this launcher (the playtime badge)
    coinsSpent: 0, // coins spent on cosmetics (the coins badge)
    giftClaims: 0, // free gifts claimed (the gift streak badge)
  };
}
function readSettings() {
  const defaults = defaultSettings();
  let stored = {};
  try {
    stored = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
  } catch {
    stored = {};
  }
  const merged = { ...defaults, ...stored };
  // 0.15.30: the puppy left the wardrobe for now, so it is not worn any more
  if (merged.pet === 'dog') merged.pet = '';
  // 0.6.0: OBS presets ("1080p60") became resolution presets of the built-in recorder.
  const preset = String(merged.recorderPreset || '').replace(/p60$/, 'p');
  merged.recorderPreset = ['720p', '1080p', '1440p', '2160p', 'vertical'].includes(preset) ? preset : '1080p';
  // 0.4.0: 26.2 becomes the default version once for everybody.
  if (!stored.defaultsVersion || stored.defaultsVersion < 4) {
    merged.versionId = '26.2';
    merged.defaultsVersion = 4;
    try {
      fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
      fs.writeFileSync(settingsFile(), JSON.stringify(merged, null, 2));
    } catch {
      // read-only: just use it for this run
    }
  }
  return merged;
}
function writeSettings(patch) {
  const next = { ...readSettings(), ...patch };
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(next, null, 2));
  if (cloud.keys.some((k) => k in patch)) scheduleCloudSync(3000);
  return next;
}

// ---------- the Creator Client account (the same platforms, settings and profiles on every computer) ----------
const cloudFile = () => path.join(app.getPath('userData'), 'cloud.json');
const modsOf = (p) => path.join(profileDir(p), 'mods');
const cloud = createCloudSync({
  api: { get: () => social.accountGet(), put: (x) => social.accountPut(x) },
  getUuid: () => (currentAccount && currentAccount.profile ? currentAccount.profile.id.replace(/-/g, '').toLowerCase() : null),
  readSettings,
  writeSettings: (patch) => writeSettings(patch),
  defaults: defaultSettings,
  skipKeys: () => (shop.enabled ? ['coins'] : []), // the shop server keeps the real balance
  readProfiles: () => readProfiles(),
  writeProfiles: (list) => writeProfiles(list),
  listMods: (p) => modrinth.listMods(modsOf(p)),
  installMod: (p, m, gameVersion, replace) => modrinth.installMod({ projectId: m.id, versionId: m.versionId || null, gameVersion, modsDir: modsOf(p), replace }),
  removeMod: (p, filename) => modrinth.removeMod({ modsDir: modsOf(p), filename }),
  toggleMod: (p, filename, enabled) => modrinth.toggleMod({ modsDir: modsOf(p), filename, enabled }),
  canTouchMods: () => !gameProcess,
  loadState: () => {
    try {
      return JSON.parse(fs.readFileSync(cloudFile(), 'utf8'));
    } catch {
      return {};
    }
  },
  saveState: (st) => fs.writeFileSync(cloudFile(), JSON.stringify(st)),
  onSettings: (s) => {
    send('settings:changed', { ...s, fromCloud: true });
    scheduleCardSync(1500);
  },
  onProfiles: (list) => send('profiles:changed', list),
});
let cloudTimer = null;
function scheduleCloudSync(delay) {
  clearTimeout(cloudTimer);
  cloudTimer = setTimeout(() => {
    if (social.enabled && currentAccount) cloud.sync().catch(() => {}); // offline: the next change or the 5-minute check sends it
  }, delay);
}

// ---------- account storage (encrypted with the OS key store) ----------
// Several Minecraft accounts can be saved; one of them is active. (Older versions kept a single account in the same file.)
const accountFile = () => path.join(app.getPath('userData'), 'account.bin');
let accountStore = null; // { active: uuid, list: [account, ...] }
function readAccountStore() {
  if (accountStore) return accountStore;
  let raw = null;
  try {
    if (safeStorage.isEncryptionAvailable()) raw = JSON.parse(safeStorage.decryptString(fs.readFileSync(accountFile())));
  } catch {
    raw = null;
  }
  if (raw && raw.profile) raw = { active: raw.profile.id, list: [raw] };
  accountStore = raw && Array.isArray(raw.list) ? raw : { active: null, list: [] };
  return accountStore;
}
function writeAccountStore() {
  const st = readAccountStore();
  if (!st.list.length) {
    fs.rmSync(accountFile(), { force: true });
    return;
  }
  if (!safeStorage.isEncryptionAvailable()) return; // keep it in memory only
  fs.writeFileSync(accountFile(), safeStorage.encryptString(JSON.stringify(st)));
}
// Saves (adds or updates) an account and makes it the active one; null signs the active account out.
function saveAccount(account) {
  const st = readAccountStore();
  const before = currentAccount && currentAccount.profile.id;
  if (!account) {
    st.list = st.list.filter((a) => a.profile.id !== st.active);
    st.active = st.list.length ? st.list[0].profile.id : null;
  } else {
    const i = st.list.findIndex((a) => a.profile.id === account.profile.id);
    if (i >= 0) st.list[i] = account;
    else st.list.push(account);
    st.active = account.profile.id;
  }
  currentAccount = st.list.find((a) => a.profile.id === st.active) || null;
  writeAccountStore();
  if (currentAccount && currentAccount.profile.id !== before) scheduleCloudSync(500);
}
function loadAccount() {
  const st = readAccountStore();
  return st.list.find((a) => a.profile.id === st.active) || null;
}

function publicProfile(account) {
  if (!account) return null;
  const skin = (account.profile.skins || []).find((s) => s.state === 'ACTIVE') || account.profile.skins[0];
  return {
    id: msauth.dashedUuid(account.profile.id),
    name: account.profile.name,
    skinUrl: skin ? skin.url : null,
    slim: skin ? skin.variant === 'SLIM' : false,
  };
}

async function ensureFreshAccount() {
  if (!currentAccount) currentAccount = loadAccount();
  if (!currentAccount) return null;
  if (currentAccount.expiresAt - Date.now() > 10 * 60 * 1000) return currentAccount;
  if (!CONFIG.azureClientId) return null;
  const ms = await msauth.refreshMicrosoft(CONFIG.azureClientId, currentAccount.msRefreshToken);
  const mc = await msauth.minecraftFromMicrosoft(ms.access_token);
  saveAccount({ msRefreshToken: ms.refresh_token || currentAccount.msRefreshToken, ...mc });
  return currentAccount;
}

async function forceFreshAccount() {
  if (!currentAccount) currentAccount = loadAccount();
  if (!currentAccount) return null;
  currentAccount = { ...currentAccount, expiresAt: 0 };
  return ensureFreshAccount();
}

// Opens Microsoft's sign-in page in a separate window and waits for the redirect.
function interactiveLogin() {
  return new Promise((resolve, reject) => {
    if (!CONFIG.azureClientId) {
      reject(new msauth.AuthError('NO_CLIENT_ID'));
      return;
    }
    const request = msauth.createAuthRequest(CONFIG.azureClientId);
    const authSession = session.fromPartition(`msauth-${Date.now()}`); // fresh, nothing kept on disk
    const win = new BrowserWindow({
      width: 520,
      height: 700,
      parent: mainWindow,
      modal: true,
      autoHideMenuBar: true,
      title: 'Microsoft',
      backgroundColor: '#ffffff',
      webPreferences: { session: authSession, nodeIntegration: false, contextIsolation: true, sandbox: true },
    });
    let finished = false;
    const finish = (fn) => {
      if (finished) return;
      finished = true;
      fn();
      if (!win.isDestroyed()) win.destroy();
    };
    const check = (event, url) => {
      if (!url.startsWith(msauth.REDIRECT_URI)) return;
      if (event && event.preventDefault) event.preventDefault();
      try {
        const { code } = msauth.parseRedirect(url, request.state);
        finish(() => resolve({ code, verifier: request.verifier }));
      } catch (err) {
        finish(() => reject(err));
      }
    };
    win.webContents.on('will-redirect', check);
    win.webContents.on('will-navigate', check);
    win.webContents.on('did-navigate', (e, url) => check(null, url));
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://')) shell.openExternal(url);
      return { action: 'deny' };
    });
    win.on('closed', () => finish(() => reject(new msauth.AuthError('LOGIN_CANCELLED'))));
    win.loadURL(request.url);
  });
}

// ---------- window ----------
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 1120,
    minHeight: 680,
    maximizable: false, // no full-window mode: the layout is made for the window size
    fullscreenable: false,
    frame: false,
    backgroundColor: '#101216',
    show: false,
    icon: resourcePath(process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required', // the background music starts with the start screen
    },
  });
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/(www\.)?(youtube\.com|minecraft\.net|modrinth\.com)\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (e) => e.preventDefault());
  // The hidden recorder window must not keep the app alive after the launcher is closed.
  mainWindow.on('closed', () => app.quit());
  const sendMax = () => mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.send('win:maxChanged', mainWindow.isMaximized());
  mainWindow.on('maximize', sendMax);
  mainWindow.on('unmaximize', sendMax);
}

function send(channel, payload) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && (win === mainWindow || win === recWindow)) win.webContents.send(channel, payload);
  }
}

function errorPayload(err) {
  return { error: (err && err.code) || 'UNKNOWN', detail: (err && (err.detail || err.message)) || String(err) };
}

// ---------- badges ----------
async function badgePlayers(settings, self = null) {
  const players = [];
  try {
    const bundled = JSON.parse(await fsp.readFile(resourcePath('badges.json'), 'utf8'));
    players.push(...(bundled.players || []));
  } catch {
    // no bundled list
  }
  if (CONFIG.badgeListUrl) {
    try {
      const remote = await getJson(CONFIG.badgeListUrl);
      players.push(...(remote.players || []));
    } catch {
      // offline or not set up yet: keep the local list
    }
  }
  const me = self || publicProfile(currentAccount);
  const platform = badgePlatform(settings);
  if (settings.showOwnBadge && me && platform && !players.some((p) => p.uuid === me.id)) {
    const acc = settings.socials[platform];
    players.push({ uuid: me.id, name: me.name, platform, url: acc.url || '' });
  }
  // Only links to the matching platform are ever kept; a player without a platform gets no badge.
  return players
    .filter((p) => p && typeof p.uuid === 'string')
    .map((p) => {
      const url = p.url || p.youtube || '';
      const plat = BADGE_PLATFORMS.includes(p.platform) ? p.platform : BADGE_PLATFORMS.find((id) => PLATFORM_LINK[id].test(url)) || '';
      return { uuid: p.uuid, name: p.name || '', platform: plat, url: plat && PLATFORM_LINK[plat].test(url) ? url : '' };
    })
    .filter((p) => p.platform);
}

const BADGE_PLATFORMS = ['youtube', 'tiktok', 'kick'];
const PLATFORM_LINK = {
  youtube: /^https:\/\/(www\.)?youtube\.com\/\S*$/,
  tiktok: /^https:\/\/(www\.)?tiktok\.com\/@[A-Za-z0-9._]+\/?$/,
  kick: /^https:\/\/(www\.)?kick\.com\/[A-Za-z0-9_-]+\/?$/,
};
// Which platform icon goes next to the player's own nick: the chosen one if it is linked,
// otherwise the first linked platform (so one linked account is picked automatically).
function badgePlatform(settings) {
  const linked = BADGE_PLATFORMS.filter((id) => settings.socials && settings.socials[id] && settings.socials[id].verified);
  if (!linked.length) return '';
  return linked.includes(settings.badgePlatform) ? settings.badgePlatform : linked[0];
}

// Accepts only a real PNG of 64x64 or 64x32 pixels (the sizes Minecraft accepts), max 64 KB.
function decodeSkin(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) return null;
  const buf = Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
  if (buf.length < 33 || buf.length > 64 * 1024) return null;
  const signature = buf.subarray(0, 8).toString('hex');
  if (signature !== '89504e470d0a1a0a' || buf.subarray(12, 16).toString('ascii') !== 'IHDR') return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width !== 64 || (height !== 64 && height !== 32)) return null;
  return buf;
}

const DISCORD_URL = 'https://discord.gg/rV6ZfUkW2X';

const socialFlows = new Map();

// Platforms that only redirect to https (Instagram): the sign-in page opens in a launcher
// window and the redirect is caught before it loads, like the Microsoft sign-in.
function windowFlow(provider, config, signal) {
  return new Promise((resolve, reject) => {
    const state = require('crypto').randomBytes(16).toString('base64url');
    const win = new BrowserWindow({
      width: 520,
      height: 720,
      parent: mainWindow,
      autoHideMenuBar: true,
      webPreferences: { session: session.fromPartition(`social-${Date.now()}`), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    let done = false;
    const finish = (fn, v) => {
      if (done) return;
      done = true;
      if (!win.isDestroyed()) win.destroy();
      fn(v);
    };
    const check = (event, url) => {
      if (!url.startsWith(config.redirectUri)) return;
      if (event && event.preventDefault) event.preventDefault();
      const u = new URL(url);
      if (u.searchParams.get('error')) finish(reject, new socialauth.SocialError('SOCIAL_CANCELLED'));
      else if (u.searchParams.get('state') !== state || !u.searchParams.get('code')) finish(reject, new socialauth.SocialError('SOCIAL_LOGIN_FAILED'));
      else finish(resolve, { code: u.searchParams.get('code'), verifier: null, redirectUri: config.redirectUri });
    };
    win.webContents.on('will-redirect', check);
    win.webContents.on('will-navigate', check);
    win.on('closed', () => finish(reject, new socialauth.SocialError('SOCIAL_CANCELLED')));
    if (signal) signal.addEventListener('abort', () => finish(reject, new socialauth.SocialError('SOCIAL_CANCELLED')));
    win.loadURL(provider.authorizeUrl(config, config.redirectUri, state));
  });
}

function badgeModFor(gameVersion) {
  const file = resourcePath('mods', `creatorbadges-${gameVersion}.jar`);
  return fs.existsSync(file) ? file : null;
}

// ---------- automatic updates (GitHub Releases) ----------
// Only the installed copy updates itself (the installer writes app-update.yml next to the app). It looks for a
// newer release on github.com/krejugamesstudio-glitch/creator-client at start, every 10 minutes and when the player comes back to the window (rules: core/updates.js).
// Settings, accounts and games are kept: they live in the user folders, not in the app folder.
let updates = null;
let gameStarting = false;
function setupUpdater() {
  if (!app.isPackaged || !fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) return;
  let updater;
  try {
    updater = require('electron-updater').autoUpdater;
  } catch {
    return;
  }
  updates = createUpdates({
    updater,
    isAuto: () => readSettings().autoUpdate !== false,
    isBusy: () => Boolean(gameProcess || gameStarting || recState.recording),
    onStatus: (st) => send('update:status', st),
    install: () => {
      quitting = true;
      setImmediate(() => updater.quitAndInstall(true, true));
    },
  });
  setTimeout(updates.check, 4000);
  setInterval(updates.check, 10 * 60 * 1000);
  app.on('browser-window-focus', () => updates.checkIfOld());
}

// ---------- IPC ----------
function registerIpc() {
  ipcMain.handle('update:status', () => (updates ? updates.status() : { state: 'off' }));
  ipcMain.handle('update:check', () => (updates ? updates.check() : false));
  ipcMain.handle('update:install', () => (updates ? updates.update() : false));
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    hasClientId: Boolean(CONFIG.azureClientId),
    platform: process.platform,
    totalMemoryMb: Math.floor(os.totalmem() / 1024 ** 2),
    gameDir: DIRS.root,
    socialConfigured: Object.fromEntries(
      Object.entries(socialauth.PROVIDERS).map(([id, p]) => [id, p.configured((CONFIG.socialApps || {})[id])]),
    ),
  }));
  ipcMain.handle('win:minimize', () => mainWindow.minimize());
  ipcMain.handle('win:close', () => mainWindow.close());
  // The launcher starts in a window; this button switches between full screen size and the window.
  ipcMain.handle('win:toggleMax', () => {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    return false;
  });

  ipcMain.handle('settings:get', () => readSettings());
  // Sounds for the launcher (button clicks, the start screen, background changes) taken from the Minecraft files the
  // player already has on disk (downloaded with the game, never shipped with the launcher). Missing ones are made up in the page.
  const SFX_FILES = {
    click: 'random/click', pop: 'random/pop', portal: 'mob/endermen/portal',
    stone1: 'dig/stone1', stone2: 'dig/stone2', stone3: 'dig/stone3', stone4: 'dig/stone4',
    grass1: 'dig/grass1', grass2: 'dig/grass2', wood1: 'dig/wood1', wood2: 'dig/wood2',
  };
  ipcMain.handle('sfx:load', async () => {
    const out = {};
    try {
      const dir = path.join(DIRS.assets, 'indexes');
      const indexes = (await fsp.readdir(dir)).filter((f) => f.endsWith('.json')).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const file of indexes) {
        const objects = JSON.parse(await fsp.readFile(path.join(dir, file), 'utf8')).objects || {};
        for (const [name, rel] of Object.entries(SFX_FILES)) {
          const entry = objects[`minecraft/sounds/${rel}.ogg`];
          if (out[name] || !entry || !/^[0-9a-f]{40}$/.test(entry.hash)) continue;
          try {
            out[name] = (await fsp.readFile(path.join(DIRS.assets, 'objects', entry.hash.slice(0, 2), entry.hash))).toString('base64');
          } catch {
            // not downloaded yet
          }
        }
        if (Object.keys(out).length === Object.keys(SFX_FILES).length) break;
      }
    } catch {
      // the game was never installed: the page makes its own sounds
    }
    return out;
  });
  ipcMain.handle('settings:set', (e, patch) => {
    const allowedKeys = ['language', 'versionId', 'memoryMb', 'hideLauncher', 'showOwnBadge', 'showAllVersions', 'recorderEnabled', 'recorderPreset', 'recorderReplay', 'recorderMic',
      'recorderFps', 'recorderQuality', 'recorderMicDevice', 'recorderGameDb', 'recorderMicDb', 'recorderGameMute', 'recorderMicMute', 'badgePlatform', 'profileId', 'heroBg', 'pet', 'music', 'musicVolume', 'statrack', 'chibiNick', 'uiSounds', 'tutorialDone', 'autoUpdate'];
    const clean = Object.fromEntries(Object.entries(patch || {}).filter(([k]) => allowedKeys.includes(k)));
    if ('statrack' in clean) clean.statrack = STATRACKS.includes(clean.statrack) && ownsCosmetic(readSettings(), clean.statrack) ? clean.statrack : '';
    if ('autoUpdate' in clean) clean.autoUpdate = clean.autoUpdate !== false;
    if ('pet' in clean) clean.pet = clean.pet === 'chibi' ? 'chibi' : '';
    if ('chibiNick' in clean) clean.chibiNick = /^[A-Za-z0-9_]{3,16}$/.test(String(clean.chibiNick)) ? String(clean.chibiNick) : '';
    if (patch && patch.card && typeof patch.card === 'object') clean.card = cleanCardSettings(patch.card, readSettings());
    const saved = writeSettings(clean);
    if (['card', 'pet', 'statrack'].some((k) => k in clean)) scheduleCardSync(1500);
    if ('statrack' in clean) scheduleMidasReport(2000);
    send('settings:changed', saved);
    if ('autoUpdate' in clean && updates) updates.refresh();
    return saved;
  });

  ipcMain.handle('account:get', async () => {
    try {
      return { profile: publicProfile(await ensureFreshAccount()) };
    } catch (err) {
      return { profile: null, ...errorPayload(err) };
    }
  });
  ipcMain.handle('account:login', async () => {
    try {
      const { code, verifier } = await interactiveLogin();
      const ms = await msauth.exchangeCode(CONFIG.azureClientId, code, verifier);
      const mc = await msauth.minecraftFromMicrosoft(ms.access_token);
      saveAccount({ msRefreshToken: ms.refresh_token, ...mc });
      return { profile: publicProfile(currentAccount) };
    } catch (err) {
      return errorPayload(err);
    }
  });
  ipcMain.handle('account:logout', () => {
    saveAccount(null);
    return true;
  });
  // all saved Minecraft accounts (name + head for the menu, never tokens)
  ipcMain.handle('account:list', () => {
    const st = readAccountStore();
    return st.list.map((a) => ({ ...publicProfile(a), active: a.profile.id === st.active }));
  });
  const headCache = new Map();
  ipcMain.handle('account:skinOf', async (e, { id } = {}) => {
    const a = readAccountStore().list.find((x) => msauth.dashedUuid(x.profile.id) === id || x.profile.id === id);
    const me = a && publicProfile(a);
    if (!me || !me.skinUrl || !/^https?:\/\/textures\.minecraft\.net\//.test(me.skinUrl)) return null;
    if (headCache.has(me.skinUrl)) return headCache.get(me.skinUrl);
    try {
      const res = await fetch(me.skinUrl.replace(/^http:/, 'https:'), { signal: AbortSignal.timeout(10000) });
      const out = { dataUrl: `data:image/png;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}` };
      headCache.set(me.skinUrl, out);
      return out;
    } catch {
      return null;
    }
  });
  ipcMain.handle('account:switch', async (e, { id } = {}) => {
    const st = readAccountStore();
    const target = st.list.find((a) => msauth.dashedUuid(a.profile.id) === id || a.profile.id === id);
    if (!target) return { error: 'UNKNOWN' };
    st.active = target.profile.id;
    currentAccount = target;
    writeAccountStore();
    scheduleCloudSync(500);
    try {
      return { profile: publicProfile(await ensureFreshAccount()) };
    } catch (err) {
      return { profile: publicProfile(target), ...errorPayload(err) };
    }
  });
  ipcMain.handle('account:remove', (e, { id } = {}) => {
    const st = readAccountStore();
    const target = st.list.find((a) => msauth.dashedUuid(a.profile.id) === id || a.profile.id === id);
    if (!target) return { profile: publicProfile(currentAccount) };
    st.list = st.list.filter((a) => a !== target);
    if (st.active === target.profile.id) st.active = st.list.length ? st.list[0].profile.id : null;
    currentAccount = st.list.find((a) => a.profile.id === st.active) || null;
    writeAccountStore();
    scheduleCloudSync(500);
    return { profile: publicProfile(currentAccount) };
  });
  ipcMain.handle('account:skin', async () => {
    const me = publicProfile(currentAccount);
    if (!me || !me.skinUrl || !/^https?:\/\/textures\.minecraft\.net\//.test(me.skinUrl)) return null;
    try {
      const res = await fetch(me.skinUrl.replace(/^http:/, 'https:'));
      const buf = Buffer.from(await res.arrayBuffer());
      return { dataUrl: `data:image/png;base64,${buf.toString('base64')}`, slim: me.slim };
    } catch {
      return null;
    }
  });

  // ----- skins: a local preview works without signing in; uploading needs an account -----
  const localSkinFile = () => path.join(app.getPath('userData'), 'local-skin.json');
  ipcMain.handle('skin:getLocal', () => {
    try {
      return JSON.parse(fs.readFileSync(localSkinFile(), 'utf8'));
    } catch {
      return null;
    }
  });
  ipcMain.handle('skin:setLocal', (e, skin) => {
    if (!skin) {
      fs.rmSync(localSkinFile(), { force: true });
      return null;
    }
    const png = decodeSkin(skin.dataUrl);
    if (!png) return { error: 'SKIN_INVALID' };
    const value = { dataUrl: skin.dataUrl, slim: Boolean(skin.slim) };
    fs.writeFileSync(localSkinFile(), JSON.stringify(value));
    return value;
  });
  ipcMain.handle('skin:upload', async (e, skin) => {
    try {
      const account = await ensureFreshAccount();
      if (!account) return { error: 'NOT_LOGGED_IN' };
      const png = decodeSkin(skin && skin.dataUrl);
      if (!png) return { error: 'SKIN_INVALID' };
      const form = new FormData();
      form.append('variant', skin.slim ? 'slim' : 'classic');
      form.append('file', new Blob([png], { type: 'image/png' }), 'skin.png');
      const res = await fetch('https://api.minecraftservices.com/minecraft/profile/skins', {
        method: 'POST',
        headers: { Authorization: `Bearer ${account.accessToken}` },
        body: form,
      });
      if (!res.ok) return { error: res.status === 400 ? 'SKIN_INVALID' : 'SKIN_UPLOAD_FAILED', detail: `HTTP ${res.status}` };
      const profile = await res.json().catch(() => null);
      if (profile && Array.isArray(profile.skins)) {
        saveAccount({ ...account, profile: { ...account.profile, skins: profile.skins } });
      }
      return { ok: true };
    } catch (err) {
      return errorPayload(err);
    }
  });

  ipcMain.handle('versions:list', async () => {
    try {
      return { versions: await listReleases() };
    } catch (err) {
      return { versions: [], ...errorPayload(err) };
    }
  });
  ipcMain.handle('versions:badgeSupported', (e, gameVersion) => Boolean(badgeModFor(gameVersion)));

  // ----- linked accounts: the player signs in on the platform itself -----
  ipcMain.handle('socials:connect', async (e, { platform }) => {
    const provider = BADGE_PLATFORMS.includes(platform) ? socialauth.PROVIDERS[platform] : null;
    const config = (CONFIG.socialApps || {})[platform];
    if (!provider) return { error: 'UNKNOWN', detail: 'unknown platform' };
    if (!provider.configured(config)) return { error: 'SOCIAL_NOT_CONFIGURED' };
    if (socialFlows.has(platform)) socialFlows.get(platform).abort();
    const ctrl = new AbortController();
    socialFlows.set(platform, ctrl);
    try {
      const flow = provider.usesWindow
        ? await windowFlow(provider, config, ctrl.signal)
        : await socialauth.browserFlow({ provider: platform, config, signal: ctrl.signal, openBrowser: (url) => shell.openExternal(url) });
      const who = await provider.identity(config, flow.code, flow.verifier, flow.redirectUri);
      const socials = { ...(readSettings().socials || {}), [platform]: { ...who, verified: true, linkedAt: new Date().toISOString() } };
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.focus();
      return { socials: writeSettings({ socials }).socials };
    } catch (err) {
      return errorPayload(err);
    } finally {
      if (socialFlows.get(platform) === ctrl) socialFlows.delete(platform);
    }
  });
  ipcMain.handle('socials:cancel', (e, { platform }) => {
    if (socialFlows.has(platform)) socialFlows.get(platform).abort();
    return true;
  });
  ipcMain.handle('socials:unlink', (e, { platform }) => {
    const socials = { ...(readSettings().socials || {}) };
    delete socials[platform];
    return { socials: writeSettings({ socials }).socials };
  });
  ipcMain.handle('shell:openDiscord', () => shell.openExternal(DISCORD_URL));
  // Links to the creator's own channels (set in config.json -> "links"); only these sites are opened.
  ipcMain.handle('shell:openChannel', (e, which) => {
    const links = (loadConfig().links || {});
    // fallback: the creator's own channels, in case config.json has no links
    const DEFAULT_LINKS = { youtube: 'https://www.youtube.com/@moneszii', tiktok: 'https://www.tiktok.com/@_monaszi' };
    const url = String(links[which] || DEFAULT_LINKS[which] || '');
    const ok = { youtube: /^https:\/\/(www\.)?youtube\.com\//, tiktok: /^https:\/\/(www\.)?tiktok\.com\// }[which];
    if (!ok || !ok.test(url)) return false;
    shell.openExternal(url);
    return true;
  });

  // a link from a player card: only a YouTube or TikTok page
  ipcMain.handle('shell:openSocialLink', (e, url) => {
    const link = String(url || '');
    if (!Object.values(PLATFORM_LINK).some((re) => re.test(link))) return false;
    shell.openExternal(link);
    return true;
  });

  ipcMain.handle('shell:openGameDir', async () => {
    await fsp.mkdir(DIRS.root, { recursive: true });
    shell.openPath(DIRS.root);
  });

  ipcMain.handle('game:play', async (e, arg) => {
    if (gameProcess || gameStarting) return { error: 'ALREADY_RUNNING' };
    gameStarting = true;
    try {
      // no playing on an outdated launcher
      if (updates && !(await updates.ensureLatest())) return { error: 'UPDATE_REQUIRED' };
      const { versionId, gameDir, profile } = resolveTarget(arg);
      const account = await ensureFreshAccount();
      if (!account) return { error: 'NOT_LOGGED_IN' };
      // 6th warning: a permanent ban, the game does not start (checked on the server; offline it cannot be checked)
      if (social.enabled) {
        const ban = await social.status().catch(() => null);
        if (ban && ban.banned) return { error: 'BANNED' };
      }
      const settings = readSettings();

      // Every profile runs on Fabric with the built-in mods.
      send('game:progress', { stage: 'prepare' });
      const version = await resolveVersion(DIRS, versionId, 'fabric');
      const installed = await installVersion(version, DIRS, (p) => send('game:progress', p));

      const mods = await syncBuiltInMods({
        gameVersion: versionId,
        modsDir: path.join(gameDir, 'mods'),
        badgeModFile: badgeModFor(versionId),
        onProgress: (p) => send('game:progress', { stage: 'mods', ...p }),
      });
      await writeBadgeConfig(gameDir, await badgePlayers(settings));
      await writeBridgeConfig(gameDir).catch(() => {});

      send('game:progress', { stage: 'launch' });
      gameReady = false;
      stopRequested = false;
      const startedAt = Date.now();
      // the playtime badge: one more minute for every minute the game started from here is running
      const playClock = setInterval(() => {
        writeSettings({ playMinutes: (Number(readSettings().playMinutes) || 0) + 1 });
      }, 60000);
      if (profile) patchProfile(profile.id, { lastPlayed: new Date().toISOString() });
      const markReady = () => {
        if (gameReady || !gameProcess) return;
        gameReady = true;
        send('game:state', { state: 'ready' });
        if (readSettings().hideLauncher && mainWindow && !mainWindow.isDestroyed()) {
          setTimeout(() => {
            if (gameProcess && mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
          }, 1500);
        }
      };
      gameProcess = await startGame(
        {
          version,
          installed,
          account: {
            name: account.profile.name,
            uuid: account.profile.id,
            accessToken: account.accessToken,
            xuid: account.xuid,
            clientId: CONFIG.azureClientId,
          },
          gameDir,
          assetsDir: DIRS.assets,
          librariesDir: DIRS.libraries,
          memoryMb: settings.memoryMb,
        },
        {
          // The game window is up once LWJGL reports in (or the first texture atlas is built).
          onLog: (text) => {
            if (!gameReady && /Backend library|LWJGL version|Created: \d+x\d+x\d+/i.test(text)) markReady();
          },
          onExit: (code, tail) => {
            gameProcess = null;
            clearInterval(playClock);
            send('settings:changed', readSettings());
            scheduleCardSync(2000);
            if (profile) {
              const p = readProfiles().find((x) => x.id === profile.id);
              if (p) patchProfile(p.id, { playSeconds: (p.playSeconds || 0) + Math.round((Date.now() - startedAt) / 1000) });
              send('profiles:changed', readProfiles());
            }
            gameReady = false;
            const crashed = !stopRequested && code !== 0 && code !== null;
            stopRequested = false;
            send('game:state', { state: crashed ? 'crashed' : 'stopped', code, logTail: crashed ? tail.slice(-4000) : '' });
            if (recorderStartedByGame) {
              recorderStartedByGame = false;
              recCommand('disarm');
            }
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.show();
              mainWindow.focus();
            }
            if (updates) updates.refresh();
          },
        },
      );
      send('game:state', { state: 'running', mods });
      // Fallback for versions that log differently: treat the game as up after 40 s.
      const proc = gameProcess;
      setTimeout(() => {
        if (gameProcess === proc) markReady();
      }, 40000);
      // The recorder starts next to the game, hidden; it waits for the game window by itself.
      if (RECORDER_AVAILABLE && settings.recorderEnabled && !recState.armed) {
        recorderStartedByGame = true;
        recCommand('arm');
      }
      return { ok: true, mods };
    } catch (err) {
      gameProcess = null;
      return errorPayload(err);
    } finally {
      gameStarting = false;
      if (!gameProcess && updates) updates.refresh();
    }
  });

  // Closes only the game, never the launcher.
  ipcMain.handle('game:stop', () => {
    if (!gameProcess) return { ok: false };
    stopRequested = true;
    try {
      gameProcess.kill();
    } catch {
      // already gone
    }
    return { ok: true };
  });

  // ----- terms and privacy policy (bundled, opened in their own window) -----
  ipcMain.handle('shell:openLegal', (e, doc) => {
    const file = doc === 'privacy' ? 'privacy.html' : 'terms.html';
    const win = new BrowserWindow({
      width: 860,
      height: 760,
      parent: mainWindow,
      autoHideMenuBar: true,
      backgroundColor: '#17181b',
      icon: resourcePath(process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    const legalDir = path.join(__dirname, '..', 'renderer', 'legal');
    win.loadFile(path.join(legalDir, file));
    const external = (url) => /^(https:|mailto:)/.test(url) && shell.openExternal(url);
    win.webContents.setWindowOpenHandler(({ url }) => {
      external(url);
      return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (ev, url) => {
      if (url.startsWith('file:') && /\/legal\/(terms|privacy)\.html(#.*)?$/.test(url.replace(/\\/g, '/'))) return;
      ev.preventDefault();
      external(url);
    });
    return true;
  });

  // ----- mods (Modrinth) -----
  ipcMain.handle('mods:search', async (e, arg) => {
    try {
      const { versionId } = resolveTarget(arg);
      return await modrinth.searchMods({ query: String(arg.query || '').slice(0, 100), gameVersion: versionId, offset: Number(arg.offset) || 0 });
    } catch (err) {
      return { hits: [], total: 0, ...errorPayload(err) };
    }
  });
  ipcMain.handle('mods:list', async (e, arg) => modrinth.listMods(path.join(resolveTarget(arg).gameDir, 'mods')));
  ipcMain.handle('mods:install', async (e, arg) => {
    scheduleCloudSync(15000);
    try {
      const { versionId, gameDir } = resolveTarget(arg);
      if (!/^[A-Za-z0-9]{8}$/.test(arg.projectId)) return { error: 'UNKNOWN', detail: 'bad project id' };
      return await modrinth.installMod({
        projectId: arg.projectId,
        gameVersion: versionId,
        modsDir: path.join(gameDir, 'mods'),
        onProgress: (p) => send('mods:progress', { projectId: arg.projectId, ...p }),
      });
    } catch (err) {
      return errorPayload(err);
    }
  });
  // Version picker: every build of an installed mod for the profile's game version, and switching to one of them.
  ipcMain.handle('mods:versions', async (e, arg) => {
    try {
      const { versionId } = resolveTarget(arg);
      if (!/^[A-Za-z0-9]{8}$/.test(arg.projectId)) return { error: 'UNKNOWN', detail: 'bad project id' };
      return { versions: await modrinth.listModVersions({ projectId: arg.projectId, gameVersion: versionId }) };
    } catch (err) {
      return errorPayload(err);
    }
  });
  ipcMain.handle('mods:setVersion', async (e, arg) => {
    scheduleCloudSync(15000);
    try {
      const { versionId, gameDir } = resolveTarget(arg);
      if (!/^[A-Za-z0-9]{8}$/.test(arg.projectId) || !/^[A-Za-z0-9]{8}$/.test(arg.versionId)) return { error: 'UNKNOWN', detail: 'bad id' };
      return await modrinth.installMod({
        projectId: arg.projectId,
        versionId: arg.versionId,
        gameVersion: versionId,
        modsDir: path.join(gameDir, 'mods'),
        replace: true,
        onProgress: (p) => send('mods:progress', { projectId: arg.projectId, ...p }),
      });
    } catch (err) {
      return errorPayload(err);
    }
  });
  ipcMain.handle('mods:remove', async (e, arg) => scheduleCloudSync(5000) ||
    modrinth.removeMod({ modsDir: path.join(resolveTarget(arg).gameDir, 'mods'), filename: String(arg.filename) }));
  ipcMain.handle('mods:toggle', async (e, arg) => scheduleCloudSync(5000) ||
    modrinth.toggleMod({ modsDir: path.join(resolveTarget(arg).gameDir, 'mods'), filename: String(arg.filename), enabled: Boolean(arg.enabled) }));
  ipcMain.handle('mods:openFolder', async (e, arg) => {
    const dir = path.join(resolveTarget(arg).gameDir, 'mods');
    await fsp.mkdir(dir, { recursive: true });
    shell.openPath(dir);
  });

  // ----- coins (test only: the shop is not open, these codes just top up the local balance) -----
  const TEST_CODES = { TEST100: 100, TEST1000: 1000, TEST5000: 5000 };
  ipcMain.handle('coins:redeem', async (e, { code }) => {
    if (shop.enabled) {
      try {
        const r = await shop.promo(String(code || ''));
        if (r.ok) writeSettings({ coins: r.coins });
        return r.ok ? { ok: true, added: r.added, coins: r.coins } : { error: r.error || 'BAD_CODE' };
      } catch (err) {
        return shopError(err);
      }
    }
    // ODSWIEZ (test): unlocks the free gift and every bought offer at once
    // RESET (test): sets the coin balance back to 0
    if (String(code || '').trim().toUpperCase() === 'RESET') {
      const saved = writeSettings({ coins: 0 });
      send('settings:changed', saved);
      return { ok: true, reset: true, added: 0, coins: 0 };
    }
    if (String(code || '').trim().toUpperCase() === 'ODSWIEZ') {
      const saved = writeSettings({ giftAt: 0, offerLocks: {} });
      send('settings:changed', saved);
      return { ok: true, refresh: true, added: 0, coins: Number(saved.coins) || 0 };
    }
    const add = TEST_CODES[String(code || '').trim().toUpperCase()];
    if (!add) return { error: 'BAD_CODE' };
    const coins = (Number(readSettings().coins) || 0) + add;
    const saved = writeSettings({ coins });
    send('settings:changed', saved);
    return { ok: true, added: add, coins };
  });

  // ----- free gift: 25 coins, then 6 hours wait (kept locally until the shop has its own server) -----
  const GIFT_WAIT = 6 * 60 * 60 * 1000;
  const giftNext = () => (Number(readSettings().giftAt) || 0) + GIFT_WAIT;
  // reward: the very first gift is 250 (the price of a rare cosmetic); after that 5-25 coins,
  // the chance of the top 25 starts at 1% and grows by 1% with every claim (up to 30%).
  const topChance = (claims) => Math.min(30, Math.max(1, claims)); // percent, for the next claim
  const rollGift = (claims) => {
    if (claims === 0) return 250;
    const p25 = topChance(claims) / 100;
    if (Math.random() < p25) return 25;
    const rest = [[5, 45], [10, 30], [15, 15], [20, 10]];
    let r = Math.random() * 100;
    for (const [v, w] of rest) {
      if ((r -= w) < 0) return v;
    }
    return 5;
  };
  ipcMain.handle('coins:giftStatus', async () => {
    if (shop.enabled) {
      try {
        const w = await shop.wallet();
        writeSettings({ coins: w.coins });
        const now = Date.now();
        const locks = {};
        for (const o of w.offers || []) if (o.lockedIn > 0) locks[o.id] = now + o.lockedIn;
        return { next: w.giftIn ? now + w.giftIn : 0, locks, first: w.giftFirst, topChance: w.topChance, coins: w.coins, online: true };
      } catch (err) {
        return { ...shopError(err), online: true };
      }
    }
    const st = readSettings();
    const next = giftNext();
    const claims = Number(st.giftClaims) || 0;
    return { next: next > Date.now() ? next : 0, locks: st.offerLocks || {}, first: claims === 0, topChance: topChance(claims) };
  });
  // TEST purchase (payments are not connected): adds the coins locally and locks the offer for 20 minutes.
  // Must be replaced by real payments checked on a server before the public release.
  const OFFER_COINS = { big: 4500, small: 400, barrel: 2000 };
  const OFFER_LOCK = 20 * 60 * 1000;
  const OFFER_PLN = { big: 99.99, small: 19.99, barrel: 79.99 };
  ipcMain.handle('coins:purchases', () => readSettings().purchases || []);
  ipcMain.handle('coins:buyTest', async (e, { offer, nick } = {}) => {
    if (shop.enabled) {
      // real purchase: Stripe payment page in the browser, coins come from the server after Stripe confirms the payment
      if (!OFFER_COINS[offer]) return { error: 'BAD_OFFER' };
      try {
        const url = await shop.checkout(offer);
        await shell.openExternal(url);
        watchPayment();
        return { ok: true, pending: true };
      } catch (err) {
        return shopError(err);
      }
    }
    const add = OFFER_COINS[offer];
    if (!add) return { error: 'BAD_OFFER' };
    const st = readSettings();
    const locks = { ...(st.offerLocks || {}) };
    if ((Number(locks[offer]) || 0) > Date.now()) return { error: 'LOCKED', until: locks[offer] };
    const until = Date.now() + OFFER_LOCK;
    locks[offer] = until;
    const coins = (Number(st.coins) || 0) + add;
    // purchase log for the Ranking page (local for now: a shared ranking of all players needs the shop server)
    const purchases = [...(st.purchases || []), { nick: String(nick || 'Gracz').slice(0, 16), offer, coins: add, pln: OFFER_PLN[offer], at: Date.now() }].slice(-200);
    const saved = writeSettings({ coins, offerLocks: locks, purchases });
    send('settings:changed', saved);
    return { ok: true, added: add, coins, until };
  });
  ipcMain.handle('coins:gift', () => claimGift());

  // ----- card (wizytowka), friends and chat -----
  const socialCall = (fn) => async (e, arg) => {
    try {
      return await fn(arg || {});
    } catch (err) {
      return { error: err.code || 'OFFLINE', status: err.status || 0 };
    }
  };
  ipcMain.handle('cosmetics:buy', (e, { id } = {}) => buyCosmetic(id));
  ipcMain.handle('social:myCard', () => {
    const me = publicProfile(currentAccount);
    return me ? { uuid: me.id.replace(/-/g, ''), name: me.name, online: true, self: true, ...myCard(readSettings()) } : null;
  });
  ipcMain.handle('social:card', socialCall(({ name }) => cardFor(name)));
  ipcMain.handle('social:friends', socialCall(async () => {
    const r = await social.friends();
    lastUnread = (r.friends || []).reduce((n, f) => n + (f.unread || 0), 0) + (r.friends || []).filter((f) => f.state === 'in').length;
    return r;
  }));
  ipcMain.handle('social:add', socialCall(({ name }) => social.add(name)));
  ipcMain.handle('social:accept', socialCall(({ uuid }) => social.accept(uuid)));
  ipcMain.handle('social:remove', socialCall(({ uuid }) => social.remove(uuid)));
  ipcMain.handle('social:messages', socialCall(({ uuid, after }) => social.messages(uuid, after)));
  ipcMain.handle('social:send', socialCall(({ uuid, body }) => social.send(uuid, body)));
  // ----- help tickets (Pomoc), staff panel, notifications (the bell) -----
  ipcMain.handle('tickets:list', socialCall(() => social.tickets()));
  ipcMain.handle('tickets:create', socialCall(({ topic, body, trail }) => social.newTicket(topic, body, app.getVersion(), trail)));
  ipcMain.handle('tickets:hide', socialCall(({ id }) => social.hideTickets(id)));
  ipcMain.handle('tickets:get', socialCall(({ id, as }) => social.ticket(id, as)));
  ipcMain.handle('tickets:action', socialCall(({ id, action, ...payload }) => social.ticketAction(id, action, payload)));
  ipcMain.handle('tickets:staff', socialCall(({ closed }) => social.staffTickets(closed)));
  ipcMain.handle('staff:list', socialCall(() => social.staffList()));
  ipcMain.handle('staff:change', socialCall((p) => social.staffChange(p)));
  ipcMain.handle('notifications:list', socialCall(() => social.notifications()));
  ipcMain.handle('notifications:read', socialCall(() => social.notificationsRead()));
  ipcMain.handle('warns:status', socialCall(() => social.status()));
  ipcMain.handle('warns:give', socialCall(({ uuid, reason }) => social.staffWarn(uuid, reason)));
  ipcMain.handle('warns:revoke', socialCall(({ id }) => social.staffUnwarn(id)));
  ipcMain.handle('warns:list', socialCall(({ uuid }) => social.staffWarnings(uuid)));
  ipcMain.handle('creo:ask', socialCall(({ history, lang }) => social.creo(history, lang)));
  claimGift = async () => {
    if (shop.enabled) {
      try {
        const r = await shop.gift();
        if (r.ok) {
          writeSettings({ coins: r.coins, giftClaims: (Number(readSettings().giftClaims) || 0) + 1 });
          scheduleCardSync(3000);
        }
        return r.ok ? { ok: true, added: r.added, coins: r.coins, next: r.next, topChance: r.topChance } : { error: r.error || 'NOT_YET', next: r.next };
      } catch (err) {
        return shopError(err);
      }
    }
    const next = giftNext();
    if (next > Date.now()) return { error: 'NOT_YET', next };
    const now = Date.now();
    const st = readSettings();
    const claims = Number(st.giftClaims) || 0;
    const added = rollGift(claims);
    const coins = (Number(st.coins) || 0) + added;
    const saved = writeSettings({ coins, giftAt: now, giftClaims: claims + 1 });
    send('settings:changed', saved);
    scheduleCardSync(3000);
    return { ok: true, added, coins, next: now + GIFT_WAIT, topChance: topChance(claims + 1) };
  };
  walletState = async () => {
    if (shop.enabled) {
      const w = await shop.wallet();
      writeSettings({ coins: w.coins });
      return { ...w, offers: (w.offers || []).map((o) => ({ ...o, pln: OFFER_PLN[o.id] })) };
    }
    const st = readSettings();
    const claims = Number(st.giftClaims) || 0;
    const next = giftNext();
    const locks = st.offerLocks || {};
    const now = Date.now();
    return {
      coins: Number(st.coins) || 0,
      giftIn: next > now ? next - now : 0,
      giftFirst: claims === 0,
      topChance: topChance(claims),
      offers: Object.keys(OFFER_COINS).map((id) => ({ id, coins: OFFER_COINS[id], pln: OFFER_PLN[id], lockedIn: Math.max(0, (Number(locks[id]) || 0) - now) })),
    };
  };

  // ----- profiles -----
  ipcMain.handle('profiles:list', () => readProfiles());
  ipcMain.handle('profiles:create', (e, { name, versionId, icon, glyph }) => {
    const list = readProfiles();
    const id = `p${Date.now().toString(36)}`;
    const clean = String(name || '').trim().slice(0, 32) || 'Nowy profil';
    const profile = { id, name: clean, versionId: String(versionId || '26.2'), dir: id, icon: Number.isInteger(icon) ? Math.abs(icon) % PROFILE_ICONS : list.length % PROFILE_ICONS, glyph: PROFILE_GLYPHS.includes(glyph) ? glyph : '', createdAt: new Date().toISOString(), lastPlayed: null, playSeconds: 0 };
    writeProfiles([...list, profile]);
    writeSettings({ profileId: id });
    send('profiles:changed', readProfiles());
    scheduleCloudSync(3000);
    return profile;
  });
  ipcMain.handle('profiles:update', (e, { id, patch }) => {
    const allowed = {};
    if (patch && typeof patch.name === 'string') allowed.name = patch.name.trim().slice(0, 32) || 'Profil';
    if (patch && typeof patch.versionId === 'string') allowed.versionId = patch.versionId;
    if (patch && Number.isInteger(patch.icon)) allowed.icon = Math.abs(patch.icon) % PROFILE_ICONS;
    if (patch && typeof patch.glyph === 'string') allowed.glyph = PROFILE_GLYPHS.includes(patch.glyph) ? patch.glyph : '';
    const updated = patchProfile(id, allowed);
    send('profiles:changed', readProfiles());
    scheduleCloudSync(3000);
    return updated;
  });
  // Deleting a profile removes it from the list; its folder (worlds!) is moved to a backup folder, never erased.
  ipcMain.handle('profiles:delete', async (e, { id }) => {
    const list = readProfiles();
    const profile = list.find((p) => p.id === id);
    if (!profile || list.length < 2) return { error: 'LAST_PROFILE' };
    const dir = profileDir(profile);
    if (fs.existsSync(dir)) {
      const trash = path.join(DIRS.root, 'deleted-profiles');
      await fsp.mkdir(trash, { recursive: true });
      await fsp.rename(dir, path.join(trash, `${path.basename(dir)}-${Date.now()}`)).catch(() => {});
    }
    writeProfiles(list.filter((p) => p.id !== id));
    cloud.profileDeleted(profile);
    scheduleCloudSync(3000);
    if (readSettings().profileId === id) writeSettings({ profileId: readProfiles()[0].id });
    send('profiles:changed', readProfiles());
    return { ok: true };
  });
  // Skin by nickname: Mojang's public profile API (the same data the game itself uses), skins only from textures.minecraft.net.
  ipcMain.handle('skin:fromNick', async (e, { nick } = {}) => {
    if (!/^[A-Za-z0-9_]{1,16}$/.test(String(nick || ''))) return { error: 'BAD' };
    try {
      const r = await fetch(`https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(nick)}`, { signal: AbortSignal.timeout(10000) });
      if (r.status === 204 || r.status === 404) return { error: 'NOT_FOUND' };
      if (!r.ok) return { error: 'NETWORK' };
      const { id, name } = await r.json();
      const pr = await fetch(`https://sessionserver.mojang.com/session/minecraft/profile/${id}`, { signal: AbortSignal.timeout(10000) });
      if (!pr.ok) return { error: 'NETWORK' };
      const prof = await pr.json();
      const prop = (prof.properties || []).find((x) => x.name === 'textures');
      const tex = prop ? JSON.parse(Buffer.from(prop.value, 'base64').toString('utf8')) : null;
      const skin = tex && tex.textures && tex.textures.SKIN;
      if (!skin || !skin.url) return { error: 'NO_SKIN' };
      const url = new URL(skin.url);
      if (url.hostname !== 'textures.minecraft.net') return { error: 'NETWORK' };
      url.protocol = 'https:';
      const img = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!img.ok) return { error: 'NETWORK' };
      const buf = Buffer.from(await img.arrayBuffer());
      if (buf.length > 64 * 1024 || buf.readUInt32BE(0) !== 0x89504e47) return { error: 'NETWORK' };
      return { name, slim: Boolean(skin.metadata && skin.metadata.model === 'slim'), dataUrl: `data:image/png;base64,${buf.toString('base64')}` };
    } catch {
      return { error: 'NETWORK' };
    }
  });
  // Short code for a profile: the recipe (version + Modrinth mods) goes to the profile-code server.
  // copy short text (e.g. a profile code) to the system clipboard
  ipcMain.handle('clipboard:write', (e, { text } = {}) => {
    const value = String(text || '').slice(0, 200);
    if (!value) return false;
    clipboard.writeText(value);
    return true;
  });
  ipcMain.handle('profiles:share', async (e, { id } = {}) => {
    if (!shop.profilesEnabled) return { error: 'SHOP_NOT_CONFIGURED' };
    const all = readProfiles();
    const p = all.find((x) => x.id === id);
    if (!p) return { error: 'UNKNOWN' };
    // every profile gets its own secret edit key once: it keeps the same code and only this launcher can change it
    if (!p.shareKey) {
      p.shareKey = crypto.randomBytes(30).toString('base64url');
      writeProfiles(all);
    }
    try {
      const mods = await modrinth.listMods(path.join(profileDir(p), 'mods'));
      const recipe = {
        editKey: p.shareKey,
        localId: p.id,
        name: p.name,
        profileName: p.name, // same name again, for profile servers that read it from this field
        versionId: p.versionId,
        icon: p.icon,
        glyph: p.glyph || '',
        mods: mods.filter((m) => m.id && !m.dependency && !m.builtIn).map((m) => ({ id: m.id, versionId: m.versionId || '', title: m.title, enabled: m.enabled })),
        missing: mods.filter((m) => m.manual).map((m) => m.title),
      };
      const r = await shop.shareProfile(recipe);
      return r.code ? { code: r.code, missing: recipe.missing } : { error: r.error || 'SHOP_SERVER' };
    } catch (err) {
      // the old profile server wanted a Mojang sign-in; the new one (creator-profile-codes) does not
      if (err && ['LOGIN_REQUIRED', 'UNAUTHORIZED', 'SESSION'].includes(err.code)) return shopError({ code: 'PROFILE_SERVER_OLD', message: err.message });
      return shopError(err);
    }
  });
  // The imported profile keeps the name it had at the sender's ("from a friend" additions some servers make are dropped).
  function cleanSharedName(raw) {
    const name = String(raw || '')
      .replace(/[\s(\[:\-\u2013|]*\b(od\s+kolegi|from\s+a\s+friend)\b[\s)\]:]*/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return (name || 'Profil').slice(0, 32);
  }
  // Paste a code: a new profile with the same Minecraft version, and the same mods downloaded from Modrinth.
  ipcMain.handle('profiles:import', async (e, { code } = {}) => {
    if (!shop.profilesEnabled) return { error: 'SHOP_NOT_CONFIGURED' };
    let shared;
    try {
      shared = await shop.getShared(code);
    } catch (err) {
      return shopError(err);
    }
    const r = shared.profile || {};
    const list = readProfiles();
    const id = `p${Date.now().toString(36)}`;
    const profile = {
      id, name: cleanSharedName(r.profileName || r.name), versionId: String(r.versionId || '26.2'), dir: id,
      icon: Number.isInteger(r.icon) ? Math.abs(r.icon) % PROFILE_ICONS : list.length % PROFILE_ICONS,
      glyph: PROFILE_GLYPHS.includes(r.glyph) ? r.glyph : '', createdAt: new Date().toISOString(), lastPlayed: null, playSeconds: 0, fromCode: shared.code,
    };
    writeProfiles([...list, profile]);
    send('profiles:changed', readProfiles());
    const modsDir = path.join(profileDir(profile), 'mods');
    const mods = Array.isArray(r.mods) ? r.mods : [];
    const failed = [];
    for (let i = 0; i < mods.length; i++) {
      const m = mods[i];
      send('profiles:importProgress', { done: i, total: mods.length, title: m.title });
      if (!/^[A-Za-z0-9]{8}$/.test(String(m.id))) continue;
      try {
        await modrinth.installMod({ projectId: m.id, versionId: /^[A-Za-z0-9]{8}$/.test(String(m.versionId)) ? m.versionId : null, gameVersion: profile.versionId, modsDir });
        if (m.enabled === false) {
          const now = await modrinth.listMods(modsDir);
          const f = now.find((x) => x.id === m.id);
          if (f) await modrinth.toggleMod({ modsDir, filename: f.filename, enabled: false });
        }
      } catch {
        failed.push(m.title || m.id);
      }
    }
    send('profiles:importProgress', { done: mods.length, total: mods.length });
    scheduleCloudSync(3000);
    return { profile, installed: mods.length - failed.length, failed, missing: Array.isArray(r.missing) ? r.missing : [] };
  });
  ipcMain.handle('profiles:openFolder', async (e, { id, sub }) => {
    const base = profileDir(resolveTarget({ profileId: id }).profile || readProfiles()[0]);
    const dir = ['mods', 'saves', 'logs', 'screenshots', 'resourcepacks'].includes(sub) ? path.join(base, sub) : base;
    await fsp.mkdir(dir, { recursive: true });
    shell.openPath(dir);
  });
  ipcMain.handle('profiles:worlds', async (e, { id }) => {
    const saves = path.join(resolveTarget({ profileId: id }).gameDir, 'saves');
    let names = [];
    try {
      names = await fsp.readdir(saves);
    } catch {
      return [];
    }
    const out = [];
    for (const name of names) {
      try {
        const st = await fsp.stat(path.join(saves, name, 'level.dat'));
        out.push({ name, modified: st.mtime.toISOString() });
      } catch {
        // not a world
      }
    }
    return out.sort((a, b) => b.modified.localeCompare(a.modified));
  });
  ipcMain.handle('profiles:log', async (e, { id }) => {
    try {
      const text = await fsp.readFile(path.join(resolveTarget({ profileId: id }).gameDir, 'logs', 'latest.log'), 'utf8');
      return text.split('\n').slice(-400).join('\n');
    } catch {
      return '';
    }
  });

  // ----- built-in recorder (no OBS) -----
  ipcMain.handle('recorder:status', () => ({ ...recState, folder: recordingsFolder(), disabled: !RECORDER_AVAILABLE }));
  ipcMain.handle('recorder:start', () => {
    recorderStartedByGame = false;
    recCommand('arm');
    return { ok: true };
  });
  ipcMain.handle('recorder:stop', () => {
    recorderStartedByGame = false;
    recCommand('disarm');
    return { ok: true };
  });
  ipcMain.handle('recorder:toggle', () => {
    recCommand('toggle');
    return { ok: true };
  });
  ipcMain.handle('recorder:saveReplay', () => {
    if (!readSettings().recorderReplay) return { error: 'REPLAY_OFF' };
    recCommand('replay');
    return { ok: true };
  });
  ipcMain.handle('recorder:openPreview', () => {
    if (!RECORDER_AVAILABLE) return false;
    ensureRecorderWindow(true);
    return true;
  });

  // From the recorder window itself
  ipcMain.handle('rec:hello', () => {
    recReady = true;
    return { pending: recPending.splice(0), settings: readSettings(), platform: process.platform };
  });
  ipcMain.handle('rec:sources', async () => {
    const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 0, height: 0 } });
    const own = new Set(BrowserWindow.getAllWindows().map((w) => w.getMediaSourceId()));
    return sources.filter((src) => !own.has(src.id)).map((src) => ({ id: src.id, name: src.name, screen: src.id.startsWith('screen:') }));
  });
  ipcMain.handle('rec:open', async (e, { kind, ext }) => {
    const folder = recordingsFolder();
    await fsp.mkdir(folder, { recursive: true });
    const stamp = new Date().toLocaleString('sv-SE').replace(/:/g, '-');
    const safeExt = ['mp4', 'mkv', 'webm'].includes(ext) ? ext : 'webm';
    const file = path.join(folder, `Creator Launcher ${stamp}${kind === 'replay' ? ' (30 s)' : ''}.${safeExt}`);
    const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    recFiles.set(token, { file, stream: fs.createWriteStream(file) });
    return token;
  });
  ipcMain.handle('rec:write', (e, { token, data }) => {
    const entry = recFiles.get(token);
    if (!entry) return false;
    const buf = Buffer.from(data);
    return new Promise((resolve) => {
      if (entry.stream.write(buf)) resolve(true);
      else entry.stream.once('drain', () => resolve(true));
    });
  });
  ipcMain.handle('rec:close', (e, { token }) => {
    const entry = recFiles.get(token);
    if (!entry) return false;
    recFiles.delete(token);
    return new Promise((resolve) => {
      entry.stream.end(() => {
        notify('recorder.saved', path.basename(entry.file));
        send('recorder:saved', { file: entry.file });
        resolve(true);
      });
    });
  });
  ipcMain.on('rec:state', (e, st) => {
    const was = recState;
    recState = { ...recState, ...st };
    if (recState.recording && !was.recording) notify('recorder.started');
    if (!recState.recording && was.recording && updates) updates.refresh();
    if (recState.armed && !was.armed) registerHotkeys();
    if (!recState.armed && was.armed) unregisterHotkeys();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('recorder:state', recState);
  });
  ipcMain.handle('win:closeSelf', (e) => BrowserWindow.fromWebContents(e.sender).close());
  ipcMain.handle('win:minimizeSelf', (e) => BrowserWindow.fromWebContents(e.sender).minimize());

  ipcMain.handle('recorder:openFolder', async () => {
    await fsp.mkdir(recordingsFolder(), { recursive: true });
    shell.openPath(recordingsFolder());
  });
}

// ---------- profiles (each one = its own game folder, version and mods) ----------
const PROFILE_ICONS = 8;
const PROFILE_GLYPHS = ['heart', 'star', 'crown', 'sword', 'pickaxe', 'house', 'tree', 'flame', 'gem', 'bolt', 'camera'];
function profilesFile() {
  return path.join(DIRS.root, 'profiles.json');
}
function readProfiles() {
  try {
    const list = JSON.parse(fs.readFileSync(profilesFile(), 'utf8'));
    if (Array.isArray(list) && list.length) return list;
  } catch {
    // first start: make one profile from the old version setting, using its existing folder
  }
  const version = readSettings().versionId || '26.2';
  const first = [{ id: 'main', name: 'Moj profil', versionId: version, dir: path.basename(instanceDir(version)), icon: 0, createdAt: new Date().toISOString(), lastPlayed: null, playSeconds: 0 }];
  writeProfiles(first);
  return first;
}
function writeProfiles(list) {
  fs.mkdirSync(DIRS.root, { recursive: true });
  fs.writeFileSync(profilesFile(), JSON.stringify(list, null, 2));
  return list;
}
function profileDir(profile) {
  return path.join(DIRS.instances, String(profile.dir).replace(/[^0-9A-Za-z._-]/g, ''));
}
// What a request is about: a profile (normal case) or, for old callers, a bare version.
function resolveTarget(arg = {}) {
  const list = readProfiles();
  const profile = list.find((p) => p.id === arg.profileId) || (arg.versionId ? null : list.find((p) => p.id === readSettings().profileId) || list[0]);
  if (profile) return { profile, versionId: profile.versionId, gameDir: profileDir(profile) };
  return { profile: null, versionId: String(arg.versionId), gameDir: instanceDir(arg.versionId) };
}
function patchProfile(id, patch) {
  const list = readProfiles().map((p) => (p.id === id ? { ...p, ...patch } : p));
  writeProfiles(list);
  return list.find((p) => p.id === id);
}

function instanceDir(versionId) {
  // Folder name kept from the first version so existing worlds stay where they are.
  return path.join(DIRS.instances, `${String(versionId).replace(/[^0-9A-Za-z._-]/g, '')}-fabric`);
}

function recordingsFolder() {
  return path.join(app.getPath('videos'), 'Creator Launcher');
}

// ---------- built-in recorder ----------
// The recorder runs in its own window (preview.html): live preview in full quality, audio mixer,
// and MediaRecorder with H.264. It stays alive (hidden) while it is switched on.
let recState = { armed: false, waiting: false, recording: false, replay: false, elapsed: 0, source: '', error: '' };
let recReady = false;
const recPending = [];
const recFiles = new Map();

function ensureRecorderWindow(show) {
  if (!RECORDER_AVAILABLE) return null;
  if (recWindow && !recWindow.isDestroyed()) {
    if (show) {
      recWindow.show();
      recWindow.focus();
    }
    return recWindow;
  }
  recReady = false;
  recWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 880,
    minHeight: 580,
    frame: false,
    show: Boolean(show),
    backgroundColor: '#121418',
    icon: resourcePath(process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  recWindow.loadFile(path.join(__dirname, '..', 'renderer', 'preview.html'));
  recWindow.webContents.on('will-navigate', (e) => e.preventDefault());
  // Closing the preview only hides it while the recorder is on.
  recWindow.on('close', (e) => {
    if (!quitting && recState.armed) {
      e.preventDefault();
      recWindow.hide();
    }
  });
  recWindow.on('closed', () => {
    recWindow = null;
    recReady = false;
    recState = { ...recState, armed: false, waiting: false, recording: false, replay: false };
    unregisterHotkeys();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('recorder:state', recState);
  });
  return recWindow;
}

function recCommand(action) {
  if (!RECORDER_AVAILABLE) return;
  if (action === 'disarm' && !recWindow) return;
  const win = ensureRecorderWindow(false);
  if (recReady) win.webContents.send('rec:cmd', { action });
  else recPending.push({ action });
}

// Hotkeys work everywhere, also inside the game: F9 = start/stop recording, F10 = save the last 30 s.
const HOTKEYS = {
  F9: () => recCommand('toggle'),
  F10: () => (readSettings().recorderReplay ? recCommand('replay') : notify('recorder.replayOff')),
};
function registerHotkeys() {
  for (const [key, fn] of Object.entries(HOTKEYS)) {
    if (!globalShortcut.isRegistered(key)) globalShortcut.register(key, fn);
  }
}
function unregisterHotkeys() {
  for (const key of Object.keys(HOTKEYS)) globalShortcut.unregister(key);
}

const NOTIFY_TEXT = {
  pl: {
    'recorder.started': 'Nagrywanie rozpoczete (F9, zeby zatrzymac)',
    'recorder.saved': 'Nagranie zapisane',
    'recorder.replayOff': 'Zapis ostatnich 30 s jest wylaczony w ustawieniach nagrywania',
  },
  en: {
    'recorder.started': 'Recording started (F9 to stop)',
    'recorder.saved': 'Recording saved',
    'recorder.replayOff': 'Saving the last 30 s is turned off in recording settings',
  },
};
function notify(key, body = '') {
  const lang = readSettings().language === 'pl' ? 'pl' : 'en';
  if (Notification.isSupported()) new Notification({ title: NOTIFY_TEXT[lang][key], body, silent: false }).show();
}

// The recorder window keeps working while hidden (capture, encoding and timers must not be paused).
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

// ---------- link with the game (our mod's in-game Wardrobe and Shop) ----------
// A tiny HTTP server on 127.0.0.1 only, with a random token the launcher writes into the game folder.
// The mod reads the balance, claims the free gift and asks the launcher to open its shop (payments stay in the launcher).
let claimGift = () => ({ error: 'NOT_READY' });
let walletState = () => ({ coins: 0 });
let bridge = null;
function showLauncherPage(page) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  send('nav:open', page);
}
function startBridge() {
  if (bridge) return bridge;
  const token = crypto.randomBytes(24).toString('hex');
  const server = http.createServer(async (req, res) => {
    const reply = (code, body) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(body));
    };
    if (req.headers['x-token'] !== token || req.headers.origin) return reply(403, { error: 'FORBIDDEN' });
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      if (req.method === 'GET' && url.pathname === '/wallet') return reply(200, await walletState());
      if (req.method === 'POST' && url.pathname === '/gift') {
        const r = await claimGift();
        if (r && r.ok) send('coins:fromGame', { from: r.coins - r.added, to: r.coins });
        return reply(200, { ...r, wallet: await walletState() });
      }
    } catch (err) {
      return reply(502, shopError(err));
    }
    // the pet chosen in the Wardrobe (the mod draws it in the game and can change it from the in-game wardrobe)
    if (url.pathname === '/cosmetics') {
      if (req.method === 'POST') {
        const patch = {};
        if (url.searchParams.has('pet')) patch.pet = url.searchParams.get('pet') === 'chibi' ? 'chibi' : '';
        if (url.searchParams.has('statrack')) {
          const st = url.searchParams.get('statrack');
          patch.statrack = STATRACKS.includes(st) && ownsCosmetic(readSettings(), st) ? st : '';
        }
        if (url.searchParams.has('chibiNick')) {
          const nick = String(url.searchParams.get('chibiNick') || '');
          patch.chibiNick = /^[A-Za-z0-9_]{3,16}$/.test(nick) ? nick : '';
        }
        send('settings:changed', writeSettings(patch));
        if ('statrack' in patch) scheduleMidasReport(2000);
      }
      return reply(200, cosmeticsState(readSettings()));
    }
    // one more kill for the statrack worn (at most a few per second are counted). /midas is the older name.
    if (req.method === 'POST' && (url.pathname === '/kill' || url.pathname === '/midas')) {
      const now = Date.now();
      const s = readSettings();
      const key = s.statrack === 'midas' ? 'midasKills' : s.statrack === 'glitch' ? 'glitchKills' : '';
      if (key && now - lastMidasKill > 200) {
        lastMidasKill = now;
        send('settings:changed', writeSettings({ [key]: (Number(s[key]) || 0) + 1 }));
        scheduleMidasReport(20000);
      }
      const after = readSettings();
      return reply(200, { midasKills: after.midasKills || 0, glitchKills: after.glitchKills || 0 });
    }
    // the badge settings, changed from the game's "Ustawienia" screen too (the same values as Settings > Plakietka here)
    if (url.pathname === '/settings') {
      if (req.method === 'POST') {
        const patch = {};
        const show = url.searchParams.get('showOwnBadge');
        if (show === '1' || show === '0') patch.showOwnBadge = show === '1';
        const plat = url.searchParams.get('badgePlatform');
        if (BADGE_PLATFORMS.includes(plat)) patch.badgePlatform = plat;
        if (Object.keys(patch).length) send('settings:changed', writeSettings(patch));
      }
      return reply(200, gameBadgeSettings(readSettings()));
    }
    // friends, chat and cards for the game's "Znajomi" and "Wizytowka" screens (the launcher holds the sign-in)
    if (url.pathname.startsWith('/social/')) {
      try {
        // the in-game chat gets swear words covered with stars too (also older messages)
        if (req.method === 'GET' && url.pathname === '/social/friends') {
          const r = await social.friends();
          for (const f of r.friends || []) if (f.last && f.last.body) f.last.body = censor(f.last.body);
          return reply(200, r);
        }
        if (req.method === 'GET' && url.pathname === '/social/card') return reply(200, await cardFor(url.searchParams.get('name')));
        if (req.method === 'GET' && url.pathname === '/social/messages') {
          const r = await social.messages(url.searchParams.get('with'), url.searchParams.get('after'));
          for (const m of r.messages || []) m.body = censor(m.body);
          return reply(200, r);
        }
        if (req.method === 'POST' && url.pathname === '/social/send') {
          const r = await social.send(url.searchParams.get('to'), await readBody(req));
          send('social:poke');
          return reply(200, r);
        }
        if (req.method === 'POST' && url.pathname === '/social/add') return reply(200, await social.add(url.searchParams.get('name')));
        if (req.method === 'POST' && url.pathname === '/social/accept') return reply(200, await social.accept(url.searchParams.get('uuid')));
        if (req.method === 'POST' && url.pathname === '/social/remove') return reply(200, await social.remove(url.searchParams.get('uuid')));
      } catch (err) {
        return reply(err.status && err.status < 500 ? err.status : 502, { error: err.code || 'OFFLINE' });
      }
      return reply(404, { error: 'NOT_FOUND' });
    }
    // buying a cosmetic from the game's wardrobe (the same as in the launcher: the coins really go)
    if (req.method === 'POST' && url.pathname === '/buy') {
      const r = buyCosmetic(url.searchParams.get('id'));
      return reply(200, { ...r, ...cosmeticsState(readSettings()) });
    }
    if (req.method === 'POST' && url.pathname === '/open') {
      const page = url.searchParams.get('page') === 'skin' ? 'skin' : 'shop';
      showLauncherPage(page);
      return reply(200, { ok: true });
    }
    return reply(404, { error: 'NOT_FOUND' });
  });
  server.listen(0, '127.0.0.1');
  bridge = { server, token, ready: new Promise((r) => server.once('listening', () => r(server.address().port))) };
  return bridge;
}
// Buys a cosmetic or a card style ("card-<style>") with coins: the coins are taken, the item is yours for good.
// For now the coins are kept by this launcher (test mode with codes); with the shop server it waits for its own endpoint.
function buyCosmetic(rawId) {
  const id = String(rawId || '');
  const style = id.startsWith('card-') ? id.slice(5) : '';
  const price = style ? STYLE_PRICES[style] : COSMETIC_PRICES[id];
  if (!price) return { error: 'BAD_ITEM' };
  const s = readSettings();
  if (style ? (s.ownedCardStyles || []).includes(style) : ownsCosmetic(s, id)) return { error: 'OWNED' };
  if (shop.enabled) return { error: 'SHOP_SOON' };
  const coins = Number(s.coins) || 0;
  if (coins < price) return { error: 'NOT_ENOUGH', need: price - coins, coins };
  const patch = { coins: coins - price, coinsSpent: (Number(s.coinsSpent) || 0) + price };
  if (style) patch.ownedCardStyles = [...new Set([...(s.ownedCardStyles || ['default']), style])];
  else patch.ownedCosmetics = [...new Set([...(s.ownedCosmetics || []), id])];
  const saved = writeSettings(patch);
  send('settings:changed', saved);
  scheduleCardSync(1500);
  return { ok: true, id, price, coins: saved.coins };
}

// a request body as text (the chat line the game sends), at most 2 KB
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.setEncoding('utf8');
    req.on('data', (c) => {
      if (data.length < 2048) data += c;
    });
    req.on('end', () => resolve(data.slice(0, 2048)));
    req.on('error', () => resolve(''));
  });
}

// ---------- card (wizytowka) ----------
const { hasBadWords, censor } = require('../core/badwords');
function cleanCardSettings(c, s) {
  const prev = s.card || {};
  const owned = s.ownedCardStyles || ['default'];
  const style = CARD_STYLES.includes(c.style) && owned.includes(c.style) ? c.style : 'default';
  const oneLine = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);
  // no swear words on the card: a text with one keeps the last clean text
  const bio = oneLine(c.bio, 160);
  const pronouns = oneLine(c.pronouns, 24);
  return {
    style,
    bio: hasBadWords(bio) ? oneLine(prev.bio, 160) : bio,
    pronouns: hasBadWords(pronouns) ? oneLine(prev.pronouns, 24) : pronouns,
    hideSocials: (Array.isArray(c.hideSocials) ? c.hideSocials : []).filter((id) => BADGE_PLATFORMS.includes(id)),
  };
}
// what goes to the server: the card, the badge numbers and what you wear (the server checks it all again)
function myCard(s) {
  const card = { style: 'default', bio: '', pronouns: '', hideSocials: [], ...(s.card || {}) };
  const socials = BADGE_PLATFORMS.filter((id) => s.socials && s.socials[id] && s.socials[id].verified && !card.hideSocials.includes(id)).map((id) => {
    const a = s.socials[id];
    const link = String(a.url || '').replace(/\/+$/, '');
    return { platform: id, name: String(a.handle || a.name || '').slice(0, 40), url: PLATFORM_LINK[id].test(link) ? link : '' };
  });
  const kills = s.statrack === 'midas' ? s.midasKills : s.statrack === 'glitch' ? s.glitchKills : 0;
  return {
    card: { style: card.style, bio: card.bio, pronouns: card.pronouns, socials },
    stats: { playMinutes: Number(s.playMinutes) || 0, coinsSpent: Number(s.coinsSpent) || 0, gifts: Number(s.giftClaims) || 0 },
    equipped: { pet: s.pet || '', statrack: s.statrack || '', statrackKills: Number(kills) || 0, inventory: myInventory(s) },
  };
}
// The whole wardrobe for the card (like an inventory): every cosmetic the player has (the chibi and what they bought),
// statracks with their kills, and the card styles they own.
function myInventory(s) {
  const items = ['chibi', ...(s.ownedCosmetics || [])].filter((id, i, a) => a.indexOf(id) === i).map((id) => (id === 'midas' ? { id, kills: Number(s.midasKills) || 0 } : id === 'glitch' ? { id, kills: Number(s.glitchKills) || 0 } : { id }));
  for (const st of s.ownedCardStyles || ['default']) if (CARD_STYLES.includes(st)) items.push({ id: `card-${st}` });
  return items;
}
let cardTimer = null;
function scheduleCardSync(delay) {
  clearTimeout(cardTimer);
  cardTimer = setTimeout(async () => {
    try {
      if (social.enabled && currentAccount) await social.saveMe(myCard(readSettings()));
    } catch {
      // offline: the next change or the next start sends it
    }
  }, delay);
}
// a card by nick: your own comes from here (always fresh), the others from the server
async function cardFor(name) {
  const me = publicProfile(currentAccount);
  if (me && String(name || '').toLowerCase() === String(me.name).toLowerCase()) {
    return { uuid: me.id.replace(/-/g, ''), name: me.name, online: true, self: true, ...myCard(readSettings()) };
  }
  return social.card(name);
}
// friends polled once a minute while signed in: keeps you "online" for them and brings new messages and requests
let friendsTimer = null;
let lastUnread = -1;
let lastCardAccount = '';
function startFriendsPoll() {
  clearInterval(friendsTimer);
  const poll = async () => {
    if (!social.enabled || !currentAccount) return;
    // a new account signed in (or the first poll): send its card
    if (currentAccount.profile.id !== lastCardAccount) {
      lastCardAccount = currentAccount.profile.id;
      scheduleCardSync(0);
    }
    try {
      const r = await social.friends();
      const unread = (r.friends || []).reduce((n, f) => n + (f.unread || 0), 0) + (r.friends || []).filter((f) => f.state === 'in').length;
      if (unread !== lastUnread) {
        lastUnread = unread;
        send('social:update', { unread });
      }
    } catch {
      // offline: try again in a minute
    }
  };
  friendsTimer = setInterval(poll, 60000);
  setTimeout(poll, 4000);
  scheduleCloudSync(2500);
  setInterval(() => scheduleCloudSync(0), 5 * 60000);
}

// What the game reads about cosmetics: the worn pet and statrack, the chibi's nick, the Midas kills and the cosmetics server.
function cosmeticsState(s) {
  return { owned: ['chibi', ...(s.ownedCosmetics || [])], prices: COSMETIC_PRICES, coins: Number(s.coins) || 0, pet: s.pet || '', statrack: s.statrack || '', chibiNick: s.chibiNick || '', midasKills: Number(s.midasKills) || 0, glitchKills: Number(s.glitchKills) || 0, cosmeticsUrl: cosmetics.url };
}
// The Midas kills go to the cosmetics server (signed in through Mojang, like a server join), so other players see the gold.
let lastMidasKill = 0;
let midasTimer = null;
function scheduleMidasReport(delay) {
  clearTimeout(midasTimer);
  midasTimer = setTimeout(async () => {
    try {
      const account = await ensureFreshAccount();
      const s = readSettings();
      if (account) await cosmetics.reportStatracks(account, { worn: s.statrack || '', kills: { midas: Number(s.midasKills) || 0, glitch: Number(s.glitchKills) || 0 } });
    } catch {
      // offline or the server is not set up: the next kill tries again
    }
  }, delay);
}

// What the game's settings screen needs: the badge switch, the chosen platform, the linked accounts and your own badge entry.
function gameBadgeSettings(settings) {
  const linked = BADGE_PLATFORMS.filter((id) => settings.socials && settings.socials[id] && settings.socials[id].verified);
  const platform = badgePlatform(settings);
  const me = publicProfile(currentAccount);
  let self = null;
  if (settings.showOwnBadge && me && platform) {
    const url = (settings.socials[platform] && settings.socials[platform].url) || '';
    self = { uuid: me.id, name: me.name, platform, url: PLATFORM_LINK[platform].test(url) ? url : '' };
  }
  return { showOwnBadge: Boolean(settings.showOwnBadge), badgePlatform: platform || '', linked, self };
}
async function writeBridgeConfig(gameDir) {
  const b = startBridge();
  const port = await b.ready;
  const file = path.join(gameDir, 'config', 'creatorlauncher', 'launcher.json');
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(file, JSON.stringify({ port, token: b.token }));
}

// ---------- app lifecycle ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // creatorlauncher://szafka opens the launcher on the wardrobe page (the "Szafka" button in the game's pause menu)
  if (process.defaultApp) app.setAsDefaultProtocolClient('creatorlauncher', process.execPath, [path.resolve(process.argv[1] || '.')]);
  else app.setAsDefaultProtocolClient('creatorlauncher');
  const openFromLink = (argv) => {
    const link = (argv || []).find((a) => /^creatorlauncher:\/\//i.test(a));
    if (!link || !mainWindow || mainWindow.isDestroyed()) return;
    if (/szafka|wardrobe/i.test(link)) send('nav:open', 'skin');
    else if (/sklep|shop/i.test(link)) send('nav:open', 'shop');
  };
  app.on('second-instance', (e, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
      openFromLink(argv);
    }
  });
  app.setAppUserModelId('com.creatorlauncher.app');
  app.whenReady().then(() => {
    // Screen and microphone access only for the recorder window.
    const isRecorder = (wc) => recWindow && !recWindow.isDestroyed() && wc === recWindow.webContents;
    session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
      callback(['media', 'display-capture'].includes(permission) && isRecorder(wc));
    });
    session.defaultSession.setPermissionCheckHandler((wc, permission) => ['media', 'display-capture'].includes(permission) && Boolean(wc) && isRecorder(wc));
    registerIpc();
    createWindow();
    setupUpdater();
    setTimeout(refreshWindowsIcons, 4000);
    startFriendsPoll();
    // a statrack worn but not bought (they used to be free) comes off
    {
      const s = readSettings();
      if (s.statrack && !ownsCosmetic(s, s.statrack)) writeSettings({ statrack: '' });
    }
    // started by a creatorlauncher:// link: open the right page once the window has loaded
    mainWindow.webContents.once('did-finish-load', () => setTimeout(() => {
      const link = process.argv.find((a) => /^creatorlauncher:\/\//i.test(a));
      if (link && /szafka|wardrobe/i.test(link)) send('nav:open', 'skin');
      else if (link && /sklep|shop/i.test(link)) send('nav:open', 'shop');
    }, 1500));
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => {
    quitting = true;
  });
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });
}
