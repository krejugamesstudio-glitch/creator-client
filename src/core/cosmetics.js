'use strict';
// The cosmetics server: keeps how many mobs each player killed with the Midas statrack, so every Creator Client
// player sees the others' gold skins. Signing in works like joining a Minecraft server: the launcher tells Mojang
// "I join serverId X" with its own token and the server asks Mojang whether this player did. No token leaves.
// Kept free of Electron imports so it can be tested with plain Node.
const crypto = require('crypto');

const SESSION_SERVER = 'https://sessionserver.mojang.com';

function createCosmetics({ serverUrl, sessionServer = SESSION_SERVER }) {
  const base = String(serverUrl || '').replace(/\/+$/, '');

  async function join(account, serverId) {
    const res = await fetch(`${sessionServer}/session/minecraft/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: account.accessToken, selectedProfile: account.profile.id.replace(/-/g, ''), serverId }),
      signal: AbortSignal.timeout(15000),
    });
    if (res.status !== 204 && res.status !== 200) throw new Error(`join ${res.status}`);
  }

  // Sends your Midas kills (and whether you wear it) to the server.
  async function reportMidas(account, { kills, worn }) {
    if (!base || !account || !account.profile) return null;
    const serverId = crypto.randomBytes(16).toString('hex');
    await join(account, serverId);
    const res = await fetch(`${base}/api/midas/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: account.profile.name, serverId, kills: Math.max(0, Math.floor(kills) || 0), worn: Boolean(worn) }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`cosmetics ${res.status}`);
    return res.json();
  }

  // Every statrack at once: which one you wear and the kills of each (so others see Midas gold or the Glitch).
  async function reportStatracks(account, { worn, kills }) {
    if (!base || !account || !account.profile) return null;
    const serverId = crypto.randomBytes(16).toString('hex');
    await join(account, serverId);
    const clean = {};
    for (const [k, v] of Object.entries(kills || {})) clean[k] = Math.max(0, Math.floor(Number(v)) || 0);
    const res = await fetch(`${base}/api/statrack/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: account.profile.name, serverId, worn: String(worn || ''), kills: clean }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`cosmetics ${res.status}`);
    return res.json();
  }

  return { url: base, reportMidas, reportStatracks };
}

module.exports = { createCosmetics };
