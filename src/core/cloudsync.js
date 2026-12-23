'use strict';
// The Creator Client account: linked platforms, settings, wardrobe and profiles follow the Microsoft account to any computer.
// The server keeps one JSON per player. Each launcher remembers what it saw last time ("base"), so changes made on two
// computers are merged instead of overwriting each other. Memory, recorder devices, worlds and mods added by hand stay on
// the computer. No tokens or sessions are ever sent. Free of Electron imports so it can be tested with plain Node.
const crypto = require('crypto');

const PREFS = ['language', 'hideLauncher', 'music', 'musicVolume', 'uiSounds', 'showOwnBadge', 'showAllVersions', 'autoUpdate', 'heroBg', 'tutorialDone'];
const PERSONAL = ['badgePlatform', 'pet', 'statrack', 'chibiNick', 'card'];
const COUNTERS = ['coins', 'midasKills', 'glitchKills', 'playMinutes', 'coinsSpent', 'giftClaims'];
const LISTS = ['ownedCosmetics', 'ownedCardStyles', 'purchases'];
const TIMES = ['giftAt'];
const MAPS = ['socials'];
const TIME_MAPS = ['offerLocks'];
const OWN = [...PERSONAL, ...COUNTERS, ...LISTS, ...TIMES, ...MAPS, ...TIME_MAPS]; // belong to one account, not to the computer
const KEYS = [...PREFS, ...OWN];

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const stable = (v) => (Array.isArray(v) ? `[${v.map(stable).join(',')}]` : isObj(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}` : JSON.stringify(v === undefined ? null : v));
const eq = (a, b) => stable(a) === stable(b);
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const pick = (s, keys) => Object.fromEntries(keys.filter((k) => s[k] !== undefined).map((k) => [k, copy(s[k])]));

// one value changed here, in the cloud, or both; without a base (first time) a value still at its default loses
const choose = (local, remote, base, def, first) => (remote === undefined ? local : first ? (eq(remote, def) ? local : remote) : eq(local, base) ? remote : local);

function mergeSettings(local, remote, base, defaults) {
  const out = {};
  const first = !base;
  const b = base || {};
  for (const k of KEYS) {
    const l = local[k];
    const r = remote[k];
    if (r === undefined || r === null) {
      if (l !== undefined) out[k] = copy(l);
      continue;
    }
    if (COUNTERS.includes(k)) {
      const ln = Number(l) || 0;
      const rn = Number(r) || 0;
      out[k] = first ? Math.max(ln, rn) : ln === rn ? ln : Math.max(0, rn + ln - (Number(b[k]) || 0));
    } else if (TIMES.includes(k)) out[k] = Math.max(Number(l) || 0, Number(r) || 0);
    else if (LISTS.includes(k)) {
      const seen = new Set();
      out[k] = [...(Array.isArray(r) ? r : []), ...(Array.isArray(l) ? l : [])].filter((x) => !seen.has(stable(x)) && seen.add(stable(x))).slice(-100);
    } else if (MAPS.includes(k) || TIME_MAPS.includes(k)) {
      const m = {};
      const lo = isObj(l) ? l : {};
      const re = isObj(r) ? r : {};
      const ba = isObj(b[k]) ? b[k] : {};
      for (const id of new Set([...Object.keys(lo), ...Object.keys(re)])) {
        if (TIME_MAPS.includes(k)) m[id] = Math.max(Number(lo[id]) || 0, Number(re[id]) || 0);
        else {
          const v = first ? re[id] || lo[id] : eq(lo[id], ba[id]) ? re[id] : lo[id];
          if (v) m[id] = v;
        }
      }
      out[k] = m;
    } else out[k] = copy(choose(l, r, b[k], defaults[k], first));
  }
  return out;
}

const FIELDS = ['name', 'versionId', 'icon', 'glyph', 'shareKey', 'createdAt'];
const DEFAULT_NAMES = ['Moj profil', 'Nowy profil', 'Profil'];
const isMod = (m) => m && /^[A-Za-z0-9]{8}$/.test(String(m.id));
function cleanRecipe(r) {
  if (!isObj(r)) return null;
  const mods = new Map();
  for (const m of (Array.isArray(r.mods) ? r.mods : []).slice(0, 300)) {
    if (isMod(m)) mods.set(m.id, { id: m.id, versionId: /^[A-Za-z0-9]{8}$/.test(String(m.versionId)) ? m.versionId : '', enabled: m.enabled !== false });
  }
  return {
    name: String(r.name || 'Profil').slice(0, 32),
    versionId: /^[0-9A-Za-z._-]{1,40}$/.test(String(r.versionId)) ? String(r.versionId) : '26.2',
    icon: Number.isInteger(r.icon) ? Math.abs(r.icon) : 0,
    glyph: String(r.glyph || '').slice(0, 20),
    shareKey: String(r.shareKey || '').slice(0, 80),
    createdAt: String(r.createdAt || '').slice(0, 40),
    mods: [...mods.values()].sort((a, b) => (a.id < b.id ? -1 : 1)),
  };
}
// local: what is on this computer; remote: the cloud; seen: what this computer had after the last sync (null = first time)
function mergeRecipe(local, remote, seen) {
  const out = { mods: [] };
  for (const f of FIELDS) {
    if (seen) out[f] = eq(local[f], seen[f]) ? remote[f] : local[f];
    else out[f] = !remote[f] || (f === 'name' && DEFAULT_NAMES.includes(remote[f])) ? local[f] : remote[f];
  }
  const L = new Map(local.mods.map((m) => [m.id, m]));
  const R = new Map(remote.mods.map((m) => [m.id, m]));
  const S = new Map((seen ? seen.mods : []).map((m) => [m.id, m]));
  for (const id of new Set([...L.keys(), ...R.keys()])) {
    const l = L.get(id);
    const r = R.get(id);
    const m = !seen ? r || l : eq(l, S.get(id)) ? r : l;
    if (m) out.mods.push({ ...m });
  }
  return cleanRecipe(out);
}

function createCloudSync({ api, getUuid, readSettings, writeSettings, defaults, skipKeys = () => [], readProfiles, writeProfiles, listMods, installMod, removeMod, toggleMod, canTouchMods, loadState, saveState, onSettings, onProfiles }) {
  let running = null;
  let state = null; // one copy in memory, so a profile deleted during a sync is not forgotten
  const getState = () => {
    if (!state) state = loadState() || {};
    if (!isObj(state.accounts)) state.accounts = {};
    return state;
  };
  const failed = new Set(); // mods that would not download: tried again after a restart

  // the settings on this computer belong to one account; another one signed in gets its own
  function useAccount(st, uuid) {
    const s = readSettings();
    if (s.cloudAccount === uuid) return;
    if (!s.cloudAccount) {
      // first time here, or settings.json was lost: then its defaults must not win over the cloud
      if (st.accounts[uuid]) delete st.accounts[uuid].base;
      writeSettings({ cloudAccount: uuid });
      return;
    }
    st.accounts[s.cloudAccount] = { ...st.accounts[s.cloudAccount], state: pick(s, OWN) };
    const me = st.accounts[uuid] || {};
    if (!me.state) delete me.base;
    // general preferences stay as they are now; the base must say so, or they would count as changes made by this account
    if (me.base) Object.assign(me.base, pick(s, PREFS));
    saveState(st);
    writeSettings({ ...pick(defaults(), OWN), ...(me.state || {}), cloudAccount: uuid });
    onSettings(readSettings());
  }

  const cloudId = (p) => p.cloudId || p.id;
  const mine = (p, uuid) => !p.localOnly && (!p.owner || p.owner === uuid);
  async function recipeOf(p) {
    const mods = await listMods(p);
    return cleanRecipe({ ...p, mods: mods.filter((m) => m.id && !m.dependency && !m.builtIn && !m.manual) });
  }
  const patch = (id, change) => writeProfiles(readProfiles().map((p) => (p.id === id ? { ...p, ...change } : p)));

  // makes the mods of a profile match the recipe; answers with what is really there now
  async function applyMods(p, recipe, before) {
    const want = new Map(recipe.mods.map((m) => [m.id, m]));
    const had = new Map(before.mods.map((m) => [m.id, m]));
    for (const m of before.mods) {
      if (want.has(m.id) || !canTouchMods()) continue;
      const f = (await listMods(p)).find((x) => x.id === m.id);
      if (f) await removeMod(p, f.filename);
    }
    for (const m of recipe.mods) {
      const have = had.get(m.id);
      const key = `${p.id}:${m.id}:${m.versionId}`;
      if (!canTouchMods()) break;
      try {
        if (!have || (m.versionId && have.versionId !== m.versionId)) {
          if (failed.has(key)) continue;
          const r = await installMod(p, m, recipe.versionId, Boolean(have));
          if (r && r.error) failed.add(key);
        }
        const f = (await listMods(p)).find((x) => x.id === m.id);
        if (!f) failed.add(key);
        else if (f.enabled !== m.enabled) await toggleMod(p, f.filename, m.enabled);
      } catch {
        failed.add(key);
      }
    }
    const now = await recipeOf(p);
    const touched = new Set([...had.keys(), ...want.keys()]);
    return { ...recipe, mods: now.mods.filter((m) => touched.has(m.id) && want.has(m.id)) };
  }

  async function syncProfiles(acc, uuid, remote) {
    acc.seen = acc.seen || {};
    const cloud = {};
    for (const [id, r] of Object.entries(isObj(remote) ? remote : {}).slice(0, 60)) if (/^[0-9A-Za-z_-]{1,40}$/.test(id) && cleanRecipe(r)) cloud[id] = cleanRecipe(r);
    for (const id of acc.deleted || []) delete cloud[id];
    const jobs = [];
    const seen = {}; // counts only once the server has it
    for (const p of readProfiles().filter((x) => mine(x, uuid))) {
      const id = cloudId(p);
      const local = await recipeOf(p);
      const last = (p.owner === uuid && acc.seen[id]) || null; // no owner: a fresh list (profiles.json was lost), not something the player removed
      if (!cloud[id] && last) {
        // deleted on another computer: here it stays (there may be worlds in it), just no longer shared
        patch(p.id, { localOnly: true });
        delete acc.seen[id];
        continue;
      }
      const merged = cloud[id] ? mergeRecipe(local, cloud[id], last) : local;
      cloud[id] = merged;
      patch(p.id, { owner: uuid, ...(eq(local, merged) ? {} : Object.fromEntries(FIELDS.map((f) => [f, merged[f]]))) });
      if (eq(local, merged)) seen[id] = merged;
      else jobs.push({ pid: p.id, id, local, merged });
    }
    for (const [id, r] of Object.entries(cloud)) {
      if (readProfiles().some((p) => mine(p, uuid) && cloudId(p) === id) || readProfiles().some((p) => p.localOnly && p.owner === uuid && cloudId(p) === id)) continue;
      const taken = readProfiles().some((p) => p.id === id);
      const pid = taken ? `p${crypto.randomBytes(6).toString('hex')}` : id;
      const local = { ...r, mods: [] };
      writeProfiles([...readProfiles(), { ...Object.fromEntries(FIELDS.map((f) => [f, r[f]])), id: pid, cloudId: id, owner: uuid, dir: `c-${pid}`, lastPlayed: null, playSeconds: 0 }]);
      acc.seen[id] = local;
      if (r.mods.length) jobs.push({ pid, id, local, merged: r });
    }
    return { cloud, jobs, seen };
  }

  async function run() {
    const uuid = getUuid();
    if (!uuid) return { skipped: true };
    const st = getState();
    useAccount(st, uuid);
    const acc = (st.accounts[uuid] = st.accounts[uuid] || {});
    saveState(st);
    for (let attempt = 0; attempt < 3; attempt++) {
      const got = await api.get();
      if (getUuid() !== uuid || got.uuid !== uuid) return { skipped: true }; // another account was chosen meanwhile
      const remote = isObj(got.data) ? got.data : {};
      const skip = skipKeys();
      const remoteSettings = isObj(remote.settings) ? remote.settings : {};
      const s = readSettings();
      const local = pick(s, KEYS);
      const merged = mergeSettings(local, remoteSettings, acc.base, defaults());
      for (const k of skip) merged[k] = local[k];
      const changed = Object.fromEntries(KEYS.filter((k) => merged[k] !== undefined && !eq(merged[k], local[k])).map((k) => [k, merged[k]]));
      if (Object.keys(changed).length) {
        writeSettings(changed);
        onSettings(readSettings());
      }
      acc.base = { ...local, ...copy(remoteSettings) }; // the cloud is merged in: only what is newer here counts as a change
      saveState(st);

      let cloud = remote.profiles || {};
      let jobs = [];
      let seen = {};
      const touch = canTouchMods();
      const deleted = [...(acc.deleted || [])];
      if (touch) {
        const before = stable(readProfiles());
        ({ cloud, jobs, seen } = await syncProfiles(acc, uuid, cloud));
        if (stable(readProfiles()) !== before) onProfiles(readProfiles());
      }
      const next = { settings: { ...remoteSettings, ...merged }, profiles: cloud };
      if (!eq(next, { settings: remoteSettings, profiles: remote.profiles || {} })) {
        const put = await api.put({ uuid, rev: got.rev || 0, data: next });
        if (put.conflict) continue; // another computer saved in between: merge again
      }
      acc.base = copy(merged);
      if (touch) {
        Object.assign(acc.seen, seen);
        acc.deleted = (acc.deleted || []).filter((id) => !deleted.includes(id));
        for (const id of acc.deleted) delete acc.seen[id];
      }
      saveState(st);
      for (const j of jobs) {
        const p = readProfiles().find((x) => x.id === j.pid);
        if (!p) continue;
        acc.seen[j.id] = await applyMods(p, j.merged, j.local);
        saveState(st);
        onProfiles(readProfiles());
      }
      return { ok: true };
    }
    return { conflict: true };
  }

  return {
    keys: KEYS,
    sync: () => {
      if (!running) running = run().finally(() => (running = null));
      return running;
    },
    // called when the player deletes a profile here, so it also leaves the account
    profileDeleted: (p) => {
      if (!p || p.localOnly || !p.owner) return;
      const st = getState();
      const acc = st.accounts[p.owner];
      if (!acc) return;
      acc.deleted = [...new Set([...(acc.deleted || []), cloudId(p)])];
      if (acc.seen) delete acc.seen[cloudId(p)];
      saveState(st);
    },
  };
}

module.exports = { createCloudSync, mergeSettings, mergeRecipe, cleanRecipe };
