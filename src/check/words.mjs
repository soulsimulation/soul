// A local refusal in words (soulsimulation/soulsimulation#8435). The client's own check refuses before anything is sent,
// with R2's verdict, whose `detail` is R2's object; the world says the same refusal in words (worldd `needs::words`).
// Every refusal the client makes locally is said the same way: what is wrong, then the next step (`; next: ...`). The
// verdict's machine fields stay, as `facts`, for what reads them (a wait's `met_in_s`).

/** A value of a detail as words: text bare, a list by commas, a timed field by its value (worldd `needs::said`). */
function said(v) {
  if (v === null || v === undefined) return 'nothing';
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v !== 'object') return String(v);
  if (Array.isArray(v)) return v.length ? v.map(said).join(', ') : 'none';
  if ('value' in v && 'per_s' in v) return said(v.value);
  return Object.entries(v).map(([k, x]) => `${spaced(k)} ${said(x)}`).join(', ');
}

const spaced = (s) => String(s).replace(/_/g, ' ');

/** Several names as words: "back left, back right and front left". */
function listed(names) {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** What a field is wanted to be (`is`, `not`, `at_least`, `at_most`): "be silent", "be at least 101". */
function wanted(w) {
  const parts = Object.entries(w ?? {}).map(([k, v]) => ({ is: `be ${said(v)}`, not: `not be ${said(v)}`, at_least: `be at least ${said(v)}`, at_most: `be at most ${said(v)}` })[k] ?? `${spaced(k)} ${said(v)}`);
  return parts.length ? parts.join(' and ') : 'be otherwise';
}

/** R2's fix as the next step: the form, with the arguments it names or needs (worldd `Asked::next`). */
function next(fix, args) {
  if (!fix || typeof fix !== 'object') return null;
  if (typeof fix.form === 'string') {
    const other = Object.entries(fix.args ?? {}).filter(([k, v]) => JSON.stringify(args?.[k]) !== JSON.stringify(v)).map(([k, v]) => `${k} ${said(v)}`);
    if (other.length) return `${fix.form} with ${listed(other)}`;
    const takes = (fix.takes ?? []).filter((t) => typeof t === 'string').map(spaced);
    return takes.length ? `${fix.form} (give its ${takes.join(' and ')})` : fix.form;
  }
  if (typeof fix.step !== 'string') return null;
  if (fix.step === 'put') return 'put down what you hold';
  if (fix.step === 'take') return `pick_up ${said(fix.thing ?? fix.kind ?? 'it')}`;
  if (fix.step === 'walk_to') return `walk to ${said(fix.point ?? fix.thing ?? 'it')}`;
  return spaced(fix.step);
}

/** When the world itself changes the field (R2's `changes`), and the wait that meets the need (worldd `changes_said`). */
function changesSaid(field, c) {
  if (!c || typeof c !== 'object') return { said: '', wait: null };
  let out = '', wait = null;
  if (Number.isInteger(c.in_s) && 'to' in c) {
    out = `; its ${spaced(field)} becomes ${said(c.to)} in ${c.in_s} s, ${c.form ? `by the world's ${c.form}` : 'when its trip ends'}`;
    if (Number.isInteger(c.met_in_s) && c.met_in_s > c.in_s) { out += `, and as needed in ${c.met_in_s} s`; wait = `wait ${c.met_in_s} s, then ask again`; }
    else if (Number.isInteger(c.met_in_s)) wait = `wait ${c.in_s} s, then ask again`;
    else out += ', which is not as needed';
  }
  return { said: out, wait };
}

/** The client's own move refusals (replica's `move_check`, and the client's own), by reason. */
const MOVES = {
  'move.no-target': 'the copy holds no such thing to move to; next: look, then name a thing it shows',
  'move.unknown-gait': 'that gait is not one a body moves at; next: walk with no gait named',
  'not-seated': 'you are not seated, so there is nothing to rise from',
  'boarding-frame-away': 'what you ride is away from its stop; next: wait until it is back at its stop, then rise',
  'resource-held': 'another Soul\'s act holds it; next: wait until it is free, then send it again',
  'place-already-held': 'that place is held; next: send it with no place named',
};

/**
 * A local `no` verdict in words: what is wrong, then the next step. `form` is the form refused on the thing, `args`
 * the act's arguments (a fix's arguments that are already given are not said again).
 */
export function refusalWords(v, { form, args } = {}) {
  const d = v?.detail && typeof v.detail === 'object' && !Array.isArray(v.detail) ? v.detail : {};
  const reason = String(v?.reason ?? 'refused');
  if (typeof v?.detail === 'string' && v.detail) return v.detail;
  let out, wait = null;
  if (reason === 'field_differs' && Array.isArray(d.fields)) {
    const names = listed(d.fields.map((f) => spaced(f))), want = wanted(d.wanted);
    out = Array.isArray(d.found) ? `its ${names} are each ${said(d.found[0])}; at least one must ${want}` : `its ${names} together ${d.after_moves ? 'would be' : 'are'} ${said(d.found)}; they must ${want}`;
  } else if (reason === 'field_differs') {
    const field = spaced(d.field ?? 'state'), [whose, it] = d.node ? [`${said(d.node)}'s`, said(d.node)] : ['its', 'it'];
    if (d.already && typeof d.found === 'boolean') out = `${it} is already ${d.found ? '' : 'not '}${field}; nothing needs doing`;
    else if (d.already && (d.found === null || d.found === undefined)) out = `${whose} ${field} is already empty; nothing needs doing`;
    else if (d.already) out = `${whose} ${field} is already ${said(d.found)}; nothing needs doing`;
    else if (typeof d.found === 'boolean') {
      const want = d.wanted && 'is' in d.wanted ? d.wanted.is === true : d.wanted && 'not' in d.wanted ? d.wanted.not !== true : !d.found;
      out = `${it} is ${d.found ? '' : 'not '}${field}; it must ${want ? '' : 'not '}be`;
    } else out = `${whose} ${field} is ${d.found === undefined || d.found === null ? 'unset' : said(d.found)}; it must ${wanted(d.wanted)}`;
    const coming = changesSaid(d.field ?? 'state', d.changes);
    out += coming.said;
    wait = coming.wait;
  } else if (reason === 'already_linked') {
    const link = spaced(d.link ?? 'link');
    out = d.most_per !== undefined ? `you are already its ${link} on ${said(d.most_per)} of these here: ${said(d.on)}` : `its ${link} place is taken`;
  } else if (reason === 'not_linked') out = `it has no ${spaced(d.link ?? 'link')} yet`;
  else if (reason === 'slot_taken') out = `${d.node ? `${said(d.node)}'s` : 'its'} ${said(d.slot ?? 'slot')} is taken`;
  else if (reason === 'no_room') out = `there is no room in it${Object.keys(d).length ? `: ${said(d)}` : ''}`;
  else if (MOVES[reason]) return MOVES[reason];
  else out = Object.keys(d).length ? `${spaced(reason)}: ${said(d)}` : form ? `the form ${form}: ${spaced(reason.replace(/^move\./, ''))}` : spaced(reason.replace(/^move\./, '')).replace(/-/g, ' ');
  const step = next(v?.fix, args);
  if (step && wait) return `${out}; next: ${step}, or ${wait}`;
  if (step || wait) return `${out}; next: ${step ?? wait}`;
  return out;
}

/** A local `no` as the client answers with it: `detail` in words, the verdict's own detail kept as `facts`. */
export function worded(v, at = {}) {
  if (v?.verdict !== 'no' && v?.can !== 'no') return v;
  const { detail, ...rest } = v;
  return { ...rest, detail: refusalWords(v, at), ...(detail && typeof detail === 'object' ? { facts: detail } : {}) };
}

/** The acts a local check dropped, each by its form in its words: "fresh on l1: its mark is 1; it must be 0". */
export function stoppedWords(dropped) {
  const one = (d) => `${String(d.form ?? d.verb ?? 'act').replace(/^.*:/, '')}${d.this ? ` on ${d.this}` : ''}: ${typeof d.detail === 'string' && d.detail ? d.detail : refusalWords(d)}`;
  return `not sent: ${(dropped ?? []).map(one).join('; and ')}`.slice(0, 300);
}
