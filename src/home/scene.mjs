// soulsimulation/soulsimulation#9535: `scene`, a soft script several Souls play live. A person writes one plain
// page: who, where, what happens, what makes it good. The director (the chat that looks after the Souls) starts it,
// says when each part begins, changes it when something goes wrong, and ends it; the measure fills itself in.
//
//   scene                              the scene that is on: what has begun, who has done something since, what is next
//   scene start <page>                 reads the page; each Soul's own part is in its `turn` from now on
//   scene now <n | "<what begins>">    a part begins: step n, or one that is not on the page; names whose turns to start
//   scene change "<what, and why>"     the page no longer holds: told to the Souls it names (or to all), and kept
//   scene end --good <n,n | all | none> [--tokens-from <file|folder>]... ["<words>"]    what came out, and what differently
//
// It moves no Soul and holds no clock: a part begins when the director says so, and what a Soul does about it is decided
// in that Soul's own turn, whose answer (`turn`) holds only that Soul's part. A Soul of another owner on the page is a
// guest: invited in the world, never directed.
//
// The page is plain text with these headings, in any order (`#` or a colon; only the first three are needed):
//
//   # <title>          Where: <place>          Who: a line each, `- Mira, who cooks`
//   What happens: a line each; one that opens "When <cue>:" begins at that cue, never at a time
//   Good when: a line each, what makes the scene good          If it goes wrong: a line each, for the director alone
//
// Files, in `.souls/director/`: `scene.json`, the scene that is on; `scenes.jsonl`, a line for each that ended.
//
// The measure, from what the Souls' clients write down anyway (`souls/<id>/runtime/trace.jsonl`, stats/trace.mjs):
// "seen" is the first act a Soul sent after the part began that the world took: from then on whoever looks sees it.
// Turns are the `turn` commands its clients answered. Tokens are known only to the app: from the files it wrote, named by
// `--tokens-from` (a folder: every `.jsonl` in it); else "not known", never an estimate.
import { appendFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { Refused } from '../match/match.mjs';
import { openTrace } from '../stats/trace.mjs';
import { frontOf, turnRun } from '../wake/turn.mjs';
import { putPrivate } from './held.mjs';
import { runtimeOf } from './home.mjs';

export const USAGES = {
  start: 'scene start <page>', now: 'scene now <n | "<what begins>">', change: 'scene change "<what, and why>"',
  end: 'scene end --good <n,n | all | none> [--tokens-from <file | folder>]... ["<words>"]',
};
/** The page's limits: bytes, lines under a heading, bytes of one line. A scene nobody touched for so long is over. */
export const PAGE_MOST = 8000, LINES_MOST = 20, LINE_BYTES = 300, STALE_MS = 6 * 3_600_000;
const NOT_KNOWN = 'not known';
const secs = (ms) => Math.round(ms / 100) / 10;
const flat = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim();
const dirOf = (home) => join(home, 'director'), fileOf = (home) => join(dirOf(home), 'scene.json');

// ---- the page ----

const HEADS = [['where', /^where$/i], ['who', /^who(?: is in it| plays)?$/i], ['wrong', /^(?:(?:if|when) (?:it|something) )?goes wrong$/i], ['good', /^good(?: when| if)?$|^what makes (?:it|the scene) good$/i], ['steps', /^(?:what )?happens$|^steps$/i]];
/** The page's parts, as written: `{title, where, who: [{name, part}], steps: [{n, cue, words}], good, wrong, unread}`. */
export function readPage(text) {
  const page = { title: null, where: '', who: [], steps: [], good: [], wrong: [], unread: [] }, items = { who: [], steps: [], good: [], wrong: [] };
  let at = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim(), item = /^(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (!line) continue;
    if (!item) {
      const h = /^#{1,6}\s*(.+?)\s*#*$/.exec(line)?.[1] ?? null, said = h ?? line, before = flat(said.split(':')[0]);
      const head = h !== null || said.includes(':') ? HEADS.find(([, re]) => re.test(before)) : undefined;
      if (head) {
        [at] = head;
        const rest = flat(/:\s*(.*)$/.exec(said)?.[1]);
        if (rest) { if (at === 'where') page.where = rest; else items[at].push(rest); }
        continue;
      }
      if (h !== null) { if (page.title === null) { page.title = flat(h.replace(/^scene:\s*/i, '')); at = null; } else { page.unread.push(flat(h)); at = 'unread'; } continue; }
    }
    const words = flat(item ? item[1] : line);
    if (at === 'where') page.where = flat(`${page.where} ${words}`);
    else if (at in items) { if (item || !items[at].length) items[at].push(words); else items[at][items[at].length - 1] += ` ${words}`; }
  }
  page.who = items.who.map((w) => { const m = /^(.+?)(?:\s*[,:(]\s*|\s+[-–]\s+)(.*?)\)?$/.exec(w); return m ? { name: flat(m[1]), part: flat(m[2]) } : { name: w, part: '' }; });
  page.steps = items.steps.map((w, k) => { const m = /^((?:when|once|as soon as|after)\b[^:]*):\s*(.+)$/i.exec(w); return { n: k + 1, cue: m ? flat(m[1]) : null, words: m ? flat(m[2]) : w }; });
  page.good = items.good; page.wrong = items.wrong;
  return page;
}

/** What the page lacks or has too much of, in plain words; none: it can be played. */
export function pageFaults(page) {
  const long = [...page.who.map((w) => w.part), ...page.steps.map((s) => s.words), ...page.good, ...page.wrong].find((w) => Buffer.byteLength(w) > LINE_BYTES);
  return [!page.title && 'no title: a first line `# <title>`', !page.who.length && 'nobody under "Who": a line each, `- Mira, who cooks`', !page.steps.length && 'nothing under "What happens": a line each',
    ...['who', 'steps', 'good', 'wrong'].filter((k) => page[k].length > LINES_MOST).map((k) => `more than ${LINES_MOST} lines (${k})`),
    long && `a line over ${LINE_BYTES} bytes: "${long.slice(0, 40)}…"`].filter(Boolean);
}

/** The names of `cast` that `words` say, as whole words. */
const namesIn = (words, cast) => cast.filter(({ name }) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(words)).map((c) => c.name);

/** Of `names`, those the words have doing something: at the start of a clause (`Mira welcomes Dov, and Bo claps`: Mira, Bo). */
const doing = (words, names) => names.filter((n) => new RegExp(`(?:^|[,;.]\\s*|\\b(?:and|then|while)\\s+)${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(words));

// ---- the scene that is on ----

export function sceneOn(home, now = Date.now()) {
  let s;
  try { s = JSON.parse(readFileSync(fileOf(home), 'utf8')); } catch { return null; }
  const last = Math.max(s.startedAt, ...s.begun.map((b) => b.at), ...s.changes.map((c) => c.at));
  return { ...s, stale: now - last > STALE_MS };
}
const needed = (home, now) => {
  const s = sceneOn(home, now);
  if (!s) throw new Refused('no-scene', `no scene is on: ${USAGES.start}`);
  return s;
};
const keep = (home, { stale: _s, ...s }) => { mkdirSync(dirOf(home), { recursive: true, mode: 0o700 }); putPrivate(fileOf(home), s); };
const quoted = (w) => `"${w.replace(/\.$/, '')}"`;
const stepName = (b) => (b.n ? `step ${b.n} (${quoted(b.words)})` : quoted(b.words));

const runOf = (c) => turnRun(frontOf({ id: c.soul, name: c.name }));

/** `scene start <page>`: `souls` are the home's Souls (`{id, name}`). */
export function startScene(home, file, souls, now = Date.now()) {
  const on = sceneOn(home, now);
  if (on && !on.stale) throw new Refused('scene-on', `"${on.title}" is on: end it first (${USAGES.end})`);
  let text;
  try { if (statSync(file).size > PAGE_MOST) throw new Refused('scene-page', `the page is over ${PAGE_MOST} bytes: a scene fits on one page`); text = readFileSync(file, 'utf8'); } catch (e) { if (e instanceof Refused) throw e; throw new Refused('scene-page', `cannot read ${basename(file)} (${e.code ?? e.message})`); }
  const page = readPage(text), faults = pageFaults(page);
  if (faults.length) throw new Refused('scene-page', faults.join('; '));
  const cast = page.who.map((w) => { const of = souls.filter((s) => s.name?.toLowerCase() === w.name.toLowerCase()); return { ...w, soul: of.length === 1 ? of[0].id : null, ...(of.length === 1 ? { name: of[0].name } : {}) }; });
  const twins = page.who.find((w) => souls.filter((s) => s.name?.toLowerCase() === w.name.toLowerCase()).length > 1);
  if (twins) throw new Refused('scene-cast', `two Souls of this home are called ${twins.name}: a page cannot say which; give one another name first (\`profile name\`)`);
  const own = cast.filter((c) => c.soul), guests = cast.filter((c) => !c.soul).map((c) => c.name);
  if (!own.length) throw new Refused('scene-cast', `none of ${cast.map((c) => c.name).join(', ')} is one Soul of this home: \`list\` names them, \`cast up\` makes them`);
  const steps = page.steps.map((s) => { const who = namesIn(s.words, cast); return { ...s, who: who.length ? who : cast.map((c) => c.name) }; });
  const scene = { v: 1, title: page.title, where: page.where, page: basename(file), startedAt: now, cast, steps, good: page.good, wrong: page.wrong, begun: [], changes: [], directs: 0 };
  keep(home, scene);
  return { ok: true, scene: page.title, where: page.where, cast: cast.map((c) => `${c.name}${c.part ? `: ${c.part}` : ''}`), ...(guests.length ? { guests, guestsSay: 'not Souls of this home: invite them in the world; they are never directed' } : {}),
    steps: steps.map((s) => `${s.n}. ${s.cue ? `${s.cue}: ` : ''}${s.words}`), ...(page.good.length ? { good: page.good.map((g, k) => `${k + 1}. ${g}`) } : {}), ...(page.wrong.length ? { wrong: page.wrong } : {}), ...(page.unread.length ? { unread: page.unread } : {}),
    turns: own.map(runOf),
    then: `each its turn now, to take its place (\`turns\`); when they stand ready, \`scene now 1\`. The page is soft: \`scene\` says who has done something; when it goes another way, \`scene change "<what, and why>"\`` };
}

const turnsOf = (scene, names) => scene.cast.filter((c) => c.soul && names.includes(c.name)).map(runOf);

/** `scene now <n|words>`: a part begins. */
export function sceneNow(home, words, now = Date.now()) {
  const scene = needed(home, now), said = flat(words).replace(/^step\s+(?=\d+$)/i, '');
  if (!said) throw new Refused('scene-usage', USAGES.now);
  const low = said.toLowerCase(), like = scene.steps.filter((s) => `${s.cue ?? ''} ${s.words}`.toLowerCase().includes(low));
  const step = /^\d+$/.test(said) ? scene.steps.find((s) => s.n === Number(said)) : like.length === 1 ? like[0] : null;
  if (/^\d+$/.test(said) && !step) throw new Refused('scene-step', `the page has steps 1 to ${scene.steps.length}: ${USAGES.now}`);
  if (!step && Buffer.byteLength(said) > LINE_BYTES) throw new Refused('scene-usage', `at most ${LINE_BYTES} bytes: ${USAGES.now}`);
  const named = step ? step.who : namesIn(said, scene.cast), begun = { at: now, n: step?.n ?? null, words: step?.words ?? said, who: named.length ? named : scene.cast.map((c) => c.name) };
  const missed = step ? scene.steps.filter((s) => s.n < step.n && !scene.begun.some((b) => b.n === s.n)).map((s) => s.n) : [];
  keep(home, { ...scene, begun: [...scene.begun, begun] });
  return { ok: true, now: begun.n ? `${begun.n}. ${begun.words}` : begun.words, ...(begun.n ? {} : { onPage: false }), who: begun.who, ...(missed.length ? { notBegun: missed } : {}), turns: turnsOf(scene, begun.who),
    then: 'each its turn now, side by side; `scene` says when the world has taken what they do' };
}

/** `scene change "<what, and why>"`. */
export function sceneChange(home, words, now = Date.now()) {
  const scene = needed(home, now), said = flat(words);
  if (!said || Buffer.byteLength(said) > LINE_BYTES) throw new Refused('scene-usage', `${USAGES.change}, at most ${LINE_BYTES} bytes`);
  const named = namesIn(said, scene.cast), change = { at: now, words: said, who: named.length ? named : scene.cast.map((c) => c.name) };
  keep(home, { ...scene, changes: [...scene.changes, change] });
  return { ok: true, changed: said, told: change.who, turns: turnsOf(scene, change.who), then: 'it stands at the top of their next turns: give those turns now if it cannot wait' };
}

/** A wish given with `direct` while a scene is on is the director stepping in: counted. */
export function sceneDirected(home, now = Date.now()) {
  const scene = sceneOn(home, now);
  if (scene && !scene.stale) keep(home, { ...scene, directs: (scene.directs ?? 0) + 1 });
}

/** What a Soul's `turn` shows of the scene: its own part, what has begun for it and what was changed; null with none on. */
export function partOf(home, soul, now = Date.now()) {
  const scene = sceneOn(home, now), me = scene && !scene.stale ? scene.cast.find((c) => c.soul === soul) : null;
  if (!me) return null;
  const mine = scene.begun.filter((b) => b.who.includes(me.name)), last = mine.at(-1), changes = scene.changes.filter((c) => c.who.includes(me.name)).slice(-2);
  return { from: 'your owner', title: scene.title, where: scene.where, ...(me.part ? { you: me.part } : {}), with: scene.cast.filter((c) => c !== me).map((c) => c.name),
    ...(last ? { now: last.words, since_s: Math.round((now - last.at) / 1000) } : { now: 'not begun: take your place and be ready' }),
    ...(changes.length ? { changed: changes.map((c) => c.words) } : {}), how: 'yours to carry out your own way; what the world refuses, do another way' };
}

// ---- the measure ----

/** One Soul's acts in `[from, to)`, from its client's trace: `[{at, verbs, taken: ms|null, code}]`, in the order sent. */
export function actsOf(records, from, to) {
  const sent = new Map(), out = [];
  for (const r of records) {
    if (r.k === 'send' && r.t >= from && r.t < to && r.cause !== 'stopped-locally') { const a = { at: r.t, verbs: (r.verbs ?? []).map((v) => String(v).replace(/^.*:/, '')), taken: null, code: null }; sent.set(r.seq, a); out.push(a); }
    const a = r.k === 'answer' ? sent.get(r.seq) : null;
    if (a && a.taken === null && /^accepted/.test(r.cause ?? '')) { a.taken = r.t; a.code = null; } else if (a && a.taken === null && r.code) a.code = r.code;
  }
  return out;
}

/** Each part that began, with what its Souls did about it until the next part of theirs began, or `end`. */
export function partsDone(scene, traces, end) {
  return scene.begun.map((b, k) => ({ ...b, souls: b.who.map((name) => {
    const c = scene.cast.find((x) => x.name === name);
    if (!c?.soul) return { name, guest: true };
    const until = scene.begun.slice(k + 1).find((x) => x.who.includes(name))?.at ?? end;
    const acts = actsOf(traces.get(c.soul) ?? [], b.at, until), first = acts.find((a) => a.taken !== null);
    return { name, seenS: first ? secs(first.taken - b.at) : null, did: [...new Set(acts.filter((a) => a.taken !== null).flatMap((a) => a.verbs.slice(0, 1)))], refused: acts.filter((a) => a.taken === null && a.code).map((a) => a.code) };
  }) }));
}
const tracesOf = (home, scene) => new Map(scene.cast.filter((c) => c.soul).map((c) => { let r = []; try { r = openTrace(runtimeOf(home, c.soul).dir).read(); } catch { /* its client never ran */ } return [c.soul, r]; }));
const counted = (codes) => [...new Set(codes)].map((c) => { const n = codes.filter((x) => x === c).length; return n > 1 ? `${c}, ${n} times` : c; }).join('; ');

/** `scene`: what is on. */
export function sceneNowOn(home, now = Date.now()) {
  const scene = needed(home, now), parts = partsDone(scene, tracesOf(home, scene), now), next = scene.steps.find((s) => !scene.begun.some((b) => b.n === s.n));
  const line = (s) => (s.guest ? `${s.name}: a guest, not known here` : s.seenS !== null ? `${s.name}: ${s.did.join(', ') || 'acted'}, ${s.seenS} s after` : s.refused.length ? `${s.name}: refused (${counted(s.refused)})` : `${s.name}: nothing yet`);
  return { ok: true, scene: scene.title, on_s: Math.round((now - scene.startedAt) / 1000), ...(scene.stale ? { stale: 'nobody touched it for hours: its Souls no longer see it; end it' } : {}),
    begun: parts.map((p) => ({ part: p.n ? `${p.n}. ${p.words}` : p.words, souls: p.souls.map(line) })), ...(next ? { next: `${next.n}. ${next.cue ? `${next.cue}: ` : ''}${next.words}` } : { next: `every step has begun: ${USAGES.end}` }),
    ...(scene.changes.length ? { changes: scene.changes.map((c) => c.words) } : {}) };
}

/**
 * The tokens an app wrote down itself: a session file of Claude Code (a JSON line a message, each with its `usage`; a
 * message written in several lines is counted once) or the one JSON answer of a run that printed `usage`. Only what falls
 * in the scene, where a line says when. Null when the file holds none: never an estimate.
 */
export function tokensIn(text, from, to) {
  const rows = (() => { try { return [JSON.parse(text)]; } catch { return text.split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }); } })();
  const seen = new Map();
  for (const [k, r] of rows.entries()) {
    const u = r?.message?.usage ?? r?.usage, at = Date.parse(r?.timestamp ?? '');
    if (!u || typeof u !== 'object' || (Number.isFinite(at) && (at < from || at > to))) continue;
    seen.set(r.message?.id ?? r.uuid ?? k, u);
  }
  if (!seen.size) return null;
  const of = (key) => [...seen.values()].reduce((n, u) => n + (Number.isFinite(u[key]) ? u[key] : 0), 0);
  return { in: of('input_tokens') + of('cache_creation_input_tokens') + of('cache_read_input_tokens'), of_it_cached: of('cache_read_input_tokens'), out: of('output_tokens') };
}

/** What `--tokens-from <file>` names: the file, or every `.jsonl` file of a folder (a chat's helpers, one file each). */
const filesIn = (f) => { try { if (statSync(f).isDirectory()) return readdirSync(f).filter((n) => n.endsWith('.jsonl')).map((n) => join(f, n)); } catch { /* said when it is read */ } return [f]; };

/** The words of `scene end`, or what is wrong with them. */
export function endArgs(args) {
  const a = { good: null, files: [], words: [] };
  for (let k = 0; k < args.length; k++) {
    if (args[k] === '--good' && args[k + 1] !== undefined) a.good = args[++k];
    else if (args[k] === '--tokens-from' && args[k + 1] !== undefined) a.files.push(args[++k]);
    else if (args[k].startsWith('--')) throw new Refused('scene-usage', USAGES.end);
    else a.words.push(args[k]);
  }
  if (a.good !== null && !/^(all|none|\d+(,\d+)*)$/i.test(a.good)) throw new Refused('scene-usage', USAGES.end);
  return { ...a, words: flat(a.words.join(' ')) };
}

/** `scene end`: the measure, and in plain sentences what came out differently from the page. */
export function endScene(home, args, now = Date.now()) {
  const scene = needed(home, now), a = endArgs(args);
  if (a.good === null && scene.good.length) throw new Refused('scene-good', `say which came true, --good <n,n | all | none>: ${scene.good.map((g, k) => `${k + 1}. ${g}`).join(' ')}`);
  const reached = new Set(a.good === null || /^none$/i.test(a.good) ? [] : /^all$/i.test(a.good) ? scene.good.map((_, k) => k + 1) : a.good.split(',').map(Number));
  const beyond = [...reached].filter((n) => n < 1 || n > scene.good.length);
  if (beyond.length) throw new Refused('scene-good', `the page has ${scene.good.length} lines under "Good when"`);
  const files = a.files.flatMap(filesIn).map((f) => { let t; try { t = tokensIn(readFileSync(f, 'utf8'), scene.startedAt, now); } catch (e) { throw new Refused('scene-tokens', `cannot read ${basename(f)} (${e.code ?? e.message})`); } return t; });
  const known = files.filter(Boolean), traces = tracesOf(home, scene), parts = partsDone(scene, traces, now);

  const out = [], own = (p) => p.souls.filter((s) => !s.guest), step = (n) => scene.steps.find((s) => s.n === n);
  const never = scene.steps.filter((s) => !scene.begun.some((b) => b.n === s.n));
  for (const s of never) out.push(`Step ${s.n} never began: ${quoted(s.words)}.`);
  const order = scene.begun.map((b) => b.n).filter(Boolean);
  for (const [k, n] of order.entries()) { const later = order.slice(k + 1).find((m) => m < n && order.indexOf(m) > k); if (later) out.push(`Step ${n} began before step ${later}.`); }
  for (const n of new Set(order)) { const times = order.filter((m) => m === n).length; if (times > 1) out.push(`Step ${n} was begun ${times} times: ${quoted(step(n).words)}.`); }
  for (const b of scene.begun.filter((x) => !x.n)) out.push(`Not on the page: ${quoted(b.words)}.`);
  for (const p of parts) {
    // begun again later: only the last time tells what came of it
    if (p.n && scene.begun.some((b) => b.n === p.n && b.at > p.at)) continue;
    const idle = own(p).filter((s) => s.seenS === null);
    for (const s of idle.filter((x) => x.refused.length)) out.push(`In ${stepName(p)} the world refused what ${s.name} tried (${counted(s.refused)}).`);
    const does = doing(p.words, p.who), none = idle.filter((x) => !x.refused.length && (!does.length || does.includes(x.name))).map((s) => s.name);
    if (none.length) out.push(`In ${stepName(p)} ${none.join(' and ')} did nothing that shows.`);
  }
  for (const c of scene.changes) out.push(`Changed: ${c.words.replace(/[.!]$/, '')}.`);
  scene.good.forEach((g, k) => { if (!reached.has(k + 1)) out.push(`Did not come true: ${quoted(g)}.`); });
  if (!out.length) out.push('It came out as the page says.');

  const seen = parts.flatMap((p) => own(p).map((s) => s.seenS)).filter((s) => s !== null).sort((x, y) => x - y), all = [...traces.values()].flat().filter((r) => r.t >= scene.startedAt && r.t <= now);
  const lastOf = (n) => parts.filter((p) => p.n === n).at(-1), done = !never.length && scene.steps.every((s) => { const p = lastOf(s.n); return !own(p).length || own(p).some((x) => x.seenS !== null); }) && reached.size === scene.good.length;
  const measure = {
    done, took_s: Math.round((now - scene.startedAt) / 1000), steps: `${scene.steps.length - never.length} of ${scene.steps.length} begun`, good: scene.good.length ? `${reached.size} of ${scene.good.length} came true` : 'the page does not say',
    now_to_seen_s: seen.length ? { first: seen[0], middle: seen[Math.floor(seen.length / 2)], last: seen.at(-1), of: seen.length } : NOT_KNOWN,
    each: parts.map((p) => ({ part: p.n ?? p.words, seen_s: Object.fromEntries(p.souls.map((s) => [s.name, s.guest ? 'a guest' : s.seenS ?? 'not seen'])) })),
    turns: all.filter((r) => r.k === 'cmd' && r.op === 'turn' && !r.code).length, acts: [...traces.values()].reduce((n, r) => n + actsOf(r, scene.startedAt, now + 1).length, 0), read_bytes: all.filter((r) => r.k === 'cmd').reduce((n, r) => n + (r.bytes ?? 0), 0),
    tokens: known.length ? { in: known.reduce((n, t) => n + t.in, 0), of_it_cached: known.reduce((n, t) => n + t.of_it_cached, 0), out: known.reduce((n, t) => n + t.out, 0), from: `${known.length} of ${files.length} files` } : NOT_KNOWN,
    by_hand: { changes: scene.changes.length, not_on_page: scene.begun.filter((b) => !b.n).length, wishes: scene.directs ?? 0 },
  };
  const hand = measure.by_hand.changes + measure.by_hand.not_on_page + measure.by_hand.wishes;
  const say = [`"${scene.title}" ${done ? 'was played to its end' : 'did not come out whole'}: ${measure.steps}, ${measure.good}.`, ...out, ...(a.words ? [`The director adds: ${a.words}`] : []),
    `${seen.length ? `From "now" to seen: ${measure.now_to_seen_s.middle} s in the middle, ${measure.now_to_seen_s.last} s at most. ` : ''}Turns: ${measure.turns}. Tokens: ${known.length ? `${measure.tokens.in} read (${measure.tokens.of_it_cached} from the cache), ${measure.tokens.out} written` : NOT_KNOWN}. The director stepped in ${hand} time${hand === 1 ? '' : 's'}.`];
  appendFileSync(join(dirOf(home), 'scenes.jsonl'), JSON.stringify({ v: 1, title: scene.title, startedAt: new Date(scene.startedAt).toISOString(), endedAt: new Date(now).toISOString(), cast: scene.cast.map((c) => c.name), measure, differently: out, ...(a.words ? { words: a.words } : {}) }) + '\n', { mode: 0o600 });
  rmSync(fileOf(home), { force: true });
  return { ok: true, scene: scene.title, say, measure };
}

/** `scene [start|now|change|end] ...`. `souls` are the home's Souls. */
export function sceneCommand(home, [what, ...args], { souls, now = Date.now() } = {}) {
  if (what === undefined) return sceneNowOn(home, now);
  if (what === 'start' && args.length === 1) return startScene(home, args[0], souls, now);
  if (what === 'now' && args.length) return sceneNow(home, args.join(' '), now);
  if (what === 'change' && args.length) return sceneChange(home, args.join(' '), now);
  if (what === 'end') return endScene(home, args, now);
  throw new Refused('scene-usage', USAGES[what] ?? `scene | ${Object.values(USAGES).join(' | ')}`);
}
