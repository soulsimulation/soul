// soulsimulation/soulsimulation#8532: a local `field_differs` the rules name no fix for. R2 names a form as `fix` only
// when that form's own needs on this thing hold now; a state set only by an earlier step (`begin` before a move, `wring`
// before `fold`) or by another thing's act (a grill's `cook` heats a fish, an oil station's `refill` charges a lantern)
// was refused with `fix: null`, and an agent was left with no way out. Here, from the published forms alone:
//
// - **The form that sets it.** A form of this thing whose effects, applied to the copy's fields, meet the refused need
//   (once, or a few times for a count it steps), and leave every other need of the act that holds now holding. R2
//   itself decides each need, one at a time (`decide` on the act with that need alone), so nothing of the rules is
//   said again here. Its own refusal now, if any, is named with it (`begin`, not yet: it has no light).
// - **Another thing's form** that moves the field into a thing of this one's sort (`transfer` into its argument),
//   named on such a thing the copy holds.
// - **Another Soul's form**: one only the holder of a role may start (the player's `stop`) is named as theirs.
// - **Two steps.** When no form does so now, a form of this thing that would once another of its forms has run: one
//   whose own state need is refused now and whose own way out, found as above, leaves it able to meet the refused need
//   (`restore` needs a reserve, `recover` fills it, and `recover` needs a well that `blend` fills); or one only a role
//   nobody holds may start, when a form of this thing gives the actor that role (`play_card` is the turn's, and `deal`
//   gives the turn). The fix names the nearer step, and the step before it as its `first`. The next refusal names
//   the next one.
// - **Three steps, and no more.** Only through roles: the form that gives the role is itself a role's that nobody
//   holds, and a form of this thing gives the actor that one (`deal` is a player's, and `sit_in` makes a player). Each
//   step is read on the fields and links the one before leaves, as the world would read it, and a role another Soul
//   holds is never taken. A chain of state needs still ends at two, and nothing is searched past the third step.
// - **None**: no form of any kind held sets it, so the act cannot be done on this thing; the answer says so and names
//   no form (`final`).
//
// A fix found here says `from: 'forms'` (R2 named none); `this` when it is another thing's, `by` when it is a role's,
// `times` or `again` when once is not enough, `first` with its own refusal now. Generic: no kind is named; what a
// kind's forms do is read from its entry.

import { refusalWords } from './words.mjs';

const MOST_TIMES = 8;
const STATE_NEEDS = new Set(['state', 'sum', 'any']);
/** R2's refusals on the acting body's own data: its hands, what they hold, its reach, the seat it would take. */
const BODY_REASONS = new Set(['no_free_hand', 'hand_not_empty', 'too_many_hands', 'not_held', 'not_holding_kind', 'in_hand', 'not_in_hand', 'out_of_reach', 'slot_taken']);
const isArg = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && typeof v.arg === 'string';
const plain = (k) => String(k).replace(/@.*$/, '');
const sorted = (o) => Object.keys(o ?? {}).sort();

/** The fields a refused state need names: `field`, or a sum's or any's `fields`. */
function fieldsOf(d) {
  if (typeof d?.field === 'string') return [d.field];
  return Array.isArray(d?.fields) ? d.fields.filter((f) => typeof f === 'string') : [];
}

/** A whole number in a field's bounds (`min` 0 unless said; `max` when said). */
function bounded(def, n) {
  const min = Number.isInteger(def?.min) ? def.min : 0, max = Number.isInteger(def?.max) ? def.max : null;
  return Math.max(min, max === null ? n : Math.min(max, n));
}

/**
 * `fields` after the effects of form `f` on this thing, or null when none of them touches `targets`. `bind` gives an
 * argument's value for a field named by argument (`set_dial`'s `dial`) or a value given by argument; it returns
 * undefined for one it cannot choose.
 */
function applied(f, fields, state, targets, bind) {
  const out = { ...fields };
  let touched = false;
  const get = (k) => (k in out ? out[k] : state?.[k]?.default);
  for (const e of Array.isArray(f.effects) ? f.effects : []) {
    if (!e || typeof e !== 'object') continue;
    if (e.change === 'set') {
      const field = isArg(e.field) ? bind(e.field.arg, 'field') : e.field;
      if (typeof field !== 'string' || !state?.[field]) continue;
      let to;
      if (Number.isInteger(e.by)) { const v = get(field); if (!Number.isInteger(v)) continue; to = bounded(state[field], v + e.by); }
      else if (isArg(e.to)) { to = bind(e.to.arg, 'value', field); if (to === undefined) continue; }
      else if (e.to !== null && typeof e.to === 'object') continue;
      else to = e.to;
      out[field] = to;
      if (targets.includes(field)) touched = true;
    } else if (e.change === 'transfer') {
      const into = e.into_field ?? e.field;
      // within this thing: as much as the source has, the room takes and the amount says
      if (e.into === 'this' && e.from === 'this' && typeof into === 'string' && state?.[into] && state?.[e.field]) {
        const has = get(e.field), at = get(into), room = Number.isInteger(state[into].max) ? state[into].max - at : Infinity;
        if (!Number.isInteger(has) || !Number.isInteger(at)) continue;
        const asked = Number.isInteger(e.amount) ? e.amount : isArg(e.amount) ? bind(e.amount.arg, 'amount') : undefined;
        const moved = Math.max(0, Math.min(has, room, Number.isInteger(asked) ? asked : has));
        out[e.field] = has - moved; out[into] = at + moved;
        if (targets.includes(into) || targets.includes(e.field)) touched = true;
        continue;
      }
      if (e.into === 'this' && typeof into === 'string' && state?.[into]) {
        const max = state[into].max;
        if (Number.isInteger(max)) out[into] = max; else if (Number.isInteger(e.amount) && Number.isInteger(get(into))) out[into] = get(into) + e.amount; else continue;
        if (targets.includes(into)) touched = true;
      }
      if (e.from === 'this' && typeof e.field === 'string' && state?.[e.field]) {
        out[e.field] = bounded(state[e.field], Number.MIN_SAFE_INTEGER);
        if (targets.includes(e.field)) touched = true;
      }
    }
  }
  return touched ? out : null;
}

/** How far a numeric `found` is from a refusal's wanted bounds; null when it is not a count. */
function distance(found, wanted) {
  if (!Number.isInteger(found) || !wanted || typeof wanted !== 'object') return null;
  if (Number.isInteger(wanted.at_least) && found < wanted.at_least) return wanted.at_least - found;
  if (Number.isInteger(wanted.at_most) && found > wanted.at_most) return found - wanted.at_most;
  if (Number.isInteger(wanted.is)) return Math.abs(wanted.is - found);
  return 0;
}

/** Whether form `f` takes another Soul off this thing, or takes the actor off the role the asked act is theirs by. */
function takesAway(f, asked) {
  const role = asked?.who && typeof asked.who === 'object' ? asked.who.link : null;
  const unlinks = (g, from) => (g?.effects ?? []).some((e) => e?.change === 'unlink' && e.from === from && (from === 'all' || e.link === role));
  return unlinks(f, 'all') || (role && unlinks(f, 'actor') && !unlinks(asked, 'actor'));
}

/**
 * The fix for local verdict `v` (a `field_differs` no with no fix) on candidate `c`, or `{final: true}` when no form
 * of any held kind sets the state, or null when this cannot tell (a need on another thing or the place, an argument).
 * `decide` is R2's; `kinds`, `state` and `asker` its input as `judge` has them. `depth` is 1 for the step before a
 * step (the two-step chain), which looks no further.
 */
export function stateFix(decide, v, c, { kinds, state, asker }, depth = 0) {
  const node = state.nodes?.[c.this], entry = kinds[node?.kind], asked = entry?.forms?.[c.form];
  const needs = Array.isArray(asked?.needs) ? asked.needs : [], i = v.need, need = needs[i];
  if (!need || !STATE_NEEDS.has(need.need) || need.of !== undefined || need.link !== undefined || isArg(need.field)) return null;
  const d = v.detail ?? {}, targets = fieldsOf(d);
  if (!targets.length || d.already || d.changes) return null;
  const actor = state.actor, wanted = d.wanted;

  // R2 on the asked act with need `j` alone, on this thing's fields `fields`.
  const one = (j, fields, form = c.form, args = c.args) => {
    const f = entry.forms[form];
    const k = { ...kinds, [node.kind]: { ...entry, forms: { ...entry.forms, [form]: { ...f, needs: [f.needs[j]] } } } };
    const s = { ...state, nodes: { ...state.nodes, [c.this]: { ...node, fields } } };
    return JSON.parse(decide(JSON.stringify({ kinds: k, act: { this: c.this, form, ...(args ? { args } : {}) }, state: s, asker })));
  };
  const now = node.fields ?? {};
  const others = needs.map((n, j) => j).filter((j) => j !== i && STATE_NEEDS.has(needs[j]?.need) && one(j, now).verdict !== 'no');
  const far = distance(d.found, wanted);

  // How `fields` after a form's effects stand: met (`times` applied), nearer, or neither. `start`: the fields it
  // starts from, when a step before it has changed them.
  const judgeAfter = (step, start = now) => {
    let fields = start, before = far;
    if (start !== now) {
      const r = one(i, start);
      if (r.verdict !== 'no') return null;
      before = distance(r.detail?.found, r.detail?.wanted ?? wanted);
    }
    for (let times = 1; times <= MOST_TIMES; times++) {
      const after = step(fields);
      if (!after) return null;
      if (others.some((j) => one(j, after).verdict === 'no')) return null;
      const r = one(i, after);
      if (r.verdict === 'yes') return { times };
      const near = r.verdict === 'no' ? distance(r.detail?.found, r.detail?.wanted ?? wanted) : null;
      if (near === null || before === null || near >= before) return null;
      if (JSON.stringify(after) === JSON.stringify(fields)) return { times: 1, nearer: true };
      fields = after;
    }
    return { times: 1, nearer: true };
  };

  // A form's own refusal now, in its words (R2's own fix kept), or null when it is not refused here.
  const refusedNow = (act) => {
    const target = state.nodes?.[act.this];
    if (!target || !kinds[target.kind]) return null;
    const r = JSON.parse(decide(JSON.stringify({ kinds, act, state, asker })));
    // not refused, or refused only for an argument the agent gives with it
    if (r.verdict !== 'no' || r.reason === 'bad_input') return null;
    const e = kinds[target.kind], words = refusalWords(r, { ...act, need: Number.isInteger(r.need) ? e.forms?.[act.form]?.needs?.[r.need] : undefined, entry: e, state, kinds });
    const cut = words.indexOf('; next: ');
    return cut < 0 ? { said: words } : { said: words.slice(0, cut), next: words.slice(cut + 8) };
  };

  // A form's effects on this thing's fields as a step, for the fields `tg` a refusal wants as `want`. `args`: what
  // the step chose for the form's arguments. `least`: an amount the agent gives stands in as 1, not as all there is.
  const stepFor = (f, tg, want, least = false) => {
    const args = {}, takes = f.takes && typeof f.takes === 'object' ? f.takes : {};
    const bind = (arg, what, field) => {
      const t = takes[arg];
      if (what === 'amount') return least ? 1 : undefined;
      if (what === 'field') {
        const pick = tg.find((x) => !Array.isArray(t?.of) || t.of.includes(x));
        if (pick !== undefined) args[arg] = pick;
        return pick;
      }
      if (tg.includes(field) && want && 'is' in want) return (args[arg] = want.is);
      // a value the agent gives (words to write): any that meets the need stands in, and the fix names the argument
      return entry.state?.[field]?.type === 'text' ? '-' : undefined;
    };
    return { args, takes, step: (fields) => applied(f, fields, entry.state, tg, bind) };
  };
  const isAct = (name) => name !== c.form && entry.forms[name]?.starts === 'act';
  // R2 on form `name` of this thing as it stands; its state needs alone on `fields`.
  const raw = (name, args, at) => JSON.parse(decide(JSON.stringify({ kinds, act: { this: c.this, form: name, ...(args ? { args } : {}) }, state: at ? { ...state, nodes: { ...state.nodes, [c.this]: { ...node, fields: at.fields, links: at.links } } } : state, asker })));
  // Whether R2's answer `r` refuses a step of a chain read on `at` (its fields and links). Every no does, but one on
  // the body's own data, which the daemon's copy does not hold (hands, what they hold, reach, a seat), and a
  // `not_linked` on a link the copy does not state: those are not known here, and the world answers them with its own
  // way out when the step is asked.
  const refuses = (r, at) => r.verdict === 'no' && !BODY_REASONS.has(r.reason) && !(r.reason === 'not_linked' && !Array.isArray((at?.links ?? node.links)?.[r.detail?.link]));
  const stateNeedsHold = (name, fields) => (entry.forms[name].needs ?? []).every((n, j) => !STATE_NEEDS.has(n?.need) || one(j, fields, name, null).verdict !== 'no');
  // The form of this thing that makes the actor the `role` nobody holds, with the fields and links it leaves: one
  // that anyone may start, or a role's that the actor holds (the world admits a role's form from its holder alone, and
  // R2 does not read `who`), that the copy does not refuse and that takes no other Soul off the thing. `at`: the thing's fields and
  // links it starts from. Three steps: when nobody holds the giver's own role either, a form found by this same rule
  // that gives the actor that one runs before it (`first`), and the giver is read on what that form leaves (a table's
  // `deal` is a player's, and `sit_in` makes the actor a player). `more` false looks for no such form: the chain ends.
  const roleGiver = (role, but, at = { fields: now, links: node.links ?? {} }, more = true) => {
    for (const name of sorted(entry.forms)) {
      const g = entry.forms[name];
      if (!isAct(name) || but.includes(name) || !(g.effects ?? []).some((e) => e?.change === 'link' && e.link === role && e.from === 'actor')) continue;
      const by = g.who && typeof g.who === 'object' ? g.who.link : null, held = by ? at.links[by] : null;
      let first = null;
      if (by) {
        if (!Array.isArray(held)) continue;
        // another Soul holds it: the form is theirs. Nobody: the actor may take the role first, if a form gives it.
        if (!held.includes(actor) && (held.length || !more || !(first = roleGiver(by, [...but, name], at, false)))) continue;
      } else if (!(g.who === 'anyone' || g.who === 'holder')) continue;
      const from = first ?? at;
      // an unlink of every end of a link another Soul holds, or one the copy does not state, would take them off
      const takes = (g.effects ?? []).some((e) => e?.change === 'unlink' && e.from === 'all' && !(Array.isArray(from.links[e.link]) && from.links[e.link].every((x) => x === actor)));
      // nor one whose field or value the agent chooses: what it leaves is not known here
      if (takes || (g.effects ?? []).some((e) => isArg(e?.field) || isArg(e?.to)) || refuses(raw(name, undefined, from), from)) continue;
      const links = Object.fromEntries(Object.entries(from.links).map(([l, ends]) => [l, Array.isArray(ends) ? [...ends] : ends]));
      for (const e of g.effects ?? []) {
        if (typeof e?.link !== 'string' || (e.change !== 'link' && e.change !== 'unlink')) continue;
        const ends = Array.isArray(links[e.link]) ? links[e.link] : [];
        if (e.change === 'unlink') links[e.link] = e.from === 'all' ? [] : e.from === 'actor' ? ends.filter((x) => x !== actor) : ends;
        else if (e.from === 'actor' && !ends.includes(actor)) links[e.link] = [...ends, actor];
      }
      return { form: name, fields: stepFor(g, sorted(entry.state), null).step(from.fields) ?? from.fields, links, ...(first ? { first: { role: by, form: first.form } } : {}) };
    }
    return null;
  };

  const none = (role) => `it has no ${String(role).replace(/_/g, ' ')} yet`;
  const found = [], late = [];
  let blocked = false; // a form that would set it, but not one to name to this actor now
  // This thing's own forms.
  for (const name of sorted(entry.forms)) {
    const f = entry.forms[name];
    if (name === c.form || f?.starts !== 'act') continue;
    const { args, takes, step } = stepFor(f, targets, wanted);
    const who = f.who && typeof f.who === 'object' ? f.who.link : null;
    const ends = who ? (Array.isArray(node.links?.[who]) ? node.links[who] : []) : null;
    const mine = !who || ends.includes(actor);
    const give = () => sorted(takes).filter((k) => !(k in args) && !takes[k]?.select);
    const named = () => ({ from: 'forms', form: name, ...(Object.keys(args).length ? { args } : {}), ...(give().length ? { takes: give() } : {}) });
    // Two steps: only a role nobody holds may start it, and a form of this thing gives the actor that role.
    if (who && !ends.length && depth === 0) {
      const giver = roleGiver(who, [name]);
      // the form's own needs on this thing as the giver leaves it (its fields and links): refused then, it is no way
      const then = giver ? raw(name, Object.keys(args).length ? args : undefined, giver) : null;
      const met = giver && !(then.reason !== 'bad_input' && refuses(then, giver)) ? judgeAfter(step, giver.fields) : null;
      if (met) {
        late.push({ ...named(), ...(met.times > 1 ? { times: met.times } : {}), ...(met.nearer ? { again: true } : {}), first: { said: none(who), next: giver.first ? `${giver.form} (not yet: ${none(giver.first.role)}; first ${giver.first.form})` : giver.form } });
        continue;
      }
    }
    const met = judgeAfter(step);
    if (!met) continue;
    // nobody to start it, or it would take this actor or another Soul off the thing (R2's own rule for a fix)
    if ((who && !ends.length) || (mine && takesAway(f, asked))) { blocked = true; continue; }
    const fix = named();
    if (met.times > 1) fix.times = met.times;
    if (met.nearer) fix.again = true;
    if (!mine) fix.by = who;
    const no = mine ? refusedNow({ this: c.this, form: name, ...(fix.args ? { args: fix.args } : {}) }) : null;
    if (no) fix.first = no;
    found.push(fix);
  }
  // Another thing's form that moves the field into a thing of this sort, on one the copy holds.
  {
    const ids = Object.keys(state.nodes ?? {}).sort();
    for (const kind of sorted(kinds)) {
      if (kind === node.kind) continue;
      for (const name of sorted(kinds[kind]?.forms)) {
        const f = kinds[kind].forms[name];
        if (f?.starts !== 'act' || !(f.who === 'anyone' || f.who === 'holder')) continue;
        for (const e of Array.isArray(f.effects) ? f.effects : []) {
          const into = e?.into_field ?? e?.field, arg = isArg(e?.into) ? e.into.arg : null, t = arg ? f.takes?.[arg] : null;
          if (e?.change !== 'transfer' || !arg || t?.type !== 'thing' || !targets.includes(into)) continue;
          const sort = t.select?.kind;
          if (sort !== undefined && plain(sort) !== plain(node.kind)) continue;
          const there = ids.find((id) => id !== c.this && plain(state.nodes[id]?.kind) === plain(kind));
          if (!there) continue;
          const step = (fields) => applied({ effects: [{ change: 'transfer', field: into, into: 'this' }] }, fields, entry.state, targets, () => undefined);
          const met = judgeAfter(step);
          if (!met) continue;
          const fix = { from: 'forms', form: name, this: there, args: { [arg]: c.this }, ...(met.times > 1 ? { times: met.times } : {}), ...(met.nearer ? { again: true } : {}) };
          const no = refusedNow({ this: there, form: name, args: fix.args });
          if (no) fix.first = no;
          found.push(fix);
          break;
        }
      }
    }
  }
  // Two steps: a form of this thing whose own state need is refused now, and whose own way out (R2's, or the one found
  // here, one step and no further) leaves it able to meet the refused need.
  if (!found.length && depth === 0) {
    for (const name of sorted(entry.forms)) {
      const f = entry.forms[name], who = f?.who && typeof f.who === 'object' ? f.who.link : null;
      if (!isAct(name) || (who && !(node.links?.[who] ?? []).includes(actor)) || takesAway(f, asked)) continue;
      if (!stepFor(f, targets, wanted).step(now)) continue; // its effects do not touch the refused fields
      const no = raw(name);
      if (no.verdict !== 'no' || no.reason !== 'field_differs' || !STATE_NEEDS.has(f.needs?.[no.need]?.need)) continue;
      delete no.read;
      const before = no.fix?.form ? no.fix : stateFix(decide, no, { this: c.this, form: name }, { kinds, state, asker }, 1);
      const g = before && !before.final && !before.this && !before.by && !before.first && !before.again ? entry.forms[before.form] : null;
      if (!g || before.form === c.form) continue;
      // the step before (an amount the agent gives: the least, then all there is), then this one, once
      const met = [true, false].some((least) => {
        const first = stepFor(g, fieldsOf(no.detail ?? {}), no.detail?.wanted, least).step, then = stepFor(f, targets, wanted).step;
        const r = judgeAfter((fields) => {
          let a = fields;
          for (let t = 0; t < (before.times ?? 1) && a; t++) a = first(a);
          return a && stateNeedsHold(name, a) ? then(a) : null;
        });
        return r && r.times === 1 && !r.nearer;
      });
      if (!met) continue;
      const words = refusalWords({ ...no, fix: before }, { this: c.this, form: name, need: f.needs[no.need], entry, state, kinds });
      const cut = words.indexOf('; next: ');
      late.push({ from: 'forms', form: name, first: cut < 0 ? { said: words } : { said: words.slice(0, cut), next: words.slice(cut + 8) } });
    }
  }
  if (!found.length && late.length) return late[0];
  if (!found.length) {
    // No form of any kind held sets it: final. Not when one would but cannot be named now, or when a form of another
    // kind that sets such a field on a thing it is given, with none in the copy: it cannot tell.
    const elsewhere = Object.values(kinds).some((k) => k !== entry && Object.values(k?.forms ?? {}).some((f) => (f?.effects ?? []).some((e) => (isArg(e?.into) && targets.includes(e.into_field ?? e.field)) || (isArg(e?.of) && targets.includes(e.field)))));
    // Nor when the world's own form (one it starts, not an act) sets such a field in time.
    const inTime = Object.values(entry.forms ?? {}).some((f) => f?.starts !== 'act' && (f?.effects ?? []).some((e) => targets.includes(e?.field) || targets.includes(e?.into_field)));
    // Nor when one of this kind's forms changes it in a way not tried here (by a count, a transfer, a value given), or
    // sets a value that would meet the need: only a kind whose forms set it to other values alone is final.
    const could = Object.values(entry.forms ?? {}).some((f) => (f?.effects ?? []).some((e) => {
      const field = typeof e?.field === 'string' ? e.field : null;
      if (isArg(e?.field)) return true;
      if (!(targets.includes(field) || targets.includes(e?.into_field))) return false;
      if (e.change !== 'set' || e.by !== undefined || isArg(e.to) || (e.to !== null && typeof e.to === 'object')) return true;
      return need.need !== 'state' || one(i, { ...now, [field]: e.to }).verdict !== 'no';
    }));
    return elsewhere || blocked || inTime || could ? null : { final: true };
  }
  // Best: one the actor may start and that is not refused now, met at once, on this thing; then the rest in name order.
  const rank = (f) => (f.by ? 8 : 0) + (f.first ? 4 : 0) + (f.again ? 2 : 0) + (f.this ? 1 : 0);
  return found.sort((a, b) => rank(a) - rank(b))[0];
}

/** `kinds` with each candidate's form on its thing in `state` needing only its state needs (#8532): a world refusal on
 *  a state is answered with the form that sets it, though the copy holds no hands to decide the form's other needs. */
export function stateNeedsOnly(kinds, state, candidates) {
  const out = { ...kinds };
  for (const c of candidates) {
    const kind = state.nodes?.[c.this]?.kind, e = out[kind], f = e?.forms?.[c.form];
    if (!f || !Array.isArray(f.needs)) continue;
    out[kind] = { ...e, forms: { ...e.forms, [c.form]: { ...f, needs: f.needs.filter((n) => STATE_NEEDS.has(n?.need)) } } };
  }
  return out;
}
