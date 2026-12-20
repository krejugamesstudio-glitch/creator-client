'use strict';
// Developer-only: renders the real UI with mocked data and saves screenshots.
// Run: xvfb-run electron --no-sandbox --use-angle=swiftshader --enable-unsafe-swiftshader test/ui-shot.js
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

const out = path.join(__dirname, 'tmp');
const skin = `data:image/png;base64,${fs.readFileSync(path.join(out, 'skin.png')).toString('base64')}`;
let settings = { language: process.env.LANG_UI || 'pl', versionId: '1.21.1', memoryMb: 4096, hideWhilePlaying: true, showOwnBadge: true, showAllVersions: false, recorderEnabled: true, recorderPreset: '1080p', recorderFps: 60, recorderQuality: 'high', badgePlatform: '', recorderReplay: true, recorderMic: false, socials: { youtube: { handle: '@Monaszi', name: 'Monaszi', url: 'https://www.youtube.com/@Monaszi', verified: true }, kick: { handle: '@monaszi', name: 'monaszi', url: 'https://kick.com/monaszi', verified: true } }, officialNick: 'Monaszi' };
let loggedIn = false;
let localSkin = null;

ipcMain.handle('app:info', () => ({ version: '0.3.0', hasClientId: true, platform: 'win32', totalMemoryMb: 16384, gameDir: '', socialConfigured: { youtube: true, tiktok: false, kick: false, instagram: false } }));
ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:set', (e, p) => (settings = { ...settings, ...p }));
ipcMain.handle('account:get', () => ({ profile: loggedIn ? { id: 'x', name: 'Monaszi', slim: true } : null }));
ipcMain.handle('account:skin', () => (loggedIn ? { dataUrl: skin, slim: true } : null));
ipcMain.handle('skin:getLocal', () => localSkin);
ipcMain.handle('skin:setLocal', (e, s) => (localSkin = s));
ipcMain.handle('versions:list', () => ({
  versions: ['26.4', '26.3', '26.2', '26.1.2', '1.21.11', '1.21.10', '1.21.4', '1.21.1', '1.20.1', '1.16.5'].map((id) => ({ id, curated: true })),
}));
ipcMain.handle('versions:badgeSupported', (e, v) => v === '1.21.1');
const modrinth = require('../src/core/modrinth');
const MODS = '/home/claude/testhome/instances/1.21.1-fabric/mods';
ipcMain.handle('mods:search', (e, a) => modrinth.searchMods({ query: a.query, gameVersion: a.versionId, offset: a.offset }));
ipcMain.handle('mods:list', async () => [...(await modrinth.listMods(MODS)), { filename: 'appleskin.jar', title: 'AppleSkin', version: '3.0.10', enabled: false, builtIn: false }]);
let recState = { armed: true, waiting: false, recording: true, replay: true, elapsed: 83, source: 'Minecraft 26.2', folder: 'C:/Users/Kuba/Videos/Creator Launcher' };
ipcMain.handle('recorder:status', () => recState);
for (const ch of ['win:minimize', 'win:close', 'account:login', 'account:logout', 'shell:openGameDir', 'skin:upload', 'mods:install', 'mods:remove', 'mods:openFolder', 'recorder:install', 'recorder:start', 'recorder:stop', 'recorder:toggle', 'recorder:saveReplay', 'recorder:openFolder', 'shell:openDiscord', 'game:stop', 'shell:openLegal', 'recorder:openPreview', 'official:prepare', 'socials:connect', 'socials:cancel']) ipcMain.handle(ch, () => ({}));
ipcMain.handle('game:play', () => new Promise((r) => setTimeout(() => r({ ok: true, mods: [] }), 2500)));
ipcMain.handle('win:toggleMax', () => true);
ipcMain.handle('coins:redeem', () => ({ ok: true, added: 1000, coins: 1000 }));
let giftAt = 0;
ipcMain.handle('coins:giftStatus', () => ({ next: giftAt ? giftAt + 6 * 3600e3 : 0 }));
ipcMain.handle('coins:gift', () => { giftAt = Date.now(); return { ok: true, added: 25, coins: 1025, next: giftAt + 6 * 3600e3 }; });
ipcMain.handle('shell:openChannel', () => false);
let profiles = [
  { id: 'main', name: 'Moj profil', versionId: '26.2', dir: '26.2-fabric', icon: 0, lastPlayed: new Date(Date.now() - 4 * 864e5).toISOString(), playSeconds: 79200 },
  { id: 'p2', name: 'Kreis BASIC', versionId: '1.21.1', dir: 'p2', icon: 2, lastPlayed: null, playSeconds: 0 },
  { id: 'p3', name: 'Shorty', versionId: '26.2', dir: 'p3', icon: 4, lastPlayed: null, playSeconds: 3600 },
];
ipcMain.handle('profiles:list', () => profiles);
ipcMain.handle('profiles:create', (e, a) => { const p = { id: 'p' + Date.now(), name: a.name, versionId: a.versionId, icon: 1 }; profiles.push(p); return p; });
ipcMain.handle('profiles:update', (e, a) => Object.assign(profiles.find((p) => p.id === a.id), a.patch));
ipcMain.handle('profiles:delete', () => ({ ok: true }));
ipcMain.handle('profiles:worlds', () => [{ name: 'Nowy swiat', modified: new Date().toISOString() }]);
ipcMain.handle('profiles:log', () => '[12:00:01] [Render thread/INFO]: Setting user: Monaszi\n[12:00:03] [Render thread/INFO]: Backend library: LWJGL version 3.3.3');
ipcMain.handle('profiles:openFolder', () => true);
ipcMain.handle('mods:toggle', () => true);
ipcMain.handle('socials:link', () => ({ socials: settings.socials }));
ipcMain.handle('socials:unlink', () => ({ socials: settings.socials }));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1280, height: 720, frame: false, show: true, backgroundColor: '#101216',
    webPreferences: { preload: path.join(__dirname, '..', 'src', 'main', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  win.webContents.on('console-message', (ev) => console.log('[page]', ev.message || '', ev.sourceId || '', ev.lineNumber || ''));
  const shot = async (name) => fs.writeFileSync(path.join(out, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  const js = (code) => win.webContents.executeJavaScript(code);
  await win.loadFile(path.join(__dirname, '..', 'src', 'renderer', 'index.html'));
  await wait(2500);
  await shot('home-guest');
  loggedIn = true;
  await js('location.reload()');
  await wait(3500);
  await shot('home-logged-in');
  await js("document.getElementById('acc-btn').click()");
  await wait(300);
  await shot('home-menu');
  await js("document.body.click(); document.querySelector('[data-view=skin]').click()");
  await wait(2500);
  await shot('skin-view');
  await js("document.querySelector('[data-view=home]').click()");
  await wait(1200);
  await shot('play-idle');
  await js("document.getElementById('btn-play').click()");
  await wait(300);
  win.webContents.send('game:progress', { stage: 'assets', total: 100, doneCount: 45 });
  await wait(500);
  await shot('play-loading');
  await wait(2200);
  win.webContents.send('game:state', { state: 'running' });
  win.webContents.send('game:state', { state: 'ready' });
  await wait(900);
  await shot('play-running');
  win.webContents.send('game:state', { state: 'stopped' });
  await wait(500);
  await js("document.getElementById('btn-shop').click()");
  await wait(800);
  await shot('shop');
  await js("document.getElementById('promo-code').value='TEST1000'; document.getElementById('promo-form').requestSubmit()");
  await wait(700);
  await shot('shop-coins');
  await wait(1500);
  await js("document.getElementById('gift-btn').click()");
  await wait(2200);
  await shot('shop-gift');
  await js("document.getElementById('shop-close').click(); document.querySelector('[data-view=news]').click()");
  await wait(600);
  await shot('news');
  await js("document.getElementById('nav-info').click()");
  await wait(500);
  await shot('info');
  await js("document.getElementById('info-close').click(); document.querySelector('[data-view=home]').click()");
  await wait(300);
  await js("document.getElementById('shop-close').click(); document.getElementById('nav-profiles').click()");
  await wait(400);
  await shot('profiles-nav');
  await js("document.querySelector('.pnav').click()");
  await wait(1500);
  await shot('profile');
  await js("document.getElementById('prof-settings').click()");
  await wait(300);
  await js("document.querySelectorAll('.pm-glyph')[3].click()");
  await wait(800);
  await shot('profile-modal');
  await js("document.getElementById('pm-close').click(); document.querySelector('[data-view=skin]').click()");
  await wait(2000);
  await shot('locker');
  app.quit();
});