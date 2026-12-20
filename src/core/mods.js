'use strict';
// Built-in mods: downloaded from Modrinth (never re-hosted), plus the launcher's own badge mod.
// Mods the player adds by hand are never touched.
const fsp = require('fs/promises');
const path = require('path');
const { getJson, downloadAll } = require('./net');

const MODRINTH = 'https://api.modrinth.com/v2';
// Order matters only for display. Any mod without a build for the chosen version is skipped.
const BUILT_IN_MODS = [
  { slug: 'fabric-api', name: 'Fabric API' },
  { slug: 'sodium', name: 'Sodium' },
  { slug: 'whoami', name: 'Who am I?' },
];
const MANAGED_LIST = '.creatorlauncher-managed.json';

async function findModFile(slug, gameVersion) {
  const query = `loaders=${encodeURIComponent('["fabric"]')}&game_versions=${encodeURIComponent(JSON.stringify([gameVersion]))}`;
  const versions = await getJson(`${MODRINTH}/project/${slug}/version?${query}`);
  if (!Array.isArray(versions) || versions.length === 0) return null;
  const pick = versions.find((v) => v.version_type === 'release') || versions[0];
  const file = pick.files.find((f) => f.primary) || pick.files[0];
  return { filename: file.filename, url: file.url, sha1: file.hashes.sha1, size: file.size, version: pick.version_number };
}

/**
 * Makes sure the built-in mods for gameVersion are in modsDir.
 * Returns { installed: [names], skipped: [names] }.
 */
async function syncBuiltInMods({ gameVersion, modsDir, badgeModFile, onProgress }) {
  await fsp.mkdir(modsDir, { recursive: true });
  const listFile = path.join(modsDir, MANAGED_LIST);
  let previous = [];
  try {
    previous = JSON.parse(await fsp.readFile(listFile, 'utf8'));
  } catch {
    previous = [];
  }

  const installed = [];
  const skipped = [];
  const jobs = [];
  const keep = new Set();
  for (const mod of BUILT_IN_MODS) {
    let file = null;
    try {
      file = await findModFile(mod.slug, gameVersion);
    } catch {
      file = null;
    }
    if (!file) {
      skipped.push(mod.name);
      continue;
    }
    keep.add(file.filename);
    jobs.push({ url: file.url, dest: path.join(modsDir, file.filename), sha1: file.sha1, size: file.size, verifyHash: true });
    installed.push(`${mod.name} ${file.version}`);
  }
  if (badgeModFile) {
    const name = path.basename(badgeModFile);
    await fsp.copyFile(badgeModFile, path.join(modsDir, name));
    keep.add(name);
    installed.push('Creator Badges');
  }
  await downloadAll(jobs, { onProgress });

  // Remove older copies of our managed mods (e.g. after an update).
  for (const old of previous) {
    if (!keep.has(old)) await fsp.rm(path.join(modsDir, old), { force: true });
  }
  await fsp.writeFile(listFile, JSON.stringify([...keep], null, 2));
  return { installed, skipped };
}

async function removeManagedMods(modsDir) {
  const listFile = path.join(modsDir, MANAGED_LIST);
  try {
    const previous = JSON.parse(await fsp.readFile(listFile, 'utf8'));
    for (const old of previous) await fsp.rm(path.join(modsDir, old), { force: true });
    await fsp.rm(listFile, { force: true });
  } catch {
    // nothing managed yet
  }
}

// Writes the badge list the in-game mod reads at startup.
async function writeBadgeConfig(gameDir, players) {
  const file = path.join(gameDir, 'config', 'creatorlauncher', 'badges.json');
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(file, JSON.stringify({ players }, null, 2));
}

module.exports = { syncBuiltInMods, removeManagedMods, writeBadgeConfig, BUILT_IN_MODS };
