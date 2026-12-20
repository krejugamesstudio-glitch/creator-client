'use strict';
// Evaluates the "rules" blocks used in Mojang version files (OS, architecture, features).
const os = require('os');

function osName() {
  if (process.platform === 'win32') return 'windows';
  if (process.platform === 'darwin') return 'osx';
  return 'linux';
}

function ruleMatches(rule, features) {
  if (rule.os) {
    if (rule.os.name && rule.os.name !== osName()) return false;
    if (rule.os.arch) {
      // Mojang uses "x86" to mean a 32-bit system.
      const is32 = process.arch === 'ia32';
      if (rule.os.arch === 'x86' && !is32) return false;
      if (rule.os.arch !== 'x86' && rule.os.arch !== process.arch) return false;
    }
    if (rule.os.version) {
      try {
        if (!new RegExp(rule.os.version).test(os.release())) return false;
      } catch {
        return false;
      }
    }
  }
  if (rule.features) {
    for (const [key, value] of Object.entries(rule.features)) {
      if (Boolean(features[key]) !== value) return false;
    }
  }
  return true;
}

function allowed(rules, features = {}) {
  if (!rules || rules.length === 0) return true;
  let result = false;
  for (const rule of rules) {
    if (ruleMatches(rule, features)) result = rule.action === 'allow';
  }
  return result;
}

module.exports = { allowed, osName };
