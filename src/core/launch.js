'use strict';
// Builds the Java command line for a version and starts the game process.
const fsp = require('fs/promises');
const path = require('path');
const { spawn } = require('child_process');
const { allowed } = require('./rules');

const LAUNCHER_NAME = 'CreatorLauncher';
const LAUNCHER_VERSION = '0.1.0';

function flattenArgs(list, features) {
  const out = [];
  for (const item of list || []) {
    if (typeof item === 'string') {
      out.push(item);
    } else if (item && allowed(item.rules, features)) {
      if (Array.isArray(item.value)) out.push(...item.value);
      else out.push(item.value);
    }
  }
  return out;
}

function substitute(args, vars) {
  return args.map((arg) => arg.replace(/\$\{([a-zA-Z0-9_]+)\}/g, (m, key) => (key in vars ? String(vars[key]) : m)));
}

/**
 * options: {
 *   version, installed: {classpath, nativesDir, javaPath, loggingArg},
 *   account: {name, uuid, accessToken, xuid},
 *   gameDir, assetsDir, memoryMb, width, height, extraJvmArgs
 * }
 */
function buildCommand(options) {
  const { version, installed, account } = options;
  const sep = process.platform === 'win32' ? ';' : ':';
  const features = {
    is_demo_user: false,
    has_custom_resolution: Boolean(options.width && options.height),
    has_quick_plays_support: false,
    is_quick_play_singleplayer: false,
    is_quick_play_multiplayer: false,
    is_quick_play_realms: false,
  };
  const vars = {
    auth_player_name: account.name,
    version_name: version.id,
    game_directory: options.gameDir,
    assets_root: options.assetsDir,
    game_assets: options.assetsDir,
    assets_index_name: version.assetIndex ? version.assetIndex.id : version.assets,
    auth_uuid: account.uuid.replace(/-/g, ''),
    auth_access_token: account.accessToken,
    auth_session: account.accessToken,
    clientid: account.clientId || '',
    auth_xuid: account.xuid || '0',
    user_type: 'msa',
    user_properties: '{}',
    version_type: version.type || 'release',
    natives_directory: installed.nativesDir,
    launcher_name: LAUNCHER_NAME,
    launcher_version: LAUNCHER_VERSION,
    classpath: installed.classpath.join(sep),
    classpath_separator: sep,
    library_directory: options.librariesDir,
    resolution_width: options.width || 854,
    resolution_height: options.height || 480,
  };

  const memory = Math.max(1024, options.memoryMb || 4096);
  const jvm = [`-Xmx${memory}M`, `-Xms${Math.min(1024, memory)}M`];
  // Sensible GC flags for the client (light, stable on every supported Java).
  jvm.push('-XX:+UseG1GC', '-XX:MaxGCPauseMillis=50', '-XX:+ParallelRefProcEnabled');
  if (installed.loggingArg) jvm.push(installed.loggingArg);
  jvm.push(...(options.extraJvmArgs || []));

  let game;
  if (version.arguments) {
    jvm.push(...substitute(flattenArgs(version.arguments.jvm, features), vars));
    game = substitute(flattenArgs(version.arguments.game, features), vars);
  } else {
    // Old format (1.12 and below); kept for completeness.
    jvm.push(`-Djava.library.path=${installed.nativesDir}`, '-cp', vars.classpath);
    game = substitute((version.minecraftArguments || '').split(' ').filter(Boolean), vars);
  }
  return { java: installed.javaPath, args: [...jvm, version.mainClass, ...game] };
}

function redact(args, token) {
  return args.map((a) => (token && a === token ? '[token hidden]' : a));
}

/**
 * Starts the game. Returns the child process. Output goes to a log file in the game folder
 * (the access token is never written to logs).
 */
async function startGame(options, { onLog, onExit } = {}) {
  const { java, args } = buildCommand(options);
  await fsp.mkdir(options.gameDir, { recursive: true });
  const logFile = path.join(options.gameDir, 'logs', 'creatorlauncher-start.log');
  await fsp.mkdir(path.dirname(logFile), { recursive: true });
  await fsp.writeFile(
    logFile,
    `java: ${java}\nargs:\n${redact(args, options.account.accessToken).join('\n')}\n\n`,
  );
  const child = spawn(java, args, {
    cwd: options.gameDir,
    detached: false,
    windowsHide: true,
    env: { ...process.env, JAVA_TOOL_OPTIONS: undefined, _JAVA_OPTIONS: undefined },
  });
  const tail = [];
  const collect = (buf) => {
    const text = buf.toString().split(options.account.accessToken).join('[token hidden]');
    tail.push(text);
    if (tail.length > 200) tail.shift();
    if (onLog) onLog(text);
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  child.on('exit', (code) => {
    fsp.appendFile(logFile, tail.join('')).catch(() => {});
    if (onExit) onExit(code, tail.join(''));
  });
  child.on('error', (err) => {
    if (onExit) onExit(-1, String(err));
  });
  return child;
}

module.exports = { buildCommand, startGame, LAUNCHER_NAME, LAUNCHER_VERSION };
