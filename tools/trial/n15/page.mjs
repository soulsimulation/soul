// A trial, not for main (soulsimulation/soulsimulation#9535): the world's own page in a headless browser beside the
// goal, and what it draws from, written down every few seconds. Nothing is sent from it.
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { cut, log, sleep } from './world.mjs';

export async function watchPage(world, { souls, every = 12_000, over = () => false } = {}) {
  const at = (p) => import(pathToFileURL(join(souls, p)).href);
  const { resolvePlaywright, launchArgs } = await at('tools/playtest/lib/platform.mjs'), { pageState } = await at('tools/first-day/page.mjs');
  const pw = resolvePlaywright(), browser = await pw.chromium.launch({ headless: true, args: launchArgs({ gpu: 'swiftshader' }).args });
  const page = await (await browser.newContext({ viewport: { width: 480, height: 300 }, deviceScaleFactor: 1 })).newPage(), errors = new Set();
  page.on('pageerror', (e) => errors.add(String(e.message ?? e).slice(0, 200)));
  await page.goto(world.page, { waitUntil: 'domcontentloaded', timeout: 120_000 }).catch((e) => log(`PAGE goto ${e.message}`));
  let first = true, seen = null;
  const look = async () => {
    const s = await pageState(page);
    // a bigint or a map is no JSON: everything goes out as plain words
    const x = await page.evaluate(() => { const plain = (v, d = 0) => (typeof v === 'bigint' ? String(v) : v === null || typeof v !== 'object' ? v : d > 4 ? '…' : v instanceof Map ? plain(Object.fromEntries([...v].slice(0, 30)), d + 1) : Array.isArray(v) ? v.slice(0, 30).map((i) => plain(i, d + 1)) : Object.fromEntries(Object.entries(v).slice(0, 30).map(([k, i]) => [k, plain(i, d + 1)])));
      const e = window.__soulsEntity, m = e?.layer?.model, all = [...(m?.entities?.values?.() ?? [])], by = new Map(all.map((q) => [q.id, q]));
      // the things the page holds that are in another thing, under that thing: a part in its place
      const inside = {}; for (const q of all) { const at = q.in?.parent && by.get(q.in.parent); if (at) (inside[at.name ?? at.id] ??= []).push(q.name ?? q.id); }
      const tables = all.filter((q) => /meal|piste|quiz/.test(JSON.stringify([q.name, q.kind, q.type, q.label]) ?? '')).map((q) => plain(q)); let f = null; try { f = e?.transportFrame?.(); } catch { /* not yet */ }
      const en = Object.entries(f?.entities ?? {}), kinds = {}; for (const [, v] of en) { const k = v.kind ?? v.type ?? '?'; kinds[k] = (kinds[k] ?? 0) + 1; }
      const names = {}; let drawn = 0; e?.scene?.traverse?.((o) => { if (o.visible && (o.isMesh || o.isSkinnedMesh)) { drawn++; const n = String(o.name || o.parent?.name || '').slice(0, 40); if (n) names[n] = (names[n] ?? 0) + 1; } });
      return { inside, tables, held: all.length, thing: plain(all.find((q) => q.in?.parent && q.in.parent !== 'world') ?? null), arrived: !!document.querySelector('.viewer-history[data-viewer-ready="true"]') && !document.querySelector('.viewer-arrival'), stream: plain(window.__soulsStream ?? null), carry: plain(window.__soulsCarry ?? null), kinds, drawn, names, sample: plain(en.slice(0, 2)), view: Object.keys(window.__soulsV2 ?? {}) }; }).catch((e) => ({ error: e.message.slice(0, 200) }));
    return { s, x };
  };
  const say = (tag, { s, x }) => {
    const souls = (s.souls ?? []).map((q) => `${q.name}:${typeof q.doing === 'string' ? q.doing : JSON.stringify(q.doing)}@${(q.p ?? []).map?.((n) => Number(n).toFixed(1)).join(',')}${q.seatHeight ? ` seat ${q.seatHeight}` : ''}${q.activity ? ` ${typeof q.activity === 'string' ? q.activity : JSON.stringify(q.activity)}` : ''}`);
    log(`PAGE ${tag} arrived ${x.arrived} live ${s.live} souls ${souls.length} inside ${cut(Object.fromEntries(Object.entries(x.inside ?? {}).map(([k, v]) => [k, v.length])), 400)} ticks ${JSON.stringify(s.ticks)} kinds ${cut(x.kinds ?? {}, 500)} | ${cut(souls.join(' ; '), 1800)}`);
    if (first && souls.length) { first = false; log(`PAGE first ${cut({ thing: x.thing, tables: x.tables, view: x.view, stream: x.stream, carry: x.carry, sample: x.sample, text: s.text?.slice(0, 300) }, 3000)}`); }
  };
  const loop = (async () => { while (!over()) { const v = await look(); seen = v; say('see', v); if (errors.size) { log(`PAGE errors ${cut([...errors], 600)}`); errors.clear(); } await sleep(every); } })().catch((e) => log(`PAGE ${e.message}`));
  return { mark: async (k) => { const v = await look(); say(`at "${k}"`, v); log(`PAGE things at "${k}" ${v.x.held} held; inside ${cut(v.x.inside, 2500)}; tables ${cut(v.x.tables, 2500)}`); }, end: async () => { await loop; await browser.close(); } };
}
