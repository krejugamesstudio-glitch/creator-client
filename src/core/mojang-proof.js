'use strict';
// Proves to our server who the player is, without the server asking Mojang (Mojang refuses Cloudflare with 403).
// Mojang gives every player a signed key pair (the one used for signed chat). The launcher signs a short message with
// it, and adds the player's profile signed by Mojang (that is where the nick comes from). The server checks both
// signatures by itself. The Minecraft token and the private key never leave the launcher.
const crypto = require('crypto');

const SERVICES = 'https://api.minecraftservices.com';
const SESSION_SERVER = 'https://sessionserver.mojang.com';
const plainId = (id) => String(id).replace(/-/g, '').toLowerCase();
const der = (pem) => String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
let cert = null; // kept in memory only

async function getJson(url, step, opts = {}) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw Object.assign(new Error(`${step} ${res.status}`), { code: step, status: res.status });
  return res.json();
}

// Mojang labels the key "RSA PRIVATE KEY", but what is inside is PKCS#8
function readPrivate(key) {
  try {
    return crypto.createPrivateKey({ key, format: 'der', type: 'pkcs8' });
  } catch {
    return crypto.createPrivateKey({ key, format: 'der', type: 'pkcs1' });
  }
}

async function certificate(account, uuid) {
  if (cert && cert.uuid === uuid && cert.expires - Date.now() > 10 * 60000) return cert;
  const r = await getJson(`${SERVICES}/player/certificates`, 'CERT_FAILED', { method: 'POST', headers: { Authorization: `Bearer ${account.accessToken}`, 'Content-Type': 'application/json' } });
  cert = {
    uuid,
    expires: Date.parse(r.expiresAt),
    publicKey: der(r.keyPair.publicKey),
    privateKey: readPrivate(Buffer.from(der(r.keyPair.privateKey), 'base64')),
    signature: r.publicKeySignatureV2,
  };
  return cert;
}

async function mojangProof(account, base) {
  const uuid = plainId(account.profile.id);
  const [c, keys, profile, health] = await Promise.all([
    certificate(account, uuid),
    getJson(`${SERVICES}/publickeys`, 'KEYS_FAILED'),
    getJson(`${SESSION_SERVER}/session/minecraft/profile/${uuid}?unsigned=false`, 'PROFILE_FAILED'),
    getJson(`${base}/api/health`, 'OFFLINE'), // the server's clock: a wrong clock in Windows must not break signing in
  ]);
  const textures = (profile.properties || []).find((p) => p.name === 'textures') || {};
  const at = Number(health.now) || Date.now();
  return {
    uuid, at,
    key: c.publicKey, expires: c.expires, keySig: c.signature,
    sig: crypto.sign('sha256', Buffer.from(`creator-client-login:${uuid}:${at}`), c.privateKey).toString('base64'),
    profile: textures.value, profileSig: textures.signature,
    certKeys: (keys.playerCertificateKeys || []).map((k) => k.publicKey),
    profileKeys: (keys.profilePropertyKeys || []).map((k) => k.publicKey),
  };
}

module.exports = { mojangProof };
