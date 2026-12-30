// The last few edits taken back at once (`undo 3`), what an undo would take back (`check undo`), several things described at once
// (`describe a b`), and a command that is only tried (soulsimulation/soulsimulation#11610).

/** The most `undo <n>` takes back at once: a larger number is an edit's own, which `undo --edit` names. */
export const UNDO_MOST = 20;
/** The most things one `describe` tells. */
export const DESCRIBE_MOST = 20;
/** How far back it is looked for the edits meant. */
const LOOK_BACK = 200;

const NONE = {
  undo: { ok: false, code: 'undo.nothing', sent: false, detail: 'no edit of yours is kept that an undo could take back' },
  redo: { ok: false, code: 'undo.nothing-to-redo', sent: false, detail: 'no undone edit of yours is kept that a redo could bring back' },
};
const told = (e) => ({ edit: e.edit, did: e.did, ...(e.yours ? { yours: true } : {}) });
const list = (edits) => `${edits.slice(0, 10).map((e) => e.edit).join(', ')}${edits.length > 10 ? ` and ${edits.length - 10} more` : ''}`;
/** Said of edits that this client did not send, or null. */
const others = (edits) => { const not = edits.filter((e) => !e.yours); return not.length ? `not sent by this client since it started: ${list(not)}. That may be your owner's own work on the page` : null; };

/**
 * Which of `edits`, newest first, are the last `n`: of those this client sent, when any is, and `left` are the others that were
 * passed over; with none of its own (the client was started again) simply the newest. An operator's are never among them. `first`: whether they are the ones that an undo without a number would take too.
 */
function lastOf(edits, n) {
  const all = edits.filter((e) => !e.by), own = all.filter((e) => e.yours), take = (own.length ? own : all).slice(0, n);
  const left = own.length ? all.slice(0, Math.max(n, all.indexOf(take.at(-1)) + 1)).filter((e) => !e.yours) : [];
  const few = take.length < n && take.length ? `no more than ${take.length} ${own.length ? `sent from here ${take.length === 1 ? 'is' : 'are'}` : take.length === 1 ? 'is' : 'are'} kept` : null;
  return { take, few, first: take.every((e, k) => e === all[k]), left: left.length ? `left, as not sent from here: ${list(left)}. Made on the page, by your owner perhaps, by another helper or before this client started, or undone or redone elsewhere since: ask your owner before you name one with --edit` : null };
}
/** `undo 12` when an edit has the number 12: refused, for it can mean either. */
const which = (op, n, edits) => {
  const e = edits.find((x) => String(x.edit) === String(n));
  return e ? { ok: false, code: 'undo.which', sent: false, detail: `${op} ${n} can mean the last ${n} or the edit of number ${n} (${e.did}), and nothing was sent: \`${op} --last ${n}\` or \`${op} --edit ${n}\`` } : null;
};

/**
 * The last `n` edits of this client taken back (`op` undo), newest first, or the last `n` undone brought back (redo), each by
 * its number, so that one made meanwhile stays. It ends at the first the world refuses, or whose answer is lost, and says
 * which went and which did not. `bare`: only a number was given.
 */
export async function runSeveral({ op, n, bare }, ask) {
  const kept = await ask({ op: 'kept', told: LOOK_BACK });
  if (kept.ok === false && kept.code !== 'kept.cannot-say') return kept;
  const all = kept.ok === false ? null : (op === 'undo' ? kept.edits : kept.undone) ?? [], two = bare && all ? which(op, n, all) : null;
  if (two) return two;
  const { take: edits, few, first, left: passed } = all ? lastOf(all, n) : { take: null }, went = [], done = [];
  if (edits && !edits.length) return NONE[op];
  let last = null, byName = edits !== null, asked = few ? n : null, lost = null;
  const turn = async (k) => {
    try {
      const a = await ask({ op, ...(byName ? { of: String(edits[k].edit) } : {}) });
      // a world that cannot read the number turns the newest: right only when those are the ones meant
      if (!byName || a.code !== 'undo.cannot-name' || !first) return a;
      byName = false;
      return await ask({ op });
    } catch (e) {
      if (!done.length) throw e;
      lost = `whether ${byName ? `edit ${edits[k].edit}` : 'one more'} went too was not answered: \`undo --list\` shows it`;
      return { ok: false, code: e.code ?? 'failed', detail: e.message };
    }
  };
  for (let k = 0; k < (edits?.length ?? n); k++) {
    const a = await turn(k);
    // nothing more to turn, after some were: that is all of them
    if (a.ok === false && done.length && ['undo.nothing', 'undo.nothing-to-redo'].includes(a.code)) { asked = n; break; }
    last = a;
    if (a.ok === false) break;
    const { what, stays, stands } = a;
    done.push({ ...(edits && byName ? told(edits[k]) : {}), ...(what ? { what } : {}), ...(stands ? { stands } : {}), ...(stays ? { stays } : {}) });
    if (!stands) went.push(edits?.[k]);
    // not named, one that stands would be asked for again
    if (stands && !byName) break;
  }
  const { what: _w, stays: _s, stands: _t, undone: _u, redone: _r, ...end } = last, rest = (edits?.length ?? n) - done.length;
  const note = [few, passed, edits && byName ? passed ? null : others(went) : null, lost, end.note].filter(Boolean).join('; ');
  return { ...end, [op === 'undo' ? 'undone' : 'redone']: went.length > 0, steps: went.length, edits: done, ...(asked ? { asked } : {}), ...(end.ok === false && rest > 0 ? { not_done: rest } : {}), ...(note ? { note } : {}),
    ...(op === 'undo' && went.length ? { back: `redo --last ${went.length}` } : {}) };
}

/** What an undo without a number takes: the newest, and with it those that one command made with it (`as_one`). */
const newest = (edits) => edits.filter((e, k) => k === 0 || (e.as_one !== undefined && e.as_one === edits[0].as_one));
/** What `undo`, `undo <n>`, `undo --edit <n>` or `undo --build <name>` would take back, newest first; nothing is sent. Without
 *  a number it is the newest, whoever made it, as `undo` itself takes it. */
export async function wouldUndo({ n, bare, of, build }, ask) {
  const kept = await ask({ op: 'kept', told: LOOK_BACK });
  if (kept.ok === false) return kept;
  const all = kept.edits ?? [], two = bare ? which('undo', n, all) : null;
  if (two) return two;
  if (!all.length) return NONE.undo;
  const { take, few, left } = n !== undefined ? lastOf(all, n) : { take: of !== undefined ? all.filter((e) => String(e.edit) === String(of)) : build !== undefined ? all.filter((e) => e.build === build) : newest(all.filter((e) => !e.by)) };
  if (!take.length) return of === undefined && build === undefined ? NONE.undo : { ok: false, code: of !== undefined ? 'undo.not-kept' : 'undo.no-step', sent: false, detail: `${of !== undefined ? `no edit ${of}` : `no step of build ${build}`} is among your newest ${all.length} edits that stand: \`undo --list\` shows them` };
  return { ok: true, sent: false, would: take, note: [`nothing was taken back${few ? `, and ${few}` : ''}. Whether the world lets each go, it says at the undo: a Soul may be using a thing by then`, left ?? others(take)].filter(Boolean).join('; ') };
}

/** Several things described: `{ ok, things, missing? }`, `one` the answer for a single one. Refused only when none is there. */
export async function describeSeveral(ids, one) {
  const answers = [];
  for (const id of ids) answers.push([id, await one(id)]);
  const no = answers.filter(([, a]) => a.ok === false);
  if (no.length === answers.length) return { ...no[0][1], ...(no.length > 1 ? { missing: no.map(([id]) => id) } : {}) };
  return { ok: true, things: answers.filter(([, a]) => a.ok !== false).map(([, { ok: _, ...a }]) => a), ...(no.length ? { missing: no.map(([id, a]) => ({ id, code: a.code, ...(a.detail ? { detail: a.detail } : {}) })) } : {}) };
}

/** Commands of one edit that `check` tries as they are: the edit is checked on the copy, not sent. */
export const TRIED = ['own', 'access', 'zone', 'event', 'announce', 'recolor', 'kind-words'];
/** `ask` with every edit only checked. */
export const onlyChecks = (ask) => (req, ...more) => ask(req.op === 'edit' ? { ...req, op: 'check' } : req, ...more);
