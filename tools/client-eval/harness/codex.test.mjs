// K26 (soulsimulation/souls#6077): the Codex recipe's relay as sh runs it, with a scripted `next` and a stand-in
// `codex` that records what it was asked to queue (the world run with Codex's model is `kit.mjs run --harness codex.mjs`).
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { orders, relay } from './codex.mjs';

/** Runs the relay once: `next` exits with each of `codes` in turn (printing one line on 0); → { code, queued }. */
function once(codes) {
  const dir = mkdtempSync(join(tmpdir(), 'k26-relay-'));
  try {
    writeFileSync(join(dir, 'codes'), codes.join('\n') + '\n');
    writeFileSync(join(dir, 'next'), `#!/bin/sh\nc=$(head -n 1 "${dir}/codes"); tail -n +2 "${dir}/codes" > "${dir}/rest"; mv "${dir}/rest" "${dir}/codes"\n`
      + `[ "$c" = 0 ] && echo '{"kind":"mail","id":"m1","text":"hi"}'\nexit $c\n`);
    writeFileSync(join(dir, 'codex'), `#!/bin/sh\nprintf '%s\\n' "$@" > "${dir}/queued"\n`);
    chmodSync(join(dir, 'next'), 0o755); chmodSync(join(dir, 'codex'), 0o755);
    const r = spawnSync('sh', ['-c', relay(join(dir, 'next')).replace(/^sh -c '/, '').replace(/'$/, '')],
      { env: { PATH: `${dir}:/usr/bin:/bin`, CODEX_THREAD_ID: 't-1' }, encoding: 'utf8' });
    let queued = null;
    try { queued = readFileSync(join(dir, 'queued'), 'utf8'); } catch {}
    return { code: r.status, queued };
  } finally { rmSync(dir, { recursive: true, force: true }); } // the test's own temporary folder
}

test('the relay runs next again on 3, queues the lines of a 0 into this chat once, and ends with that code', () => {
  const r = once([3, 3, 0]);
  assert.equal(r.code, 0);
  assert.equal(r.queued, 'queue\n--thread\nt-1\n--message\nsouls next:\n{"kind":"mail","id":"m1","text":"hi"}\n');
});

test('the relay queues nothing when next says stop (4) or cannot go on (1)', () => {
  for (const c of [4, 1]) assert.deepEqual(once([c]), { code: c, queued: null });
});

test('the standing orders give the relay, the escalation and the turn\'s last step', () => {
  const o = orders('node eden.mjs', 's_w');
  assert.match(o, /require_escalated/);
  assert.ok(o.includes(relay('node eden.mjs next --soul s_w')));
  assert.match(o, /last step of every turn/);
});
