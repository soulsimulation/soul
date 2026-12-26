#!/usr/bin/env node
// The resolve set (soulsimulation/soulsimulation#7175): an owner's words, as an agent hears them, and the things meant, on a
// local Eden with a small cast. Each phrase is asked two ways of a Soul's own background process, and scored:
//
// - before: today's commands as an agent uses them: `find <words>` for the ids, then `inspect <first id>` for its
//   place, state and acts (two calls; a find with nothing found is one).
// - after: `resolve <words>`: the things meant, ranked, each with its place, what it holds, its state and its acts as
//   ready commands, in one call.
//
//   node tools/client-eval/resolve/run.mjs [--only before|after] [--write <results.json>] [--keep] [--mail]
//   node tools/client-eval/resolve/run.mjs --serve [--no-cast]   the world up with its cast (or none), until stopped
//
// The world is built, checked and served by the search runner (`../search/run.mjs` `served`), with this set's facts
// hash and cast (`phrases.json`). Top-1: the first answer is accepted; top-3: an accepted answer is among the first
// three (`several`: `want` different ones); `none`: nothing found. Time: the round trip of each call to the daemon,
// summed over an ask's calls, the median of five after the scored ask. SOULS_CHECKOUT names the world side.
//
// Right in one call, the first score: the first command an agent would send acts on an accepted thing (`none`: it
// acts on nothing). Before, that is `act <verb>:<words>`, which acts only on a find with one best answer and no word
// dropped (`oneMatch`), else is refused. After, it is the act of `meant[0]` (`meantOf`), the row an owner's message
// carries first.
//
// `--mail` (after): the world test. The owner writes "sit on the bench by the pond"; the open message's first `meant`
// act is a sit, and sent as it is, it ends `done`.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from '../../lib/is-main.mjs';
import { engine, movedLine, served, stopStarted, todays } from '../search/run.mjs';
import { atEnd } from '../ends.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const SET = JSON.parse(readFileSync(join(here, 'phrases.json'), 'utf8'));

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;

/** One phrase's outcome from the ids an answer gave, in order, and `sent`, the id its first command acts on (null:
 *  that command is refused). */
export function judge(p, ids, sent = ids[0] ?? null) {
  if (p.expect === 'none') return { one: sent == null, top1: ids.length === 0, top3: ids.length === 0 };
  const ok = new Set(p.accept.map((a) => a.id)), three = new Set(ids.slice(0, 3).filter((id) => ok.has(id)));
  return { one: sent != null && ok.has(sent), top1: ok.has(ids[0]), top3: p.expect === 'several' ? three.size >= (p.want ?? 1) : three.size > 0 };
}

/** The measures of one way over its results (`{outcome, ms, calls}`). */
export function measures(rs) {
  const n = rs.length, c = (f) => rs.filter(f).length;
  return { n, one: c((r) => r.outcome.one), top1: c((r) => r.outcome.top1), top3: c((r) => r.outcome.top3), medianMs: round(median(rs.map((r) => r.ms))), calls: round(rs.reduce((s, r) => s + r.calls, 0) / (n || 1), 2) };
}

/** An accepted answer named by what does not change: a cast member's body by its name (`{soul}`), an activity by its
 *  kind and members (`{activity, with}`), resolved on the copy by `find`. */
async function accepted(p, ask) {
  const out = [];
  for (const a of p.accept) {
    if (a.id) { out.push(a); continue; }
    if (a.soul) { const f = (await ask({ op: 'find', words: a.soul, limit: 3 })).found?.find((x) => x.name === a.soul && x.soul); out.push({ id: f?.id ?? null, name: a.soul }); }
    if (a.activity) {
      const same = (m) => m.length === a.with.length && a.with.every((n) => m.includes(n));
      const f = (await ask({ op: 'find', words: 'what is on', limit: 50 })).found?.find((x) => String(x.kind).replace(/@.*$/, '').includes(a.activity) && same(x.members ?? []));
      out.push({ id: f?.id ?? null, name: `${a.activity} of ${a.with.join(', ')}` });
    }
  }
  return out;
}

const ways = {
  async before(p, ask) {
    const words = p.q, f = await ask({ op: 'find', words });
    const ids = (f.found ?? []).map((x) => x.id);
    if (ids.length) await ask({ op: 'inspect', this: ids[0].split('/')[0] });
    return { ids, sent: ids.length && !f.tied && !f.unmatched?.length ? ids[0] : null, calls: ids.length ? 2 : 1, answer: f };
  },
  async after(p, ask) {
    const r = await ask({ op: 'resolve', words: p.q }), { meantOf } = await import('../../../src/find/resolve.mjs');
    const first = meantOf(r.found ?? [], p.q)[0];
    return { ids: (r.found ?? []).map((x) => x.id), sent: first?.act ? first.id : null, calls: 1, answer: r };
  },
};

async function timed(way, p, ask) {
  const a = performance.now(), got = await ways[way](p, ask), ms = performance.now() - a, times = [];
  for (let k = 0; k < 5; k++) { const t = performance.now(); await ways[way](p, ask); times.push(performance.now() - t); }
  return { ...got, first: ms, ms: median(times) };
}

async function up(dir) {
  const eng = await engine();
  const { world, queries, moved } = await todays('eden', SET.world, SET.phrases, join(dir, 'eden'), eng);
  if (moved) console.log(`eden: the template changed since the set was pinned: ${movedLine(moved)}`);
  SET.phrases = queries;
  return served('eden', world, join(dir, 'eden'), eng, { cast: process.argv.includes('--no-cast') ? [] : world.cast });
}

async function main(argv) {
  const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const dir = mkdtempSync(join(tmpdir(), 'souls-resolve-'));
  const w = await up(dir).catch(async (e) => { await stopStarted(); try { rmSync(dir, { recursive: true, force: true }); } catch { /* a process still ending */ } throw e; });
  if (argv.includes('--serve')) {
    console.log(JSON.stringify({ rows: w.rows.size, soulHome: join(dir, 'eden', 'searcher', '.souls'), dir }));
    atEnd(async () => { await w.stop(); rmSync(dir, { recursive: true, force: true }); });
    return new Promise(() => {});
  }
  // `--only before|after`: one way (the before on a client that has no `resolve`, its tree as main left it)
  const only = opt('--only') ? [opt('--only')] : ['before', 'after'];
  const load = { start: round(loadavg()[0]), cores: cpus().length }, results = [];
  let mailed = null;
  try {
    const lost = [];
    for (const p of SET.phrases) {
      for (const a of p.accept) {
        const id = a.id?.split('/')[0], name = a.name?.split('/')[0];
        if (id && w.rows.get(id)?.name !== name) lost.push(`${p.id}: ${id} is not ${name} (rows so named: ${[...w.rows.values()].filter((r) => r.name === name).map((r) => r.id.replace(/^.*-/, '')).join(' ') || 'none'})`);
      }
      p.accept = await accepted(p, w.ask);
      for (const a of p.accept) if (!a.id) lost.push(`${p.id}: ${a.name}`);
    }
    if (lost.length) throw new Error(`not in the copy:\n  ${lost.join('\n  ')}`);
    for (const p of SET.phrases) {
      const row = { p };
      for (const way of only) {
        const r = await timed(way, p, w.ask);
        if (r.answer.ok === false) throw new Error(`${p.id} ${way}: ${JSON.stringify(r.answer).slice(0, 300)}`);
        row[way] = { ids: r.ids, calls: r.calls, ms: r.ms, outcome: judge(p, r.ids, r.sent), ...(way === 'after' ? { answer: r.answer } : {}) };
      }
      results.push(row);
    }
    if (argv.includes('--mail')) mailed = await mailCheck(w, join(dir, 'eden', 'searcher', '.souls'));
  } finally {
    await w.stop();
    await stopStarted();
    if (!argv.includes('--keep')) rmSync(dir, { recursive: true, force: true });
  }
  load.end = round(loadavg()[0]);
  const m = Object.fromEntries(only.map((k) => [k, measures(results.map((r) => r[k]))]));
  console.log(`resolve set ${SET.schema}: ${results.length} phrases on Eden; load ${load.start} to ${load.end} on ${load.cores} cores`);
  console.log('| | right in one call | top-1 | top-3 | median ms | calls per ask |\n|---|---|---|---|---|---|');
  for (const k of only) console.log(`| ${k} | ${m[k].one} of ${m[k].n} | ${m[k].top1} of ${m[k].n} | ${m[k].top3} of ${m[k].n} | ${m[k].medianMs} | ${m[k].calls} |`);
  if (mailed) console.log(`mail: ${JSON.stringify(mailed)}`);
  const show = (ids) => ids.slice(0, 3).map((id) => `${id.replace(/^[0-9a-f]{32}-/, '')}`).join(', ') || '(none)';
  for (const r of results) if (only.some((k) => !r[k].outcome.top1 || !r[k].outcome.one)) {
    console.log(`${r.p.id} ${r.p.class} "${r.p.q}": ${only.map((k) => `${k} ${r[k].outcome.one ? 'ok' : r[k].outcome.top1 ? 'refused, top-1 ok' : show(r[k].ids)}`).join('; ')}; want ${r.p.accept.map((a) => a.name).join(' | ') || '(none)'}`);
  }
  const out = opt('--write');
  if (out) writeFileSync(resolve(out), JSON.stringify({ schema: 'souls-resolve-results/1', set: SET.schema, load, measures: m, ...(mailed ? { mail: mailed } : {}),
    phrases: results.map((r) => ({ id: r.p.id, q: r.p.q, ...Object.fromEntries(only.map((k) => [k, { one: r[k].outcome.one, top1: r[k].outcome.top1, top3: r[k].outcome.top3, ms: round(r[k].ms), calls: r[k].calls, first: r[k].ids[0] ?? null }])) })) }, null, 1) + '\n');
}

/**
 * The world test: the owner writes MAIL_WORDS; the open message (`pending`) carries `meant`, and its first act, sent
 * as it is by the thin command, ends `done`. `home` is the test Soul's.
 */
const MAIL_WORDS = 'sit on the bench by the pond';
async function mailCheck(w, home) {
  const id = await w.mail(MAIL_WORDS);
  let open = null;
  for (const until = Date.now() + 30_000; !open && Date.now() < until;) {
    open = (await w.ask({ op: 'pending', list: true })).open?.find((m) => m.id === id) ?? null;
    if (!open) await new Promise((r) => setTimeout(r, 200));
  }
  if (!open) throw new Error(`mail: the message ${id} never reached the Soul`);
  const act = open.meant?.[0]?.act;
  if (!/^act sit:/.test(act ?? '')) throw new Error(`mail: the message's first meant act is no sit: ${JSON.stringify(open).slice(0, 400)}`);
  const { spawnSync } = await import('node:child_process');
  const words = act.split(' ').slice(1);
  const r = spawnSync(process.execPath, [join(here, '../../../src/cli/souls.mjs'), 'act', ...words, '--soul', w.soul], { env: { ...process.env, SOULS_HOME: home }, encoding: 'utf8', timeout: 120_000 });
  const got = JSON.parse(r.stdout.trim().split('\n').at(-1) || '{}');
  const out = { words: MAIL_WORDS, meant: open.meant.map((m) => `${m.name}: ${m.act.replace(/[0-9a-f]{32}-/g, '').replace(/ --for \S+/, ' --for <id>')}`), phase: got.phase ?? got.code ?? null };
  if (got.phase !== 'done') throw new Error(`mail: ${act} ended ${JSON.stringify(got).slice(0, 400)}`);
  return out;
}

if (isMain(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(String(e?.stack ?? e)); process.exit(1); });
