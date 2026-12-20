'use strict';
// Version lists: Mojang's manifest, the curated list for creators and Fabric loader metadata.
const fsp = require('fs/promises');
const path = require('path');
const { getJson, downloadFile, fileOk } = require('./net');

const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const FABRIC_META = 'https://meta.fabricmc.net/v2';

// Popular versions shown by default (newest first). Every 26.x and 1.21.4+ release
// is added automatically; older lines keep only their most-played patch.
const CLASSIC_PICKS = ['1.21.1', '1.20.1', '1.19.4', '1.18.2', '1.17.1', '1.16.5', '1.15.2', '1.14.4'];

let manifestCache = null;
let manifestTime = 0;

async function getManifest() {
  if (manifestCache && Date.now() - manifestTime < 10 * 60 * 1000) return manifestCache;
  manifestCache = await getJson(MANIFEST_URL);
  manifestTime = Date.now();
  return manifestCache;
}

function compareVersions(a, b) {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

// Returns [{ id, releaseTime, curated }] of release versions from 1.14 up.
async function listReleases() {
  const manifest = await getManifest();
  const releases = manifest.versions.filter((v) => v.type === 'release');
  const seenLines = new Set();
  return releases
    .filter((v) => compareVersions(v.id, '1.14') >= 0)
    .map((v) => {
      let curated = CLASSIC_PICKS.includes(v.id);
      const parts = v.id.split('.');
      if (parseInt(parts[0], 10) >= 26) {
        // For 26.x keep only the newest patch of each line (26.1.2, 26.2, ...).
        const line = parts.slice(0, 2).join('.');
        curated = !seenLines.has(line);
        seenLines.add(line);
      } else if (compareVersions(v.id, '1.21.4') >= 0) {
        curated = true;
      }
      return { id: v.id, releaseTime: v.releaseTime, curated };
    });
}

async function vanillaJson(dirs, id) {
  const file = path.join(dirs.versions, id, `${id}.json`);
  try {
    const manifest = await getManifest();
    const entry = manifest.versions.find((v) => v.id === id);
    if (!entry) throw new Error(`Unknown version ${id}`);
    if (!(await fileOk(file, { sha1: entry.sha1, verifyHash: true }))) {
      await downloadFile(entry.url, file, { sha1: entry.sha1 });
    }
  } catch (err) {
    // Offline: fall back to an already downloaded file.
    if (!(await fileOk(file))) throw err;
  }
  return JSON.parse(await fsp.readFile(file, 'utf8'));
}

async function fabricLoaderFor(gameVersion) {
  const loaders = await getJson(`${FABRIC_META}/versions/loader/${encodeURIComponent(gameVersion)}`);
  if (!Array.isArray(loaders) || loaders.length === 0) return null;
  const stable = loaders.find((l) => l.loader && l.loader.stable) || loaders[0];
  return stable.loader.version;
}

async function fabricJson(dirs, gameVersion) {
  const loader = await fabricLoaderFor(gameVersion);
  if (!loader) throw new Error(`Fabric is not available for ${gameVersion}`);
  const url = `${FABRIC_META}/versions/loader/${encodeURIComponent(gameVersion)}/${encodeURIComponent(loader)}/profile/json`;
  const profile = await getJson(url);
  const file = path.join(dirs.versions, profile.id, `${profile.id}.json`);
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(file, JSON.stringify(profile, null, 2));
  return profile;
}

function libKey(name) {
  // group:artifact[:version][:classifier] -> group:artifact:classifier
  const [group, artifact, , classifier] = name.split(':');
  return `${group}:${artifact}:${classifier || ''}`;
}

// Merges a child profile (e.g. Fabric) into its parent (vanilla).
function mergeVersions(parent, child) {
  // The child's libraries win over the parent's copies of the same artifact.
  // Entries inside the parent are kept as they are (old versions list one
  // library twice with different OS rules).
  const childLibs = child.libraries || [];
  const childKeys = new Set(childLibs.map((lib) => libKey(lib.name)));
  const libraries = [...childLibs, ...(parent.libraries || []).filter((lib) => !childKeys.has(libKey(lib.name)))];
  const pa = parent.arguments || {};
  const ca = child.arguments || {};
  return {
    ...parent,
    ...child,
    id: child.id,
    inheritsFrom: undefined,
    gameVersion: parent.id,
    jar: parent.id,
    mainClass: child.mainClass || parent.mainClass,
    libraries,
    arguments: parent.arguments || child.arguments
      ? { game: [...(pa.game || []), ...(ca.game || [])], jvm: [...(pa.jvm || []), ...(ca.jvm || [])] }
      : undefined,
    minecraftArguments: child.minecraftArguments || parent.minecraftArguments,
    downloads: parent.downloads,
    assetIndex: parent.assetIndex,
    assets: parent.assets,
    javaVersion: parent.javaVersion,
    logging: parent.logging,
    type: parent.type,
  };
}

// loader: 'vanilla' | 'fabric'
async function resolveVersion(dirs, gameVersion, loader) {
  const vanilla = await vanillaJson(dirs, gameVersion);
  if (loader !== 'fabric') return { ...vanilla, gameVersion: vanilla.id, jar: vanilla.id };
  const fabric = await fabricJson(dirs, gameVersion);
  return mergeVersions(vanilla, fabric);
}

module.exports = { listReleases, resolveVersion, fabricLoaderFor, compareVersions, getManifest };
