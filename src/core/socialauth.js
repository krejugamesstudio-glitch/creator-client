'use strict';
// Real sign-in for linked accounts (YouTube, TikTok, Kick, Instagram).
// The player signs in on the platform's own page, so nobody can link someone else's channel.
// Only the public identity (name, link) is kept; access tokens are thrown away right after.
const http = require('http');
const crypto = require('crypto');
const { fetchWithRetry } = require('./net');

const LOOPBACK_PORT = 45873;
const CALLBACK_PATH = '/callback/';

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function pkce(encoding) {
  const verifier = b64url(crypto.randomBytes(48)); // 64 chars, only unreserved characters
  const hash = crypto.createHash('sha256').update(verifier).digest();
  // TikTok's desktop flow wants the SHA-256 as hex; everyone else uses base64url.
  return { verifier, challenge: encoding === 'hex' ? hash.toString('hex') : b64url(hash) };
}

class SocialError extends Error {
  constructor(code, detail) {
    super(code);
    this.code = code;
    this.detail = detail;
  }
}

async function postForm(url, data) {
  const res = await fetchWithRetry(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(data).toString(),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new SocialError('SOCIAL_LOGIN_FAILED', json.error_description || json.error || `HTTP ${res.status}`);
  return json;
}

async function getJsonAuth(url, token) {
  const res = await fetchWithRetry(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new SocialError('SOCIAL_LOGIN_FAILED', `HTTP ${res.status}`);
  return json;
}

// ---------- providers ----------
const PROVIDERS = {
  youtube: {
    configured: (c) => Boolean(c && c.clientId),
    challenge: 'base64url',
    authorizeUrl: (c, redirectUri, state, challenge) =>
      `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
        client_id: c.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'https://www.googleapis.com/auth/youtube.readonly',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        state,
        prompt: 'select_account',
      })}`,
    async identity(c, code, verifier, redirectUri, urls = {}) {
      const token = await postForm(urls.token || 'https://oauth2.googleapis.com/token', {
        client_id: c.clientId,
        client_secret: c.clientSecret || '',
        code,
        code_verifier: verifier,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
      });
      const data = await getJsonAuth(urls.profile || 'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', token.access_token);
      const ch = data.items && data.items[0];
      if (!ch) throw new SocialError('SOCIAL_NO_CHANNEL');
      const custom = ch.snippet.customUrl || '';
      return {
        name: ch.snippet.title,
        handle: custom.startsWith('@') ? custom : custom ? `@${custom}` : ch.snippet.title,
        url: custom ? `https://www.youtube.com/${custom.startsWith('@') ? custom : `@${custom}`}` : `https://www.youtube.com/channel/${ch.id}`,
        id: ch.id,
      };
    },
  },

  tiktok: {
    configured: (c) => Boolean(c && c.clientKey),
    challenge: 'hex',
    authorizeUrl: (c, redirectUri, state, challenge) =>
      `https://www.tiktok.com/v2/auth/authorize/?${new URLSearchParams({
        client_key: c.clientKey,
        scope: 'user.info.basic',
        response_type: 'code',
        redirect_uri: redirectUri,
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
      })}`,
    async identity(c, code, verifier, redirectUri, urls = {}) {
      const token = await postForm(urls.token || 'https://open.tiktokapis.com/v2/oauth/token/', {
        client_key: c.clientKey,
        client_secret: c.clientSecret || '',
        code,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        code_verifier: verifier,
      });
      const data = await getJsonAuth(urls.profile || 'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name', token.access_token);
      const user = data.data && data.data.user;
      if (!user) throw new SocialError('SOCIAL_LOGIN_FAILED', 'no user');
      // The @username needs an extra approved scope; until then the display name is shown.
      return { name: user.display_name, handle: user.display_name, url: '', id: user.open_id };
    },
  },

  kick: {
    configured: (c) => Boolean(c && c.clientId),
    challenge: 'base64url',
    authorizeUrl: (c, redirectUri, state, challenge) =>
      `https://id.kick.com/oauth/authorize?${new URLSearchParams({
        response_type: 'code',
        client_id: c.clientId,
        redirect_uri: redirectUri,
        scope: 'user:read',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        state,
      })}`,
    async identity(c, code, verifier, redirectUri, urls = {}) {
      const token = await postForm(urls.token || 'https://id.kick.com/oauth/token', {
        grant_type: 'authorization_code',
        client_id: c.clientId,
        client_secret: c.clientSecret || '',
        redirect_uri: redirectUri,
        code_verifier: verifier,
        code,
      });
      const data = await getJsonAuth(urls.profile || 'https://api.kick.com/public/v1/users', token.access_token);
      const user = data.data && data.data[0];
      if (!user) throw new SocialError('SOCIAL_LOGIN_FAILED', 'no user');
      return { name: user.name, handle: `@${user.name}`, url: `https://kick.com/${encodeURIComponent(String(user.name).toLowerCase())}`, id: String(user.user_id || '') };
    },
  },

  instagram: {
    // Instagram only redirects to https addresses, so the launcher catches the redirect
    // inside its own window instead of a local server (see main.js).
    configured: (c) => Boolean(c && c.clientId && c.redirectUri),
    usesWindow: true,
    authorizeUrl: (c, redirectUri, state) =>
      `https://www.instagram.com/oauth/authorize?${new URLSearchParams({
        client_id: c.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'instagram_business_basic',
        state,
      })}`,
    async identity(c, code, verifier, redirectUri, urls = {}) {
      const token = await postForm(urls.token || 'https://api.instagram.com/oauth/access_token', {
        client_id: c.clientId,
        client_secret: c.clientSecret || '',
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        code: code.replace(/#_$/, ''),
      });
      const res = await fetchWithRetry(
        urls.profile || `https://graph.instagram.com/me?fields=user_id,username&access_token=${encodeURIComponent(token.access_token)}`,
      );
      const user = await res.json().catch(() => ({}));
      if (!res.ok || !user.username) throw new SocialError('SOCIAL_LOGIN_FAILED', 'no user');
      return { name: user.username, handle: `@${user.username}`, url: `https://www.instagram.com/${user.username}`, id: String(user.user_id || user.id || '') };
    },
  },
};

// ---------- local callback server (system browser flow) ----------
const DONE_PAGE = (ok) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Creator Launcher</title>
<style>body{background:#101216;color:#eef1f6;font-family:Segoe UI,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}
div{border:2px solid #000;box-shadow:inset 0 0 0 2px #2c3240;background:#1b1f27;padding:28px 34px;text-align:center}
b{color:${ok ? '#6ee086' : '#ff8a8a'};font-size:20px}</style></head><body><div><b>${ok ? '✔ Polaczono / Connected' : '✖ Nie udalo sie / Failed'}</b>
<p>${ok ? 'Mozesz zamknac te karte i wrocic do launchera.<br>You can close this tab and go back to the launcher.' : 'Wroc do launchera i sprobuj ponownie.<br>Go back to the launcher and try again.'}</p></div></body></html>`;

/**
 * Opens the sign-in page in the player's browser and waits for the platform to send
 * the code back to http://127.0.0.1:45873/callback/.
 * Returns { code, verifier, redirectUri }. Rejects on timeout, error or cancel (abortSignal).
 */
function browserFlow({ provider, config, openBrowser, timeoutMs = 5 * 60 * 1000, port = LOOPBACK_PORT, signal }) {
  const p = PROVIDERS[provider];
  const { verifier, challenge } = pkce(p.challenge);
  const state = b64url(crypto.randomBytes(16));
  const redirectUri = `http://127.0.0.1:${port}${CALLBACK_PATH}`;
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      server.close();
      // Drop kept-alive browser connections, otherwise a second sign-in could reach this old server.
      setTimeout(() => server.closeAllConnections && server.closeAllConnections(), 200);
      fn(value);
    };
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, redirectUri);
      if (!url.pathname.startsWith(CALLBACK_PATH.replace(/\/$/, ''))) {
        res.writeHead(404, { Connection: 'close' }).end();
        return;
      }
      const ok = url.searchParams.get('state') === state && url.searchParams.get('code');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' }).end(DONE_PAGE(Boolean(ok)));
      if (url.searchParams.get('error')) finish(reject, new SocialError('SOCIAL_CANCELLED', url.searchParams.get('error')));
      else if (!ok) finish(reject, new SocialError('SOCIAL_LOGIN_FAILED', 'bad state'));
      else finish(resolve, { code: url.searchParams.get('code'), verifier, redirectUri });
    });
    const timer = setTimeout(() => finish(reject, new SocialError('SOCIAL_TIMEOUT')), timeoutMs);
    if (signal) signal.addEventListener('abort', () => finish(reject, new SocialError('SOCIAL_CANCELLED')));
    server.on('error', (err) => finish(reject, new SocialError('SOCIAL_PORT_BUSY', err.message)));
    server.listen(port, '127.0.0.1', () => {
      Promise.resolve(openBrowser(p.authorizeUrl(config, redirectUri, state, challenge))).catch((err) => finish(reject, err));
    });
  });
}

module.exports = { PROVIDERS, browserFlow, pkce, SocialError, LOOPBACK_PORT, CALLBACK_PATH };
