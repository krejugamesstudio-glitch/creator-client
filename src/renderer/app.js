// Launcher UI. Talks to the main process only through window.launcher (see preload.js).
// The launcher works without signing in; an account is only needed to start the game
// or to set a skin on the Minecraft account.
import * as skinview3d from 'skinview3d';
import { DirectionalLight, MeshToonMaterial, DataTexture, RedFormat, LinearFilter, Group, Mesh, BoxGeometry, MeshLambertMaterial, CanvasTexture, NearestFilter, Sprite, SpriteMaterial } from 'three';
import { createDog } from './pet-dog.js';
import { createChibi, chibiIcon } from './pet-chibi.js';
import { gildPixels, midasCard, midasLevel, MIDAS_LEVELS } from './midas-skin.js';
import { voxelizeOuterLayer } from './voxel-layer.js';
import pl from './i18n/pl.json';
import en from './i18n/en.json';
import skin1 from './img/skins/mc-1.png';
import skin2 from './img/skins/mc-2.png';
import skin3 from './img/skins/mc-3.png';
import skin4 from './img/skins/mc-4.png';
import skin5 from './img/skins/mc-5.png';
import skinSteve from './img/skins/mc-6.png';
import skinAlex from './img/skins/mc-7.png';

// Default skins supplied by the author. Steve is the default for every player.
const DEFAULT_SKINS = [
  { id: 'steve', dataUrl: skinSteve, slim: false },
  { id: 'alex', dataUrl: skinAlex, slim: true },
  { id: 'd1', dataUrl: skin1, slim: false },
  { id: 'd2', dataUrl: skin2, slim: false },
  { id: 'd3', dataUrl: skin3, slim: true },
  { id: 'd4', dataUrl: skin4, slim: false },
  { id: 'd5', dataUrl: skin5, slim: false },
];
const defaultSkinUrl = skinSteve;

const api = window.launcher;
const LANGS = { pl, en };
const DEFAULT_SKIN = defaultSkinUrl; // bundled as a data: URL
const $ = (id) => document.getElementById(id);

// ---------- background music ----------
// Quiet, from the start screen on; fades to silence while Minecraft runs and comes back after it.
// 100% in the settings is still a background level (MAX_GAIN).
const music = (() => {
  const MAX_GAIN = 0.16;
  const audio = new Audio('music/background.mp3');
  audio.loop = true;
  audio.volume = 0;
  let inGame = false, fadeTimer = 0;
  const target = () => {
    const st = state.settings || {};
    if (st.music === false || inGame) return 0;
    return MAX_GAIN * Math.max(0, Math.min(100, st.musicVolume ?? 30)) / 100;
  };
  function update() {
    const want = target();
    if (want > 0 && audio.paused) audio.play().catch(() => {});
    clearInterval(fadeTimer);
    fadeTimer = setInterval(() => {
      const v = audio.volume, step = 0.01;
      if (Math.abs(v - want) <= step) {
        audio.volume = want;
        clearInterval(fadeTimer);
        if (want === 0) audio.pause();
      } else {
        audio.volume = v + (want > v ? step : -step);
      }
    }, 60);
  }
  return {
    update,
    setGame(running) {
      if (running === inGame) return;
      inGame = running;
      update();
    },
  };
})();

const state = {
  lang: 'pl',
  settings: null,
  info: null,
  profile: null, // null = guest
  accountSkin: null, // { dataUrl, slim } from the Minecraft account
  localSkin: null, // { dataUrl, slim } picked in the Skin tab
  versions: [],
  profiles: [],
  openProfileId: null,
  playing: false,
  busy: false,
  viewer: null,
  previewer: null,
  afterLogin: null,
};

// ---------- text ----------
function t(key, vars = {}) {
  const text = (LANGS[state.lang] && LANGS[state.lang][key]) || en[key] || key;
  return text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}
function applyTexts() {
  document.documentElement.lang = state.lang;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
  for (const el of document.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of document.querySelectorAll('[data-soon]')) {
    let tag = el.querySelector('.soon');
    if (!tag) {
      tag = document.createElement('span');
      tag.className = 'soon';
      el.appendChild(tag);
    }
    tag.textContent = t('nav.soon');
  }
  renderAccount();
  updatePlayButton();
  updateBadgeHint();
  updateRamHint();
  updateSkinHint();
  updateModsSummary();
  renderRecorder();
  renderSocials();
  renderBadgeSettings();
  if (!$('shop-modal').hidden) renderShop();
  if (typeof renderNews === 'function') renderNews();
  renderLocker();
  renderProfileNav();
  fillProfileSelect();
  if (typeof currentView !== 'undefined' && currentView === 'profile') renderProfilePage();
}

// ---------- pixel icons for the sidebar ----------
const ICONS = {
  play: ['..X.....', '..XX....', '..XXX...', '..XXXX..', '..XXXX..', '..XXX...', '..XX....', '..X.....'],
  shirt: ['.XX..XX.', 'XXXXXXXX', 'XXXXXXXX', 'XXXXXXXX', '.XXXXXX.', '.XXXXXX.', '.XXXXXX.', '.XXXXXX.'],
  mods: ['.XX..XX.', 'XXXXXXXX', 'XXXXXXX.', '.XXXXXX.', 'XXXXXXXX', 'XXXXXXXX', '.XXXXXX.', '..X..X..'],
  camera: ['........', 'XXXXX...', 'XXXXX.X.', 'XXXXXXX.', 'XXXXXXX.', 'XXXXX.X.', 'XXXXX...', '........'],
  gear: ['...XX...', '.X.XX.X.', '..XXXX..', 'XXX..XXX', 'XXX..XXX', '..XXXX..', '.X.XX.X.', '...XX...'],
  news: ['XXXXXXX.', 'X.....X.', 'X.XXX.XX', 'X.....XX', 'X.XXX.XX', 'X.....XX', 'XXXXXXXX', '........'],
  info: ['...XX...', '...XX...', '........', '..XXX...', '...XX...', '...XX...', '...XX...', '..XXXX..'],
};
function pixelIcon(name) {
  const rects = [];
  (ICONS[name] || ICONS.news).forEach((row, y) => [...row].forEach((c, x) => {
    if (c === 'X') rects.push(`<rect x="${x}" y="${y}" width="1.02" height="1.02"/>`);
  }));
  return `<svg viewBox="0 0 8 8" fill="currentColor" shape-rendering="crispEdges">${rects.join('')}</svg>`;
}
for (const btn of document.querySelectorAll('.navbtn')) btn.insertAdjacentHTML('afterbegin', pixelIcon(btn.dataset.icon));

// ---------- views ----------
let currentView = 'home';
// ---------- Tablica (board): posts from the client's author ----------
// Design preview: example posts. Later they will come from the shop server, written by the author only.
const BOARD_POSTS = [
  { pin: true, tag: 'news', date: '2026-12-18', title: { pl: 'Witaj na Tablicy!', en: 'Welcome to the Board!' },
    text: { pl: 'Tutaj beda pojawiac sie wszystkie wazne informacje o Creator Client: aktualizacje, eventy, konkursy i plany na przyszlosc.', en: 'All important news about Creator Client will show up here: updates, events, contests and plans.' } },
  { tag: 'event', date: '2026-12-17', title: { pl: 'Zimowy Turniej Youtuberow', en: 'Winter YouTubers Tournament' },
    text: { pl: 'Szykujemy turniej dla tworcow. Zapisy ruszaja wkrotce na naszym Discordzie, zostaw powiadomienia wlaczone!', en: 'We are preparing a tournament for creators. Sign-ups open soon on our Discord, keep notifications on!' } },
  { tag: 'idea', date: '2026-12-15', title: { pl: 'Co dodac w nastepnej wersji?', en: 'What should come next?' },
    text: { pl: 'Piszcie pomysly na Discordzie: nowe kosmetyki, tla do launchera, funkcje dla nagrywajacych.', en: 'Send your ideas on Discord: new cosmetics, launcher backgrounds, features for recording.' } },
];
function renderBoard() {
  const lang = state.lang === 'pl' ? 'pl' : 'en';
  const box = $('bd-list');
  box.innerHTML = BOARD_POSTS.map((p) => {
    const d = new Date(`${p.date}T12:00:00`).toLocaleDateString(lang === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    return `<article class="bd-post${p.pin ? ' pinned' : ''}">
      <div class="bd-post-top"><span class="bd-tag ${p.tag}">${esc(t(`board.tag.${p.tag}`))}</span>${p.pin ? `<span class="bd-pin">${esc(t('board.pinned'))}</span>` : ''}<span class="grow"></span><span class="bd-date">${esc(d)}</span></div>
      <h3>${esc(p.title[lang])}</h3>
      <p>${esc(p.text[lang])}</p>
      <div class="bd-author"><canvas class="bd-head-skin" width="8" height="8"></canvas><b>Monaszi</b><span>${esc(t('board.author'))}</span></div>
    </article>`;
  }).join('') + `<div class="bd-note">${esc(t('board.sample'))}</div>`;
  for (const c of box.querySelectorAll('.bd-head-skin')) drawHead(c, activeSkin().dataUrl);
}
function showView(name) {
  currentView = name;
  for (const view of ['home', 'news', 'skin', 'mods', 'recorder', 'settings', 'profile', 'board']) $(`view-${view}`).hidden = view !== name;
  if (name === 'board') renderBoard();
  for (const btn of document.querySelectorAll('.navbtn[data-view]')) btn.classList.toggle('active', btn.dataset.view === name);
  $('nav-profiles').classList.toggle('active', name === 'profile' || name === 'mods');
  renderProfileNav();
  if (name === 'skin') setupPreviewer();
  if (name === 'mods') openMods();
  if (name === 'recorder') refreshRecorder();
  if (name === 'home') updateModsSummary();
  if (name === 'skin') renderLocker();
  if (name === 'settings') renderBadgeSettings();
  if (name === 'news') renderNews();
  // the top tabs (Graj / Co nowego / Ranking / Pomoc) belong to these three pages
  $('home-head').hidden = !['home', 'news'].includes(name);
  for (const tab of document.querySelectorAll('.htab')) tab.classList.toggle('on', tab.dataset.htab === name);
  // page change: the new page slides in softly
  const page = $(`view-${name}`);
  page.classList.remove('enter');
  void page.offsetWidth;
  page.classList.add('enter');
  pauseHiddenViewers();
}
function pauseHiddenViewers() {
  if (state.viewer) state.viewer.renderPaused = document.hidden || currentView !== 'home';
  if (state.previewer) state.previewer.renderPaused = document.hidden || currentView !== 'skin';
}
for (const btn of document.querySelectorAll('.navbtn[data-view]')) btn.addEventListener('click', () => showView(btn.dataset.view));
$('btn-min').addEventListener('click', () => api.minimize());
api.onMaxChanged(() => {
});
for (const b of document.querySelectorAll('[data-channel]')) {
  b.addEventListener('click', async () => {
    sfx('soft');
    b.classList.remove('pop');
    void b.offsetWidth;
    b.classList.add('pop');
    const ok = await api.openChannel(b.dataset.channel);
    if (!ok) b.title = t('channel.soon');
  });
}
$('btn-close').addEventListener('click', () => api.close());
// The launcher "sleeps" when hidden (e.g. while playing): no 3D rendering.
document.addEventListener('visibilitychange', pauseHiddenViewers);

function errorText(res) {
  const code = (res && res.error) || 'UNKNOWN';
  const detail = (res && res.detail) || code;
  if (code.startsWith('JAVA_UNAVAILABLE') || /^JAVA_UNAVAILABLE/.test(detail)) return t('error.JAVA_UNAVAILABLE');
  const key = `error.${code}`;
  if (code !== 'UNKNOWN' && (LANGS[state.lang][key] || en[key])) return t(key);
  return t('error.UNKNOWN', { detail });
}

// ---------- account ----------
function renderAccount() {
  const p = state.profile;
  const name = p ? p.name : t('home.guest');
  $('player-name').textContent = name;
  $('preview-name').textContent = name;
  // Next to the nick: the icon of the chosen linked platform (the same one shown in the game).
  const platform = state.settings ? badgePlatform() : '';
  const showBadge = Boolean(p) && state.settings && state.settings.showOwnBadge && Boolean(platform);
  $('name-badge').hidden = !showBadge;
  if (platform) $('name-badge').src = `img/social/${platform}.png`;
  $('badge-label').hidden = !showBadge;
  $('btn-logout').hidden = !p;
  $('btn-settings-login').hidden = Boolean(p);
  $('account-line').textContent = p ? t('account.loggedAs', { name: p.name }) : t('account.notLogged');
  // "Playing as" selector
  $('acc-name').textContent = p ? p.name : t('home.guest');
  // signed out: "Gosc" with the Microsoft logo (not a head, there is no account yet)
  $('acc-sub').textContent = p ? t('account.minecraft') : t('account.signInMs');
  $('acc-login').textContent = p ? t('account.add') : t('account.login');
  $('acc-logout').hidden = !p;
  $('acc-btn').classList.toggle('guest', !p);
  $('acc-head').hidden = !p;
  $('acc-ms').hidden = Boolean(p);
  if (p) drawHead($('acc-head'), activeSkin().dataUrl);
}

// The account menu: every saved Minecraft account; click one to play as it, x to remove it from the launcher.
async function renderAccountList() {
  const box = $('acc-list');
  const list = await api.listAccounts();
  box.innerHTML = '';
  for (const a of list) {
    const row = document.createElement('div');
    row.className = `acc-item${a.active ? ' on' : ''}`;
    const head = document.createElement('canvas');
    head.width = 8;
    head.height = 8;
    const name = document.createElement('span');
    name.textContent = a.name;
    const x = document.createElement('button');
    x.className = 'acc-x';
    x.textContent = '×';
    x.title = t('account.remove');
    row.append(head, name, x);
    drawHead(head, DEFAULT_SKIN);
    if (a.skinUrl) api.getAccountSkin({ id: a.id }).then((s) => s && drawHead(head, s.dataUrl));
    row.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (a.active) return void ($('acc-menu').hidden = true);
      row.classList.add('busy');
      const res = await api.switchAccount({ id: a.id });
      $('acc-menu').hidden = true;
      await setProfile(res && res.profile ? res.profile : null);
    });
    x.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!x.classList.contains('sure')) {
        x.classList.add('sure');
        x.textContent = t('account.removeSure');
        setTimeout(() => {
          x.classList.remove('sure');
          x.textContent = '×';
        }, 2500);
        return;
      }
      const res = await api.removeAccount({ id: a.id });
      await setProfile(res && res.profile ? res.profile : null);
      renderAccountList();
    });
    box.appendChild(row);
  }
}

// Draws the 8x8 face (plus hat layer) of a skin.
function drawHead(canvas, dataUrl) {
  if (!canvas || !dataUrl) return;
  const img = new Image();
  img.onload = () => {
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, 8, 8);
    g.drawImage(img, 8, 8, 8, 8, 0, 0, 8, 8);
    if (img.height >= 64 || img.height === 32) g.drawImage(img, 40, 8, 8, 8, 0, 0, 8, 8);
  };
  img.src = dataUrl;
}

$('acc-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  if (!state.profile) {
    // nobody signed in: go straight to the Microsoft sign-in
    $('acc-menu').hidden = true;
    openLogin();
    return;
  }
  $('acc-menu').hidden = !$('acc-menu').hidden;
  if (!$('acc-menu').hidden) renderAccountList();
});
$('acc-menu').addEventListener('click', (e) => e.stopPropagation());
document.addEventListener('click', () => ($('acc-menu').hidden = true));
$('acc-login').addEventListener('click', () => {
  $('acc-menu').hidden = true;
  openLogin(state.profile ? 'login.addAccount' : 'login.subtitle');
});
$('acc-logout').addEventListener('click', async () => {
  await api.logout();
  $('acc-menu').hidden = true;
  // another saved account (if any) becomes active
  const next = await api.getAccount();
  await setProfile(next && next.profile ? next.profile : null);
});

function openLogin(reasonKey = 'login.subtitle', afterLogin = null) {
  state.afterLogin = afterLogin;
  $('login-reason').textContent = t(reasonKey);
  $('login-error').hidden = true;
  if (!state.info.hasClientId) {
    $('login-error').textContent = t('error.NO_CLIENT_ID');
    $('login-error').hidden = false;
  }
  $('login-modal').hidden = false;
}
function closeLogin() {
  $('login-modal').hidden = true;
  state.afterLogin = null;
}
$('btn-login-close').addEventListener('click', closeLogin);
$('login-modal').addEventListener('click', (e) => {
  if (e.target === $('login-modal')) closeLogin();
});
$('btn-settings-login').addEventListener('click', () => openLogin());

$('btn-login').addEventListener('click', async () => {
  const btn = $('btn-login');
  const err = $('login-error');
  err.hidden = true;
  btn.disabled = true;
  btn.firstElementChild.textContent = t('login.working');
  const res = await api.login();
  btn.disabled = false;
  btn.firstElementChild.textContent = t('login.button');
  if (res && res.profile) {
    const next = state.afterLogin;
    $('login-modal').hidden = true;
    state.afterLogin = null;
    await setProfile(res.profile);
    if (next) next();
  } else {
    err.textContent = errorText(res);
    err.hidden = false;
  }
});

async function setProfile(profile) {
  state.profile = profile;
  state.accountSkin = profile ? await api.getSkin() : null;
  renderAccount();
  refreshSkins();
  updateSkinHint();
}

// ---------- skins ----------
function activeSkin() {
  // nobody signed in: always Steve, until you sign in with Microsoft
  if (!state.profile) return { dataUrl: DEFAULT_SKIN, slim: false };
  return state.localSkin || state.accountSkin || { dataUrl: DEFAULT_SKIN, slim: false }; // Steve
}
// While the game runs and the launcher is in the background, it goes quiet: the 3D characters stop drawing
// and every animation is paused, so the game gets the computer's full power. Back to normal as soon as you return.
const allViewers = [];
function updateQuiet() {
  const away = !document.hasFocus() || document.hidden;
  const quiet = away && Boolean(state.playing || state.gameReady);
  document.body.classList.toggle('quiet', quiet);
  for (const v of allViewers) v.renderPaused = quiet;
}
window.addEventListener('blur', updateQuiet);
window.addEventListener('focus', updateQuiet);
document.addEventListener('visibilitychange', updateQuiet);
function makeViewer(canvas, width, height, onClick = null) {
  // drawn at 2x (or the screen's own density if higher) so the pixels of the skin stay sharp
  const viewer = new skinview3d.SkinViewer({ canvas, width, height, pixelRatio: Math.max(3, Math.ceil((window.devicePixelRatio || 1) * 2)) });
  allViewers.push(viewer);
  viewer.fov = 40;
  viewer.zoom = 0.82;
  viewer.autoRotate = false; // stands still and breathes; drag to rotate
  viewer.controls.enableZoom = false;
  viewer.controls.enablePan = false;
  // turn left/right only, never up/down
  viewer.controls.minPolarAngle = Math.PI / 2;
  viewer.controls.maxPolarAngle = Math.PI / 2;
  viewer.animation = posedAnimation(viewer);
  // scene light (see SCENE_LIGHT): fill + key light from the upper left + coloured light from the side and from below
  viewer.globalLight.intensity = 1.5;
  viewer.cameraLight.intensity = 0.2;
  const key = new DirectionalLight(0xffffff, 2);
  key.position.set(-30, 35, 25);
  const rim = new DirectionalLight(0xffffff, 0);
  rim.position.set(140, 30, -90);
  const under = new DirectionalLight(0xffffff, 0);
  under.position.set(10, -60, 30);
  viewer.camera.add(key, rim, under);
  viewer.lights = { key, rim, under };
  viewer.playerWrapper.rotation.y = 0; // 0.15.5: front-facing
  // A click (not a drag) runs onClick (the home character opens the wardrobe).
  let down = null;
  canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
  canvas.addEventListener('pointerup', (e) => {
    if (onClick && down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) onClick();
    down = null;
  });
  return viewer;
}
// Our own relaxed pose (arms along the body, weight on one leg, head turned a little).
// When you turn the character with the mouse, arms and legs swing a bit and settle (inertia).
function posedAnimation(viewer) {
  let prevAz = null;
  let prevT = 0;
  let swing = 0;
  let idle = null;
  return new skinview3d.FunctionAnimation((player, t) => {
    const s = player.skin;
    const dt = Math.max(0.001, t - prevT);
    prevT = t;
    const az = viewer && viewer.controls && viewer.controls.getAzimuthalAngle ? viewer.controls.getAzimuthalAngle() : 0;
    let vel = 0;
    if (prevAz !== null) {
      let d = az - prevAz;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      vel = d / dt;
    }
    prevAz = az;
    // spring towards the turning speed, so the limbs lag behind and then settle
    const target = Math.max(-1, Math.min(1, vel * 0.18));
    swing += (target - swing) * Math.min(1, dt * 7);
    const br = Math.sin(t * 1.9); // one breath ~3.3 s
    const breath = br * 0.045;
    player.position.y = (br + 1) * 0.12; // chest rises a little
    s.body.scale && (s.body.scale.z = 1 + (br + 1) * 0.02);
    // relaxed stance: weight on the right leg, head a little down and to the side, one hand slightly forward
    s.head.rotation.x = 0.05 + Math.sin(t * 1.1) * 0.025;
    s.head.rotation.y = Math.sin(t * 0.6) * 0.06 - swing * 0.35; // 0.15.5: stands facing you
    s.head.rotation.z = 0.05;
    s.body.rotation.y = 0;
    s.body.rotation.z = -0.02 + Math.sin(t * 2) * 0.01;
    // stance (0.15.3): feet a little apart, arms loose and slightly away from the body, left hand a bit forward
    s.rightArm.rotation.x = 0.1 + breath + swing * 0.22;
    s.rightArm.rotation.z = -0.17 - (br + 1) * 0.025 - Math.abs(swing) * 0.1;
    s.leftArm.rotation.x = -0.2 - breath - swing * 0.22;
    s.leftArm.rotation.z = 0.15 + (br + 1) * 0.025 + Math.abs(swing) * 0.1;
    s.rightLeg.rotation.x = 0.06 - swing * 0.18;
    s.rightLeg.rotation.z = -0.09;
    s.leftLeg.rotation.x = -0.06 + swing * 0.18;
    s.leftLeg.rotation.z = 0.09;
    s.rightArm.position.y = -2;
    s.leftArm.position.y = -2;
    player.position.x = 0;
    // Wardrobe only: a happy hop and a full turn after you change the skin
    const c = viewer && viewer.celebrateAt ? (performance.now() - viewer.celebrateAt) / 1400 : 2;
    const celebrating = c >= 0 && c < 1;
    // small reflexes now and then: a deep breath, a look around, a weight shift, a head tilt; and blinking
    if (!celebrating) {
      if (idle === null || t < idle.t0 - 30) idle = { type: null, t0: t + 3 + Math.random() * 4, dur: 0 };
      if (idle.type === null && t >= idle.t0) {
        const pick = IDLE_MOVES[Math.floor(Math.random() * IDLE_MOVES.length)];
        idle = { type: pick.type, t0: t, dur: pick.dur, side: Math.random() < 0.5 ? -1 : 1 };
      }
      if (idle.type) {
        const k = (t - idle.t0) / idle.dur;
        if (k >= 1) idle = { type: null, t0: t + 4 + Math.random() * 7, dur: 0 };
        else idleMove(s, player, idle, k);
      }
    }
    blinkStep(viewer, t);
    if (c >= 0 && c < 1) {
      const hop = Math.sin(Math.min(1, c / 0.5) * Math.PI);
      const hop2 = c > 0.5 ? Math.sin(Math.min(1, (c - 0.5) / 0.3) * Math.PI) * 0.45 : 0;
      player.position.y += (hop + hop2) * 3.5;
      const turn = Math.min(1, Math.max(0, (c - 0.08) / 0.75));
      player.rotation.y = (1 - Math.cos(turn * Math.PI)) * Math.PI;
      const cheer = Math.sin(c * Math.PI);
      s.rightArm.rotation.z = -0.1 - cheer * 2.2;
      s.leftArm.rotation.z = 0.1 + cheer * 2.2;
      s.rightArm.rotation.x = Math.sin(c * 22) * 0.25 * cheer;
      s.leftArm.rotation.x = -Math.sin(c * 22) * 0.25 * cheer;
      s.rightLeg.rotation.x = -(hop + hop2) * 0.45;
      s.leftLeg.rotation.x = (hop + hop2) * 0.3;
      s.head.rotation.x = -cheer * 0.35;
    } else if (player.rotation.y) {
      player.rotation.y = 0;
    }
  });
}
// ---------- idle reflexes ----------
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const bump = (k, a, b) => Math.sin(Math.PI * smooth((k - a) / (b - a))); // 0 -> 1 -> 0 between a and b
const IDLE_MOVES = [
  { type: 'breath', dur: 3.0 },
  { type: 'breath', dur: 3.0 },
  { type: 'look', dur: 3.4 },
  { type: 'shift', dur: 2.8 },
  { type: 'tilt', dur: 2.0 },
];
function idleMove(s, player, m, k) {
  if (m.type === 'breath') {
    // a deep breath: chest out, shoulders up, head a bit up... then a slow exhale with the arms sinking lower
    const inhale = bump(k, 0, 0.62);
    const exhale = bump(k, 0.45, 1);
    s.body.scale.z += 0.07 * inhale;
    player.position.y += 0.45 * inhale - 0.15 * exhale;
    s.rightArm.position.y += 0.45 * inhale - 0.35 * exhale;
    s.leftArm.position.y += 0.45 * inhale - 0.35 * exhale;
    s.rightArm.rotation.z += 0.06 * inhale + 0.1 * exhale;
    s.leftArm.rotation.z -= 0.06 * inhale + 0.1 * exhale;
    s.rightArm.rotation.x += 0.08 * inhale;
    s.leftArm.rotation.x += 0.08 * inhale;
    s.head.rotation.x += -0.14 * inhale + 0.08 * exhale;
  } else if (m.type === 'look') {
    // looks to one side, then the other, and back
    const e = bump(k, 0, 1);
    const yaw = Math.sin(k * Math.PI * 2) * 0.38 * m.side * e;
    s.head.rotation.y += yaw;
    s.body.rotation.y += yaw * 0.12;
    s.head.rotation.x += 0.05 * e;
  } else if (m.type === 'shift') {
    // moves the weight onto the other leg for a moment
    const e = bump(k, 0, 1);
    player.position.x += 0.45 * m.side * e;
    s.body.rotation.z -= 0.05 * m.side * e;
    s.rightLeg.rotation.z += 0.05 * m.side * e;
    s.leftLeg.rotation.z += 0.05 * m.side * e;
    s.head.rotation.z += 0.04 * m.side * e;
  } else if (m.type === 'tilt') {
    // a short curious head tilt
    const e = bump(k, 0, 1);
    s.head.rotation.z += 0.2 * m.side * e;
    s.head.rotation.x += 0.06 * e;
  }
}
// Blinking: the eyes are found on the face of the skin (pixels that are not skin colour or hair in the eye rows)
// and are painted over with the skin colour for a moment, with a darker line where the eye closes.
const colorDist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
function mostCommon(list) {
  const n = new Map();
  for (const c of list) {
    const key = c.slice(0, 3).join(',');
    n.set(key, (n.get(key) || 0) + 1);
  }
  let best = null, max = 0;
  for (const [key, v] of n) if (v > max) [best, max] = [key, v];
  return best ? best.split(',').map(Number) : null;
}
function prepareBlink(viewer) {
  viewer.blink = null;
  const canvas = viewer.skinCanvas;
  if (!canvas || canvas.width !== 64) return;
  const g = canvas.getContext('2d');
  const open = g.getImageData(8, 8, 8, 8); // front of the head
  const at = (x, y) => Array.from(open.data.slice((y * 8 + x) * 4, (y * 8 + x) * 4 + 4));
  const hair = mostCommon([0, 1].flatMap((y) => [0, 1, 2, 3, 4, 5, 6, 7].map((x) => at(x, y))));
  const notHair = (c) => !hair || colorDist(c, hair) >= 45;
  // skin colour: the most common colour around the eyes (rows 2-5, above any beard or mouth) that is not hair
  const skinTone = mostCommon([2, 3, 4, 5].flatMap((y) => [0, 1, 2, 3, 4, 5, 6, 7].map((x) => at(x, y))).filter((c) => c[3] > 200 && notHair(c)));
  if (!skinTone) return;
  // the hat layer may cover the eyes: then a blink would not show
  const hat = g.getImageData(40, 8, 8, 8).data;
  const visible = (x, y) => at(x, y)[3] > 200 && hat[(y * 8 + x) * 4 + 3] <= 20;
  // eye rows: a strong contrast (eye white or pupil) on both the left (x 0-2) and the right (x 5-7) side of the face,
  // so a mouth in the middle or a blush on the cheeks is not taken for eyes
  const strong = (x, y) => visible(x, y) && notHair(at(x, y)) && colorDist(at(x, y), skinTone) > 100;
  const rows = [];
  for (let y = 2; y <= 6; y++) {
    if ([0, 1, 2].some((x) => strong(x, y)) && [5, 6, 7].some((x) => strong(x, y))) rows.push(y);
  }
  // eyes are the top-most run of such rows (a beard or a mouth lower down is a separate run)
  while (rows.length > 1 && rows[rows.length - 1] !== rows[0] + rows.length - 1) rows.pop();
  if (!rows.length || rows.length > 3) return; // no clear pair of eyes: no blink
  const eye = [];
  for (const y of rows) {
    for (const x of [0, 1, 2, 5, 6, 7]) { // never the middle (nose)
      if (visible(x, y) && notHair(at(x, y)) && colorDist(at(x, y), skinTone) > 60) eye.push([x, y]);
    }
  }
  if (!eye.length) return;
  // the eyelid takes the colour from above each eye pixel (same column), skipping eyebrows and hair
  const lidOf = (x) => {
    for (let y = rows[0] - 1; y >= 0; y--) {
      const c = at(x, y);
      if (visible(x, y) && notHair(c)) return c;
    }
    return skinTone;
  };
  const paint = (img, x, y, col, mix = 1) => {
    const o = (y * 8 + x) * 4;
    for (let i = 0; i < 3; i++) img.data[o + i] = Math.round(img.data[o + i] * (1 - mix) + col[i] * mix);
    img.data[o + 3] = 255;
  };
  // stages of the lid coming down: open, ..., closed (one more in-between stage for one-row eyes)
  const stages = [open];
  const last = rows[rows.length - 1];
  const lidRow = (x, y) => (y === last && rows.length > 1 ? lidOf(x).map((v) => v * 0.9) : lidOf(x)); // a soft crease at the bottom
  if (rows.length === 1) {
    const half = new ImageData(new Uint8ClampedArray(open.data), 8, 8);
    for (const [x, y] of eye) paint(half, x, y, lidRow(x, y), 0.6);
    stages.push(half);
  }
  for (let k = 1; k <= rows.length; k++) {
    const img = new ImageData(new Uint8ClampedArray(open.data), 8, 8);
    for (const [x, y] of eye) if (rows.indexOf(y) < k) paint(img, x, y, lidRow(x, y));
    stages.push(img);
  }
  viewer.blink = { stages, shown: 0, next: 0, anim: null };
}
// A blink: the lids slide down, stay shut a moment and open again. Now and then a double blink or a short squint.
function blinkLevel(anim, t) {
  const k = (t - anim.t0) / anim.dur;
  if (k >= 1) return -1;
  if (anim.type === 'squint') return 0.5 * Math.sin(Math.PI * Math.min(1, k * 1.6)) ** 0.5 * (k < 0.8 ? 1 : (1 - k) / 0.2);
  if (k < 0.3) return k / 0.3;
  if (k < 0.55) return 1;
  return (1 - k) / 0.45;
}
function blinkStep(viewer, t) {
  const b = viewer && viewer.blink;
  if (!b || !viewer.skinTexture) return;
  if (!b.next) b.next = t + 1.5 + Math.random() * 3;
  if (!b.anim && t >= b.next) {
    const r = Math.random();
    b.anim = { type: r < 0.12 ? 'squint' : 'blink', t0: t, dur: r < 0.12 ? 1.1 : 0.22 };
    b.next = r > 0.82 ? t + 0.42 : t + 2.5 + Math.random() * 4.5; // r > 0.82: blinks twice
  }
  let level = 0;
  if (b.anim) {
    level = blinkLevel(b.anim, t);
    if (level < 0) {
      b.anim = null;
      level = 0;
    }
  }
  const n = b.stages.length - 1;
  const stage = Math.max(0, Math.min(n, Math.round(level * n)));
  if (stage !== b.shown) {
    b.shown = stage;
    viewer.skinCanvas.getContext('2d').putImageData(b.stages[stage], 8, 8);
    viewer.skinTexture.needsUpdate = true;
  }
}
async function applySkin(viewer) {
  if (!viewer) return;
  const skin = activeSkin();
  try {
    await viewer.loadSkin(skin.dataUrl, { model: skin.slim ? 'slim' : 'default' });
    finishSkin(viewer);
  } catch {
    // a broken image just keeps the previous skin
  }
}
function setupViewer() {
  if (state.viewer) return;
  try {
    state.viewer = makeViewer($('skin'), 330, 400, () => showView('skin'));
    lightForBackground((state.settings && state.settings.heroBg) || 'birch');
    state.viewer.zoom = 0.93;
  } catch {
    state.viewer = null; // no WebGL: the launcher still works, just without the 3D model
  }
  applySkin(state.viewer);
}
function setupPreviewer() {
  if (!state.previewer) {
    try {
      state.previewer = makeViewer($('skin-preview'), 300, 400);
    } catch {
      state.previewer = null;
    }
  }
  applySkin(state.previewer);
  renderModel();
  renderSkinLibrary();
  updatePreviewPet();
}
function refreshSkins() {
  applySkin(state.viewer);
  applySkin(state.previewer);
  renderModel();
  renderSkinLibrary();
  drawHead($('acc-head'), activeSkin().dataUrl);
}
function renderModel() {
  const slim = activeSkin().slim;
  for (const b of document.querySelectorAll('#skin-model button')) b.classList.toggle('on', (b.dataset.model === 'slim') === slim);
}
function updateSkinHint(text) {
  const hint = $('skin-hint');
  if (!hint) return;
  hint.classList.remove('ok');
  if (text) {
    hint.textContent = text;
    hint.classList.toggle('ok', text.startsWith('✔'));
    return;
  }
  if (!state.localSkin) hint.textContent = '';
  else hint.textContent = state.profile ? t('skin.previewOnly') : t('skin.needLogin');
}

$('skin-file').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = reader.result;
    const img = new Image();
    img.onload = async () => {
      if (img.width !== 64 || (img.height !== 64 && img.height !== 32)) {
        updateSkinHint(t('error.SKIN_INVALID'));
        return;
      }
      const list = savedSkins();
      if (!list.some((x) => x.dataUrl === dataUrl)) list.unshift({ id: `s${Date.now()}`, dataUrl, slim: activeSkin().slim });
      storeSavedSkins(list.slice(0, 24));
      await selectSkin({ dataUrl, slim: activeSkin().slim });
    };
    img.onerror = () => updateSkinHint(t('error.SKIN_INVALID'));
    img.src = dataUrl;
  };
  reader.readAsDataURL(file);
});

// Add a skin by nickname: the current skin of that Minecraft account (from Mojang).
$('nick-skin-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nick = $('nick-skin-input').value.trim();
  const msg = $('nick-skin-msg');
  msg.classList.remove('bad');
  if (!/^[A-Za-z0-9_]{1,16}$/.test(nick)) {
    msg.classList.add('bad');
    msg.textContent = t('skin.nickBad');
    return;
  }
  $('nick-skin-btn').disabled = true;
  msg.textContent = t('skin.nickLoading');
  const res = await api.skinFromNick({ nick });
  $('nick-skin-btn').disabled = false;
  if (!res || res.error) {
    msg.classList.add('bad');
    msg.textContent = t(`skin.nick_${(res && res.error) || 'NETWORK'}`);
    return;
  }
  const list = savedSkins();
  if (!list.some((x) => x.dataUrl === res.dataUrl)) list.unshift({ id: `s${Date.now()}`, dataUrl: res.dataUrl, slim: res.slim, name: res.name });
  storeSavedSkins(list.slice(0, 24));
  $('nick-skin-input').value = '';
  msg.textContent = t('skin.nickOk', { name: res.name });
  await selectSkin({ dataUrl: res.dataUrl, slim: res.slim });
  renderSkinLibrary();
});
for (const b of document.querySelectorAll('#skin-model button')) {
  b.addEventListener('click', async () => {
    const slim = b.dataset.model === 'slim';
    // The model choice belongs to the skin being previewed (a picked file, or the account skin).
    state.localSkin = await api.setLocalSkin({ dataUrl: activeSkin().dataUrl, slim });
    refreshSkins();
    updateSkinHint();
  });
}

async function uploadSkin() {
  const btn = $('btn-skin-upload');
  btn.disabled = true;
  btn.firstElementChild.textContent = t('skin.uploading');
  const skin = activeSkin();
  const res = await api.uploadSkin({ dataUrl: skin.dataUrl, slim: skin.slim });
  btn.disabled = false;
  btn.firstElementChild.textContent = t('skin.upload');
  if (res && res.ok) {
    await api.setLocalSkin(null);
    state.localSkin = null;
    state.accountSkin = await api.getSkin();
    refreshSkins();
    updateSkinHint(t('skin.uploaded'));
  } else {
    updateSkinHint(errorText(res));
  }
}
$('btn-skin-upload').addEventListener('click', () => {
  if (!state.profile) openLogin('skin.needLogin', uploadSkin);
  else uploadSkin();
});
// ---------- skin library (saved + default skins) ----------
function savedSkins() {
  try {
    return JSON.parse(localStorage.getItem('savedSkins') || '[]');
  } catch {
    return [];
  }
}
function storeSavedSkins(list) {
  try {
    localStorage.setItem('savedSkins', JSON.stringify(list));
  } catch {
    // storage full or unavailable: the list just is not remembered
  }
}
async function selectSkin(skin) {
  const saved = await api.setLocalSkin(skin);
  if (saved && saved.error) {
    updateSkinHint(errorText(saved));
    return;
  }
  state.localSkin = saved;
  refreshSkins();
  updateSkinHint();
  // in the wardrobe the character is happy about the new skin
  if (currentView === 'skin' && state.previewer) state.previewer.celebrateAt = performance.now() + 120;
}

// Flat front view of a skin for the tiles.
function skinFront(dataUrl, slim, canvas) {
  const img = new Image();
  img.onload = () => {
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, canvas.width, canvas.height);
    const s = canvas.width / 16;
    const old = img.height === 32;
    const arm = slim ? 3 : 4;
    const part = (sx, sy, w, h, dx, dy) => g.drawImage(img, sx, sy, w, h, dx * s, dy * s, w * s, h * s);
    part(8, 8, 8, 8, 4, 0); // head
    part(20, 20, 8, 12, 4, 8); // body
    part(44, 20, arm, 12, 4 - arm, 8); // right arm
    if (old) part(44, 20, arm, 12, 12, 8);
    else part(36, 52, arm, 12, 12, 8); // left arm
    part(4, 20, 4, 12, 4, 20); // right leg
    if (old) part(4, 20, 4, 12, 8, 20);
    else part(20, 52, 4, 12, 8, 20); // left leg
    part(40, 8, 8, 8, 4, 0); // hat layer
    if (!old) {
      part(20, 36, 8, 12, 4, 8);
      part(4, 36, 4, 12, 4, 20);
      part(4, 52, 4, 12, 8, 20);
    }
  };
  img.src = dataUrl;
}

// 3D pictures of skins for the wardrobe tiles: one hidden viewer renders them one by one (cached).
const thumbCache = new Map();
let thumbViewer = null;
let thumbQueue = Promise.resolve();
function skinThumb3d(skin) {
  const key = `${skin.slim ? 's' : 'c'}:${skin.dataUrl}`;
  if (thumbCache.has(key)) return thumbCache.get(key);
  const job = (thumbQueue = thumbQueue.then(async () => {
    try {
      if (!thumbViewer) {
        const canvas = document.createElement('canvas');
        thumbViewer = new skinview3d.SkinViewer({ canvas, width: 200, height: 260, preserveDrawingBuffer: true });
        thumbViewer.renderPaused = true;
        thumbViewer.fov = 30;
        thumbViewer.zoom = 1.25;
        thumbViewer.globalLight.intensity = 3;
        thumbViewer.cameraLight.intensity = 0.6;
        thumbViewer.playerWrapper.rotation.y = 0.42;
        thumbViewer.playerObject.position.y = -5;
      }
      await thumbViewer.loadSkin(skin.dataUrl, { model: skin.slim ? 'slim' : 'default' });
      finishSkin(thumbViewer);
      const s = thumbViewer.playerObject.skin;
      s.leftArm.rotation.z = 0.12;
      s.rightArm.rotation.z = -0.12;
      thumbViewer.render();
      return thumbViewer.canvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }));
  thumbCache.set(key, job);
  return job;
}
function skinTile(skin, { removable } = {}) {
  const tile = document.createElement('button');
  tile.className = 'skin-tile';
  if (activeSkin().dataUrl === skin.dataUrl) tile.classList.add('on');
  const img = document.createElement('img');
  img.className = 'skin-3d';
  img.alt = '';
  skinThumb3d(skin).then((url) => {
    if (url) img.src = url;
    else {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 128;
      skinFront(skin.dataUrl, skin.slim, c);
      img.replaceWith(c);
    }
  });
  tile.appendChild(img);
  tile.addEventListener('click', () => selectSkin({ dataUrl: skin.dataUrl, slim: skin.slim }));
  if (removable) {
    const x = document.createElement('span');
    x.className = 'tile-x';
    x.textContent = '✕';
    x.title = t('mods.remove');
    x.addEventListener('click', (e) => {
      e.stopPropagation();
      storeSavedSkins(savedSkins().filter((v) => v.id !== skin.id));
      renderSkinLibrary();
    });
    tile.appendChild(x);
  }
  return tile;
}

function renderSkinLibrary() {
  const saved = $('saved-skins');
  const defaults = $('default-skins');
  if (!saved || !defaults) return;
  saved.innerHTML = '';
  const add = document.createElement('button');
  add.className = 'skin-tile add';
  add.innerHTML = '<b>+</b>';
  const label = document.createElement('span');
  label.textContent = t('skin.add');
  add.appendChild(label);
  add.addEventListener('click', () => $('skin-file').click());
  saved.appendChild(add);
  if (state.accountSkin) saved.appendChild(skinTile(state.accountSkin));
  for (const skin of savedSkins()) saved.appendChild(skinTile(skin, { removable: true }));
  defaults.innerHTML = '';
  for (const skin of DEFAULT_SKINS) defaults.appendChild(skinTile(skin));
}

// ---------- versions (for creating / editing profiles) ----------
async function loadVersions() {
  const res = await api.listVersions();
  state.versions = res.versions || [];
}
function fillVersionSelect(select, current) {
  const list = state.versions.filter((v) => $('pm-all').checked || v.curated || v.id === current);
  select.innerHTML = '';
  if (!list.length) {
    select.appendChild(new Option(t('home.loadingVersions'), ''));
    return;
  }
  for (const v of list) select.appendChild(new Option(v.id, v.id));
  select.value = list.some((v) => v.id === current) ? current : list.some((v) => v.id === '26.2') ? '26.2' : list[0].id;
}

// ---------- profiles ----------
const PROFILE_GLYPHS = ['heart', 'star', 'crown', 'sword', 'pickaxe', 'house', 'tree', 'flame', 'gem', 'bolt', 'camera'];
const PROFILE_COLORS = ['#3f9e4c', '#3d6fd1', '#8a4fd6', '#e08a2a', '#d14545', '#2aa6a1', '#d6b52a', '#d65aa0'];
function currentProfile() {
  return state.profiles.find((p) => p.id === state.settings.profileId) || state.profiles[0] || null;
}
function profileById(id) {
  return state.profiles.find((p) => p.id === id) || null;
}
function currentVersion() {
  const p = currentProfile();
  return p ? p.versionId : '26.2';
}
function profileIcon(p, size = 36) {
  const el = document.createElement('span');
  el.className = 'p-icon';
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  el.style.fontSize = `${Math.round(size * 0.5)}px`;
  el.style.background = PROFILE_COLORS[(p.icon || 0) % PROFILE_COLORS.length];
  if (p.glyph && PROFILE_GLYPHS.includes(p.glyph)) {
    const img = document.createElement('img');
    img.src = `img/picons/${p.glyph}.png`;
    img.alt = '';
    img.style.width = `${Math.round(size * 0.62)}px`;
    img.style.height = `${Math.round(size * 0.62)}px`;
    el.appendChild(img);
  } else el.textContent = (p.name || '?').trim().charAt(0).toUpperCase();
  return el;
}
async function loadProfiles() {
  state.profiles = await api.listProfiles();
  if (!profileById(state.settings.profileId) && state.profiles[0]) state.settings = await api.setSettings({ profileId: state.profiles[0].id });
  renderProfileNav();
  fillProfileSelect();
}
api.onProfilesChanged((list) => {
  state.profiles = list;
  renderProfileNav();
  fillProfileSelect();
  if (currentView === 'profile') renderProfileHead();
});
function fillProfileSelect() {
  const select = $('profile-select');
  if (!select || !state.profiles) return;
  select.innerHTML = '';
  for (const p of state.profiles) select.appendChild(new Option(`${p.name} · ${p.versionId}`, p.id));
  const cur = currentProfile();
  if (cur) select.value = cur.id;
  updateBadgeHint();
}
$('profile-select').addEventListener('change', async (e) => {
  state.settings = await api.setSettings({ profileId: e.target.value });
  updatePlayButton();
  updateBadgeHint();
});
// Sidebar: "Profile" opens a list of profiles below it, with "+" for a new one.
let profileNavOpen = false;
$('nav-profiles').addEventListener('click', () => {
  profileNavOpen = !profileNavOpen;
  renderProfileNav();
});
function renderProfileNav() {
  const box = $('profile-nav');
  if (!box || !state.profiles) return;
  box.hidden = !profileNavOpen;
  $('nav-profiles').classList.toggle('open', profileNavOpen);
  box.innerHTML = '';
  for (const p of state.profiles) {
    const b = document.createElement('button');
    b.className = 'pnav';
    b.title = `${p.name} (${p.versionId})`;
    b.classList.toggle('active', currentView === 'profile' && state.openProfileId === p.id);
    const name = document.createElement('small');
    name.textContent = p.name;
    b.append(profileIcon(p, 34), name);
    b.addEventListener('click', () => openProfile(p.id));
    box.appendChild(b);
  }
  const add = document.createElement('button');
  add.className = 'pnav add';
  add.title = t('profile.new');
  add.innerHTML = '<span class="p-icon plus">+</span>';
  const label = document.createElement('small');
  label.textContent = t('profile.newShort');
  add.appendChild(label);
  add.addEventListener('click', () => openProfileModal(null));
  box.appendChild(add);
}

async function updateBadgeHint() {
  const hint = $('badge-hint');
  const version = currentVersion();
  if (!state.settings || !version) {
    hint.textContent = '';
    return;
  }
  const supported = await api.badgeSupported(version);
  hint.textContent = supported ? `✔ ${t('home.badgeInGame')}` : t('home.badgeNotInGame');
  hint.classList.toggle('ok', supported);
}

// The Play button has four looks: green GRAJ, grey with dots while the game starts,
// red WYLACZ while the game runs (closes only the game), grey again while it shuts down.
let playLook = '';
function playMode() {
  if (state.stopping) return 'stopping';
  if (state.gameReady) return 'running';
  if (state.busy || state.playing) return 'starting';
  return 'idle';
}
function playImage(look) {
  const en = state.lang !== 'pl';
  if (look === 'green') return en ? 'pb-start' : 'pb-uruchom';
  if (look === 'red') return en ? 'pb-stop' : 'pb-zatrzymaj';
  return en ? 'pb-grey-en' : 'pb-grey-pl';
}
function updatePlayButton(progress) {
  const btn = $('btn-play');
  const mode = playMode();
  const look = mode === 'idle' ? 'green' : mode === 'running' ? 'red' : 'grey';
  const img = playImage(look);
  if (look !== playLook || btn.dataset.img !== img) {
    if (playLook) {
      btn.classList.remove('swap');
      void btn.offsetWidth;
      btn.classList.add('swap');
    }
    btn.classList.remove('green', 'red', 'grey');
    btn.classList.add(look);
    btn.dataset.img = img;
    const el = $('play-img');
    el.onload = () => {
      // the button art is pixel art: always an exact 5x scale
      btn.style.width = `${el.naturalWidth * 5}px`;
      btn.style.height = `${el.naturalHeight * 5}px`;
    };
    el.src = `img/${img}.png`;
    $('play-shine').style.setProperty('--mask', `url(img/${img}.png)`);
    playLook = look;
  }
  btn.disabled = mode === 'starting' || mode === 'stopping';
  btn.setAttribute('aria-label', look === 'green' ? t('home.play') : look === 'red' ? t('home.stop') : t('progress.launch'));
  $('play-dots').hidden = look !== 'grey';
  const sub = $('play-sub');
  if (mode === 'stopping') sub.textContent = t('home.stopping');
  else if (mode === 'starting' && progress) {
    let pct = 0;
    if (progress.total) pct = Math.round((progress.doneCount / progress.total) * 100);
    if (progress.totalBytes) pct = Math.round((progress.doneBytes / progress.totalBytes) * 100);
    sub.textContent = progress.total || progress.totalBytes ? `${t(`progress.${progress.stage}`)} · ${pct}%` : t(`progress.${progress.stage}`);
  } else if (mode === 'starting' && !sub.textContent) sub.textContent = t('progress.launch');
  else if (mode === 'idle' || mode === 'running') sub.textContent = '';
}

function showStatus(text, bad = false) {
  const el = $('status');
  el.textContent = text;
  el.classList.toggle('bad', bad);
  el.hidden = !text;
}

async function play() {
  const profile = currentProfile();
  if (!profile) return;
  if (!state.profile) {
    // Not signed in: ask for it, then start the game right after.
    openLogin('login.toPlay', play);
    return;
  }
  state.busy = true;
  showStatus('');
  updatePlayButton({ stage: 'prepare' });
  const res = await api.play({ profileId: profile.id });
  state.busy = false;
  if (res && res.ok) {
    state.playing = true;
    // no "game is running" message: the button already shows ZATRZYMAJ
    const skipped = res.mods && res.mods.skipped && res.mods.skipped.length ? res.mods.skipped : [];
    showStatus(skipped.length ? t('state.modsSkipped', { list: skipped.join(', ') }) : '');
  } else if (res && res.error === 'NOT_LOGGED_IN') {
    await setProfile(null);
    openLogin('login.toPlay', play);
  } else {
    showStatus(errorText(res), true);
  }
  updatePlayButton();
}
// Preview of the start sequence for someone who is not signed in. Nothing is downloaded or launched:
// ~10 s of fake loading, then the button turns into ZATRZYMAJ as if the game were running,
// and a few seconds later a popup says the Minecraft account is not connected (premium login is required).
let demoTimer = null;
function demoEnd(withError) {
  clearTimeout(demoTimer);
  state.demo = false;
  state.busy = false;
  state.playing = false;
  state.gameReady = false;
  state.stopping = false;
  $('play-sub').textContent = '';
  updatePlayButton();
  if (withError) notConnected(t('play.ncTitle'), t('play.ncText'), true);
}
async function previewPlay() {
  state.demo = true;
  state.busy = true;
  showStatus('');
  updatePlayButton({ stage: 'prepare' });
  const steps = [['prepare', 0, 0], ['game', 1, 2.5], ['java', 3.5, 2], ['assets', 5.5, 2.5], ['mods', 8, 1], ['launch', 9, 1.5]];
  const start = Date.now();
  await new Promise((done) => {
    const tick = () => {
      const sec = (Date.now() - start) / 1000;
      if (!state.demo || sec >= 10.5) return done();
      let cur = steps[0];
      for (const st of steps) if (sec >= st[1]) cur = st;
      const p = cur[2] ? { stage: cur[0], total: 100, doneCount: Math.min(100, Math.round(((sec - cur[1]) / cur[2]) * 100)) } : { stage: cur[0] };
      updatePlayButton(p);
      setTimeout(tick, 200);
    };
    tick();
  });
  if (!state.demo) return;
  // "started": red ZATRZYMAJ, then the error after 6 seconds
  state.busy = false;
  state.playing = true;
  state.gameReady = true;
  sfx('coin');
  updatePlayButton();
  showStatus(t('play.demoRunning'));
  demoTimer = setTimeout(() => {
    showStatus('');
    demoEnd(true);
  }, 6000);
}
$('btn-play').addEventListener('click', () => {
  const btn = $('btn-play');
  const mode = playMode();
  if (mode !== 'idle' && mode !== 'running') return;
  sfx('pop');
  if (mode === 'running') stopGame();
  else play();
});
async function stopGame() {
  if (state.demo) {
    // preview: show "stopping" for a moment, then back to URUCHOM
    clearTimeout(demoTimer);
    state.stopping = true;
    updatePlayButton();
    showStatus('');
    demoTimer = setTimeout(() => demoEnd(false), 1500);
    return;
  }
  state.stopping = true;
  updatePlayButton();
  const res = await api.stopGame();
  if (!res || !res.ok) {
    state.stopping = false;
    state.gameReady = false;
    state.playing = false;
    updatePlayButton();
  }
}

api.onProgress((p) => {
  if (state.busy) updatePlayButton(p);
});
api.onGameState((s) => {
  setTimeout(updateQuiet, 0);
  music.setGame(s.state === 'running' || s.state === 'ready');
  if (s.state === 'running') return;
  if (s.state === 'ready') {
    state.gameReady = true;
    updatePlayButton();
    return;
  }
  state.playing = false;
  state.gameReady = false;
  state.stopping = false;
  updatePlayButton();
  if (s.state === 'crashed') showStatus(`${t('state.crashed')}\n\n${(s.logTail || '').slice(-1500)}`, true);
  else showStatus('');
});

// ---------- mods (Modrinth) ----------
const mods = { query: '', offset: 0, total: 0, installed: [], busy: new Set(), searchTimer: null, profileId: null };

function updateModsSummary() {
  if (currentView === 'profile') renderProfileMods();
}
$('mods-back').addEventListener('click', () => openProfile(mods.profileId));

function formatCount(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}k`;
  return String(n);
}

async function openMods() {
  const profile = profileById(state.openProfileId) || currentProfile();
  $('mods-version').textContent = `${profile.name} · Minecraft ${profile.versionId} · Fabric`;
  const key = `${profile.id}:${profile.versionId}`;
  if (mods.key !== key) {
    mods.key = key;
    mods.profileId = profile.id;
    mods.offset = 0;
    await refreshInstalled();
    await runSearch(false);
  } else {
    await refreshInstalled();
  }
}

async function refreshInstalled() {
  mods.installed = await api.listMods({ profileId: mods.profileId });
  const box = $('mods-installed-list');
  box.innerHTML = '';
  const sorted = [...mods.installed].sort((a, b) => Number(a.builtIn) - Number(b.builtIn) || a.title.localeCompare(b.title));
  if (!sorted.filter((m) => !m.builtIn).length) {
    const empty = document.createElement('div');
    empty.className = 'empty small';
    empty.textContent = t('mods.empty');
    box.appendChild(empty);
  }
  for (const m of sorted) {
    const row = document.createElement('div');
    row.className = 'inst-row';
    const name = document.createElement('span');
    name.textContent = m.title;
    name.title = m.filename;
    row.appendChild(name);
    const note = document.createElement('small');
    note.textContent = m.builtIn ? t('mods.builtIn') : m.dependency ? t('mods.dependency') : m.manual ? t('mods.manual') : '';
    row.appendChild(note);
    if (!m.builtIn) {
      const del = document.createElement('button');
      del.textContent = '✕';
      del.title = t('mods.remove');
      del.addEventListener('click', async () => {
        await api.removeMod({ profileId: mods.profileId, filename: m.filename });
        await refreshInstalled();
        renderResults(mods.lastHits || [], false);
        updateModsSummary();
      });
      row.appendChild(del);
    }
    box.appendChild(row);
  }
}

function isInstalled(hit) {
  return mods.installed.some((m) => m.id === hit.id);
}

function renderResults(hits, append) {
  const box = $('mods-results');
  if (!append) box.innerHTML = '';
  if (!hits.length && !append) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = t('mods.noResults');
    box.appendChild(empty);
  }
  for (const hit of hits) {
    const card = document.createElement('div');
    card.className = 'mod-card';
    card.dataset.id = hit.id;
    let icon;
    if (hit.icon) {
      icon = document.createElement('img');
      icon.src = hit.icon;
      icon.alt = '';
      icon.loading = 'lazy';
    } else {
      icon = document.createElement('div');
      icon.className = 'noicon';
    }
    card.appendChild(icon);
    const text = document.createElement('div');
    const title = document.createElement('h4');
    title.textContent = hit.title;
    const meta = document.createElement('small');
    meta.textContent = `${hit.author} · ${t('mods.downloads', { n: formatCount(hit.downloads) })}`;
    title.appendChild(meta);
    const desc = document.createElement('p');
    desc.textContent = hit.description;
    text.append(title, desc);
    card.appendChild(text);
    card.appendChild(modAction(hit));
    box.appendChild(card);
  }
}

function modAction(hit) {
  if (hit.builtIn) {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = t('mods.builtIn');
    return tag;
  }
  if (isInstalled(hit)) {
    const tag = document.createElement('span');
    tag.className = 'tag ok';
    tag.textContent = t('mods.done');
    return tag;
  }
  const btn = document.createElement('button');
  btn.className = 'btn install';
  btn.textContent = mods.busy.has(hit.id) ? t('mods.installing') : t('mods.install');
  btn.disabled = mods.busy.has(hit.id);
  btn.addEventListener('click', async () => {
    mods.busy.add(hit.id);
    btn.disabled = true;
    btn.textContent = t('mods.installing');
    const res = await api.installMod({ projectId: hit.id, profileId: mods.profileId });
    mods.busy.delete(hit.id);
    if (res && res.error) {
      btn.disabled = false;
      btn.textContent = t('mods.install');
      showModsToast(errorText(res), true);
      return;
    }
    if (res.installed.length > 1) showModsToast(t('mods.installedWith', { list: res.installed.join(', ') }));
    await refreshInstalled();
    btn.replaceWith(modAction(hit));
    updateModsSummary();
  });
  return btn;
}

function showModsToast(text, bad = false) {
  showStatusIn('mods', text, bad);
}
function showStatusIn(view, text, bad) {
  let el = document.querySelector(`#view-${view} .toast`);
  if (!el) {
    el = document.createElement('div');
    el.className = 'status toast';
    $(`view-${view}`).appendChild(el);
  }
  el.textContent = text;
  el.classList.toggle('bad', bad);
  el.hidden = false;
  clearTimeout(el.timer);
  el.timer = setTimeout(() => (el.hidden = true), 6000);
}

async function runSearch(append) {
  if (!append) {
    mods.offset = 0;
    $('mods-results').innerHTML = `<div class="empty">${t('mods.loading')}</div>`;
  }
  const res = await api.searchMods({ query: mods.query, profileId: mods.profileId, offset: mods.offset });
  if (res.error) {
    $('mods-results').innerHTML = '';
    showModsToast(errorText(res), true);
    return;
  }
  mods.total = res.total;
  mods.lastHits = append ? [...(mods.lastHits || []), ...res.hits] : res.hits;
  renderResults(res.hits, append);
  mods.offset += res.hits.length;
  $('mods-more').hidden = mods.offset >= mods.total || !res.hits.length;
}
$('mods-search').addEventListener('input', (e) => {
  mods.query = e.target.value;
  clearTimeout(mods.searchTimer);
  mods.searchTimer = setTimeout(() => runSearch(false), 350);
});
$('mods-more').addEventListener('click', () => runSearch(true));
$('btn-mods-folder').addEventListener('click', () => api.openModsFolder({ profileId: mods.profileId }));

// ---------- recorder (built in, no OBS) ----------
const rec = { status: null, lastSaved: '' };

async function refreshRecorder() {
  rec.status = await api.recorderStatus();
  renderRecorder();
}

function renderRecorder() {
  const st = rec.status;
  if (!st || !$('rec-status')) return;
  const status = $('rec-status');
  const label = status.querySelector('span');
  status.className = 'rec-status';
  $('nav-rec-dot').hidden = !st.recording;
  // switched off for now: everything greyed out with a short note
  const off = Boolean(st.disabled);
  for (const id of ['btn-rec-toggle', 'btn-rec-replay', 'btn-rec-power', 'btn-rec-preview', 'rec-preset', 'rec-fps', 'rec-quality', 'rec-auto', 'rec-replay', 'rec-mic']) {
    const el = $(id);
    if (el) el.disabled = off;
  }
  if (off) {
    $('nav-rec-dot').hidden = true;
    label.textContent = t('rec.unavailable');
    $('btn-rec-toggle').firstElementChild.textContent = t('rec.startRecord');
    $('btn-rec-power').textContent = t('rec.powerOn');
    return;
  }
  if (st.recording) {
    const mm = String(Math.floor((st.elapsed || 0) / 60)).padStart(2, '0');
    const ss = String((st.elapsed || 0) % 60).padStart(2, '0');
    label.textContent = st.waiting ? t('rec.recordWaiting') : `${t('rec.recording')} ${mm}:${ss}`;
    status.classList.add('recording');
  } else if (st.armed && st.waiting) {
    label.textContent = t('rec.waiting');
    status.classList.add('ready');
  } else if (st.armed) {
    label.textContent = t('rec.ready');
    status.classList.add('ready');
  } else label.textContent = t('rec.off');

  const toggle = $('btn-rec-toggle');
  toggle.classList.toggle('stop', Boolean(st.recording));
  toggle.firstElementChild.textContent = st.recording ? t('rec.stopRecord') : t('rec.startRecord');
  $('btn-rec-replay').disabled = !st.replay;
  $('btn-rec-power').textContent = st.armed ? t('rec.powerOff') : t('rec.powerOn');
  if (rec.lastSaved) $('rec-hint').textContent = t('rec.saved', { file: rec.lastSaved });
}

$('btn-rec-power').addEventListener('click', async () => {
  if (rec.status && rec.status.armed) await api.stopRecorder();
  else await api.startRecorder();
});
$('btn-rec-toggle').addEventListener('click', () => api.toggleRecording());
$('btn-rec-replay').addEventListener('click', async () => {
  const res = await api.saveReplay();
  if (res && res.error) showStatusIn('recorder', errorText(res), true);
});
$('btn-rec-folder').addEventListener('click', () => api.openRecordings());
$('btn-rec-preview').addEventListener('click', () => api.openPreview());
api.onRecorderState((s) => {
  rec.status = { ...(rec.status || {}), ...s };
  renderRecorder();
});
api.onRecorderSaved(({ file }) => {
  rec.lastSaved = (file || '').split(/[\\/]/).pop();
  renderRecorder();
});
api.onRecorderError((err) => showStatusIn('recorder', errorText(err), true));
api.onNavOpen((view) => {
  if (view === 'skin') showView('skin');
  if (view === 'shop') {
    showView('home');
    openShop();
  }
});
// ---------- automatic updates ----------
function showUpdate(st) {
  const bar = $('update-bar');
  if (!bar || !st) return;
  const text = $('update-text'), btn = $('update-btn');
  if (st.state === 'downloading') {
    bar.hidden = false;
    btn.hidden = true;
    text.textContent = `Pobieranie aktualizacji ${st.version || ''}... ${st.percent || 0}%`;
  } else if (st.state === 'ready') {
    bar.hidden = false;
    btn.hidden = false;
    text.textContent = `Nowa wersja ${st.version || ''} jest gotowa`;
  } else {
    bar.hidden = true;
  }
}
if (api.onUpdate) {
  api.onUpdate(showUpdate);
  api.updateStatus().then(showUpdate).catch(() => {});
  $('update-btn').addEventListener('click', () => api.installUpdate());
}

api.onSettingsChanged((next) => {
  const prev = state.settings || {};
  const wardrobeChanged = ['pet', 'statrack', 'chibiNick', 'midasKills'].some((k) => prev[k] !== next[k]);
  state.settings = next;
  fillRecorderSettings();
  // something was put on / taken off in the game's wardrobe, or a Midas kill was counted
  if (wardrobeChanged && currentView === 'skin') renderWardrobe();
  // the badge was changed in the game's Ustawienia screen
  renderAccount();
  renderBadgeSettings();
});
// the balance changed in the game (free gift claimed in the in-game shop)
api.onCoinsFromGame(({ from, to }) => {
  flyCoins(null, null, from, to);
  if (!$('shop-modal').hidden) refreshShopState();
});
function fillRecorderSettings() {
  $('rec-preset').value = state.settings.recorderPreset || '1080p';
  $('rec-fps').value = String(state.settings.recorderFps || 60);
  $('rec-quality').value = state.settings.recorderQuality || 'high';
  $('rec-auto').checked = state.settings.recorderEnabled;
  $('rec-replay').checked = state.settings.recorderReplay;
  $('rec-mic').checked = state.settings.recorderMic;
}
$('rec-preset').addEventListener('change', async (e) => {
  state.settings = await api.setSettings({ recorderPreset: e.target.value });
});
$('rec-fps').addEventListener('change', async (e) => {
  state.settings = await api.setSettings({ recorderFps: Number(e.target.value) });
});
$('rec-quality').addEventListener('change', async (e) => {
  state.settings = await api.setSettings({ recorderQuality: e.target.value });
});
$('rec-auto').addEventListener('change', async (e) => {
  state.settings = await api.setSettings({ recorderEnabled: e.target.checked });
});
$('rec-replay').addEventListener('change', async (e) => {
  state.settings = await api.setSettings({ recorderReplay: e.target.checked });
});
$('rec-mic').addEventListener('change', async (e) => {
  state.settings = await api.setSettings({ recorderMic: e.target.checked });
});

// ---------- linked accounts & Discord ----------
const SOCIAL_LIST = [
  { id: 'youtube', name: 'YouTube' },
  { id: 'tiktok', name: 'TikTok' },
];
const socialUi = { busy: null, errors: {} };

function renderSocials() {
  const box = $('social-list');
  if (!box || !state.settings || !state.info) return;
  const linked = state.settings.socials || {};
  const configured = state.info.socialConfigured || {};
  box.innerHTML = '';
  for (const p of SOCIAL_LIST) {
    // Only accounts confirmed by signing in count (older manual links are ignored).
    const acc = linked[p.id] && linked[p.id].verified ? linked[p.id] : null;
    const row = document.createElement('div');
    row.className = 'social-row';
    const icon = document.createElement('img');
    icon.src = `img/social/${p.id}-tile.png`;
    icon.alt = '';
    const info = document.createElement('div');
    const name = document.createElement('b');
    name.textContent = p.name;
    const st = document.createElement('div');
    st.className = 'st';
    if (acc) {
      st.classList.add('ok');
      st.textContent = t('social.connected', { handle: acc.handle || acc.name });
    } else if (socialUi.busy === p.id) {
      st.textContent = t('social.waiting');
    } else if (!configured[p.id]) {
      st.textContent = t('social.notConfigured');
    } else {
      st.textContent = t('social.notConnected');
    }
    info.append(name, st);

    const btn = document.createElement('button');
    if (acc) {
      btn.className = 'btn';
      btn.textContent = t('social.disconnect');
      btn.addEventListener('click', async () => {
        const res = await api.unlinkSocial({ platform: p.id });
        state.settings.socials = res.socials;
        await syncBadgePlatform();
        renderSocials();
      });
    } else if (socialUi.busy === p.id) {
      btn.className = 'btn';
      btn.textContent = t('social.cancel');
      btn.addEventListener('click', () => api.cancelSocial({ platform: p.id }));
    } else {
      btn.className = 'btn install';
      btn.textContent = t('social.connect');
      btn.disabled = !configured[p.id] || Boolean(socialUi.busy);
      btn.addEventListener('click', async () => {
        socialUi.busy = p.id;
        socialUi.errors[p.id] = '';
        renderSocials();
        const res = await api.connectSocial({ platform: p.id });
        socialUi.busy = null;
        if (res && res.socials) {
          state.settings.socials = res.socials;
          await syncBadgePlatform();
        } else if (res && res.error && res.error !== 'SOCIAL_CANCELLED') socialUi.errors[p.id] = errorText(res);
        renderSocials();
      });
    }
    row.append(icon, info, btn);
    if (socialUi.errors[p.id]) {
      const err = document.createElement('div');
      err.className = 'social-error';
      err.textContent = socialUi.errors[p.id];
      row.appendChild(err);
    }
    box.appendChild(row);
  }
}
// The Discord logo grows a bit when clicked, then opens the invite.
$('btn-discord').addEventListener('click', () => {
  const btn = $('btn-discord');
  sfx('soft');
  btn.classList.remove('pop');
  void btn.offsetWidth; // restart the pop animation
  btn.classList.add('pop');
  setTimeout(() => api.openDiscord(), 250);
});

// ---------- creator badge (platform icon next to the nick) ----------
function linkedPlatforms() {
  const linked = (state.settings && state.settings.socials) || {};
  return SOCIAL_LIST.map((p) => p.id).filter((id) => linked[id] && linked[id].verified);
}
// The chosen platform if it is linked, otherwise the first linked one (one account = picked automatically).
function badgePlatform() {
  const linked = linkedPlatforms();
  if (!linked.length) return '';
  return linked.includes(state.settings.badgePlatform) ? state.settings.badgePlatform : linked[0];
}
async function syncBadgePlatform() {
  const want = badgePlatform();
  if (want !== (state.settings.badgePlatform || '')) state.settings = await api.setSettings({ badgePlatform: want });
  renderAccount();
  renderBadgeSettings();
}
function renderBadgeSettings() {
  const box = $('badge-options');
  if (!box || !state.settings) return;
  const linked = linkedPlatforms();
  const chosen = badgePlatform();
  const on = Boolean(state.settings.showOwnBadge);
  $('opt-badge').checked = on;
  box.innerHTML = '';
  for (const p of SOCIAL_LIST) {
    const isLinked = linked.includes(p.id);
    const opt = document.createElement('button');
    opt.className = 'badge-opt';
    opt.classList.toggle('chosen', on && chosen === p.id);
    opt.disabled = !isLinked || !on;
    const img = document.createElement('img');
    img.src = `img/social/${p.id}-tile.png`;
    img.alt = '';
    const name = document.createElement('b');
    name.textContent = p.name;
    const st = document.createElement('small');
    st.textContent = isLinked ? (chosen === p.id && on ? t('badge.chosen') : t('badge.linked')) : t('badge.notLinked');
    opt.append(img, name, st);
    opt.addEventListener('click', async () => {
      state.settings = await api.setSettings({ badgePlatform: p.id });
      renderBadgeSettings();
      renderAccount();
    });
    box.appendChild(opt);
  }
  const note = $('badge-note');
  note.textContent = !linked.length ? t('badge.noneLinked') : linked.length === 1 ? t('badge.oneLinked') : '';
  const show = on && Boolean(chosen);
  $('badge-preview-icon').hidden = !show;
  if (chosen) $('badge-preview-icon').src = `img/social/${chosen}.png`;
  $('badge-preview-name').textContent = state.profile ? state.profile.name : 'Steve';
}

for (const tab of document.querySelectorAll('#settings-tabs button')) {
  tab.addEventListener('click', () => {
    for (const b of document.querySelectorAll('#settings-tabs button')) b.classList.toggle('active', b === tab);
    for (const pane of document.querySelectorAll('#view-settings [data-pane]')) pane.hidden = pane.dataset.pane !== tab.dataset.tab;
    if (tab.dataset.tab === 'badge') renderBadgeSettings();
  });
}
$('link-terms').addEventListener('click', (e) => {
  e.preventDefault();
  api.openLegal('terms');
});
$('link-privacy').addEventListener('click', (e) => {
  e.preventDefault();
  api.openLegal('privacy');
});

// ---------- shop (example packs and prices, nothing can be bought yet) ----------
function openShop() {
  renderShop();
  showCoins(Number(state.settings.coins) || 0);
  $('promo-hint').textContent = '';
  $('shop-modal').hidden = false;
  $('promo-err').hidden = true;
  fitShop();
  document.body.classList.add('modal-open');
  clearInterval(giftTimer);
  giftTimer = setInterval(paintShop, 1000);
}
function closeShop() {
  $('shop-modal').hidden = true;
  document.body.classList.remove('modal-open');
  clearInterval(giftTimer);
}
$('btn-shop').addEventListener('click', openShop);
$('shop-close').addEventListener('click', closeShop);
$('shop-modal').addEventListener('mousedown', (e) => {
  if (e.target === $('shop-modal')) closeShop();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('shop-modal').hidden) closeShop();
  if (!$('profile-modal').hidden) closeProfileModal();
  if (!$('info-modal').hidden) closeInfo();
  if (!$('nc-pop').hidden) closeNotConnected();
});

// ---------- info window, home tabs and news ----------
function openInfo() {
  $('info-modal').hidden = false;
  document.body.classList.add('modal-open');
}
function closeInfo() {
  $('info-modal').hidden = true;
  document.body.classList.remove('modal-open');
}
$('nav-info').addEventListener('click', openInfo);
$('info-close').addEventListener('click', closeInfo);
$('info-modal').addEventListener('mousedown', (e) => {
  if (e.target === $('info-modal')) closeInfo();
});
$('info-terms').addEventListener('click', (e) => {
  e.preventDefault();
  api.openLegal('terms');
});
$('info-privacy').addEventListener('click', (e) => {
  e.preventDefault();
  api.openLegal('privacy');
});
for (const tab of document.querySelectorAll('.htab')) {
  tab.addEventListener('click', () => {
    const go = tab.dataset.htab;
    if (go === 'home' || go === 'news') showView(go);
    else if (go === 'help') $('btn-discord').click();
  });
}
const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// ---------- Ranking: newest purchases in the client and the top 3 buyers ----------
async function renderRanking() {
  const list = (await api.purchases()) || [];
  const totals = new Map();
  for (const p of list) {
    const cur = totals.get(p.nick) || { nick: p.nick, pln: 0, coins: 0, count: 0 };
    cur.pln += Number(p.pln) || 0;
    cur.coins += Number(p.coins) || 0;
    cur.count += 1;
    totals.set(p.nick, cur);
  }
  const top = [...totals.values()].sort((a, b) => b.pln - a.pln || b.coins - a.coins).slice(0, 3);
  const money = (v) => (state.lang === 'pl' ? `${v.toFixed(2).replace('.', ',')} PLN` : `$${v.toFixed(2)}`);
  const medal = ['gold', 'silver', 'bronze'];
  const order = [1, 0, 2]; // 2nd, 1st, 3rd on the podium
  const myName = state.profile ? state.profile.name : $('player-name').textContent;
  const hue = (n) => [...n].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  $('podium').innerHTML = `<div class="pod-stage"><span class="pod-spot"></span>${order.map((i) => {
    const e = top[i];
    const head = e
      ? e.nick === myName
        ? `<canvas class="pod-head" width="8" height="8" data-me="1"></canvas>`
        : `<span class="pod-head letter" data-h="${hue(e.nick)}">${esc(e.nick[0].toUpperCase())}</span>`
      : `<span class="pod-head letter empty">?</span>`;
    return `<div class="pod-col p${i + 1}${e ? '' : ' empty'}">
      <div class="pod-trophy">${i === 0 ? '<span class="pod-rays"></span>' : ''}<img src="img/shop/v2/trophy-${medal[i]}.png" alt=""><span class="pod-glint"></span>
        ${i === 0 ? '<i class="tw t1"></i><i class="tw t2"></i><i class="tw t3"></i><i class="tw t4"></i>' : ''}</div>
      <div class="pod-card">${head}
        <b class="pod-nick">${e ? esc(e.nick) : esc(t('rank.free'))}</b>
        <span class="pod-total" data-v="${e ? e.pln : 0}">${e ? money(0) : '—'}</span>
        <span class="pod-count">${e ? esc(t('rank.count', { n: e.count })) : ''}</span>
      </div>
      <div class="pod-block"><span class="pod-num">${i + 1}</span></div>
    </div>`;
  }).join('')}</div>`;
  // own head from the skin; the others get a coloured letter
  for (const c of $('podium').querySelectorAll('canvas[data-me]')) drawHead(c, activeSkin().dataUrl);
  for (const l of $('podium').querySelectorAll('[data-h]')) l.style.setProperty('--h', l.dataset.h);
  // money counts up once the blocks have risen
  const delays = { p1: 1500, p2: 1100, p3: 800 };
  for (const col of $('podium').querySelectorAll('.pod-col:not(.empty)')) {
    const el = col.querySelector('.pod-total');
    const target = Number(el.dataset.v) || 0;
    const wait = delays[[...col.classList].find((c) => delays[c])] || 900;
    setTimeout(() => {
      const t0 = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - t0) / 900);
        el.textContent = money(target * (1 - (1 - k) ** 3));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, wait);
  }
  const when = (ts) => new Date(ts).toLocaleString(state.lang === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const offerName = (k) => esc(t(`shop.${k}`));
  $('rank-list').innerHTML = list.length
    ? list.slice().reverse().slice(0, 40).map((p) => `<div class="rank-row${top[0] && p.nick === top[0].nick ? ' r1' : top[1] && p.nick === top[1].nick ? ' r2' : top[2] && p.nick === top[2].nick ? ' r3' : ''}">
        <span class="rr-nick">${esc(p.nick)}</span>
        <span class="rr-what">${offerName(p.offer)}</span>
        <span class="rr-coins"><img src="img/shop/dollar.png" alt="">+${p.coins}</span>
        <span class="rr-price">${money(Number(p.pln) || 0)}</span>
        <span class="rr-time">${esc(when(p.at))}</span>
      </div>`).join('')
    : `<p class="muted rank-empty">${esc(t('rank.empty'))}</p>`;
  let i = 0;
  for (const row of $('rank-list').querySelectorAll('.rank-row')) row.style.animationDelay = `${1700 + Math.min(i++, 14) * 70}ms`;
  const page = $('view-ranking');
  page.classList.remove('anim-on');
  void page.offsetWidth;
  page.classList.add('anim-on');
}

// ---------- background behind the skin (click the picture icon in the corner to change it) ----------
const BACKGROUNDS = ['birch', 'nether'];
// tile colour of the transition: red into the Nether, blue back to the Overworld
const BG_TINT = { nether: [200, 34, 40], birch: [52, 104, 214] };
let bgFront = 'a';
$('bg-switch').innerHTML = `<svg viewBox="0 0 8 8" fill="currentColor" shape-rendering="crispEdges">${['XXXXXXXX', 'X......X', 'X....XXX', 'X....XXX', 'X.X....X', 'XXXX..XX', 'XXXXXXXX', 'XXXXXXXX']
  .flatMap((row, y) => [...row].map((c, x) => (c === 'X' ? `<rect x="${x}" y="${y}" width="1.02" height="1.02"/>` : ''))).join('')}</svg>`;
// Cartoon look (0.15.3): flat cel shading in three steps instead of smooth shading. The skin stays square,
// pixel for pixel, with no outline.
// The steps have short soft edges: a side of a block that sits right at a step (breathing arms, lava light)
// fades between two shades instead of jumping back and forth (that was the light "bug").
const TOON_STEPS = (() => {
  const N = 64, steps = [[0, 90], [0.42, 230], [0.8, 255]], soft = 0.07;
  const data = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const x = i / (N - 1);
    let v = steps[0][1];
    for (let k = 1; k < steps.length; k++) {
      const [at, val] = steps[k];
      const e = Math.min(1, Math.max(0, (x - at + soft / 2) / soft));
      v += (val - steps[k - 1][1]) * e * e * (3 - 2 * e);
    }
    data[i] = Math.round(v);
  }
  const t = new DataTexture(data, N, 1, RedFormat);
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
})();
const toonOf = new WeakMap(); // skinview3d's own material -> our cartoon twin
function toonify(viewer) {
  viewer.playerObject.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const orig = mesh.userData.origMaterial || mesh.material;
    if (!orig || Array.isArray(orig)) return;
    mesh.userData.origMaterial = orig;
    let toon = toonOf.get(orig);
    if (!toon) {
      toon = new MeshToonMaterial({ gradientMap: TOON_STEPS, vertexColors: Boolean(orig.vertexColors), transparent: orig.transparent,
        alphaTest: orig.alphaTest, side: orig.side, polygonOffset: orig.polygonOffset, polygonOffsetFactor: orig.polygonOffsetFactor,
        polygonOffsetUnits: orig.polygonOffsetUnits });
      toonOf.set(orig, toon);
    }
    if (toon.map !== orig.map) {
      toon.map = orig.map; // a new skin: skinview3d gave its material a new texture
      toon.needsUpdate = true;
    }
    mesh.material = toon;
  });
}
// After a skin is loaded: the 3D second layer, then the cartoon materials.
function finishSkin(viewer) {
  voxelizeOuterLayer(viewer);
  toonify(viewer);
  prepareBlink(viewer);
}
// Light for each background (a little softer than a full scene light): warm lava light in the Nether,
// sun and sky in the birch forest. It changes together with the blocks when the background changes.
const SCENE_LIGHT = {
  // cartoon: the shadow side takes the colour of the scene (deep red in the Nether, violet in the forest)
  nether: { ambient: [0xb0507a, 1.05], key: [0xffe4cc, 1.7], rim: [0xff7a2e, 1.3], under: [0xff8a2a, 0.45], flicker: true },
  birch: { ambient: [0x8a86f0, 1.1], key: [0xfff4dc, 1.9], rim: [0xfff0a0, 1.1], under: [0x9cd67a, 0.35], flicker: false },
};
const hexRgb = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const lightParts = ['ambient', 'key', 'rim', 'under'];
function lightState(p) {
  const o = { flicker: p.flicker ? 1 : 0, name: p };
  for (const part of lightParts) o[part] = [...hexRgb(p[part][0]), p[part][1]];
  return o;
}
let lightNow = null;
let lightFade = null;
function lightForBackground(name, duration = 0) {
  const target = SCENE_LIGHT[name] || SCENE_LIGHT.birch;
  if (lightFade && lightFade.to.name === target) return;
  const to = lightState(target);
  if (!lightNow || !duration) {
    lightNow = to;
    lightFade = null;
  } else lightFade = { from: lightNow, to, t0: performance.now(), dur: duration };
}
(function lightLoop() {
  if (document.body.classList.contains('quiet')) return void setTimeout(() => requestAnimationFrame(lightLoop), 500);
  const now = performance.now();
  if (lightFade) {
    const k = Math.min(1, (now - lightFade.t0) / lightFade.dur);
    const e = k * k * (3 - 2 * k);
    const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * e);
    const next = { flicker: lightFade.from.flicker + (lightFade.to.flicker - lightFade.from.flicker) * e, name: lightFade.to.name };
    for (const part of lightParts) next[part] = mix(lightFade.from[part], lightFade.to[part]);
    lightNow = next;
    if (k >= 1) lightFade = null;
  }
  const v = state.viewer;
  if (v && v.lights && lightNow) {
    const t = now / 1000;
    const f = (Math.sin(t * 1.7) * 0.025 + Math.sin(t * 4.3) * 0.01) * lightNow.flicker; // gentle: big flicker made faces jump
    const apply = (light, [r, g, b, i], m = 1) => {
      light.color.setRGB(r, g, b);
      light.intensity = i * m;
    };
    apply(v.globalLight, lightNow.ambient);
    apply(v.lights.key, lightNow.key);
    apply(v.lights.rim, lightNow.rim, 1 + f);
    apply(v.lights.under, lightNow.under, 1 - f);
  }
  requestAnimationFrame(lightLoop);
})();
function showBackground(name, animate) {
  if (animate && window.SFX) {
    window.SFX.whoosh();
    for (let i = 0; i < 4; i++) setTimeout(window.SFX.block, 120 + i * 110);
  }
  lightForBackground(name);
  const bg = BACKGROUNDS.includes(name) ? name : 'birch';
  const hero = $('hero');
  hero.classList.remove(...BACKGROUNDS);
  hero.classList.add(bg);
  const next = bgFront === 'a' ? 'b' : 'a';
  const front = $(`hero-bg-${next}`);
  const back = $(`hero-bg-${bgFront}`);
  front.className = `hero-bg ${bg}`;
  if (animate) {
    front.style.opacity = '0';
    front.style.zIndex = '1';
    back.style.zIndex = '0';
    void front.offsetWidth;
    front.style.opacity = '1';
  } else {
    // instant swap (start-up, or after the block-by-block transition has already drawn the new scene)
    front.style.transition = 'none';
    back.style.transition = 'none';
    front.style.zIndex = '1';
    back.style.zIndex = '0';
    front.style.opacity = '1';
    back.style.opacity = '0';
    void front.offsetWidth;
    front.style.transition = '';
    back.style.transition = '';
  }
  bgFront = next;
}
// Scene change: the new world is "built" block by block in a diagonal wave (each block pops in
// with a flash), the old scene shakes and zooms, the skin spins and jumps, and a shine sweeps over at the end.
let bgBusy = false;
const bgImages = {};
function bgImage(name) {
  if (!bgImages[name]) {
    bgImages[name] = new Promise((done) => {
      const im = new Image();
      im.onload = () => done(im);
      im.onerror = () => done(null);
      im.src = `img/bg/${name}.jpg`;
    });
  }
  return bgImages[name];
}
function spinSkin() {
  const v = state.viewer;
  if (!v) return;
  const obj = v.playerWrapper;
  const start = performance.now();
  const base = obj.rotation.y;
  (function step(now) {
    const t = Math.min(1, (now - start) / 900);
    const e = 1 - (1 - t) ** 3;
    obj.rotation.y = base + e * Math.PI * 2;
    obj.position.y = Math.sin(t * Math.PI) * 4;
    if (t < 1) requestAnimationFrame(step);
    else {
      obj.rotation.y = base;
      obj.position.y = 0;
    }
  })(start);
}
async function changeScene(name) {
  lightForBackground(name, 1100); // the light changes together with the blocks
  const hero = $('hero');
  const img = await bgImage(name);
  const canvas = $('hero-fx');
  if (!img || !canvas.getContext) return showBackground(name, true);
  const W = hero.clientWidth;
  const H = hero.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  // same "cover, centred" framing as the CSS background
  const k = Math.max(W / img.width, H / img.height);
  const ox = (W - img.width * k) / 2;
  const oy = (H - img.height * k) / 2;
  const CS = 44;
  const cols = Math.ceil(W / CS);
  const rows = Math.ceil(H / CS);
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) cells.push({ x: c * CS, y: r * CS, delay: ((c + r * 1.6) / (cols + rows * 1.6)) * 700 + Math.random() * 90 });
  }
  const CELL = 300;
  const tint = BG_TINT[name] || [255, 255, 255];
  hero.classList.remove('scene-out');
  void hero.offsetWidth;
  hero.classList.add('scene-out');
  const t0 = performance.now();
  await new Promise((done) => {
    const frame = (now) => {
      const t = now - t0;
      ctx.clearRect(0, 0, W, H);
      let all = true;
      for (const cell of cells) {
        const p = (t - cell.delay) / CELL;
        if (p <= 0) {
          all = false;
          continue;
        }
        if (p < 1) all = false;
        const q = Math.min(1, p);
        // pop: 0 -> 1.18 -> 1, with a small tilt that settles
        const s = q < 0.7 ? (q / 0.7) * 1.18 : 1.18 - ((q - 0.7) / 0.3) * 0.18;
        const rot = (1 - q) * 0.35;
        const cx = cell.x + CS / 2;
        const cy = cell.y + CS / 2;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.scale(s, s);
        ctx.drawImage(img, (cell.x - ox) / k, (cell.y - oy) / k, CS / k, CS / k, -CS / 2, -CS / 2, CS, CS);
        // each block arrives as a coloured tile and then shows the new scene
        const cover = q < 0.35 ? 0.92 : 0.92 * (1 - (q - 0.35) / 0.65);
        if (cover > 0) {
          ctx.fillStyle = `rgba(${tint[0]},${tint[1]},${tint[2]},${cover})`;
          ctx.fillRect(-CS / 2, -CS / 2, CS, CS);
          ctx.fillStyle = `rgba(255,255,255,${cover * 0.35})`;
          ctx.fillRect(-CS / 2, -CS / 2, CS, 4);
          ctx.fillRect(-CS / 2, -CS / 2, 4, CS);
          ctx.fillStyle = `rgba(0,0,0,${cover * 0.35})`;
          ctx.fillRect(-CS / 2, CS / 2 - 4, CS, 4);
          ctx.fillRect(CS / 2 - 4, -CS / 2, 4, CS);
        }
        ctx.restore();
      }
      if (!all) requestAnimationFrame(frame);
      else done();
    };
    requestAnimationFrame(frame);
  });
  showBackground(name, false);
  ctx.clearRect(0, 0, W, H);
  hero.classList.remove('scene-out');
}
$('bg-switch').addEventListener('click', async () => {
  if (bgBusy) return;
  bgBusy = true;
  const cur = (state.settings && state.settings.heroBg) || 'birch';
  const next = BACKGROUNDS[(BACKGROUNDS.indexOf(cur) + 1) % BACKGROUNDS.length];
  try {
    await changeScene(next);
  } finally {
    bgBusy = false;
  }
  if (state.settings) state.settings.heroBg = next;
  await api.setSettings({ heroBg: next });
});
showBackground('birch', false);

// Newest first. Text in both languages; pictures come from the shop art.
const NEWS = [
  { ver: '0.15.35', date: '2026-12-20', img: 'img/icon.png', bg: 'gold',
    title: { pl: 'Nowa ikonka na pulpicie i zloto takze w nocy', en: 'The new icon on your desktop, and gold at night too' },
    text: { pl: 'Skroty na pulpicie, w menu Start i na pasku zadan dostaja nowe logo (Windows trzymal stara ikonke w pamieci). Zloto Midasa zostaje zlote takze w nocy i w ciemnych miejscach.',
      en: 'Shortcuts on the desktop, in the Start menu and on the taskbar get the new logo (Windows kept the old icon in its cache). Midas gold stays gold at night and in dark places too.' } },
  { ver: '0.15.34', date: '2026-12-20', img: 'img/icon.png', bg: 'gold',
    title: { pl: 'Ostre logo w kazdym rozmiarze', en: 'A sharp logo at every size' },
    text: { pl: 'Logo ma osobno przygotowane rozmiary, wiec nie pikselizuje sie ani w kliencie, ani na pasku zadan i pulpicie Windows, takze przy powiekszonym ekranie.',
      en: 'The logo now comes in sizes made one by one, so it stays sharp in the client, on the Windows taskbar and desktop, also on scaled displays.' } },
  { ver: '0.15.33', date: '2026-12-20', img: 'img/icon.png', bg: 'gold',
    title: { pl: 'Nowe logo i prawdziwe zloto Midasa', en: 'A new logo and real Midas gold' },
    text: { pl: 'Creator Client ma nowe logo ze szklanym polyskiem. Statrack Midasa wyglada w grze jak metal: prawdziwe zloto z blyskami, ktore przesuwaja sie po skinie, bez bialych pikseli. Zmiana etapow jest plynna, a po kliknieciu chibi w szafce widzisz duze chibi zamiast swojego skina.',
      en: 'Creator Client has a new logo with a glass shine. In game the Midas statrack looks like metal: real gold with glints running over the skin, no white pixels. The stages change smoothly, and clicking the chibi in the Wardrobe shows a big chibi instead of your skin.' } },
  { ver: '0.15.32', date: '2026-12-20', img: 'img/nav/skin.png', bg: 'gold',
    title: { pl: 'Podglad Midasa jak w Fortnite', en: 'Fortnite-style Midas preview' },
    text: { pl: 'W szafce Statrack Midasa pokazuje po kolei wszystkie etapy zlocenia skina, od zwyklego do calego zlotego. Zloty skin widza teraz wszyscy gracze z Creator Client.',
      en: 'In the Wardrobe the Midas statrack shows every gold stage in turn, from the plain skin to all gold. Every Creator Client player now sees the gold skins.' } },
  { ver: '0.15.31', date: '2026-12-20', img: 'img/nav/skin.png', bg: 'gold',
    title: { pl: 'Statrack Midasa, nick dla chibi i nowy ekran startowy', en: 'Midas statrack, a nick for the chibi and a new start screen' },
    text: { pl: 'Nowy kosmetyk: Statrack Midasa. Za zabite moby Twoj skin powoli staje sie zloty, od dloni az po glowe. Chibi moze nosic skina dowolnego gracza. Szafka idzie od pospolitych do legendarnych, bez pustych pol. Ekran startowy z blokami, ktore spadaja, dzwieki klikniec i nowe ikonki YouTube i TikTok przy nicku w grze.',
      en: 'New cosmetic: the Midas statrack. With every mob you kill your skin slowly turns gold, from the hands up to the head. The chibi can wear any player\'s skin. The Wardrobe goes from common to legendary, with no empty slots. A start screen with falling blocks, click sounds and new YouTube and TikTok icons next to your name in game.' } },
  { ver: '0.15.30', date: '2026-12-20', img: 'img/nav/skin.png', bg: 'purple',
    title: { pl: 'Szafka i Ustawienia w grze, chibi z edycji limitowanej', en: 'Wardrobe and Settings in game, limited-edition chibi' },
    text: { pl: 'W menu glownym i w menu pauzy sa teraz guziki Szafka i Ustawienia (plakietki ustawisz tez w grze). Karty w szafce maja opis i plakietke rzadkosci. Chibi to edycja limitowana dla pierwszych graczy, a do Ciebie teleportuje sie jak Enderman, z fioletowymi partiklami.',
      en: 'The main menu and the pause menu now have Wardrobe and Settings buttons (badges can be set in game too). Wardrobe cards show a description and a rarity tag. The chibi is a limited edition for the first players and teleports to you like an Enderman, with purple particles.' } },
  { ver: '0.15.29', date: '2026-12-20', img: 'img/nav/profiles.png', bg: 'blue',
    title: { pl: 'Wybor wersji moda', en: 'Pick a mod version' },
    text: { pl: 'W profilu, w zakladce Zawartosc, kliknij wersje moda, zeby wybrac starsza (albo nowsza), gdy najnowsza psuje gre.', en: 'In a profile, on the Content tab, click a mod version to pick an older (or newer) one when the newest breaks the game.' } },
  { ver: '0.15.28', date: '2026-12-20', img: 'img/cosmetics-dog.png', bg: 'green',
    title: { pl: 'Nagrywarka chwilowo wylaczona', en: 'Recorder paused for now' },
    text: { pl: 'Wylaczylismy nagrywarke, bo na pelnym ekranie mogla znikac myszka. Wroci po poprawce.', en: 'The recorder is off for now, because the mouse could disappear in fullscreen. It will be back after a fix.' } },
  { ver: '0.15.27', date: '2026-12-20', img: 'img/cosmetics-dog.png', bg: 'green',
    title: { pl: 'Nowy instalator', en: 'New installer' },
    text: { pl: 'Nowy, prosty instalator w naszym stylu. Aktualizacje instaluja sie teraz po cichu, bez okienek.', en: 'A new, simple installer in our style. Updates now install quietly, with no windows.' } },
  { ver: '0.15.26', date: '2026-12-20', img: 'img/cosmetics-dog.png', bg: 'green',
    title: { pl: 'Muzyka w tle', en: 'Background music' },
    text: { pl: 'Cicha muzyka w tle od ekranu startowego. W grze cichnie do zera, po grze wraca. Wylaczysz ja w Ustawieniach.', en: 'Quiet background music from the start screen. It fades out in game and comes back after. Turn it off in Settings.' } },
  { ver: '0.15.25', date: '2026-12-20', img: 'img/cosmetics-dog.png', bg: 'green',
    title: { pl: 'Pobieranie jednym linkiem', en: 'One-link download' },
    text: { pl: 'Instalator ma stala nazwe, wiec jeden link zawsze pobiera najnowsza wersje.', en: 'The installer has a fixed name, so one link always downloads the newest version.' } },
  { ver: '0.15.24', date: '2026-12-20', img: 'img/cosmetics-dog.png', bg: 'green',
    title: { pl: 'Automatyczne aktualizacje', en: 'Automatic updates' },
    text: { pl: 'Launcher sam pobiera nowe wersje z GitHuba i instaluje je po kliknieciu Uruchom ponownie.', en: 'The launcher downloads new versions from GitHub by itself and installs them when you click Restart.' } },
  { ver: '0.15.22', date: '2026-12-20', img: 'img/cosmetics-dog.png', bg: 'green',
    title: { pl: 'Chibi: skiny slim', en: 'Chibi: slim skins' },
    text: { pl: 'Chibi rozpoznaje skiny slim (Alex), jest wiekszy (1,3 bloku) i nie odsuwa sie, gdy ruszasz z miejsca.', en: 'The Chibi recognises slim (Alex) skins, is bigger (1.3 blocks) and no longer steps back when you start walking.' } },
  { ver: '0.15.21', date: '2026-12-20', img: 'img/cosmetics-dog.png', bg: 'green',
    title: { pl: 'Chibi: losowe animacje', en: 'Chibi: random moves' },
    text: { pl: 'Chibi nie siada, tylko robi losowe animacje, plywa, lepiej skacze, pali sie w ogniu i trzyma blok jak ty.', en: 'The Chibi no longer sits: it plays random moves, swims, jumps better, burns in fire and holds a block like you.' } },
  { ver: '0.15.20', date: '2026-12-20', img: 'img/cosmetics-dog.png', bg: 'green',
    title: { pl: 'Chibi z animacjami nogard.dev', en: 'Chibi with nogard.dev animations' },
    text: { pl: 'Chibi ma animacje ze strony nogard.dev, rysowane z twojego skina: chodzenie, bieg, kucanie, skok, siadanie, palenie po lawie, teleport endermana, void i znikanie, gdy umierasz.', en: 'The Chibi now uses the nogard.dev animations, drawn from your skin: walking, running, crouching, jumping, sitting, burning after lava, the enderman teleport, the void and vanishing when you die.' } },
  { ver: '0.15.19', date: '2026-12-20', img: 'img/cosmetics-dog.png', bg: 'green',
    title: { pl: 'Nowy pupil: Chibi', en: 'New pet: Chibi' },
    text: { pl: 'Twoj wlasny skin jako maly ruchomy ludzik 2D, ktory chodzi za toba w grze. Plywa, pali sie po lawie, tanczy przy szafie grajacej, macha i nasladuje to, co robisz.', en: 'Your own skin as a small moving 2D chibi that follows you in the game. It swims, burns after lava, dances by a jukebox, waves and copies what you do.' } },
  { ver: '0.15.18', date: '2026-12-20', img: 'img/cosmetics-dog.png', bg: 'green',
    title: { pl: 'Piesek podchodzi do ciebie', en: 'The Puppy comes to you' },
    text: { pl: 'Gdy sie zatrzymasz, piesek podchodzi az do ciebie i nie wchodzi glowa w bloki. Kursor w pelnym ekranie znowu widac.', en: 'When you stop, the Puppy walks all the way to you and keeps its head out of blocks. The cursor shows again in full screen.' } },
  { ver: '0.15.17', date: '2026-12-20', img: 'img/cosmetics-dog.png', bg: 'green',
    title: { pl: 'Piesek skacze w pore', en: 'The Puppy jumps in time' },
    text: { pl: 'Piesek skacze, zanim dotknie bloku glowa, chodzi po skosie prosto i nie robi bunny hopa.', en: 'The Puppy jumps before its head touches a block, walks diagonals straight and no longer bunny hops.' } },
  { ver: '0.15.16', date: '2026-12-20', img: 'img/cosmetics-dog.png', bg: 'green',
    title: { pl: 'Piesek jak prawdziwe zwierze', en: 'The Puppy acts like a real animal' },
    text: { pl: 'Stoi na ziemi, szuka drogi, obchodzi sciany, biega spokojniej, a po kliknieciu robi serduszka.', en: 'It stands on the ground, finds its way round walls, runs calmer and shows hearts when you click it.' } },
  { ver: '0.15.15', date: '2026-12-20', img: 'img/cosmetics-dog.png', bg: 'green',
    title: { pl: 'Piesek chodzi lepiej', en: 'The Puppy walks better' },
    text: { pl: 'Piesek nie skacze razem z toba, wchodzi na plyty i sciezki bez skakania i nie wisi nad trawa.', en: 'The Puppy no longer jumps with you, walks up slabs and paths and no longer floats over grass.' } },
  { ver: '0.15.14', date: '2026-12-20', img: 'img/cosmetics-dog.png', bg: 'green',
    title: { pl: 'Pierwszy pupil: Piesek', en: 'First pet: the Puppy' },
    text: { pl: 'Zaloz Pieska w Szafce: w grze chodzi za toba, siada, gdy stoisz, i biegnie, gdy sprintujesz.', en: 'Wear the Puppy in the Wardrobe: in the game it follows you, sits when you stand and runs when you sprint.' } },
  { ver: '0.15.13', date: '2026-12-19', img: 'img/nav/board.png', bg: 'gold',
    title: { pl: 'Profil i Tablica w stylu lobby', en: 'Profile and Board in the lobby style' },
    text: { pl: 'Profil i Tablica wygladaja jak ekran glowny, a kopiowanie kodu profilu dziala.', en: 'The profile page and the Board look like the home screen, and copying a profile code works.' } },
  { ver: '0.15.12', date: '2026-12-19', img: 'img/nav/profiles.png', bg: 'purple',
    title: { pl: 'Kody profili bez logowania', en: 'Profile codes without sign-in' },
    text: { pl: 'Kody profili tworza sie od razu, bez sprawdzania konta w Mojangu.', en: 'Profile codes are made straight away, without checking the account with Mojang.' } },
  { ver: '0.15.11', date: '2026-12-19', img: 'img/nav/profiles.png', bg: 'purple',
    title: { pl: 'Dokladniejsze bledy kodow', en: 'Clearer code errors' },
    text: { pl: 'Pod kodem profilu widac, dlaczego nie udalo sie go utworzyc.', en: 'The profile code shows why it could not be made.' } },
  { ver: '0.15.10', date: '2026-12-19', img: 'img/nav/skin.png', bg: 'green',
    title: { pl: 'Steve bez logowania', en: 'Steve when signed out' },
    text: { pl: 'Bez zalogowania widac skin Steve. Profil z kodu ma swoja prawdziwa nazwe.', en: 'Signed out you see the Steve skin. A profile from a code keeps its real name.' } },
  { ver: '0.15.9', date: '2026-12-19', img: 'img/nav/profiles.png', bg: 'purple',
    title: { pl: 'Poprawka kodow profili', en: 'Profile code fix' },
    text: { pl: 'Kody profili nie prosza juz bez powodu o logowanie, tylko mowia, co poszlo nie tak.', en: 'Profile codes no longer ask you to sign in for no reason; they say what went wrong.' } },
  { ver: '0.15.8', date: '2026-12-19', img: 'img/nav/profiles.png', bg: 'purple',
    title: { pl: 'Kody profili dzialaja', en: 'Profile codes work' },
    text: { pl: 'Kody profili lacza sie z serwerem kodow, wiec mozesz juz dzielic sie profilami. Wiekszy napis na ekranie startowym.', en: 'Profile codes now connect to the code server, so you can share profiles. Bigger text on the start screen.' } },
  { ver: '0.15.7', date: '2026-12-19', img: 'img/shop/v2/skarbiec.png', bg: 'blue',
    title: { pl: 'Ekran startowy i sklep Stripe', en: 'Start screen and Stripe shop' },
    text: { pl: 'Niebieski ekran z kafelkami na start, Gosc z logo Microsoftu, szare logowanie i platnosci przez Stripe.', en: 'A blue tiled start screen, Guest with the Microsoft logo, a grey sign-in window and payments through Stripe.' } },
  { ver: '0.15.6', date: '2026-12-18', img: 'img/ui/logo-square.png', bg: 'green',
    title: { pl: 'Nowe okno logowania', en: 'New sign-in window' },
    text: { pl: 'Okno logowania w stylu gry: tlo ze swiata, duzy zielony przycisk Zaloguj przez Microsoft.', en: 'Game-style sign-in window: world backdrop and a big green Sign in with Microsoft button.' } },
  { ver: '0.15.5', date: '2026-12-18', img: 'img/ui/i-shirt.png', bg: 'blue',
    title: { pl: 'Nowy wyglad', en: 'New look' },
    text: { pl: 'Nowe ikonki menu, jasniejsze tlo, kwadratowe ramki z cieniem jak URUCHOM i skin stojacy przodem.', en: 'New menu icons, lighter background, square frames with URUCHOM-style shadows and a front-facing skin.' } },
  { ver: '0.15.4', date: '2026-12-18', img: 'img/fx/news-tlo.png', bg: 'green',
    title: { pl: 'Zywe tlo', en: 'Living background' },
    text: { pl: 'Kwiatki i trawa kolysza sie na wietrze, spadaja liscie, a w Netherze plynie lawa i unosza sie iskry.', en: 'Flowers and grass sway in the wind, leaves fall, and in the Nether the lava flows and sparks rise.' } },
  { ver: '0.15.3', date: '2026-12-18', img: 'img/nav/skin.png', bg: 'green',
    title: { pl: 'Skin w stylu kreskowki', en: 'Cartoon style skin' },
    text: { pl: 'Kreskowkowe cienie w kolorze tla, nowa poza, mruganie i losowe odruchy postaci.', en: 'Cartoon shading in the colours of the background, a new stance, blinking and random idle moves.' } },
  { ver: '0.15.2', date: '2026-12-18', img: 'img/nav/board.png', bg: 'gold',
    title: { pl: 'Kody profili, kilka kont i Tablica', en: 'Profile codes, several accounts and the Board' },
    text: { pl: 'Udostepniaj profil krotkim kodem, dodaj kilka kont Minecraft, nowe ikonki menu i nowa zakladka Tablica.', en: 'Share a profile with a short code, add several Minecraft accounts, new menu icons and the new Board tab.' } },
  { ver: '0.15.1', date: '2026-12-18', img: 'img/icon.png', bg: 'blue',
    title: { pl: 'Odswiezony wyglad i skin 3D', en: 'Refreshed look and 3D skin' },
    text: { pl: 'Druga warstwa skina w 3D, swiatlo zalezne od tla, nowe profile, skin po nicku, launcher zostaje w tle podczas gry.', en: '3D second skin layer, light that follows the background, new profile page, skin by nick, the launcher stays in the background while playing.' } },
  { ver: '0.15.0', date: '2026-12-17', img: 'img/shop/v2/skarbiec.png', bg: 'gold',
    title: { pl: 'Prawdziwy sklep (Tebex)', en: 'Real shop (Tebex)' },
    text: { pl: 'Pakiety monet kupisz przez Tebex: BLIK, przelew, karta. Saldo, prezent i kody sa na serwerze sklepu.', en: 'Buy coin packs through Tebex: BLIK, bank transfer, card. Balance, gift and codes live on the shop server.' } },
  { ver: '0.14.1', date: '2026-12-17', img: 'img/icon.png', bg: 'blue',
    title: { pl: 'Creator Client: nowy wyglad', en: 'Creator Client: new look' },
    text: { pl: 'Szafka i sklep w grze pod Esc, logo w menu, konto pod social mediami, saldo zamiast sklepu, klik w postac otwiera Szafke.', en: 'Wardrobe and shop in the game under Esc, logo in the menu, account under the socials, balance instead of the shop sign, clicking the character opens the Wardrobe.' } },
  { ver: '0.14.0', date: '2026-12-17', img: 'img/shop/v2/prezent.png', bg: 'green',
    title: { pl: 'Nowa Szafka i prezent 250 monet', en: 'New Wardrobe and a 250-coin gift' },
    text: { pl: 'Szafka z kolorami rzadkosci, przycisk Szafka w menu pauzy w grze, pierwszy prezent daje 250 monet.', en: 'Wardrobe with rarity colours, a Wardrobe button in the in-game pause menu, the first gift gives 250 coins.' } },
  { ver: '0.11.0', date: '2026-12-16', img: 'img/shop/v2/prezent.png', bg: 'green',
    title: { pl: 'Mojang zatwierdzil launcher!', en: 'Mojang approved the launcher!' },
    text: { pl: 'Mozna juz grac. Nowe tlo, serpentyny przy prezencie, ciche dzwieki i wiekszy sklep.', en: 'You can play now. New background, streamers for the gift, quiet sounds and a bigger shop.' } },
  { ver: '0.10.2', date: '2026-12-16', img: 'img/shop/v2/lock.png', bg: 'gold',
    title: { pl: 'Kupione oferty z klodka', en: 'Bought offers get a padlock' },
    text: { pl: 'Kupiona oferta obraca sie, szarzeje i dostaje klodke na 20 minut. Kod ODSWIEZ odblokowuje wszystko.', en: 'A bought offer flips, turns grey and gets a padlock for 20 minutes. The code ODSWIEZ unlocks everything.' } },
  { ver: '0.10.1', date: '2026-12-16', img: 'img/shop/v2/prezent.png', bg: 'green',
    title: { pl: 'Animacje i dzwieki', en: 'Animations and sounds' },
    text: { pl: 'Confetti i obrot karty przy prezencie, dzwieki klikniec, nowe ikonki Discord, YouTube i TikTok.', en: 'Confetti and a card flip for the gift, click sounds, new Discord, YouTube and TikTok icons.' } },
  { ver: '0.10.0', date: '2026-12-16', img: 'img/shop/v2/skarbiec.png', bg: 'gold',
    title: { pl: 'Nowy wyglad i nowy sklep', en: 'New look and new shop' },
    text: { pl: 'Nowy ekran glowny, sklep z darmowym prezentem co 6 godzin i okno informacji.', en: 'A new home screen, a shop with a free gift every 6 hours and an info window.' } },
  { ver: '0.9.1', date: '2026-12-16', img: 'img/shop/v2/prezent.png', bg: 'green',
    title: { pl: 'Profile i kody', en: 'Profiles and codes' },
    text: { pl: 'Profile z wlasnymi ikonkami i kolorami, kody promocyjne do monet, Szafka z zakladkami.', en: 'Profiles with their own icons and colours, promo codes for coins, a Wardrobe with tabs.' } },
  { ver: '0.8.0', date: '2026-12-16', img: 'img/shop/v2/maly.png', bg: 'blue',
    title: { pl: 'Nowe guziki i odznaki', en: 'New buttons and badges' },
    text: { pl: 'Guziki URUCHOM / ZATRZYMAJ i odznaka YouTube lub TikTok przy nicku w grze.', en: 'START / STOP buttons and a YouTube or TikTok badge next to your in-game name.' } },
  { ver: '0.7.0', date: '2026-12-15', img: 'img/shop/v2/beczka.png', bg: 'purple',
    title: { pl: 'Wbudowane nagrywanie', en: 'Built-in recording' },
    text: { pl: 'Nagrywaj gre bez OBS i zapisuj powtorke ostatnich sekund jednym klawiszem.', en: 'Record without OBS and save a replay of the last seconds with one key.' } },
];
function newsCard(n, i) {
  const lang = state.lang === 'pl' ? 'pl' : 'en';
  const d = new Date(`${n.date}T12:00:00`).toLocaleDateString(lang === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const tag = i === 0 ? `<span class="news-new">${esc(t('news.new'))}</span>` : '';
  return `<article class="news-card"><div class="news-pic ${n.bg}"><img src="${n.img}" alt=""></div><div class="news-body"><div class="news-top"><b>${esc(n.title[lang])}</b>${tag}</div><span class="news-date">v${n.ver} · ${esc(d)}</span><p>${esc(n.text[lang])}</p></div></article>`;
}
function renderNews() {
  $('news-strip').innerHTML = NEWS.slice(0, 2).map(newsCard).join('');
  $('news-list').innerHTML = NEWS.map(newsCard).join('');
  for (const c of $('news-strip').querySelectorAll('.news-card')) c.addEventListener('click', () => showView('news'));
}
renderNews();

// ---------- small sound effects (made with Web Audio, no sound files) ----------
let audioCtx = null;
function sfx(kind) {
  if (kind !== 'hover') return; // only the soft tick when moving between packs
  try {
    audioCtx = audioCtx || new AudioContext();
    const ctx = audioCtx;
    const now = ctx.currentTime;
    const tone = (freq, end, start, dur, vol, type = 'sine') => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, now + start);
      o.frequency.exponentialRampToValueAtTime(end, now + start + dur);
      g.gain.setValueAtTime(0.0001, now + start);
      g.gain.exponentialRampToValueAtTime(vol, now + start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      o.connect(g).connect(ctx.destination);
      o.start(now + start);
      o.stop(now + start + dur + 0.02);
    };
    if (kind === 'pop') tone(880, 220, 0, 0.11, 0.35);
    else if (kind === 'click') tone(700, 260, 0, 0.07, 0.09);
    else if (kind === 'hover') tone(1250, 1180, 0, 0.05, 0.035);
    else if (kind === 'soft') tone(520, 300, 0, 0.08, 0.18);
    else if (kind === 'coin') { tone(988, 980, 0, 0.09, 0.22, 'square'); tone(1319, 1310, 0.08, 0.22, 0.2, 'square'); }
    else if (kind === 'error') { tone(300, 180, 0, 0.16, 0.25, 'triangle'); tone(220, 140, 0.14, 0.2, 0.25, 'triangle'); }
    else if (kind === 'whoosh') tone(240, 900, 0, 0.18, 0.08, 'sawtooth');
  } catch {
    // no audio device: just stay silent
  }
}
// A quiet "pop" for every click on a button, and a soft tick when the mouse moves from pack to pack.
document.addEventListener('click', (e) => {
  const b = e.target.closest('button, .htab, select, .news-card');
  if (b && !b.closest('[data-offer]') && !b.matches('#btn-play, #gift-btn, [data-channel], #btn-discord, #promo-go, #nc-ok')) sfx('click');
}, true);
let lastHover = null;
document.addEventListener('mouseover', (e) => {
  const card = e.target.closest('.s2-card');
  if (card && card !== lastHover) sfx('hover');
  lastHover = card;
});
// The shop window grows to fill the launcher (up to 115%) so nothing is too small.
function fitShop() {
  const box = $('shop-box');
  box.style.zoom = '1';
  const k = Math.min(1.15, (window.innerWidth - 40) / box.offsetWidth, (window.innerHeight - 60) / box.offsetHeight);
  box.style.zoom = String(Math.max(0.6, k));
}
window.addEventListener('resize', () => {
  if (!$('shop-modal').hidden) fitShop();
});
// Popup in the middle: "Nie podlaczono" (payments, or the play preview without an account).
function notConnected(title, text, withLogin = false) {
  sfx('error');
  $('nc-title').textContent = title;
  $('nc-text').textContent = text;
  $('nc-login').hidden = !withLogin;
  const pop = $('nc-pop');
  pop.hidden = false;
  pop.classList.remove('show');
  void pop.offsetWidth;
  pop.classList.add('show');
}
function closeNotConnected() {
  $('nc-pop').hidden = true;
}
$('nc-ok').addEventListener('click', () => {
  sfx('soft');
  closeNotConnected();
});
$('nc-login').addEventListener('click', () => {
  closeNotConnected();
  openLogin('login.toPlay', play);
});
$('nc-pop').addEventListener('mousedown', (e) => {
  if (e.target === $('nc-pop')) closeNotConnected();
});
// Streamers (serpentyny): long ribbons shot up from the whole card, curling while they fall.
function streamers(card, count = 34) {
  const r = card.getBoundingClientRect();
  const colors = ['#ffd23f', '#ff5a5a', '#5cc152', '#4f97e0', '#b07cf0', '#ffffff', '#ff8a1f'];
  for (let i = 0; i < count; i++) {
    const s = document.createElement('i');
    s.className = 'streamer';
    s.style.background = colors[i % colors.length];
    s.style.left = `${r.left + 10 + Math.random() * (r.width - 20)}px`;
    s.style.top = `${r.top + 20 + Math.random() * (r.height - 40)}px`;
    s.style.height = `${18 + Math.random() * 22}px`;
    document.body.appendChild(s);
    const dx = (Math.random() - 0.5) * 260;
    const up = -(140 + Math.random() * 180);
    const wobble = 18 + Math.random() * 22;
    const spin = (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540);
    const frames = [];
    for (let k = 0; k <= 14; k++) {
      const tt = k / 14;
      const x = dx * tt + Math.sin(tt * Math.PI * 4 + i) * wobble;
      const y = up * tt + 560 * tt * tt;
      frames.push({ transform: `translate(${x}px, ${y}px) rotate(${spin * tt}deg) scaleX(${0.6 + 0.4 * Math.cos(tt * Math.PI * 6)})`, opacity: tt < 0.8 ? 1 : 1 - (tt - 0.8) * 5 });
    }
    s.animate(frames, { duration: 1500 + Math.random() * 700, delay: Math.random() * 120, easing: 'linear', fill: 'forwards' }).onfinish = () => s.remove();
  }
}
// Confetti: little pixel squares shoot up from an element and fall down.
function confetti(from, count = 46) {
  const r = from.getBoundingClientRect();
  const colors = ['#ffd23f', '#ff5a5a', '#5cc152', '#4f97e0', '#b07cf0', '#ffffff', '#ff8a1f'];
  for (let i = 0; i < count; i++) {
    const c = document.createElement('i');
    c.className = 'confetti';
    c.style.background = colors[i % colors.length];
    const size = 6 + Math.round(Math.random() * 5);
    c.style.width = `${size}px`;
    c.style.height = `${size}px`;
    c.style.left = `${r.left + r.width / 2}px`;
    c.style.top = `${r.top + r.height / 2}px`;
    document.body.appendChild(c);
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
    const speed = 160 + Math.random() * 220;
    const dx = Math.cos(ang) * speed;
    const up = Math.sin(ang) * speed;
    const spin = (Math.random() - 0.5) * 900;
    const frames = [];
    for (let k = 0; k <= 10; k++) {
      const tt = k / 10;
      frames.push({
        transform: `translate(${dx * tt}px, ${up * tt + 520 * tt * tt}px) rotate(${spin * tt}deg)`,
        opacity: tt < 0.75 ? 1 : 1 - (tt - 0.75) * 4,
      });
    }
    c.animate(frames, { duration: 1100 + Math.random() * 500, easing: 'linear', fill: 'forwards' }).onfinish = () => c.remove();
  }
}

// Shop v2: the big Skarbiec card, a free gift every 6 hours and two smaller packs.
// With a shop server: payment through Stripe, the server adds the coins. Without one (local test mode):
// "buying" adds the coins locally and locks the offer for 20 minutes; the code ODSWIEZ unlocks everything.
const OFFERS = {
  big: { coins: 3500, bonus: 1000, pln: '99,99', usd: '24.99' }, // no crossed-out "old" price: it was never charged
  small: { coins: 400, pln: '19,99', usd: '4.99' },
  barrel: { coins: 2000, pln: '79,99', usd: '19.99' },
};
const price = (o) => (state.lang === 'pl' ? `${o.pln} PLN` : `$${o.usd}`);
let giftTimer = null;
const shopState = { giftNext: 0, locks: {} };
const clock = (ms) => {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(sec / 3600);
  const m = String(Math.floor((sec % 3600) / 60)).padStart(h ? 2 : 1, '0');
  const ss = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${m}:${ss}` : `${m}:${ss}`;
};
function renderShop() {
  const two = (k) => esc(t(k)).replace(' ', '<br>');
  const coinLine = (n) => `<div class="s2-amt"><img src="img/shop/dollar.png" alt=""><span>${n} ${esc(t('shop.coinsWord'))}</span></div>`;
  const lock = (k) => `<div class="s2-lockbox"><img class="s2-lock" src="img/shop/v2/lock.png" alt=""><span class="s2-locktext" id="lockline-${k}">${esc(t('shop.again'))}</span></div>`;
  // gifts scattered in the background of the free card (positions live in the stylesheet: inline styles are blocked)
  const gifts = [1, 2, 3, 4, 5].map((i) => `<img class="s2-bggift g${i}" src="img/shop/v2/prezent.png" alt="">`).join('');
  $('packs').innerHTML = `
  <button class="s2-card s2-big" data-offer="big" id="offer-big">
    <span class="s2-shine x0"></span>
    <span class="s2-tag red">${esc(t('shop.bestOffer'))}</span>
    <b class="s2-name s2-bigname">${esc(t('shop.big'))}</b>
    <div class="s2-amt"><img src="img/shop/dollar.png" alt=""><span>${OFFERS.big.coins} + ${OFFERS.big.bonus} ${esc(t('shop.bonus'))}</span></div>
    <div class="s2-art"><span class="s2-rays"></span><span class="s2-light"></span><img class="s2-img bob" src="img/shop/v2/skarbiec.png" alt="">${lock('big')}</div>
    <div class="s2-note">${esc(t('shop.bigNote'))}</div>
    <div class="s2-pricerow"><span class="s2-price big" id="price-big">${price(OFFERS.big)}</span></div>
  </button>
  <div class="s2-card s2-gift" id="gift-card">
    <span class="s2-shine x1"></span>${gifts}
    <div class="s2-info"><b class="s2-name">${two('shop.gift')}</b><div class="s2-sub" id="gift-sub">${esc(t('shop.daily'))}</div></div>
    <div class="s2-art"><span class="s2-light"></span><img class="s2-img bob w-gift" id="gift-img" src="img/shop/v2/prezent.png" alt=""></div>
    <button class="s2-green s2-btn" id="gift-btn">${esc(t('shop.claim'))}</button>
  </div>
  <button class="s2-card s2-small" data-offer="small" id="offer-small">
    <span class="s2-shine x2"></span>
    <span class="s2-tag yellow">${esc(t('shop.bestseller'))}</span>
    <div class="s2-info"><b class="s2-name">${two('shop.small')}</b>${coinLine(OFFERS.small.coins)}</div>
    <div class="s2-art"><span class="s2-light"></span><img class="s2-img w-small" src="img/shop/v2/maly.png" alt="">${lock('small')}</div>
    <span class="s2-price s2-btn" id="price-small">${price(OFFERS.small)}</span>
  </button>
  <button class="s2-card s2-barrel" data-offer="barrel" id="offer-barrel">
    <span class="s2-shine x3"></span>
    <div class="s2-info"><b class="s2-name">${two('shop.barrel')}</b>${coinLine(OFFERS.barrel.coins)}</div>
    <div class="s2-art"><span class="s2-light"></span><img class="s2-img w-barrel" src="img/shop/v2/beczka.png" alt="">${lock('barrel')}</div>
    <span class="s2-price s2-btn" id="price-barrel">${price(OFFERS.barrel)}</span>
  </button>`;
  for (const card of $('packs').querySelectorAll('[data-offer]')) card.addEventListener('click', () => buyOffer(card.dataset.offer));
  $('gift-btn').addEventListener('click', claimGift);
  paintShop();
  refreshShopState();
}
// Message under the promo field for shop errors (login needed, server down, payments not set up yet).
function shopErrorHint(res) {
  const code = res && res.error;
  if (!code || code === 'LOCKED' || code === 'NOT_YET') return;
  if (code === 'LOGIN_REQUIRED') {
    closeShop();
    openLogin();
    return;
  }
  const hint = $('promo-hint');
  hint.classList.remove('ok');
  const key = `shop.err.${code}`;
  hint.textContent = LANGS[state.lang][key] || en[key] ? t(key) : t('shop.err.SHOP_SERVER');
}
async function refreshShopState() {
  const res = await api.giftStatus();
  if (res && res.error) shopErrorHint(res);
  if (res && typeof res.coins === 'number' && res.coins !== (Number(state.settings.coins) || 0)) {
    state.settings.coins = res.coins;
    showCoins(res.coins);
  }
  shopState.giftNext = (res && res.next) || 0;
  shopState.locks = (res && res.locks) || {};
  shopState.firstGift = Boolean(res && res.first);
  shopState.topChance = (res && res.topChance) || 1;
  paintShop();
}
// Updates every card from shopState (also every second while the shop is open, for the countdowns).
function paintShop() {
  const now = Date.now();
  const card = $('gift-card');
  if (!card) return;
  const left = shopState.giftNext - now;
  const waiting = left > 0;
  card.classList.toggle('used', waiting);
  $('gift-btn').disabled = waiting;
  $('gift-btn').textContent = waiting ? clock(left) : t('shop.claim');
  $('gift-sub').textContent = waiting ? t('shop.next') : shopState.firstGift ? t('shop.firstGift') : t('shop.giftChance', { p: shopState.topChance || 1 });
  for (const key of Object.keys(OFFERS)) {
    const el = $(`offer-${key}`);
    const until = Number(shopState.locks[key]) || 0;
    const locked = until > now;
    el.classList.toggle('locked', locked);
    $(`price-${key}`).textContent = locked ? clock(until - now) : price(OFFERS[key]);
  }
}
// The card turns away, changes (apply) and turns back with a little overshoot.
async function flipCard(card, apply) {
  sfx('whoosh');
  await card.animate([{ transform: 'perspective(700px) rotateY(0deg)' }, { transform: 'perspective(700px) rotateY(90deg)' }], { duration: 260, easing: 'cubic-bezier(.5,0,.9,.4)', fill: 'forwards' }).finished;
  apply();
  await card.animate(
    [{ transform: 'perspective(700px) rotateY(-90deg)' }, { transform: 'perspective(700px) rotateY(8deg)', offset: 0.75 }, { transform: 'perspective(700px) rotateY(0deg)' }],
    { duration: 420, easing: 'cubic-bezier(.2,.7,.3,1)' },
  ).finished;
  card.getAnimations().forEach((a) => a.cancel());
}
const shopBusy = new Set();
async function buyOffer(key) {
  const card = $(`offer-${key}`);
  if (shopBusy.has(key)) return;
  if (card.classList.contains('locked')) {
    sfx('soft');
    card.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], { duration: 280 });
    return;
  }
  shopBusy.add(key);
  sfx('pop');
  card.classList.remove('pressed');
  void card.offsetWidth;
  card.classList.add('pressed');
  const res = await api.buyTest({ offer: key, nick: state.profile ? state.profile.name : $('player-name').textContent || 'Gracz' });
  if (!res || res.error) {
    shopBusy.delete(key);
    if (res && res.until) shopState.locks[key] = res.until;
    paintShop();
    shopErrorHint(res);
    return;
  }
  if (res.pending) {
    // real payment: Stripe opened in the browser, the coins arrive by themselves once it is paid
    shopBusy.delete(key);
    const hint = $('promo-hint');
    hint.classList.add('ok');
    hint.textContent = t('shop.payInBrowser');
    return;
  }
  const hint = $('promo-hint');
  hint.classList.add('ok');
  hint.textContent = t('shop.boughtTest', { n: res.added });
  const from = $(`price-${key}`);
  setTimeout(() => sfx('coin'), 120);
  const coins = flyCoins(from, $('shop-balance'), res.coins - res.added, res.coins);
  await new Promise((r) => setTimeout(r, 600));
  await flipCard(card, () => {
    shopState.locks[key] = res.until;
    paintShop();
  });
  await coins;
  shopBusy.delete(key);
}
async function claimGift() {
  const btn = $('gift-btn');
  if (btn.disabled) return;
  btn.disabled = true;
  const res = await api.claimGift();
  if (!res || res.error) {
    shopState.giftNext = (res && res.next) || 0;
    paintShop();
    shopErrorHint(res);
    return;
  }
  const hint = $('promo-hint');
  hint.classList.add('ok');
  hint.textContent = t('shop.giftOk', { n: res.added });
  sfx('pop');
  streamers($('gift-card'));
  setTimeout(() => sfx('coin'), 120);
  const coins = flyCoins(btn, $('shop-balance'), res.coins - res.added, res.coins);
  await new Promise((r) => setTimeout(r, 650));
  await flipCard($('gift-card'), () => {
    shopState.giftNext = res.next;
    shopState.firstGift = false;
    shopState.topChance = res.topChance || shopState.topChance;
    paintShop();
  });
  await coins;
}
$('promo-code').addEventListener('input', () => {
  $('promo-err').hidden = true;
  $('promo-err').parentElement.classList.remove('err');
});
$('promo-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = $('promo-code').value.trim();
  const hint = $('promo-hint');
  hint.classList.remove('ok');
  if (!code) {
    hint.textContent = t('shop.promoEmpty');
    return;
  }
  sfx('pop');
  const res = await api.redeemCode({ code });
  if (res && res.error && !['BAD_CODE', 'USED_CODE'].includes(res.error)) {
    shopErrorHint(res);
    return;
  }
  if (!res || res.error) {
    sfx('error');
    hint.textContent = '';
    $('promo-code').value = '';
    $('promo-err').hidden = false;
    $('promo-err').parentElement.classList.add('err');
    const form = $('promo-form');
    form.animate(
      [{ transform: 'translateX(0)' }, { transform: 'translateX(-10px)' }, { transform: 'translateX(9px)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-2px)' }, { transform: 'translateX(0)' }],
      { duration: 420, easing: 'ease-out' },
    );
    clearTimeout(form.errTimer);
    form.errTimer = setTimeout(() => {
      $('promo-err').hidden = true;
      $('promo-err').parentElement.classList.remove('err');
    }, 2600);
    return;
  }
  $('promo-err').hidden = true;
  $('promo-err').parentElement.classList.remove('err');
  $('promo-code').value = '';
  hint.classList.add('ok');
  if (res.reset) {
    hint.textContent = t('shop.resetDone');
    await flyCoins($('promo-go'), $('shop-balance'), Number($('shop-balance').querySelector('.coin-balance').textContent) || 0, 0);
    return;
  }
  if (res.refresh) {
    // ODSWIEZ: every used or locked card flips back to its normal side
    hint.textContent = t('shop.refreshed');
    const now = Date.now();
    const cards = [];
    if (shopState.giftNext > now) cards.push($('gift-card'));
    for (const key of Object.keys(OFFERS)) if ((Number(shopState.locks[key]) || 0) > now) cards.push($(`offer-${key}`));
    sfx('coin');
    await Promise.all(cards.map((c, i) => new Promise((r) => setTimeout(r, i * 120)).then(() => flipCard(c, () => {
      shopState.giftNext = 0;
      shopState.locks = {};
      paintShop();
    }))));
    shopState.giftNext = 0;
    shopState.locks = {};
    paintShop();
    return;
  }
  hint.textContent = t('shop.promoOk', { n: res.added });
  await flyCoins($('promo-go'), $('shop-balance'), res.coins - res.added, res.coins);
});

// coins fly from the button up to the balance, which counts up while they land
function showCoins(value) {
  for (const el of document.querySelectorAll('.coin-balance')) el.textContent = String(value);
}
// Balance change: the number simply counts to the new value, green while it grows, red while it drops.
async function flyCoins(from, to, start, end) {
  const nums = [...document.querySelectorAll('.coin-balance')];
  const diff = end - start;
  if (!diff) return;
  const cls = diff > 0 ? 'up' : 'down';
  for (const n of nums) n.classList.add(cls);
  const t0 = performance.now();
  const dur = Math.min(1800, 700 + Math.abs(diff) * 0.25);
  await new Promise((done) => {
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      showCoins(Math.round(start + diff * (1 - (1 - k) ** 3)));
      if (k < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  });
  showCoins(end);
  setTimeout(() => {
    for (const n of nums) n.classList.remove(cls);
  }, 350);
  state.settings.coins = end;
}


// ---------- profile page ----------
function formatPlayTime(sec) {
  const h = Math.floor((sec || 0) / 3600);
  const m = Math.floor(((sec || 0) % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}
function formatAgo(iso) {
  if (!iso) return t('profile.never');
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return t('profile.today');
  if (days === 1) return t('profile.yesterday');
  return t('profile.daysAgo', { n: days });
}
let profileTab = 'content';
function openProfile(id) {
  state.openProfileId = id;
  profileTab = 'content';
  showView('profile');
  renderProfilePage();
}
function renderProfileHead() {
  const p = profileById(state.openProfileId);
  if (!p) return;
  const icon = $('prof-icon');
  icon.innerHTML = '';
  icon.appendChild(profileIcon(p, 64));
  $('prof-name').textContent = p.name;
  const meta = $('prof-meta');
  meta.innerHTML = '';
  for (const [cls, text] of [['loader', `Fabric ${p.versionId}`], ['time', formatPlayTime(p.playSeconds)], ['ago', `${t('profile.lastPlayed')} ${formatAgo(p.lastPlayed)}`]]) {
    const item = document.createElement('span');
    item.className = `pv-m ${cls}`;
    item.textContent = text;
    meta.appendChild(item);
  }
}
// ---------- profile code: hidden under blur, eye to show, copy to share ----------
const profCodes = {};
function showProfileCode(visible) {
  const code = profCodes[state.openProfileId];
  $('prof-code').textContent = code || 'XXXX-XXXX';
  $('prof-code').classList.toggle('blur', !(visible && code));
}
async function ensureProfileCode() {
  const id = state.openProfileId;
  if (profCodes[id]) return profCodes[id];
  const msg = $('prof-code-msg');
  msg.className = 'pv-code-msg';
  msg.textContent = t('profile.codeMaking');
  const res = await api.shareProfile({ id });
  msg.textContent = '';
  if (!res || res.error) {
    if (res && res.error === 'LOGIN_REQUIRED') return void openLogin(); // really nobody signed in
    msg.classList.add('bad');
    const code = res && res.error;
    const key = code === 'SHOP_NOT_CONFIGURED' ? 'profile.codeNoServer' : `shop.err.${code}`;
    msg.textContent = LANGS[state.lang][key] || en[key] ? t(key) : t('profile.codeError');
    // the technical reason in small print, so a screenshot tells what happened
    if (res && res.detail && code !== 'SHOP_NOT_CONFIGURED') {
      const small = document.createElement('small');
      small.className = 'pv-code-detail';
      small.textContent = ` (${String(res.detail).slice(0, 60)})`;
      msg.appendChild(small);
    }
    return null;
  }
  profCodes[id] = String(res.code).replace(/^([0-9A-Z]{4})([0-9A-Z]{4})$/, '$1-$2');
  if (res.missing && res.missing.length) {
    msg.classList.add('warn');
    msg.textContent = t('profile.codeMissing', { n: res.missing.length });
  }
  return profCodes[id];
}
$('prof-code-eye').addEventListener('click', async () => {
  const hidden = $('prof-code').classList.contains('blur');
  if (hidden && !(await ensureProfileCode())) return;
  showProfileCode(hidden);
});
$('prof-code-copy').addEventListener('click', async () => {
  const code = await ensureProfileCode();
  if (!code) return;
  try {
    // the system clipboard through the app (the browser clipboard API is often refused in the launcher window)
    const ok = await api.copyText({ text: code }).catch(() => false);
    if (!ok) await navigator.clipboard.writeText(code);
    const msg = $('prof-code-msg');
    msg.className = 'pv-code-msg ok';
    msg.textContent = t('profile.codeCopied');
    setTimeout(() => {
      if (msg.textContent === t('profile.codeCopied')) msg.textContent = '';
    }, 2500);
  } catch {
    showProfileCode(true);
  }
});
function renderProfilePage() {
  renderProfileHead();
  showProfileCode(false);
  $('prof-code-msg').textContent = '';
  for (const b of document.querySelectorAll('#prof-tabs button')) b.classList.toggle('active', b.dataset.ptab === profileTab);
  for (const pane of document.querySelectorAll('#view-profile [data-ppane]')) pane.hidden = pane.dataset.ppane !== profileTab;
  if (profileTab === 'content') renderProfileMods();
  if (profileTab === 'worlds') renderWorlds();
  if (profileTab === 'logs') renderLog();
}
for (const b of document.querySelectorAll('#prof-tabs button')) {
  b.addEventListener('click', () => {
    if (b.dataset.ptab === 'folder') {
      api.openProfileFolder({ id: state.openProfileId });
      return;
    }
    profileTab = b.dataset.ptab;
    renderProfilePage();
  });
}
let profFilter = 'all';
let versionPicker = null; // { el, anchor, busy } while the mod version picker is open
async function renderProfileMods() {
  const id = state.openProfileId;
  if (!id) return;
  if (versionPicker && !versionPicker.busy) closeVersionPicker();
  const list = (await api.listMods({ profileId: id })).filter((m) => !m.builtIn);
  const query = $('prof-filter').value.trim().toLowerCase();
  const sort = $('prof-sort').value;
  $('prof-filter').placeholder = t('profile.searchN', { n: list.length });
  const box = $('prof-mods');
  box.innerHTML = '';
  const shown = list
    .filter((m) => !query || m.title.toLowerCase().includes(query) || (m.filename || '').toLowerCase().includes(query))
    .filter((m) => profFilter === 'all' || (profFilter === 'on' ? m.enabled : !m.enabled))
    .sort((a, b) => (sort === 'on' ? Number(b.enabled) - Number(a.enabled) : 0) || (sort === 'za' ? b.title.localeCompare(a.title) : a.title.localeCompare(b.title)));
  if (!shown.length) {
    const empty = document.createElement('div');
    empty.className = 'pv-empty';
    empty.textContent = list.length ? t('profile.noMatch') : t('profile.noMods');
    box.appendChild(empty);
    return;
  }
  for (const m of shown) {
    const row = document.createElement('div');
    row.className = 'pv-row';
    row.classList.toggle('off', !m.enabled);
    const name = document.createElement('div');
    name.className = 'pv-name';
    let icon;
    if (m.icon) {
      icon = document.createElement('img');
      icon.src = m.icon;
      icon.alt = '';
    } else {
      icon = document.createElement('div');
      icon.className = 'pv-noicon';
    }
    icon.classList.add('pv-modicon');
    const text = document.createElement('div');
    const title = document.createElement('b');
    title.textContent = m.title;
    const sub = document.createElement('small');
    sub.textContent = m.dependency ? t('mods.dependency') : m.manual ? t('mods.manual') : 'Modrinth';
    text.append(title, sub);
    name.append(icon, text);
    // mods from Modrinth: the version is a button that opens the version picker (downgrade / upgrade)
    const ver = document.createElement(m.id ? 'button' : 'div');
    ver.className = 'pv-ver';
    const vb = document.createElement('b');
    vb.textContent = m.version || '-';
    const vf = document.createElement('small');
    vf.textContent = m.filename || '';
    if (m.id) {
      ver.classList.add('pick');
      ver.title = t('mods.changeVersion');
      const top = document.createElement('span');
      top.className = 'pv-ver-top';
      const chev = document.createElement('i');
      chev.className = 'pv-chev';
      top.append(vb, chev);
      ver.append(top, vf);
      ver.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (versionPicker && versionPicker.anchor === ver) closeVersionPicker();
        else openVersionPicker(ver, m, id);
      });
    } else {
      ver.append(vb, vf);
    }
    const act = document.createElement('div');
    act.className = 'pv-act';
    const sw = document.createElement('button');
    sw.className = 'pv-switch';
    sw.classList.toggle('on', m.enabled);
    sw.title = m.enabled ? t('profile.turnOff') : t('profile.turnOn');
    sw.addEventListener('click', async () => {
      await api.toggleMod({ profileId: id, filename: m.filename, enabled: !m.enabled });
      renderProfileMods();
    });
    const del = document.createElement('button');
    del.className = 'pv-icon-btn';
    del.title = t('mods.remove');
    del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l1 2h4v2H4V5h4zm-3 6h12l-1 11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2zm4 2v9h1.5v-9zm3.5 0v9H15v-9z"/></svg>';
    del.addEventListener('click', async () => {
      if (!del.classList.contains('sure')) {
        del.classList.add('sure');
        del.title = t('profile.deleteSure');
        setTimeout(() => del.classList.remove('sure'), 2500);
        return;
      }
      await api.removeMod({ profileId: id, filename: m.filename });
      renderProfileMods();
    });
    act.append(sw, del);
    row.append(name, ver, act);
    box.appendChild(row);
  }
}

// ----- mod version picker: a mod is added in its newest version, here the player can pick an older (or newer) one -----
function closeVersionPicker() {
  if (!versionPicker) return;
  versionPicker.anchor.classList.remove('open');
  versionPicker.el.remove();
  versionPicker = null;
}
function placeVersionPicker() {
  if (!versionPicker) return;
  const { el, anchor } = versionPicker;
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
  const below = r.bottom + 6;
  const top = below + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 6) : below;
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}
function versionDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p2 = (n) => String(n).padStart(2, '0');
  return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`;
}
async function openVersionPicker(anchor, mod, profileId) {
  closeVersionPicker();
  const profile = profileById(profileId);
  const el = document.createElement('div');
  el.className = 'ver-pop';
  const head = document.createElement('div');
  head.className = 'ver-pop-head';
  const h = document.createElement('b');
  h.textContent = mod.title;
  const sub = document.createElement('small');
  sub.textContent = t('mods.versionsFor', { mc: profile ? profile.versionId : '' });
  head.append(h, sub);
  const list = document.createElement('div');
  list.className = 'ver-pop-list';
  list.innerHTML = `<div class="ver-pop-msg">${t('mods.loading')}</div>`;
  const hint = document.createElement('p');
  hint.className = 'ver-pop-hint';
  hint.textContent = t('mods.versionHint');
  el.append(head, list, hint);
  el.addEventListener('mousedown', (ev) => ev.stopPropagation());
  document.body.appendChild(el);
  anchor.classList.add('open');
  versionPicker = { el, anchor, busy: false };
  placeVersionPicker();

  const res = await api.modVersions({ projectId: mod.id, profileId });
  if (!versionPicker || versionPicker.el !== el) return; // closed while loading
  list.innerHTML = '';
  if (res && res.error) {
    const msg = document.createElement('div');
    msg.className = 'ver-pop-msg bad';
    msg.textContent = errorText(res);
    list.appendChild(msg);
    placeVersionPicker();
    return;
  }
  const versions = (res && res.versions) || [];
  if (!versions.length) {
    const msg = document.createElement('div');
    msg.className = 'ver-pop-msg';
    msg.textContent = t('mods.versionNone');
    list.appendChild(msg);
  }
  for (const v of versions) {
    const current = v.id === mod.versionId;
    const item = document.createElement('button');
    item.className = 'ver-item';
    item.classList.toggle('current', current);
    const txt = document.createElement('span');
    txt.className = 'ver-item-text';
    const num = document.createElement('b');
    num.textContent = v.number;
    const meta = document.createElement('small');
    const kind = v.type === 'beta' ? t('mods.versionBeta') : v.type === 'alpha' ? t('mods.versionAlpha') : '';
    meta.textContent = [versionDate(v.date), kind].filter(Boolean).join(' · ');
    txt.append(num, meta);
    item.appendChild(txt);
    const tags = document.createElement('span');
    tags.className = 'ver-tags';
    if (v.newest) {
      const tg = document.createElement('span');
      tg.className = 'ver-tag new';
      tg.textContent = t('mods.versionNewest');
      tags.appendChild(tg);
    }
    if (current) {
      const tg = document.createElement('span');
      tg.className = 'ver-tag cur';
      tg.textContent = t('mods.versionCurrent');
      tags.appendChild(tg);
    }
    item.appendChild(tags);
    item.addEventListener('click', async () => {
      if (current || versionPicker.busy) return;
      if (state.playing) {
        showStatusIn('profile', t('mods.versionGameRunning'), true);
        return;
      }
      versionPicker.busy = true;
      el.classList.add('busy');
      for (const b of list.querySelectorAll('.ver-item')) b.disabled = true;
      meta.textContent = t('mods.versionSwitching');
      const r = await api.setModVersion({ projectId: mod.id, versionId: v.id, profileId });
      versionPicker.busy = false;
      closeVersionPicker();
      if (r && r.error) {
        showStatusIn('profile', errorText(r), true);
      } else {
        const extra = r && r.installed && r.installed.length > 1 ? ` ${t('mods.installedWith', { list: r.installed.slice(1).join(', ') })}` : '';
        showStatusIn('profile', `${t('mods.versionChanged', { title: mod.title, version: v.number })}${extra}`, false);
      }
      renderProfileMods();
    });
    list.appendChild(item);
  }
  placeVersionPicker();
  const cur = list.querySelector('.ver-item.current');
  if (cur) cur.scrollIntoView({ block: 'nearest' });
}
document.addEventListener('mousedown', (ev) => {
  // a click on the version button itself toggles the picker in its own handler
  if (versionPicker && !versionPicker.busy && !versionPicker.anchor.contains(ev.target)) closeVersionPicker();
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && versionPicker && !versionPicker.busy) closeVersionPicker();
});
document.addEventListener(
  'scroll',
  (ev) => {
    if (!versionPicker || versionPicker.el.contains(ev.target)) return;
    if (versionPicker.busy) placeVersionPicker();
    else closeVersionPicker();
  },
  true,
);
window.addEventListener('resize', () => placeVersionPicker());

for (const c of document.querySelectorAll('#prof-chips button')) {
  c.addEventListener('click', () => {
    profFilter = c.dataset.pfilter;
    for (const x of document.querySelectorAll('#prof-chips button')) x.classList.toggle('on', x === c);
    renderProfileMods();
  });
}
$('prof-sort').addEventListener('change', () => renderProfileMods());
$('prof-mods-refresh').addEventListener('click', () => renderProfileMods());
$('prof-mods-folder').addEventListener('click', () => api.openProfileFolder({ id: state.openProfileId, sub: 'mods' }));
$('prof-open-folder').addEventListener('click', () => api.openProfileFolder({ id: state.openProfileId }));
$('prof-filter').addEventListener('input', () => renderProfileMods());
$('prof-browse').addEventListener('click', () => {
  mods.profileId = state.openProfileId;
  showView('mods');
});
$('prof-play').addEventListener('click', async () => {
  state.settings = await api.setSettings({ profileId: state.openProfileId });
  fillProfileSelect();
  showView('home');
  if (playMode() === 'idle') play();
});
$('prof-settings').addEventListener('click', () => openProfileModal(state.openProfileId));
async function renderWorlds() {
  const box = $('prof-worlds');
  const list = await api.profileWorlds({ id: state.openProfileId });
  box.innerHTML = '';
  if (!list.length) {
    box.innerHTML = `<div class="pv-empty">${esc(t('profile.noWorlds'))}</div>`;
    return;
  }
  for (const w of list) {
    const row = document.createElement('div');
    row.className = 'pv-row world';
    const icon = document.createElement('div');
    icon.className = 'pv-noicon world pv-modicon';
    const text = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = w.name;
    const sub = document.createElement('small');
    sub.textContent = `${t('profile.lastPlayed')} ${formatAgo(w.modified)}`;
    text.append(b, sub);
    const name = document.createElement('div');
    name.className = 'pv-name';
    name.append(icon, text);
    row.append(name);
    box.appendChild(row);
  }
}
async function renderLog() {
  const text = await api.profileLog({ id: state.openProfileId });
  $('prof-log').textContent = text || t('profile.noLog');
  $('prof-log').scrollTop = 1e9;
}
$('prof-log-refresh').addEventListener('click', () => renderLog());

// ---------- new profile / profile settings ----------
let editingProfile = null;
let pickedIcon = 0;
let pickedGlyph = '';
async function openProfileModal(id) {
  editingProfile = id ? profileById(id) : null;
  if (!state.versions.length) await loadVersions();
  $('pm-title').textContent = editingProfile ? t('profile.editTitle') : t('profile.newTitle');
  $('pm-save').textContent = editingProfile ? t('profile.save') : t('profile.create');
  $('pm-name').value = editingProfile ? editingProfile.name : '';
  $('pm-name').placeholder = t('profile.namePlaceholder');
  $('pm-delete').hidden = !editingProfile || state.profiles.length < 2;
  $('pm-delete').dataset.confirm = '';
  $('pm-delete').textContent = t('profile.delete');
  $('pm-hint').textContent = '';
  $('pm-code-row').hidden = Boolean(editingProfile);
  $('pm-code').value = '';
  pickedIcon = editingProfile ? editingProfile.icon || 0 : state.profiles.length % PROFILE_COLORS.length;
  pickedGlyph = editingProfile ? editingProfile.glyph || '' : PROFILE_GLYPHS[state.profiles.length % PROFILE_GLYPHS.length];
  fillVersionSelect($('pm-version'), editingProfile ? editingProfile.versionId : '26.2');
  renderIconPicker();
  $('profile-modal').hidden = false;
  document.body.classList.add('modal-open');
  $('pm-name').focus();
}
// Paste a profile code: makes a new profile and downloads the same mods
api.onImportProgress((p) => {
  if (!$('profile-modal').hidden && p.total) $('pm-hint').textContent = p.done < p.total ? t('profile.importing', { done: p.done + 1, total: p.total, title: p.title || '' }) : '';
});
$('pm-code').addEventListener('input', () => {
  const raw = $('pm-code').value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 8);
  $('pm-code').value = raw.length > 4 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw;
});
$('pm-code-go').addEventListener('click', async () => {
  const code = $('pm-code').value.trim();
  if (code.replace(/-/g, '').length !== 8) {
    $('pm-hint').textContent = t('profile.codeBad');
    return;
  }
  $('pm-code-go').disabled = true;
  $('pm-hint').textContent = t('profile.importStart');
  const res = await api.importProfile({ code });
  $('pm-code-go').disabled = false;
  if (!res || res.error) {
    $('pm-hint').textContent = t(res && res.error === 'BAD_CODE' ? 'profile.codeBad' : res && res.error === 'SHOP_NOT_CONFIGURED' ? 'profile.codeNoServer' : 'profile.codeError');
    return;
  }
  state.profiles = await api.listProfiles();
  closeProfileModal();
  openProfile(res.profile.id);
  const notes = [];
  if (res.failed.length) notes.push(t('profile.importFailed', { list: res.failed.join(', ') }));
  if (res.missing.length) notes.push(t('profile.importMissing', { list: res.missing.join(', ') }));
  const msg = $('prof-code-msg');
  msg.className = `pv-code-msg ${notes.length ? 'warn' : 'ok'}`;
  msg.textContent = notes.length ? notes.join(' ') : t('profile.importDone', { n: res.installed });
});
function closeProfileModal() {
  $('profile-modal').hidden = true;
  document.body.classList.remove('modal-open');
}
function renderPreview() {
  const box = $('pm-preview');
  box.innerHTML = '';
  box.appendChild(profileIcon({ name: $('pm-name').value || t('profile.namePlaceholder'), icon: pickedIcon, glyph: pickedGlyph }, 72));
}
function renderGlyphPicker() {
  const box = $('pm-glyphs');
  box.innerHTML = '';
  for (const g of ['', ...PROFILE_GLYPHS]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pm-glyph';
    b.classList.toggle('on', g === pickedGlyph);
    b.style.background = PROFILE_COLORS[pickedIcon];
    if (g) {
      const img = document.createElement('img');
      img.src = `img/picons/${g}.png`;
      img.alt = g;
      b.appendChild(img);
    } else b.textContent = ($('pm-name').value || t('profile.namePlaceholder')).trim().charAt(0).toUpperCase();
    b.addEventListener('click', () => {
      pickedGlyph = g;
      renderIconPicker();
    });
    box.appendChild(b);
  }
}
$('pm-name').addEventListener('input', () => renderIconPicker());
function renderIconPicker() {
  renderPreview();
  renderGlyphPicker();
  const box = $('pm-icons');
  box.innerHTML = '';
  PROFILE_COLORS.forEach((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pm-color';
    b.style.background = c;
    b.classList.toggle('on', i === pickedIcon);
    b.addEventListener('click', () => {
      pickedIcon = i;
      renderIconPicker();
    });
    box.appendChild(b);
  });
}
$('pm-all').addEventListener('change', () => fillVersionSelect($('pm-version'), $('pm-version').value));
$('pm-close').addEventListener('click', closeProfileModal);
$('profile-modal').addEventListener('mousedown', (e) => {
  if (e.target === $('profile-modal')) closeProfileModal();
});
$('profile-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('pm-name').value.trim() || t('profile.namePlaceholder');
  const versionId = $('pm-version').value;
  if (!versionId) return;
  if (editingProfile) {
    await api.updateProfile({ id: editingProfile.id, patch: { name, versionId, icon: pickedIcon, glyph: pickedGlyph } });
    state.profiles = await api.listProfiles();
    closeProfileModal();
    renderProfilePage();
  } else {
    const p = await api.createProfile({ name, versionId, icon: pickedIcon, glyph: pickedGlyph });
    state.settings = await api.getSettings();
    state.profiles = await api.listProfiles();
    closeProfileModal();
    profileNavOpen = true;
    openProfile(p.id);
  }
  fillProfileSelect();
  renderProfileNav();
});
$('pm-delete').addEventListener('click', async () => {
  const btn = $('pm-delete');
  if (!btn.dataset.confirm) {
    btn.dataset.confirm = '1';
    btn.textContent = t('profile.deleteConfirm');
    return;
  }
  const res = await api.deleteProfile({ id: editingProfile.id });
  if (res && res.error) {
    $('pm-hint').textContent = t('profile.lastOne');
    return;
  }
  state.settings = await api.getSettings();
  state.profiles = await api.listProfiles();
  closeProfileModal();
  fillProfileSelect();
  showView('home');
});

// ---------- wardrobe: tabs "Skins" (default) and "Cosmetics" (bought with coins) ----------
for (const b of document.querySelectorAll('#locker-tabs button')) {
  b.addEventListener('click', () => {
    for (const x of document.querySelectorAll('#locker-tabs button')) x.classList.toggle('active', x === b);
    for (const pane of document.querySelectorAll('[data-lpane]')) pane.hidden = pane.dataset.lpane !== b.dataset.ltab;
  });
}
// ---------- wardrobe (laid out like a cosmetics wardrobe: categories, rarity colours, sections) ----------
// From the most common to the rarest: the Wardrobe lists them in this order (legendary near the bottom, limited last).
const RARITIES = [
  { id: 'default', price: 0 }, // free for everyone
  { id: 'common', price: 100 },
  { id: 'uncommon', price: 150 },
  { id: 'rare', price: 250 },
  { id: 'epic', price: 700 },
  { id: 'legendary', price: 1500 },
  { id: 'limited', price: 0 }, // limited edition: only for the first players
];
const COSMETIC_SUBS = ['pets', 'statrack'];
// Only cosmetics that really exist (no empty "coming soon" cards). Pets and statracks each have their own slot.
const CATALOG = [
  // the chibi is the one limited-edition item, for the first players of Creator Client (the puppy is left out for now)
  { id: 'chibi', sub: 'pets', rarity: 'limited', name: { pl: 'Chibi (Ty)', en: 'Chibi (You)' }, chibi: true, ready: true,
    desc: { pl: 'Mala wersja Ciebie w stylu chibi. Chodzi za Toba w grze. Mozesz dac mu skina dowolnego gracza.', en: 'A tiny chibi version of you that follows you in game. You can give it any player\'s skin.' } },
  // the skin slowly turns to gold with every mob killed (other Creator Client players see it too)
  { id: 'midas', sub: 'statrack', rarity: 'legendary', name: { pl: 'Statrack Midasa', en: 'Midas Statrack' }, midas: true, ready: true,
    desc: { pl: 'Kazdy zabity mob sie liczy, a Twoj skin powoli staje sie zloty, od dloni az po glowe. Widza to gracze z Creator Client.',
      en: 'Every mob you kill counts and your skin slowly turns gold, from the hands up to the head. Creator Client players see it.' } },
];
const wr = { cat: 'cosmetics', sub: null, item: null };
const rarityPrice = (r) => (RARITIES.find((x) => x.id === r) || RARITIES[4]).price;
const wornPet = () => (state.settings && state.settings.pet === 'chibi' ? 'chibi' : '');
const slotOf = (it) => (it.sub === 'pets' ? 'pet' : 'statrack');
const isWorn = (it) => Boolean(it.ready && state.settings && state.settings[slotOf(it)] === it.id);
const midasKills = () => (state.settings && Number(state.settings.midasKills)) || 0;
// the chibi can wear another player's skin (Wardrobe > Chibi > nick); this is that skin once it is downloaded
let chibiNickSkin = { nick: '', dataUrl: '', slim: false, busy: false };
function chibiSkin() {
  const nick = (state.settings && state.settings.chibiNick) || '';
  if (nick && chibiNickSkin.nick === nick && chibiNickSkin.dataUrl) return { dataUrl: chibiNickSkin.dataUrl, slim: chibiNickSkin.slim };
  if (nick && chibiNickSkin.nick !== nick && !chibiNickSkin.busy) {
    chibiNickSkin = { nick, dataUrl: '', slim: false, busy: true };
    api.skinFromNick({ nick }).then((r) => {
      chibiNickSkin = { nick, dataUrl: (r && r.dataUrl) || '', slim: Boolean(r && r.slim), busy: false };
      if (currentView === 'skin') {
        renderWardrobe();
        updatePreviewPet();
      }
    });
  }
  return activeSkin();
}
// A rarity as a pixel tag (coloured bar with a light top and a dark bottom edge), e.g. LEGENDARNE in gold, DOMYSLNE in grey.
const rarityTag = (r) => `<span class="rtag r-${r}">${esc(t(`rarity.${r}`))}</span>`;
const rarityNote = (r) => (r === 'default' ? t('wr.defaultNote') : r === 'limited' ? t('wr.limitedNote') : '');
// The pet in the Wardrobe's 3D preview, next to your character (only there: not on the home screen): the puppy,
// or the 2D chibi of your skin. It shows while it is worn, or while you look at it in the list.
let previewDog = null;
let previewChibi = null;
let previewChibiSkin = '';
let previewPetLoop = 0;
function previewPetKind() {
  if (wr.cat === 'cosmetics' && (wr.item === 'dog' || wr.item === 'chibi')) return wr.item;
  const worn = wornPet();
  return worn === 'dog' || worn === 'chibi' ? worn : '';
}
function updatePreviewPet() {
  const viewer = state.previewer;
  if (!viewer) return;
  const kind = previewPetKind();
  if (kind === 'dog' && !previewDog) {
    previewDog = createDog({ Group, Mesh, BoxGeometry, MeshLambertMaterial, CanvasTexture, NearestFilter });
    // the same flat cartoon shading as the character
    previewDog.object.traverse((o) => {
      if (o.isMesh) o.material = new MeshToonMaterial({ map: o.material.map || null, color: o.material.map ? 0xffffff : o.material.color, gradientMap: TOON_STEPS });
    });
    previewDog.object.scale.setScalar(0.72);
    previewDog.object.position.set(9, -16, 7);
    previewDog.object.rotation.y = -0.45;
  }
  if (kind === 'chibi' && !previewChibi) {
    previewChibi = createChibi({ Sprite, SpriteMaterial, CanvasTexture, NearestFilter });
    // 70x74 frames, the figure about 33 frame pixels tall: about half the height of your character
    previewChibi.object.scale.set(40, 42.3, 1);
    previewChibi.object.center.set(34 / 70, 1 - 54 / 74); // anchored at the feet
    previewChibi.object.position.set(9, -16, -3);
  }
  // the chibi chosen in the list: it stands alone and big in the preview, your character is hidden
  const bigChibi = kind === 'chibi' && currentView === 'skin' && wr.cat === 'cosmetics' && wr.item === 'chibi';
  if (viewer.playerObject) viewer.playerObject.visible = !bigChibi;
  if (previewChibi) {
    if (bigChibi) {
      previewChibi.object.scale.set(76.4, 80.7, 1); // the figure about as tall as your character
      previewChibi.object.position.set(0, -17, 0);
    } else {
      previewChibi.object.scale.set(40, 42.3, 1);
      previewChibi.object.position.set(9, -16, -3);
    }
  }
  if (previewChibi) {
    const skin = chibiSkin();
    const key = `${skin.slim}|${skin.dataUrl}`;
    if (key !== previewChibiSkin) {
      previewChibiSkin = key;
      previewChibi.setSkin(skin.dataUrl).catch(() => {});
    }
  }
  const parent = viewer.playerWrapper;
  for (const [pet, id] of [[previewDog, 'dog'], [previewChibi, 'chibi']]) {
    if (!pet) continue;
    if (kind === id && pet.object.parent !== parent) parent.add(pet.object);
    if (kind !== id && pet.object.parent) pet.object.parent.remove(pet.object);
  }
  if (kind && !previewPetLoop) {
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const pet = previewPetKind() === 'chibi' ? previewChibi : previewDog;
      if (!pet || !pet.object.parent) {
        previewPetLoop = 0;
        return;
      }
      if (currentView === 'skin' && !document.body.classList.contains('quiet')) pet.update(dt);
      previewPetLoop = requestAnimationFrame(step);
    };
    previewPetLoop = requestAnimationFrame(step);
  }
}
// the Wardrobe card of the chibi is drawn from your own skin
let chibiCard = { key: '', url: '' };
function chibiCardUrl() {
  const skin = chibiSkin();
  const key = `${skin.slim}|${skin.dataUrl}`;
  if (chibiCard.key !== key) {
    chibiCard = { key, url: chibiCard.url };
    chibiIcon(skin.dataUrl)
      .then((url) => {
        if (chibiCard.key !== key) return;
        chibiCard.url = url;
        for (const img of document.querySelectorAll('[data-item="chibi"] .wr-img')) img.src = url;
      })
      .catch(() => {});
  }
  return chibiCard.url;
}
// the Midas card: you, half gold (made from your skin)
let midasCardImg = { key: '', url: '' };
function midasCardUrl() {
  const skin = activeSkin();
  const key = `${skin.slim}|${skin.dataUrl}`;
  if (midasCardImg.key !== key) {
    midasCardImg = { key, url: midasCardImg.url };
    midasCard(skin.dataUrl, skin.slim, 0.6)
      .then((url) => {
        if (midasCardImg.key !== key) return;
        midasCardImg.url = url;
        for (const img of document.querySelectorAll('[data-item="midas"] .wr-img')) img.src = url;
      })
      .catch(() => {});
  }
  return midasCardImg.url;
}
function wrCard(it) {
  const lang = state.lang === 'pl' ? 'pl' : 'en';
  const worn = isWorn(it);
  const img = it.chibi ? chibiCardUrl() : it.midas ? midasCardUrl() : it.img;
  const art = it.img || it.chibi || it.midas ? `<img class="wr-img${it.chibi || it.midas ? ' wr-chibi' : ''}" src="${img}" alt="">` : '<span class="wr-q">?</span>';
  const price = it.ready
    ? `<span class="wr-price${worn ? ' worn' : ''}">${esc(t(worn ? 'wr.worn' : 'wr.free'))}</span>`
    : `<span class="wr-price"><img src="img/shop/dollar.png" alt="">${rarityPrice(it.rarity).toLocaleString('pl-PL')}</span>`;
  // card: picture, name, a short description, and at the bottom how rare it is
  const note = rarityNote(it.rarity) ? `<small>${esc(rarityNote(it.rarity))}</small>` : '';
  return `<button class="wr-item r-${it.rarity}${wr.item === it.id ? ' on' : ''}${worn ? ' worn' : ''}${it.ready ? '' : ' soon'}" data-item="${it.id}">
    <span class="wr-art">${art}${price}</span>
    <span class="wr-body"><span class="wr-name">${esc(it.name[lang])}</span>
      <span class="wr-desc">${esc(it.desc ? it.desc[lang] : t('wr.descSoon'))}</span></span>
    <span class="wr-foot">${rarityTag(it.rarity)}${note}</span></button>`;
}
// the side panel of the chosen item: price and the wear / take off button for ready items
function paintBuy() {
  const it = CATALOG.find((x) => x.id === wr.item);
  $('wr-buy').hidden = !it || wr.cat !== 'cosmetics';
  if (!it) return;
  const lang = state.lang === 'pl' ? 'pl' : 'en';
  $('wr-buy').className = `wr-buy r-${it.rarity}`;
  $('wr-buy-name').textContent = it.name[lang];
  $('wr-buy-desc').textContent = it.desc ? it.desc[lang] : t('wr.descSoon');
  $('wr-buy-rarity').innerHTML = rarityTag(it.rarity);
  $('wr-buy-note').textContent = rarityNote(it.rarity);
  // a price only for what will be sold; free items just have the button
  $('wr-buy-price-box').hidden = Boolean(it.ready);
  $('wr-buy-price').textContent = rarityPrice(it.rarity).toLocaleString('pl-PL');
  const btn = $('wr-buy-btn');
  btn.disabled = !it.ready;
  btn.classList.toggle('wear', Boolean(it.ready));
  btn.textContent = !it.ready ? t('locker.soon') : isWorn(it) ? t('wr.takeOff') : t('wr.wear');
  // Midas: kills, gold level and how far the next level is
  const extra = $('wr-buy-extra');
  extra.hidden = !it.midas;
  if (it.midas) {
    const k = midasKills();
    const l = midasLevel(k);
    extra.textContent = `${t('wr.midasStats', { kills: k, level: l, max: MIDAS_LEVELS.length })} · ${l >= MIDAS_LEVELS.length ? t('wr.midasMax') : t('wr.midasNext', { n: MIDAS_LEVELS[l] - k })}`;
  }
  // Chibi: the nick whose skin it wears
  $('wr-nick').hidden = !it.chibi;
  if (it.chibi && document.activeElement !== $('wr-nick-input')) $('wr-nick-input').value = (state.settings && state.settings.chibiNick) || '';
  updatePreviewMidas();
}
$('wr-buy-btn').addEventListener('click', async () => {
  const it = CATALOG.find((x) => x.id === wr.item);
  if (!it || !it.ready) return;
  state.settings = await api.setSettings({ [slotOf(it)]: isWorn(it) ? '' : it.id });
  renderWardrobe();
  updatePreviewPet();
});
$('wr-nick').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nick = $('wr-nick-input').value.trim();
  const msg = $('wr-nick-msg');
  if (nick && !/^[A-Za-z0-9_]{3,16}$/.test(nick)) {
    msg.textContent = t('wr.chibiNickBad');
    return;
  }
  if (nick) {
    const r = await api.skinFromNick({ nick });
    if (!r || !r.dataUrl) {
      msg.textContent = t('wr.chibiNickBad');
      return;
    }
    chibiNickSkin = { nick, dataUrl: r.dataUrl, slim: Boolean(r.slim), busy: false };
  }
  msg.textContent = '';
  state.settings = await api.setSettings({ chibiNick: nick });
  renderWardrobe();
  updatePreviewPet();
});
// Midas in the Wardrobe works like a progressive skin: while it is chosen or worn, the 3D preview turns smoothly from
// your plain skin to all gold (with a shine running over the metal), holds a moment and starts again.
const midasAnim = { key: '', raf: 0, src: null, img: null, start: 0, lastFrame: 0, lastVox: 0 };
const MIDAS_CYCLE = 6.5; // s: 0.6 plain, 4.4 turning gold, 1.5 all gold
function midasCycleProgress(t) {
  const k = Math.max(0, Math.min(1, ((t % MIDAS_CYCLE) - 0.6) / 4.4));
  return k * k * (3 - 2 * k);
}
function stopMidasAnim() {
  cancelAnimationFrame(midasAnim.raf);
  midasAnim.raf = 0;
  midasAnim.key = '';
  $('midas-stage').hidden = true;
}
async function updatePreviewMidas() {
  const viewer = state.previewer;
  if (!viewer) return;
  const sel = CATALOG.find((x) => x.id === wr.item);
  const on = currentView === 'skin' && wr.cat === 'cosmetics' && !(sel && sel.chibi) && Boolean((sel && sel.midas) || (state.settings && state.settings.statrack === 'midas'));
  const skin = activeSkin();
  const key = on ? `${skin.slim}|${skin.dataUrl}` : '';
  if (key === midasAnim.key) return;
  const wasOn = Boolean(midasAnim.key);
  stopMidasAnim();
  if (!on) {
    if (wasOn) applySkin(viewer);
    return;
  }
  midasAnim.key = key;
  await applySkin(viewer); // the plain skin first; the gold is painted over it frame by frame
  if (midasAnim.key !== key || !viewer.skinCanvas) return;
  const g = viewer.skinCanvas.getContext('2d');
  midasAnim.img = g.getImageData(0, 0, 64, 64);
  midasAnim.src = new Uint8ClampedArray(midasAnim.img.data);
  midasAnim.start = performance.now();
  viewer.blink = null; // no blinking while the face is being gilded
  const frame = (now) => {
    if (midasAnim.key !== key) return;
    if (currentView !== 'skin') {
      stopMidasAnim();
      applySkin(viewer);
      return;
    }
    midasAnim.raf = requestAnimationFrame(frame);
    if (now - midasAnim.lastFrame < 33) return; // about 30 frames a second is plenty
    midasAnim.lastFrame = now;
    const sec = (now - midasAnim.start) / 1000;
    const p = midasCycleProgress(sec);
    gildPixels(midasAnim.src, midasAnim.img.data, p, sec);
    g.putImageData(midasAnim.img, 0, 0);
    viewer.skinTexture.needsUpdate = true;
    // the 3D outer layer is made of small blocks with their own colours: refresh it a few times a second
    if (now - midasAnim.lastVox > 220) {
      midasAnim.lastVox = now;
      voxelizeOuterLayer(viewer);
      toonify(viewer);
    }
    const l = Math.floor(p * MIDAS_LEVELS.length + 0.001);
    const box = $('midas-stage');
    box.hidden = false;
    box.textContent = l === 0 ? t('wr.midasStage0') : t('wr.midasStage', { level: l, max: MIDAS_LEVELS.length, kills: MIDAS_LEVELS[l - 1] });
  };
  midasAnim.raf = requestAnimationFrame(frame);
}
function wrSection(title, items) {
  return items.length ? `<h3 class="wr-section"><span>${esc(title)}</span></h3><div class="wr-grid">${items.map(wrCard).join('')}</div>` : '';
}
function renderWardrobe() {
  for (const b of document.querySelectorAll('.wr-cat')) b.classList.toggle('on', b.dataset.wcat === wr.cat);
  const subs = $('wr-subs');
  subs.hidden = wr.cat !== 'cosmetics';
  subs.innerHTML = COSMETIC_SUBS.map((k) => `<button class="wr-sub${wr.sub === k ? ' on' : ''}" data-wsub="${k}">${esc(t(`wr.sub.${k}`))}</button>`).join('');
  for (const b of subs.querySelectorAll('[data-wsub]')) {
    b.addEventListener('click', () => {
      wr.sub = wr.sub === b.dataset.wsub ? null : b.dataset.wsub;
      renderWardrobe();
    });
  }
  $('view-skin').classList.toggle('cat-skins', wr.cat === 'skins');
  $('wr-head-title').textContent = wr.cat === 'cosmetics' && wr.sub ? t(`wr.sub.${wr.sub}`) : t(`wr.${wr.cat}`);
  const skins = wr.cat === 'skins';
  document.querySelector('[data-wpane="skins"]').hidden = !skins;
  document.querySelector('[data-wpane="items"]').hidden = skins;
  if (skins) {
    renderSkinLibrary();
    $('wr-buy').hidden = true;
    updatePreviewMidas();
    return;
  }
  let html = '';
  if (wr.cat === 'cosmetics') {
    const list = CATALOG.filter((i) => !wr.sub || i.sub === wr.sub);
    // grouped by rarity, from the most common to the rarest
    for (const r of RARITIES) html += wrSection(t(`rarity.${r.id}`), list.filter((i) => i.rarity === r.id));
  } else {
    html = `<div class="wr-empty"><b>?</b><span>${esc(t('locker.soon'))}</span></div>`;
  }
  $('wr-items').innerHTML = html;
  for (const card of $('wr-items').querySelectorAll('[data-item]')) {
    card.addEventListener('click', () => {
      wr.item = card.dataset.item;
      for (const c of $('wr-items').querySelectorAll('[data-item]')) c.classList.toggle('on', c === card);
      paintBuy();
      updatePreviewPet();
    });
  }
  paintBuy();
  updatePreviewPet();
  updatePreviewMidas();
}
for (const b of document.querySelectorAll('.wr-cat')) {
  b.addEventListener('click', () => {
    wr.cat = b.dataset.wcat;
    if (wr.cat !== 'cosmetics') wr.sub = null;
    renderWardrobe();
    const sc = $('wr-scroll');
    sc.classList.remove('enter');
    void sc.offsetWidth;
    sc.classList.add('enter');
    sc.scrollTop = 0;
  });
}
$('wr-balance').addEventListener('click', openShop);
function renderLocker() {
  renderWardrobe();
  const box = $('locker-models');
  if (!box) return;
  box.innerHTML = '';
  for (let i = 1; i <= 6; i++) {
    const slot = document.createElement('div');
    slot.className = 'locker-slot';
    const q = document.createElement('span');
    q.className = 'pack-art-q';
    q.textContent = '?';
    const soon = document.createElement('small');
    soon.textContent = t('locker.soon');
    slot.append(q, soon);
    box.appendChild(slot);
  }
  showCoins(Number(state.settings && state.settings.coins) || 0);
}

// ---------- settings ----------
function updateRamHint() {
  if (!state.info || !state.settings) return;
  $('ram-value').textContent = `${(state.settings.memoryMb / 1024).toFixed(1)} GB`;
  $('ram-hint').textContent = t('settings.memoryHint', { total: Math.round(state.info.totalMemoryMb / 1024) });
  $('app-version').textContent = t('settings.version', { version: state.info.version });
  for (const id of ['foot-version', 'side-version', 'info-version']) $(id).textContent = `v${state.info.version}`;
}
function fillSettings() {
  $('lang-select').value = state.lang;
  const max = Math.max(2048, Math.min(16384, state.info.totalMemoryMb - 2048));
  $('ram-range').max = String(Math.floor(max / 512) * 512);
  $('ram-range').value = String(state.settings.memoryMb);
  $('opt-hide').checked = !!state.settings.hideLauncher;
  $('opt-music').checked = state.settings.music !== false;
  $('opt-sounds').checked = state.settings.uiSounds !== false;
  if (window.SFX) window.SFX.setEnabled(state.settings.uiSounds !== false);
  $('music-range').value = state.settings.musicVolume ?? 30;
  $('music-value').textContent = `${state.settings.musicVolume ?? 30}%`;
  $('music-volume-row').hidden = state.settings.music === false;
  $('opt-badge').checked = state.settings.showOwnBadge;
  fillRecorderSettings();
  updateRamHint();
}
$('lang-select').addEventListener('change', async (e) => {
  state.settings = await api.setSettings({ language: e.target.value });
  state.lang = state.settings.language;
  applyTexts();
  if (!state.versions.length) loadVersions();
});
$('ram-range').addEventListener('input', (e) => {
  state.settings.memoryMb = Number(e.target.value);
  updateRamHint();
});
$('ram-range').addEventListener('change', async (e) => {
  state.settings = await api.setSettings({ memoryMb: Number(e.target.value) });
});
$('opt-hide').addEventListener('change', async (e) => {
  state.settings = await api.setSettings({ hideLauncher: e.target.checked });
});
$('opt-sounds').addEventListener('change', async (e) => {
  state.settings = await api.setSettings({ uiSounds: e.target.checked });
  if (window.SFX) window.SFX.setEnabled(e.target.checked);
});
// a click sound on every button (Minecraft's own click from the game files, or a small "pop")
document.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest && e.target.closest('button, .wr-item, [role="button"]');
    if (b && !b.disabled && window.SFX) window.SFX.click();
  },
  true,
);
$('opt-music').addEventListener('change', async (e) => {
  state.settings = await api.setSettings({ music: e.target.checked });
  $('music-volume-row').hidden = !e.target.checked;
  music.update();
});
$('music-range').addEventListener('input', (e) => {
  $('music-value').textContent = `${e.target.value}%`;
  state.settings = { ...state.settings, musicVolume: Number(e.target.value) };
  music.update();
});
$('music-range').addEventListener('change', async (e) => {
  state.settings = await api.setSettings({ musicVolume: Number(e.target.value) });
});
$('opt-badge').addEventListener('change', async (e) => {
  state.settings = await api.setSettings({ showOwnBadge: e.target.checked });
  renderAccount();
  renderBadgeSettings();
});
$('btn-folder').addEventListener('click', () => api.openGameDir());
$('btn-logout').addEventListener('click', async () => {
  await api.logout();
  await setProfile(null);
});

// ---------- start ----------
(async function init() {
  [state.info, state.settings, state.localSkin] = await Promise.all([api.info(), api.getSettings(), api.getLocalSkin()]);
  music.update(); // the background music starts with the start screen
  showCoins(Number(state.settings && state.settings.coins) || 0);
  showBackground(state.settings.heroBg || 'birch', false);
  state.lang = state.settings.language;
  applyTexts();
  fillSettings();
  setupViewer();
  showView('home');
  await loadProfiles();
  loadVersions();
  refreshRecorder();
  const res = await api.getAccount();
  await setProfile(res && res.profile ? res.profile : null);
  await syncBadgePlatform();
})();
