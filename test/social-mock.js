'use strict';
// Developer test: a fake OAuth server checks the sign-in flow for every platform
// (PKCE, state check, local callback, token exchange, reading the profile).
const assert = require('assert');
const crypto = require('crypto');
const http = require('http');
const { PROVIDERS, browserFlow } = require('../src/core/socialauth');

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let lastChallenge = null;
let lastRedirect = null;
const profiles = {
  youtube: { items: [{ id: 'UC123', snippet: { title: 'Monaszi', customUrl: '@monaszi' } }] },
  tiktok: { data: { user: { open_id: 'oid', display_name: 'Monaszi TT' } } },
  kick: { data: [{ user_id: 7, name: 'Monaszi' }] },
  instagram: { user_id: '99', username: 'monaszi' },
};
let currentProvider = 'youtube';

const mock = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:46000');
  if (url.pathname === '/authorize') {
    lastChallenge = url.searchParams.get('code_challenge');
    lastRedirect = url.searchParams.get('redirect_uri');
    const back = new URL(lastRedirect);
    back.searchParams.set('code', 'CODE123');
    back.searchParams.set('state', url.searchParams.get('state'));
    res.writeHead(302, { Location: back.toString() }).end();
    return;
  }
  if (url.pathname === '/token') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const form = new URLSearchParams(body);
      assert.strictEqual(form.get('code'), 'CODE123');
      assert.strictEqual(form.get('redirect_uri'), lastRedirect);
      if (form.get('code_verifier')) {
        const hash = crypto.createHash('sha256').update(form.get('code_verifier')).digest();
        const expected = currentProvider === 'tiktok' ? hash.toString('hex') : b64url(hash);
        assert.strictEqual(lastChallenge, expected, 'PKCE challenge must match verifier');
      }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ access_token: 'TOKEN' }));
    });
    return;
  }
  if (url.pathname === '/profile') {
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(profiles[currentProvider]));
    return;
  }
  res.writeHead(404).end();
});

(async () => {
  await new Promise((r) => mock.listen(46000, '127.0.0.1', r));
  const config = { clientId: 'cid', clientKey: 'ckey', clientSecret: 'sec' };
  const urls = { token: 'http://127.0.0.1:46000/token', profile: 'http://127.0.0.1:46000/profile' };
  const results = {};
  for (const provider of ['youtube', 'tiktok', 'kick']) {
    currentProvider = provider;
    const flow = await browserFlow({
      provider,
      config,
      port: 46001,
      openBrowser: async (authUrl) => {
        const u = new URL(authUrl);
        await fetch(`http://127.0.0.1:46000/authorize${u.search}`, { redirect: 'follow' });
      },
    });
    results[provider] = await PROVIDERS[provider].identity(config, flow.code, flow.verifier, flow.redirectUri, urls);
  }
  assert.deepStrictEqual(results.youtube, { name: 'Monaszi', handle: '@monaszi', url: 'https://www.youtube.com/@monaszi', id: 'UC123' });
  assert.strictEqual(results.tiktok.name, 'Monaszi TT');
  assert.strictEqual(results.kick.url, 'https://kick.com/monaszi');

  // Instagram: code comes from the window redirect, only the exchange is tested here.
  currentProvider = 'instagram';
  lastRedirect = 'https://example.com/cb';
  const ig = await PROVIDERS.instagram.identity({ clientId: 'x', clientSecret: 'y', redirectUri: lastRedirect }, 'CODE123#_', null, lastRedirect, urls);
  assert.strictEqual(ig.handle, '@monaszi');

  // A wrong state must be refused.
  currentProvider = 'kick';
  await assert.rejects(
    browserFlow({
      provider: 'kick',
      config,
      port: 46002,
      openBrowser: async () => {
        await fetch('http://127.0.0.1:46002/callback/?code=X&state=forged');
      },
    }),
    /SOCIAL_LOGIN_FAILED/,
  );
  // Cancel works.
  const ctrl = new AbortController();
  const pending = browserFlow({ provider: 'kick', config, port: 46003, openBrowser: () => setTimeout(() => ctrl.abort(), 50), signal: ctrl.signal });
  await assert.rejects(pending, /SOCIAL_CANCELLED/);

  console.log('Social sign-in mock test: all checks passed', JSON.stringify(results));
  mock.close();
  process.exit(0);
})().catch((err) => {
  console.error('FAILED', err);
  process.exit(1);
});
