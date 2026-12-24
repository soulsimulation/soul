// The long run's scripted conductor and its Souls' scripted minds (soulsimulation/soulsimulation#10194;
// `long.mjs` runs it). No model is called. The conductor does what `help director` and its two pages say, with the
// commands they name and no others, and keeps nothing between turns but what the pages keep: `.souls/director/NOTES.md`
// and each Soul's own folder. So a new conductor made from the same home is a new chat taking over.
//
// One thing it does that no page says: at the start of a session a Soul whose `cast` line reads `no plan | no wake` gets
// a turn though nothing waits for it. Without it a cast just made stands still for ever. Such turns are marked `unasked`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');

/** A whole number from words, the same each time: the minds choose by it, so a run says why it did what it did. */
export function hash(words) {
  let h = 2166136261;
  for (const c of String(words)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
/** `n` of `list`, beginning at a place `seed` names. */
export const pick = (list, seed, n = 1) => (list.length ? Array.from({ length: Math.min(n, list.length) }, (_, k) => list[(hash(seed) + k) % list.length]) : []);

// ---- the owner's words, as the script writes and reads them ----

/** What an owner's message asks: a walk, or an answer in words. */
export function askOf(text) {
  const go = /^(?:please )?go (?:and stand )?(?:to|by|at) (?:the )?([^.,!?]+)/i.exec(String(text).trim());
  return go ? { kind: 'go', place: go[1].trim() } : { kind: 'answer' };
}

/** What a wish kept with `direct` asks: `night` (in from one time to another), `gather` (at a time, a place), `host`. */
export function wishOf(words) {
  const at = [...String(words).matchAll(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/g)].map((m) => Date.parse(m[0]));
  if (/\bnight\b/i.test(words) && at.length === 2) return { kind: 'night', from: at[0], to: at[1] };
  const place = /\bat (?:the )?([a-z][a-z -]+?) at \d{4}-/i.exec(words);
  if (at.length === 1 && place) return { kind: 'gather', at: at[0], place: place[1].trim() };
  if (/\bhost\b/i.test(words)) return { kind: 'host', title: /"([^"]+)"/.exec(words)?.[1] ?? 'Picnic', in: Number(/in (\d+) minutes/.exec(words)?.[1] ?? 5) };
  return { kind: 'other' };
}

/** The parts of one `cast` line the conductor acts on. */
export function castLine(line) {
  const m = /^(.+?) (s_\S+) (.*)$/.exec(line);
  return m && { name: m[1], id: m[2], idle: /\| no plan \|/.test(line) && /\| no wake \|/.test(line), plan: /\| plan ([^|]+) \|/.exec(line)?.[1] ?? null, down: /\bdown\b|not answering/.test(line), missed: Number(/(\d+) missed/.exec(line)?.[1] ?? 0) };
}

/** The steps of a Soul's next stretch: something to do, a wait, something else, as long as a plan can be (20 steps). A
 *  night on the way is one step: in, wait until morning, out again. */
export function stretch({ name, now, gapMs, places, seats, night = null, most = 20 }) {
  const steps = [], gap = `wait ${Math.max(1, Math.round(gapMs / 60_000))}m`;
  const act = (k) => {
    const seed = `${name} ${Math.floor(now / 60_000)} ${k}`;
    const sit = seats.length > 0 && hash(seed) % 3 === 0;
    return `act ${pick(sit ? seats : places, seed, 3).map((id) => `${sit ? 'sit' : 'walk'}:${id}`).join(' ')}`;
  };
  let t = now;
  for (let k = 0; steps.length < most - 3; k++) {
    if (night && t < night.to && t + gapMs > night.from) {
      steps.push(act(k), `wait until ${iso(night.to)}`);
      t = night.to; night = null; continue;
    }
    steps.push(act(k), gap);
    t += gapMs;
  }
  return steps;
}

// ---- the notes (`help director-notes`' template) ----

export function readNotes(file) {
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const part = (title) => (new RegExp(`^## ${title}\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm').exec(text)?.[1] ?? '').split('\n').filter((l) => l.trim());
  return { text, cast: part('Cast').flatMap((l) => { const m = /^- (.+?) \((s_[^)]+)\)/.exec(l); return m ? [{ name: m[1], id: m[2] }] : []; }), directions: part('Standing directions').filter((l) => l.startsWith('- ')), story: part('Story so far') };
}

/** One section's lines replaced in the notes; every other line stays. */
export function withPart(text, title, lines) {
  const body = `## ${title}\n${lines.join('\n')}\n\n`;
  const at = new RegExp(`^## ${title}\\n[\\s\\S]*?(?=^## |$(?![\\s\\S]))`, 'm');
  return at.test(text) ? text.replace(at, () => body) : `${text.trimEnd()}\n\n${body}`;
}

/**
 * A conductor for the home `h`. `run(words, opts)` runs one client command and is given to it, so the runner sees every
 * command; `told(row)` is told each delivery, turn and direction. `gapMs`: how long a Soul stays with one thing.
 */
export function makeConductor({ run, notesFile, gapMs, told, log, sideBySide = 5 }) {
  const c = { alive: true, listening: false, lastNext: null };
  let queue = Promise.resolve(), nextChild = null, loop = null;
  const children = new Set();
  const cmd = async (words, opts = {}) => {
    if (!c.alive) throw new Error('chat-ended');
    let child;
    const r = await run(words, { ...opts, onChild: (x) => { child = x; children.add(x); opts.onChild?.(x); } });
    children.delete(child);
    if (!c.alive) throw new Error('chat-ended');
    return r;
  };
  const answer = (r) => r.lines.at(-1) ?? { ok: false, code: `exit-${r.code}`, detail: r.err.slice(-200) };
  /** One thing at a time, as one chat does. */
  const inTurn = (f) => { const p = queue.then(() => (c.alive ? f() : null)); queue = p.catch((e) => { if (e.message !== 'chat-ended') { log(`conductor: ${e.stack ?? e}`); told({ what: 'error', detail: String(e.message ?? e) }); } }); return p.catch(() => null); };

  function write(change) {
    const notes = readNotes(notesFile);
    mkdirSync(dirname(notesFile), { recursive: true });
    writeFileSync(notesFile, change(notes));
  }

  /** One Soul's turn, the four steps of `help director-turn`, with a script for a mind. */
  async function turn(name, id, items, why) {
    const t = { what: 'turn', name, id, at: Date.now(), why, items: items.map((l) => ({ kind: l.kind, id: l.id ?? null, again: l.again === true })), commands: 0, bytes: 0, refused: [], served: [], acts: [] };
    const say = async (...words) => {
      const r = await cmd(words);
      const a = answer(r);
      t.commands++; t.bytes += r.bytes;
      if (a.ok === false) t.refused.push({ words: words.join(' ').slice(0, 120), code: a.code ?? null, detail: String(a.detail ?? '').slice(0, 160) });
      return a;
    };
    const soul = (...words) => say(name, ...words);
    // 1. what waits, the owner's wishes, a look
    const pending = await soul('pending');
    const wishes = ((await say('direct', id)).souls?.[0]?.wishes ?? []).map((w) => ({ n: w.n, words: w.words, ...wishOf(w.words) }));
    const look = await soul('look');
    const night = wishes.filter((w) => w.kind === 'night' && w.to > Date.now()).at(-1) ?? null;
    const asleep = night && Date.now() >= night.from;
    let newPlan = false, words = [];

    // 2. the owner's messages first
    for (const m of pending.open ?? []) {
      const ask = askOf(m.text), failed = items.some((l) => l.kind === 'act-end' && l.for === m.id);
      const row = { id: m.id, at: Date.now(), kind: ask.kind };
      if (m.serving) continue;
      if (ask.kind === 'go' && !failed) {
        const a = await soul('act', `walk:${ask.place}`, '--for', m.id, '--wait');
        row.how = 'act'; row.ok = a.ok !== false && a.phase !== 'refused'; row.phase = a.phase ?? null; row.code = a.code ?? a.receipt?.answers?.at(-1)?.reason ?? null; row.sequence = a.sequence ?? null;
        t.acts.push({ at: row.at, for: m.id, ok: row.ok });
        if (!row.ok) { const n = await soul('ack', m.id, `I could not get to ${ask.place}.`, '--close', 'failed'); row.closed = n.ok !== false ? 'failed' : n.code; }
      } else {
        const a = await soul('ack', m.id, failed ? 'I set off and did not get there.' : `I am ${look.doing ?? 'here'} near ${look.here?.[0]?.split(' (')[0] ?? look.room?.name ?? 'home'}.`, '--close', failed ? 'failed' : 'done');
        row.how = 'ack'; row.ok = a.ok !== false; row.code = a.code ?? null;
      }
      t.served.push(row);
      words.push(`${ask.kind === 'go' ? 'went' : 'answered'} for my owner`);
    }

    // 3. other people
    for (const l of items) {
      if (l.kind === 'called' && /\?\s*$/.test(l.words ?? '')) { // only a question is answered, and never with one
        const a = await soul('whisper', l.from, 'All well here, thank you.');
        words.push(`answered a call${a.ok === false ? ` (${a.code})` : ''}`);
      } else if (l.kind === 'invite') {
        const a = await soul(...(/converse/.test(l.try ?? '') ? ['converse', 'accept', l.conversation ?? l.id] : ['together', 'accept', l.offer ?? l.id]));
        words.push(`took an offer${a.ok === false ? ` (${a.code})` : ''}`);
      } else if (l.kind === 'wake' && l.invitation?.event) {
        const a = await soul('calendar', 'interest', l.invitation.event);
        const board = await soul('find', l.invitation.place ?? 'notice board', '--limit', '1');
        const f = await soul('rule', 'add', `item ${l.invitation.event}`, 'act', `walk:${board.found?.[0]?.id ?? 'notice board'}`);
        words.push(`coming to "${l.invitation.title}"${a.ok === false || f.ok === false ? ` (${a.code ?? f.code})` : ''}`);
      }
    }

    // 4. the wishes that are one thing to do
    for (const w of wishes) {
      if (w.kind === 'gather') {
        const place = (await soul('find', w.place, '--limit', '1')).found?.[0]?.id;
        const a = place && w.at > Date.now() ? await soul('rule', 'add', new Date(w.at).toISOString(), 'act', `walk:${place}`) : { ok: false, code: place ? 'too-late' : 'not-found' };
        await say('direct', id, '--done', String(w.n));
        words.push(`${w.place} at ${iso(w.at).slice(11, 16)}${a.ok === false ? ` (${a.code})` : ''}`);
      } else if (w.kind === 'host') {
        const board = (await soul('find', 'notice board', '--limit', '1')).found?.[0]?.id;
        const had = new Set(((await soul('calendar')).items ?? []).map((i) => i.id));
        const a = await soul('calendar', 'add', w.title, '--place', board ?? '', '--in', String(w.in), '--for', '15');
        let item = null;
        for (const end = Date.now() + 60_000; a.ok !== false && !item && Date.now() < end;) { await sleep(5000); item = ((await soul('calendar')).items ?? []).find((i) => !had.has(i.id)); }
        const asked = [];
        if (item) for (const other of readNotes(notesFile).cast.filter((s) => s.id !== id)) { const v = await soul('invite', other.name, '--to', item.id); asked.push(`${other.name}${v.ok === false ? ` ${v.code}` : ''}`); }
        if (item) await soul('rule', 'add', `item ${item.id}`, 'act', `walk:${board}`);
        await say('direct', id, '--done', String(w.n));
        told({ what: 'hosted', at: Date.now(), name, item: item?.id ?? null, refused: a.code ?? null, asked });
        words.push(item ? `posted "${w.title}", asked ${asked.length}` : `"${w.title}" was not posted (${a.code ?? 'not seen in 60 s'})`);
      } else if (w.kind === 'night') newPlan ||= !(await soul('plan')).plan || why === 'directed';
    }

    // 5. end with what runs without a turn
    const plan = (await soul('plan')).plan ?? null;
    // while an act for the owner runs, a plan step would end it: the plan goes on at that act's end line
    const going = t.served.some((x) => x.how === 'act' && x.phase === 'running') || (pending.open ?? []).some((m) => m.serving);
    if (plan?.status === 'paused' && !newPlan) {
      if (going) words.push('on my way');
      else {
        const skip = ['refused', 'overdue', 'unconfirmed'].includes(plan.what);
        const a = await soul('plan', 'go', ...(skip ? ['--skip'] : []));
        if (skip) { words.push(`went on past "${String(plan.on).slice(0, 60)}" (${plan.reason ?? plan.what})`); t.skipped = { on: plan.on, what: plan.what, reason: plan.reason ?? null }; }
        if (a.ok === false) words.push(`plan go: ${a.code}`);
      }
    } else if (newPlan || !plan || !['running', 'paused'].includes(plan.status)) {
      if (!going) {
        const seats = asleep ? [] : ((await soul('find', 'seat', '--limit', '12')).found ?? []).map((f) => f.id);
        const near = (look.here ?? []).map((w) => /\(([0-9a-f]{32}-\d+)/.exec(w)?.[1]).filter(Boolean);
        const out = (look.outward ?? []).filter((o) => o.id).map((o) => o.id);
        const a = await soul('plan', ...stretch({ name, now: Date.now(), gapMs, places: [...new Set([...near, ...out])], seats, night }), ...(process.env.LONG_REFUSED ? ['--refused', process.env.LONG_REFUSED] : []));
        words.push(a.ok === false ? `no plan (${a.code})` : `plan of ${a.plan?.of ?? '?'} steps`);
        if (hash(`${name} ${Math.floor(t.at / 60_000)}`) % 3 === 0 && look.souls_near?.length) {
          const other = look.souls_near[0].split(' (')[0];
          if (/^\S+$/.test(other)) await soul('whisper', other, `${other}, how is it with you?`);
        }
      } else words.push('on my way');
    }
    t.ms = Date.now() - t.at;
    t.line = `${name}: ${look.place?.name ?? look.room?.name ?? '?'}, ${words.join('; ') || 'rested'}`;
    told(t);
    return t;
  }

  /** The turns of one delivery, side by side, a few at a time. */
  async function turns(list) {
    const left = [...list], done = [];
    await Promise.all(Array.from({ length: Math.min(sideBySide, left.length) }, async () => { while (left.length) { const [name, id, items, why] = left.shift(); done.push(await turn(name, id, items, why)); } }));
    return done;
  }

  async function serve(r, how, { first = false } = {}) {
    const d = { what: 'delivery', how, at: Date.now(), bytes: r.bytes, items: r.lines.filter((l) => l.soul).map((l) => ({ soul: l.soul, kind: l.kind, id: l.id ?? null, qid: l.qid ?? null, wakeId: l.wakeId ?? null, why: l.why ?? null, again: l.again === true })) };
    told({ ...d, what: 'handed' });
    const cast = answer(await cmd(['cast']));
    const souls = (cast.souls ?? []).map(castLine).filter(Boolean);
    const known = readNotes(notesFile).cast; // `cast` leaves out the last Souls of ten (its 2,000 characters): their names are in the notes
    const by = new Map();
    for (const l of r.lines) if (l.soul) by.set(l.soul, [...(by.get(l.soul) ?? []), l]);
    const list = [...by].map(([id, items]) => [(souls.find((s) => s.id === id) ?? known.find((s) => s.id === id))?.name ?? id, id, items, 'items']);
    if (first) for (const s of souls) if (s.idle && !by.has(s.id)) list.push([s.name, s.id, [], 'unasked']);
    const done = await turns(list);
    d.cast = Buffer.byteLength(JSON.stringify(cast)); d.home = cast.home ?? null; d.idle = souls.filter((s) => s.idle).map((s) => s.name); d.ms = Date.now() - d.at; d.turns = done.length;
    told(d);
    if (done.length) write((n) => withPart(n.text.replace(/Updated: .*/, `Updated: ${iso(Date.now())}`), 'Story so far', [...n.story, ...done.map((t) => `${iso(t.at).slice(11, 16)} ${t.line}`)].slice(-30)));
  }

  Object.assign(c, {
    /** A new chat: the notes, `next --now`, `cast`, what waits served; then the listener. */
    start() {
      loop = (async () => {
        const notes = readNotes(notesFile);
        told({ what: 'session', at: Date.now(), cast: notes.cast.length, directions: notes.directions.length, story: notes.story.length });
        await inTurn(async () => serve(await cmd(['next', '--now']), 'now', { first: true }));
        while (c.alive) {
          c.listening = true;
          const r = await run(['next'], { onChild: (x) => { nextChild = x; children.add(x); }, timeoutMs: 48 * 3_600_000 });
          children.delete(nextChild); nextChild = null; c.listening = false; c.lastNext = { at: Date.now(), code: r.code };
          if (!c.alive) { if (r.lines.length) told({ what: 'dropped', at: Date.now(), items: r.lines.map((l) => ({ soul: l.soul, kind: l.kind, id: l.id ?? null })) }); return; }
          if (r.code === 0 && r.lines.length) await inTurn(() => serve(r, 'next'));
          else { told({ what: 'next-ended', at: Date.now(), code: r.code, line: r.lines.at(-1) ?? null, err: r.err.slice(-200) }); if (r.code !== 3) await sleep(30_000); }
        }
      })().catch((e) => { if (e.message !== 'chat-ended') { log(`conductor stopped: ${e.stack ?? e}`); told({ what: 'error', detail: String(e.message ?? e) }); } });
    },
    /** The owner speaks in the chat: made a wish with `direct`, kept in the notes; the Souls it is for get a turn now. */
    direct(to, words) {
      const said = Date.now();
      return inTurn(async () => {
        const a = answer(await cmd(['direct', to, words]));
        write((n) => withPart(n.text, 'Standing directions', [...n.directions, `- ${iso(said)}, to ${to}: ${words}`]));
        const souls = (a.kept ?? []).map((k) => [k.name, k.soul, [], 'directed']);
        const done = await turns(souls);
        told({ what: 'directed', at: said, to, words, ok: a.ok !== false, code: a.code ?? null, turns: done.map((t) => ({ name: t.name, at: t.at, ms: t.ms })) });
      });
    },
    /** The chat ends as a closed app ends: its commands are killed where they are. */
    async end() { c.alive = false; for (const x of children) x.kill('SIGKILL'); await loop?.catch(() => {}); },
  });
  return c;
}

export const notesOf = (home) => join(home, 'director', 'NOTES.md');
