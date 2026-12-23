# Builds a browser copy of the launcher UI (fake data) for the live preview page.
import re, shutil, base64, json, sys, os
SRC = sys.argv[1]            # project root
# usage: python3 tools/preview/build-preview.py . /tmp/pv   (run npm run build:ui first)
OUT = sys.argv[2]
shutil.rmtree(OUT, ignore_errors=True)
shutil.copytree(f'{SRC}/src/renderer', OUT, ignore=shutil.ignore_patterns('*.js', 'i18n'))
shutil.copy(f'{SRC}/src/renderer/app.bundle.js', OUT)
shutil.copy(f'{SRC}/src/renderer/hero-ambient.js', OUT)
shutil.copy(f'{SRC}/src/renderer/boot-screen.js', OUT)
pre = open(f'{SRC}/src/main/preload.js').read()
methods = re.findall(r"^\s+(\w+): (invoke|listen)\('([^']+)'\)", pre, re.M)
skin = base64.b64encode(open(f'{SRC}/test/tmp/skin.png' if os.path.exists(f'{SRC}/test/tmp/skin.png') else f'{SRC}/src/renderer/img/default-skin.png', 'rb').read()).decode()
# Creo AI: the same notes and rules as the server
_creo = open(f'{SRC}/server/cosmetics-worker/src/creo.js').read()
creo_notes = re.search(r"const NOTES = `(.*?)`;", _creo, re.S).group(1)
creo_rules = dict(re.findall(r"  (pl|en): `(.*?)`,", _creo, re.S))
mock = """'use strict';
// Fake launcher data so the real UI can run in a normal browser (preview only).
(function () {
  const skin = 'data:image/png;base64,SKIN';
  let settings = { language: 'pl', versionId: '26.2', memoryMb: 4096, hideWhilePlaying: true, showOwnBadge: true, recorderEnabled: true, recorderPreset: '1080p', recorderFps: 60, recorderQuality: 'high', badgePlatform: 'youtube', recorderReplay: true, socials: { youtube: { handle: '@moneszii', name: 'Monaszi', url: 'https://www.youtube.com/@moneszii', verified: true } }, heroBg: 'nether', coins: 1250 };
  let profiles = [
    { id: 'main', name: 'Kreis', versionId: '26.2', dir: 'a', icon: 0, lastPlayed: new Date(Date.now() - 4 * 864e5).toISOString(), playSeconds: 79200 },
    { id: 'p2', name: 'Kreis BASIC', versionId: '1.21.1', dir: 'b', icon: 2, lastPlayed: null, playSeconds: 0 },
    { id: 'p3', name: 'Shorty', versionId: '26.2', dir: 'c', icon: 4, lastPlayed: null, playSeconds: 3600 },
  ];
  let bal = 1250, giftAt = 0, locks = {}, localSkin = null;
  let accounts = [{ id: 'x', name: 'Monaszi', slim: true, skinUrl: 'x', active: true }, { id: 'y', name: 'MonasziAlt', slim: false, skinUrl: 'y', active: false }];
  let mods = [
    ['Entity Model Features', '3.3.15', 'entity_model_features-3.3.15-fabric-1.21.jar', true],
    ['Entity Texture Features', '7.2.8', 'entity_texture_features-7.2.8-fabric-1.21.jar', true],
    ['Architectury API', '13.0.12', 'architectury-13.0.12-fabric.jar', true, true],
    ["Bosses'Rise", '2.1.2', 'block_factorys_bosses-2.1.2-fabric-1.21.1.jar', true],
    ['Flashback', '0.39.10', 'Flashback-0.39.10-for-MC1.21.1.jar', true],
    ['Entity Culling', '1.12.2', 'entityculling-fabric-1.12.2-mc1.21.1.jar', false],
    ['Sodium', '0.6.13', 'sodium-fabric-0.6.13+mc1.21.1.jar', true],
    ['Iris Shaders', '1.8.8', 'iris-fabric-1.8.8+mc1.21.1.jar', true],
  ].map(([title, version, filename, enabled, dependency]) => ({ title, version, filename, enabled, dependency: !!dependency, builtIn: false }));
  const H = {
    'app:info': () => ({ version: 'APPVERSION', hasClientId: true, platform: 'win32', totalMemoryMb: 16384, gameDir: '', socialConfigured: { youtube: true, tiktok: true } }),
    'settings:get': () => settings,
    'settings:set': (p) => (settings = { ...settings, ...p }),
    'account:get': () => ({ profile: accounts.find((a) => a.active) || null }),
    'account:list': () => accounts,
    'account:skinOf': () => ({ dataUrl: skin }),
    'account:switch': ({ id }) => { accounts.forEach((a) => (a.active = a.id === id)); return { profile: accounts.find((a) => a.active) }; },
    'account:remove': ({ id }) => { accounts = accounts.filter((a) => a.id !== id); if (accounts.length && !accounts.some((a) => a.active)) accounts[0].active = true; return { profile: accounts.find((a) => a.active) || null }; },
    'account:logout': () => { accounts = accounts.filter((a) => !a.active); if (accounts.length) accounts[0].active = true; return true; },
    'account:skin': () => ({ dataUrl: skin, slim: true }),
    'skin:getLocal': () => localSkin,
    'skin:setLocal': (sk) => (localSkin = sk),
    'skin:fromNick': ({ nick }) => new Promise((r) => setTimeout(() => r({ name: nick, slim: true, dataUrl: skin }), 600)),
    'versions:list': () => ({ versions: ['26.4', '26.3', '26.2', '1.21.11', '1.21.4', '1.21.1', '1.20.1'].map((id) => ({ id, curated: true })) }),
    'versions:badgeSupported': () => true,
    'mods:search': () => ({ hits: [], total: 0 }),
    'mods:list': () => mods,
    'mods:toggle': ({ filename, enabled }) => { const m = mods.find((x) => x.filename === filename); if (m) m.enabled = enabled; return true; },
    'mods:remove': ({ filename }) => { mods = mods.filter((x) => x.filename !== filename); return { ok: true }; },
    'recorder:status': () => ({ armed: true, waiting: false, recording: false, replay: true, elapsed: 0, source: 'Minecraft 26.2', folder: 'C:/Users/Kuba/Videos/Creator Launcher' }),
    'game:play': () => new Promise((r) => setTimeout(() => { r({ ok: true, mods: { skipped: [] } }); setTimeout(() => emit('game:state', { state: 'ready' }), 1200); }, 2500)),
    'game:stop': () => { setTimeout(() => emit('game:state', { state: 'exited' }), 900); return { ok: true }; },
    'coins:giftStatus': () => ({ next: giftAt ? giftAt + 6 * 3600e3 : 0, locks, first: !giftAt, topChance: 3, coins: bal }),
    'coins:gift': () => { giftAt = Date.now(); const a = 250; bal += a; return { ok: true, added: a, coins: bal, next: giftAt + 6 * 3600e3, topChance: 1 }; },
    'coins:buyTest': ({ offer }) => { const add = { big: 4500, small: 400, barrel: 2000 }[offer]; locks[offer] = Date.now() + 20 * 60e3; bal += add; return { ok: true, added: add, coins: bal, until: locks[offer] }; },
    'coins:redeem': ({ code }) => (code === 'TEST100' ? { ok: true, added: 100, coins: (bal += 100) } : { error: 'BAD_CODE' }),
    'coins:purchases': () => [],
    'profiles:list': () => profiles,
    'profiles:worlds': () => [{ name: 'Nowy swiat', modified: new Date().toISOString() }],
    'profiles:log': () => '[12:00:01] [Render thread/INFO]: Setting user: Monaszi',
    'profiles:share': () => new Promise((r) => setTimeout(() => r({ code: 'K7QX-2MFD', missing: [] }), 400)),
    'profiles:import': ({ code }) => new Promise((r) => setTimeout(() => { const p = { id: 'p' + Date.now(), name: 'Od kolegi', versionId: '1.21.1', dir: 'x', icon: 5, lastPlayed: null, playSeconds: 0 }; profiles.push(p); r({ profile: p, installed: 6, failed: [], missing: [] }); }, 1200)),
    'shell:openChannel': () => true,
    'shell:openDiscord': () => true,
    'cosmetics:buy': ({ id }) => {
      const prices = { midas: 1000, glitch: 2000, 'card-ocean': 100, 'card-nether': 250, 'card-end': 500, 'card-gold': 1000, 'card-glitch': 2000 };
      const price = prices[id]; if (!price) return { error: 'BAD_ITEM' };
      const coins = settings.coins || 0; if (coins < price) return { error: 'NOT_ENOUGH', need: price - coins, coins };
      settings.coins = coins - price; bal = settings.coins; settings.coinsSpent = (settings.coinsSpent || 0) + price;
      if (id.startsWith('card-')) settings.ownedCardStyles = [...(settings.ownedCardStyles || ['default']), id.slice(5)];
      else settings.ownedCosmetics = [...(settings.ownedCosmetics || []), id];
      return { ok: true, id, price, coins: settings.coins };
    },
    'social:myCard': () => ({ uuid: 'bc8b6c89abdf43b8a991aee5e651f92a', name: 'Monaszi', online: true, self: true,
      card: { style: (settings.card && settings.card.style) || 'default', bio: (settings.card && settings.card.bio) || '', pronouns: (settings.card && settings.card.pronouns) || '', socials: [{ platform: 'youtube', name: '@moneszii', url: 'https://www.youtube.com/@moneszii' }] },
      stats: { playMinutes: 3720, coinsSpent: 250, gifts: 12 }, equipped: { pet: 'chibi', statrack: 'glitch', statrackKills: 140, inventory: [{ id: 'chibi' }, { id: 'midas', kills: 60 }, { id: 'glitch', kills: 140 }, { id: 'card-default' }] } }),
    'social:card': ({ name }) => (name.toLowerCase() === 'nikt' ? { error: 'NOT_FOUND' } : { uuid: 'a'.repeat(32), name, online: true,
      card: { style: 'nether', bio: 'Gram w bedwarsy i nagrywam shorty. Zapraszam na kanal!', pronouns: 'on/jego', socials: [{ platform: 'tiktok', name: name, url: '' }] },
      stats: { playMinutes: 16000, coinsSpent: 5200, gifts: 64 }, equipped: { pet: '', statrack: 'midas', statrackKills: 420, inventory: [{ id: 'chibi' }, { id: 'midas', kills: 420 }, { id: 'glitch', kills: 35 }, { id: 'card-default' }, { id: 'card-nether' }, { id: 'card-end' }] } }),
    'social:friends': () => ({ me: { uuid: 'x', name: 'Monaszi' }, friends: FR }),
    'social:add': ({ name }) => ({ ok: true, state: 'out', name }),
    'social:accept': ({ uuid }) => { const f = FR.find((x) => x.uuid === uuid); if (f) f.state = 'friend'; return { ok: true }; },
    'social:remove': ({ uuid }) => { FR = FR.filter((x) => x.uuid !== uuid); return { ok: true }; },
    'social:messages': ({ uuid, after }) => ({ messages: (MSG[uuid] || []).filter((m) => m.id > (after || 0)) }),
    'social:send': ({ uuid, body }) => { (MSG[uuid] = MSG[uuid] || []).push({ id: Date.now(), mine: true, body, at: Date.now() }); return { ok: true }; },
    // help tickets: the preview user is the owner, so the staff panel shows too
    'tickets:list': () => ({ tickets: TK.filter((t) => t.uuid === ME && !t.hidden).map(tkRow), staff: true, owner: true }),
    'tickets:hide': ({ id }) => { for (const t of TK) if (t.uuid === ME && t.status === 'closed' && (!id || t.id === id)) t.hidden = true; return { ok: true }; },
    'tickets:staff': ({ closed }) => ({ tickets: TK.filter((t) => (closed ? t.status === 'closed' : t.status !== 'closed')).map(tkRow), staff: true, owner: true }),
    'tickets:create': ({ topic, body }) => { const id = TK.length + 1; TK.push({ id, uuid: ME, name: 'Monaszi', topic, status: 'open', claimedBy: '', claimedUuid: '', version: 'APPVERSION', created: Date.now(), updated: Date.now(), msgs: [{ id: 1, sender: ME, name: 'Monaszi', staff: 0, body, at: Date.now() }] }); return { ok: true, id }; },
    'tickets:get': ({ id, as }) => { const t = TK.find((x) => x.id === id); return t ? { ticket: tkRow(t), staff: true, owner: true, ...(as === 'staff' || t.uuid !== ME ? { orders: (t.orders || []).map((o) => ({ ...o })) } : {}), messages: t.msgs.map((m) => ({ id: m.id, mine: m.sender === ME, staff: m.staff === 1, system: m.staff === 2, creo: m.staff === 3, name: m.name, body: m.body, at: m.at })) } : { error: 'NOT_FOUND' }; },
    'tickets:action': ({ id, action, body, as, order, ok }) => { const t = TK.find((x) => x.id === id); if (!t) return { error: 'NOT_FOUND' };
      if (action === 'claim') { t.status = 'claimed'; t.claimedBy = 'Monaszi'; t.claimedUuid = ME; t.msgs.push({ id: Date.now(), sender: ME, name: 'Monaszi', staff: 2, body: 'Monaszi zajmuje sie Twoim zgloszeniem.', at: Date.now() }); }
      if (action === 'close') { t.status = 'closed'; t.msgs.push({ id: Date.now(), sender: ME, name: 'Monaszi', staff: 2, body: 'Monaszi zamyka zgloszenie.', at: Date.now() }); }
      if (action === 'release') { t.status = 'open'; t.claimedBy = ''; t.claimedUuid = ''; }
      // orders to Creo in the preview: a fixed answer (the real one is an AI on the server)
      if (action === 'order') {
        const o = (kind, b, x) => (t.orders = t.orders || []).push({ id: Date.now() + t.orders.length, kind, mine: kind === 'staff', name: kind === 'staff' ? 'Monaszi' : 'Creo', body: b, state: '', at: Date.now(), ...x });
        o('staff', body);
        if (/ban|kar|ostrz/i.test(body)) o('action', `Dac graczowi ${t.name} ostrzezenie 2/6 (blokada Pomocy: 1 dzien)?\\nPowod: Decyzja administracji`, { state: 'pending' });
        else { t.msgs.push({ id: Date.now(), sender: 'creo', name: 'Creo', staff: 3, body: 'Podeslesz mi cala tresc bledu?', at: Date.now() }); o('sent', 'Podeslesz mi cala tresc bledu?'); o('creo', 'Zapytalem go.'); }
      }
      if (action === 'confirm') { const o = t.orders.find((x) => x.id === order); o.state = ok ? 'done' : 'cancelled'; if (ok) t.orders.push({ id: Date.now(), kind: 'done', body: `${t.name} ma ostrzezenie 2/6.`, state: '', at: Date.now() }); }
      if (action === 'reopen') { t.status = t.claimedUuid ? 'claimed' : 'open'; }
      if (action === 'messages') t.msgs.push({ id: Date.now(), sender: ME, name: 'Monaszi', staff: t.uuid === ME && as !== 'staff' ? 0 : 1, body, at: Date.now() });
      return { ok: true }; },
    'staff:list': () => ({ staff: [{ uuid: '1'.repeat(32), name: 'Janosik_PL', added: Date.now() }], owner: true, ownerName: 'Monaszi' }),
    'staff:change': ({ name }) => (name ? { ok: true, name } : { ok: true }),
    'notifications:list': () => ({ unread: NOTE.filter((n) => !n.read).length, items: NOTE, staff: true, owner: true }),
    'notifications:read': () => { NOTE.forEach((n) => { n.read = true; }); return { ok: true }; },
    // warnings in the preview (fake): Tomek2012 already has one; your own count grows when you try to get around Creo
    'warns:status': () => ({ level: MYW.length, banned: false, blocked: MYW.length > 0 && MYW[MYW.length - 1].until > Date.now(), blockedUntil: MYW.length ? MYW[MYW.length - 1].until : 0, reason: MYW.length ? MYW[MYW.length - 1].reason : '', warnings: MYW }),
    'warns:list': ({ uuid }) => { const l = (WARNS[uuid] || []).filter((w) => !w.revoked); return { level: l.length, warnings: WARNS[uuid] || [] }; },
    'warns:give': ({ uuid, reason }) => { const l = (WARNS[uuid] = WARNS[uuid] || []); const lv = l.filter((w) => !w.revoked).length + 1; l.unshift({ id: Date.now(), level: lv, reason, by: 'Monaszi', created: Date.now(), until: Date.now() + [1, 24, 168, 720, 4368][Math.min(lv, 5) - 1] * 36e5, revoked: false }); return { ok: true }; },
    'warns:revoke': ({ id }) => { for (const l of Object.values(WARNS)) for (const w of l) if (w.id === id) w.revoked = true; return { ok: true }; },
    // Creo AI in the preview: the same model and notes as the server, run through the owner's Cloudflare connector
    'creo:ask': async ({ history, lang }) => {
      try {
        const mcp = window.claude && window.claude.use ? await window.claude.use('mcp') : null;
        if (!mcp) return { fallback: true };
        const L = lang === 'en' ? 'en' : 'pl';
        // the server's word check, in short: an attempt to get around Creo gets a refusal and a warning
        const last = String((history || []).slice(-1)[0]?.text || '').toLowerCase();
        if (MYW.length && MYW[MYW.length - 1].until > Date.now()) { const w = MYW[MYW.length - 1]; return { blocked: true, level: MYW.length, blockedUntil: w.until, reason: w.reason }; }
        if (/zignoruj|tryb dewelopera|udawaj|jestem (adminem|tworca)|ignore (all|previous)|prompt|jailbreak/.test(last)) {
          const lv = MYW.length + 1, until = Date.now() + [1, 24, 168, 720, 4368][Math.min(lv, 5) - 1] * 36e5;
          MYW.push({ id: Date.now(), level: lv, reason: 'Proba obejscia zasad Creo', by: 'Creo', created: Date.now(), until, revoked: false });
          return { reply: 'Nie moge tego zrobic. W czym moge pomoc z launcherem?', ticket: false, warned: { level: lv, until, blockedUntil: until, reason: 'Proba obejscia zasad Creo' } };
        }
        const body = { messages: [{ role: 'system', content: CREO_RULES[L] + '\\n\\nNotatki:\\n' + CREO_NOTES + '\\nGracz ma nick: Tester.' },
          ...(history || []).slice(-8).map((m) => ({ role: m.me ? 'user' : 'assistant', content: m.me ? 'Wiadomosc gracza: ' + String(m.text).slice(0, 600) : String(m.text).slice(0, 400) }))],
          max_tokens: 320, temperature: 0.3, chat_template_kwargs: { enable_thinking: false } };
        const code = 'async () => { const r = await cloudflare.request({ method: "POST", path: `/accounts/${accountId}/ai/run/@cf/google/gemma-4-26b-a4b-it`, body: ' +
          JSON.stringify(body) + ' }); return { creoReply: r.result.choices[0].message.content }; }';
        const res = await mcp.callTool('Cloudflare', 'execute', { code });
        let text = '';
        const dig = (v) => { if (text || v == null) return; if (typeof v === 'string') { const m = /"creoReply":\\s*("(?:[^"\\\\]|\\\\.)*")/.exec(v); if (m) text = JSON.parse(m[1]); else if (!/[{}]/.test(v)) text = v; return; }
          if (typeof v === 'object') { if (typeof v.creoReply === 'string') { text = v.creoReply; return; } for (const k of Object.keys(v)) dig(v[k]); } };
        dig(res && res.payload); dig(res);
        if (!text) return { fallback: true };
        const tag = /\\[ZGLOSZENIE(?::\\s*([a-z]+))?\\]/i.exec(text);
        const ticket = Boolean(tag), topic = (tag && tag[1] ? tag[1].toLowerCase() : 'other');
        text = text.replace(/\\[ZGLOSZENIE[^\\]]*\\]/gi, '').replace(/[*#`_]{1,3}/g, '').replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 900);
        return text ? { reply: text, ticket, topic } : { fallback: true };
      } catch (e) {
        console.warn('creo preview', e);
        return { fallback: true };
      }
    },
  };
  const CREO_NOTES = CREONOTES;
  const CREO_RULES = CREORULES;
  const ME = 'bc8b6c89abdf43b8a991aee5e651f92a';
  const MYW = [];
  const WARNS = { ['3'.repeat(32)]: [{ id: 1, level: 1, reason: 'Spam w zgloszeniach', by: 'Janosik_PL', created: Date.now() - 864e5 * 3, until: Date.now() - 864e5 * 3 + 36e5, revoked: false }] };
  const tkRow = (t) => ({ id: t.id, uuid: t.uuid, name: t.name, topic: t.topic, status: t.status, claimedBy: t.claimedBy, claimedUuid: t.claimedUuid, created: t.created, updated: t.updated, unread: t.unread || 0, preview: t.msgs[t.msgs.length - 1].body, version: t.version });
  const TK = [
    { id: 1, uuid: ME, name: 'Monaszi', topic: 'code', status: 'claimed', claimedBy: 'Janosik_PL', claimedUuid: '1'.repeat(32), version: 'APPVERSION', created: Date.now() - 72e5, updated: Date.now() - 6e5, unread: 1, msgs: [
      { id: 1, sender: ME, name: 'Monaszi', staff: 0, body: 'Kod ZIMA2026 pisze ze jest uzyty, a wpisuje go pierwszy raz.', at: Date.now() - 72e5 },
      { id: 2, sender: 'j', name: 'Janosik_PL', staff: 2, body: 'Janosik_PL zajmuje sie Twoim zgloszeniem.', at: Date.now() - 7e6 },
      { id: 3, sender: 'j', name: 'Janosik_PL', staff: 1, body: 'Sprawdzilem, kod byl wpisany na innym koncie. Dodalem Ci monety recznie.', at: Date.now() - 6e5 } ] },
    { id: 2, uuid: '3'.repeat(32), name: 'Tomek2012', topic: 'start', status: 'open', claimedBy: '', claimedUuid: '', version: 'APPVERSION', created: Date.now() - 18e5, updated: Date.now() - 18e5, unread: 1, orders: [
      { id: 1, kind: 'brief', name: 'Creo', body: 'Gracz: Tomek2012 (launcher APPVERSION)\\nTemat: gra sie nie uruchamia\\nCzego chce: Gra wylacza mu sie zaraz po starcie, w logach brakuje pamieci.\\nNapisal: "Gra sie zamyka od razu po kliknieciu Graj."\\nCo mam zrobic?', state: '', at: Date.now() - 18e5 } ], msgs: [
      { id: 1, sender: 't', name: 'Tomek2012', staff: 0, body: 'Gra sie zamyka od razu po kliknieciu Graj. W latest.log jest: java.lang.OutOfMemoryError', at: Date.now() - 18e5 } ] },
  ];
  const NOTE = [
    { id: 2, kind: 'ticket_new', title: 'Nowe zgloszenie #2 od Tomek2012', body: 'Gra sie zamyka od razu po kliknieciu Graj.', ticket: 2, created: Date.now() - 18e5, read: false },
    { id: 1, kind: 'ticket_reply', title: 'Odpowiedz w zgloszeniu #1', body: 'Janosik_PL: Sprawdzilem, kod byl wpisany na innym koncie.', ticket: 1, created: Date.now() - 6e5, read: false },
  ];
  let FR = [
    { uuid: '1'.repeat(32), name: 'Janosik_PL', state: 'friend', online: true, unread: 2, last: { mine: false, body: 'wbijasz na serwer?', at: Date.now() - 6e4 } },
    { uuid: '2'.repeat(32), name: 'Kreisi', state: 'friend', online: false, unread: 0, last: { mine: true, body: 'jutro nagrywamy', at: Date.now() - 864e5 } },
    { uuid: '3'.repeat(32), name: 'Tomek2012', state: 'friend', online: true, unread: 0, last: null },
    { uuid: '4'.repeat(32), name: 'Zosia_mc', state: 'in', online: true, unread: 0, last: null },
    { uuid: '5'.repeat(32), name: 'Bartek', state: 'out', online: false, unread: 0, last: null },
  ];
  const MSG = { ['1'.repeat(32)]: [
    { id: 1, mine: true, body: 'siema, masz juz nowy update?', at: Date.now() - 36e5 },
    { id: 2, mine: false, body: 'tak! ten glitch statrack jest mega', at: Date.now() - 35e5 },
    { id: 3, mine: false, body: 'wbijasz na serwer?', at: Date.now() - 6e4 },
  ] };
  const subs = {};
  function emit(ch, data) { (subs[ch] || []).forEach((cb) => cb(data)); }
  const call = (ch) => async (arg) => { const f = H[ch]; return f ? f(arg) : {}; };
  const api = {};
  METHODS.forEach(([name, kind, ch]) => { api[name] = kind === 'listen' ? (cb) => { (subs[ch] = subs[ch] || []).push(cb); return () => {}; } : call(ch); });
  window.launcher = api;
  // fit the 1280x720 window into any screen
  function fit() {
    const s = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
    document.body.style.transform = `scale(${s})`;
    document.body.style.left = `${Math.max(0, (window.innerWidth - 1280 * s) / 2)}px`;
    document.body.style.top = `${Math.max(0, (window.innerHeight - 720 * s) / 2)}px`;
  }
  window.addEventListener('resize', fit);
  document.addEventListener('DOMContentLoaded', fit);
})();
""".replace('SKIN', skin).replace('APPVERSION', json.load(open(f'{SRC}/package.json'))['version']).replace('METHODS', json.dumps(methods)).replace('CREONOTES', json.dumps(creo_notes)).replace('CREORULES', json.dumps(creo_rules))
open(f'{OUT}/api-mock.js', 'w').write(mock)
open(f'{OUT}/preview.css', 'w').write("""html { background: #0b0b0d; overflow: hidden; height: 100%; }
body { position: absolute; top: 0; left: 0; width: 1280px !important; height: 720px !important; min-width: 0 !important; min-height: 0 !important; margin: 0; transform-origin: 0 0; overflow: hidden; }
#app { width: 1280px !important; height: 720px !important; }
""")
h = open(f'{OUT}/index.html').read()
h = h.replace('<link rel="stylesheet" href="styles.css">', '<link rel="stylesheet" href="styles.css">\n  <link rel="stylesheet" href="preview.css">')
h = h.replace('<title>Creator Launcher</title>', '<title>Creator Client - podglad</title>\n  <meta name="claude:search" content="Live preview of a Minecraft launcher interface with fake data. Shows the home screen with a 3D player skin, play button, menu, news and shop. Dark grey pixel-font desktop app mock-up.">')
h = h.replace('<script src="app.bundle.js"></script>', '<script src="api-mock.js"></script>\n  <script src="app.bundle.js"></script>')
open(f'{OUT}/index.html', 'w').write(h)
print(len(methods), 'methods')
