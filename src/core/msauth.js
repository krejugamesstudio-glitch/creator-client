'use strict';
// Microsoft -> Xbox Live -> XSTS -> Minecraft sign-in chain (no Electron here, so it can be tested).
const crypto = require('crypto');
const { fetchWithRetry } = require('./net');

const AUTHORIZE_URL = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize';
const TOKEN_URL = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token';
const REDIRECT_URI = 'https://login.microsoftonline.com/common/oauth2/nativeclient';
const SCOPE = 'XboxLive.signin offline_access';

class AuthError extends Error {
  constructor(code, detail) {
    super(code);
    this.code = code;
    this.detail = detail;
  }
}

function base64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// PKCE pair + the URL to open in the sign-in window.
function createAuthRequest(clientId) {
  const verifier = base64url(crypto.randomBytes(32));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  const state = base64url(crypto.randomBytes(16));
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    scope: SCOPE,
    prompt: 'select_account',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
  });
  return { url: `${AUTHORIZE_URL}?${params}`, verifier, state };
}

// Reads the result from the redirect URL. Returns { code } or throws.
function parseRedirect(url, expectedState) {
  const u = new URL(url);
  const error = u.searchParams.get('error');
  if (error) {
    throw new AuthError(error === 'access_denied' ? 'LOGIN_CANCELLED' : 'MS_LOGIN_FAILED', u.searchParams.get('error_description'));
  }
  if (expectedState && u.searchParams.get('state') !== expectedState) throw new AuthError('MS_LOGIN_FAILED', 'state mismatch');
  const code = u.searchParams.get('code');
  if (!code) throw new AuthError('MS_LOGIN_FAILED', 'no code');
  return { code };
}

async function postForm(url, data) {
  const res = await fetchWithRetry(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(data).toString(),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthError('MS_LOGIN_FAILED', json.error_description || json.error || `HTTP ${res.status}`);
  return json;
}

async function postJson(url, body, headers = {}) {
  const res = await fetchWithRetry(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, json };
}

async function exchangeCode(clientId, code, verifier) {
  return postForm(TOKEN_URL, {
    client_id: clientId,
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: verifier,
    scope: SCOPE,
  });
}

async function refreshMicrosoft(clientId, refreshToken) {
  return postForm(TOKEN_URL, {
    client_id: clientId,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    redirect_uri: REDIRECT_URI,
    scope: SCOPE,
  });
}

const XSTS_ERRORS = {
  2148916233: 'NO_XBOX_ACCOUNT',
  2148916235: 'XBOX_REGION_BLOCKED',
  2148916236: 'XBOX_ADULT_VERIFICATION',
  2148916237: 'XBOX_ADULT_VERIFICATION',
  2148916238: 'CHILD_ACCOUNT',
};

// Turns a Microsoft access token into a Minecraft session + profile.
async function minecraftFromMicrosoft(msAccessToken) {
  const xbl = await postJson('https://user.auth.xboxlive.com/user/authenticate', {
    Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: `d=${msAccessToken}` },
    RelyingParty: 'http://auth.xboxlive.com',
    TokenType: 'JWT',
  });
  if (!xbl.ok) throw new AuthError('XBOX_FAILED', `XBL HTTP ${xbl.status}`);
  const uhs = xbl.json.DisplayClaims.xui[0].uhs;

  const xsts = await postJson('https://xsts.auth.xboxlive.com/xsts/authorize', {
    Properties: { SandboxId: 'RETAIL', UserTokens: [xbl.json.Token] },
    RelyingParty: 'rp://api.minecraftservices.com/',
    TokenType: 'JWT',
  });
  if (!xsts.ok) {
    throw new AuthError(XSTS_ERRORS[xsts.json.XErr] || 'XBOX_FAILED', `XSTS ${xsts.status} ${xsts.json.XErr || ''}`);
  }
  const claims = xsts.json.DisplayClaims.xui[0];

  const mc = await postJson('https://api.minecraftservices.com/authentication/login_with_xbox', {
    identityToken: `XBL3.0 x=${uhs};${xsts.json.Token}`,
  });
  if (mc.status === 403) throw new AuthError('APP_NOT_APPROVED', 'Minecraft API returned 403');
  if (!mc.ok) throw new AuthError('MINECRAFT_LOGIN_FAILED', `HTTP ${mc.status}`);

  const accessToken = mc.json.access_token;
  const profileRes = await fetchWithRetry('https://api.minecraftservices.com/minecraft/profile', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (profileRes.status === 404) throw new AuthError('NO_MINECRAFT', 'This account does not own Minecraft: Java Edition');
  if (!profileRes.ok) throw new AuthError('MINECRAFT_LOGIN_FAILED', `profile HTTP ${profileRes.status}`);
  const profile = await profileRes.json();

  return {
    accessToken,
    expiresAt: Date.now() + (mc.json.expires_in || 86400) * 1000,
    xuid: claims.xid || '0',
    profile: { id: profile.id, name: profile.name, skins: profile.skins || [], capes: profile.capes || [] },
  };
}

function dashedUuid(id) {
  const s = id.replace(/-/g, '');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

module.exports = {
  AuthError,
  REDIRECT_URI,
  createAuthRequest,
  parseRedirect,
  exchangeCode,
  refreshMicrosoft,
  minecraftFromMicrosoft,
  dashedUuid,
};
