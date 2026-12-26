// R8e: build sessions kept in the creator's home (session.mjs): start, step, show, done; edits carry the open one.
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs, { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { takeHomeLock } from '../home/lock.mjs';
import { runRecolor } from './recolor.mjs';
import { askInSession, inSession, readSessions, recordEdit, sessionAct } from './session.mjs';
import { requestOf, runKindWords, runLayer, withFix } from './souls-god.mjs';

test('a session: started with its steps, edits carry it and are counted per step, moved on, shown, closed', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'r8e-')); t.after(() => rmSync(home, { recursive: true, force: true }));
  const edit = { op: 'edit', ops: [] };
  assert.equal(inSession(home, edit), edit, 'no session: the edit is as written');
  const s = sessionAct(home, { act: 'start', name: 'garden', steps: ['beds', 'paths'], brief: 'a kitchen garden' }, 0);
  assert.deepEqual([s.ok, s.step, s.steps.map((x) => x.status)], [true, 'beds', ['open', 'waiting']]);
  assert.equal(sessionAct(home, { act: 'start', name: 'other', steps: ['a'] }).code, 'build.other-open', 'one open at a time');
  const r1 = inSession(home, edit);
  assert.deepEqual([r1.build, r1.step], ['garden', 'beds']);
  recordEdit(home, r1, { ok: true, sequence: 4 }, 1); recordEdit(home, r1, { ok: false, code: 'edit.claim-unknown' }, 2);
  assert.deepEqual(inSession(home, { op: 'edit', ops: [], build: 'mine', step: 'x' }).build, 'mine', 'an edit naming its own build keeps it');
  assert.equal(sessionAct(home, { act: 'step', step: 'roof' }).code, 'build.step-unknown');
  sessionAct(home, { act: 'step', step: 'paths' });
  recordEdit(home, inSession(home, edit), { ok: true, sequence: 5 }, 3);
  const shown = sessionAct(home, { act: 'show' });
  assert.deepEqual(shown.steps.map((x) => [x.step, x.status, x.edits, x.refused]), [['beds', 'done', 2, 1], ['paths', 'open', 1, 0]]);
  assert.equal(shown.brief, 'a kitchen garden');
  const done = sessionAct(home, { act: 'done' }, 10);
  assert.ok(done.closed); assert.deepEqual(done.steps.map((x) => x.status), ['done', 'done']);
  assert.equal(inSession(home, edit), edit, 'closed: edits are as written again');
  assert.equal(readSessions(home).current, null);
  assert.equal(sessionAct(home, { act: 'step', name: 'garden', step: 'beds' }).code, 'build.closed');
  assert.equal(sessionAct(home, { act: 'start', name: 'Bad Name', steps: ['a'] }).code, 'build.name');
});

// On Windows a file another program has open refuses every read, write over it and rename until it is let go. Taken as
// "no sessions", such a read let the next `build start` write one session over all the others.
test('builds.json held or damaged is never taken as no sessions: nothing is written over it, and an answered edit stays answered', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'r8e-held-')), file = join(home, 'builds.json');
  t.after(() => { mock.restoreAll(); syncBuiltinESMExports(); rmSync(home, { recursive: true, force: true }); });
  sessionAct(home, { act: 'start', name: 'garden', steps: ['beds', 'paths'] }, 0);
  sessionAct(home, { act: 'done' }, 1);
  sessionAct(home, { act: 'start', name: 'shed', steps: ['walls', 'roof'] }, 2);
  const kept = readFileSync(file, 'utf8'), edit = { op: 'edit', ops: [] }, sent = inSession(home, edit);
  // `step` refuses `times` times, as Windows does, then works
  const holds = (step, code, times) => {
    mock.restoreAll();
    const real = fs[step];
    mock.method(fs, step, (...args) => { if (args.some((a) => a === file) && times-- > 0) throw Object.assign(new Error(code), { code }); return real(...args); });
    syncBuiltinESMExports();
  };
  const free = () => { mock.restoreAll(); syncBuiltinESMExports(); };

  // let go in time: read as it is
  holds('readFileSync', 'EBUSY', 2);
  assert.equal(readSessions(home).current, 'shed');
  // not let go: every command is refused by name, and nothing is written
  for (const go of [() => sessionAct(home, { act: 'start', name: 'pond', steps: ['dig'] }), () => sessionAct(home, { act: 'show' }), () => inSession(home, edit)]) {
    holds('readFileSync', 'EPERM', Infinity);
    assert.throws(go, (e) => e.code === 'home-unreadable' && /builds\.json cannot be read just now \(EPERM.*run the same command again/.test(e.message));
    free();
    assert.equal(readFileSync(file, 'utf8'), kept);
  }
  // a write not let go: refused by name too, never as a bare EPERM
  for (const act of [{ act: 'start', name: 'shed2', steps: ['dig'] }, { act: 'step', step: 'roof' }, { act: 'done' }]) {
    if (act.act === 'start') sessionAct(home, { act: 'done' }, 3);
    const was = readFileSync(file, 'utf8');
    holds('renameSync', 'EPERM', Infinity);
    assert.throws(() => sessionAct(home, act), (e) => e.code === 'home-unreadable' && /builds\.json cannot be written just now \(EPERM\).*nothing was changed: run the same command again/.test(e.message), act.act);
    free();
    assert.equal(readFileSync(file, 'utf8'), was);
    writeFileSync(file, kept);
  }
  // an edit the world has answered keeps its answer: what is lost is said beside it, and never "run it again"
  const again = /same command again|nothing was changed|run it again/;
  for (const [step, what] of [['readFileSync', 'read'], ['renameSync', 'written']]) {
    holds(step, 'EPERM', Infinity);
    const said = recordEdit(home, sent, { ok: true, sequence: 4 }).not_recorded, refused = recordEdit(home, sent, { ok: false, code: 'edit.too-far' }).not_recorded;
    free();
    assert.equal(said, `the edit is done: do not send it again. Only this home's note of it is missing (builds.json cannot be ${what} just now (EPERM)), so \`build show shed\` does not count it. The world has it under shed, and \`undo --build shed\` takes it back with the rest: there is nothing to mend in the world`);
    assert.match(refused, /^this answer to the edit stands\. Only this home's note of it is missing/);
    for (const words of [said, refused]) assert.doesNotMatch(words, again);
    assert.equal(readFileSync(file, 'utf8'), kept);
  }
  assert.deepEqual(recordEdit(home, sent, { ok: true, sequence: 5 }), {});
  assert.equal(sessionAct(home, { act: 'show' }).steps[0].edits, 1);

  // damaged: said so, and left as it is for its owner
  for (const text of ['', '{"current":"shed","bui', '[]', '{"builds":null}']) {
    writeFileSync(file, text);
    assert.throws(() => sessionAct(home, { act: 'start', name: 'pond', steps: ['dig'] }), (e) => e.code === 'home-unreadable' && /builds\.json is damaged/.test(e.message) && e.message.includes(`move ${file} somewhere else`));
    const said = recordEdit(home, sent, { ok: true, sequence: 6 }).not_recorded;
    assert.match(said, /^the edit is done: do not send it again\..*\(builds\.json is damaged\)/);
    assert.doesNotMatch(said, again);
    assert.equal(readFileSync(file, 'utf8'), text);
  }
});

test('an answer that is no edit is not noted, and an edit held for later is not called done', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'r8e-list-')), req = { op: 'edit', build: 'shed', step: 'walls' };
  t.after(() => rmSync(home, { recursive: true, force: true }));
  sessionAct(home, { act: 'start', name: 'shed', steps: ['walls'] });
  const release = takeHomeLock(home, 'builds'); // no note can be made
  const list = { ok: true, sent: false, selected: 0, things: [] }, check = { ok: true, sequence: 3, checked: true };
  assert.deepEqual([recordEdit(home, req, list), recordEdit(home, req, check)], [{}, {}]);
  assert.match(recordEdit(home, req, { ok: true, sent: false, held: 1 }).not_recorded, /^this answer to the edit stands\./);
  release();
  recordEdit(home, req, list); recordEdit(home, req, check); recordEdit(home, req, { ok: true, sequence: 4 });
  assert.equal(sessionAct(home, { act: 'show' }).steps[0].edits, 1);
});

// soulsimulation/soulsimulation#9772: a command that sends its own edits sent them outside the open build, so
// `undo --build` was refused while one of them was the newest edit.
test('every edit a command sends goes in the open build and is noted: its main request, an import, and those it makes itself', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'r8e-all-')), sent = [];
  t.after(() => rmSync(home, { recursive: true, force: true }));
  let seq = 0, answer = () => ({ ok: true, sequence: ++seq });
  const command = () => askInSession(home, async (req) => { sent.push(req); return req.op === 'fields' ? { ok: true, id: 'aa-1', fields: {}, words: {} } : answer(req); });
  const all = async () => {
    sent.length = 0;
    const { ask } = command();
    await ask({ op: 'import', file: 'x.json' }, undefined, { main: true });
    await runRecolor({ node: 'aa-2', rgb: 1, part: 'tint:whole' }, ask);
    await runKindWords({ kind: 'eden:bench', words: ['pew'] }, ask);
    await runLayer({ act: 'zone', name: 'yard', use: 'park', outline: [[0, 0], [1, 0], [1, 1]] }, ask);
    await ask({ op: 'edit', check: true, ops: [] });
    return sent.filter((r) => r.op !== 'fields').map((r) => [r.op, r.build, r.step]);
  };
  const none = ['import', 'edit', 'edit', 'edit', 'edit'].map((op) => [op, undefined, undefined]);
  assert.deepEqual(await all(), none, 'with no build open, as they are');
  sessionAct(home, { act: 'start', name: 'shed', steps: ['walls'] });
  assert.deepEqual(await all(), [...none.slice(0, 4).map(([op]) => [op, 'shed', 'walls']), none[4]], 'a check is no edit');
  // an import only looked at is no edit of the build either, and a process that doesn't know it is not asked in another way
  answer = () => ({ ok: false, code: 'unknown-op' }), sent.length = 0;
  const older = withFix(await command().ask(requestOf(['import', 'x.json', '--dry']).req));
  assert.deepEqual([older.code, sent.map((r) => [r.op, r.build])], ['unknown-op', [['import-look', undefined]]]);
  assert.match(older.fix, /older than this command, and nothing was sent: run `.* upgrade`, then the same command again; if the upgrade finds nothing new, `.* god quit` comes first$/);
  answer = () => ({ ok: true, sequence: ++seq });
  const { ask, missed } = command(), step = () => { const { edits, refused } = sessionAct(home, { act: 'show' }).steps[0]; return [edits, refused]; };
  assert.deepEqual(step(), [4, 0]);
  answer = () => ({ ok: false, code: 'furnish.no-rooms', sent: false });
  await ask({ op: 'edit', ops: [] });
  assert.deepEqual(step(), [4, 0], 'asked again until it can go: not noted');
  await ask({ op: 'edit', ops: [] }, undefined, { main: true });
  answer = () => ({ ok: false, code: 'edit.stale', sequence: 99 });
  await ask({ op: 'edit', ops: [] });
  assert.deepEqual(step(), [6, 2]);
  assert.deepEqual(missed(), {});
});

test('the open build is read once, at a command\'s first edit: nothing stops or splits the command after it has changed the world', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'r8e-once-')), sent = [], file = join(home, 'builds.json');
  t.after(() => rmSync(home, { recursive: true, force: true }));
  sessionAct(home, { act: 'start', name: 'shed', steps: ['walls', 'roof'] });
  const edit = { op: 'edit', ops: [] }, answer = async (req) => { if (req.op === 'edit') sent.push([req.build, req.step]); return { ok: true, sequence: sent.length }; };
  // `build step` in another window, between two edits
  const one = askInSession(home, answer);
  await one.ask({ op: 'fields' }); // a read asks nothing of the file
  await one.ask(edit);
  sessionAct(home, { act: 'step', step: 'roof' });
  await one.ask(edit, undefined, { main: true });
  assert.deepEqual([sent, one.went(), one.missed()], [[['shed', 'walls'], ['shed', 'walls']], { build: 'shed', step: 'walls' }, {}]);
  // the file damaged between two edits: both are sent, the answer stands and says what is missing
  sent.length = 0;
  const two = askInSession(home, answer);
  await two.ask(edit);
  writeFileSync(file, '{');
  assert.deepEqual(await two.ask(edit), { ok: true, sequence: 2 });
  assert.deepEqual(sent, [['shed', 'roof'], ['shed', 'roof']]);
  assert.match(two.missed().not_recorded, /^the edit is done: do not send it again\./);
  // damaged before the first: refused by name, and nothing is sent
  sent.length = 0;
  await assert.rejects(askInSession(home, answer).ask(edit), { code: 'home-unreadable' });
  assert.deepEqual(sent, []);
});

// soulsimulation/soulsimulation#9707: commands running at once shared one temporary file and read before the other had
// written, so of 96 edits said to be noted 28 were not. These ask again without a pause, as no command does, and may take
// the turn back before one that waits has looked: on a slow machine that one waits its whole two seconds and is refused.
test('edits sent at once are each kept, or said not to be', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'r8e-many-')), EACH = 12, MANY = 8;
  t.after(() => rmSync(home, { recursive: true, force: true }));
  sessionAct(home, { act: 'start', name: 'shed', steps: ['walls'] });
  // each process says it is ready, then all are let go together
  const code = `import { inSession, recordEdit } from ${JSON.stringify(new URL('./session.mjs', import.meta.url).href)};
    process.stdout.write('ready\\n');
    process.stdin.once('data', () => {
      let kept = 0; const refused = [];
      for (let k = 0; k < ${EACH}; k++) { const at = Date.now(), why = recordEdit(${JSON.stringify(home)}, { op: 'edit', build: 'shed', step: 'walls' }, { ok: true, sequence: k }).not_recorded; if (why) refused.push([Date.now() - at, why]); else kept++; }
      process.stdout.write(JSON.stringify({ kept, refused }) + '\\n', () => process.exit());
    });`;
  const all = Array.from({ length: MANY }, () => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['pipe', 'pipe', 'inherit'] });
    let out = '';
    p.said = (re) => new Promise((ok, no) => { const look = () => { const m = re.exec(out); if (m) ok(m); }; p.stdout.on('data', look); p.on('exit', () => (re.test(out) ? look() : no(new Error(`ended: ${out}`)))); look(); });
    p.stdout.on('data', (d) => { out += d; });
    return p;
  });
  await Promise.all(all.map((p) => p.said(/ready/)));
  const said = all.map((p) => p.said(/(\{.*\})\n/));
  for (const p of all) p.stdin.write('go\n');
  const told = (await Promise.all(said)).map((m) => JSON.parse(m[1])), kept = told.reduce((n, x) => n + x.kept, 0), refused = told.flatMap((x) => x.refused);
  assert.equal(sessionAct(home, { act: 'show' }).steps[0].edits, kept, 'every edit said to be kept is there');
  assert.equal(kept + refused.length, EACH * MANY);
  for (const [ms, why] of refused) {
    assert.match(why, /^the edit is done: do not send it again\. .*builds\.json is in use by other commands\)/);
    assert.ok(ms >= 2000, `refused after ${ms} ms`);
  }
  t.diagnostic(`refused after the whole wait: ${refused.length} of ${EACH * MANY}`);
  assert.deepEqual(recordEdit(home, { op: 'edit', build: 'shed', step: 'walls' }, { ok: true, sequence: 97 }), {}, 'with nobody before it, a note has its turn');
});

test('sessions in use by other commands: a change is refused by name, an answered edit is not told to be sent again', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'r8e-lock-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  sessionAct(home, { act: 'start', name: 'shed', steps: ['walls', 'roof'] });
  const release = takeHomeLock(home, 'builds');
  assert.throws(() => sessionAct(home, { act: 'step', step: 'roof' }), (e) => e.code === 'home-unreadable' && /builds\.json is in use by other commands: nothing was changed: run the same command again/.test(e.message));
  assert.match(recordEdit(home, { op: 'edit', build: 'shed', step: 'walls' }, { ok: true, sequence: 1 }).not_recorded, /^the edit is done: do not send it again\. .*in use by other commands\), so /);
  assert.equal(sessionAct(home, { act: 'show' }).step, 'walls', 'reading needs no turn');
  release();
  assert.equal(sessionAct(home, { act: 'step', step: 'roof' }).step, 'roof');
});

test('a home whose locks folder cannot be written: a change is refused by name, and an answered edit is not told to be sent again', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'r8e-shut-')), locks = join(home, 'locks');
  t.after(() => { chmodSync(locks, 0o700); rmSync(home, { recursive: true, force: true }); });
  sessionAct(home, { act: 'start', name: 'shed', steps: ['walls', 'roof'] });
  const refused = (code) => {
    assert.throws(() => sessionAct(home, { act: 'step', step: 'roof' }), (e) => e.code === 'home-unreadable' && e.message.includes(`folder \`locks\` cannot be (${code}); nothing was changed: make ${locks} a folder you can write to`));
    const said = recordEdit(home, { op: 'edit', build: 'shed', step: 'walls' }, { ok: true, sequence: 1 }).not_recorded;
    assert.match(said, /^the edit is done: do not send it again\./);
    assert.doesNotMatch(said, /run the same command again/);
    assert.equal(sessionAct(home, { act: 'show' }).step, 'walls');
  };
  if (process.platform !== 'win32' && process.getuid?.() !== 0) { chmodSync(locks, 0o500); refused('EACCES'); chmodSync(locks, 0o700); }
  rmSync(locks, { recursive: true });
  writeFileSync(locks, ''); // something else by that name
  refused('EEXIST');
});
