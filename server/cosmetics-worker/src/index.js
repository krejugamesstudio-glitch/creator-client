// Creator Client cosmetics server.
//   POST /api/midas/report  {name, serverId, kills, worn}  - the launcher, signed in like a Minecraft server join
//   GET  /api/midas?ids=<uuid>,<uuid>...                    - the game: kills of the players around you who wear Midas
const SESSION = 'https://sessionserver.mojang.com/session/minecraft/hasJoined';
const HEX32 = /^[0-9a-f]{32}$/;

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra } });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (request.method === 'POST' && url.pathname === '/api/midas/report') return await report(request, env);
      if (request.method === 'GET' && url.pathname === '/api/midas') return await levels(request, url, env, ctx);
      if (url.pathname === '/api/health') return json({ ok: true });
      return json({ error: 'NOT_FOUND' }, 404);
    } catch (err) {
      return json({ error: 'SERVER', detail: String(err && err.message || err) }, 500);
    }
  },
};

async function report(request, env) {
  const body = await request.json().catch(() => null);
  const name = String((body && body.name) || '');
  const serverId = String((body && body.serverId) || '');
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name) || !/^[0-9a-f]{32}$/.test(serverId)) return json({ error: 'BAD_REQUEST' }, 400);
  // the same check a Minecraft server does: did this player really just "join" serverId with their own token?
  const res = await fetch(`${SESSION}?username=${encodeURIComponent(name)}&serverId=${serverId}`);
  if (res.status !== 200) return json({ error: 'UNAUTHORIZED' }, 401);
  const profile = await res.json();
  const uuid = String(profile.id || '').toLowerCase();
  if (!HEX32.test(uuid)) return json({ error: 'UNAUTHORIZED' }, 401);
  const kills = Math.max(0, Math.min(10000000, Math.floor(Number(body.kills) || 0)));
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
