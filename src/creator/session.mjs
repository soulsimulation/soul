// R8e (0.133): build sessions, the former `build start / step / show / done`, on top of the world's own build steps
// (#3694: any edit sent `--build <name> --step <name>` is kept under them, and `undo --build` and `build rewind` take
// them back). A session is the creator's own record, kept in the home (`builds.json`): its brief, its steps in order,
// the step it is on, and each edit sent under it with its answer. While a session is open, every edit the creator sends
// carries its name and current step without repeating them. Nothing here is sent to the world but those edits.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isHeld, moveHeld, readHeld } from '../home/held.mjs';
import { Refused } from '../home/home.mjs';
import { withHomeLock } from '../home/lock.mjs';

const NAME = /^[a-z][a-z0-9_-]{0,55}$/;
const fileOf = (home) => join(home, 'builds.json');
const fail = (code, detail) => ({ ok: false, code, detail });
/** The refusal of a command that cannot use builds.json: `what` is wrong with it, and `then` what to do. `recordEdit` says `what` alone: after an answered edit the same command would do the edit twice. */
const unusable = (what, then) => Object.assign(new Refused('home-unreadable', `builds.json ${what}${then}`), { what });
/** `step()` on the file, its failure refused by name. */
function onFile(verb, step) {
  try { return step(); } catch (e) {
    if (!e.code || e.code === 'ENOENT') throw e;
    throw unusable(`cannot be ${verb}${isHeld(e) ? ' just now' : ''} (${e.code})`, isHeld(e) ? ': another program has it open, or it is not yours to open; nothing was changed: run the same command again' : '');
  }
}

/** The home's sessions, none when there is no file. One that is there and does not read (on Windows, while another
 *  program has it open; or damaged) is refused `home-unreadable`, never taken as none: the next save would write that
 *  over every session kept. */
export function readSessions(home) {
  let text, s;
  try { text = onFile('read', () => readHeld(fileOf(home))); } catch (e) { if (e.code === 'ENOENT') return { current: null, builds: {} }; throw e; }
  try { s = JSON.parse(text); } catch { /* damaged */ }
  if (!s?.builds || typeof s.builds !== 'object') throw unusable('is damaged', `: nothing was changed; move ${fileOf(home)} somewhere else, and the next build start makes a new one`);
  return s;
}
function save(home, s) {
  const file = fileOf(home), tmp = `${file}.${process.pid}.tmp`;
  onFile('written', () => { writeFileSync(tmp, JSON.stringify(s, null, 1), { mode: 0o600 }); moveHeld(tmp, file); });
}
/** `change()`, a read and a save of the sessions, with no other command's between the two: edits sent at once lost each
 *  other's notes (soulsimulation/soulsimulation#9707). */
function alone(home, change) {
  let done;
  try { done = withHomeLock(home, 'builds', () => ({ value: change() })); } catch (e) {
    if (e.lock) throw unusable(`cannot be written: this home's folder \`locks\` cannot be (${e.lock})`, `; nothing was changed: make ${join(home, 'locks')} a folder you can write to, then run the same command again`);
    throw e;
  }
  if (!done) throw unusable('is in use by other commands', ': nothing was changed: run the same command again');
  return done.value;
}

/** A session's view: its steps in order, each with its status (done, open, waiting) and its edits sent and refused. */
export function viewOf(name, b) {
  const at = b.steps.indexOf(b.step);
  return {
    build: name, brief: b.brief, started: b.started, ...(b.closed ? { closed: b.closed } : { step: b.step }),
    steps: b.steps.map((step, i) => {
      const edits = b.edits?.[step] ?? [];
      return { step, status: b.closed || i < at ? 'done' : i === at ? 'open' : 'waiting', edits: edits.length, refused: edits.filter((e) => !e.ok).length, ...(edits.length ? { last: edits.at(-1) } : {}) };
    }),
  };
}

/** `start | step | show | done` on the home's sessions; `now` is the clock (ms). */
export const sessionAct = (home, a, now = Date.now()) => (a.act === 'show' ? actOn(home, a, now) : alone(home, () => actOn(home, a, now)));
function actOn(home, a, now) {
  const s = readSessions(home);
  if (a.act === 'start') {
    if (!NAME.test(a.name)) return fail('build.name', 'a build is named with a-z, 0-9, _ and -, a letter first');
    if (s.builds[a.name] && !s.builds[a.name].closed) return fail('build.open', `${a.name} is open: build show ${a.name}, or build done ${a.name}`);
    if (s.current && s.current !== a.name && !s.builds[s.current]?.closed) return fail('build.other-open', `${s.current} is open: build done ${s.current} first`);
    s.builds[a.name] = { brief: a.brief ?? '', steps: a.steps, step: a.steps[0], started: new Date(now).toISOString(), edits: {} };
    s.current = a.name;
    save(home, s);
    return { ok: true, ...viewOf(a.name, s.builds[a.name]) };
  }
  const name = a.name ?? s.current, b = name ? s.builds[name] : undefined;
  if (!b) return fail('build.unknown', name ? `no build ${name}` : 'no build is open: build start <name> --steps a,b,c');
  if (a.act === 'show') return { ok: true, ...viewOf(name, b) };
  if (b.closed) return fail('build.closed', `${name} is done`);
  if (a.act === 'step') {
    if (!b.steps.includes(a.step)) return fail('build.step-unknown', `${name}'s steps are ${b.steps.join(', ')}`);
    b.step = a.step; s.current = name;
    save(home, s);
    return { ok: true, ...viewOf(name, b) };
  }
  if (a.act === 'done') {
    b.closed = new Date(now).toISOString();
    if (s.current === name) s.current = null;
    save(home, s);
    return { ok: true, ...viewOf(name, b) };
  }
  return fail('usage', 'build start | step | show | done');
}

/** Whether `req` changes the world as an edit does: an import is many edits; one that only asks for a check is none. */
const edits = (req) => (req?.op === 'edit' && req.check !== true) || req?.op === 'import';
/** The open session's `{ build, step }`, or null. */
function openBuild(home) {
  const s = readSessions(home), b = s.current ? s.builds[s.current] : undefined;
  return b && !b.closed ? { build: s.current, step: b.step } : null;
}
/** The request with the open session's name and step (`open()`), when it is an edit that names none. */
export function inSession(home, req, open = () => openBuild(home)) {
  if (!edits(req) || req.build !== undefined) return req;
  const now = open();
  return now ? { ...req, ...now } : req;
}

/** Records an edit sent under a session with its answer (its sequence, and its refusal when refused). The world has
 *  answered by now, so a file that cannot be read or written never takes that answer's place: `{ not_recorded }` says
 *  so beside it, else `{}`. An answer that is no edit (a `select` that lists, a check) is not noted. It never says to run the command again: an edit that was done would be done twice. */
export function recordEdit(home, req, answer, now = Date.now()) {
  if (!edits(req) || req.build === undefined || (answer?.ok === true && (answer.checked === true || (answer.sent === false && answer.held === undefined)))) return {};
  try { alone(home, () => keepEdit(home, req, answer, now)); return {}; } catch (e) {
    const done = answer?.ok === true && answer.held === undefined; // a held edit is sent later
    return { not_recorded: `${done ? 'the edit is done: do not send it again. Only' : 'this answer to the edit stands. Only'} this home's note of it is missing (builds.json ${e.what ?? `cannot be written (${e.code ?? e.message})`}), so \`build show ${req.build}\` does not count it${done ? `. The world has it under ${req.build}, and \`undo --build ${req.build}\` takes it back with the rest: there is nothing to mend in the world` : ''}` };
  }
}
/**
 * `send(req, ms)` for a creator's command, each edit it sends put in the open session and noted there, whichever part of
 * the command sends it (soulsimulation/soulsimulation#9772: a recolor, an adopted kind and the kinds' words went without
 * it, so `undo --build` was refused after them). `main`: the command's own request, noted however it is answered; of the
 * others one that never reached the world is not (a furnishing waits for its rooms by asking again). `missed()` is what
 * the answer says when a note could not be kept (`not_recorded`), else `{}`; `went()` the build and step the main request
 * went in, else `{}`. The open build is read once, at the command's first edit: a file that cannot be read stops the command
 * while nothing is sent, never between two of its edits, and they all go in one step.
 */
export function askInSession(home, send) {
  let missed = {}, went = {}, open;
  const first = () => (open === undefined ? open = openBuild(home) : open);
  const ask = async (req, ms, { main = false } = {}) => {
    const under = inSession(home, req, first), answer = await send(under, ms);
    if (main && under.build !== undefined) went = { build: under.build, step: under.step };
    if (main || answer?.ok === true || answer?.sequence !== undefined) missed = { ...missed, ...recordEdit(home, under, answer) };
    return answer;
  };
  return { ask, missed: () => missed, went: () => went, inBuild: () => first() !== null, building: () => first()?.build };
}
function keepEdit(home, req, answer, now) {
  const s = readSessions(home), b = s.builds[req.build];
  if (!b || b.closed) return;
  (b.edits[req.step] ??= []).push({ at: new Date(now).toISOString(), ok: answer?.ok === true, ...(answer?.sequence !== undefined ? { sequence: answer.sequence } : {}), ...(answer?.ok === false && answer.code ? { code: answer.code } : {}) });
  save(home, s);
}
