// Warnings (ostrzezenia) for misusing Pomoc: nonsense tickets, spam, trying to get around Creo's rules.
// 1st: 1 hour, 2nd: 1 day, 3rd: 1 week, 4th: 1 month, 5th: 6 months without Creo and tickets; 6th: permanent ban from Creator Client.
// Staff give them from a ticket; Creo gives one by itself for an attempt to get around its rules (at most one per 10 minutes).
// Staff can take a warning back (the filter can be wrong, and players are often kids).
import { left } from './consult.js';
const HOUR = 3600000;
const DURATIONS = [HOUR, 24 * HOUR, 7 * 24 * HOUR, 30 * 24 * HOUR, 182 * 24 * HOUR];
export const BAN_LEVEL = 6;

export function makeWarns({ json, clean, notify, staffOf, OWNER }) {
  const when = (ms) => new Date(ms).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const rowJson = (r) => ({ id: r.id, level: r.level, reason: r.reason, by: r.auto ? 'Creo' : r.by_name, auto: Boolean(r.auto), created: r.created, until: r.until, revoked: Boolean(r.revoked) });

  // a line in the player's ticket, like "Monaszi zajmuje sie Twoim zgloszeniem" (staff 4 = a punishment, red; 5 = taken back, green)
  async function announce(env, uuid, me, tone, line) {
    const { results } = await env.DB.prepare("SELECT id, status FROM tickets WHERE uuid = ?1 ORDER BY status = 'closed', updated DESC LIMIT 5").bind(uuid).all();
    const list = results || [];
    const open = list.filter((t) => t.status !== 'closed');
    for (const t of open.length ? open : list.slice(0, 1)) {
      await env.DB.prepare('INSERT INTO ticket_messages (ticket, sender, name, staff, body, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(t.id, me.uuid, me.name, tone, line, Date.now()).run();
    }
  }
  async function state(env, uuid) {
    if (uuid === OWNER) return { level: 0, banned: false, blocked: false, blockedUntil: 0, reason: '' }; // the owner cannot lock himself out
    const { results } = await env.DB.prepare('SELECT * FROM warnings WHERE uuid = ?1 AND revoked = 0 ORDER BY id').bind(uuid).all();
    const list = results || [];
    const last = list[list.length - 1];
    const level = list.length;
    const banned = level >= BAN_LEVEL;
    const blockedUntil = banned ? 0 : last && last.until > Date.now() ? last.until : 0;
    return { level, banned, blocked: banned || blockedUntil > 0, blockedUntil, reason: last ? last.reason : '', auto: Boolean(last && last.auto) };
  }

  // ms: block for exactly this long instead of the level's usual time.
  // to: jump straight to this level (staff: "kara 2 poziomu", a ban = 6). The skipped levels are stored with the same
  // time, so taking the punishment back takes all of them back.
  async function warn(env, target, reason, by, auto, to, ms) {
    const now = Date.now();
    if (auto) {
      if ((await staffOf(env, target.uuid)).staff) return null; // the staff test Creo: no warnings for them
      const recent = await env.DB.prepare('SELECT 1 AS x FROM warnings WHERE uuid = ?1 AND auto = 1 AND revoked = 0 AND created > ?2').bind(target.uuid, now - 10 * 60000).first();
      if (recent) return null;
    }
    const before = await state(env, target.uuid);
    if (before.banned) return before;
    // already at the last level before a ban: a timed punishment replaces the time instead of banning
    if (ms && before.level >= BAN_LEVEL - 1) return { ...(await state(env, target.uuid)), until: await changeLast(env, target.uuid, ms, by, reason) };
    const level = Math.max(before.level + 1, Math.min(BAN_LEVEL, Math.floor(Number(to)) || 0));
    const until = level >= BAN_LEVEL ? 0 : now + (ms || DURATIONS[level - 1]);
    const add = env.DB.prepare('INSERT INTO warnings (uuid, name, level, reason, by_uuid, by_name, auto, created, until, revoked) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0)');
    const rows = [];
    for (let l = before.level + 1; l <= level; l++) rows.push(add.bind(target.uuid, target.name, l, clean(reason, 120), by ? by.uuid : 'creo', by ? by.name : 'Creo', auto ? 1 : 0, now, until));
    await env.DB.batch(rows);
    if (by) await announce(env, target.uuid, by, 4, level >= BAN_LEVEL ? `${by.name} zbanowal gracza ${target.name} na stale. Powod: ${clean(reason, 120)}` : `${by.name} dal kare graczowi ${target.name}: ${left(until)} (ostrzezenie ${level}/${BAN_LEVEL}). Powod: ${clean(reason, 120)}`);
    const text = level >= BAN_LEVEL ? `Stala blokada Creator Client. Powod: ${reason}` : `Powod: ${reason}. Creo i zgloszenia sa zablokowane do ${when(until)}.`;
    await notify(env, target.uuid, 'warn', `Ostrzezenie ${level}/${BAN_LEVEL}`, text, 0);
    // the owner hears about every punishment given by someone else from the staff (Creo's own ones come with a ticket)
    if (by && by.uuid !== OWNER && target.uuid !== OWNER) await notify(env, OWNER, 'warn', `${target.name}: ${level >= BAN_LEVEL ? 'stala blokada' : `ostrzezenie ${level}/${BAN_LEVEL}`}`, `Od: ${by.name}. Powod: ${reason}`, 0);
    return { level, until, reason: clean(reason, 120), banned: level >= BAN_LEVEL, blocked: true, blockedUntil: until };
  }

  // takes back one punishment (all the levels it added)
  async function revoke(env, row, me) {
    await env.DB.prepare('UPDATE warnings SET revoked = 1 WHERE uuid = ?1 AND created = ?2 AND by_uuid = ?3').bind(row.uuid, row.created, row.by_uuid).run();
    await announce(env, row.uuid, me, 5, row.level >= BAN_LEVEL ? `${me.name} cofnal bana gracza ${row.name}.` : `${me.name} cofnal kare gracza ${row.name}.`);
    await notify(env, row.uuid, 'warn_revoked', 'Cofnieto ostrzezenie', `${me.name} cofnal Twoje ostrzezenie (${row.reason}).`, 0);
  }
  // the current punishment lasts this long from now on -> the new end (0 = there is none)
  async function changeLast(env, uuid, ms, me, reason) {
    const row = await env.DB.prepare('SELECT * FROM warnings WHERE uuid = ?1 AND revoked = 0 ORDER BY id DESC LIMIT 1').bind(uuid).first();
    if (!row) return 0;
    const until = Date.now() + ms;
    await env.DB.prepare('UPDATE warnings SET until = ?2, reason = ?3 WHERE uuid = ?1 AND created = ?4 AND by_uuid = ?5').bind(uuid, until, clean(reason || row.reason, 120), row.created, row.by_uuid).run();
    await announce(env, uuid, me, 4, `${me.name} zmienil kare gracza ${row.name}: ${left(until)} od teraz.`);
    await notify(env, uuid, 'warn', 'Zmieniono Twoja kare', `Creo i zgloszenia sa zablokowane do ${when(until)}.`, 0);
    return until;
  }
  async function revokeLast(env, uuid, me) {
    const row = await env.DB.prepare('SELECT * FROM warnings WHERE uuid = ?1 AND revoked = 0 ORDER BY id DESC LIMIT 1').bind(uuid).first();
    if (row) await revoke(env, row, me);
    return Boolean(row);
  }

  async function status(request, url, env, ctx, me) {
    const { results } = await env.DB.prepare('SELECT * FROM warnings WHERE uuid = ?1 ORDER BY id DESC LIMIT 20').bind(me.uuid).all();
    return json({ ...(await state(env, me.uuid)), warnings: (results || []).map(rowJson) });
  }
  async function staffWarn(request, url, env, ctx, me) {
    const st = await staffOf(env, me.uuid);
    if (!st.staff) return json({ error: 'FORBIDDEN' }, 403);
    const body = await request.json().catch(() => ({}));
    const uuid = String(body.uuid || '');
    const reason = clean(body.reason, 120);
    if (reason.length < 3) return json({ error: 'NO_REASON' }, 400);
    if (!/^[0-9a-f]{32}$/.test(uuid) || uuid === me.uuid || uuid === OWNER) return json({ error: 'FORBIDDEN' }, 403);
    if (!st.owner && (await staffOf(env, uuid)).staff) return json({ error: 'FORBIDDEN' }, 403);
    const p = await env.DB.prepare('SELECT name FROM profiles WHERE uuid = ?1 ORDER BY seen DESC LIMIT 1').bind(uuid).first();
    const w = await warn(env, { uuid, name: (p && p.name) || '?' }, reason, me, false);
    return json({ ok: true, warning: w });
  }
  async function staffUnwarn(request, url, env, ctx, me) {
    if (!(await staffOf(env, me.uuid)).staff) return json({ error: 'FORBIDDEN' }, 403);
    const body = await request.json().catch(() => ({}));
    const row = await env.DB.prepare('SELECT * FROM warnings WHERE id = ?1').bind(Math.floor(Number(body.id)) || 0).first();
    if (!row || row.revoked) return json({ error: 'NOT_FOUND' }, 404);
    await revoke(env, row, me);
    return json({ ok: true });
  }
  async function staffWarnings(request, url, env, ctx, me) {
    if (!(await staffOf(env, me.uuid)).staff) return json({ error: 'FORBIDDEN' }, 403);
    const uuid = String(url.searchParams.get('uuid') || '');
    const { results } = await env.DB.prepare('SELECT * FROM warnings WHERE uuid = ?1 ORDER BY id DESC LIMIT 30').bind(uuid).all();
    return json({ ...(await state(env, uuid)), warnings: (results || []).map(rowJson) });
  }
  return { state, warn, revokeLast, changeLast, status, staffWarn, staffUnwarn, staffWarnings };
}
