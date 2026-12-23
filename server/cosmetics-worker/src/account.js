// The Creator Client account: one private JSON per player (platforms, settings, wardrobe, profiles), read only by its owner.
// "rev" goes up with every save; a launcher that saves over an older one gets 409 and merges again.
const MAX = 400000;

export function makeAccount({ json }) {
  return {
    async get(request, url, env, ctx, me) {
      const row = await env.DB.prepare('SELECT data, rev FROM accounts WHERE uuid = ?1').bind(me.uuid).first();
      return json({ uuid: me.uuid, rev: row ? row.rev : 0, data: row ? JSON.parse(row.data) : null });
    },
    async put(request, url, env, ctx, me) {
      const raw = await request.text();
      if (raw.length > MAX) return json({ error: 'TOO_BIG' }, 413);
      let body = null;
      try { body = JSON.parse(raw); } catch { /* answered below */ }
      if (!body || body.uuid !== me.uuid || !body.data || typeof body.data !== 'object' || Array.isArray(body.data)) return json({ error: 'BAD_REQUEST' }, 400);
      const rev = Math.max(0, Math.floor(Number(body.rev) || 0));
      const data = JSON.stringify(body.data);
      const r = rev === 0
        ? await env.DB.prepare('INSERT INTO accounts (uuid, data, rev, updated) VALUES (?1, ?2, 1, ?3) ON CONFLICT(uuid) DO NOTHING').bind(me.uuid, data, Date.now()).run()
        : await env.DB.prepare('UPDATE accounts SET data = ?2, rev = rev + 1, updated = ?3 WHERE uuid = ?1 AND rev = ?4').bind(me.uuid, data, Date.now(), rev).run();
      if (!r.meta || r.meta.changes !== 1) return json({ conflict: true });
      return json({ ok: true, rev: rev + 1 });
    },
  };
}
