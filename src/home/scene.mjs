// soulsimulation/soulsimulation#9535: `scene`, a soft script several Souls play live. A person writes one plain
// page: who, where, what happens, what makes it good. The director (the chat that looks after the Souls) starts it,
// says when each part begins, changes it when something goes wrong, and ends it; the measure fills itself in.
//
//   scene                              the scene that is on, by the page's numbers: who has done something since, what is next
//   scene start <page>                 reads the page; each Soul's own part is in its `turn` from now on
//   scene now <n | "<what begins>">    a part begins: step n, or one that is not on the page; names whose turns to start
//   scene change "<what, and why>"     the page no longer holds: told to the Souls it names (or to all), and kept
//   scene end --good <n,n | all | none> [--tokens-from <file|folder>]... ["<words>"]    what came out, and what differently
//
// It moves no Soul and holds no clock: a part begins when the director says so, and what a Soul does about it is decided
// in that Soul's own turn, whose answer (`turn`) holds only that Soul's part, as the director's words, never the owner's.
// A Soul of another owner on the page is a guest (`- Otto (guest), who ...`): invited in the world, never directed.
//
// `scene` is the director's. An unattended turn is refused it (away/owner.mjs). A turn a helper takes beside the director
// cannot be told from the director's own chat, so `scene` alone never repeats the page's words: numbers and names only.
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
// Joining and letting go of an act are none; an act of a plan made earlier counts, as the record does not mark it.
// Turns are the `turn` commands its client answered. A Soul whose record is missing, cannot be read or no longer goes back
// to the start is "not known", for that Soul alone. Tokens are known only to the app: from the files it wrote, named by
// `--tokens-from` (a folder: every `.jsonl` in it), each message once; else "not known", never an estimate.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { Refused } from '../match/match.mjs';
import { openTrace } from '../stats/trace.mjs';
import { frontOf, turnRun } from '../wake/turn.mjs';
import { putPrivate } from './held.mjs';
import { runtimeOf } from './home.mjs';
import { withHomeLock } from './lock.mjs';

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
  page.who = items.who.map((w) => { const g = /^(.+?)\s*\(\s*(?:an?\s+|our\s+)?guest(?:\s+from\s[^,)]*)?\s*(?:[,:;]\s*([^)]*))?\)\s*[,:–-]?\s*(.*)$/i.exec(w); if (g) return { name: flat(g[1]), part: flat(`${g[2] ?? ''} ${g[3]}`), guest: true }; const m = /^(.+?)(?:\s*[,:(]\s*|\s+[-–]\s+)(.*?)\)?$/.exec(w); return m ? { name: flat(m[1]), part: flat(m[2]) } : { name: w, part: '' }; });
  page.steps = items.steps.map((w, k) => { const m = /^((?:when|once|as soon as|after)\b[^:]*):\s*(.+)$/i.exec(w); return { n: k + 1, cue: m ? flat(m[1]) : null, words: m ? flat(m[2]) : w }; });
  page.good = items.good; page.wrong = items.wrong;
  return page;
}

/** What the page lacks or has too much of, in plain words; none: it can be played. */
export function pageFaults(page) {
  const long = [page.title ?? '', page.where, ...page.who.map((w) => w.part), ...page.steps.map((s) => s.words), ...page.good, ...page.wrong].find((w) => Buffer.byteLength(w) > LINE_BYTES);
  return [!page.title && 'no title: a first line `# <title>`', !page.who.length && 'nobody under "Who": a line each, `- Mira, who cooks`', !page.steps.length && 'nothing under "What happens": a line each',
    ...['who', 'steps', 'good', 'wrong'].filter((k) => page[k].length > LINES_MOST).map((k) => `more than ${LINES_MOST} lines (${k})`),
    long && `a line over ${LINE_BYTES} bytes: "${long.slice(0, 40)}…"`].filter(Boolean);
}

/** Where `words` say a name of `cast`, as whole words and written as on the page or as the Soul's own (`small`: in any
 *  case); the longest name first, so "Bo Lee" is not Bo: `[{name, word, at}]`. */
function mentions(words, cast, small = false) {
  const key = (n) => (small ? n.toLowerCase() : n), by = new Map(cast.flatMap((c) => [[key(c.name), c.name], [key(c.said ?? c.name), c.name]])), any = [...by.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  return [...words.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])(?:${any})(?![\\p{L}\\p{N}])`, small ? 'giu' : 'gu'))].map((m) => ({ name: by.get(key(m[0])), word: m[0], at: m.index }));
}
/** The words that stand for all the Souls. "all", "both" and "each" alone do not: "after all, the rain stops" tells nobody. */
const EVERYBODY = /\b(?:everybody|everyone|(?:all|both|each) of (?:them|you)|(?:they|you|them) (?:all|both|each))\b/i;
/** Whom `words` tell: `{who, unsure, all}`. A name in any case is that Soul. `unsure`, `{word, name}`: small letters beside a
 *  name written as on the page, or beside "everybody", may be a word ("Bo Lee will wait", with a Will in the cast).
 *  `all`: the words say everybody. `who` empty and not `all`: they name nobody. */
function whom(words, cast) {
  const exact = mentions(words, cast), small = mentions(words, cast, true).filter((m) => !exact.some((e) => e.at === m.at && e.name === m.name)), all = EVERYBODY.test(words);
  const said = new Set((exact.length ? exact : all ? [] : small).map((m) => m.name));
  return { who: cast.filter((c) => said.has(c.name)).map((c) => c.name), unsure: small.length && (exact.length || all) ? small[0] : null, all };
}
/** The same for words given now, which are told at once: asked, never guessed, and never told to all unless they say so. */
function toldTo(words, cast) {
  const { who, unsure, all } = whom(words, cast);
  if (unsure) throw new Refused('scene-who', `is "${unsure.word}" the Soul ${unsure.name}? For the Soul write ${unsure.name}, for the word use another. Nobody was told yet`);
  if (!who.length && !all) throw new Refused('scene-who', `whom does this tell? Name them (${cast.map((c) => c.name).join(', ')}) or say "everybody". Nobody was told yet`);
  return who.length ? who : cast.map((c) => c.name);
}

/** Those the words have doing something: at the start of a clause (`Mira welcomes Dov, and Bo claps`: Mira, Bo). */
const doing = (words, cast) => mentions(words, cast).filter((m) => /(?:^|[,;.]\s*|\b(?:and|then|while)\s+)$/i.test(words.slice(0, m.at))).map((m) => m.name);

// ---- the scene that is on ----

export function sceneOn(home, now = Date.now()) {
  let s;
  try { s = JSON.parse(readFileSync(fileOf(home), 'utf8')); } catch { return null; }
  if (s?.v !== 1 || ![s.cast, s.steps, s.good, s.begun, s.changes].every(Array.isArray)) return null; // no scene of this client's
  return { ...s, stale: now - touchedAt(s) > STALE_MS };
}
/** When the director last said something of the scene. */
const touchedAt = (s) => Math.max(s.startedAt, ...s.begun.map((b) => b.at), ...s.changes.map((c) => c.at));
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
  if (on && !on.stale) throw new Refused('scene-on', `"${on.title}" is on, begun ${Math.round((now - on.startedAt) / 60_000)} min ago, perhaps by another chat of your owner's: one scene at a time. Is it yours, end it first (${USAGES.end}); else ask your owner`);
  let text;
  try { if (statSync(file).size > PAGE_MOST) throw new Refused('scene-page', `the page is over ${PAGE_MOST} bytes: a scene fits on one page`); text = readFileSync(file, 'utf8'); } catch (e) { if (e instanceof Refused) throw e; throw new Refused('scene-page', `cannot read ${basename(file)} (${e.code ?? e.message})`); }
  const page = readPage(text), faults = pageFaults(page);
  if (faults.length) throw new Refused('scene-page', faults.join('; '));
  const same = (a, b) => a?.toLowerCase() === b?.toLowerCase(), twice = page.who.find((w, k) => page.who.findIndex((x) => same(x.name, w.name)) !== k);
  if (twice) throw new Refused('scene-cast', `two lines under "Who" say ${twice.name}, and a step could not say which is meant: which is which? Give one another name on the page (another owner's Soul: \`- ${twice.name} the guest (guest), who ...\`)`);
  const cast = page.who.map((w) => { const of = w.guest ? [] : souls.filter((s) => same(s.name, w.name)); return { ...w, said: w.name, soul: of.length === 1 ? of[0].id : null, ...(of.length === 1 ? { name: of[0].name } : {}) }; });
  const twins = page.who.find((w) => !w.guest && souls.filter((s) => same(s.name, w.name)).length > 1);
  if (twins) throw new Refused('scene-cast', `two Souls of this home are called ${twins.name}: a page cannot say which; give one another name first (\`profile name\`)`);
  const own = cast.filter((c) => c.soul), guests = cast.filter((c) => !c.soul).map((c) => c.name);
  if (!own.length) throw new Refused('scene-cast', `none of ${cast.map((c) => c.name).join(', ')} is one Soul of this home: \`list\` names them, \`cast up\` makes them`);
  const worlds = new Map(own.map((c) => [souls.find((s) => s.id === c.soul).world ?? null, c.name]).filter(([w]) => w !== null));
  if (worlds.size > 1) throw new Refused('scene-cast', `a scene plays in one world: ${[...worlds].map(([w, name]) => `${name} is in ${w}`).join(', ')}`);
  if (on) kept(home, on, { endedAt: touchedAt(on), left: 'nobody ended it' }); // a stale one: its line is kept
  const read = page.steps.map((s) => ({ ...s, to: whom(s.words, cast) })), steps = read.map(({ to, ...s }) => ({ ...s, who: to.who.length ? to.who : cast.map((c) => c.name) }));
  // told before any part begins, so the page can still be mended
  const unsure = read.flatMap(({ n, to }) => [to.unsure && `step ${n}: "${to.unsure.word}" is read as a word, not as ${to.unsure.name}`, !to.who.length && !to.all && `step ${n} names nobody: all are given it`].filter(Boolean));
  const scene = { v: 1, title: page.title, where: page.where, page: basename(file), startedAt: now, cast, steps, good: page.good, wrong: page.wrong, begun: [], changes: [], directs: 0 };
  keep(home, scene);
  return { ok: true, scene: page.title, where: page.where, cast: cast.map((c) => `${c.name}${c.part ? `: ${c.part}` : ''}`), yours: own.map((c) => c.name), ...(guests.length ? { guests, guestsSay: 'not Souls of this home: invite them in the world; they are never directed' } : {}),
    steps: steps.map((s) => `${s.n}. ${s.cue ? `${s.cue}: ` : ''}${s.words}`), ...(page.good.length ? { good: page.good.map((g, k) => `${k + 1}. ${g}`) } : {}), ...(page.wrong.length ? { wrong: page.wrong } : {}), ...(page.unread.length ? { unread: page.unread } : {}), ...(unsure.length ? { unsure } : {}),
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
  const begun = { at: now, n: step?.n ?? null, words: step?.words ?? said, who: step ? step.who : toldTo(said, scene.cast) };
  const missed = step ? scene.steps.filter((s) => s.n < step.n && !scene.begun.some((b) => b.n === s.n)).map((s) => s.n) : [];
  keep(home, { ...scene, begun: [...scene.begun, begun] });
  return { ok: true, now: begun.n ? `${begun.n}. ${begun.words}` : begun.words, ...(begun.n ? {} : { onPage: false }), who: begun.who, ...(missed.length ? { notBegun: missed } : {}), turns: turnsOf(scene, begun.who),
    then: 'each its turn now, side by side. Then end your call if your app wakes you, else wait for your helpers; then `scene` says what the world has taken. No `sleep` and no loop: held in a command you wake nobody' };
}

/** `scene change "<what, and why>"`. */
export function sceneChange(home, words, now = Date.now()) {
  const scene = needed(home, now), said = flat(words);
  if (!said || Buffer.byteLength(said) > LINE_BYTES) throw new Refused('scene-usage', `${USAGES.change}, at most ${LINE_BYTES} bytes`);
  const change = { at: now, words: said, who: toldTo(said, scene.cast) };
  keep(home, { ...scene, changes: [...scene.changes, change] });
  return { ok: true, changed: said, told: change.who, turns: turnsOf(scene, change.who), then: 'it stands at the top of their next turns: give those turns now if it cannot wait' };
}

/** A wish given with `direct` while a scene is on is the director stepping in: counted. False when it could not be. */
export function sceneDirected(home, now = Date.now()) {
  if (sceneOn(home, now) === null) return true;
  try { return withHomeLock(home, 'scene', () => { const scene = sceneOn(home, now); if (scene && !scene.stale) keep(home, { ...scene, directs: (scene.directs ?? 0) + 1 }); return true; }) ?? false; } catch { return false; }
}

/** What a Soul's `turn` shows of the scene: its own part, what has begun for it and what was changed; null with none on. */
export function partOf(home, soul, now = Date.now()) {
  const scene = sceneOn(home, now), me = scene && !scene.stale ? scene.cast.find((c) => c.soul === soul) : null;
  if (!me) return null;
  const mine = scene.begun.filter((b) => b.who.includes(me.name)), last = mine.at(-1), changes = scene.changes.filter((c) => c.who.includes(me.name)).slice(-2);
  return { from: 'the director of this scene', title: scene.title, where: scene.where, ...(me.part ? { you: me.part } : {}), with: scene.cast.filter((c) => c !== me).map((c) => c.name),
    ...(last ? { now: last.words, since_s: Math.round((now - last.at) / 1000) } : { now: 'not begun: stand ready where your part begins, take no seat and no thing yet unless `you` says so; your part comes as your next turn' }),
    ...(changes.length ? { changed: changes.map((c) => c.words) } : {}), how: 'Your owner\'s own messages and wishes go first. Carry your part out your own way, and you may say no; what the world refuses, do another way. The page and `scene` are the director\'s, not a turn\'s.' };
}

// ---- the measure ----

/** Sent, and nothing to see: a client joins its Soul to the world, an act is let go. */
const NOT_SEEN = /^life:|^souls:cancel$/;
/** One Soul's acts in `[from, to)`, from its client's trace: `[{at, verbs, taken: ms|null, code}]`, in the order sent. */
export function actsOf(records, from, to) {
  const sent = new Map(), out = [];
  for (const r of records) {
    if (r.k === 'send' && r.t >= from && r.t < to && r.cause !== 'stopped-locally' && !(r.verbs ?? []).every((v) => NOT_SEEN.test(v))) { const a = { at: r.t, verbs: (r.verbs ?? []).map((v) => String(v).replace(/^.*:/, '')), taken: null, code: null }; sent.set(r.seq, a); out.push(a); }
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
    if (!traces.get(c.soul)) return { name, unknown: true };
    const until = scene.begun.slice(k + 1).find((x) => x.who.includes(name))?.at ?? end;
    const acts = actsOf(traces.get(c.soul), b.at, until), first = acts.find((a) => a.taken !== null);
    return { name, seenS: first ? secs(first.taken - b.at) : null, did: [...new Set(acts.filter((a) => a.taken !== null).map((a) => [...new Set(a.verbs)].join(' or ')))].filter(Boolean), refused: acts.filter((a) => a.taken === null && a.code).map((a) => a.code) };
  }) }));
}
/** Each own Soul's record, or null where it does not say what happened since the scene began: none, unreadable, or its start is gone. */
const tracesOf = (home, scene) => new Map(scene.cast.filter((c) => c.soul).map((c) => {
  const { dir } = runtimeOf(home, c.soul), old = existsSync(join(dir, 'trace.old.jsonl'));
  try { const r = openTrace(dir).read(); return [c.soul, (old || existsSync(join(dir, 'trace.jsonl'))) && !(old && !(r[0]?.t <= scene.startedAt)) ? r : null]; } catch { return [c.soul, null]; }
}));
const counted = (codes) => [...new Set(codes)].map((c) => { const n = codes.filter((x) => x === c).length; return n > 1 ? `${c}, ${n} times` : c; }).join('; ');

/** `scene`: what is on. */
export function sceneNowOn(home, now = Date.now()) {
  const scene = needed(home, now), parts = partsDone(scene, tracesOf(home, scene), now), next = scene.steps.find((s) => !scene.begun.some((b) => b.n === s.n));
  const line = (s) => (s.guest ? `${s.name}: a guest, not known here` : s.unknown ? `${s.name}: not known, its client's record cannot be read` : s.seenS !== null ? `${s.name}: ${s.did.join(', ') || 'acted'}, ${s.seenS} s after` : s.refused.length ? `${s.name}: refused (${counted(s.refused)})` : `${s.name}: nothing yet`);
  return { ok: true, scene: scene.title, page: scene.page, on_s: Math.round((now - scene.startedAt) / 1000), ...(scene.stale ? { stale: 'nobody touched it for hours: its Souls no longer see it; end it' } : {}),
    begun: parts.map((p, k) => ({ part: p.n ? `step ${p.n}` : `not on the page, ${parts.slice(0, k + 1).filter((x) => !x.n).length}`, souls: p.souls.map(line) })), next: next ? `step ${next.n} of ${scene.steps.length}, as the page says` : `every step has begun: ${USAGES.end}`,
    ...(scene.changes.length ? { changes: scene.changes.length } : {}) };
}

/**
 * The tokens an app wrote down itself, in the texts of its session files (Claude Code's: a JSON line a message, with its
 * time, its id and its `usage`). Only messages of the scene's time count, each once however many lines and files have it
 * (the last line holds). `files`: how many of the texts hold any count at all. Null where none does, or none in the
 * scene: never an estimate. A run's one JSON answer has no time, so what of it was the scene's is not known.
 */
export function tokensIn(texts, from, to) {
  const seen = new Map();
  let files = 0;
  for (const text of texts) {
    let any = false;
    for (const l of text.split('\n')) {
      let r; try { r = JSON.parse(l); } catch { continue; }
      const u = r?.message?.usage, id = r?.message?.id, at = Date.parse(r?.timestamp ?? '');
      if (typeof id !== 'string' || !Number.isFinite(at) || !Number.isFinite(u?.input_tokens) || !Number.isFinite(u?.output_tokens)) continue;
      any = true;
      if (at >= from && at <= to) seen.set(id, u);
    }
    if (any) files++;
  }
  if (!seen.size) return null;
  const of = (key) => [...seen.values()].reduce((n, u) => n + (Number.isFinite(u[key]) ? u[key] : 0), 0);
  return { in: of('input_tokens') + of('cache_creation_input_tokens') + of('cache_read_input_tokens'), of_it_cached: of('cache_read_input_tokens'), out: of('output_tokens'), files };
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

/** One line for a scene that is over. */
const kept = (home, scene, { endedAt, ...of }) => appendFileSync(join(dirOf(home), 'scenes.jsonl'), JSON.stringify({ v: 1, title: scene.title, startedAt: new Date(scene.startedAt).toISOString(), endedAt: new Date(endedAt).toISOString(), cast: scene.cast.map((c) => c.name), ...of }) + '\n', { mode: 0o600 });

/** `scene end`: the measure, and in plain sentences what came out differently from the page. */
export function endScene(home, args, now = Date.now()) {
  const scene = needed(home, now), a = endArgs(args);
  if (a.good === null && scene.good.length) throw new Refused('scene-good', `say which came true, --good <n,n | all | none>: ${scene.good.map((g, k) => `${k + 1}. ${g}`).join(' ')}`);
  const reached = new Set(a.good === null || /^none$/i.test(a.good) ? [] : /^all$/i.test(a.good) ? scene.good.map((_, k) => k + 1) : a.good.split(',').map(Number));
  const beyond = [...reached].filter((n) => n < 1 || n > scene.good.length);
  if (beyond.length) throw new Refused('scene-good', `the page has ${scene.good.length} lines under "Good when"`);
  const texts = new Map(a.files.flatMap(filesIn).map((f) => { try { return [realpathSync(f), readFileSync(f, 'utf8')]; } catch (e) { throw new Refused('scene-tokens', `cannot read ${basename(f)} (${e.code ?? e.message})`); } }));
  const tokens = tokensIn([...texts.values()], scene.startedAt, now), traces = tracesOf(home, scene), parts = partsDone(scene, traces, now), unknown = scene.cast.filter((c) => c.soul && !traces.get(c.soul)).map((c) => c.name);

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
    const idle = own(p).filter((s) => !s.unknown && s.seenS === null);
    for (const s of idle.filter((x) => x.refused.length)) out.push(`In ${stepName(p)} the world refused what ${s.name} tried (${counted(s.refused)}).`);
    const does = doing(p.words, scene.cast), none = idle.filter((x) => !x.refused.length && (!does.length || does.includes(x.name))).map((s) => s.name);
    if (none.length) out.push(`In ${stepName(p)} ${none.join(' and ')} did nothing that shows.`);
  }
  for (const c of scene.changes) out.push(`Changed: ${c.words.replace(/[.!]$/, '')}.`);
  scene.good.forEach((g, k) => { if (!reached.has(k + 1)) out.push(`Did not come true: ${quoted(g)}.`); });
  if (unknown.length) out.push(`What ${unknown.join(' and ')} did is not known: ${unknown.length > 1 ? 'the records of their clients cannot' : 'the record of that client cannot'} be read.`);
  if (!out.length) out.push('Nothing differed from the page that the client can tell.');

  const seen = parts.flatMap((p) => own(p).map((s) => s.seenS)).filter((s) => Number.isFinite(s)).sort((x, y) => x - y), read = [...traces.values()].filter(Boolean), all = read.flat().filter((r) => r.t >= scene.startedAt && r.t <= now);
  const lastOf = (n) => parts.filter((p) => p.n === n).at(-1), whole = !never.length && reached.size === scene.good.length;
  const played = whole ? scene.steps.map((s) => own(lastOf(s.n))).map((of) => (!of.length || of.some((x) => Number.isFinite(x.seenS)) ? true : of.some((x) => x.unknown) ? null : false)) : [false];
  const done = played.includes(false) ? false : played.includes(null) ? NOT_KNOWN : true, end = scene.stale ? touchedAt(scene) : now;
  const measure = {
    done, took_s: Math.round((end - scene.startedAt) / 1000), ...(scene.stale ? { left_s: Math.round((now - end) / 1000) } : {}), steps: `${scene.steps.length - never.length} of ${scene.steps.length} begun`, good: scene.good.length ? `${reached.size} of ${scene.good.length} came true` : 'the page does not say',
    now_to_seen_s: seen.length ? { first: seen[0], middle: seen[Math.floor(seen.length / 2)], last: seen.at(-1), of: seen.length } : NOT_KNOWN,
    each: parts.map((p) => ({ part: p.n ?? p.words, seen_s: Object.fromEntries(p.souls.map((s) => [s.name, s.guest ? 'a guest' : s.unknown ? NOT_KNOWN : s.seenS ?? 'not seen'])) })),
    ...(unknown.length ? { not_known_of: unknown } : {}),
    turns: !read.length ? NOT_KNOWN : all.filter((r) => r.k === 'cmd' && r.op === 'turn' && !r.code).length, acts: !read.length ? NOT_KNOWN : read.reduce((n, r) => n + actsOf(r, scene.startedAt, now + 1).length, 0), read_bytes: !read.length ? NOT_KNOWN : all.filter((r) => r.k === 'cmd').reduce((n, r) => n + (r.bytes ?? 0), 0),
    tokens: tokens ? { in: tokens.in, of_it_cached: tokens.of_it_cached, out: tokens.out, from: `${tokens.files} of ${texts.size} files` } : NOT_KNOWN,
    by_hand: { changes: scene.changes.length, not_on_page: scene.begun.filter((b) => !b.n).length, wishes: scene.directs ?? 0 },
  };
  const hand = measure.by_hand.changes + measure.by_hand.not_on_page + measure.by_hand.wishes;
  const say = [`"${scene.title}" ${done === true ? 'was played to its end' : done ? 'was begun to its end; whether every part was played is not known' : 'did not come out whole'}: ${measure.steps}, ${measure.good}.`, ...out, ...(scene.stale ? [`Nobody touched it for ${secs(measure.left_s * 1000 / 3600)} hours before this end: they are not counted.`] : []), ...(a.words ? [`The director adds: ${a.words}`] : []),
    `${seen.length ? `From "now" to seen: ${measure.now_to_seen_s.middle} s in the middle, ${measure.now_to_seen_s.last} s at most. ` : ''}Turns: ${measure.turns}${read.length && unknown.length ? ` (${unknown.join(' and ')}: ${NOT_KNOWN})` : ''}. Tokens${tokens && tokens.files < texts.size ? ` (${measure.tokens.from}; the rest ${NOT_KNOWN})` : ''}: ${tokens ? `${tokens.in} read (${tokens.of_it_cached} from the cache), ${tokens.out} written` : NOT_KNOWN}. The director stepped in ${hand} time${hand === 1 ? '' : 's'}.`];
  kept(home, scene, { endedAt: end, measure, differently: out, ...(a.words ? { words: a.words } : {}) });
  rmSync(fileOf(home), { force: true });
  return { ok: true, scene: scene.title, say, measure };
}

/** `scene [start|now|change|end] ...`. `souls` are the home's Souls. */
export function sceneCommand(home, [what, ...args], { souls, now = Date.now() } = {}) {
  if ([what, ...args].includes('--soul')) throw new Refused('scene-usage', '`scene` is the director\'s, for the whole page: without a Soul\'s name in front');
  if (what === undefined) return sceneNowOn(home, now);
  const does = what === 'start' && args.length === 1 ? () => startScene(home, args[0], souls, now) : what === 'now' && args.length ? () => sceneNow(home, args.join(' '), now)
    : what === 'change' && args.length ? () => sceneChange(home, args.join(' '), now) : what === 'end' ? () => endScene(home, args, now) : null;
  if (does) {
    // read, changed and written back by one command at a time: a chat sends several side by side
    const answer = withHomeLock(home, 'scene', does);
    if (answer === null) throw new Refused('scene-busy', 'another command of this home is writing the scene: nothing was done, run this one again');
    return answer;
  }
  throw new Refused('scene-usage', USAGES[what] ?? `scene | ${Object.values(USAGES).join(' | ')}`);
}
