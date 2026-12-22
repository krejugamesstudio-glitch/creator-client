'use strict';
// Card (wizytowka), friends and chat on the cosmetics server.
// Signing in works like joining a Minecraft server (Mojang "join" with a random serverId, the server asks Mojang
// "hasJoined"), then the server hands out its own token for 30 days. The Minecraft token never leaves the launcher.
// Kept free of Electron imports so it can be tested with plain Node.
const crypto = require('crypto');

const SESSION_SERVER = 'https://sessionserver.mojang.com';

class SocialError extends Error {
  constructor(code, status) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

function createSocial({ serverUrl, getAccount, loadSession, saveSession, sessionServer = SESSION_SERVER }) {
  const base = String(serverUrl || '').replace(/\/+$/, '');
  let loggingIn = null;

  async function login(account) {
    const serverId = crypto.randomBytes(16).toString('hex');
    const join = await fetch(`${sessionServer}/session/minecraft/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: account.accessToken, selectedProfile: account.profile.id.replace(/-/g, ''), serverId }),
      signal: AbortSignal.timeout(15000),
    });
    if (join.status !== 204 && join.status !== 200) throw new SocialError('JOIN_FAILED', join.status);
    const res = await fetch(`${base}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: account.profile.name, serverId }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new SocialError('LOGIN_FAILED', res.status);
    const body = await res.json();
    const sess = { uuid: body.uuid, name: body.name, token: body.token, at: Date.now() };
    saveSession(sess);
    return sess;
  }

  // the saved token if it belongs to the account signed in now, otherwise a new one
  async function session(force) {
    const account = await getAccount();
    if (!account || !account.profile) throw new SocialError('NOT_LOGGED_IN', 0);
    const uuid = account.profile.id.replace(/-/g, '').toLowerCase();
    const saved = loadSession();
    if (!force && saved && saved.uuid === uuid && saved.token && Date.now() - (saved.at || 0) < 25 * 86400000) return saved;
    if (!loggingIn) loggingIn = login(account).finally(() => (loggingIn = null));
    return loggingIn;
  }

  async function call(method, path, body, { auth = true } = {}) {
    if (!base) throw new SocialError('OFFLINE', 0);
    for (let attempt = 0; attempt < 2; attempt++) {
      const headers = { 'Content-Type': 'application/json' };
      if (auth) headers.Authorization = `Bearer ${(await session(attempt > 0)).token}`;
      const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
      if (res.status === 401 && auth && attempt === 0) continue; // the token ran out: sign in again once
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new SocialError(data.error || `HTTP_${res.status}`, res.status);
      return data;
    }
    throw new SocialError('UNAUTHORIZED', 401);
  }

  const uuidOk = (u) => /^[0-9a-f]{32}$/.test(String(u || ''));
  return {
    enabled: Boolean(base),
    saveMe: (payload) => call('PUT', '/api/me', payload),
    card: (name) => {
      const n = String(name || '').trim();
      if (uuidOk(n.replace(/-/g, '').toLowerCase())) return call('GET', `/api/card?uuid=${n.replace(/-/g, '').toLowerCase()}`, null, { auth: false });
      if (!/^[A-Za-z0-9_]{3,16}$/.test(n)) return Promise.reject(new SocialError('BAD_NAME', 400));
      return call('GET', `/api/card?name=${encodeURIComponent(n)}`, null, { auth: false });
    },
    friends: () => call('GET', '/api/friends'),
    add: (name) => call('POST', '/api/friends/add', { name: String(name || '').trim() }),
    accept: (uuid) => call('POST', '/api/friends/accept', { uuid }),
    remove: (uuid) => call('POST', '/api/friends/remove', { uuid }),
    messages: (withUuid, after) => {
      if (!uuidOk(withUuid)) return Promise.reject(new SocialError('BAD_REQUEST', 400));
      return call('GET', `/api/messages?with=${withUuid}&after=${Math.max(0, Math.floor(Number(after) || 0))}`);
    },
    send: (to, body) => call('POST', '/api/messages', { to, body: String(body || '').slice(0, 500) }),
    // help tickets (Pomoc), staff panel and the bell
    tickets: () => call('GET', '/api/tickets'),
    newTicket: (topic, body, version, trail) => call('POST', '/api/tickets', { topic: String(topic || 'other'), body: String(body || '').slice(0, 1500), version, trail: String(trail || '').slice(0, 300) }),
    ticket: (id) => call('GET', `/api/tickets/${Math.floor(Number(id)) || 0}`),
    ticketAction: (id, action, body) => {
      if (!['messages', 'claim', 'close', 'reopen'].includes(action)) return Promise.reject(new SocialError('BAD_REQUEST', 400));
      return call('POST', `/api/tickets/${Math.floor(Number(id)) || 0}/${action}`, body ? { body: String(body).slice(0, 1500) } : {});
    },
    staffTickets: (closed) => call('GET', `/api/staff/tickets?status=${closed ? 'closed' : 'active'}`),
    staffList: () => call('GET', '/api/staff'),
    staffChange: (payload) => call('POST', '/api/staff', payload && payload.remove ? { remove: String(payload.remove) } : { name: String((payload && payload.name) || '') }),
    notifications: () => call('GET', '/api/notifications'),
    notificationsRead: () => call('POST', '/api/notifications/read', {}),
    status: () => call('GET', '/api/me/status'),
    staffWarn: (uuid, reason) => call('POST', '/api/staff/warn', { uuid: String(uuid || ''), reason: String(reason || '').slice(0, 120) }),
    staffUnwarn: (id) => call('POST', '/api/staff/unwarn', { id: Math.floor(Number(id)) || 0 }),
    staffWarnings: (uuid) => call('GET', `/api/staff/warnings?uuid=${String(uuid || '').replace(/[^0-9a-f]/g, '')}`),
    creo: (history, lang) => call('POST', '/api/creo', { history: (Array.isArray(history) ? history : []).slice(-8).map((m) => ({ me: Boolean(m && m.me), text: String((m && m.text) || '').slice(0, 600) })), lang }),
  };
}

// Badge tiers: each threshold reached gives a better badge (wood, stone, iron, gold, diamond, netherite).
const BADGE_TIERS = {
  playtime: [60, 600, 3000, 6000, 15000, 30000], // minutes in the game started from the launcher (1 h ... 500 h)
  coins: [100, 500, 1000, 2500, 5000, 10000], // coins spent
  gifts: [1, 7, 30, 60, 100, 365], // free gifts claimed
};
function badgeTier(kind, value) {
  const steps = BADGE_TIERS[kind] || [];
  let tier = 0;
  for (const s of steps) if ((Number(value) || 0) >= s) tier++;
  return tier; // 0 = none yet, 1..6
}

module.exports = { createSocial, SocialError, BADGE_TIERS, badgeTier };
