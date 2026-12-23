'use strict';
// The cosmetics server: keeps how many mobs each player killed with the Midas statrack, so every Creator Client
// player sees the others' gold skins. Signing in uses a proof signed by Mojang (mojang-proof.js). No token leaves.
// Kept free of Electron imports so it can be tested with plain Node.
const { mojangProof } = require('./mojang-proof');

function createCosmetics({ serverUrl }) {
  const base = String(serverUrl || '').replace(/\/+$/, '');

  // Every statrack at once: which one you wear and the kills of each (so others see Midas gold or the Glitch).
  async function reportStatracks(account, { worn, kills }) {
    if (!base || !account || !account.profile) return null;
    const proof = await mojangProof(account, base);
    const clean = {};
    for (const [k, v] of Object.entries(kills || {})) clean[k] = Math.max(0, Math.floor(Number(v)) || 0);
    const res = await fetch(`${base}/api/statrack/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proof, worn: String(worn || ''), kills: clean }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`cosmetics ${res.status}`);
    return res.json();
  }

  return { url: base, reportStatracks };
}

module.exports = { createCosmetics };
