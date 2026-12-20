'use strict';
// Developer smoke test: installs a real version from Mojang and prints the launch command.
// Usage: node test/smoke.js <gameVersion> <vanilla|fabric>
const path = require('path');
const { dirs: makeDirs } = require('../src/core/paths');
const { resolveVersion, listReleases } = require('../src/core/versions');
const { installVersion } = require('../src/core/install');
const { buildCommand } = require('../src/core/launch');
const { syncBuiltInMods } = require('../src/core/mods');

(async () => {
  const [gameVersion = '1.21.1', loader = 'fabric'] = process.argv.slice(2);
  const dirs = makeDirs(process.env.CREATOR_LAUNCHER_HOME || '/home/claude/testhome');
  const releases = await listReleases();
  console.log('curated:', releases.filter((r) => r.curated).map((r) => r.id).join(' '));
  const version = await resolveVersion(dirs, gameVersion, loader);
  console.log('resolved', version.id, 'main', version.mainClass, 'libs', version.libraries.length);
  let last = 0;
  const installed = await installVersion(version, dirs, (p) => {
    if (Date.now() - last > 2000 || p.doneCount === p.total) {
      last = Date.now();
      console.log(`  ${p.stage} ${p.doneCount}/${p.total}`);
    }
  });
  const gameDir = path.join(dirs.instances, `${gameVersion}-${loader}`);
  if (loader === 'fabric') {
    const res = await syncBuiltInMods({ gameVersion, modsDir: path.join(gameDir, 'mods'), badgeModFile: process.env.BADGE_JAR });
    console.log('mods', res);
  }
  const cmd = buildCommand({
    version,
    installed,
    account: { name: 'SmokeTest', uuid: '00000000-0000-0000-0000-000000000000', accessToken: 'TEST_TOKEN', xuid: '0' },
    gameDir,
    assetsDir: dirs.assets,
    librariesDir: dirs.libraries,
    memoryMb: 2048,
  });
  console.log(JSON.stringify(cmd));
})().catch((e) => {
  console.error('FAILED', e);
  process.exit(1);
});
