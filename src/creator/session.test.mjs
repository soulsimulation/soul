// R8e: build sessions kept in the creator's home (session.mjs): start, step, show, done; edits carry the open one.
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inSession, readSessions, recordEdit, sessionAct } from './session.mjs';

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
    assert.equal(said, `the edit is done: do not send it again. Only this home's note of it is missing (builds.json cannot be ${what} just now (EPERM)), so \`build show shed\` does not count it. The world has it under shed, and \`undo --build shed\` takes it back with the rest: there is nothing to mend`);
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
