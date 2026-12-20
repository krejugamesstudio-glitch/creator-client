'use strict';
// Shop and profile-code backends can be configured independently.
// The launcher never adds coins itself in this mode – the server does it after Stripe confirms the payment.
// Kept free of Electron imports so it can be tested with plain Node.

const SESSION_SERVER = 'https://sessionserver.mojang.com';

class ShopError extends Error {
  constructor(code, detail) {
    super(detail || code);
    this.code = code;
  }
}

function createShop({
  serverUrl,
  profileServerUrl = serverUrl,
  getAccount,
  loadSession,
  saveSession,
  loadProfileSession = loadSession,
  saveProfileSession = saveSession,
  sessionServer = SESSION_SERVER,
}) {
  const base = String(serverUrl || '').replace(/\/+$/, '');
  const profileBase = String(profileServerUrl || '').replace(/\/+$/, '');
  let shopInfo = null;

  async function call(method, path, body, session) {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new ShopError(data.error === 'UNAUTHORIZED' ? 'SESSION' : data.error || 'UNAUTHORIZED');
    // a named error from our server (e.g. MOJANG_UNAVAILABLE) is passed on as it is
    if (!res.ok) throw new ShopError(typeof data.error === 'string' && data.error ? data.error : 'SHOP_SERVER', `HTTP ${res.status}${data.status !== undefined ? ` mojang ${data.status}` : ''}`);
    return data;
  }

  async function profileCall(method, path, body, session) {
    const res = await fetch(profileBase + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new ShopError(data.error === 'UNAUTHORIZED' ? 'SESSION' : data.error || 'UNAUTHORIZED');
    // a named error from our server (e.g. MOJANG_UNAVAILABLE) is passed on as it is
    if (!res.ok) throw new ShopError(typeof data.error === 'string' && data.error ? data.error : 'SHOP_SERVER', `HTTP ${res.status}${data.status !== undefined ? ` mojang ${data.status}` : ''}`);
    return data;
  }

  // Sign in the same way a Minecraft server checks players: the launcher tells Mojang "I join serverId X"
  // with its own token, and our server asks Mojang whether this player really did. No token leaves for our server.
  // Tells Mojang "this player joins serverId X" with the launcher's own token. Each refusal gets its own
  // error code, so the launcher can say what really went wrong instead of always asking to sign in again.
  async function joinMojang(account, serverId) {
    const join = await fetch(`${sessionServer}/session/minecraft/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: account.accessToken, selectedProfile: account.profile.id.replace(/-/g, ''), serverId }),
      signal: AbortSignal.timeout(15000),
    });
    if (join.status === 204 || join.status === 200) return;
    const body = await join.json().catch(() => ({}));
    const kind = String((body && (body.error || body.path)) || '');
    if (/InsufficientPrivileges/i.test(kind)) throw new ShopError('MULTIPLAYER_OFF', `join ${join.status} ${kind}`);
    if (join.status === 429) throw new ShopError('TOO_MANY', 'join 429');
    if (join.status === 401 || join.status === 403 || /ForbiddenOperation|Unauthorized/i.test(kind)) throw new ShopError('TOKEN_INVALID', `join ${join.status} ${kind}`);
    throw new ShopError('JOIN_FAILED', `join ${join.status} ${kind}`);
  }

  // Sign in to one of our servers the way a Minecraft server checks players: the server asks Mojang whether
  // this player really joined. No token goes to our server. A stale Minecraft token is refreshed once.
  async function signIn(callFn, save) {
    let account = await getAccount();
    if (!account || !account.profile) throw new ShopError('LOGIN_REQUIRED');
    const { serverId } = await callFn('POST', '/api/auth/challenge');
    try {
      await joinMojang(account, serverId);
    } catch (err) {
      if (err.code !== 'TOKEN_INVALID') throw err;
      account = await getAccount({ force: true });
      if (!account || !account.profile) throw new ShopError('LOGIN_REQUIRED');
      await joinMojang(account, serverId);
    }
    let res;
    try {
      res = await callFn('POST', '/api/auth/login', { name: account.profile.name, serverId });
    } catch (err) {
      // we are signed in, but the server could not confirm it with Mojang
      if (err.code === 'LOGIN_REQUIRED' || err.code === 'UNAUTHORIZED' || err.code === 'NOT_JOINED') throw new ShopError('NOT_VERIFIED', `${err.code} ${err.message}`);
      throw err;
    }
    if (!res || !res.session) throw new ShopError('NOT_VERIFIED', 'no session');
    const saved = { session: res.session, uuid: res.uuid };
    save(saved);
    return saved;
  }
  const login = () => signIn(call, saveSession);

  async function authed(method, path, body) {
    const account = await getAccount();
    if (!account || !account.profile) throw new ShopError('LOGIN_REQUIRED');
    let s = loadSession();
    const uuid = account.profile.id.replace(/-/g, '').toLowerCase();
    if (!s || !s.session || s.uuid !== uuid) s = await login();
    try {
      return await call(method, path, body, s.session);
    } catch (err) {
      if (err.code !== 'SESSION') throw err;
      s = await login(); // the session expired: sign in again once
      return call(method, path, body, s.session);
    }
  }

  // Profile sharing uses its own backend URL and saved session. This lets profile codes work
  // without enabling the shop/wallet backend.


  async function info() {
    if (!shopInfo) shopInfo = await call('GET', '/api/shop');
    return shopInfo;
  }

  // Ask the server for a Stripe Payment Link. The server attaches an opaque, one-time reference;
  // Stripe webhook fulfillment credits coins only after payment is confirmed.
  async function checkout(offer) {
    const result = await authed('POST', '/api/checkout', { offer });
    const url = String(result.url || '');
    let parsed;
    try { parsed = new URL(url); } catch { throw new ShopError('SHOP_SERVER', 'invalid checkout URL'); }
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'buy.stripe.com') throw new ShopError('SHOP_SERVER', 'invalid checkout host');
    return url;
  }
  // shared profiles: the server keeps the recipe (version + Modrinth mods) under a short code
  async function getShared(code) {
    const clean = String(code || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (clean.length !== 8) throw new ShopError('BAD_CODE');
    const res = await fetch(`${profileBase}/api/profiles/code/${clean}`, { signal: AbortSignal.timeout(15000) });
    if (res.status === 404) throw new ShopError('BAD_CODE');
    if (!res.ok) throw new ShopError('SHOP_SERVER', `HTTP ${res.status}`);
    return res.json();
  }

  return {
    enabled: Boolean(base),
    profilesEnabled: Boolean(profileBase),
    // profile codes need no sign-in: the recipe carries the profile's own secret edit key
    shareProfile: (recipe) => profileCall('POST', '/api/profiles/share', recipe),
    getShared,
    wallet: () => authed('GET', '/api/wallet'),
    gift: () => authed('POST', '/api/gift'),
    promo: (code) => authed('POST', '/api/promo', { code }),
    checkout,
    login,
  };
}

module.exports = { createShop, ShopError };
