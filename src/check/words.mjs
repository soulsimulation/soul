// A local refusal in words (soulsimulation/soulsimulation#8435). The client's own check refuses before anything is sent,
// with R2's verdict, whose `detail` is R2's object; the world says the same refusal in words (worldd `needs::words`,
// `changes_said`, `with_wait`). Every refusal the client makes locally is said the same way: what is wrong, the kind's
// own words for it, then the next step (`; next: ...`). The verdict's machine fields stay, as `facts`, for what reads
// them (a wait's `met_in_s`).
//
// `at` is what R2 decided on, as `judge` has it: `form` and `args` (the act), `need` (the form's need R2 refused, the
// object), `entry` (the thing's kind entry), `state` (R2's input: `actor`, `nodes`) and `kinds`.

import { saidWords } from '../soul/clean.mjs';

/** An id in its short form, `aa:3`, as every refusal shows one; any other text as it is (worldd `needs::short`). */
function short(s) {
  const m = /^([0-9a-fA-F]{32}):(\d+)$/.exec(s);
  return m ? `${m[1].slice(0, 2)}:${m[2]}` : s;
}

/** A value of a detail as words: text bare, ids short, a list by commas, a timed field by its value (`needs::said`). */
function said(v) {
  if (v === null || v === undefined) return 'nothing';
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'string') return short(v);
  if (typeof v !== 'object') return String(v);
  if (Array.isArray(v)) return v.length ? v.map(said).join(', ') : 'none';
  if ('value' in v && 'per_s' in v) return said(v.value);
  return Object.entries(v).map(([k, x]) => `${spaced(k)} ${said(x)}`).join(', ');
}

/** A value as `changes_said` gives it: text bare, anything else as its JSON (`true`, `3`). */
const plain = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
const spaced = (s) => String(s).replace(/_/g, ' ');
const text = (v) => (v === undefined ? '' : said(v));

/** Several names as words: "back left, back right and front left". */
function listed(names) {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** What a field is wanted to be (`is`, `not`, `at_least`, `at_most`): "be silent", "be at least 101". */
function wanted(w) {
  const parts = Object.entries(w && typeof w === 'object' ? w : {}).map(([k, v]) => ({ is: `be ${said(v)}`, not: `not be ${said(v)}`, at_least: `be at least ${said(v)}`, at_most: `be at most ${said(v)}` })[k] ?? `${spaced(k)} ${said(v)}`);
  return parts.length ? parts.join(' and ') : 'be otherwise';
}

/** What R2's input says of the world, as `needs::Asked` reads it. */
function asked(at) {
  const nodes = at.state?.nodes ?? {}, actor = at.state?.actor;
  const node = (id) => (typeof id === 'string' ? nodes[id] : undefined);
  return {
    node,
    isThis: (id) => id !== undefined && id === at.this,
    isAmong: (ends) => actor !== undefined && ends.includes(actor),
    ends: (id, map, name) => { const e = node(id)?.[map]?.[name]; return Array.isArray(e) ? e : []; },
    hands: () => { const h = node(actor)?.hands; if (!h || typeof h !== 'object' || Array.isArray(h)) return null; const all = Object.values(h); return [all.filter((x) => x === null).length, all.length]; },
    fills: (kind) => { const how = (at.kinds ?? {})[kind]?.motion?.how; return how === undefined || how === 'one_hand' ? 1 : how === 'two_hands' ? 2 : null; },
    arg: (v) => (v && typeof v === 'object' && 'node' in v && 'slot' in v ? (v.node === at.this ? said(v.slot) : `${said(v.slot)} of ${said(v.node)}`) : said(v)),
  };
}

/** Whether a selector's kinds (one, or a list) include `kind`; null when the selector names none (`needs::Asked`). */
function selects(of, kind) {
  if (typeof of === 'string') return of === kind;
  return Array.isArray(of) ? of.some((k) => k === kind) : null;
}

/**
 * soulsimulation/soulsimulation#8531: whether form `form` of this thing, asked now with the same arguments, is refused on
 * what R2 was given (`Asked::refused_now`): a step refused at once is no way out. Not refused where R2 cannot say (no
 * `decide` or kinds, an argument or a thing the other form reads that this input lacks: `bad_input`), nor for a reason
 * the copy does not hold the data for (`seen`, as `judge` counts a local no).
 */
function refusedNow(at, form) {
  if (typeof at.decide !== 'function' || !at.kinds || typeof at.kinds !== 'object') return false;
  const act = { this: at.this, form, ...(at.args ? { args: at.args } : {}) };
  let v;
  try { v = JSON.parse(at.decide(JSON.stringify({ kinds: at.kinds, act, state: at.state ?? {}, asker: { sees: 'all' } }))); } catch { return false; }
  return v?.verdict === 'no' && v.reason !== 'bad_input' && (!at.seen || at.seen.has(v.reason));
}

/**
 * soulsimulation/soulsimulation#8531: the act offered here that moves field `field` of thing `node` up (`up`: refills
 * it) or down (empties it), as the next step (`Asked::moves_field`): a form of this thing that moves an amount into or
 * out of `node` (itself, or the thing an argument names, as this act gives it or the form selects one of its kind), or
 * sets its own field by a step that way; else a form of `node` itself, said with the thing it is done on. Never the
 * form asked, never a form of this thing R2 refuses now (`refusedNow`); only forms an actor starts. Null: none of these
 * does (another kind's act is `movedElsewhere`'s to find).
 */
function movesField(at, a, node, field, up) {
  const kind = a.node(node)?.kind;
  const end = (e, me, f) => {
    if (e === 'this') return me;
    const arg = e && typeof e === 'object' && typeof e.arg === 'string' ? e.arg : null;
    if (arg === null) return undefined;
    if (at.args && arg in at.args) return at.args[arg];
    return kind !== undefined && selects(f.takes?.[arg]?.select?.kind, kind) ? node : undefined;
  };
  const moves = (f, me) => (Array.isArray(f.effects) ? f.effects : []).some((e) => {
    if (e?.change === 'transfer') {
      const from = e.field, into = e.into_field ?? from;
      return (up ? into : from) === field && end(up ? e.into : e.from, me, f) === node;
    }
    // a set of the field (by name, or by an argument naming one), on this thing or the thing an argument names: a
    // step that way (`by`), or a value (`to`): above 0 refills, 0 empties, one an argument gives may do either
    if (e?.change !== 'set' || e.rate !== undefined) return false;
    const on = ['of', 'node', 'on'].map((k) => e[k]).find((v) => v !== undefined);
    const target = on === undefined ? me : end(on, me, f);
    const named = e.field === field || (e.field && typeof e.field === 'object' && 'arg' in e.field);
    const way = Number.isInteger(e.by) ? e.by !== 0 && (e.by > 0) === up
      : Number.isInteger(e.to) ? (up ? e.to > 0 : e.to === 0)
        : !!(e.to && typeof e.to === 'object' && 'arg' in e.to);
    return named && way && target === node;
  });
  const offered = (entry, me, own) => Object.keys(entry?.forms ?? {}).sort()
    .find((name) => !(own && name === at.form) && entry.forms[name]?.starts === 'act' && moves(entry.forms[name], me) && !(own && refusedNow(at, name)));
  const own = offered(at.entry, at.this, true);
  if (own) return own;
  if (node === at.this || kind === undefined) return null;
  const other = offered((at.kinds ?? {})[kind], node, false);
  return other ? `${other} on ${said(node)}` : null;
}

/**
 * soulsimulation/soulsimulation#8531: where neither this thing nor `node` offers the act that moves `node`'s field
 * `field` up or down (`movesField`), the act of another kind that does: one that takes a thing of `node`'s kind by an
 * argument it selects by kind and moves the amount into or out of it (a fire's toast of a skewer), said with the kind
 * that offers it (`Asked::moved_elsewhere`). Else `{ open }`: whether some form of the kinds may still change that
 * field of such a thing in a way not judged here (an end no kind is selected for, a rate, a field or value an argument
 * gives, a form no actor starts, a form of this thing passed over), or the kinds are not known; only `open: false` lets
 * the words say that no act does. `at.kinds` are the kinds the client holds: the world's served entries and those it
 * defines itself.
 */
function movedElsewhere(at, a, node, field, up) {
  const kind = a.node(node)?.kind, kinds = at.kinds;
  if (typeof kind !== 'string' || !kinds || typeof kinds !== 'object') return { open: true };
  // whether an effect's end is a thing of `kind`, and an argument's; null where the entry does not say which kinds
  const endOf = (e, of, f) => {
    if (e === undefined || e === 'this') return [of === kind, false];
    const arg = e && typeof e === 'object' && typeof e.arg === 'string' ? e.arg : null;
    const is = arg === null ? null : selects(f.takes?.[arg]?.select?.kind, kind);
    return is === null ? null : [is, true];
  };
  const thisKind = a.node(at.this)?.kind;
  let open = false;
  for (const of of Object.keys(kinds).sort()) {
    const forms = kinds[of]?.forms ?? {};
    for (const name of Object.keys(forms).sort()) {
      const f = forms[name], byActor = f?.starts === 'act';
      for (const e of Array.isArray(f?.effects) ? f.effects : []) {
        let end, sure;
        if (e?.change === 'transfer') {
          const from = e.field, into = e.into_field ?? from;
          if ((up ? into : from) !== field) continue;
          [end, sure] = [up ? e.into : e.from, true];
        } else if (e?.change === 'set') {
          if (typeof e.field === 'string' ? e.field !== field : e.field === undefined) continue;
          const named = e.field === field;
          let way;
          if (Number.isInteger(e.by)) { if (!(e.by !== 0 && (e.by > 0) === up)) continue; way = true; }
          else if (Number.isInteger(e.to)) { if (!(up ? e.to > 0 : e.to === 0)) continue; way = true; }
          else if (typeof e.to === 'boolean' || typeof e.to === 'string') continue;
          else way = false;
          end = ['of', 'node', 'on'].map((k) => e[k]).find((v) => v !== undefined);
          sure = named && way && e.rate === undefined;
        } else continue;
        const at2 = endOf(end, of, f);
        if (at2 && !at2[0]) continue;
        // whether the world holds a thing of that kind is not read here: said as it is
        if (at2 && at2[1] && sure && byActor && of !== thisKind) return `${name}, an act of ${of} (find one)`;
        open = true;
      }
    }
  }
  return { open };
}

/** R2's fix as the next step: the form, with the arguments it names or needs, or a hand or walk step (`Asked::next`). */
function next(fix, at, a) {
  if (!fix || typeof fix !== 'object') return null;
  if (typeof fix.form === 'string') {
    // #8532: a fix another Soul's role starts, one on another thing, one taken more than once or that needs a step first
    if (typeof fix.by === 'string') return `wait for its ${spaced(fix.by)} to ${fix.form}, then ask again`;
    const on = typeof fix.this === 'string' && fix.this !== at.this ? ` on ${short(fix.this)}` : '';
    if (on || fix.times > 1 || fix.again || fix.first) {
      let s = on ? `${fix.form}${on}` : next({ form: fix.form, args: fix.args, takes: fix.takes }, at, a);
      if (fix.times > 1) s += `, ${fix.times} times`;
      else if (fix.again) s += ', then ask again';
      if (fix.first?.said) s += ` (not yet: ${fix.first.said}${fix.first.next ? `; first ${fix.first.next}` : ''})`;
      return s;
    }
    const other = Object.entries(fix.args ?? {}).filter(([k, v]) => JSON.stringify(at.args?.[k]) !== JSON.stringify(v)).map(([k, v]) => `${k} ${a.arg(v)}`);
    if (other.length) return `${fix.form} with ${listed(other)}`;
    const takes = (Array.isArray(fix.takes) ? fix.takes : []).filter((t) => typeof t === 'string').map(spaced);
    return takes.length ? `${fix.form} (give its ${takes.join(' and ')})` : fix.form;
  }
  if (typeof fix.step !== 'string') return null;
  const of = (k) => (k in fix ? said(fix[k]) : undefined);
  if (fix.step === 'put') return 'put down what you hold';
  if (fix.step === 'take') {
    if (at.holder) return null;
    const kind = typeof fix.kind === 'string' ? fix.kind : a.node(fix.thing)?.kind;
    const fills = typeof kind === 'string' ? a.fills(kind) : 1;
    if (fills === null) return null;
    const take = `pick_up ${of('thing') ?? of('kind') ?? 'it'}`;
    const hands = a.hands();
    if (hands && hands[1] < fills) return null;
    return hands && hands[0] < fills ? `put down what you hold, then ${take}` : take;
  }
  if (fix.step === 'walk_to') return `walk to ${of('point') ?? of('thing') ?? 'it'}`;
  return spaced(fix.step);
}

/**
 * When the world itself changes a refused need's field (R2's `changes`), as words, and the wait that meets the need;
 * or, when a form the world starts will be refused on the way (`stops`), what it lacks (`needs::changes_said`). Null
 * when `changes` says neither, or says `stops` only in part.
 */
function changesSaid(field, c) {
  if (!c || typeof c !== 'object') return null;
  const whole = (k) => (Number.isInteger(c[k]) ? c[k] : undefined);
  let out = '', wait = null;
  if (whole('in_s') !== undefined && 'to' in c) {
    const inS = whole('in_s'), met = whole('met_in_s');
    out = `; its ${spaced(field)} becomes ${plain(c.to)} in ${inS} s, ${typeof c.form === 'string' ? `by the world's ${c.form}` : 'when its trip ends'}`;
    if (met !== undefined && met > inS) { out += `, and as needed in ${met} s`; wait = `wait ${met} s, then ask again`; }
    else if (met !== undefined) wait = `wait ${inS} s, then ask again`;
    else out += ', which is not as needed';
  }
  const s = c.stops;
  if (s !== undefined) {
    if (!s || typeof s.form !== 'string' || !Number.isInteger(s.in_s) || typeof s.field !== 'string' || !('found' in s)) return null;
    const want = Object.entries(s.wanted && typeof s.wanted === 'object' ? s.wanted : {}).map(([k, v]) => (k === 'is' ? plain(v) : `${spaced(k)} ${plain(v)}`));
    out += `; the world's ${s.form} in ${s.in_s} s will be refused: its ${spaced(s.field)} will be ${plain(s.found)} then, and must be ${want.join(' and ')}`;
  }
  return out ? { said: out, wait } : null;
}

/** The client's own move refusals (replica's `move_check`, and the client's own), by reason. */
const MOVES = {
  'move.no-target': 'the copy holds no such thing to move to; next: look, then name a thing it shows',
  'move.unknown-gait': 'that gait is not one a body moves at; next: walk with no gait named',
  'not-seated': 'you are not seated, so there is nothing to rise from',
  'boarding-frame-away': 'what you ride is away from its stop; next: wait until it is back at its stop, then rise',
  'resource-held': 'another Soul\'s act holds it; next: wait until it is free, then send it again',
  'place-already-held': 'you have a place already (`look` says where); next: rise, then send it again',
};

/** Whether an act of kind entry `entry` makes its link `link` (`needs::makes_link`). */
const makesLink = (entry, link) => Object.values(entry.forms ?? {}).some((f) => f?.starts === 'act'
  && Array.isArray(f.effects) && f.effects.some((e) => e?.change === 'link' && e.link === link));

/** The words of an unmet need (`needs::words`), before the kind's own words and the next step. */
function needWords(v, at, a, d) {
  const reason = String(v.reason ?? 'refused'), need = at.need && typeof at.need === 'object' ? at.need : null;
  const get = (k) => d?.[k], ofNeed = (k) => (typeof need?.[k] === 'string' ? need[k] : undefined);
  const byActor = ofNeed('end') === 'actor', link = text(get('link'));
  switch (reason) {
    case 'field_differs': {
      if (get('fields') !== undefined) {
        const names = listed((Array.isArray(get('fields')) ? get('fields') : []).map((f) => spaced(said(f)))), want = wanted(get('wanted'));
        return Array.isArray(get('found')) ? `its ${names} are each ${get('found').length ? said(get('found')[0]) : ''}; at least one must ${want}`
          : `its ${names} together ${get('after_moves') !== undefined ? 'would be' : 'are'} ${text(get('found'))}; they must ${want}`;
      }
      const l = ofNeed('link'), n = get('node');
      const [whose, it] = l ? [`its ${spaced(l)}'s`, `its ${spaced(l)}`] : n !== undefined ? [`${said(n)}'s`, said(n)] : ['its', 'it'];
      const field = spaced(text(get('field'))), w = get('wanted'), already = get('already') === true;
      // soulsimulation/soulsimulation#8122: a yes or no the copy keeps as 1 or 0 is said as one, as the world says it
      // ("it is lit; it must not be"), never "its lit is 1; it must be no"
      const yesNo = [w?.is, w?.not].some((x) => typeof x === 'boolean'), found = yesNo && (get('found') === 0 || get('found') === 1) ? get('found') === 1 : get('found');
      if (already && typeof found === 'boolean') return `${it} is already ${found ? '' : 'not '}${field}; nothing needs doing`;
      if (already && (found === null || found === undefined)) return `${whose} ${field} is already empty; nothing needs doing`;
      if (already) return `${whose} ${field} is already ${said(found)}; nothing needs doing`;
      if (typeof found === 'boolean') {
        const want = w && 'is' in w ? w.is === true : w && 'not' in w ? w.not !== true : !found;
        return `${it} is ${found ? '' : 'not '}${field}; it must ${want ? '' : 'not '}be`;
      }
      return `${whose} ${field} is ${found === undefined ? 'unset' : said(found)}; it must ${wanted(w)}`;
    }
    case 'bad_input':
      return text(get('what')) === 'argument_missing' ? `it needs its ${text(get('arg'))} argument` : `the form's need cannot be decided here: ${spaced(text(get('what')))}`;
    case 'not_linked':
      if (ofNeed('need') === 'state') {
        // soulsimulation/soulsimulation#9990: where no act of the thing makes that link, the asker can do nothing about it
        if (at.entry && !makesLink(at.entry, link)) at.way.step = 'choose another act';
        return `it has no ${link} in sight to read its ${spaced(ofNeed('field') ?? 'state')} from`;
      }
      return byActor ? `you are not its ${link}` : `it has no ${link} yet`;
    case 'already_linked': {
      if (get('most_per') !== undefined) return `you are already its ${link} on ${text(get('most_per'))} of these here: ${text(get('on'))}`;
      if (byActor) return `you are already its ${link}`;
      const ends = a.ends(at.this, 'links', link);
      if (!ends.length) return `its ${link} place is taken`;
      return a.isAmong(ends) ? `you are already its ${link}` : `its ${link} place is taken by ${ends.map(said).join(', ')}`;
    }
    case 'slot_taken': {
      const n = get('node'), whose = n !== undefined && !a.isThis(n) ? `${said(n)}'s` : 'its';
      return at.ownSlot ? `you are already in ${whose} ${text(get('slot'))}` : `${whose} ${text(get('slot'))} is taken`;
    }
    case 'not_held': {
      const what = get('thing') !== undefined ? said(get('thing')) : 'it';
      return at.holder ? `${what} is not in your hand: ${said(at.holder)} holds it` : `${what} is not in your hand`;
    }
    case 'not_holding_kind': return `you hold no ${text(get('kind'))}`;
    case 'in_hand': return `it is in the hand of ${text(get('node'))}`;
    case 'no_free_hand': {
      const what = get('thing') !== undefined ? said(get('thing')) : 'it';
      const takes = Number.isInteger(get('hands')) && get('hands') !== 1 ? `${get('hands')} free hands` : 'a free hand';
      const hands = a.hands();
      return `${what} takes ${takes}; you have ${hands && hands[0] > 0 ? hands[0] : 'none'}`;
    }
    case 'hand_not_empty': return 'your hands must be empty';
    // soulsimulation/soulsimulation#8531: an amount the act moves: what the thing has, or has room for, what the act
    // asks, and the way on (the next step): the act that refills or empties it, else another thing like it
    case 'not_enough':
    case 'no_room': {
      const n = get('node');
      if (n === undefined) { const s = d !== undefined && d !== null ? said(d) : ''; return s ? `${spaced(reason)}: ${s}` : v.need === undefined || v.need === null ? `the form: ${spaced(reason)}` : spaced(reason); }
      const whose = a.isThis(n) ? 'its' : `${said(n)}'s`, field = text(get('field')), up = reason === 'not_enough';
      // the act that moves it: of this thing or of that one, else of another kind that takes such a thing; with none,
      // another thing like it, by its own field, and that no act does only when every form was judged and none may
      const found = movesField(at, a, n, field, up) ?? movedElsewhere(at, a, n, field, up);
      let none = '';
      if (typeof found === 'string') at.way.step = found;
      else {
        const like = a.isThis(n) ? 'it' : said(n);
        at.way.step = up ? `find another like ${like} that has ${spaced(field)} left` : `find another like ${like} with room for ${spaced(field)}`;
        if (!found.open) none = `, and no act the world's kinds offer ${up ? 'refills' : 'empties'} it`;
      }
      return up ? `${whose} ${spaced(field)} is ${text(get('has'))}; the act takes ${text(get('amount'))}${none}`
        : `${whose} ${spaced(field)} has room for ${text(get('room'))}; the act puts in ${text(get('amount'))}${none}`;
    }
    default: {
      const what = spaced(reason), s = d !== undefined && d !== null ? said(d) : '';
      if (s) return `${what}: ${s}`;
      return v.need === undefined || v.need === null ? `the form: ${what}` : what;
    }
  }
}

/**
 * soulsimulation/soulsimulation#9904: whether an act refused on a link its asker has already would leave it as it is: all
 * the act does is give links (and a place) the asker has. The act R2 names there ends the link, so following it and
 * asking again comes back to the start (`close` for one who sees into an open chest). Not where the act does anything
 * more, nor where the kind's own words name that step (a table's "to start afresh, leave, then sit in")
 * (`Asked::stays_as_it_is`).
 */
function staysAsItIs(v, at, a) {
  const effects = at.entry?.forms?.[at.form]?.effects, step = v?.fix?.form;
  if (v?.reason !== 'already_linked' || !Array.isArray(effects) || typeof step !== 'string') return false;
  const has = (e) => e.from === 'actor' && typeof e.link === 'string' && a.isAmong(a.ends(at.this, 'links', e.link));
  const noMore = (e) => (e?.change === 'link' ? has(e) : e?.change === 'unlink' || (e?.change === 'reparent' && e.what === 'actor'));
  const own = typeof v.says === 'string' ? at.entry.text?.[v.says] : undefined;
  if (typeof own === 'string' && own.split(/[^\p{L}\p{N}_]+/u).includes(step)) return false;
  return effects.some((e) => e?.change === 'link') && effects.every(noMore);
}

/** A local `no` verdict in words: what is wrong, the kind's own words in quotes, then the next step (`needs::words`). */
export function refusalWords(v, at = {}) {
  const { said, next: step } = refusalParts(v, at);
  return step === undefined ? said : `${said}; next: ${step}`;
}
const split = (words) => { const cut = words.lastIndexOf('; next: '); return cut < 0 ? { said: words } : { said: words.slice(0, cut), next: words.slice(cut + 8) }; };

/** The same as `{said, next?}`: the step as it was worked out, never read back out of the words. */
export function refusalParts(v, at = {}) {
  const reason = String(v?.reason ?? 'refused');
  if (typeof v?.detail === 'string' && v.detail) return split(v.detail);
  if (MOVES[reason] && (v.detail === undefined || v.detail === null)) return split(MOVES[reason]);
  const d = v?.detail ?? undefined, a = asked(at);
  const ownSlot = reason === 'slot_taken' && a.isAmong(a.ends(d?.node, 'slots', text(d?.slot)));
  const way = { step: null };
  let out = needWords(v, { ...at, ownSlot, way }, a, d);
  // The kind's own words for the need (its `says`, from the entry's `text`); not said of a link that ends nowhere.
  const need = at.need && typeof at.need === 'object' ? at.need : null;
  if (typeof v?.says === 'string' && !(reason === 'not_linked' && need?.need === 'state')) {
    const t = at.entry?.text?.[v.says];
    out += `: ${saidWords(typeof t === 'string' ? t : v.says)}`;
  }
  let step = (ownSlot ? null : way.step ?? (staysAsItIs(v, at, a) ? 'choose another act' : next(v?.fix, at, a))) || undefined;
  // #8532: no form of any kind held sets it, so it stays so: the act cannot be done on this thing
  if (!step && v?.final === true) { out += '; nothing any act does makes it so: it cannot be done on this one'; step = 'use another one'; }
  // The world's own change after the words (`with_wait`): one `next:`, last, the fix's step and then the wait.
  const when = reason === 'field_differs' ? changesSaid(text(d?.field) || 'state', d?.changes) : null;
  if (when) { out += when.said; if (when.wait) step = step ? `${step}, or ${when.wait}` : when.wait; }
  return step ? { said: out, next: step } : { said: out };
}

/**
 * A local `no` as the client answers with it: `detail` in words (those `judge` worked out with the kind and the copy,
 * else from the verdict alone), the verdict's own detail kept as `facts`.
 */
export function worded(v, at = {}) {
  if (v?.verdict !== 'no' && v?.can !== 'no') return v;
  const { detail, words, ...rest } = v;
  return { ...rest, detail: typeof words === 'string' ? words : refusalWords(v, at), ...(detail && typeof detail === 'object' ? { facts: detail } : {}) };
}

/** The acts a local check dropped, each by its form in its words: "fresh on l1: its mark is 1; it must be 0". */
export function stoppedWords(dropped) {
  const one = (d) => `${String(d.form ?? d.verb ?? 'act').replace(/^.*:/, '')}${d.this ? ` on ${d.this}` : ''}: ${typeof d.detail === 'string' && d.detail ? d.detail : refusalWords(d)}`;
  return `not sent: ${(dropped ?? []).map(one).join('; and ')}`.slice(0, 300);
}
