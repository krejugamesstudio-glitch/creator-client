// Launcher UI. Talks to the main process only through window.launcher (see preload.js).
// The launcher works without signing in; an account is only needed to start the game
// or to set a skin on the Minecraft account.
import * as skinview3d from 'skinview3d';
import { DirectionalLight, MeshToonMaterial, DataTexture, RedFormat, LinearFilter, Group, Mesh, BoxGeometry, MeshLambertMaterial, CanvasTexture, NearestFilter, Sprite, SpriteMaterial } from 'three';
import { createDog } from './pet-dog.js';
import { createChibi, chibiIcon } from './pet-chibi.js';
import { gildPixels, midasCard, midasLevel, MIDAS_LEVELS } from './midas-skin.js';
import { glitchPixels, glitchCard, glitchStage, GLITCH_STAGES } from './glitch-skin.js';
import { voxelizeOuterLayer } from './voxel-layer.js';
import { createGlitchFx } from './glitch-fx.js';
import { hasBadWords, censor } from '../core/badwords.js';
import { CREO } from './creo-script.js';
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
// Text that must stay inside its frame (menu labels, tags, item names): if a label is wider than its box
// (a long word, another language, a computer that draws the font a bit wider), it gets smaller, down to 70%.
const FIT = '.pc-item b, .sidebar .navbtn > span, .wr-cat > span, .wr-item .wr-name, #ms-text, .rtag, .htab, .fr-tabs button, .wr-buy-name, .skin-preview .nametag, .pc-name span, .wr-style b';
function fitOne(el) {
  el.style.fontSize = '';
  if (!el.offsetParent || el.scrollWidth <= el.clientWidth + 0.5) return;
  const base = parseFloat(getComputedStyle(el).fontSize);
  let fs = base;
  while (el.scrollWidth > el.clientWidth + 0.5 && fs > base * 0.7) {
    fs -= 0.5;
    el.style.fontSize = `${fs}px`;
  }
}
function fitText(root = document) {
  for (const el of root.querySelectorAll(FIT)) fitOne(el);
}
let fitTimer = 0;
function fitSoon() {
  cancelAnimationFrame(fitTimer);
  fitTimer = requestAnimationFrame(() => fitText());
}
window.addEventListener('resize', fitSoon);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitSoon);
// anything re-drawn on the page (a list, a language change, another page) is checked again
new MutationObserver((list) => {
  if (list.some((m) => m.type === 'childList' && !(m.target.id === 'ms-text'))) fitSoon();
}).observe(document.body, { childList: true, subtree: true });

function showView(name) {
  currentView = name;
  for (const view of ['home', 'news', 'skin', 'mods', 'recorder', 'settings', 'profile', 'friends', 'help']) $(`view-${view}`).hidden = view !== (name === 'staff' ? 'help' : name);
  if (name === 'friends') openFriends();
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
  $('home-head').hidden = !['home', 'news', 'help', 'staff'].includes(name);
  if (name === 'help' || name === 'staff') helpOpened(name === 'staff' ? 'staff' : 'me');
  for (const tab of document.querySelectorAll('.htab')) tab.classList.toggle('on', tab.dataset.htab === name);
  // page change: the new page slides in softly
  const page = $(`view-${name === 'staff' ? 'help' : name}`);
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
  if (platform) $('name-badge').src = `img/social/nick-${platform}.png`;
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
// a message under a field; bad = something went wrong (red)
function say(el, text, bad) {
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('bad', Boolean(bad));
}
function updateSkinHint(text, bad) {
  const hint = $('skin-hint');
  if (!hint) return;
  hint.classList.remove('ok');
  hint.classList.toggle('bad', Boolean(text && bad));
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
        updateSkinHint(t('error.SKIN_INVALID'), true);
        return;
      }
      const list = savedSkins();
      if (!list.some((x) => x.dataUrl === dataUrl)) list.unshift({ id: `s${Date.now()}`, dataUrl, slim: activeSkin().slim });
      storeSavedSkins(list.slice(0, 24));
      await selectSkin({ dataUrl, slim: activeSkin().slim });
    };
    img.onerror = () => updateSkinHint(t('error.SKIN_INVALID'), true);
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
    updateSkinHint(errorText(res), true);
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
    updateSkinHint(errorText(saved), true);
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
  const btn = $('update-btn');
  const v = { version: st.version || '', pct: st.percent || 0, left: st.left || 0 };
  const texts = {
    available: 'update.available',
    downloading: 'update.downloading',
    failed: 'update.failed',
    ready: st.waiting ? 'update.waiting' : st.left ? 'update.countdown' : 'update.ready',
  };
  bar.hidden = !texts[st.state];
  bar.classList.toggle('bad', st.state === 'failed');
  if (bar.hidden) return;
  $('update-text').textContent = t(texts[st.state], v);
  btn.hidden = st.state === 'downloading' || Boolean(st.waiting);
  btn.textContent = t(st.state === 'available' ? 'update.do' : st.state === 'failed' ? 'update.retry' : 'update.restart');
}
if (api.onUpdate) {
  api.onUpdate(showUpdate);
  api.updateStatus().then(showUpdate).catch(() => {});
  $('update-btn').addEventListener('click', () => api.installUpdate());
  // Ustawienia: look for a new version right now (a found one shows up in the update bar and downloads)
  $('btn-update-check').addEventListener('click', async () => {
    const btn = $('btn-update-check');
    const msg = $('update-check-msg');
    btn.disabled = true;
    msg.classList.remove('ok');
    say(msg, t('update.checking'));
    const ok = await api.checkUpdate().catch(() => false);
    const st = (await api.updateStatus().catch(() => null)) || { state: 'off' };
    btn.disabled = false;
    if (st.state === 'off') return say(msg, t('update.off'), true);
    if (!ok) return say(msg, t('update.checkFailed'), true);
    if (!st.version) {
      msg.classList.add('ok');
      return say(msg, t('update.latest'));
    }
    say(msg, t('update.found', { version: st.version }));
    // not downloading yet (automatic updates are off, or the last try failed): the click means "I want it"
    if (st.state === 'available' || st.state === 'failed') api.installUpdate();
  });
}

api.onSettingsChanged((next) => {
  const prev = state.settings || {};
  const wardrobeChanged = ['pet', 'statrack', 'chibiNick', 'midasKills', 'glitchKills'].some((k) => prev[k] !== next[k]);
  const cardChanged = ['playMinutes', 'giftClaims', 'coinsSpent', 'socials', 'ownedCardStyles'].some((k) => JSON.stringify(prev[k]) !== JSON.stringify(next[k]));
  state.settings = next;
  // settings that came with the account from another computer
  if (next.fromCloud) {
    if (next.language !== state.lang) {
      state.lang = next.language;
      applyTexts();
    }
    if (prev.heroBg !== next.heroBg && !bgBusy) showBackground(next.heroBg || 'birch', false);
    if (prev.music !== next.music || prev.musicVolume !== next.musicVolume) music.update();
    if (prev.coins !== next.coins) showCoins(Number(next.coins) || 0);
    fillSettings();
  }
  if ((cardChanged || wardrobeChanged) && currentView === 'skin' && wr.cat === 'card') paintMyCard();
  fillRecorderSettings();
  // something was put on / taken off in the game's wardrobe, or a Midas kill was counted
  if (wardrobeChanged && currentView === 'skin' && wr.cat !== 'card') renderWardrobe();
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
  if (chosen) $('badge-preview-icon').src = `img/social/nick-${chosen}.png`;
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
  say($('promo-hint'), '');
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
    if (go === 'home' || go === 'news' || go === 'help' || go === 'staff') showView(go);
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
// "Co nowego": every update is split into categories. The title of a card is the category, the text says what was
// added or fixed in it. New entries go on top; every release adds one card per category it touches.
const NEWS_CATS = {
  cosmetics: { pl: 'Kosmetyki', en: 'Cosmetics', img: 'img/nav/skin.png', bg: 'gold' },
  look: { pl: 'Wyglad', en: 'Look', img: 'img/ui/logo-square.png', bg: 'blue' },
  game: { pl: 'W grze', en: 'In game', img: 'img/icon.png', bg: 'green' },
  social: { pl: 'Znajomi i wizytowka', en: 'Friends and card', img: 'img/ui/i-friends.png', bg: 'purple' },
  shop: { pl: 'Sklep', en: 'Shop', img: 'img/shop/v2/skarbiec.png', bg: 'gold' },
  fixes: { pl: 'Naprawione bledy', en: 'Bug fixes', img: 'img/ui/i-shirt.png', bg: 'green' },
};
const NEWS = [
  { ver: '0.15.60', date: '2026-12-23', cat: 'fixes',
    text: { pl: 'Creo mowi naturalniej, nie gubi znakow w nickach, ponawia odpowiedz, gdy AI sie zatnie, i przyjmuje polecenia administracji takze po kliknieciu Przejmij.',
      en: 'Creo talks more naturally, keeps nicknames intact, tries again when the AI gets stuck, and takes staff orders after Take over too.' } },
  { ver: '0.15.60', date: '2026-12-23', cat: 'social',
    text: { pl: 'Creo zamyka zgloszenie, gdy o to poprosisz, zamkniete zgloszenia mozna usunac ze swojej listy, a w rozmowie widac, kto dal, zmienil albo cofnal kare, ktora od razu blokuje pisanie.',
      en: 'Creo closes a ticket when you ask, closed tickets can be removed from your list, and the ticket chat shows who gave, changed or took back a punishment, which blocks writing at once.' } },
  { ver: '0.15.59', date: '2026-12-23', cat: 'look',
    text: { pl: 'Administracja ma teraz wlasna zakladke obok Pomocy, widoczna tylko dla administracji, z czytelniejsza lista zgloszen i osobna lista osob.',
      en: 'The staff now have their own tab next to Help, visible only to them, with a clearer ticket list and a separate list of people.' } },
  { ver: '0.15.58', date: '2026-12-23', cat: 'social',
    text: { pl: 'Gdy Creo da komus ostrzezenie, administracja dostaje powiadomienie i zgloszenie z cala rozmowa, ktore moze przejac albo cofnac kare.',
      en: 'When Creo gives someone a warning, the staff get a notification and a ticket with the whole chat, and can take it over or take the warning back.' } },
  { ver: '0.15.57', date: '2026-12-23', cat: 'social',
    text: { pl: 'Creo prowadzi zgloszenia: odpisuje graczowi, a administracji zdaje raport na osobnym, prywatnym czacie i wykonuje tam jej polecenia, dopoki ktos nie kliknie Przejmij; lepiej rozumie tez literowki.',
      en: 'Creo now runs the tickets: it answers the player, reports to the staff in a separate private chat and carries out their orders there until someone takes over; it also understands typos better.' } },
  { ver: '0.15.56', date: '2026-12-23', cat: 'fixes',
    text: { pl: 'Launcher szybciej znajduje nowe wersje, w ustawieniach jest przycisk "Sprawdz aktualizacje", a komunikaty o bledach sa czerwone.',
      en: 'The launcher finds new versions sooner, settings have a "Check for updates" button, and error messages are red.' } },
  { ver: '0.15.55', date: '2026-12-23', cat: 'fixes',
    text: { pl: 'W ustawieniach zakladka Plakietka znow pokazuje wybor plakietki, a panel nie zaslania juz zakladek.',
      en: 'In settings, the Badge tab shows the badge picker again and the panel no longer covers the tabs.' } },
  { ver: '0.15.54', date: '2026-12-23', cat: 'social',
    text: { pl: 'Konto Creator Client: po zalogowaniu tym samym kontem Microsoft na innym komputerze wracaja polaczone platformy, ustawienia, szafka i profile z modami.',
      en: 'Creator Client account: sign in with the same Microsoft account on another computer and your linked platforms, settings, wardrobe and profiles with mods come back.' } },
  { ver: '0.15.54', date: '2026-12-23', cat: 'fixes',
    text: { pl: 'Naprawione laczenie z serwerem: po zalogowaniu Creo odpowiada prawdziwym AI (rozumie np. "chce wspolpracowac"), a zgloszenia, znajomi i statracki innych graczy znow maja polaczenie.',
      en: 'Fixed the connection to the server: once signed in, Creo answers with the real AI (it gets things like "I want to collaborate"), and tickets, friends and other players\' statracks can connect again.' } },
  { ver: '0.15.53', date: '2026-12-23', cat: 'fixes',
    text: { pl: 'Samouczek pokazuje Szafke i Posiadane bez zakladania kosmetyku, bo nie kazdy go ma na start.',
      en: 'The tutorial shows the Wardrobe and Owned without putting on a cosmetic, because not everyone has one at the start.' } },
  { ver: '0.15.52', date: '2026-12-23', cat: 'look',
    text: { pl: 'Nowy samouczek: sam wchodzisz do Szafki, a na koniec odpalasz gre.',
      en: 'New tutorial: you open the Wardrobe yourself and start the game at the end.' } },
  { ver: '0.15.52', date: '2026-12-23', cat: 'game',
    text: { pl: 'Gra rusza tylko na najnowszej wersji klienta, a aktualizacje instaluja sie same (mozna to wylaczyc w Ustawieniach i aktualizowac recznie).',
      en: 'The game starts only on the newest client version, and updates install by themselves (you can turn that off in Settings and update by hand).' } },
  { ver: '0.15.51', date: '2026-12-23', cat: 'game',
    text: { pl: 'Nicki graczy w grze nie maja juz ciemnego tla: sam nick z lekkim cieniem, a obok nowe ikonki YouTube i TikToka.',
      en: 'Player names in game no longer have the dark box: just the nick with a light shadow, next to new YouTube and TikTok icons.' } },
  { ver: '0.15.50', date: '2026-12-22', cat: 'social',
    text: { pl: 'Przeklenstwa po polsku i angielsku sa zamazywane gwiazdkami (np. *****) w czacie ze znajomymi w launcherze i w grze, w zgloszeniach i w rozmowie z Creo.',
      en: 'Polish and English swear words are covered with stars (like *****) in the friends chat in the launcher and in game, in tickets and in the chat with Creo.' } },
  { ver: '0.15.49', date: '2026-12-22', cat: 'fixes',
    text: { pl: 'Creo lepiej rozumie zwykle prosby (np. wspolprace), nie wita sie dwa razy, a przy blokadzie czerwony komunikat jest na srodku czatu i znika pole do pisania.',
      en: 'Creo understands ordinary requests better (like collaborations), no longer greets twice, and during a block the red notice sits in the middle of the chat and the text field is hidden.' } },
  { ver: '0.15.48', date: '2026-12-22', cat: 'social',
    text: { pl: 'Doszly ostrzezenia za naduzywanie Pomocy (spam, glupoty, obchodzenie zasad Creo): kolejno blokada Creo i zgloszen na 1 h, 1 dzien, tydzien, miesiac i 6 miesiecy, a szoste ostrzezenie to stala blokada Creator Client.',
      en: 'Warnings for misusing Help (spam, nonsense, getting around Creo\'s rules): Creo and tickets get blocked for 1 hour, 1 day, a week, a month and 6 months, and the 6th warning is a permanent Creator Client ban.' } },
  { ver: '0.15.47', date: '2026-12-22', cat: 'social',
    text: { pl: 'Creo sam rozpoznaje, o co chodzi (bez wybierania kategorii), przekazuje administracji takze sprawy jak wspolpraca czy zgloszenie gracza i nie daje sie namowic do lamania zasad.',
      en: 'Creo now works out what you need by itself (no topic buttons), passes things like collaborations or player reports to the staff, and cannot be talked into breaking its rules.' } },
  { ver: '0.15.46', date: '2026-12-22', cat: 'social',
    text: { pl: 'Creo jest teraz asystentem AI: odpowiada na pytania o launcher wlasnymi slowami, a gdy trzeba, wysyla zgloszenie do administracji.',
      en: 'Creo is now an AI assistant: it answers launcher questions in its own words and sends a ticket to the staff when needed.' } },
  { ver: '0.15.45', date: '2026-12-22', cat: 'social',
    text: { pl: 'Creo lepiej rozumie, co do niego piszesz (takze z literowkami), odpowiada na powitania i podziekowania, a na przeklenstwa, spam i podawanie hasla reaguje spokojnym ostrzezeniem.',
      en: 'Creo understands what you write better (typos too), replies to greetings and thanks, and calmly warns about swearing, spam and sharing passwords.' } },
  { ver: '0.15.44', date: '2026-12-22', cat: 'social',
    text: { pl: 'W zgloszeniach administracja moze oznaczac sie przez @nick (oznaczony dostaje powiadomienie), a Creo przy kazdym zgloszeniu oznacza wlasciciela i opisuje, co gracz juz sprawdzil.',
      en: 'In tickets the staff can tag each other with @nick (the tagged person gets a notification), and Creo tags the owner on every ticket with what the player already tried.' } },
  { ver: '0.15.43', date: '2026-12-22', cat: 'social',
    text: { pl: 'Zakladka Pomoc ma Creo, Twojego wirtualnego asystenta, ktory pomaga rozwiazac problem albo wysyla zgloszenie do administracji, a odpowiedz przychodzi w launcherze i pod nowym dzwoneczkiem Powiadomienia.',
      en: 'The Help tab now has Creo, your virtual assistant, who helps solve a problem or sends a ticket to the staff; the answer arrives in the launcher and under the new Notifications bell.' } },
  { ver: '0.15.42', date: '2026-12-21', cat: 'game',
    text: { pl: 'Komenda /statrack poziom <0-10> dziala teraz u kazdego: pokazuje wybrany poziom zalozonego statracka (Midas albo Glitch) tylko na Twoim ekranie. /statrack reset wraca do prawdziwych zabojstw.',
      en: 'The /statrack level <0-10> command now works for everyone: it shows that level of the statrack you wear (Midas or Glitch), only on your screen. /statrack reset goes back to your real kills.' } },
  { ver: '0.15.41', date: '2026-12-21', cat: 'look',
    text: { pl: 'Nowy krotki samouczek przy pierwszym uruchomieniu: pokazuje, co gdzie jest. Mozna go pominac, a w Ustawieniach obejrzec jeszcze raz.',
      en: 'A short tour on the first start shows where everything is. You can skip it, and watch it again in Settings.' } },
  { ver: '0.15.41', date: '2026-12-21', cat: 'cosmetics',
    text: { pl: 'Kupione kosmetyki zostaja w Kosmetykach z napisem Masz. Po kliknieciu chibi widac duzy podglad samego chibi, bez Twojej postaci obok.',
      en: 'Bought cosmetics stay in Cosmetics, marked Owned. Clicking the chibi shows a big preview of just the chibi, without your character next to it.' } },
  { ver: '0.15.40', date: '2026-12-21', cat: 'shop',
    text: { pl: 'Kosmetyki kupujesz teraz za monety: Statrack Glitch jest legendarny (2000), Statrack Midasa epicki (1000), a style wizytowki kosztuja wedlug rzadkosci. Monety naprawde schodza z konta.',
      en: 'Cosmetics are now bought with coins: the Glitch statrack is legendary (2000), the Midas statrack epic (1000), and card styles cost by rarity. The coins really leave your balance.' } },
  { ver: '0.15.40', date: '2026-12-21', cat: 'cosmetics',
    text: { pl: 'Zakladka Stroje w Szafce to teraz Posiadane: wszystko, co masz, w jednym miejscu. W Kosmetykach widzisz tylko to, czego jeszcze nie masz.',
      en: 'The Outfits tab in the Wardrobe is now Owned: everything you have in one place. Cosmetics shows only what you do not have yet.' } },
  { ver: '0.15.39', date: '2026-12-21', cat: 'cosmetics',
    text: { pl: 'Podglad Glitcha w Szafce ma znow wszystkie efekty z pierwszego projektu: rozdwojenie na rozowo i niebiesko, odskakujace czesci ciala, ostry niebieski ekran albo znak ostrzezenia na twarzy i paski na obrazie. Podglad statrackow pokazuje kazdy poziom po kilka sekund, a strzalkami przy napisie wybierzesz poziom sam.',
      en: 'The Glitch preview in the Wardrobe has all the effects of the first design again: a pink and blue split, body parts that jump, a sharp blue screen or warning sign on the face and lines over the picture. The statrack preview shows each level for a few seconds, and the arrows by the label let you pick a level yourself.' } },
  { ver: '0.15.38', date: '2026-12-21', cat: 'cosmetics',
    text: { pl: 'Statrack Glitch ma teraz 10 etapow, tak jak Midas. Na wizytowce widac cala szafke gracza: kafelki w kolorach rzadkosci, a po kliknieciu opis, rzadkosc i zabojstwa statracka.',
      en: 'The Glitch statrack now has 10 stages, like Midas. The player card shows the whole wardrobe: tiles in rarity colours, and a click shows the description, rarity and statrack kills.' } },
  { ver: '0.15.38', date: '2026-12-21', cat: 'social',
    text: { pl: 'Filtr przeklenstw w opisie i zaimkach na wizytowce, takze pisanych cyferkami, kropkami czy spacjami.',
      en: 'A swear filter for the bio and pronouns on the card, also when written with digits, dots or spaces.' } },
  { ver: '0.15.38', date: '2026-12-21', cat: 'fixes',
    text: { pl: 'Napisy nie wychodza juz poza ramki (za dlugie same sie zmniejszaja), cien pod literami jest wiekszy i lepiej widoczny, Wizytowka w Szafce jest pod Pupil i Statrack, a dolne przyciski menu zawsze sa na ekranie.',
      en: 'Text no longer runs out of its frames (long labels shrink by themselves), the shadow under letters is bigger and easier to see, Player card in the Wardrobe sits below Pet and Statrack, and the bottom menu buttons always stay on screen.' } },
  { ver: '0.15.37', date: '2026-12-21', cat: 'social',
    text: { pl: 'Nowa zakladka Znajomi zamiast Tablicy: dodawaj graczy po nicku, akceptuj zaproszenia i pisz z nimi na czacie, tez w grze. Kazdy ma teraz Wizytowke w Szafce: opis, zaimki, polaczone konta, zalozone kosmetyki i odznaki, ktore same sie ulepszaja (czas w grze, wydane monety, passa prezentow).',
      en: 'A new Friends tab replaces the Board: add players by nick, accept requests and chat with them, in game too. Everyone now has a Player card in the Wardrobe: bio, pronouns, linked accounts, worn cosmetics and badges that upgrade by themselves (playtime, coins spent, gift streak).' } },
  { ver: '0.15.37', date: '2026-12-21', cat: 'game',
    text: { pl: 'W menu gry obok Szafki i Ustawien sa przyciski Znajomi i Wizytowka. W Wizytowce wpisz nick gracza, a zobaczysz jego karte.',
      en: 'The game menu has Friends and Player card buttons next to Wardrobe and Settings. Type a player\'s nick in Player card to see their card.' } },
  { ver: '0.15.36', date: '2026-12-21', cat: 'cosmetics',
    text: { pl: 'Nowy statrack Glitch: Twoj skin psuje sie jak zepsuty obraz, a na twarzy co jakis czas pojawia sie niebieski ekran albo znak ostrzezenia. Kazdy statrack liczy teraz zabojstwa mobow i graczy. Nowe rzadkosci i ceny: Zwykly 100, Rzadki 250, Bardzo rzadki 500, Epicki 1000, Legendarny 2000 monet.',
      en: 'New Glitch statrack: your skin breaks up like a bad signal, and now and then a blue screen or a warning sign shows on your face. Every statrack now counts kills of mobs and players. New rarities and prices: Common 100, Rare 250, Very rare 500, Epic 1000, Legendary 2000 coins.' } },
  { ver: '0.15.36', date: '2026-12-21', cat: 'look',
    text: { pl: 'Caly klient ma nowa czcionke Minecraft Five Bold z cieniem za literami. Zakladka Co nowego dzieli zmiany na kategorie.',
      en: 'The whole client uses the Minecraft Five Bold font with a shadow behind the letters. What\'s new now groups the changes by category.' } },
  { ver: '0.15.36', date: '2026-12-21', cat: 'game',
    text: { pl: 'Komenda /yt zostala usunieta.', en: 'The /yt command is gone.' } },
];
function newsCard(n) {
  const lang = state.lang === 'pl' ? 'pl' : 'en';
  const cat = NEWS_CATS[n.cat] || NEWS_CATS.game;
  const d = new Date(`${n.date}T12:00:00`).toLocaleDateString(lang === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const tag = n.ver === NEWS[0].ver ? `<span class="news-new">${esc(t('news.new'))}</span>` : '';
  return `<article class="news-card"><div class="news-pic ${cat.bg}"><img src="${cat.img}" alt=""></div><div class="news-body"><div class="news-top"><b>${esc(cat[lang])}</b>${tag}</div><span class="news-date">v${n.ver} · ${esc(d)}</span><p>${esc(n.text[lang])}</p></div></article>`;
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
  say(hint, LANGS[state.lang][key] || en[key] ? t(key) : t('shop.err.SHOP_SERVER'), true);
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
  hint.classList.remove('ok', 'bad');
  if (!code) {
    say(hint, t('shop.promoEmpty'), true);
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
  say($('pm-hint'), '');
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
    say($('pm-hint'), t('profile.codeBad'), true);
    return;
  }
  $('pm-code-go').disabled = true;
  say($('pm-hint'), t('profile.importStart'));
  const res = await api.importProfile({ code });
  $('pm-code-go').disabled = false;
  if (!res || res.error) {
    say($('pm-hint'), t(res && res.error === 'BAD_CODE' ? 'profile.codeBad' : res && res.error === 'SHOP_NOT_CONFIGURED' ? 'profile.codeNoServer' : 'profile.codeError'), true);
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
    say($('pm-hint'), t('profile.lastOne'), true);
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
// Prices in coins: Zwykly 100, Rzadki 250, Bardzo rzadki 500, Epicki 1000, Legendarny 2000.
const RARITIES = [
  { id: 'default', price: 0 }, // free for everyone
  { id: 'common', price: 100 },
  { id: 'rare', price: 250 },
  { id: 'veryrare', price: 500 },
  { id: 'epic', price: 1000 },
  { id: 'legendary', price: 2000 },
  { id: 'limited', price: 0 }, // limited edition: only for the first players
];
const COSMETIC_SUBS = ['pets', 'statrack'];
// Only cosmetics that really exist (no empty "coming soon" cards). Pets and statracks each have their own slot.
const CATALOG = [
  // the chibi is the one limited-edition item, for the first players of Creator Client (the puppy is left out for now)
  { id: 'chibi', sub: 'pets', rarity: 'limited', name: { pl: 'Chibi (Ty)', en: 'Chibi (You)' }, chibi: true, ready: true,
    desc: { pl: 'Mala wersja Ciebie w stylu chibi. Chodzi za Toba w grze. Mozesz dac mu skina dowolnego gracza.', en: 'A tiny chibi version of you that follows you in game. You can give it any player\'s skin.' } },
  // the skin slowly turns to gold with every mob killed (other Creator Client players see it too)
  { id: 'midas', sub: 'statrack', rarity: 'epic', name: { pl: 'Statrack Midasa', en: 'Midas Statrack' }, midas: true, ready: true,
    desc: { pl: 'Kazde zabojstwo sie liczy, a Twoj skin powoli staje sie zloty, od dloni az po glowe. Widza to gracze z Creator Client.',
      en: 'Every kill counts and your skin slowly turns gold, from the hands up to the head. Creator Client players see it.' } },
  // the skin breaks up like a bad signal, more often with every kill (other Creator Client players see it too)
  { id: 'glitch', sub: 'statrack', rarity: 'legendary', name: { pl: 'Statrack Glitch', en: 'Glitch Statrack' }, glitch: true, ready: true,
    desc: { pl: 'Twoj skin psuje sie jak zepsuty obraz: przesuniete paski, martwe piksele, niebieski ekran na twarzy. Z kazdym zabojstwem coraz czesciej. Widza to gracze z Creator Client.',
      en: 'Your skin breaks up like a bad signal: shifted rows, dead pixels, a blue screen on your face. More often with every kill. Creator Client players see it.' } },
];
const wr = { cat: 'cosmetics', sub: null, item: null };
const rarityPrice = (r) => (RARITIES.find((x) => x.id === r) || RARITIES[4]).price;
const glitchKills = () => (state.settings && Number(state.settings.glitchKills)) || 0;
const wornPet = () => (state.settings && state.settings.pet === 'chibi' ? 'chibi' : '');
const slotOf = (it) => (it.sub === 'pets' ? 'pet' : it.sub === 'style' ? 'card' : 'statrack');
const cardStyleNow = () => ((state.settings && state.settings.card && state.settings.card.style) || 'default');
const isWorn = (it) => Boolean(it.ready && state.settings && (it.sub === 'style' ? cardStyleNow() === it.style : state.settings[slotOf(it)] === it.id));
// What you own: the chibi (everyone's limited edition), the cosmetics bought with coins and your card styles.
function ownsItem(it) {
  if (!it) return false;
  const s = state.settings || {};
  if (it.sub === 'style') return (s.ownedCardStyles || ['default']).includes(it.style);
  return it.id === 'chibi' || (s.ownedCosmetics || []).includes(it.id);
}
// card styles as wardrobe items (id "card-<style>"), so they can be shown and bought like the other cosmetics
function styleItem(st) {
  return { id: `card-${st.id}`, style: st.id, sub: 'style', rarity: st.rarity, ready: true,
    name: { pl: `Styl wizytowki: ${st.name.pl}`, en: `Card style: ${st.name.en}` },
    desc: { pl: 'Wyglad Twojej wizytowki: tlo, kolory i efekty karty. Widza go wszyscy, ktorzy otworza Twoja wizytowke.',
      en: 'How your player card looks: background, colours and effects. Everyone who opens your card sees it.' } };
}
const wrItemById = (id) => CATALOG.find((x) => x.id === id) || (String(id).startsWith('card-') ? (CARD_STYLES.find((s) => `card-${s.id}` === id) && styleItem(CARD_STYLES.find((s) => `card-${s.id}` === id))) : null);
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
  if ((wr.cat === 'cosmetics' || wr.cat === 'outfits') && (wr.item === 'dog' || wr.item === 'chibi')) return wr.item;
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
  // (in Kosmetyki and in Posiadane alike)
  const bigChibi = kind === 'chibi' && currentView === 'skin' && (wr.cat === 'cosmetics' || wr.cat === 'outfits') && wr.item === 'chibi';
  if (viewer.playerObject) viewer.playerObject.visible = !bigChibi;
  if (previewChibi) {
    if (bigChibi) {
      // alone and big, the whole figure (feet included) in the middle of the view
      previewChibi.object.scale.set(62, 65.5, 1);
      previewChibi.object.position.set(0, -11, 0);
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
// the Glitch card: you, glitching (a blue screen on the face, shifted rows, split colours)
let glitchCardImg = { key: '', url: '' };
function glitchCardUrl() {
  const skin = activeSkin();
  const key = `${skin.slim}|${skin.dataUrl}`;
  if (glitchCardImg.key !== key) {
    glitchCardImg = { key, url: glitchCardImg.url };
    glitchCard(skin.dataUrl, skin.slim)
      .then((url) => {
        if (glitchCardImg.key !== key) return;
        glitchCardImg.url = url;
        for (const img of document.querySelectorAll('[data-item="glitch"] .wr-img')) img.src = url;
      })
      .catch(() => {});
  }
  return glitchCardImg.url;
}
function wrCard(it) {
  const lang = state.lang === 'pl' ? 'pl' : 'en';
  const worn = isWorn(it);
  const img = it.chibi ? chibiCardUrl() : it.midas ? midasCardUrl() : it.glitch ? glitchCardUrl() : it.img;
  const art = it.style ? `<i class="wr-style-big st-${it.style}"></i>`
    : it.img || it.chibi || it.midas || it.glitch ? `<img class="wr-img${it.chibi || it.midas || it.glitch ? ' wr-chibi' : ''}" src="${img}" alt="">` : '<span class="wr-q">?</span>';
  const owned = ownsItem(it);
  const price = owned
    ? `<span class="wr-price${worn ? ' worn' : ' owned'}">${esc(t(worn ? (it.sub === 'style' ? 'card.styleOn' : 'wr.worn') : 'wr.owned'))}</span>`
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
  const it = wrItemById(wr.item);
  $('wr-buy').hidden = !it || (wr.cat !== 'cosmetics' && wr.cat !== 'outfits');
  // with the item's box open, the 3D character gets smaller so everything fits in the column
  $('view-skin').classList.toggle('has-buy', !$('wr-buy').hidden);
  if (!it) return;
  const lang = state.lang === 'pl' ? 'pl' : 'en';
  $('wr-buy').className = `wr-buy r-${it.rarity}`;
  $('wr-buy-name').textContent = it.name[lang];
  $('wr-buy-desc').textContent = it.desc ? it.desc[lang] : t('wr.descSoon');
  $('wr-buy-rarity').innerHTML = rarityTag(it.rarity);
  $('wr-buy-note').textContent = rarityNote(it.rarity);
  // not yours yet: the price and "Kup" (a second click buys); yours: put on / take off
  const owned = ownsItem(it);
  $('wr-buy-price-box').hidden = owned;
  $('wr-buy-price').textContent = rarityPrice(it.rarity).toLocaleString('pl-PL');
  const btn = $('wr-buy-btn');
  btn.disabled = !it.ready || (owned && it.sub === 'style' && isWorn(it));
  btn.classList.toggle('wear', Boolean(it.ready));
  btn.classList.toggle('buy', !owned);
  btn.classList.toggle('sure', !owned && buyArmed === it.id);
  btn.textContent = !it.ready ? t('locker.soon')
    : !owned ? (buyArmed === it.id ? t('wr.buySure') : t('wr.buy'))
    : it.sub === 'style' ? t(isWorn(it) ? 'card.styleOn' : 'card.styleUse')
    : isWorn(it) ? t('wr.takeOff') : t('wr.wear');
  if (buyMsg.id !== it.id) $('wr-buy-msg').textContent = '';
  // Midas: kills, gold level and how far the next level is
  const extra = $('wr-buy-extra');
  extra.hidden = !it.midas && !it.glitch;
  if (it.glitch) {
    const k = glitchKills();
    const l = glitchStage(k);
    extra.textContent = `${t('wr.glitchStats', { kills: k, stage: l, max: GLITCH_STAGES.length })} · ${l >= GLITCH_STAGES.length ? t('wr.glitchMax') : t('wr.glitchNext', { n: GLITCH_STAGES[l] - k })}`;
  }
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
// buying: the first click asks "Na pewno?", the second (within 4 s) takes the coins
let buyArmed = '';
let buyArmTimer = 0;
const buyMsg = { id: '' };
function sayBuy(id, text, good) {
  buyMsg.id = id;
  $('wr-buy-msg').textContent = text;
  $('wr-buy-msg').classList.toggle('good', Boolean(good));
}
$('wr-buy-btn').addEventListener('click', async () => {
  const it = wrItemById(wr.item);
  if (!it || !it.ready) return;
  if (!ownsItem(it)) {
    if (buyArmed !== it.id) {
      buyArmed = it.id;
      clearTimeout(buyArmTimer);
      buyArmTimer = setTimeout(() => {
        buyArmed = '';
        paintBuy();
      }, 4000);
      paintBuy();
      return;
    }
    buyArmed = '';
    const before = Number(state.settings && state.settings.coins) || 0;
    const r = await api.buyCosmetic({ id: it.id });
    state.settings = await api.getSettings();
    if (r && r.ok) {
      showCoins(r.coins);
      sayBuy(it.id, t('wr.bought'), true);
      if (typeof flyCoins === 'function') flyCoins(null, null, before, r.coins);
    } else {
      const code = r && r.error;
      sayBuy(it.id, code === 'NOT_ENOUGH' ? t('wr.notEnough', { n: r.need }) : code === 'SHOP_SOON' ? t('wr.shopSoon') : code === 'OWNED' ? t('wr.owned') : t('friends.offlineErr'));
    }
    renderWardrobe();
    return;
  }
  if (it.sub === 'style') {
    state.settings = await api.setSettings({ card: { ...myCardSettings(), style: it.style } });
  } else {
    state.settings = await api.setSettings({ [slotOf(it)]: isWorn(it) ? '' : it.id });
  }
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
const midasAnim = { key: '', raf: 0, src: null, img: null, start: 0, lastFrame: 0, lastVox: 0, manual: -1, manualAt: 0, levels: 10, fx: null };
// The preview goes through the levels one by one and stays on each for a while, so every level can be seen;
// the arrows by the label pick a level by hand (then it stays there).
const LEVEL_HOLD = 2.8; // s on each level
$('ms-prev').addEventListener('click', () => pickPreviewLevel(-1));
$('ms-next').addEventListener('click', () => pickPreviewLevel(1));
function previewLevel(sec) {
  if (midasAnim.manual >= 0) return midasAnim.manual;
  return Math.floor(sec / LEVEL_HOLD) % (midasAnim.levels + 1);
}
function pickPreviewLevel(step) {
  if (!midasAnim.key) return;
  const sec = (performance.now() - midasAnim.start) / 1000;
  const now = previewLevel(sec);
  midasAnim.manual = (now + step + midasAnim.levels + 1) % (midasAnim.levels + 1);
  midasAnim.manualAt = sec;
  midasAnim.lastFrame = 0;
}
function stopMidasAnim() {
  cancelAnimationFrame(midasAnim.raf);
  midasAnim.raf = 0;
  midasAnim.key = '';
  midasAnim.manual = -1;
  if (midasAnim.fx) {
    midasAnim.fx.dispose();
    midasAnim.fx = null;
  }
  $('midas-stage').hidden = true;
}
async function updatePreviewMidas() {
  const viewer = state.previewer;
  if (!viewer) return;
  const sel = CATALOG.find((x) => x.id === wr.item);
  const worn = state.settings && state.settings.statrack;
  // which statrack the preview shows: the chosen card, else the one worn
  const kind = sel && sel.midas ? 'midas' : sel && sel.glitch ? 'glitch' : !sel && (worn === 'midas' || worn === 'glitch') ? worn : sel && !sel.chibi && (worn === 'midas' || worn === 'glitch') ? worn : '';
  const on = currentView === 'skin' && (wr.cat === 'cosmetics' || wr.cat === 'outfits') && !(sel && sel.chibi) && Boolean(kind);
  const skin = activeSkin();
  const key = on ? `${kind}|${skin.slim}|${skin.dataUrl}` : '';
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
  midasAnim.levels = kind === 'glitch' ? GLITCH_STAGES.length : MIDAS_LEVELS.length;
  midasAnim.manual = -1;
  if (kind === 'glitch') midasAnim.fx = createGlitchFx(viewer, document.querySelector('#view-skin .skin-preview'));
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
    const lvl = previewLevel(sec);
    const p = lvl / midasAnim.levels;
    // right after a level comes up it glitches at once, so you see that level straight away
    const since = midasAnim.manual >= 0 ? sec - midasAnim.manualAt : sec % LEVEL_HOLD;
    const force = since < 0.9;
    if (kind === 'glitch') {
      glitchPixels(midasAnim.src, midasAnim.img.data, p, sec, { face: false, force });
      if (midasAnim.fx) midasAnim.fx.update(p, sec, force);
    } else gildPixels(midasAnim.src, midasAnim.img.data, p, sec);
    g.putImageData(midasAnim.img, 0, 0);
    viewer.skinTexture.needsUpdate = true;
    // the 3D outer layer is made of small blocks with their own colours: refresh it a few times a second
    if (now - midasAnim.lastVox > 220) {
      midasAnim.lastVox = now;
      voxelizeOuterLayer(viewer);
      toonify(viewer);
    }
    const box = $('ms-text');
    $('midas-stage').hidden = false;
    $('midas-stage').classList.toggle('manual', midasAnim.manual >= 0);
    $('midas-stage').classList.toggle('glitch', kind === 'glitch');
    if (kind === 'glitch') {
      const l = lvl;
      const txt = l === 0 ? t('wr.glitchStage0') : t('wr.glitchStage', { stage: l, max: GLITCH_STAGES.length, kills: GLITCH_STAGES[l - 1] });
      if (box.textContent !== txt) {
        box.textContent = txt;
        fitOne(box);
      }
    } else {
      const l = lvl;
      const txt = l === 0 ? t('wr.midasStage0') : t('wr.midasStage', { level: l, max: MIDAS_LEVELS.length, kills: MIDAS_LEVELS[l - 1] });
      if (box.textContent !== txt) {
        box.textContent = txt;
        fitOne(box);
      }
    }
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
  const cardCat = wr.cat === 'card';
  document.querySelector('[data-wpane="skins"]').hidden = !skins;
  document.querySelector('[data-wpane="items"]').hidden = skins || cardCat;
  document.querySelector('[data-wpane="card"]').hidden = !cardCat;
  $('view-skin').classList.toggle('cat-card', cardCat);
  if (cardCat) {
    renderCardPane();
    $('wr-buy').hidden = true;
    updatePreviewMidas();
    return;
  }
  if (skins) {
    renderSkinLibrary();
    $('wr-buy').hidden = true;
    updatePreviewMidas();
    return;
  }
  let html = '';
  if (wr.cat === 'cosmetics') {
    // the shop: everything, what you already have is marked "Masz" (and is also in Posiadane)
    const list = CATALOG.filter((i) => !wr.sub || i.sub === wr.sub);
    // grouped by rarity, from the most common to the rarest
    for (const r of RARITIES) html += wrSection(t(`rarity.${r.id}`), list.filter((i) => i.rarity === r.id));
  } else if (wr.cat === 'outfits') {
    // Posiadane: everything you own, by kind
    const mine = CATALOG.filter((i) => ownsItem(i));
    const styles = CARD_STYLES.map(styleItem).filter((i) => ownsItem(i));
    html = wrSection(t('wr.sub.pets'), mine.filter((i) => i.sub === 'pets'))
      + wrSection(t('wr.sub.statrack'), mine.filter((i) => i.sub === 'statrack'))
      + wrSection(t('wr.ownedStyles'), styles);
    if (!html) html = `<div class="wr-empty"><b>?</b><span>${esc(t('wr.ownedEmpty'))}</span></div>`;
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

// ---------- Wizytowka (player card) and Znajomi (friends + chat) ----------
// Card styles are cosmetics: 'default' is free, the others are bought in the Wardrobe (prices from their rarity).
const CARD_STYLES = [
  { id: 'default', rarity: 'default', name: { pl: 'Klasyczna', en: 'Classic' } },
  { id: 'ocean', rarity: 'common', name: { pl: 'Ocean', en: 'Ocean' } },
  { id: 'nether', rarity: 'rare', name: { pl: 'Nether', en: 'Nether' } },
  { id: 'end', rarity: 'veryrare', name: { pl: 'Kraina Endu', en: 'The End' } },
  { id: 'gold', rarity: 'epic', name: { pl: 'Zlota', en: 'Golden' } },
  { id: 'glitch', rarity: 'legendary', name: { pl: 'Glitch', en: 'Glitch' } },
];
// Badges that upgrade by themselves: each threshold reached is a better badge (wood, stone, iron, gold, diamond, netherite).
const BADGES = [
  { id: 'playtime', steps: [60, 600, 3000, 6000, 15000, 30000], value: (st) => st.playMinutes, fmt: (v) => t('card.hours', { n: Math.floor(v / 60) }), step: (v) => t('card.hours', { n: v / 60 }) },
  { id: 'coins', steps: [100, 500, 1000, 2500, 5000, 10000], value: (st) => st.coinsSpent, fmt: (v) => t('card.coins', { n: v }), step: (v) => t('card.coins', { n: v }) },
  { id: 'gifts', steps: [1, 7, 30, 60, 100, 365], value: (st) => st.gifts, fmt: (v) => t('card.gifts', { n: v }), step: (v) => t('card.gifts', { n: v }) },
];
const TIER_NAMES = ['none', 'wood', 'stone', 'iron', 'gold', 'diamond', 'netherite'];
const lang2 = () => (state.lang === 'pl' ? 'pl' : 'en');
function badgeState(b, stats) {
  const v = Math.max(0, Number(b.value(stats || {})) || 0);
  let tier = 0;
  for (const s of b.steps) if (v >= s) tier++;
  const prev = tier ? b.steps[tier - 1] : 0;
  const next = b.steps[tier];
  return { v, tier, next, pct: next ? Math.max(0, Math.min(1, (v - prev) / (next - prev))) : 1 };
}
const SOCIAL_NAME = { youtube: 'YouTube', tiktok: 'TikTok' };
const SOCIAL_ICON = { youtube: 'img/social/youtube.png', tiktok: 'img/social/tiktok.png' };
// a player's skin, for the figure on the card (cached by nick)
const cardSkins = new Map();
function cardSkinOf(card) {
  if (card.self) return Promise.resolve(activeSkin());
  const key = String(card.name || '').toLowerCase();
  if (!cardSkins.has(key)) {
    cardSkins.set(key, api.skinFromNick({ nick: card.name }).then((r) => (r && r.dataUrl ? { dataUrl: r.dataUrl, slim: Boolean(r.slim) } : { dataUrl: DEFAULT_SKIN, slim: false })).catch(() => ({ dataUrl: DEFAULT_SKIN, slim: false })));
  }
  return cardSkins.get(key);
}
// ----- the player's wardrobe on the card (like an inventory on Steam: tiles in rarity colours, the details below) -----
const RARITY_RANK = { limited: 6, legendary: 5, epic: 4, veryrare: 3, rare: 2, common: 1, default: 0 };
function invInfo(entry) {
  const id = String(entry.id || '');
  const lang = lang2();
  if (id.startsWith('card-')) {
    const st = CARD_STYLES.find((x) => x.id === id.slice(5));
    if (!st) return null;
    return { id, style: st.id, rarity: st.rarity, name: `${t('card.styleItem')}: ${st.name[lang]}`, short: st.name[lang], type: t('card.type.style'), desc: t('card.styleDesc') };
  }
  const it = CATALOG.find((x) => x.id === id);
  if (!it) return null;
  return { id, item: it, rarity: it.rarity, name: it.name[lang], short: it.name[lang].replace(/^Statrack /i, '').replace(/ \((Ty|You)\)$/, ''), type: t(it.sub === 'pets' ? 'card.type.pet' : 'card.type.statrack'), desc: it.desc[lang], kills: entry.kills };
}
function inventoryOf(c) {
  const eq = c.equipped || {};
  let list = Array.isArray(eq.inventory) ? eq.inventory : null;
  // older launchers send only what is worn
  if (!list) list = [eq.pet, eq.statrack].filter(Boolean).map((id) => (id === eq.statrack ? { id, kills: eq.statrackKills } : { id }));
  const worn = new Set([eq.pet, eq.statrack, `card-${(c.card && c.card.style) || 'default'}`]);
  return list.map(invInfo).filter(Boolean)
    .map((x) => ({ ...x, worn: worn.has(x.id) }))
    .sort((a, b) => (RARITY_RANK[b.rarity] || 0) - (RARITY_RANK[a.rarity] || 0) || Number(b.worn) - Number(a.worn));
}
function killsLine(x) {
  if (x.kills == null) return '';
  if (x.id === 'midas') {
    const l = midasLevel(x.kills);
    return t('card.statLevel', { kills: x.kills, level: l, max: MIDAS_LEVELS.length });
  }
  if (x.id === 'glitch') return t('card.statStage', { kills: x.kills, stage: glitchStage(x.kills), max: GLITCH_STAGES.length });
  return t('card.kills', { n: x.kills });
}
function inventoryHtml(c) {
  const items = inventoryOf(c);
  if (!items.length) return `<div class="pc-eq"><span class="pc-none">${esc(t('card.emptyWardrobe'))}</span></div>`;
  const tiles = items.map((x, i) => `<button class="pc-item r-${x.rarity}${x.worn ? ' worn' : ''}${i === 0 ? ' on' : ''}" data-inv="${esc(x.id)}" title="${esc(x.name)}">
      ${x.style ? `<i class="pc-item-art st-${x.style}"></i>` : '<img alt="">'}
      <b>${esc(x.short)}</b>${x.worn ? '<em>✔</em>' : ''}
    </button>`).join('');
  return `<div class="pc-inv">${tiles}</div><div class="pc-detail" data-detail></div>`;
}
function inventoryDetail(x) {
  return `<div class="pc-detail-art r-${x.rarity}">${x.style ? `<i class="pc-item-art st-${x.style}"></i>` : '<img alt="">'}</div>
    <div class="pc-detail-text">
      <b class="pc-detail-name r-${x.rarity}">${esc(x.name)}</b>
      <span class="pc-detail-type">${esc(t(`rarity.${x.rarity}`))} · ${esc(x.type)}${x.worn ? ` · <i>${esc(t('card.wornNow'))}</i>` : ''}</span>
      <p>${esc(x.desc)}</p>
      ${killsLine(x) ? `<span class="pc-detail-kills">${esc(killsLine(x))}</span>` : ''}
    </div>`;
}
// item pictures from this player's skin (the chibi, the gold and the glitch are drawn from it)
async function inventoryPicture(x, skin) {
  if (x.id === 'chibi') return chibiIcon(skin.dataUrl);
  if (x.id === 'midas') return midasCard(skin.dataUrl, skin.slim, midasLevel(Number(x.kills) || 0) / MIDAS_LEVELS.length || 0.5);
  if (x.id === 'glitch') return glitchCard(skin.dataUrl, skin.slim);
  return '';
}
function hydrateInventory(root, c) {
  const items = inventoryOf(c);
  const detail = root.querySelector('[data-detail]');
  if (!detail) return;
  const pics = new Map();
  const paint = (x) => {
    detail.innerHTML = inventoryDetail(x);
    const img = detail.querySelector('img');
    if (img && pics.get(x.id)) img.src = pics.get(x.id);
  };
  if (items[0]) paint(items[0]);
  for (const tile of root.querySelectorAll('[data-inv]')) {
    tile.addEventListener('click', () => {
      for (const o of root.querySelectorAll('[data-inv]')) o.classList.toggle('on', o === tile);
      const x = items.find((i) => i.id === tile.dataset.inv);
      if (x) paint(x);
    });
  }
  cardSkinOf(c).then((skin) => {
    for (const x of items) {
      if (x.style) continue;
      inventoryPicture(x, skin).then((url) => {
        if (!url) return;
        pics.set(x.id, url);
        const img = root.querySelector(`[data-inv="${x.id}"] img`);
        if (img) img.src = url;
        const on = root.querySelector('[data-inv].on');
        if (on && on.dataset.inv === x.id) {
          const d = detail.querySelector('img');
          if (d) d.src = url;
        }
      }).catch(() => {});
    }
  });
}
// The card itself (the same look in the Wardrobe, the friends list and the in-game screen).
function cardHtml(c) {
  const card = c.card || {};
  const style = CARD_STYLES.some((s) => s.id === card.style) ? card.style : 'default';
  const socials = (card.socials || []).map((s) => {
    const label = esc(s.name || SOCIAL_NAME[s.platform] || s.platform);
    const icon = SOCIAL_ICON[s.platform] ? `<img src="${SOCIAL_ICON[s.platform]}" alt="">` : '';
    return s.url ? `<a class="pc-social" data-link="${esc(s.url)}" href="#">${icon}${label}</a>` : `<span class="pc-social">${icon}${label}</span>`;
  }).join('');
  const badges = BADGES.map((b) => {
    const s = badgeState(b, c.stats);
    const tip = s.next ? t('card.nextTier', { left: b.step(s.next) }) : t('card.maxTier');
    return `<div class="pc-badge${s.tier ? '' : ' locked'}" title="${esc(tip)}">
      <img src="img/badges/${b.id}-${s.tier}.png" alt="">
      <b>${esc(t(`card.badge.${b.id}`))}</b>
      <small>${esc(s.tier ? t(`card.tier.${TIER_NAMES[s.tier]}`) : t('card.tier.none'))} · ${esc(b.fmt(s.v))}</small>
      <i class="pc-bar"><i data-pct="${Math.round(s.pct * 100)}"></i></i>
    </div>`;
  }).join('');
  return `<div class="pcard st-${style}">
    <div class="pc-top">
      <div class="pc-figure"><img alt=""></div>
      <div class="pc-id">
        <div class="pc-name"><span>${esc(c.name || '')}</span><i class="pc-dot${c.online ? ' on' : ''}" title="${esc(t(c.online ? 'friends.online' : 'friends.offline'))}"></i></div>
        ${card.pronouns ? `<div class="pc-pron">${esc(card.pronouns)}</div>` : ''}
        <div class="pc-socials">${socials}</div>
      </div>
    </div>
    <div class="pc-bio${card.bio ? '' : ' empty'}">${esc(card.bio || t('card.noBio'))}</div>
    <div class="pc-sec">${esc(t('card.badges'))}</div>
    <div class="pc-badges">${badges}</div>
    <div class="pc-sec">${esc(t('card.wardrobe', { n: inventoryOf(c).length }))}</div>
    ${inventoryHtml(c)}
  </div>`;
}
function hydrateCard(root, c) {
  // (set here: the page's security rules do not allow style="" written in the HTML)
  for (const bar of root.querySelectorAll('[data-pct]')) bar.style.width = `${bar.dataset.pct}%`;
  hydrateInventory(root, c);
  const img = root.querySelector('.pc-figure img');
  if (img) {
    cardSkinOf(c).then((skin) => skinThumb3d(skin)).then((url) => {
      if (url) img.src = url;
    });
  }
  for (const a of root.querySelectorAll('[data-link]')) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      api.openSocialLink(a.dataset.link);
    });
  }
}
// a card in a window over the page (a friend's card, or a nick looked up)
function openCardModal(c) {
  const box = $('pc-modal-card');
  box.innerHTML = cardHtml(c);
  hydrateCard(box, c);
  $('pc-modal').hidden = false;
}
$('pc-modal').addEventListener('click', (e) => {
  if (e.target === $('pc-modal') || e.target.closest('[data-close]')) $('pc-modal').hidden = true;
});
async function showCardOf(name, msgEl) {
  const nick = String(name || '').trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(nick)) {
    say(msgEl, t('friends.badNick'), true);
    return;
  }
  say(msgEl, t('card.looking'));
  const r = await api.cardOf({ name: nick });
  if (r && !r.error) {
    say(msgEl, '');
    openCardModal(r);
  } else say(msgEl, t(r && r.error === 'NOT_FOUND' ? 'card.notFound' : 'friends.offlineErr'), true);
}

// ----- Wardrobe > Wizytowka: the card on the left, what you can change on the right -----
let styleArmed = '';
let cardSaveTimer = 0;
function myCardSettings() {
  return { style: 'default', bio: '', pronouns: '', hideSocials: [], ...((state.settings && state.settings.card) || {}) };
}
function saveCardSoon(patch) {
  const card = { ...myCardSettings(), ...patch };
  state.settings = { ...state.settings, card };
  clearTimeout(cardSaveTimer);
  cardSaveTimer = setTimeout(() => api.setSettings({ card }), 500);
  paintMyCard();
}
async function paintMyCard() {
  const box = $('wr-card-preview');
  if (!box) return;
  const c = await api.myCard();
  if (!c) {
    box.innerHTML = `<div class="wr-empty"><b>?</b><span>${esc(t('card.signIn'))}</span></div>`;
    return;
  }
  // the editor's values right away (the saved settings catch up half a second later)
  const mine = myCardSettings();
  c.card = { ...c.card, style: mine.style, bio: mine.bio, pronouns: mine.pronouns };
  box.innerHTML = cardHtml(c);
  hydrateCard(box, c);
}
function renderCardPane() {
  const mine = myCardSettings();
  const owned = (state.settings && state.settings.ownedCardStyles) || ['default'];
  const linked = ['youtube', 'tiktok'].filter((id) => state.settings && state.settings.socials && state.settings.socials[id] && state.settings.socials[id].verified);
  const styles = CARD_STYLES.map((s) => {
    const has = owned.includes(s.id);
    const price = rarityPrice(s.rarity);
    return `<button class="wr-style st-${s.id}${mine.style === s.id ? ' on' : ''}${has ? '' : ' locked'}" data-style="${s.id}">
      <i class="wr-style-art"></i>
      <b>${esc(s.name[lang2()])}</b>
      ${rarityTag(s.rarity)}
      <small>${has ? esc(t(mine.style === s.id ? 'card.styleOn' : 'card.styleOwned')) : `<img src="img/shop/dollar.png" alt="">${price}`}</small>
    </button>`;
  }).join('');
  const socials = linked.length
    ? linked.map((id) => `<label class="wr-check"><input type="checkbox" data-social="${id}"${mine.hideSocials.includes(id) ? '' : ' checked'}><img src="${SOCIAL_ICON[id]}" alt="">${esc(SOCIAL_NAME[id])}</label>`).join('')
    : `<p class="wr-hint">${esc(t('card.noSocials'))}</p>`;
  $('wr-card').innerHTML = `
    <div class="wr-card-grid">
      <div class="wr-card-left">
        <div id="wr-card-preview"></div>
        <p class="wr-hint">${esc(t('card.badgesHint'))}</p>
      </div>
      <div class="wr-card-edit">
        <label class="wr-field"><span>${esc(t('card.bio'))} <small id="wr-bio-count"></small></span>
          <textarea id="wr-bio" maxlength="160" rows="3" spellcheck="false" placeholder="${esc(t('card.bioPh'))}"></textarea><small class="wr-bad" id="wr-bio-msg"></small></label>
        <label class="wr-field"><span>${esc(t('card.pronouns'))}</span>
          <input id="wr-pron" maxlength="24" spellcheck="false" placeholder="${esc(t('card.pronounsPh'))}"><small class="wr-bad" id="wr-pron-msg"></small>
          <span class="wr-pills">${['on/jego', 'ona/jej', 'oni/ich', 'he/him', 'she/her', 'they/them'].filter((p, i) => (state.lang === 'pl' ? i < 3 : i >= 3)).map((p) => `<button type="button" data-pron="${p}">${p}</button>`).join('')}</span></label>
        <div class="wr-field"><span>${esc(t('card.socials'))}</span><div class="wr-checks">${socials}</div></div>
        <div class="wr-field"><span>${esc(t('card.style'))}</span><div class="wr-styles">${styles}</div><p class="wr-hint" id="wr-style-msg"></p></div>
      </div>
    </div>`;
  $('wr-bio').value = mine.bio;
  $('wr-pron').value = mine.pronouns;
  const count = () => ($('wr-bio-count').textContent = `${$('wr-bio').value.length}/160`);
  count();
  // a text with a swear word is not saved (the last clean text stays on the card) and the field turns red
  const checked = (input, key) => {
    const bad = hasBadWords(input.value);
    input.classList.toggle('bad', bad);
    $(`${input.id}-msg`).textContent = bad ? t('card.badWords') : '';
    if (!bad) saveCardSoon({ [key]: input.value });
  };
  $('wr-bio').addEventListener('input', () => {
    $('wr-bio').value = $('wr-bio').value.replace(/[\r\n]+/g, ' ');
    count();
    checked($('wr-bio'), 'bio');
  });
  $('wr-pron').addEventListener('input', () => checked($('wr-pron'), 'pronouns'));
  for (const b of $('wr-card').querySelectorAll('[data-pron]')) {
    b.addEventListener('click', () => {
      $('wr-pron').value = b.dataset.pron;
      checked($('wr-pron'), 'pronouns');
    });
  }
  for (const c of $('wr-card').querySelectorAll('[data-social]')) {
    c.addEventListener('change', () => {
      const hide = new Set(myCardSettings().hideSocials);
      if (c.checked) hide.delete(c.dataset.social);
      else hide.add(c.dataset.social);
      saveCardSoon({ hideSocials: [...hide] });
    });
  }
  for (const b of $('wr-card').querySelectorAll('[data-style]')) {
    b.addEventListener('click', () => {
      const id = b.dataset.style;
      if (!owned.includes(id)) {
        // buying with coins: the first click asks, the second takes the coins
        const st = CARD_STYLES.find((x) => x.id === id);
        const price = rarityPrice(st.rarity);
        if (styleArmed !== id) {
          styleArmed = id;
          say($('wr-style-msg'), t('card.styleBuySure', { n: price }));
          setTimeout(() => {
            if (styleArmed === id) styleArmed = '';
          }, 4000);
          return;
        }
        styleArmed = '';
        api.buyCosmetic({ id: `card-${id}` }).then(async (r) => {
          state.settings = await api.getSettings();
          if (r && r.ok) {
            showCoins(r.coins);
            await api.setSettings({ card: { ...myCardSettings(), style: id } });
            state.settings = await api.getSettings();
            renderCardPane();
            $('wr-style-msg').textContent = t('wr.bought');
          } else {
            const code = r && r.error;
            say($('wr-style-msg'), code === 'NOT_ENOUGH' ? t('wr.notEnough', { n: r.need }) : code === 'SHOP_SOON' ? t('wr.shopSoon') : t('friends.offlineErr'), true);
          }
        });
        return;
      }
      say($('wr-style-msg'), '');
      saveCardSoon({ style: id });
      for (const x of $('wr-card').querySelectorAll('[data-style]')) x.classList.toggle('on', x === b);
      renderCardPane();
    });
  }
  paintMyCard();
}

// ----- Znajomi: friends and chat (like a messenger: the list on the left, the conversation on the right) -----
const fr = { tab: 'chat', list: [], me: null, open: null, messages: [], lastId: 0, loaded: false, error: '', timer: 0, chatTimer: 0 };
const headCache = new Map();
function headOf(name, canvas) {
  const key = String(name || '').toLowerCase();
  if (!headCache.has(key)) headCache.set(key, api.skinFromNick({ nick: name }).then((r) => (r && r.dataUrl) || DEFAULT_SKIN).catch(() => DEFAULT_SKIN));
  headCache.get(key).then((url) => drawHead(canvas, url));
}
const timeOf = (at) => new Date(at).toLocaleTimeString(state.lang === 'pl' ? 'pl-PL' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
async function loadFriends() {
  if (!state.profile) {
    fr.list = [];
    fr.error = 'signin';
    fr.loaded = true;
    return;
  }
  const r = await api.friends();
  fr.loaded = true;
  if (r && !r.error) {
    fr.list = r.friends || [];
    fr.me = r.me;
    fr.error = '';
  } else fr.error = 'offline';
  paintUnread();
}
function paintUnread() {
  const n = fr.list.reduce((a, f) => a + (f.unread || 0), 0) + fr.list.filter((f) => f.state === 'in').length;
  setUnread(n);
}
function setUnread(n) {
  const dot = $('fr-unread');
  dot.hidden = !n;
  dot.textContent = n > 9 ? '9+' : String(n);
}
function friendRow(f, mode) {
  const last = f.last ? `${f.last.mine ? t('friends.you') + ' ' : ''}${censor(f.last.body)}` : t(f.online ? 'friends.online' : 'friends.offline');
  const actions =
    f.state === 'in' ? `<button class="fr-act ok" data-accept="${f.uuid}">${esc(t('friends.accept'))}</button><button class="fr-act" data-remove="${f.uuid}">${esc(t('friends.decline'))}</button>`
    : f.state === 'out' ? `<button class="fr-act" data-remove="${f.uuid}">${esc(t('friends.cancel'))}</button>`
    : mode === 'friends' ? `<button class="fr-act" data-card="${esc(f.name)}">${esc(t('friends.card'))}</button>` : '';
  return `<div class="fr-row${fr.open === f.uuid ? ' on' : ''}${f.state === 'friend' ? '' : ' pending'}" data-open="${f.state === 'friend' ? f.uuid : ''}">
    <span class="fr-head"><canvas width="8" height="8" data-head="${esc(f.name)}"></canvas><i class="pc-dot${f.online ? ' on' : ''}"></i></span>
    <span class="fr-who"><b>${esc(f.name)}</b><small>${esc(f.state === 'friend' ? last : t(f.state === 'in' ? 'friends.wantsYou' : 'friends.sent'))}</small></span>
    ${f.unread ? `<i class="fr-count">${f.unread}</i>` : ''}
    <span class="fr-acts">${actions}</span>
  </div>`;
}
function renderFriendsList() {
  const box = $('fr-list');
  for (const b of document.querySelectorAll('[data-ftab]')) b.classList.toggle('on', b.dataset.ftab === fr.tab);
  if (!fr.loaded) {
    box.innerHTML = `<p class="fr-empty">${esc(t('friends.loading'))}</p>`;
    return;
  }
  if (fr.error === 'signin') {
    box.innerHTML = `<p class="fr-empty">${esc(t('friends.signIn'))}</p>`;
    return;
  }
  if (fr.error && !fr.list.length) {
    box.innerHTML = `<p class="fr-empty bad">${esc(t('friends.offlineErr'))}</p>`;
    return;
  }
  const friends = fr.list.filter((f) => f.state === 'friend');
  let html = '';
  if (fr.tab === 'chat') {
    const talks = [...friends].sort((a, b) => ((b.last && b.last.at) || 0) - ((a.last && a.last.at) || 0));
    html = talks.length ? talks.map((f) => friendRow(f, 'chat')).join('') : `<p class="fr-empty">${esc(t('friends.noFriends'))}</p>`;
  } else {
    const section = (title, list) => (list.length ? `<h4 class="fr-sec">${esc(title)} · ${list.length}</h4>${list.map((f) => friendRow(f, 'friends')).join('')}` : '');
    html = section(t('friends.requests'), fr.list.filter((f) => f.state === 'in'))
      + section(t('friends.online'), friends.filter((f) => f.online))
      + section(t('friends.offline'), friends.filter((f) => !f.online))
      + section(t('friends.sentList'), fr.list.filter((f) => f.state === 'out'));
    if (!html) html = `<p class="fr-empty">${esc(t('friends.noFriends'))}</p>`;
  }
  box.innerHTML = html;
  for (const c of box.querySelectorAll('[data-head]')) headOf(c.dataset.head, c);
  for (const row of box.querySelectorAll('[data-open]')) {
    row.addEventListener('click', (e) => {
      if (e.target.closest('button') || !row.dataset.open) return;
      openChat(row.dataset.open);
    });
  }
  for (const b of box.querySelectorAll('[data-accept]')) b.addEventListener('click', () => friendAction(api.acceptFriend({ uuid: b.dataset.accept })));
  for (const b of box.querySelectorAll('[data-remove]')) b.addEventListener('click', () => friendAction(api.removeFriend({ uuid: b.dataset.remove })));
  for (const b of box.querySelectorAll('[data-card]')) b.addEventListener('click', () => showCardOf(b.dataset.card));
}
async function friendAction(promise) {
  const r = await promise;
  if (r && r.error) say($('fr-add-msg'), t('friends.offlineErr'), true);
  await loadFriends();
  renderFriendsList();
  renderChat();
}
async function openChat(uuid) {
  fr.open = uuid;
  fr.messages = [];
  fr.lastId = 0;
  renderFriendsList();
  renderChat();
  await pollChat();
}
async function pollChat() {
  if (!fr.open) return;
  const uuid = fr.open;
  const r = await api.friendMessages({ uuid, after: fr.lastId });
  if (fr.open !== uuid || !r || r.error) return;
  if (r.messages && r.messages.length) {
    fr.messages = [...fr.messages, ...r.messages].slice(-300);
    fr.lastId = r.messages[r.messages.length - 1].id;
    const f = fr.list.find((x) => x.uuid === uuid);
    if (f) f.unread = 0;
    paintUnread();
    renderChat();
  }
}
function renderChat() {
  const main = $('fr-main');
  const f = fr.list.find((x) => x.uuid === fr.open && x.state === 'friend');
  if (!f) {
    fr.open = null;
    main.innerHTML = `<div class="fr-blank"><img src="img/ui/i-friends.png" alt=""><b>${esc(t('friends.pickTitle'))}</b><p>${esc(t('friends.pickText'))}</p></div>`;
    return;
  }
  const stick = !main.querySelector('.fr-msgs') || main.querySelector('.fr-msgs').scrollHeight - main.querySelector('.fr-msgs').scrollTop - main.querySelector('.fr-msgs').clientHeight < 40;
  const draft = main.querySelector('#fr-input') ? main.querySelector('#fr-input').value : '';
  const same = main.dataset.with === f.uuid;
  let prevDay = '';
  const msgs = fr.messages.map((m) => {
    const day = new Date(m.at).toDateString();
    const sep = day !== prevDay ? `<div class="fr-day">${esc(new Date(m.at).toLocaleDateString(state.lang === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'long' }))}</div>` : '';
    prevDay = day;
    return `${sep}<div class="fr-msg${m.mine ? ' mine' : ''}"><span>${esc(censor(m.body))}</span><small>${timeOf(m.at)}</small></div>`;
  }).join('');
  main.dataset.with = f.uuid;
  main.innerHTML = `
    <div class="fr-chat-head">
      <span class="fr-head big"><canvas width="8" height="8" data-head="${esc(f.name)}"></canvas><i class="pc-dot${f.online ? ' on' : ''}"></i></span>
      <span class="fr-who"><b>${esc(f.name)}</b><small>${esc(t(f.online ? 'friends.online' : 'friends.offline'))}</small></span>
      <span class="grow"></span>
      <button class="pv-btn" id="fr-card-btn">${esc(t('friends.card'))}</button>
      <button class="pv-btn danger" id="fr-remove-btn">${esc(t('friends.remove'))}</button>
    </div>
    <div class="fr-msgs" id="fr-msgs">${msgs || `<p class="fr-empty">${esc(t('friends.sayHi', { name: f.name }))}</p>`}</div>
    <form class="fr-send" id="fr-send" autocomplete="off">
      <input id="fr-input" maxlength="500" spellcheck="false" placeholder="${esc(t('friends.typeTo', { name: f.name }))}">
      <button class="pv-btn accent" type="submit">${esc(t('friends.send'))}</button>
    </form>`;
  headOf(f.name, main.querySelector('[data-head]'));
  const list = $('fr-msgs');
  if (stick || !same) list.scrollTop = list.scrollHeight;
  if (same) $('fr-input').value = draft;
  $('fr-input').focus();
  $('fr-card-btn').addEventListener('click', () => showCardOf(f.name));
  $('fr-remove-btn').addEventListener('click', () => {
    if (!confirmRemove(f)) return;
    fr.open = null;
    friendAction(api.removeFriend({ uuid: f.uuid }));
  });
  $('fr-send').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = $('fr-input').value.trim();
    if (!body) return;
    $('fr-input').value = '';
    const r = await api.sendFriendMessage({ uuid: f.uuid, body });
    $('fr-input').classList.toggle('bad', Boolean(r && r.error));
    if (r && r.error) {
      $('fr-input').value = body;
      $('fr-input').placeholder = t(r.error === 'SLOW_DOWN' ? 'friends.slowDown' : 'friends.offlineErr');
      return;
    }
    await pollChat();
  });
}
// a second click on "Usun" within 4 s removes the friend (no window in the way)
let removeArmed = '';
function confirmRemove(f) {
  if (removeArmed === f.uuid) {
    removeArmed = '';
    return true;
  }
  removeArmed = f.uuid;
  const b = $('fr-remove-btn');
  b.textContent = t('friends.removeSure');
  setTimeout(() => {
    if (removeArmed === f.uuid) removeArmed = '';
    if ($('fr-remove-btn')) $('fr-remove-btn').textContent = t('friends.remove');
  }, 4000);
  return false;
}
async function openFriends() {
  renderFriendsList();
  renderChat();
  await loadFriends();
  renderFriendsList();
  renderChat();
  clearInterval(fr.timer);
  clearInterval(fr.chatTimer);
  // while the page is open: the list every 20 s, the open conversation every 4 s
  fr.timer = setInterval(async () => {
    if (currentView !== 'friends' || document.hidden) return;
    await loadFriends();
    renderFriendsList();
  }, 20000);
  fr.chatTimer = setInterval(() => {
    if (currentView === 'friends' && !document.hidden) pollChat();
  }, 4000);
}
for (const b of document.querySelectorAll('[data-ftab]')) {
  b.addEventListener('click', () => {
    fr.tab = b.dataset.ftab;
    renderFriendsList();
  });
}
$('fr-add').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('fr-add-input').value.trim();
  const msg = $('fr-add-msg');
  if (!state.profile) {
    say(msg, t('friends.signIn'), true);
    return;
  }
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) {
    say(msg, t('friends.badNick'), true);
    return;
  }
  const r = await api.addFriend({ name });
  if (r && !r.error) {
    say(msg, t(r.state === 'friend' ? 'friends.nowFriends' : 'friends.requestSent', { name: r.name }));
    $('fr-add-input').value = '';
    fr.tab = 'friends';
    await loadFriends();
    renderFriendsList();
  } else {
    const code = r && r.error;
    say(msg, t(code === 'NOT_FOUND' ? 'friends.notOnClient' : code === 'SELF' ? 'friends.self' : code === 'TOO_MANY' ? 'friends.tooMany' : 'friends.offlineErr'), true);
  }
});
$('fr-card-look').addEventListener('click', () => showCardOf($('fr-add-input').value, $('fr-add-msg')));
api.onSocialUpdate((d) => {
  setUnread((d && d.unread) || 0);
  if (currentView === 'friends') loadFriends().then(renderFriendsList);
});
api.onSocialPoke(() => {
  if (currentView === 'friends') pollChat();
});

// ---------- first start: a tutorial done by hand (can be skipped; Settings can show it again) ----------
// Steps with act: the player has to click the lit thing (other clicks are blocked) and the tutorial moves on by itself.
// ready(): the step can be done now; when it cannot (e.g. the game already runs) it only explains, with "Gotowe".
// Only things everybody has: no step may need a cosmetic (the chibi is an event item).
const TOUR = [
  { key: 'hello', view: 'home' },
  { key: 'wardrobe', view: 'home', target: '.navbtn[data-view="skin"]', act: true },
  { key: 'cosmetics', view: 'skin', target: '.wr-cat[data-wcat="cosmetics"]', act: true, prepare: () => { wr.sub = null; } },
  { key: 'owned', view: 'skin', target: '.wr-cat[data-wcat="outfits"]', act: true },
  { key: 'home', view: 'skin', target: '.navbtn[data-view="home"]', act: true },
  { key: 'profile', view: 'home', target: '#profile-select' },
  { key: 'play', view: 'home', target: '#btn-play', act: true, ready: () => playMode() === 'idle' },
];
const tour = { step: -1, act: false, clicked: false, timer: 0 };
const tourTarget = () => {
  const s = TOUR[tour.step];
  const el = s && s.target ? document.querySelector(s.target) : null;
  return el && el.offsetParent ? el : null;
};
function tourBuild() {
  if ($('tour')) return;
  const el = document.createElement('div');
  el.id = 'tour';
  el.className = 'tour';
  el.innerHTML = `<div class="tour-hole" id="tour-hole"></div>
    <div class="tour-tip" id="tour-tip">
      <div class="tour-top"><b id="tour-title"></b><span id="tour-count"></span></div>
      <p id="tour-text"></p>
      <p class="tour-do" id="tour-do"></p>
      <div class="tour-buttons">
        <button class="pv-btn" id="tour-skip"></button><span class="grow"></span>
        <button class="pv-btn" id="tour-back"></button><button class="pv-btn accent" id="tour-next"></button>
      </div>
    </div>`;
  document.body.appendChild(el);
  $('tour-skip').addEventListener('click', () => tourEnd());
  $('tour-back').addEventListener('click', () => tourGo(tour.step - 1));
  $('tour-next').addEventListener('click', () => tourNext());
  window.addEventListener('resize', () => tour.step >= 0 && tourPlace());
  // while something is to be clicked, only that thing (and the bubble, the window buttons, the update bar) can be clicked
  for (const type of ['pointerdown', 'mousedown', 'click', 'dblclick']) {
    window.addEventListener(type, (e) => {
      if (tour.step < 0 || !tour.act) return;
      const target = tourTarget();
      if (target && target.contains(e.target)) {
        if (type === 'click') tour.clicked = true;
        return;
      }
      if (e.target.closest && e.target.closest('#tour-tip, #btn-min, #btn-close, #update-bar')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  }
  document.addEventListener('keydown', (e) => {
    if (tour.step < 0) return;
    if (e.key === 'Escape') tourEnd();
    else if (e.key === 'ArrowLeft' && tour.step > 0) tourGo(tour.step - 1);
    else if ((e.key === 'ArrowRight' || e.key === 'Enter') && !tour.act) {
      e.preventDefault(); // (Enter on a focused button would count twice)
      tourNext();
    }
  });
}
function tourStart() {
  tourBuild();
  $('tour').hidden = false;
  clearInterval(tour.timer);
  tour.timer = setInterval(tourTick, 120);
  tourGo(0);
}
function tourNext() {
  if (tour.step >= TOUR.length - 1) tourEnd();
  else tourGo(tour.step + 1);
}
// keeps the light on its target (pages slide in, lists scroll) and moves on once the step is done
function tourTick() {
  if (tour.step < 0) return;
  const s = TOUR[tour.step];
  if (tour.act && tour.clicked) tourNext();
  else tourPlace();
}
function tourGo(i) {
  tour.step = Math.max(0, Math.min(TOUR.length - 1, i));
  const s = TOUR[tour.step];
  if (s.view && currentView !== s.view) showView(s.view);
  if (s.prepare) s.prepare();
  const last = tour.step === TOUR.length - 1;
  tour.clicked = false;
  tour.act = Boolean(s.act && (!s.ready || s.ready()));
  $('tour').classList.toggle('act', tour.act);
  $('tour-title').textContent = t(`tour.${s.key}.title`);
  $('tour-text').textContent = t(`tour.${s.key}.${s.act && !tour.act ? 'already' : 'text'}`);
  $('tour-do').hidden = !tour.act;
  $('tour-do').textContent = tour.act ? t(`tour.${s.key}.do`) : '';
  $('tour-count').textContent = `${tour.step + 1}/${TOUR.length}`;
  $('tour-back').textContent = t('tour.back');
  $('tour-back').hidden = tour.step === 0;
  $('tour-skip').textContent = t('tour.skip');
  $('tour-skip').hidden = last && !tour.act;
  $('tour-next').textContent = t(tour.step === 0 ? 'tour.start' : last ? 'tour.done' : 'tour.next');
  $('tour-next').hidden = tour.act;
  const target = tourTarget();
  if (target) target.scrollIntoView({ block: 'nearest' });
  // after the page has switched
  requestAnimationFrame(() => requestAnimationFrame(tourPlace));
}
function tourPlace() {
  if (tour.step < 0) return;
  const hole = $('tour-hole');
  const tip = $('tour-tip');
  const target = tourTarget();
  // measured inside the tutorial's own layer (the app frame can start lower than the window)
  const base = $('tour').getBoundingClientRect();
  const b = target ? target.getBoundingClientRect() : null;
  const r = b ? { left: b.left - base.left, right: b.right - base.left, top: b.top - base.top, bottom: b.bottom - base.top, width: b.width, height: b.height } : null;
  const W = base.width;
  const H = base.height;
  tip.classList.toggle('center', !r);
  if (!r) {
    hole.classList.add('none');
    tip.style.left = `${Math.round((W - tip.offsetWidth) / 2)}px`;
    tip.style.top = `${Math.round((H - tip.offsetHeight) / 2)}px`;
    return;
  }
  hole.classList.remove('none');
  const pad = 6;
  hole.style.left = `${r.left - pad}px`;
  hole.style.top = `${r.top - pad}px`;
  hole.style.width = `${r.width + pad * 2}px`;
  hole.style.height = `${r.height + pad * 2}px`;
  // the bubble beside the lit spot: to the right if it fits, else to the left, else above / below
  const tw = tip.offsetWidth;
  const th = tip.offsetHeight;
  let x = r.right + 18;
  let y = r.top + r.height / 2 - th / 2;
  if (x + tw > W - 10) x = r.left - tw - 18;
  if (x < 10) {
    x = Math.min(W - tw - 10, Math.max(10, r.left + r.width / 2 - tw / 2));
    y = r.bottom + 18 + th > H - 10 ? r.top - th - 18 : r.bottom + 18;
  }
  tip.style.left = `${Math.round(x)}px`;
  tip.style.top = `${Math.round(Math.max(40, Math.min(H - th - 10, y)))}px`;
}
function tourEnd() {
  tour.step = -1;
  tour.act = false;
  clearInterval(tour.timer);
  if ($('tour')) $('tour').hidden = true;
  if (currentView !== 'home') showView('home');
  if (!(state.settings && state.settings.tutorialDone)) api.setSettings({ tutorialDone: true }).then((s) => (state.settings = s));
}
// shown once, after the start screen, on the first start of the launcher
function tourWhenReady() {
  if (state.settings && state.settings.tutorialDone) return;
  const wait = setInterval(() => {
    if (document.getElementById('boot')) return;
    clearInterval(wait);
    setTimeout(() => {
      if (!(state.settings && state.settings.tutorialDone) && tour.step < 0) tourStart();
    }, 700);
  }, 300);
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
  $('opt-autoupdate').checked = state.settings.autoUpdate !== false;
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
$('opt-autoupdate').addEventListener('change', async (e) => {
  state.settings = await api.setSettings({ autoUpdate: e.target.checked });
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
$('btn-tour').addEventListener('click', () => tourStart());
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
  tourWhenReady();
  await loadProfiles();
  loadVersions();
  refreshRecorder();
  const res = await api.getAccount();
  await setProfile(res && res.profile ? res.profile : null);
  await syncBadgePlatform();
})();


// ================= Pomoc: Creo, tickets, staff panel, the bell =================
// Creo is an AI on the server (server/cosmetics-worker/src/creo.js); creo-script.js has the ready answers for when it is not available.
// In a ticket the staff have two rooms: orders to Creo (the player never sees them) and the conversation with the player.
const creoText = () => CREO[state.lang] || CREO.pl;
const hp = { tab: 'me', open: 'creo', log: [], opts: [], trail: [], mentionNames: [], mode: 'menu', topic: '', typing: false, started: false, me: null,
  tickets: [], staffTickets: [], staff: false, owner: false, staffMembers: [], thread: null, asStaff: false, last: { me: 'creo', staff: null }, staffTab: 'active', room: 'creo', ordering: '', orderAfter: 0, creoUntil: 0, listTimer: 0, threadTimer: 0 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hpErr = (r) => creoText().ui.error.replace('{error}', (r && r.error) || 'OFFLINE');
const topicName = (id) => (creoText().topics.find((x) => x[0] === id) || [])[1] || creoText().ui.topicNames[id] || id;
const hpTime = (ms) => new Date(ms).toLocaleString(state.lang === 'pl' ? 'pl-PL' : 'en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

// page: 'me' = Pomoc, 'staff' = Administracja
async function helpOpened(page) {
  if (hp.tab !== page) {
    hp.last[hp.tab] = hp.open; // each page keeps its own open conversation
    hp.tab = page;
    openHelpItem(hp.last[page]);
  }
  renderHelpList();
  renderHelpMain();
  clearInterval(hp.listTimer);
  hp.listTimer = setInterval(() => !$('view-help').hidden && loadHelpLists(), 15000);
  const first = !hp.started && page === 'me';
  if (first) hp.started = true;
  hp.me = await api.myCard().catch(() => null); // asked each time: the account may have changed
  loadHelpLists();
  if (first) {
    await creoMenu(true);
    // already blocked by a warning: say it at once and hide the field
    const st = await api.myStatus().catch(() => null);
    if (st && !st.error && st.blocked) {
      creoWarnLines(st);
      paintCreo();
    }
  }
  if (hp.open === 'creo') paintCreo();
}
// the "Administracja" tab shows only to the owner and the people added there
function showStaffTab(on) {
  hp.staff = Boolean(on);
  $('htab-staff').hidden = !hp.staff;
  if (!hp.staff && currentView === 'staff') showView('home');
}
async function loadHelpLists() {
  const r = await api.tickets();
  if (r && !r.error) {
    hp.tickets = r.tickets || [];
    hp.owner = Boolean(r.owner);
    showStaffTab(r.staff);
  }
  hp.signedOut = Boolean(r && r.error);
  hp.listErr = (r && r.error) || '';
  if (hp.staff) {
    const closed = hp.staffTab === 'closed';
    const s = await api.staffTickets({ closed });
    if (s && !s.error && closed === (hp.staffTab === 'closed')) hp.staffTickets = s.tickets || [];
    if ((hp.owner && hp.tab === 'staff') || !hp.mentionNames.length) {
      const m = await api.staffList();
      if (m && !m.error) {
        hp.staffMembers = m.staff || [];
        hp.mentionNames = [...new Set([m.ownerName, ...hp.staffMembers.map((x) => x.name)].filter(Boolean))];
      }
    }
  }
  renderHelpList();
}
function ticketRow(tk) {
  const ui = creoText().ui;
  const state2 = tk.status === 'claimed' && tk.claimedBy ? ui.claimedBy.replace('{name}', tk.claimedBy) : ui.status[tk.status] || tk.status;
  return `<div class="fr-row hp-row${hp.open === tk.id ? ' on' : ''}" data-ticket="${tk.id}">
    <span class="hp-st ${esc(tk.status)}"></span>
    <span class="fr-who"><b>#${tk.id} ${esc(topicName(tk.topic))}</b><small>${esc(state2)} · ${esc(censor(tk.preview || ''))}</small></span>
    ${tk.unread ? `<i class="fr-count">${tk.unread > 9 ? '9+' : tk.unread}</i>` : ''}
    ${tk.status === 'closed' ? `<button class="hp-hide" data-hide="${tk.id}" title="${esc(ui.hideOne)}">X</button>` : ''}
  </div>`;
}
// Administracja: one card per ticket (whose, what about, who runs it, the last message)
function staffCard(tk) {
  const ui = creoText().ui;
  const by = tk.status === 'claimed' && tk.claimedBy ? ui.claimedBy.replace('{name}', tk.claimedBy) : tk.status === 'open' ? ui.byCreo : ui.status.closed;
  return `<div class="hp-card ${esc(tk.status)}${hp.open === tk.id ? ' on' : ''}${tk.topic === 'warn' ? ' warn' : ''}" data-ticket="${tk.id}">
    <span class="fr-head"><canvas width="8" height="8" data-head="${esc(tk.name)}"></canvas></span>
    <div class="hp-card-main">
      <div class="hp-card-top"><b>${esc(tk.name)}</b>${tk.unread ? `<i class="fr-count">${tk.unread > 9 ? '9+' : tk.unread}</i>` : ''}<small>${esc(hpTime(tk.updated))}</small></div>
      <div class="hp-card-tags"><em>${esc(topicName(tk.topic))}</em><small>${esc(by)}</small></div>
      <p>${esc(censor(tk.preview || ''))}</p>
    </div>
  </div>`;
}
function renderHelpList() {
  const ui = creoText().ui;
  const box = $('hp-list');
  const tabs = $('hp-tabs');
  tabs.hidden = hp.tab !== 'staff';
  if (hp.tab === 'me') {
    box.innerHTML = `<div class="fr-row hp-row${hp.open === 'creo' ? ' on' : ''}" data-ticket="creo">
        <span class="hp-ava"><img src="img/logo/logo-46.png" alt=""></span>
        <span class="fr-who"><b>Creo <i class="hp-ai">AI</i></b><small>${esc(creoText().sub)}</small></span>
      </div>
      <h4 class="fr-sec hp-mine">${esc(ui.myTickets)}${hp.tickets.some((tk) => tk.status === 'closed') ? `<button class="fr-act" data-hide="0">${esc(ui.hideAll)}</button>` : ''}</h4>
      ${hp.signedOut ? `<p class="fr-empty${hp.me ? ' bad' : ''}">${esc(hp.me ? ui.error.replace('{error}', hp.listErr) : ui.signIn)}</p>` : hp.tickets.length ? hp.tickets.map((tk) => ticketRow(tk)).join('') : `<p class="fr-empty">${esc(ui.noTickets)}</p>`}`;
    return;
  }
  if (!hp.owner && hp.staffTab === 'people') hp.staffTab = 'active';
  tabs.innerHTML = [['active', ui.active], ['closed', ui.closed], ...(hp.owner ? [['people', ui.people]] : [])]
    .map(([id, name]) => `<button class="${hp.staffTab === id ? 'on' : ''}" data-hp="${id}">${esc(name)}</button>`).join('');
  if (hp.staffTab !== 'people') {
    box.innerHTML = hp.staffTickets.length ? hp.staffTickets.map(staffCard).join('') : `<p class="fr-empty">${esc(hp.staffTab === 'closed' ? ui.noClosed : ui.noActive)}</p>`;
    for (const c of box.querySelectorAll('[data-head]')) headOf(c.dataset.head, c);
    return;
  }
  // people (owner only); the list refreshes by itself: keep the nick being typed
  const old = $('hp-staff-nick');
  const typed = old ? [old.value, document.activeElement === old, $('hp-staff-msg').textContent, $('hp-staff-msg').className] : null;
  box.innerHTML = `<p class="hp-note">${esc(ui.peopleHint)}</p>
    <div class="fr-add"><input id="hp-staff-nick" maxlength="16" placeholder="${esc(ui.staffNick)}"><button class="pv-btn" id="hp-staff-add">${esc(ui.addStaff)}</button></div>
    <p class="fr-add-msg" id="hp-staff-msg"></p>
    ${hp.staffMembers.length ? hp.staffMembers.map((m) => `<div class="fr-row pending"><span class="fr-head"><canvas width="8" height="8" data-head="${esc(m.name)}"></canvas></span><span class="fr-who"><b>${esc(m.name)}</b></span><span class="fr-acts"><button class="fr-act bad" data-unstaff="${esc(m.uuid)}">${esc(ui.remove)}</button></span></div>`).join('') : `<p class="fr-empty">${esc(ui.noPeople)}</p>`}`;
  for (const c of box.querySelectorAll('[data-head]')) headOf(c.dataset.head, c);
  if (typed) {
    $('hp-staff-nick').value = typed[0];
    if (typed[1]) $('hp-staff-nick').focus();
    $('hp-staff-msg').textContent = typed[2];
    $('hp-staff-msg').className = typed[3];
  }
}
$('hp-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-hp]');
  if (!b || hp.staffTab === b.dataset.hp) return;
  hp.staffTab = b.dataset.hp;
  hp.staffTickets = [];
  renderHelpList();
  loadHelpLists();
});
// removes closed tickets from the player's own list (0 = all of them)
async function hideTickets(id) {
  const r = await api.hideTickets({ id });
  if (!r || r.error) return;
  const gone = (tk) => tk.status === 'closed' && (!id || tk.id === id);
  const openGone = hp.tickets.some((tk) => gone(tk) && tk.id === hp.open);
  hp.tickets = hp.tickets.filter((tk) => !gone(tk));
  if (openGone && hp.tab === 'me') openHelpItem('creo');
  else renderHelpList();
}
$('hp-list').addEventListener('click', async (e) => {
  const hide = e.target.closest('[data-hide]');
  if (hide) {
    hide.disabled = true;
    return hideTickets(Number(hide.dataset.hide));
  }
  const row = e.target.closest('[data-ticket]');
  if (row) return openHelpItem(row.dataset.ticket === 'creo' ? 'creo' : Number(row.dataset.ticket));
  const un = e.target.closest('[data-unstaff]');
  if (un) {
    await api.staffChange({ remove: un.dataset.unstaff });
    return loadHelpLists();
  }
  if (e.target.id === 'hp-staff-add') {
    const r = await api.staffChange({ name: $('hp-staff-nick').value.trim() });
    say($('hp-staff-msg'), r && r.ok ? `+ ${r.name}` : hpErr(r), !(r && r.ok));
    if (r && r.ok) {
      $('hp-staff-nick').value = '';
      loadHelpLists();
    }
  }
});
function openHelpItem(id) {
  hp.open = id;
  hp.thread = null;
  hp.asStaff = hp.tab === 'staff';
  hp.sig = ''; // draw it even when it looks the same as before
  hp.room = '';
  hp.ordering = '';
  hp.creoUntil = 0;
  clearInterval(hp.threadTimer);
  if (id && id !== 'creo') {
    loadThread();
    hp.threadTimer = setInterval(() => !$('view-help').hidden && hp.open === id && loadThread(), 5000);
  }
  renderHelpList();
  renderHelpMain();
}
async function loadThread() {
  const id = hp.open;
  const asStaff = hp.asStaff;
  if (!id || id === 'creo') return;
  const r = await api.ticket({ id, as: asStaff ? 'staff' : '' });
  if (hp.open !== id || hp.asStaff !== asStaff) return;
  if (r && !r.error) {
    hp.thread = r;
    if (r.block) hp.block = r.block.blocked ? { banned: r.block.banned, until: r.block.blockedUntil, auto: r.block.auto } : null; // a punishment shows within seconds
    // the private room opens first; a ticket you already took over opens on the conversation
    if (!hp.room) hp.room = r.ticket.status === 'claimed' ? 'player' : 'creo';
    if (threadSig() !== hp.sig) renderHelpMain();
    // reading cleared the unread mark on the server
    for (const list of [hp.tickets, hp.staffTickets]) for (const tk of list) if (tk.id === id) tk.unread = 0;
  } else {
    hp.thread = { error: r && r.error };
    if (r && r.error === 'BANNED') checkBan();
  }
}

// ----- the main pane: Creo's chat or a ticket -----
function renderHelpMain() {
  const main = $('hp-main');
  const ui = creoText().ui;
  if (!hp.open) {
    main.innerHTML = `<div class="fr-blank"><p>${esc(ui.pickTicket)}</p></div>`;
    return;
  }
  if (hp.open === 'creo') {
    main.innerHTML = `<div class="fr-chat-head">
        <span class="hp-ava big"><img src="img/logo/logo-46.png" alt=""></span>
        <span class="fr-who"><b>Creo <i class="hp-ai">AI</i></b><small>*${esc(creoText().sub)}</small></span>
        <span class="grow"></span>
        <button class="pv-btn" id="hp-restart">${esc(ui.newChat)}</button>
      </div>
      <div class="fr-msgs" id="hp-msgs"></div>
      <div class="hp-opts" id="hp-opts"></div>
      <form class="fr-send" id="hp-send"><input id="hp-input" maxlength="1500" autocomplete="off"><button class="pv-btn" type="submit">${esc(ui.send)}</button></form>`;
    paintCreo();
    return;
  }
  const th = hp.thread;
  if (!th || th.error || !th.ticket) {
    main.innerHTML = `<div class="fr-blank"><p${th && th.error ? ' class="bad"' : ''}>${th && th.error ? esc(hpErr(th)) : '...'}</p></div>`;
    return;
  }
  const tk = th.ticket;
  const myUuid = hp.me && hp.me.uuid;
  const staffMode = th.staff && (hp.asStaff || tk.uuid !== myUuid);
  const mine = !staffMode;
  const taken = tk.status === 'claimed' && tk.claimedUuid === myUuid;
  const room = staffMode ? hp.room || 'creo' : 'player';
  const canWrite = room === 'creo' ? !hp.ordering && (tk.status !== 'claimed' || taken || th.owner) : staffMode ? taken : tk.status !== 'closed' && (th.staff || !creoSilenced(tk));
  // the list refreshes by itself: keep what is being typed
  const old = $('hp-input');
  const draft = old && old.dataset.for === `${tk.id}:${room}` ? { v: old.value, focus: document.activeElement === old, at: old.selectionStart } : null;
  hp.sig = threadSig();
  const btns = [];
  if (staffMode && tk.status !== 'closed' && taken) btns.push(`<button class="pv-btn" data-tact="release">${esc(ui.release)}</button>`);
  if (staffMode && tk.status !== 'closed' && !taken) btns.push(`<button class="pv-btn" data-tact="claim">${esc(ui.claim)}</button>`);
  if (tk.status !== 'closed') btns.push(`<button class="pv-btn danger" data-tact="close">${esc(ui.close)}</button>`);
  else if (!staffMode) btns.push(`<button class="pv-btn" data-hidethis="${tk.id}">${esc(ui.hideOne)}</button>`);
  else btns.push(`<button class="pv-btn" data-tact="reopen">${esc(ui.reopen)}</button>`);
  const myName = String((hp.me && hp.me.name) || '').toLowerCase();
  const withAt = (text) => esc(censor(text)).replace(/@([A-Za-z0-9_]{3,16})/g, (all, n) => `<em class="hp-at${n.toLowerCase() === myName ? ' me' : ''}">@${n}</em>`);
  const isMe = (m) => m.mine && Boolean(m.staff) === staffMode; // the owner's own ticket has both sides under one account
  const talkHtml = () => th.messages.map((m) => m.system
    ? `<div class="fr-day${m.tone ? ` ${esc(m.tone)}` : ''}">${esc(m.body)}</div>`
    : m.creo
      ? `<div class="fr-msg creo"><span><b class="hp-creo">Creo · ${esc(creoText().sub)}</b>${withAt(m.body)}</span><small>${esc(hpTime(m.at))}</small></div>`
      : `<div class="fr-msg${isMe(m) ? ' mine' : ''}${m.staff ? ' staff' : ''}"><span>${m.staff && !isMe(m) ? `<b class="hp-staff">${esc(m.name)} · ${esc(ui.staffBadge)}</b>` : ''}${!m.staff && !isMe(m) ? `<b class="hp-player">${esc(m.name)}</b>` : ''}${withAt(m.body)}</span><small>${esc(hpTime(m.at))}</small></div>`).join('')
    + (creoAnswering() ? creoTypingHtml() : '');
  const msgs = room === 'creo' ? ordersHtml(th, withAt) : talkHtml();
  const state2 = tk.status === 'claimed' && tk.claimedBy ? ui.claimedBy.replace('{name}', tk.claimedBy) : ui.status[tk.status];
  main.innerHTML = `<div class="fr-chat-head">
      ${staffMode ? `<span class="fr-head big"><canvas width="8" height="8" id="hp-head"></canvas></span>
      <span class="fr-who"><b>${esc(tk.name)}</b><small>#${tk.id} · ${esc(topicName(tk.topic))} · ${esc(tk.status === 'open' ? ui.byCreo : state2)}</small></span>`
    : `<span class="hp-st ${esc(tk.status)}"></span>
      <span class="fr-who"><b>#${tk.id} · ${esc(topicName(tk.topic))}</b><small>${esc(state2)}</small></span>`}
      <span class="grow"></span>${btns.join('')}
    </div>
    ${staffMode ? `<div class="hp-rooms"><button class="${room === 'creo' ? 'on' : ''}" data-room="creo">${esc(ui.roomCreo)}</button><button class="${room === 'player' ? 'on' : ''}" data-room="player">${esc(ui.roomPlayer)}</button></div>` : ''}
    ${room === 'player' && staffMode ? `<div class="hp-warnbar" id="hp-warnbar" data-uuid="${esc(tk.uuid)}"></div>` : ''}
    <div class="fr-msgs" id="hp-msgs">${msgs}${mine && !th.staff && creoSilenced(tk) ? `<div class="fr-msg warn"><span>${esc(hp.block.banned ? ui.bannedText : ui.blockedLine.replace('{until}', hpTime(hp.block.until)))}</span></div>` : ''}</div>
    <div class="hp-at-pick" id="hp-at-pick" hidden></div>
    <form class="fr-send" id="hp-send" ${mine && !th.staff && creoSilenced(tk) ? 'hidden' : ''}><input id="hp-input" data-for="${tk.id}:${room}" maxlength="${room === 'creo' ? 1000 : 1500}" autocomplete="off" ${canWrite ? '' : 'disabled'} placeholder="${esc(room === 'creo' ? (canWrite || hp.ordering ? ui.orderHint : ui.orderClaimed) : canWrite ? ui.reply : tk.status === 'closed' ? ui.closedInfo : ui.claimFirst)}"><button class="pv-btn" type="submit" ${canWrite ? '' : 'disabled'}>${esc(ui.send)}</button></form>`;
  const box = $('hp-msgs');
  box.scrollTop = box.scrollHeight;
  if (staffMode) headOf(tk.name, $('hp-head'));
  if (draft) {
    const input = $('hp-input');
    input.value = draft.v;
    if (draft.focus && !input.disabled) {
      input.focus();
      input.setSelectionRange(draft.at, draft.at);
    }
  }
  if (staffMode && room === 'player') loadWarnbar(tk.uuid);
}
const creoTypingHtml = () => `<div class="fr-msg creo typing"><span>${esc(creoText().ui.typing)}<i></i><i></i><i></i></span></div>`;
// the player just wrote and Creo is thinking about the answer
function creoAnswering() {
  const talk = ((hp.thread && hp.thread.messages) || []).filter((m) => !m.system);
  const last = talk[talk.length - 1];
  return !hp.asStaff && Date.now() < hp.creoUntil && Boolean(last && last.mine && !last.staff);
}
// what the open ticket looks like: drawn again only when this changes
function threadSig() {
  const th = hp.thread;
  if (!th || !th.ticket) return '';
  return JSON.stringify([th.ticket.id, th.ticket.status, th.ticket.claimedUuid, th.messages.length, hp.room, hp.ordering, creoAnswering(), hp.block && [hp.block.banned, hp.block.until], (th.orders || []).map((o) => [o.id, o.state, o.body.length])]);
}
// the private room: Creo's reports and questions, the staff's orders, and what Creo did
function ordersHtml(th, withAt) {
  const ui = creoText().ui;
  const list = th.orders || [];
  const bubble = (cls, label, o, extra = '') => `<div class="fr-msg ${cls}"><span>${label}${withAt(o.body)}${extra}</span>${o.at ? `<small>${esc(hpTime(o.at))}</small>` : ''}</div>`;
  const creoLabel = (text) => `<b class="hp-creo">${esc(text)}</b>`;
  const html = list.map((o) => {
    if (o.kind === 'done') return `<div class="fr-day">${esc(o.body)}</div>`;
    if (o.kind === 'player') return bubble('', `<b class="hp-player">${esc(ui.wrote.replace('{name}', o.name))}</b>`, o);
    if (o.kind === 'sent') return bubble('creo sent', creoLabel(ui.creoSent), o);
    if (o.kind === 'staff') return bubble(o.mine ? 'mine' : 'staff', o.mine ? '' : `<b class="hp-staff">${esc(o.name)}</b>`, o);
    if (o.kind === 'action') {
      return bubble('creo ask', creoLabel('Creo'), o, o.state === 'pending'
        ? `<em class="hp-confirm"><button class="fr-act bad" data-confirm="${o.id}" data-ok="1">${esc(ui.confirm)}</button><button class="fr-act" data-confirm="${o.id}">${esc(ui.cancel)}</button></em>`
        : `<em class="hp-confirm">${esc(o.state === 'done' ? ui.confirmed : ui.cancelled)}</em>`);
    }
    return bubble('creo', creoLabel(o.kind === 'brief' ? ui.creoReport : 'Creo'), o);
  }).join('');
  // your order shows at once, before the server has it
  const waiting = hp.ordering && !list.some((o) => o.id > hp.orderAfter && o.kind === 'staff' && o.mine);
  return html + (waiting ? bubble('mine', '', { body: hp.ordering }) : '') + (hp.ordering ? creoTypingHtml() : '');
}
async function sendOrder(text) {
  const id = hp.open;
  const list = (hp.thread && hp.thread.orders) || [];
  hp.orderAfter = list.length ? list[list.length - 1].id : 0;
  hp.ordering = text;
  $('hp-input').value = '';
  renderHelpMain();
  const r = await api.ticketAction({ id, action: 'order', body: text });
  if (hp.open !== id) return;
  hp.ordering = '';
  await loadThread();
  renderHelpMain();
  const input = $('hp-input');
  if (r && r.error) {
    input.value = text;
    input.classList.add('bad');
    input.placeholder = hpErr(r);
  }
  if (!input.disabled) input.focus();
  loadHelpLists();
}
// staff: the player's warnings, a reason field with "Ostrzez", and "Cofnij" on each warning
async function loadWarnbar(uuid) {
  const bar = $('hp-warnbar');
  if (!bar) return;
  const ui = creoText().ui;
  const r = await api.playerWarnings({ uuid });
  if (!$('hp-warnbar') || bar.dataset.uuid !== uuid) return;
  const list = (r && r.warnings) || [];
  bar.innerHTML = `<div class="hp-warnrow"><b class="${r && r.level ? 'bad' : ''}">${esc(ui.warnsOf.replace('{n}', (r && r.level) || 0))}</b>
      <input id="hp-warn-reason" maxlength="120" placeholder="${esc(ui.warnReason)}"><button class="fr-act bad" data-warn="${esc(uuid)}">${esc(ui.warnBtn)}</button></div>
    ${list.filter((w) => !w.revoked).map((w) => `<div class="hp-warnitem"><span>${w.level}/6 · ${esc(w.reason)} · ${esc(w.by)} · ${esc(hpTime(w.created))}</span><button class="fr-act" data-unwarn="${w.id}">${esc(ui.revoke)}</button></div>`).join('')}`;
}
$('hp-main').addEventListener('click', async (e) => {
  const wb = e.target.closest('[data-warn]');
  if (wb) {
    const reason = $('hp-warn-reason').value.trim();
    if (reason.length < 3) return $('hp-warn-reason').focus();
    wb.disabled = true;
    const r = await api.giveWarning({ uuid: wb.dataset.warn, reason });
    if (r && r.error) wb.textContent = hpErr(r);
    return loadWarnbar(wb.dataset.warn);
  }
  const uw = e.target.closest('[data-unwarn]');
  if (uw && !uw.dataset.sure) { // the first click only asks: one careless click used to unban
    uw.dataset.sure = '1';
    uw.textContent = creoText().ui.sure;
    uw.classList.add('bad');
    setTimeout(() => {
      if (!uw.isConnected) return;
      delete uw.dataset.sure;
      uw.classList.remove('bad');
      uw.textContent = creoText().ui.revoke;
    }, 4000);
    return;
  }
  if (uw) {
    uw.disabled = true;
    await api.revokeWarning({ id: Number(uw.dataset.unwarn) });
    return loadWarnbar($('hp-warnbar').dataset.uuid);
  }
});
$('hp-main').addEventListener('click', async (e) => {
  if (e.target.id === 'hp-restart') {
    hp.log = [];
    hp.mode = 'menu';
    return creoMenu(true);
  }
  const opt = e.target.closest('[data-opt]');
  if (opt && !hp.typing) return creoPick(Number(opt.dataset.opt));
  const hideThis = e.target.closest('[data-hidethis]');
  if (hideThis) return hideTickets(Number(hideThis.dataset.hidethis));
  const roomBtn = e.target.closest('[data-room]');
  if (roomBtn) {
    hp.room = roomBtn.dataset.room;
    return renderHelpMain();
  }
  const conf = e.target.closest('[data-confirm]');
  if (conf && hp.thread) {
    for (const b of conf.parentElement.querySelectorAll('button')) b.disabled = true;
    const r = await api.ticketAction({ id: hp.thread.ticket.id, action: 'confirm', order: Number(conf.dataset.confirm), ok: Boolean(conf.dataset.ok) });
    if (r && r.error) conf.textContent = hpErr(r);
    return loadThread();
  }
  const act = e.target.closest('[data-tact]');
  if (act && hp.thread) {
    act.disabled = true;
    const r = await api.ticketAction({ id: hp.thread.ticket.id, action: act.dataset.tact });
    if (r && r.error) act.textContent = hpErr(r);
    else if (act.dataset.tact === 'claim') hp.room = 'player';
    else if (act.dataset.tact === 'release') hp.room = 'creo';
    await loadThread();
    renderHelpMain();
    loadHelpLists();
  }
});
$('hp-main').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('hp-input');
  const text = input.value.trim();
  if (!text) return;
  if (hp.open === 'creo') {
    if (hp.typing) return;
    input.value = '';
    return creoTyped(text);
  }
  if (hp.asStaff && hp.room === 'creo') return sendOrder(text);
  input.disabled = true;
  const r = await api.ticketAction({ id: hp.thread.ticket.id, action: 'messages', body: text, as: hp.asStaff ? 'staff' : '' });
  input.disabled = false;
  if (r && r.error) {
    if (r.error === 'BLOCKED' || r.error === 'BANNED') {
      hp.block = { banned: r.error === 'BANNED' || Boolean(r.banned), until: r.blockedUntil || 0 };
      return renderHelpMain();
    }
    input.classList.add('bad');
    input.placeholder = hpErr(r);
    return;
  }
  input.value = '';
  if (r && r.creo) { // Creo answers in a few seconds: look for it sooner than the usual refresh
    hp.creoUntil = Date.now() + 25000;
    for (const s of [3, 7, 9, 12, 26]) setTimeout(() => hp.open !== 'creo' && loadThread(), s * 1000);
  }
  await loadThread();
  renderHelpMain();
  $('hp-input').focus();
});

// ----- Creo's conversation -----
function paintCreo() {
  const box = $('hp-msgs');
  if (!box || hp.open !== 'creo') return;
  const ui = creoText().ui;
  box.innerHTML = hp.log.map((m) => `<div class="fr-msg${m.me ? ' mine' : m.warn ? ' warn' : ' creo'}"><span>${esc(m.me ? censor(m.text) : m.text)}</span></div>`).join('') +
    (hp.typing ? `<div class="fr-msg creo typing"><span>${esc(ui.typing)}<i></i><i></i><i></i></span></div>` : '');
  box.scrollTop = box.scrollHeight;
  const blocked = creoBlocked();
  $('hp-opts').innerHTML = hp.typing || blocked ? '' : hp.opts.map((o, i) => `<button class="fr-act" data-opt="${i}">${esc(o[0])}</button>`).join('');
  $('hp-send').hidden = blocked;
  const input = $('hp-input');
  input.placeholder = hp.mode === 'details' ? ui.placeholderDetails : ui.placeholder;
}
// Creo "types" for a moment before each bubble: longer for the first one and for long answers.
async function creoSay(lines, opts) {
  hp.opts = [];
  for (let i = 0; i < lines.length; i++) {
    hp.typing = true;
    paintCreo();
    const len = lines[i].length;
    const wait = i === 0 ? Math.min(6500, 2600 + len * 22) : Math.min(5000, 1600 + len * 18);
    await sleep(wait + Math.random() * 900);
    hp.typing = false;
    hp.log.push({ me: false, text: lines[i] });
    paintCreo();
  }
  hp.opts = opts || [];
  paintCreo();
}
function creoMenu(first) {
  const c = creoText();
  hp.mode = 'menu';
  const name = first && hp.me && hp.me.name ? ` ${hp.me.name}` : '';
  const lines = first ? c.hello.map((l) => l.replace('{name}', name)) : c.menuAgain;
  return creoSay(lines, []);
}
// "zamknij ticket" in the chat with Creo: closes the open ticket (asks which when there are more), or ends the chat
const creoWantsClose = (text) => /(^|(?<!nie) )(zamknij(cie)?|zakoncz|skoncz|close|end) (\S+ ){0,2}(tic?k\S*|zglosz\S*|rozmow\S*|spraw\S*|czat\S*|chat)( |$)/.test(creoNorm(text));
// ask: the player did not say it outright (the AI guessed), so never close an open ticket without a click
async function creoCloseTicket(ids, ask) {
  const c = creoText();
  hp.mode = 'menu';
  if (!ids) {
    hp.typing = true;
    hp.opts = [];
    paintCreo();
    const r = await api.tickets().catch(() => null);
    hp.typing = false;
    if (r && !r.error) hp.tickets = r.tickets || [];
    const open = hp.tickets.filter((tk) => tk.status !== 'closed');
    if (open.length > 1 || (ask && open.length)) return creoSay(open.length > 1 ? c.closeWhich : c.closeSure, [...open.slice(0, 5).map((tk) => [`#${tk.id} ${topicName(tk.topic)}`, `close:${tk.id}`]), ...(open.length > 1 ? [[c.ui.closeAll, `close:${open.map((tk) => tk.id).join(',')}`]] : []), [c.ui.back, 'menu']]);
    if (!open.length) return creoSay(c.closeNone, [[c.ui.newChat, 'restart']]);
    ids = [open[0].id];
  }
  const done = [];
  for (const id of ids) {
    const r = await api.ticketAction({ id, action: 'close' }).catch(() => null);
    if (r && r.ok) done.push(`#${id}`);
  }
  loadHelpLists();
  return creoSay(done.length ? c.closeDone.map((l) => l.replace('{id}', done.join(', '))) : c.closeFail, [[c.ui.newChat, 'restart']]);
}
function creoGo(next) {
  const c = creoText();
  if (next === 'restart') {
    hp.log = [];
    hp.trail = [];
    return creoMenu(true);
  }
  if (next.startsWith('close:')) return creoCloseTicket(next.slice(6).split(',').map(Number));
  if (next === 'menu') return creoMenu(false);
  if (next.startsWith('open:')) return openHelpItem(Number(next.slice(5)));
  if (next === 'solved') return creoSay(c.solved, []).then(() => creoMenu(false));
  if (next.startsWith('view:')) {
    showView(next.slice(5));
    return;
  }
  if (next.startsWith('ticket:')) {
    if (!hp.me) return creoSay(c.needLogin, [[c.ui.back, 'menu']]); // say it before the player writes everything down
    hp.mode = 'details';
    hp.topic = next.slice(7);
    return creoSay(c.askDetails, [[creoText().ui.back, 'menu']]);
  }
  const node = c.nodes[next];
  if (!node) return creoMenu(false);
  hp.mode = 'menu';
  return creoSay(node.say, node.opts);
}
function creoPick(i) {
  const o = hp.opts[i];
  if (!o) return;
  if (!o[1].startsWith('view:')) hp.log.push({ me: true, text: o[0] });
  if (o[1] === 'menu' || o[1] === 'solved') hp.trail = [];
  else if (!o[1].startsWith('view:') && !o[1].startsWith('open:')) hp.trail.push(o[0]);
  creoGo(o[1]);
}
// ----- reading what the player typed (no AI: word matching with typos allowed, all on this computer) -----
const creoNorm = (text) => String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l')
  .replace(/[^a-z0-9@ ]+/g, ' ').replace(/(.)\1{2,}/g, '$1$1').replace(/\s+/g, ' ').trim();
function creoClose(a, b) { // at most one letter wrong, missing or extra
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, miss = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++miss > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return miss + (a.length - i) + (b.length - j) <= 1;
}
function creoHas(words, low, stem) {
  if (stem.includes(' ')) return (' ' + low + ' ').includes(' ' + stem);
  return words.some((w) => w.startsWith(stem) || (stem.length >= 5 && w.length >= 4 && creoClose(w.slice(0, stem.length), stem)));
}
function creoUnderstand(text) {
  const c = creoText();
  const low = creoNorm(text);
  const words = low.split(' ').filter(Boolean);
  const scores = Object.entries(c.match).map(([topic, stems]) => [topic, stems.filter((st) => creoHas(words, low, st)).length]).filter((x) => x[1] > 0)
    .sort((x, y) => y[1] - x[1]);
  const talk = c.talk.find(([stems]) => stems.some((st) => creoHas(words, low, st) && (st.includes(' ') || words.length <= 4)));
  return { low, words, scores, talk };
}
const creoGuard = { times: [], swears: 0, pausedUntil: 0, last: '' };
// blocked in a ticket too, unless Creo gave the punishment by itself and a staff member took the ticket over
const creoSilenced = (tk) => creoBlocked() && !(hp.block.auto && tk.status === 'claimed');
// a warning, in red: what for, and until when Creo and tickets are blocked
function creoBlocked() {
  return Boolean(hp.block && (hp.block.banned || hp.block.until > Date.now()));
}
function creoWarnLines(w) {
  const ui = creoText().ui;
  hp.opts = [];
  const until = w.blockedUntil || w.until || 0;
  hp.block = { banned: Boolean(w.banned || w.error === 'BANNED'), until };
  hp.mode = 'menu';
  clearTimeout(hp.unblockTimer);
  if (until > Date.now() && until - Date.now() < 2e9) hp.unblockTimer = setTimeout(() => { if (hp.open === 'creo') paintCreo(); else renderHelpMain(); }, until - Date.now() + 500);
  if (w.banned || w.error === 'BANNED') {
    hp.log.push({ me: false, warn: true, text: `${ui.bannedText}${w.reason ? ' ' + ui.bannedReason.replace('{reason}', w.reason) : ''}` });
    checkBan();
    return;
  }
  const lines = [];
  if (w.level) lines.push(ui.warnLine.replace('{level}', w.level).replace('{reason}', w.reason || '?'));
  if (w.blockedUntil || w.until) lines.push(ui.blockedLine.replace('{until}', hpTime(w.blockedUntil || w.until)));
  hp.log.push({ me: false, warn: true, text: lines.join(' ') });
}
const PL_ASCII = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z', Ą: 'A', Ć: 'C', Ę: 'E', Ł: 'L', Ń: 'N', Ó: 'O', Ś: 'S', Ź: 'Z', Ż: 'Z' };
async function creoAI(topic) {
  const c = creoText();
  hp.opts = [];
  hp.typing = true;
  paintCreo();
  const history = hp.log.slice(-12).map((m) => ({ me: m.me, text: m.text }));
  const [r] = await Promise.all([api.creoAsk({ history, lang: state.lang === 'en' ? 'en' : 'pl' }).catch(() => null), sleep(2200 + Math.random() * 1200)]);
  hp.typing = false;
  if (r && (r.blocked || r.error === 'BANNED')) {
    creoWarnLines(r);
    paintCreo();
    return true;
  }
  if (!r || r.error || r.fallback || !r.reply) {
    paintCreo();
    return false;
  }
  const text = r.reply.replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, (ch) => PL_ASCII[ch]);
  hp.log.push({ me: false, text });
  if (r.warned) {
    creoWarnLines(r.warned);
    paintCreo();
    return true;
  }
  if (r.close) {
    paintCreo();
    creoCloseTicket(null, true);
    return true;
  }
  hp.trail = [hp.log.filter((m) => m.me).slice(-5).map((m) => m.text.slice(0, 110)).join(' / ')]; // Creo sums it up for the staff
  const tk = `ticket:${r.ticket && r.topic ? r.topic : topic}`;
  hp.opts = r.ticket ? [[c.ui.ticketBtn, tk]] : [[c.ui.helped, 'solved'], [c.ui.stillBad, tk]];
  paintCreo();
  return true;
}
async function creoTyped(text) {
  const c = creoText();
  hp.log.push({ me: true, text });
  if (!hp.me) hp.me = await api.myCard().catch(() => null);
  const now = Date.now();
  // weird behaviour: a pause after insults, too many messages, the same message again and again
  if (now < creoGuard.pausedUntil) return creoSay(c.swearStop, []);
  creoGuard.times = creoGuard.times.filter((x) => now - x < 20000).concat(now);
  const same = creoNorm(text) === creoGuard.last;
  creoGuard.last = creoNorm(text);
  if (creoGuard.times.length > 8 || (same && creoGuard.times.length > 2)) return creoSay(c.spam, hp.opts);
  if (/(haslo|password|passwd)\s*[:=-]|\bmoje haslo|\bmy password/i.test(creoNorm(text).replace(/ ([:=-])/g, '$1')) || /(haslo|password)\s*[:=]/i.test(text)) {
    hp.log[hp.log.length - 1].text = '***';
    return creoSay(c.secret, hp.mode === 'details' ? [[c.ui.back, 'menu']] : []);
  }
  if (hasBadWords(text)) {
    creoGuard.swears++;
    if (creoGuard.swears >= 3) {
      creoGuard.swears = 0;
      creoGuard.pausedUntil = now + 60000;
      return creoSay(c.swearStop, []);
    }
    return creoSay(hp.mode === 'details' ? c.noSwearTicket : c.swear, hp.mode === 'details' ? [[c.ui.back, 'menu']] : []);
  }
  const u = creoUnderstand(text);
  const letters = u.low.replace(/[^a-z]/g, '');
  const gibberish = !letters.length || (letters.length > 5 && !/[aeiouy]/.test(letters)) || (letters.length > 3 && new Set(letters).size <= 2);
  if (creoWantsClose(text)) return creoCloseTicket();
  if (hp.mode === 'details') {
    if (gibberish || letters.length < 12) return creoSay(c.tooShort, [[c.ui.back, 'menu']]);
    return creoSendTicket(text);
  }
  const all = [[c.ui.contactStaff, 'ticket:other']];
  if (!u.low) return creoSay(c.gibberish, []); // only signs, no letters: everything else goes to the AI
  // Creo AI works out the topic and answers; without sign-in, over the free daily limit or on an error the ready answers below take over
  if (await creoAI(u.scores[0] ? u.scores[0][0] : 'other')) return;
  const best = u.scores[0];
  if (best) {
    hp.trail = [text.slice(0, 60)];
    const second = u.scores[1];
    if (second && second[1] === best[1]) {
      const name = (id) => topicName(id);
      return creoSay([c.which[0].replace('{a}', name(best[0])).replace('{b}', name(second[0]))], [[name(best[0]), best[0]], [name(second[0]), second[0]]]);
    }
    return creoGo(best[0]);
  }
  if (u.talk) return creoSay(u.talk[1], all);
  hp.opts = [];
  return creoSay(hp.me ? c.unknown : [c.unknown[0], ...c.aiLogin], hp.me ? all : []);
}
async function creoSendTicket(text) {
  const c = creoText();
  hp.opts = [];
  hp.typing = true;
  paintCreo();
  const [r] = await Promise.all([api.createTicket({ topic: hp.topic === 'report' ? 'other' : hp.topic, body: text, trail: hp.trail.slice(-6).join(' > ') }), sleep(2500)]);
  hp.typing = false;
  if (r && r.ok) {
    hp.mode = 'menu';
    hp.trail = [];
    loadHelpLists();
    await creoSay(c.sent.map((l) => l.replace('{id}', r.id)), [[`#${r.id}`, `open:${r.id}`], [c.ui.back, 'menu']]);
    return;
  }
  const err = (r && r.error) || 'OFFLINE';
  if (err === 'BLOCKED' || err === 'BANNED') {
    hp.mode = 'menu';
    creoWarnLines(r);
    paintCreo();
    return;
  }
  const login = ['NOT_LOGGED_IN', 'UNAUTHORIZED', 'JOIN_FAILED', 'LOGIN_FAILED'].includes(err);
  const busy = err === 'TOO_MANY' || err === 'SLOW_DOWN';
  hp.mode = login || busy ? 'menu' : 'details'; // after a network error the next message tries again
  const lines = busy ? c.tooMany : login ? c.needLogin : c.sendFail.map((l) => l.replace('{error}', err));
  return creoSay(lines, [[c.ui.back, 'menu']]);
}

// ----- the bell (Powiadomienia) -----
const bell = { items: [], unread: 0 };
async function pollBell() {
  const r = await api.notifications().catch(() => null);
  if (r && r.error === 'BANNED') return checkBan(); // banned a moment ago: cover the launcher now
  if (!r || r.error) return;
  const before = bell.unread;
  hp.owner = Boolean(r.owner);
  if (Boolean(r.staff) !== hp.staff) showStaffTab(r.staff); // just added to the staff, or removed
  bell.items = r.items || [];
  bell.unread = r.unread || 0;
  const c = $('bell-count');
  c.hidden = !bell.unread;
  c.textContent = bell.unread > 9 ? '9+' : String(bell.unread);
  if (bell.unread > before && !$('view-help').hidden) loadHelpLists();
  // a new punishment: Creo's chat closes at once too
  if (!hp.block && bell.items.some((n) => n.kind === 'warn' && !n.read && Date.now() - n.created < 120000)) {
    const st = await api.myStatus().catch(() => null);
    if (st && !st.error && st.blocked) {
      hp.block = { banned: st.banned, until: st.blockedUntil, auto: st.auto };
      if (!$('view-help').hidden) renderHelpMain();
    }
  }
  // the staff took a warning back: Creo and tickets open again at once
  if (hp.block && bell.items.some((n) => n.kind === 'warn_revoked' && !n.read)) {
    const st = await api.myStatus().catch(() => null);
    if (st && !st.error && !st.blocked) {
      hp.block = null;
      if (!$('view-help').hidden) renderHelpMain();
    }
  }
  if (!$('bell-panel').hidden) paintBell();
}
function paintBell() {
  const ui = creoText().ui;
  $('bell-panel').innerHTML = `<h4>${esc(ui.notifications)}</h4>` + (bell.items.length
    ? bell.items.map((n) => `<button class="bell-item${n.read ? '' : ' new'}${n.kind === 'mention' ? ' at' : ''}${n.kind === 'warn' ? ' warn' : ''}" data-bell-ticket="${n.ticket || ''}" data-kind="${esc(n.kind)}"><b>${esc(n.title)}</b>${n.body ? `<small>${esc(n.body)}</small>` : ''}<em>${esc(hpTime(n.created))}</em></button>`).join('')
    : `<p class="fr-empty">${esc(ui.noNotifications)}</p>`);
}
$('btn-bell').title = creoText().ui.notifications;
$('btn-bell').addEventListener('click', async (e) => {
  e.stopPropagation();
  const panel = $('bell-panel');
  panel.hidden = !panel.hidden;
  if (panel.hidden) return;
  paintBell();
  await pollBell();
  if (bell.unread) {
    await api.notificationsRead();
    bell.unread = 0;
    $('bell-count').hidden = true;
  }
});
$('bell-panel').addEventListener('click', (e) => {
  e.stopPropagation();
  const it = e.target.closest('[data-bell-ticket]');
  if (!it) return;
  $('bell-panel').hidden = true;
  const id = Number(it.dataset.bellTicket);
  const forStaff = ['mention', 'ticket_new'].includes(it.dataset.kind) || (id && hp.staff && !hp.tickets.some((x) => x.id === id) && it.dataset.kind !== 'warn');
  if (forStaff) showStaffTab(true);
  showView(forStaff ? 'staff' : 'help');
  if (id) openHelpItem(id);
});
document.addEventListener('click', () => {
  $('bell-panel').hidden = true;
});
setTimeout(pollBell, 4000);
setInterval(pollBell, 30000);

// ----- @mentions (staff only): typing @ suggests the owner and the staff -----
$('hp-main').addEventListener('input', (e) => {
  const pick = $('hp-at-pick');
  if (!pick || e.target.id !== 'hp-input' || hp.open === 'creo' || !hp.staff) return;
  const m = /@([A-Za-z0-9_]{0,16})$/.exec(e.target.value.slice(0, e.target.selectionStart));
  const list = m ? hp.mentionNames.filter((n) => n.toLowerCase().startsWith(m[1].toLowerCase()) && n.toLowerCase() !== String(hp.me && hp.me.name).toLowerCase()) : [];
  pick.hidden = !list.length;
  pick.innerHTML = list.slice(0, 6).map((n) => `<button type="button" class="fr-act" data-at="${esc(n)}">@${esc(n)}</button>`).join('');
});
$('hp-main').addEventListener('click', (e) => {
  const b = e.target.closest('[data-at]');
  if (!b) return;
  const input = $('hp-input');
  const pos = input.selectionStart;
  const before = input.value.slice(0, pos).replace(/@[A-Za-z0-9_]{0,16}$/, `@${b.dataset.at} `);
  input.value = before + input.value.slice(pos);
  input.focus();
  input.setSelectionRange(before.length, before.length);
  $('hp-at-pick').hidden = true;
});

// ----- 6th warning: a permanent ban covers the whole launcher -----
async function checkBan() {
  const r = await api.myStatus().catch(() => null);
  if (!r || r.error) return;
  let el = $('ban-screen');
  if (!r.banned) {
    if (el) el.remove(); // unbanned: the launcher works again without a restart
    return;
  }
  const ui = creoText().ui;
  if (!el) {
    el = document.createElement('div');
    el.id = 'ban-screen';
    document.getElementById('app').appendChild(el);
  }
  el.innerHTML = `<div class="ban-box"><h2>${esc(ui.bannedTitle)}</h2><p>${esc(ui.bannedText)}</p>${r.reason ? `<p class="ban-why">${esc(ui.bannedReason.replace('{reason}', r.reason))}</p>` : ''}</div>`;
}
setTimeout(checkBan, 3000);
setInterval(checkBan, 5 * 60000);
setInterval(() => $('ban-screen') && checkBan(), 30000);
