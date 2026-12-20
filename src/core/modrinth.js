'use strict';
// Mod library: search Modrinth, install mods (with their required dependencies) and remove them.
// Files always come straight from Modrinth's CDN; nothing is re-hosted.
const fsp = require('fs/promises');
const path = require('path');
const { getJson, downloadAll } = require('./net');

const API = 'https://api.modrinth.com/v2';
const USER_LIST = '.creatorlauncher-user.json';
const MANAGED_LIST = '.creatorlauncher-managed.json';
// Built into every profile by the launcher (see mods.js); shown as "built-in".
const BUILT_IN_IDS = {
  P7dR8mSH: 'Fabric API',
  AANobbMI: 'Sodium',
  CcxcmoLQ: 'Who am I?',
};

const enc = (v) => encodeURIComponent(JSON.stringify(v));

async function searchMods({ query = '', gameVersion, offset = 0, limit = 20 }) {
  const facets = [['project_type:mod'], ['categories:fabric'], [`versions:${gameVersion}`]];
  const index = query.trim() ? 'relevance' : 'downloads';
  const url = `${API}/search?query=${encodeURIComponent(query.trim())}&facets=${enc(facets)}&index=${index}&offset=${offset}&limit=${limit}`;
  const res = await getJson(url);
  return {
    total: res.total_hits,
    hits: res.hits.map((h) => ({
      id: h.project_id,
      slug: h.slug,
      title: h.title,
      author: h.author,
      description: h.description,
      icon: h.icon_url && /^https:\/\/cdn\.modrinth\.com\//.test(h.icon_url) ? h.icon_url : '',
      downloads: h.downloads,
      builtIn: Boolean(BUILT_IN_IDS[h.project_id]),
    })),
  };
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

// The newest Fabric build of a project for this game version (releases preferred).
async function bestVersion(projectId, gameVersion) {
  const versions = await getJson(`${API}/project/${projectId}/version?loaders=${enc(['fabric'])}&game_versions=${enc([gameVersion])}`);
  if (!Array.isArray(versions) || versions.length === 0) return null;
  return versions.find((v) => v.version_type === 'release') || versions[0];
}

function primaryFile(version) {
  const file = version.files.find((f) => f.primary) || version.files[0];
  return { filename: file.filename, url: file.url, sha1: file.hashes.sha1, size: file.size };
}

/**
 * Installs a mod and every required dependency.
 * Returns { installed: [titles], skipped: [titles already present] }.
 */
async function installMod({ projectId, versionId = null, gameVersion, modsDir, onProgress }) {
  await fsp.mkdir(modsDir, { recursive: true });
  const listFile = path.join(modsDir, USER_LIST);
  const userList = await readJson(listFile, {});
  const plan = [];
  const seen = new Set();
  const skipped = [];

  async function visit(id, versionHint, parent) {
    if (seen.has(id)) return;
    seen.add(id);
    if (BUILT_IN_IDS[id]) return; // already provided by the launcher
    if (userList[id] && userList[id].gameVersion === gameVersion) {
      skipped.push(userList[id].title);
      return;
    }
    let version = null;
    if (versionHint) {
      try {
        version = await getJson(`${API}/version/${versionHint}`);
        if (!version.loaders.includes('fabric') || !version.game_versions.includes(gameVersion)) version = null;
      } catch {
        version = null;
      }
    }
    if (!version) version = await bestVersion(id, gameVersion);
    if (!version) {
      if (!parent) throw Object.assign(new Error('NO_BUILD'), { code: 'MOD_NO_BUILD' });
      throw Object.assign(new Error('DEPENDENCY_NO_BUILD'), { code: 'MOD_DEPENDENCY_MISSING' });
    }
    const project = await getJson(`${API}/project/${id}`);
    const icon = project.icon_url && /^https:\/\/cdn\.modrinth\.com\//.test(project.icon_url) ? project.icon_url : '';
    plan.push({ id, title: project.title, author: '', icon, version: version.version_number, versionId: version.id, file: primaryFile(version), parent });
    for (const dep of version.dependencies || []) {
      if (dep.dependency_type === 'required' && dep.project_id) await visit(dep.project_id, dep.version_id, id);
    }
  }

  await visit(projectId, versionId, null);
  await downloadAll(
    plan.map((p) => ({ url: p.file.url, dest: path.join(modsDir, p.file.filename), sha1: p.file.sha1, size: p.file.size, verifyHash: true })),
    { onProgress },
  );
  for (const p of plan) {
    const old = userList[p.id];
    if (old && old.filename !== p.file.filename) await fsp.rm(path.join(modsDir, old.filename), { force: true });
    userList[p.id] = { title: p.title, filename: p.file.filename, version: p.version, versionId: p.versionId, icon: p.icon, gameVersion, dependencyOf: p.parent };
  }
  await fsp.writeFile(listFile, JSON.stringify(userList, null, 2));
  return { installed: plan.map((p) => p.title), skipped };
}

function builtInTitle(filename) {
  const names = { 'fabric-api': 'Fabric API', sodium: 'Sodium', whoami: 'Who am I?', creatorbadges: 'Creator Badges' };
  const key = Object.keys(names).find((k) => filename.toLowerCase().startsWith(k));
  return key ? names[key] : filename.replace(/\.jar$/, '');
}

// Everything in the mods folder: built-in, installed from the launcher, or added by hand.
async function listMods(modsDir) {
  const userList = await readJson(path.join(modsDir, USER_LIST), {});
  const managed = await readJson(path.join(modsDir, MANAGED_LIST), []);
  let files = [];
  try {
    files = (await fsp.readdir(modsDir)).filter((f) => f.endsWith('.jar') || f.endsWith('.jar.disabled'));
  } catch {
    files = [];
  }
  const byFile = new Map(Object.entries(userList).map(([id, m]) => [m.filename, { id, ...m }]));
  return files.map((file) => {
    const enabled = !file.endsWith('.disabled');
    const filename = enabled ? file : file.slice(0, -'.disabled'.length);
    if (managed.includes(filename)) return { filename, title: builtInTitle(filename), builtIn: true, enabled: true };
    const m = byFile.get(filename);
    if (m) return { filename, id: m.id, versionId: m.versionId || '', title: m.title, version: m.version, icon: m.icon || '', dependency: Boolean(m.dependencyOf), builtIn: false, enabled };
    return { filename, title: filename.replace(/\.jar$/, ''), manual: true, builtIn: false, enabled };
  });
}

function safeName(filename) {
  return !(filename.includes('/') || filename.includes('\\') || !filename.endsWith('.jar'));
}

async function removeMod({ modsDir, filename }) {
  const managed = await readJson(path.join(modsDir, MANAGED_LIST), []);
  if (managed.includes(filename) || !safeName(filename)) return false;
  await fsp.rm(path.join(modsDir, filename), { force: true });
  await fsp.rm(path.join(modsDir, `${filename}.disabled`), { force: true });
  const listFile = path.join(modsDir, USER_LIST);
  const userList = await readJson(listFile, {});
  for (const [id, m] of Object.entries(userList)) if (m.filename === filename) delete userList[id];
  await fsp.writeFile(listFile, JSON.stringify(userList, null, 2));
  return true;
}

// Switching a mod off renames it to .jar.disabled (Fabric skips it); switching on renames it back.
async function toggleMod({ modsDir, filename, enabled }) {
  const managed = await readJson(path.join(modsDir, MANAGED_LIST), []);
  if (managed.includes(filename) || !safeName(filename)) return false;
  const on = path.join(modsDir, filename);
  const off = `${on}.disabled`;
  try {
    if (enabled) await fsp.rename(off, on);
    else await fsp.rename(on, off);
  } catch {
    return false;
  }
  return true;
}

module.exports = { searchMods, installMod, listMods, removeMod, toggleMod, BUILT_IN_IDS };
