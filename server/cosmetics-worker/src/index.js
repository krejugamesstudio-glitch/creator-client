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

import { makeCreo } from './creo.js';
import { makeConsult } from './consult.js';
import { makeWarns } from './warns.js';
import { checkProof } from './proof.js';
import { makeAccount } from './account.js';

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
      const tk = /^\/api\/tickets\/(\d+)(?:\/(messages|claim|release|close|reopen|order|confirm))?$/.exec(url.pathname);
      if (tk) return await ticketRoute(request, url, env, ctx, Number(tk[1]), tk[2] || '');
      if (url.pathname.startsWith('/api/') && SOCIAL[`${request.method} ${url.pathname}`]) {
        return await SOCIAL[`${request.method} ${url.pathname}`](request, url, env, ctx);
      }
      if (url.pathname === '/api/health') return json({ ok: true, now: Date.now() });
      return json({ error: 'NOT_FOUND' }, 404);
    } catch (err) {
      return json({ error: 'SERVER', detail: String(err && err.message || err) }, 500);
    }
  },
};

// the same check a Minecraft server does: did this player really just "join" serverId with their own token?
async function verifiedUuid(body) {
  if (body && body.proof) { // 0.15.52+: signed by Mojang, checked here (Mojang answers 403 to Cloudflare below)
    const p = await checkProof(body.proof);
    return p.uuid ? p : { error: json({ error: 'UNAUTHORIZED', why: p.why }, 401) };
  }
  const name = String((body && body.name) || '');
  const serverId = String((body && body.serverId) || '');
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name) || !/^[0-9a-f]{32}$/.test(serverId)) return { error: json({ error: 'BAD_REQUEST' }, 400) };
  const res = await fetch(`${SESSION}?username=${encodeURIComponent(name)}&serverId=${serverId}`);
  if (res.status !== 200) return { error: json({ error: 'UNAUTHORIZED' }, 401) };
  const profile = await res.json();
  const uuid = String(profile.id || '').toLowerCase();
  if (!HEX32.test(uuid)) return { error: json({ error: 'UNAUTHORIZED' }, 401) };
  return { uuid, name };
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
    if (tokens[i] === 'ci' && (tokens[i + 1] || '').length > 1) continue; // "ci pomoc", "ci powiem" are ordinary Polish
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

/** the text with each swear word covered by stars of the same length (kurwa -> *****); word by word, simple spellings only */
function censor(text) {
  return String(text == null ? '' : text).replace(/[\p{L}\p{N}$@]+/gu, (word) => {
    const raw = letters(word).replace(/[^a-z]/g, '');
    if (!raw) return word;
    const w = plain(raw);
    const bad = RAW_ROOTS.some((r) => raw.includes(r)) || ROOTS.some((r) => w.includes(plain(r))) || STARTS.some((r) => w.startsWith(plain(r))) || WORDS.includes(raw) || WORDS.includes(w);
    return bad ? '*'.repeat([...word].length) : word;
  });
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
  // a permanent ban (6th warning) shuts the account out of everything but its own status
  if (url.pathname !== '/api/me/status' && (await warns.state(env, me.uuid)).banned) return json({ error: 'BANNED' }, 403);
  return fn(request, url, env, ctx, me);
};

async function login(request, url, env) {
  const body = await request.json().catch(() => null);
  const v = await verifiedUuid(body);
  if (v.error) return v.error;
  const name = v.name;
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
  const text = censor(clean(body.body, 500));
  if (!text) return json({ error: 'EMPTY' }, 400);
  if (!HEX32.test(to) || !(await areFriends(env, me.uuid, to))) return json({ error: 'NOT_FRIENDS' }, 403);
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM messages WHERE sender = ?1 AND created > ?2').bind(me.uuid, Date.now() - 60000).first();
  if ((recent && recent.n) >= 20) return json({ error: 'SLOW_DOWN' }, 429);
  const r = await env.DB.prepare('INSERT INTO messages (sender, receiver, body, created, read) VALUES (?1, ?2, ?3, ?4, 0)').bind(me.uuid, to, text, Date.now()).run();
  return json({ ok: true, id: r.meta && r.meta.last_row_id });
}

// =================================================================================================================
// Help tickets (Pomoc): a player writes to the staff from the launcher; staff take ("claim") a ticket and answer there.
// Notifications (the bell): new answers, a ticket taken or closed; for staff: new tickets.
const OWNER = 'bc8b6c89abdf43b8a991aee5e651f92a'; // Monaszi: the owner, can add and remove staff
const TICKET_TOPICS = ['start', 'login', 'order', 'code', 'cosmetics', 'mods', 'badge', 'friends', 'lag', 'bug', 'collab', 'other'];
async function staffOf(env, uuid) {
  if (uuid === OWNER) return { staff: true, owner: true };
  const row = await env.DB.prepare('SELECT 1 AS ok FROM staff WHERE uuid = ?1').bind(uuid).first();
  return { staff: Boolean(row), owner: false };
}
async function notify(env, uuid, kind, title, body, ticket) {
  await env.DB.prepare('INSERT INTO notifications (uuid, kind, title, body, ticket, created, read) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0)')
    .bind(uuid, kind, clean(title, 80), clean(body, 160), ticket || 0, Date.now()).run();
}
async function notifyStaff(env, kind, title, body, ticket, except) {
  const { results } = await env.DB.prepare('SELECT uuid FROM staff').all();
  const all = new Set([OWNER, ...(results || []).map((r) => r.uuid)]);
  for (const x of [].concat(except)) all.delete(x);
  for (const u of all) await notify(env, u, kind, title, body, ticket);
}
// @nick in a staff message (or from Creo) pings that staff member or the owner: a "mention" notification
const TOPIC_PL = { start: 'gra sie nie uruchamia', login: 'logowanie', order: 'zamowienie i monety', code: 'kod nie dziala', cosmetics: 'kosmetyki',
  mods: 'mody i profile', badge: 'plakietka', friends: 'znajomi', lag: 'lagi', bug: 'blad', collab: 'wspolpraca', warn: 'ostrzezenie od Creo', other: 'inna sprawa' };
async function ownerName(env) {
  const p = await env.DB.prepare('SELECT name FROM profiles WHERE uuid = ?1 ORDER BY seen DESC LIMIT 1').bind(OWNER).first();
  return (p && p.name) || 'Monaszi';
}
async function notifyMentions(env, t, me, text) {
  const names = [...new Set((text.match(/@[A-Za-z0-9_]{3,16}/g) || []).map((x) => x.slice(1).toLowerCase()))].slice(0, 5);
  if (!names.length) return;
  const owner = (await ownerName(env)).toLowerCase();
  for (const n of names) {
    const row = await env.DB.prepare('SELECT uuid FROM staff WHERE lower(name) = ?1').bind(n).first();
    const uuid = row ? row.uuid : n === owner ? OWNER : null;
    if (uuid && uuid !== me.uuid) await notify(env, uuid, 'mention', `${me.name} oznaczyl Cie w zgloszeniu #${t.id}`, text.slice(0, 140), t.id);
  }
}
const ticketJson = (r) => ({ id: r.id, uuid: r.uuid, name: r.name, topic: r.topic, status: r.status, claimedBy: r.claimed_name || '',
  claimedUuid: r.claimed_by || '', created: r.created, updated: r.updated, unread: r.unread || 0, preview: r.preview || '', version: r.version || '' });

async function myTickets(request, url, env, ctx, me) {
  const { results } = await env.DB.prepare(
    'SELECT t.*, t.unread_user AS unread, (SELECT body FROM ticket_messages m WHERE m.ticket = t.id ORDER BY m.id DESC LIMIT 1) AS preview ' +
      'FROM tickets t WHERE t.uuid = ?1 AND t.hidden_user = 0 ORDER BY t.updated DESC LIMIT 50',
  ).bind(me.uuid).all();
  return json({ tickets: (results || []).map(ticketJson), ...(await staffOf(env, me.uuid)) });
}
// the player clears closed tickets from their own list; the staff still have them. {id} = one, without it = all closed ones
async function hideTickets(request, url, env, ctx, me) {
  const id = Math.floor(Number((await request.json().catch(() => ({}))).id)) || 0;
  const r = await env.DB.prepare("UPDATE tickets SET hidden_user = 1, unread_user = 0 WHERE uuid = ?1 AND status = 'closed' AND hidden_user = 0 AND (?2 = 0 OR id = ?2)").bind(me.uuid, id).run();
  return json({ ok: true, hidden: r.meta.changes });
}
async function newTicket(request, url, env, ctx, me) {
  const body = await request.json().catch(() => ({}));
  const ws = await warns.state(env, me.uuid);
  if (ws.blocked) return json({ error: 'BLOCKED', ...ws }, 403);
  const topic = TICKET_TOPICS.includes(body.topic) ? body.topic : 'other';
  const text = censor(clean(body.body, 1500));
  if (text.length < 3) return json({ error: 'EMPTY' }, 400);
  const open = await env.DB.prepare("SELECT COUNT(*) AS n FROM tickets WHERE uuid = ?1 AND status != 'closed'").bind(me.uuid).first();
  if ((open && open.n) >= 5) return json({ error: 'TOO_MANY' }, 429);
  const hour = await env.DB.prepare('SELECT COUNT(*) AS n FROM tickets WHERE uuid = ?1 AND created > ?2').bind(me.uuid, Date.now() - 3600000).first();
  if ((hour && hour.n) >= 3) return json({ error: 'SLOW_DOWN' }, 429);
  const now = Date.now();
  const r = await env.DB.prepare("INSERT INTO tickets (uuid, name, topic, status, version, created, updated, unread_user, unread_staff) VALUES (?1, ?2, ?3, 'open', ?4, ?5, ?5, 0, 1)")
    .bind(me.uuid, me.name, topic, clean(body.version, 20), now).run();
  const id = r.meta.last_row_id;
  await env.DB.prepare('INSERT INTO ticket_messages (ticket, sender, name, staff, body, created) VALUES (?1, ?2, ?3, 0, ?4, ?5)').bind(id, me.uuid, me.name, text, now).run();
  // Creo looks after the ticket: a word to the player, and a clear report in the staff's private room (consult.js)
  const hi = 'Mam Twoje zgloszenie i przekazalem je administracji. Zajmuje sie nim razem z nimi, wiec jesli chcesz cos dodac, napisz tutaj.';
  await env.DB.prepare("INSERT INTO ticket_messages (ticket, sender, name, staff, body, created) VALUES (?1, 'creo', 'Creo', 3, ?2, ?3)").bind(id, hi, now + 1).run();
  await consult.open(env, ctx, { id, uuid: me.uuid, name: me.name, topic, version: clean(body.version, 20), status: 'open' }, text, clean(body.trail, 600));
  await notify(env, OWNER, 'mention', `Creo: nowe zgloszenie #${id}`, `${me.name}: ${text.slice(0, 120)}`, id);
  await notifyStaff(env, 'ticket_new', `Nowe zgloszenie #${id} od ${me.name}`, text.slice(0, 140), id, [me.uuid, OWNER]);
  return json({ ok: true, id });
}
async function staffTickets(request, url, env, ctx, me) {
  const st = await staffOf(env, me.uuid);
  if (!st.staff) return json({ error: 'FORBIDDEN' }, 403);
  const status = url.searchParams.get('status') || 'active';
  const where = status === 'closed' ? "t.status = 'closed'" : "t.status != 'closed'";
  const { results } = await env.DB.prepare(
    'SELECT t.*, t.unread_staff AS unread, (SELECT body FROM ticket_messages m WHERE m.ticket = t.id ORDER BY m.id DESC LIMIT 1) AS preview ' +
      `FROM tickets t WHERE ${where} ORDER BY t.updated DESC LIMIT 100`,
  ).all();
  return json({ tickets: (results || []).map(ticketJson), ...st });
}
async function ticketRoute(request, url, env, ctx, id, action) {
  const me = await auth(request, env);
  if (!me) return json({ error: 'UNAUTHORIZED' }, 401);
  const t = await env.DB.prepare('SELECT * FROM tickets WHERE id = ?1').bind(id).first();
  if (!t) return json({ error: 'NOT_FOUND' }, 404);
  const st = await staffOf(env, me.uuid);
  const mine = t.uuid === me.uuid;
  if (!mine && !st.staff) return json({ error: 'FORBIDDEN' }, 403);
  const ws = await warns.state(env, me.uuid);
  if (ws.banned) return json({ error: 'BANNED' }, 403);
  const now = Date.now();
  if (request.method === 'GET' && !action) {
    const { results } = await env.DB.prepare('SELECT id, sender, name, staff, body, created FROM ticket_messages WHERE ticket = ?1 ORDER BY id LIMIT 300').bind(id).all();
    // reading clears the unread mark of this side
    // (as=staff: the staff panel, also for the owner's own ticket)
    const asStaff = st.staff && (!mine || url.searchParams.get('as') === 'staff');
    if (asStaff) await consult.ensureOpen(env, ctx, t);
    await env.DB.prepare(!asStaff ? 'UPDATE tickets SET unread_user = 0 WHERE id = ?1' : 'UPDATE tickets SET unread_staff = 0 WHERE id = ?1').bind(id).run();
    return json({ ticket: ticketJson(t), staff: st.staff, owner: st.owner, ...(mine && !st.staff ? { block: ws } : {}), ...(asStaff ? { orders: await consult.orders(env, id, me) } : {}),
      messages: (results || []).map((m) => ({ id: m.id, mine: m.sender === me.uuid, staff: m.staff === 1, system: [2, 4, 5].includes(m.staff), tone: m.staff === 4 ? 'bad' : m.staff === 5 ? 'good' : '', creo: m.staff === 3, name: m.name, body: m.body, at: m.created })) });
  }
  if (request.method !== 'POST') return json({ error: 'NOT_FOUND' }, 404);
  if (action === 'order' || action === 'confirm') { // the staff's private room with Creo
    if (!st.staff) return json({ error: 'FORBIDDEN' }, 403);
    return consult[action](request, env, t, me, st);
  }
  if (action === 'release') { // "Oddaj Creo"
    if (!st.staff) return json({ error: 'FORBIDDEN' }, 403);
    if (t.status !== 'claimed') return json({ error: 'NOT_CLAIMED' }, 400);
    await env.DB.prepare("UPDATE tickets SET status = 'open', claimed_by = NULL, claimed_name = NULL, updated = ?2 WHERE id = ?1").bind(id, now).run();
    await env.DB.prepare('INSERT INTO ticket_messages (ticket, sender, name, staff, body, created) VALUES (?1, ?2, ?3, 2, ?4, ?5)').bind(id, me.uuid, me.name, 'Creo znowu zajmuje sie Twoim zgloszeniem.', now).run();
    return json({ ok: true });
  }
  if (action === 'claim') {
    if (!st.staff) return json({ error: 'FORBIDDEN' }, 403);
    if (t.status === 'closed') return json({ error: 'CLOSED' }, 400);
    await env.DB.prepare("UPDATE tickets SET status = 'claimed', claimed_by = ?2, claimed_name = ?3, updated = ?4, unread_user = unread_user + 1 WHERE id = ?1").bind(id, me.uuid, me.name, now).run();
    await env.DB.prepare('INSERT INTO ticket_messages (ticket, sender, name, staff, body, created) VALUES (?1, ?2, ?3, 2, ?4, ?5)').bind(id, me.uuid, me.name, `${me.name} zajmuje sie Twoim zgloszeniem.`, now).run();
    await notify(env, t.uuid, 'ticket_claim', `Zgloszenie #${id}: ${me.name} sie nim zajmuje`, 'Administracja odpisze Ci w zakladce Pomoc.', id);
    return json({ ok: true });
  }
  if (action === 'close' || action === 'reopen') {
    if (action === 'reopen' && !st.staff) return json({ error: 'FORBIDDEN' }, 403);
    const status = action === 'close' ? 'closed' : t.claimed_by ? 'claimed' : 'open';
    await env.DB.prepare('UPDATE tickets SET status = ?2, updated = ?3, hidden_user = 0 WHERE id = ?1').bind(id, status, now).run();
    const who = st.staff && !mine ? me.name : 'Gracz';
    await env.DB.prepare('INSERT INTO ticket_messages (ticket, sender, name, staff, body, created) VALUES (?1, ?2, ?3, 2, ?4, ?5)')
      .bind(id, me.uuid, me.name, action === 'close' ? `${who} zamyka zgloszenie.` : `${me.name} otwiera zgloszenie ponownie.`, now).run();
    if (!mine) await notify(env, t.uuid, 'ticket_close', `Zgloszenie #${id} ${action === 'close' ? 'zamkniete' : 'otwarte ponownie'}`, '', id);
    return json({ ok: true, status });
  }
  if (action === 'messages') {
    const body = await request.json().catch(() => ({}));
    const text = censor(clean(body.body, 1500));
    if (!text) return json({ error: 'EMPTY' }, 400);
    if (t.status === 'closed') return json({ error: 'CLOSED' }, 400);
    // blocked by Creo itself: the player may still explain to the staff member who took over. Blocked by a person: silence.
    if (mine && !st.staff && ws.blocked && !(ws.auto && t.status === 'claimed')) return json({ error: 'BLOCKED', ...ws }, 403);
    // staff answer only a ticket they took (the owner can always answer)
    if (!mine && !st.owner && t.claimed_by !== me.uuid) return json({ error: 'NOT_CLAIMED' }, 403);
    const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM ticket_messages WHERE sender = ?1 AND created > ?2').bind(me.uuid, now - 60000).first();
    if ((recent && recent.n) >= 10) return json({ error: 'SLOW_DOWN' }, 429);
    const staffMsg = st.staff && (!mine || body.as === 'staff');
    const ins = await env.DB.prepare('INSERT INTO ticket_messages (ticket, sender, name, staff, body, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(id, me.uuid, me.name, staffMsg ? 1 : 0, text, now).run();
    await env.DB.prepare(staffMsg ? 'UPDATE tickets SET updated = ?2, unread_user = unread_user + 1 WHERE id = ?1' : 'UPDATE tickets SET updated = ?2, unread_staff = unread_staff + 1 WHERE id = ?1').bind(id, now).run();
    // nobody took it over: Creo answers (after this response) and asks the staff only when a decision is needed
    if (!staffMsg && t.status === 'open') {
      ctx.waitUntil(consult.playerWrote(env, t, me, text, ins.meta.last_row_id).catch(() => notifyStaff(env, 'ticket_reply', `${me.name} dopisal do zgloszenia #${id}`, text.slice(0, 140), id, [])));
      return json({ ok: true, creo: true });
    }
    if (staffMsg) await notify(env, t.uuid, 'ticket_reply', `Odpowiedz w zgloszeniu #${id}`, `${me.name}: ${text.slice(0, 120)}`, id);
    else if (t.claimed_by) await notify(env, t.claimed_by, 'ticket_reply', `${me.name} odpisal w zgloszeniu #${id}`, text.slice(0, 140), id);
    else await notifyStaff(env, 'ticket_reply', `${me.name} dopisal do zgloszenia #${id}`, text.slice(0, 140), id, me.uuid);
    if (st.staff) await notifyMentions(env, t, me, text);
    return json({ ok: true });
  }
  return json({ error: 'NOT_FOUND' }, 404);
}
async function notifications(request, url, env, ctx, me) {
  const { results } = await env.DB.prepare('SELECT id, kind, title, body, ticket, created, read FROM notifications WHERE uuid = ?1 ORDER BY id DESC LIMIT 40').bind(me.uuid).all();
  const unread = await env.DB.prepare('SELECT COUNT(*) AS n FROM notifications WHERE uuid = ?1 AND read = 0').bind(me.uuid).first();
  return json({ unread: (unread && unread.n) || 0, items: (results || []).map((n) => ({ ...n, read: Boolean(n.read) })), ...(await staffOf(env, me.uuid)) });
}
async function notificationsRead(request, url, env, ctx, me) {
  await env.DB.prepare('UPDATE notifications SET read = 1 WHERE uuid = ?1 AND read = 0').bind(me.uuid).run();
  // keep the last 100 per player
  await env.DB.prepare('DELETE FROM notifications WHERE uuid = ?1 AND id NOT IN (SELECT id FROM notifications WHERE uuid = ?1 ORDER BY id DESC LIMIT 100)').bind(me.uuid).run();
  return json({ ok: true });
}
async function staffList(request, url, env, ctx, me) {
  const st = await staffOf(env, me.uuid);
  if (!st.staff) return json({ error: 'FORBIDDEN' }, 403);
  const { results } = await env.DB.prepare('SELECT uuid, name, added FROM staff ORDER BY added').all();
  return json({ staff: results || [], owner: st.owner, ownerName: await ownerName(env) });
}
async function staffChange(request, url, env, ctx, me) {
  if (me.uuid !== OWNER) return json({ error: 'FORBIDDEN' }, 403);
  const body = await request.json().catch(() => ({}));
  if (body.remove) {
    await env.DB.prepare('DELETE FROM staff WHERE uuid = ?1').bind(String(body.remove)).run();
    return json({ ok: true });
  }
  const name = String(body.name || '').toLowerCase();
  if (!/^[a-z0-9_]{3,16}$/.test(name)) return json({ error: 'BAD_NAME' }, 400);
  const p = await env.DB.prepare('SELECT uuid, name FROM profiles WHERE name_lc = ?1 ORDER BY seen DESC LIMIT 1').bind(name).first();
  if (!p) return json({ error: 'NOT_FOUND' }, 404);
  await env.DB.prepare('INSERT OR REPLACE INTO staff (uuid, name, added) VALUES (?1, ?2, ?3)').bind(p.uuid, p.name, Date.now()).run();
  await notify(env, p.uuid, 'staff', 'Jestes teraz w administracji Creator Client', 'W zakladce Pomoc masz panel zgloszen.', 0);
  return json({ ok: true, name: p.name });
}

const warns = makeWarns({ json, clean, notify, staffOf, OWNER });
const creo = makeCreo({ json, clean, hasBadWords, warns, onWarn: (...a) => consult.warned(...a) });
const consult = makeConsult({ json, clean, censor, notify, notifyStaff, staffOf, warns, creo, TOPIC_PL, OWNER });

const account = makeAccount({ json });

const SOCIAL = {
  'GET /api/account': need(account.get),
  'PUT /api/account': need(account.put),
  'POST /api/creo': need(creo.ask),
  'GET /api/me/status': need(warns.status),
  'POST /api/staff/warn': need(warns.staffWarn),
  'POST /api/staff/unwarn': need(warns.staffUnwarn),
  'GET /api/staff/warnings': need(warns.staffWarnings),
  'GET /api/tickets': need(myTickets),
  'POST /api/tickets': need(newTicket),
  'POST /api/tickets/hide': need(hideTickets),
  'GET /api/staff/tickets': need(staffTickets),
  'GET /api/notifications': need(notifications),
  'POST /api/notifications/read': need(notificationsRead),
  'GET /api/staff': need(staffList),
  'POST /api/staff': need(staffChange),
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
