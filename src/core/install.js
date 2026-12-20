'use strict';
// Downloads everything a version needs: client jar, libraries, natives, assets,
// logging config and the matching Java runtime from Mojang.
const fsp = require('fs/promises');
const path = require('path');
const AdmZip = require('adm-zip');
const { getJson, downloadAll, fileOk } = require('./net');
const { allowed, osName } = require('./rules');

const LIBRARIES_URL = 'https://libraries.minecraft.net/';
const RESOURCES_URL = 'https://resources.download.minecraft.net/';
const JAVA_ALL_URL =
  'https://piston-meta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json';

function mavenPath(name) {
  const [group, artifact, version, classifierAndExt] = name.split(':');
  let classifier = classifierAndExt;
  let ext = 'jar';
  if (version && version.includes('@')) {
    // name like a:b:1.0@zip
    const [v, e] = version.split('@');
    return path.posix.join(...group.split('.'), artifact, v, `${artifact}-${v}.${e}`);
  }
  if (classifier && classifier.includes('@')) [classifier, ext] = classifier.split('@');
  const file = `${artifact}-${version}${classifier ? `-${classifier}` : ''}.${ext}`;
  return path.posix.join(...group.split('.'), artifact, version, file);
}

function nativeClassifier(lib) {
  if (!lib.natives) return null;
  const key = lib.natives[osName()];
  if (!key) return null;
  return key.replace('${arch}', process.arch === 'ia32' ? '32' : '64');
}

// Returns { classpath: [paths], natives: [{file, exclude}], jobs: [download jobs] }
function planLibraries(version, dirs) {
  const classpath = [];
  const natives = [];
  const jobs = [];
  for (const lib of version.libraries || []) {
    if (!allowed(lib.rules)) continue;
    const classifier = nativeClassifier(lib);
    if (classifier) {
      const info = lib.downloads && lib.downloads.classifiers && lib.downloads.classifiers[classifier];
      if (info) {
        const file = path.join(dirs.libraries, info.path);
        jobs.push({ url: info.url, dest: file, sha1: info.sha1, size: info.size });
        natives.push({ file, exclude: (lib.extract && lib.extract.exclude) || [] });
      }
      // Old-style entries can also carry a normal artifact; fall through for it.
      if (!(lib.downloads && lib.downloads.artifact)) continue;
    }
    let rel;
    let url;
    let sha1;
    let size;
    if (lib.downloads && lib.downloads.artifact) {
      const a = lib.downloads.artifact;
      rel = a.path || mavenPath(lib.name);
      url = a.url;
      sha1 = a.sha1;
      size = a.size;
      if (!url) continue; // provided by the runtime, nothing to download
    } else {
      rel = mavenPath(lib.name);
      const base = lib.url || LIBRARIES_URL;
      url = base.endsWith('/') ? base + rel : `${base}/${rel}`;
      sha1 = lib.sha1;
      size = lib.size;
    }
    const file = path.join(dirs.libraries, rel);
    jobs.push({ url, dest: file, sha1, size });
    if (!classpath.includes(file)) classpath.push(file);
  }
  return { classpath, natives, jobs };
}

async function planAssets(version, dirs) {
  const index = version.assetIndex;
  const indexFile = path.join(dirs.assets, 'indexes', `${index.id}.json`);
  if (!(await fileOk(indexFile, { sha1: index.sha1, verifyHash: true }))) {
    await downloadAll([{ url: index.url, dest: indexFile, sha1: index.sha1, size: index.size }]);
  }
  const data = JSON.parse(await fsp.readFile(indexFile, 'utf8'));
  const jobs = [];
  for (const obj of Object.values(data.objects)) {
    const sub = `${obj.hash.slice(0, 2)}/${obj.hash}`;
    jobs.push({ url: RESOURCES_URL + sub, dest: path.join(dirs.assets, 'objects', sub), sha1: obj.hash, size: obj.size });
  }
  return jobs;
}

function javaPlatform() {
  const arm = process.arch === 'arm64';
  if (process.platform === 'win32') return arm ? 'windows-arm64' : process.arch === 'ia32' ? 'windows-x86' : 'windows-x64';
  if (process.platform === 'darwin') return arm ? 'mac-os-arm64' : 'mac-os';
  return process.arch === 'ia32' ? 'linux-i386' : 'linux';
}

function javaExecutable(dirs, component) {
  const home = path.join(dirs.runtime, component);
  if (process.platform === 'win32') return path.join(home, 'bin', 'javaw.exe');
  if (process.platform === 'darwin') return path.join(home, 'jre.bundle', 'Contents', 'Home', 'bin', 'java');
  return path.join(home, 'bin', 'java');
}

async function installJava(dirs, javaVersion, onProgress) {
  const component = (javaVersion && javaVersion.component) || 'jre-legacy';
  const exe = javaExecutable(dirs, component);
  const marker = path.join(dirs.runtime, `${component}.done`);
  if ((await fileOk(marker)) && (await fileOk(exe))) return exe;

  const all = await getJson(JAVA_ALL_URL);
  const entries = (all[javaPlatform()] || {})[component];
  if (!entries || entries.length === 0) {
    throw new Error(`JAVA_UNAVAILABLE:${component}`);
  }
  const manifest = await getJson(entries[0].manifest.url);
  const home = path.join(dirs.runtime, component);
  const jobs = [];
  const links = [];
  const executables = [];
  for (const [rel, info] of Object.entries(manifest.files)) {
    const dest = path.join(home, rel);
    if (info.type === 'directory') {
      await fsp.mkdir(dest, { recursive: true });
    } else if (info.type === 'file') {
      const raw = info.downloads.raw;
      jobs.push({ url: raw.url, dest, sha1: raw.sha1, size: raw.size });
      if (info.executable) executables.push(dest);
    } else if (info.type === 'link') {
      links.push({ dest, target: info.target });
    }
  }
  await downloadAll(jobs, { onProgress });
  if (process.platform !== 'win32') {
    for (const file of executables) await fsp.chmod(file, 0o755);
    for (const link of links) {
      await fsp.rm(link.dest, { force: true });
      await fsp.mkdir(path.dirname(link.dest), { recursive: true });
      await fsp.symlink(link.target, link.dest);
    }
  }
  await fsp.writeFile(marker, entries[0].version.name || 'ok');
  return exe;
}

async function extractNatives(natives, nativesDir) {
  await fsp.rm(nativesDir, { recursive: true, force: true });
  await fsp.mkdir(nativesDir, { recursive: true });
  for (const sub of ['java', 'jna', 'lwjgl', 'netty']) await fsp.mkdir(path.join(nativesDir, sub), { recursive: true });
  for (const { file, exclude } of natives) {
    const zip = new AdmZip(file);
    for (const entry of zip.getEntries()) {
      const name = entry.entryName;
      if (entry.isDirectory) continue;
      if (name.startsWith('META-INF/') || exclude.some((ex) => name.startsWith(ex))) continue;
      const out = path.join(nativesDir, name);
      if (!out.startsWith(nativesDir)) continue; // zip-slip guard
      await fsp.mkdir(path.dirname(out), { recursive: true });
      await fsp.writeFile(out, entry.getData());
    }
  }
}

// Installs a resolved version. Reports progress as { stage, doneCount, total, doneBytes, totalBytes }.
async function installVersion(version, dirs, onProgress = () => {}) {
  const stage = (name) => (p) => onProgress({ stage: name, ...p });

  // 1. Game files: client jar + libraries.
  const client = version.downloads && version.downloads.client;
  const jarFile = path.join(dirs.versions, version.jar, `${version.jar}.jar`);
  const libs = planLibraries(version, dirs);
  const gameJobs = [...libs.jobs];
  if (client) gameJobs.unshift({ url: client.url, dest: jarFile, sha1: client.sha1, size: client.size });
  await downloadAll(gameJobs, { onProgress: stage('game') });

  // 2. Assets (sounds, languages, textures for the game UI).
  const assetJobs = await planAssets(version, dirs);
  await downloadAll(assetJobs, { concurrency: 24, onProgress: stage('assets') });

  // 3. Logging config (patched log4j settings shipped by Mojang).
  let loggingArg = null;
  const logging = version.logging && version.logging.client;
  if (logging && logging.file) {
    const file = path.join(dirs.assets, 'log_configs', logging.file.id);
    await downloadAll([{ url: logging.file.url, dest: file, sha1: logging.file.sha1, size: logging.file.size }]);
    loggingArg = logging.argument.replace('${path}', file);
  }

  // 4. Java runtime.
  const javaPath = await installJava(dirs, version.javaVersion, stage('java'));

  // 5. Natives (only old versions need extraction; new ones load from the classpath).
  const nativesDir = path.join(dirs.natives, version.id);
  await extractNatives(libs.natives, nativesDir);

  return {
    classpath: [...libs.classpath, jarFile],
    nativesDir,
    javaPath,
    loggingArg,
  };
}

module.exports = { installVersion, installJava, planLibraries, mavenPath, javaPlatform };
