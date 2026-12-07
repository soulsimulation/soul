// souls#6440: the local page's two clip routes. `POST /api/clip` makes a clip of a row of `moments` (checked as
// `/api/film` is: the token, the origin, the size), one at a time for the home; `GET /api/clip` gives a kept clip as a
// WebM the page reads as a blob, which the page's policy allows (`media-src blob:`) and nothing else new. The routes'
// work is stood in for here; the wiring is commands.mjs's, and a real clip from a real world is dashboard.world.test.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startDashboard } from './dashboard.mjs';

const WEBM = Buffer.from('1a45dfa3' + '00'.repeat(60), 'hex');
async function page(t, clip) {
  const asked = [];
  const recordings = {
    turn: async () => ({ ok: true }), film: async () => ({ ok: true }), picture: async () => null,
    clip: async (soul, row) => { asked.push([soul, row]); return clip(soul, row); },
    clipOf: async (soul, row) => (soul === 's_mira' && row === 'm0123456789' ? WEBM : null),
  };
  const p = await startDashboard({ read: async () => ({}), cancel: async () => ({}), recordings });
  t.after(() => { p.server.close(); p.server.closeAllConnections(); });
  const u = new URL(p.url), origin = u.origin, token = u.hash.slice(1);
  const call = (path, { body, key = token, from = origin } = {}) => fetch(new URL(path, origin), {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(key ? { 'x-souls-dashboard': key } : {}), ...(from ? { origin: from } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) });
  return { asked, call };
}

test('a clip is made from the route for the Soul and row asked, and a kept one is read back as a WebM', async (t) => {
  const { asked, call } = await page(t, async () => ({ ok: true, clip: { record: 'r1' } }));
  const made = await call('/api/clip', { body: { soul: 's_mira', row: 'm0123456789' } });
  assert.equal(made.status, 200);
  assert.deepEqual(await made.json(), { ok: true, clip: { record: 'r1' } });
  assert.deepEqual(asked, [['s_mira', 'm0123456789']]);
  const kept = await call('/api/clip?soul=s_mira&row=m0123456789');
  assert.deepEqual([kept.status, kept.headers.get('content-type'), kept.headers.get('x-content-type-options')], [200, 'video/webm', 'nosniff']);
  assert.deepEqual(Buffer.from(await kept.arrayBuffer()), WEBM);
  assert.equal((await call('/api/clip?soul=s_mira&row=m9999999999')).status, 404, 'no clip kept for that row');
});

test('the page may play a clip read as a blob, and only that is new in its policy', async (t) => {
  const { call } = await page(t, async () => ({ ok: true }));
  const policy = (await call('/')).headers.get('content-security-policy');
  assert.match(policy, /; media-src blob:;/);
  assert.match(policy, /^default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src blob:; media-src blob:; base-uri 'none'/);
});

test('a wrong token, another origin, a missing row or an oversized body make nothing', async (t) => {
  const { asked, call } = await page(t, async () => ({ ok: true }));
  const body = { soul: 's_mira', row: 'm0123456789' };
  const answer = async (r) => [r.status, (await r.json()).code];
  assert.deepEqual(await answer(await call('/api/clip', { body, key: 'f'.repeat(64) })), [403, 'dashboard-capability']);
  assert.deepEqual(await answer(await call('/api/clip', { body, key: null })), [403, 'dashboard-capability']);
  assert.deepEqual(await answer(await call('/api/clip', { body, from: 'https://elsewhere.example' })), [403, 'local-only']);
  assert.deepEqual(await answer(await call('/api/clip', { body: { soul: 's_mira' } })), [400, 'row-required']);
  assert.deepEqual(await answer(await call('/api/clip', { body: { ...body, more: 'x'.repeat(5000) } })), [413, 'request-too-large']);
  assert.deepEqual(await answer(await call('/api/clip?soul=s_mira&row=m0123456789', { key: 'f'.repeat(64) })), [403, 'dashboard-capability']);
  assert.deepEqual(asked, []);
});

test('one clip at a time: a second asked while one is being made answers busy, and the next after it is made', async (t) => {
  let done;
  const first = new Promise((ok) => { done = ok; });
  const { asked, call } = await page(t, (soul, row) => (row === 'm0000000001' ? first : { ok: true, row }));
  const making = call('/api/clip', { body: { soul: 's_mira', row: 'm0000000001' } });
  while (!asked.length) await new Promise((r) => setTimeout(r, 5));
  const busy = await (await call('/api/clip', { body: { soul: 's_bo', row: 'm0000000002' } })).json();
  assert.deepEqual([busy.ok, busy.code], [false, 'busy']);
  done({ ok: true, row: 'm0000000001' });
  assert.deepEqual(await (await making).json(), { ok: true, row: 'm0000000001' });
  assert.deepEqual(await (await call('/api/clip', { body: { soul: 's_bo', row: 'm0000000002' } })).json(), { ok: true, row: 'm0000000002' });
  assert.deepEqual(asked.map(([, row]) => row), ['m0000000001', 'm0000000002']);
});
