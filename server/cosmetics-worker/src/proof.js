// Checks a player's sign-in proof (launcher: src/core/mojang-proof.js) without asking Mojang, which refuses Cloudflare (403).
// Trust: the launcher sends Mojang's public keys, and they count only if their SHA-256 is on the lists below.
const CERT = ['4a3f31581c5b9bce0e53dd79a98d2da53fa5e116c3a16c3c36db991f152b2554', 'fd012be7ae5fb9974219f2d9dda1918f2174c1275db28beec555ed835d103f20'];
const PROFILE = ['4a3f31581c5b9bce0e53dd79a98d2da53fa5e116c3a16c3c36db991f152b2554', '061e6a5a8a5be4398a8b166592b664cc6f05fe803e0301d569fc4f3766f75113'];
const text = (s) => new TextEncoder().encode(s);
const bytes = (b64) => Uint8Array.from(atob(String(b64)), (c) => c.charCodeAt(0));
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function rsa(keyDer, hash, sig, data) {
  const key = await crypto.subtle.importKey('spki', keyDer, { name: 'RSASSA-PKCS1-v1_5', hash }, false, ['verify']);
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, data);
}
async function byMojang(keys, pins, sig, data) {
  for (const k of (Array.isArray(keys) ? keys : []).slice(0, 5)) {
    const d = bytes(k);
    if (pins.includes(hex(await crypto.subtle.digest('SHA-256', d))) && (await rsa(d, 'SHA-1', sig, data))) return true;
  }
  return false;
}

// -> { uuid, name } or { why }
export async function checkProof(p, now = Date.now(), pins = { cert: CERT, profile: PROFILE }) {
  try {
    const uuid = String(p.uuid || '');
    const expires = Number(p.expires);
    if (!/^[0-9a-f]{32}$/.test(uuid)) return { why: 'UUID' };
    if (!(Math.abs(now - Number(p.at)) < 5 * 60000)) return { why: 'TIME' };
    if (!(expires > now)) return { why: 'EXPIRED' };
    // Mojang signed: uuid (16 bytes) + expiry in ms (8 bytes) + the player's public key
    const key = bytes(p.key);
    const signed = new Uint8Array(24 + key.length);
    for (let i = 0; i < 16; i++) signed[i] = parseInt(uuid.slice(i * 2, i * 2 + 2), 16);
    new DataView(signed.buffer).setBigInt64(16, BigInt(expires));
    signed.set(key, 24);
    if (!(await byMojang(p.certKeys, pins.cert, bytes(p.keySig), signed))) return { why: 'CERT' };
    if (!(await rsa(key, 'SHA-256', bytes(p.sig), text(`creator-client-login:${uuid}:${Number(p.at)}`)))) return { why: 'SIGNATURE' };
    // the nick comes only from the profile signed by Mojang, so nobody can sign in under someone else's name
    if (!(await byMojang(p.profileKeys, pins.profile, bytes(p.profileSig), text(String(p.profile))))) return { why: 'PROFILE' };
    const prof = JSON.parse(atob(p.profile));
    if (prof.profileId !== uuid || !/^[A-Za-z0-9_]{1,16}$/.test(prof.profileName) || !(now - prof.timestamp < 2 * 86400000)) return { why: 'PROFILE' };
    return { uuid, name: prof.profileName };
  } catch {
    return { why: 'BAD' };
  }
}
