// Creator Client cosmetics server.
//   POST /api/statrack/report {name, serverId, worn, kills: {midas, glitch}} - the launcher, signed in like a server join
//   GET  /api/statrack?ids=<uuid>,...  - the game: {uuid: {s: statrack worn, k: its kills}} of the players around you
//   POST /api/midas/report, GET /api/midas - the same for Midas only (older launchers and mods)
const SESSION = 'https://sessionserver.mojang.com/session/minecraft/hasJoined';
const HEX32 = /^[0-9a-f]{32}$/;
const STATRACKS = ['midas', 'glitch'];

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra } });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (request.method === 'POST' && url.pathname === '/api/midas/report') return await report(request, env);
      if (request.method === 'GET' && url.pathname === '/api/midas') return await levels(request, url, env, ctx);
      if (request.method === 'POST' && url.pathname === '/api/statrack/report') return await reportAll(request, env);
      if (request.method === 'GET' && url.pathname === '/api/statrack') return await statracks(url, env, ctx);
      if (url.pathname === '/api/health') return json({ ok: true });
      return json({ error: 'NOT_FOUND' }, 404);
    } catch (err) {
      return json({ error: 'SERVER', detail: String(err && err.message || err) }, 500);
    }
  },
};

// the same check a Minecraft server does: did this player really just "join" serverId with their own token?
async function verifiedUuid(body) {
  const name = String((body && body.name) || '');
  const serverId = String((body && body.serverId) || '');
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name) || !/^[0-9a-f]{32}$/.test(serverId)) return { error: json({ error: 'BAD_REQUEST' }, 400) };
  const res = await fetch(`${SESSION}?username=${encodeURIComponent(name)}&serverId=${serverId}`);
  if (res.status !== 200) return { error: json({ error: 'UNAUTHORIZED' }, 401) };
  const profile = await res.json();
  const uuid = String(profile.id || '').toLowerCase();
  if (!HEX32.test(uuid)) return { error: json({ error: 'UNAUTHORIZED' }, 401) };
  return { uuid };
}

const clampKills = (n) => Math.max(0, Math.min(10000000, Math.floor(Number(n) || 0)));

async function report(request, env) {
  const body = await request.json().catch(() => null);
  const v = await verifiedUuid(body);
  if (v.error) return v.error;
  const uuid = v.uuid;
  const kills = clampKills(body.kills);
  const worn = body.worn ? 1 : 0;
  await env.DB.prepare(
    'INSERT INTO midas (uuid, kills, worn, updated) VALUES (?1, ?2, ?3, ?4) ' +
      'ON CONFLICT(uuid) DO UPDATE SET kills = excluded.kills, worn = excluded.worn, updated = excluded.updated',
  ).bind(uuid, kills, worn, Date.now()).run();
  return json({ ok: true, uuid, kills, worn: Boolean(worn) });
}

async function levels(request, url, env, ctx) {
  const ids = [...new Set(String(url.searchParams.get('ids') || '').toLowerCase().split(',').filter((x) => HEX32.test(x)))].slice(0, 100);
  if (!ids.length) return json({});
  // the same list asked again within 30 s comes from the cache (keeps the database reads low)
  const cacheKey = new Request(`${url.origin}/api/midas?ids=${ids.sort().join(',')}`);
  const cache = caches.default;
  const hit = await cache.match(cacheKey);
  if (hit) return hit;
  const marks = ids.map((_, i) => `?${i + 1}`).join(',');
  const { results } = await env.DB.prepare(`SELECT uuid, kills FROM midas WHERE worn = 1 AND kills >= 10 AND uuid IN (${marks})`).bind(...ids).all();
  const out = {};
  for (const r of results || []) out[r.uuid] = r.kills;
  const response = json(out, 200, { 'Cache-Control': 'public, max-age=30' });
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

// Every statrack at once: which one is worn and the kills of each.
async function reportAll(request, env) {
  const body = await request.json().catch(() => null);
  const v = await verifiedUuid(body);
  if (v.error) return v.error;
  const worn = STATRACKS.includes(body.worn) ? body.worn : '';
  const kills = body.kills && typeof body.kills === 'object' ? body.kills : {};
  const midas = clampKills(kills.midas), glitch = clampKills(kills.glitch);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO statracks (uuid, worn, midas, glitch, updated) VALUES (?1, ?2, ?3, ?4, ?5) ' +
        'ON CONFLICT(uuid) DO UPDATE SET worn = excluded.worn, midas = excluded.midas, glitch = excluded.glitch, updated = excluded.updated',
    ).bind(v.uuid, worn, midas, glitch, now),
    // keeps older mods (they read only /api/midas) showing the gold
    env.DB.prepare(
      'INSERT INTO midas (uuid, kills, worn, updated) VALUES (?1, ?2, ?3, ?4) ' +
        'ON CONFLICT(uuid) DO UPDATE SET kills = excluded.kills, worn = excluded.worn, updated = excluded.updated',
    ).bind(v.uuid, midas, worn === 'midas' ? 1 : 0, now),
  ]);
  return json({ ok: true, uuid: v.uuid, worn, kills: { midas, glitch } });
}

async function statracks(url, env, ctx) {
  const ids = [...new Set(String(url.searchParams.get('ids') || '').toLowerCase().split(',').filter((x) => HEX32.test(x)))].slice(0, 100);
  if (!ids.length) return json({});
  const cacheKey = new Request(`${url.origin}/api/statrack?ids=${ids.sort().join(',')}`);
  const cache = caches.default;
  const hit = await cache.match(cacheKey);
  if (hit) return hit;
  const marks = ids.map((_, i) => `?${i + 1}`).join(',');
  const { results } = await env.DB.prepare(`SELECT uuid, worn, midas, glitch FROM statracks WHERE worn != '' AND uuid IN (${marks})`).bind(...ids).all();
  const out = {};
  for (const r of results || []) {
    const k = r.worn === 'midas' ? r.midas : r.worn === 'glitch' ? r.glitch : 0;
    if (k > 0) out[r.uuid] = { s: r.worn, k };
  }
  const response = json(out, 200, { 'Cache-Control': 'public, max-age=30' });
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}
