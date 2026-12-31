// soulsimulation#8482: a build's set of a world node field that the sky wrote first is `edit.stale`, and is made again
// from the fields read again, a few times.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { F_CLAIMS, runBuild } from './souls-god.mjs';

/** A daemon stand-in: `fields` gives the world node's claims as they are now; each `edit` takes the next answer. */
function daemon(claims, answers) {
  const edits = [];
  const ask = async (req) => {
    if (req.op === 'fields') return { ok: true, id: 'aa-0', fields: { [F_CLAIMS]: claims() } };
    edits.push(req.ops[0].value);
    return answers.shift();
  };
  return { ask, edits };
}

const claim = (id, x0) => [id, 'part:house', x0, 0, x0 + 1000, 1000];
const stale = { ok: false, code: 'edit.stale' };

test('a release the sky made stale is made again once, from the fields read again', async () => {
  // Between the two tries another claim went live: the second try keeps it.
  let now = [claim('c:ka', 0)];
  const d = daemon(() => now, [stale, { ok: true, at: 9 }]);
  const first = d.ask;
  d.ask = async (req) => { const a = await first(req); if (req.op === 'edit') now = [claim('c:ka', 0), claim('c:kb', 5000)]; return a; };
  const out = await runBuild({ act: 'release', claim: 'c:ka' }, d.ask, null);
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.deepEqual(d.edits, [[], [claim('c:kb', 5000)]]);
});

test('one that is stale six times is answered so', async () => {
  const d = daemon(() => [claim('c:ka', 0)], [...Array(6).fill(stale), { ok: true }]);
  assert.equal((await runBuild({ act: 'release', claim: 'c:ka' }, d.ask, null)).code, 'edit.stale');
  assert.equal(d.edits.length, 6);
});

test('a claim made again keeps its id and the helper it minted', async () => {
  const d = daemon(() => [], [stale, { ok: true, at: 9 }]);
  const minted = [];
  const mint = async (minutes, id) => (minted.push(id), { helper: 'ef-2', seat: 'c_ef', expires_at: 'then', expires_in: 60 });
  const out = await runBuild({ act: 'claim', part: 'yard', area: [0, 0, 1000, 1000], helper: true, ttl: 30 }, d.ask, mint);
  assert.equal(minted.length, 1, 'minted once');
  assert.equal(d.edits.length, 2);
  assert.equal(d.edits[0][0][0], d.edits[1][0][0], 'one id');
  assert.equal(d.edits[1][0][0], minted[0]);
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(out.claim.id, minted[0]);
});

test('a refusal other than stale is not tried again', async () => {
  const d = daemon(() => [claim('c:ka', 0)], [{ ok: false, code: 'edit.refused' }, { ok: true }]);
  assert.equal((await runBuild({ act: 'release', claim: 'c:ka' }, d.ask, null)).code, 'edit.refused');
  assert.equal(d.edits.length, 1);
});
