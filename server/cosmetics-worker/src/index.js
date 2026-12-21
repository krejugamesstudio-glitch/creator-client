// Creator Client cosmetics server.
//   POST /api/statrack/report {name, serverId, worn, kills: {midas, glitch}} - the launcher, signed in like a server join
//   GET  /api/statrack?ids=<uuid>,...  - the game: {uuid: {s: statrack worn, k: its kills}} of the players around you
//   POST /api/midas/report, GET /api/midas - the same for Midas only (older launchers and mods)
// Card (wizytowka) and friends:
//   POST /api/auth {name, serverId}            -> {token}: signed in like a server join, the token lasts 30 days
//   PUT  /api/me {card, stats, equipped}       (token) your card, your badge numbers and what you wear
//   GET  /api/card?name=Nick                   anyone: a player's card (only players who use Creator Client have one)
//   GET  /api/friends                          (token) friends, requests, online, unread messages
//   POST /api/friends/add {name} | /accept {uuid} | /remove {uuid}   (token)
//   GET  /api/messages?with=<uuid>&after=<id>  (token) chat with a friend (only friends can write to each other)
//   POST /api/messages {to, body}              (token)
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
      if (url.pathname.startsWith('/api/') && SOCIAL[`${request.method} ${url.pathname}`]) {
        return await SOCIAL[`${request.method} ${url.pathname}`](request, url, env, ctx);
      }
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

// =================================================================================================================
// Card (wizytowka) and friends

// ---- swear-word filter (the same as src/core/badwords.js in the launcher) ----
// roots blocked anywhere inside a word (rare enough not to be in normal words)
const ROOTS = [
  'kurw', 'huj', 'jeb', 'pierdol', 'pierdal', 'pizd', 'kutas', 'dziwk', 'szmat', 'cwel', 'skurw', 'spierd', 'wypierd',
  'fuck', 'fvck', 'cunt', 'bitch', 'whore', 'asshole', 'motherf', 'pedofil', 'retard',
];
// roots that are often parts of normal words: blocked only as the start of a word
const STARTS = ['cipa', 'cipe', 'cipk', 'cipy', 'cipo', 'fiut', 'slut', 'porn', 'pussy', 'faggot', 'pedzio', 'pedal'];
// whole words only
const WORDS = ['qrwa', 'qurwa', 'dick', 'dicks', 'fag', 'fags', 'ass', 'cock', 'cocks', 'fck', 'fcking', 'wtf', 'kys', 'nazi', 'hitler'];
// with the double letters kept (so "night" is fine)
const RAW_ROOTS = ['nigg', 'shit'];

const LEET = { 0: 'o', 1: 'i', 2: 'z', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g', '!': 'i', '|': 'i', '@': 'a', $: 's', '+': 't', '€': 'e', '¡': 'i' };
// look-alike letters from other alphabets
const LOOK = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', к: 'k', і: 'i', ј: 'j', ѕ: 's', ԁ: 'd', ɡ: 'g', ı: 'i' };

function letters(text) {
  let s = String(text || '').toLowerCase().replace(/ł/g, 'l').replace(/ó/g, 'u');
  s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  return [...s].map((c) => LEET[c] || LOOK[c] || c).join('');
}

// the same word however it is spelled: q=k, v=w, ch=h, no stretched letters
function plain(word) {
  return word.replace(/q/g, 'k').replace(/v/g, 'w').replace(/ch/g, 'h').replace(/(.)\1+/g, '$1');
}

/** The words to check: every word, plus short pieces glued to their neighbours ("k u r w a", "ku rwa"). */
function candidates(text) {
  const tokens = letters(text).split(/[^a-z]+/).filter(Boolean);
  const out = [...tokens];
  for (let i = 0; i < tokens.length; i++) {
    let glued = tokens[i];
    for (let j = i + 1; j < tokens.length && (tokens[j - 1].length <= 2 || tokens[j].length <= 2); j++) {
      glued += tokens[j];
      out.push(glued);
    }
  }
  return out;
}

/** true when the text has a swear word in it */
function hasBadWords(text) {
  for (const raw of candidates(text)) {
    const w = plain(raw);
    if (RAW_ROOTS.some((r) => raw.includes(r))) return true;
    if (ROOTS.some((r) => w.includes(plain(r)))) return true;
    if (STARTS.some((r) => w.startsWith(plain(r)))) return true;
    if (WORDS.includes(raw) || WORDS.includes(w)) return true;
  }
  return false;
}


const DAY = 86400000;
const ONLINE_MS = 3 * 60 * 1000; // seen in the last 3 minutes = online
const STYLES = ['default', 'nether', 'ocean', 'end', 'gold', 'glitch'];
const PLATFORMS = { youtube: /^https:\/\/(www\.)?youtube\.com\/[A-Za-z0-9@_.\-\/]{1,100}$/, tiktok: /^https:\/\/(www\.)?tiktok\.com\/@[A-Za-z0-9_.]{1,40}$/ };
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const int = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
const randomToken = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function auth(request, env) {
  const m = /^Bearer ([0-9a-f]{48})$/.exec(request.headers.get('Authorization') || '');
  if (!m) return null;
  const row = await env.DB.prepare('SELECT uuid, name, created FROM sessions WHERE token = ?1').bind(m[1]).first();
  if (!row || Date.now() - row.created > 30 * DAY) return null;
  // "online" while the launcher talks to us (at most one write a minute)
  await env.DB.prepare('UPDATE profiles SET seen = ?2 WHERE uuid = ?1 AND seen < ?3').bind(row.uuid, Date.now(), Date.now() - 60000).run();
  return row;
}
const need = (fn) => async (request, url, env, ctx) => {
  const me = await auth(request, env);
  if (!me) return json({ error: 'UNAUTHORIZED' }, 401);
  return fn(request, url, env, ctx, me);
};

async function login(request, url, env) {
  const body = await request.json().catch(() => null);
  const v = await verifiedUuid(body);
  if (v.error) return v.error;
  const name = String(body.name);
  const token = randomToken();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE uuid = ?1 AND created < ?2').bind(v.uuid, now - 30 * DAY),
    env.DB.prepare('INSERT INTO sessions (token, uuid, name, created) VALUES (?1, ?2, ?3, ?4)').bind(token, v.uuid, name, now),
    env.DB.prepare(
      "INSERT INTO profiles (uuid, name, name_lc, card, stats, equipped, seen, updated) VALUES (?1, ?2, ?3, '{}', '{}', '{}', ?4, ?4) " +
        'ON CONFLICT(uuid) DO UPDATE SET name = excluded.name, name_lc = excluded.name_lc, seen = excluded.seen',
    ).bind(v.uuid, name, name.toLowerCase(), now),
  ]);
  return json({ token, uuid: v.uuid, name });
}

function cleanCard(c) {
  c = c && typeof c === 'object' ? c : {};
  const socials = [];
  for (const sItem of Array.isArray(c.socials) ? c.socials.slice(0, 3) : []) {
    const platform = String((sItem && sItem.platform) || '');
    const link = String((sItem && sItem.url) || '');
    const name = clean(sItem && sItem.name, 40);
    // a link must be the platform's own; an account without a link (TikTok gives only the display name) shows just its name
    if (PLATFORMS[platform] && (PLATFORMS[platform].test(link) || (!link && name))) socials.push({ platform, name, url: PLATFORMS[platform].test(link) ? link : '' });
  }
  const bio = clean(c.bio, 160);
  const pronouns = clean(c.pronouns, 24);
  // no swear words on a card, however they are spelled
  return { style: STYLES.includes(c.style) ? c.style : 'default', bio: hasBadWords(bio) ? '' : bio, pronouns: hasBadWords(pronouns) ? '' : pronouns, socials };
}

async function saveMe(request, url, env, ctx, me) {
  const body = await request.json().catch(() => ({}));
  const card = cleanCard(body.card);
  const st = body.stats || {};
  const stats = { playMinutes: int(st.playMinutes, 10000000), coinsSpent: int(st.coinsSpent, 100000000), gifts: int(st.gifts, 100000) };
  const eq = body.equipped || {};
  // the player's whole wardrobe (shown on the card like an inventory): item ids, and the kills of each statrack
  const inventory = (Array.isArray(eq.inventory) ? eq.inventory.slice(0, 60) : [])
    .filter((it) => it && /^[a-z0-9_-]{1,24}$/.test(String(it.id)))
    .map((it) => (it.kills != null ? { id: String(it.id), kills: int(it.kills, 10000000) } : { id: String(it.id) }));
  const equipped = { pet: clean(eq.pet, 20), statrack: clean(eq.statrack, 20), statrackKills: int(eq.statrackKills, 10000000), inventory };
  await env.DB.prepare('UPDATE profiles SET card = ?2, stats = ?3, equipped = ?4, updated = ?5, seen = ?5 WHERE uuid = ?1')
    .bind(me.uuid, JSON.stringify(card), JSON.stringify(stats), JSON.stringify(equipped), Date.now()).run();
  return json({ ok: true, card, stats, equipped });
}

function publicCard(row) {
  const parse = (x) => { try { return JSON.parse(x || '{}'); } catch { return {}; } };
  return { uuid: row.uuid, name: row.name, card: cleanCard(parse(row.card)), stats: parse(row.stats), equipped: parse(row.equipped),
    online: Date.now() - (row.seen || 0) < ONLINE_MS };
}

async function card(request, url, env) {
  const name = String(url.searchParams.get('name') || '').toLowerCase();
  const uuid = String(url.searchParams.get('uuid') || '').toLowerCase().replace(/-/g, '');
  if (!/^[a-z0-9_]{3,16}$/.test(name) && !HEX32.test(uuid)) return json({ error: 'BAD_REQUEST' }, 400);
  const row = HEX32.test(uuid)
    ? await env.DB.prepare('SELECT * FROM profiles WHERE uuid = ?1').bind(uuid).first()
    : await env.DB.prepare('SELECT * FROM profiles WHERE name_lc = ?1 ORDER BY seen DESC LIMIT 1').bind(name).first();
  if (!row) return json({ error: 'NOT_FOUND' }, 404);
  return json(publicCard(row));
}

async function friends(request, url, env, ctx, me) {
  const { results } = await env.DB.prepare(
    'SELECT f.friend, f.state, p.name, p.seen, p.equipped, ' +
      '(SELECT COUNT(*) FROM messages m WHERE m.sender = f.friend AND m.receiver = ?1 AND m.read = 0) AS unread, ' +
      '(SELECT MAX(id) FROM messages m WHERE (m.sender = f.friend AND m.receiver = ?1) OR (m.sender = ?1 AND m.receiver = f.friend)) AS last ' +
      'FROM friends f JOIN profiles p ON p.uuid = f.friend WHERE f.owner = ?1 ORDER BY f.state, p.name_lc',
  ).bind(me.uuid).all();
  const lastIds = (results || []).map((r) => r.last).filter(Boolean);
  const last = {};
  if (lastIds.length) {
    const marks = lastIds.map((_, i) => `?${i + 1}`).join(',');
    const msgs = await env.DB.prepare(`SELECT id, sender, body, created FROM messages WHERE id IN (${marks})`).bind(...lastIds).all();
    for (const m of msgs.results || []) last[m.id] = m;
  }
  const now = Date.now();
  return json({
    me: { uuid: me.uuid, name: me.name },
    friends: (results || []).map((r) => ({
      uuid: r.friend, name: r.name, state: r.state, online: now - (r.seen || 0) < ONLINE_MS, unread: r.unread || 0,
      last: r.last && last[r.last] ? { mine: last[r.last].sender === me.uuid, body: last[r.last].body.slice(0, 80), at: last[r.last].created } : null,
    })),
  });
}

async function addFriend(request, url, env, ctx, me) {
  const body = await request.json().catch(() => ({}));
  const name = String(body.name || '').toLowerCase();
  if (!/^[a-z0-9_]{3,16}$/.test(name)) return json({ error: 'BAD_NAME' }, 400);
  const other = await env.DB.prepare('SELECT uuid, name FROM profiles WHERE name_lc = ?1 ORDER BY seen DESC LIMIT 1').bind(name).first();
  if (!other) return json({ error: 'NOT_FOUND' }, 404); // only players who use Creator Client
  if (other.uuid === me.uuid) return json({ error: 'SELF' }, 400);
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM friends WHERE owner = ?1').bind(me.uuid).first();
  if ((count && count.n) >= 300) return json({ error: 'TOO_MANY' }, 400);
  const theirs = await env.DB.prepare('SELECT state FROM friends WHERE owner = ?1 AND friend = ?2').bind(other.uuid, me.uuid).first();
  const now = Date.now();
  if (theirs && theirs.state === 'out') {
    // they already asked you: you are friends now
    await env.DB.batch([
      env.DB.prepare("UPDATE friends SET state = 'friend' WHERE owner = ?1 AND friend = ?2").bind(other.uuid, me.uuid),
      env.DB.prepare("INSERT OR REPLACE INTO friends (owner, friend, state, created) VALUES (?1, ?2, 'friend', ?3)").bind(me.uuid, other.uuid, now),
    ]);
    return json({ ok: true, state: 'friend', name: other.name });
  }
  if (theirs && theirs.state === 'friend') return json({ ok: true, state: 'friend', name: other.name });
  await env.DB.batch([
    env.DB.prepare("INSERT OR REPLACE INTO friends (owner, friend, state, created) VALUES (?1, ?2, 'out', ?3)").bind(me.uuid, other.uuid, now),
    env.DB.prepare("INSERT OR REPLACE INTO friends (owner, friend, state, created) VALUES (?1, ?2, 'in', ?3)").bind(other.uuid, me.uuid, now),
  ]);
  return json({ ok: true, state: 'out', name: other.name });
}

async function acceptFriend(request, url, env, ctx, me) {
  const body = await request.json().catch(() => ({}));
  const uuid = String(body.uuid || '');
  const row = await env.DB.prepare("SELECT state FROM friends WHERE owner = ?1 AND friend = ?2").bind(me.uuid, uuid).first();
  if (!row || row.state !== 'in') return json({ error: 'NO_REQUEST' }, 400);
  await env.DB.batch([
    env.DB.prepare("UPDATE friends SET state = 'friend' WHERE owner = ?1 AND friend = ?2").bind(me.uuid, uuid),
    env.DB.prepare("UPDATE friends SET state = 'friend' WHERE owner = ?1 AND friend = ?2").bind(uuid, me.uuid),
  ]);
  return json({ ok: true });
}

async function removeFriend(request, url, env, ctx, me) {
  const body = await request.json().catch(() => ({}));
  const uuid = String(body.uuid || '');
  // removes the friendship, a request or an invitation both ways (the chat stays stored but nobody can write any more)
  await env.DB.batch([
    env.DB.prepare('DELETE FROM friends WHERE owner = ?1 AND friend = ?2').bind(me.uuid, uuid),
    env.DB.prepare('DELETE FROM friends WHERE owner = ?1 AND friend = ?2').bind(uuid, me.uuid),
  ]);
  return json({ ok: true });
}

async function areFriends(env, a, b) {
  const row = await env.DB.prepare("SELECT 1 AS ok FROM friends WHERE owner = ?1 AND friend = ?2 AND state = 'friend'").bind(a, b).first();
  return Boolean(row);
}

async function getMessages(request, url, env, ctx, me) {
  const other = String(url.searchParams.get('with') || '');
  const after = int(url.searchParams.get('after'), 1e15);
  if (!HEX32.test(other) || !(await areFriends(env, me.uuid, other))) return json({ error: 'NOT_FRIENDS' }, 403);
  const { results } = await env.DB.prepare(
    'SELECT id, sender, body, created FROM messages WHERE id > ?3 AND ((sender = ?1 AND receiver = ?2) OR (sender = ?2 AND receiver = ?1)) ORDER BY id DESC LIMIT 100',
  ).bind(me.uuid, other, after).all();
  await env.DB.prepare('UPDATE messages SET read = 1 WHERE sender = ?2 AND receiver = ?1 AND read = 0').bind(me.uuid, other).run();
  return json({ messages: (results || []).reverse().map((m) => ({ id: m.id, mine: m.sender === me.uuid, body: m.body, at: m.created })) });
}

async function sendMessage(request, url, env, ctx, me) {
  const body = await request.json().catch(() => ({}));
  const to = String(body.to || '');
  const text = clean(body.body, 500);
  if (!text) return json({ error: 'EMPTY' }, 400);
  if (!HEX32.test(to) || !(await areFriends(env, me.uuid, to))) return json({ error: 'NOT_FRIENDS' }, 403);
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM messages WHERE sender = ?1 AND created > ?2').bind(me.uuid, Date.now() - 60000).first();
  if ((recent && recent.n) >= 20) return json({ error: 'SLOW_DOWN' }, 429);
  const r = await env.DB.prepare('INSERT INTO messages (sender, receiver, body, created, read) VALUES (?1, ?2, ?3, ?4, 0)').bind(me.uuid, to, text, Date.now()).run();
  return json({ ok: true, id: r.meta && r.meta.last_row_id });
}

const SOCIAL = {
  'POST /api/auth': login,
  'PUT /api/me': need(saveMe),
  'GET /api/card': card,
  'GET /api/friends': need(friends),
  'POST /api/friends/add': need(addFriend),
  'POST /api/friends/accept': need(acceptFriend),
  'POST /api/friends/remove': need(removeFriend),
  'GET /api/messages': need(getMessages),
  'POST /api/messages': need(sendMessage),
};
