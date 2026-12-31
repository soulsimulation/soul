// A word with the same meaning as a command does what that command does (soulsimulation/soulsimulation#11608): `rotate`, `copy`,
// `add`, `paint`, `delete`, and `--color`, `--rotation`, `--count`, `--dry` where a verb takes another word for it. The words are
// written as the command's own at the door (`asMeant`, before said.mjs reads the places and turns in them), and the answer names
// the command. Where the same thing cannot be done, the refusal names the one command that comes nearest, not all of them.
//
// Only a plain word for it (`delete`) takes a thing away, and by `remove` itself, which asks first as it does under its own name.
// A word that may mean something else (`clean`, `reset`) takes nothing away.

import { MANY_MOST } from './many-places.mjs';
import { colourSaid, metresOf, sideOf, turnOf } from './said.mjs';
import { isLandform } from './terrain/land-said.mjs';
import { waterCommand } from './terrain/water.mjs';

const refused = (code, detail) => Object.assign(new Error(detail), { code });
const usage = (detail) => refused('usage', detail), unknown = (detail) => refused('unknown-command', detail);
const isFlag = (w) => String(w).startsWith('--'), isId = (w) => /^[0-9a-f]+-\d+$/.test(String(w));

/** Commands under another name, the same words after them. */
const SAME = {
  delete: 'remove', del: 'remove', rm: 'remove', erase: 'remove', destroy: 'remove',
  copy: 'clone', duplicate: 'clone', replicate: 'clone', paint: 'recolor', recolour: 'recolor', colour: 'recolor', color: 'recolor', tint: 'recolor',
  screenshot: 'look', shoot: 'look', picture: 'look', photo: 'look', snapshot: 'look', view: 'look', locate: 'where', terrain: 'land', people: 'who', souls: 'who',
};
const TURNS = ['rotate', 'turn', 'spin', 'switch'], NAMES = ['rename', 'name', 'title'], ADDS = ['add', 'create', 'spawn', 'new', 'insert', 'put'];
const SHOWS = ['show', 'info', 'inspect', 'get', 'details'], LISTS = ['list', 'ls'], SIZES = ['scale', 'resize', 'grow', 'shrink', 'enlarge'];
/** What is no command, with what to do instead. */
const KEPT = 'every edit is in the world as soon as it is sent, for everybody who watches; `export <file>` writes the world to a file', NOTHING_GONE = 'nothing was taken away: `remove <id>` takes one thing away, `select <filter> --remove` many';
/** What a thing does, a Soul does: a creator sets it so, and tries an edit with `check`. */
const BY_A_SOUL = 'a Soul does what a thing offers: `act <form>:<id>`, without `god`. Here `set <id> <state> <value>` puts a thing in that state, `describe <id>` shows its states and `look <id>` how it looks then; `try <form>:<id>` has a stand-in do it in a copy. Nothing was sent';
const TRIES = '`check <an edit>`, as in `check place <kind> --at x,z`, tries an edit and sends nothing; `try <act>:<id>` has what a thing offers done in a copy; `look <id>` shows how a thing looks. Nothing was sent';
const FILMS = 'a film is made without `god`: `recordings clip --ago <90s> --from <x,y,z | name> --look <x,y,z | name> --out <file.webm>`; `look` makes a still picture';
const INSTEAD = { act: BY_A_SOUL, do: BY_A_SOUL, use: BY_A_SOUL, press: BY_A_SOUL, trigger: BY_A_SOUL, try: TRIES, test: TRIES, simulate: TRIES, recordings: FILMS, film: FILMS, video: FILMS, clip: FILMS, save: KEPT, commit: KEPT, publish: KEPT, clean: NOTHING_GONE, wipe: NOTHING_GONE, empty: NOTHING_GONE, reset: 'nothing was changed: `undo` takes back the last edit, `undo --list` lists them' };
const NO_SIZE = '`select --ids <id> --size 1.5` makes a thing that stands half as large again (0.2 to 5 times its kind\'s own size), `make --name my:<name> --like <kind or id> --width <m>` makes a kind of other measures';

/** Another word for a flag, by the command that takes it. */
const TURNED = { '--rotation': '--yaw', '--rotate': '--yaw', '--angle': '--yaw' }, SPOT = { '--position': '--at', '--pos': '--at', '--location': '--at' }, MANY = { '--number': '--count', '--copies': '--count', '--times': '--count' };
const FLAGS = {
  place: { ...TURNED, ...SPOT, ...MANY, '--color': '--colour', '--label': '--title', '--spacing': '--gap' },
  move: { ...TURNED, ...SPOT }, clone: { ...TURNED, ...SPOT, ...MANY }, make: { '--color': '--colour' },
  select: { ...TURNED, '--recolour': '--recolor', '--colour': '--recolor', '--color': '--recolor', '--colours': '--colors', '--delete': '--remove', '--type': '--kind' },
  about: { '--name': '--title', '--description': '--what' }, weather: { '--type': '--kind' }, land: SPOT,
};
const DRY = ['--dry', '--dry-run', '--simulate'];
/** Commands with a `--dry` of their own. */
const OWN_DRY = ['build', 'import', 'apply-batch'];

/** How many letters apart two words are; 3 for 3 and more. */
function apart(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let row = Array.from({ length: b.length + 1 }, (_, k) => k);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let k = 1; k <= b.length; k++) next.push(Math.min(next[k - 1] + 1, row[k] + 1, row[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1)));
    row = next;
  }
  return Math.min(3, row.at(-1));
}
/** The refusal of a word that is no command: the one it is a slip of, else where they are listed. */
function noSuch(verb, verbs) {
  const near = verbs.map((v) => [apart(verb, v), v]).filter(([d, v]) => d <= (v.length > 4 ? 2 : 1)).sort(([a], [b]) => a - b)[0]?.[1];
  return unknown(`there is no command ${verb}${near ? `: \`${near}\` comes nearest` : '; `help` says what there is, by what one wants to do'}. Nothing was sent`);
}

const WAYS = { left: 90, right: -90, around: 180, round: 180, back: 180 };
/** `rotate <id>... 90 | left | north`, `turn <id> on`: the words of `move` or `set` for it. */
function turnWords(verb, rest) {
  const on = rest.findIndex((w) => /^(?:on|off)$/i.test(w)), ids = rest.filter((_, k) => k !== on);
  if (on >= 0 && ids.length === 1 && !isFlag(ids[0])) return ['set', ids[0], 'on', String(rest[on].toLowerCase() === 'on')];
  if (verb === 'switch') throw usage('set <id> on true | false switches a thing on or off');
  if (rest.includes('--yaw') || rest.includes('--facing')) return ['move', ...rest];
  const to = rest.indexOf('--to'), by = Math.max(rest.indexOf('--by'), rest.indexOf('--degrees'));
  if (to >= 0) return ['move', ...rest.slice(0, to), sideOf(rest[to + 1]) ? '--facing' : '--yaw', ...rest.slice(to + 1)];
  if (by >= 0) return ['move', ...rest.slice(0, by), '--turn', ...rest.slice(by + 1)];
  const last = String(rest.at(-1) ?? '').toLowerCase(), clock = /^(?:clockwise|cw)$/.test(last) ? -1 : /^(?:counter-?clockwise|anti-?clockwise|ccw)$/.test(last) ? 1 : 0, words = clock ? rest.slice(0, -1) : rest;
  // the turn is the last word, or the last two (`90 degrees`)
  for (const n of [2, 1]) {
    if (words.length <= n) continue;
    const said = words.slice(-n).join(' ').toLowerCase(), t = turnOf(said);
    if (sideOf(said) && !clock) return ['move', ...words.slice(0, -n), '--facing', said];
    if (!Object.hasOwn(WAYS, said) && !t) continue;
    // a number alone is degrees here: one turns a thing by 90, or by 5
    const deg = Object.hasOwn(WAYS, said) ? WAYS[said] : /^[-+.\d]+$/.test(said) ? Number(said) : t.mdeg / 1000;
    return ['move', ...words.slice(0, -n), '--turn', `${clock < 0 ? -deg : deg}deg`];
  }
  throw usage('move <id> --turn 90deg turns it by that much, move <id> --yaw 90deg to that, move <id> --facing <n|e|s|w|id> toward it');
}

/** `add ...`: the command that makes what its words name. An id is a thing that stands: only `put` moves it. */
function addWords(verb, rest, verbs) {
  const [one] = rest, has = (f) => rest.includes(f);
  if (one === undefined) throw usage('place <kind> --at x,z puts a thing there; `find <words>` names the kinds');
  if (['event', 'zone', 'scene', 'pack'].includes(one) && verbs.includes(one)) return rest;
  if (['place', 'area'].includes(one) && ['--rect', '--circle', '--area', '--around', '--room', '--here'].some(has)) return ['name-place', ...rest.slice(1)];
  if (/\.(glb|gltf|obj|fbx|blend)$/i.test(one)) return ['adopt', ...rest];
  if (has('--like')) { const named = one === 'kind' ? rest.slice(1) : rest; return ['make', ...(isFlag(named[0]) ? [] : ['--name']), ...named]; }
  if (isId(one) && verb !== 'put') throw usage(`${one} stands there already: \`${['clone', ...rest].join(' ')}\` puts one more of it, \`move ${one} --at x,z\` moves this one. Nothing was sent`);
  return [isId(one) ? 'move' : 'place', ...rest];
}

/** `list ...` and `show ...`: the command that answers it. */
function listWords(rest) {
  if (!rest.length || /^(?:things|all|places|world)$/.test(rest[0])) return ['map'];
  const as = { kinds: ['catalog', ...rest.slice(1)], souls: ['who'], edits: ['undo', '--list'] };
  return Object.hasOwn(as, rest[0]) ? as[rest[0]] : ['select', ...(isFlag(rest[0]) ? [] : ['--kind']), ...rest];
}
const showWords = (rest) => (!rest.length ? ['map'] : isId(rest[0]) ? ['describe', ...rest] : rest[0].includes(':') ? ['find', rest[0].split(':').pop().replaceAll('_', ' ')] : ['where', ...rest]);

/** `words` with its flags' other names as its command's own: `[words, what was read so]`. */
function flagWords(words) {
  const [verb, ...rest] = words, own = Object.hasOwn(FLAGS, verb) ? FLAGS[verb] : {}, said = [];
  return [[verb, ...rest.map((w) => { const as = Object.hasOwn(own, w) && !rest.includes(own[w]) ? own[w] : w; if (as !== w) said.push(`${w} as ${as}`); return as; })], said];
}

/** The most ids `remove` takes; more go by `select`, which counts them first. */
const MANY_AT_ONCE = 20;
/** `recolor <id>... <colour> [--part p]` with the colour as `#rrggbb`; of several things as `select ... --recolor`. */
function recolorWords(given, flags) {
  const rest = given.filter((w) => !['--colour', '--color', '--to'].includes(w)), k = rest.indexOf('--part'), part = k < 0 ? [] : rest.splice(k, 2);
  const n = [2, 1].find((m) => rest.length > m && colourSaid(rest.slice(-m).join(' '))), c = n && colourSaid(rest.slice(-n).join(' ')), ids = n ? rest.slice(0, -n) : [];
  if (!c || ids.some(isFlag)) return ['recolor', ...given];
  if (c.said) flags.push(c.said);
  const [name, hex] = c.text.includes('=') ? c.text.split('=') : [null, c.text], of = name === null ? part : ['--part', name];
  return ids.length === 1 ? ['recolor', ids[0], hex, ...of] : ['select', '--ids', ids.join(','), '--recolor', hex, ...of];
}

/** The command `typed` is, with `rest` as its words. */
function commandOf(verb, rest, verbs) {
  // `try place bench`: an edit is tried by `check`, what a thing offers by `try` itself (soulsimulation/soulsimulation#11555)
  if (verb === 'try' && verbs.includes(rest[0])) throw unknown(`try is for what a thing offers: ${TRIES}`);
  if (verbs.includes(verb)) return [verb, ...rest];
  if (Object.hasOwn(SAME, verb)) return [SAME[verb], ...rest];
  if (TURNS.includes(verb)) return turnWords(verb, rest);
  if (ADDS.includes(verb)) return addWords(verb, rest, verbs);
  if (LISTS.includes(verb)) return listWords(rest);
  if (SHOWS.includes(verb)) return showWords(rest);
  if (NAMES.includes(verb)) {
    const name = rest.slice(1).filter((w) => !['--title', '--name', '--to', 'to'].includes(w));
    if (name.length < 1 || name.some(isFlag)) throw usage("about <id> --title '<name>' names a thing; name-place '<name>' --circle x,z,r names a place");
    return ['about', rest[0], '--title', name.join(' ')];
  }
  if (SIZES.includes(verb)) {
    // a number alone is the world's size, by a word that can only mean more; a world never gets smaller
    const alone = rest.length === 1 && /^\d+(?:\.\d+)?\s*m?$/.test(rest[0]);
    if (alone && ['grow', 'enlarge'].includes(verb)) return ['expand', rest[0].replace(/\s*m$/, '')];
    // `resize <id> 1.5`, `scale <id> twice as big`
    if (['scale', 'resize'].includes(verb) && rest.length > 1 && isId(rest[0]) && !rest.some((w) => /^-/.test(w) && w !== '--to' && w !== '--by')) return ['select', '--ids', rest[0], '--size', rest.slice(1).filter((w) => !['--to', '--by', 'to', 'by'].includes(w)).join(' ')];
    throw unknown(alone ? `there is no command ${verb}: \`expand <metres>\` makes the world wider, and nothing makes it smaller; ${NO_SIZE}. Nothing was sent` : NO_SIZE);
  }
  // `dig --at 3,4`, `pond --at 3,4`: a shape of the land; `raise <id> 1`: a thing goes up
  if (['raise', 'lift', 'lower'].includes(verb) && isId(rest[0])) {
    const by = rest.slice(1).filter((w) => !['--by', '--up', '--height'].includes(w)), up = by.length === 1 && /^-?\d+(?:\.\d+)?\s*m?$/.test(by[0]) ? Number(by[0].replace(/\s*m$/, '')) : NaN;
    if (Number.isNaN(up)) throw usage(`move ${rest[0]} --up <metres> lifts a thing, a negative number lowers it`);
    return ['move', rest[0], '--up', String(verb === 'lower' ? -up : up)];
  }
  if (isLandform(verb)) return ['land', verb, ...rest];
  throw Object.hasOwn(INSTEAD, verb) ? unknown(`there is no command ${verb}: ${INSTEAD[verb]}`) : noSuch(verb, verbs);
}

/**
 * A command's words as the command's own: `{ words, said }`, `said` what they were read as where that is another command or another
 * flag, or null. Throws a refusal for what is no command. `verbs`: the commands there are.
 */
export function asMeant(given, verbs) {
  const args = [...given], lead = [];
  for (const f of ['--creator', '--claim']) { const k = args.indexOf(f); if (k >= 0 && args[k + 1] !== undefined) lead.push(...args.splice(k, 2)); }
  if (!args.length) return { words: lead, said: null };
  let check = args[0] === 'check' && args.length > 1;
  if (check) args.shift();
  const typed = String(args[0]), verb = verbs.includes(typed) ? typed : typed.toLowerCase().replaceAll('_', '-');
  // `--dry` is a check: nothing is sent
  if (!OWN_DRY.includes(verb)) for (const f of DRY) { const k = args.indexOf(f); if (k > 0) { args.splice(k, 1); check = true; } }
  const meant = commandOf(verb, args.slice(1), verbs), as = meant[0] === verb ? [] : [`${verb} as \`${meant.map((w) => (/^[\w:,.#@/-]+$/.test(w) ? w : `'${w}'`)).join(' ')}\``];
  let [words, flags] = flagWords(meant);
  if (words[0] === 'remove') {
    const forced = words.filter((w) => ['--force', '-f', '-rf', '--yes'].includes(w));
    words = words.filter((w) => !forced.includes(w));
    if (forced.length) flags.push(`${forced[0]} says nothing here: what is a Soul's own goes only with --owned`);
    // many at once, asked about as `select` asks
    if (words.some((w) => ['--kind', '--name', '--ids', '--near', '--area', '--in'].includes(w))) { words = ['select', ...words.slice(1), '--remove']; flags.push('that as `select ... --remove`'); }
  }
  if (words[0] === 'select' && words.length > 1 && !isFlag(words[1]) && !words.includes('--kind')) {
    if (words.includes('--remove')) throw usage(`select --kind ${words[1]} --remove takes away every one of that kind, select --name '${words[1]}' --remove those of that name. Nothing changed`);
    words = ['select', '--kind', ...words.slice(1)];
    flags.push(`${words[2]} as --kind ${words[2]}`);
  }
  if (words[0] === 'remove' && words.length > MANY_AT_ONCE + 1 && !words.slice(1).some(isFlag)) words = ['select', '--ids', words.slice(1).join(','), '--remove'];
  // a spot is no thing: what is there is `where`'s to say
  if (words[0] === 'describe' && words.length === 2 && /^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/.test(words[1])) { words = ['where', words[1]]; flags.push('that spot as `where`'); }
  if (words[0] === 'recolor') words = recolorWords(words.slice(1), flags);
  // when a place is open is `hours`' to set (soulsimulation/soulsimulation#11610)
  if (words[0] === 'about' && ['--open', '--hours', '--closed'].some((w) => words.includes(w))) {
    if (words.some((w) => ['--title', '--alias', '--use', '--what', '--set', '--clear'].includes(w))) throw usage(`two commands: \`hours ${isFlag(words[1]) ? '<id>' : words[1]} --open 09:00-17:00\` sets when it is open, \`about\` the rest. Nothing was sent`);
    words = ['hours', ...words.slice(1).map((w) => (w === '--hours' ? '--open' : w))];
    flags.push('that as `hours`');
  }
  // the creator's own name for itself, and the way round that a person says it
  if (words[0] === 'own') words = words.filter((w) => w !== '--to').map((w, k) => { if (k !== 2 || w !== 'me') return w; flags.push('me as god, the creator'); return 'god'; });
  // `set <id> on=true`, `set <id> --state on=true`, `set <id> --on true`
  if (words[0] === 'set' && words.length > 2) {
    const [, id, ...more] = words, [first, ...value] = more[0] === '--state' ? more.slice(1) : [more[0].replace(/^--/, ''), ...more.slice(1)];
    words = value.length || !/^[a-z][\w-]*=/.test(first ?? '') ? ['set', id, ...(first === undefined ? [] : [first]), ...value] : ['set', id, first.slice(0, first.indexOf('=')), first.slice(first.indexOf('=') + 1)];
  }
  // `--move 1,2` is `--by 1,2`; with `--by` it says nothing more
  if (words[0] === 'select' && words.includes('--move')) words = words.includes('--by') ? words.filter((w) => w !== '--move') : words.map((w) => (w === '--move' ? '--by' : w));
  if (['place', 'clone', 'move', 'select'].includes(words[0]) && words.includes('--scale')) throw usage(NO_SIZE);
  // one number is a size for the land and its waters; of a thing it is as tall as a tree or as wide as a floor, and nobody can say which
  if (words[0] === 'place' && words.includes('--size') && waterCommand(words.find((w, k) => k > 0 && !isFlag(w) && (k === 1 || !isFlag(words[k - 1])))) === null) {
    const value = words.slice(words.indexOf('--size') + 1), end = value.findIndex(isFlag);
    if (metresOf((end < 0 ? value : value.slice(0, end)).join(' ')) !== null) throw usage(`${NO_SIZE}. What is laid over an area, a dance floor, takes both its sides: --size <w>x<d>. Nothing was sent`);
  }
  const said = [...as, ...flags];
  return { words: [...lead, ...(check ? ['check'] : []), ...words], said: said.length ? said.join('; ') : null };
}

/**
 * `place <kind> --count n` that names no path to stand along: so many spread round the spot, or over the area, as `--scatter` does
 * it, each clear of the others: `{ words, said }`. The words are plain already (said.mjs).
 */
export function countMeant(given) {
  const lead = [];
  let rest = [...given];
  while (['--creator', '--claim', 'check'].includes(rest[0])) lead.push(...rest.splice(0, rest[0] === 'check' ? 1 : 2));
  const k = rest.indexOf('--count'), has = (f) => rest.includes(f), none = { words: given, said: null };
  if (rest[0] !== 'place' || k < 0 || ['--along', '--scatter', '--each', '--row', '--grid', '--path', '--between', '--against', '--on'].some(has)) return none;
  const n = rest[k + 1];
  if (!/^\d+$/.test(String(n)) || Number(n) < 1) throw usage(`--count is how many, a whole number, not ${n}`);
  rest = rest.filter((_, i) => i !== k && i !== k + 1);
  if (Number(n) > MANY_MOST) throw usage(`--count ${n}: ${MANY_MOST} is the most in one edit; the same again puts more. Nothing was sent`);
  if (Number(n) === 1) return { words: [...lead, ...rest], said: null };
  if (['--in', '--inside', '--area', '--rect', '--circle'].some(has) && !has('--at') && !has('--near') && !has('--beside')) return { words: [...lead, ...rest.map((w) => (w === '--inside' ? '--in' : w)), '--scatter', n], said: `--count ${n} as --scatter ${n}` };
  const flag = ['--at', '--near', '--beside'].find(has);
  if (!flag || has('--in')) return none;
  const far = rest.indexOf('--dist'), radius = far >= 0 ? rest[far + 1] : String(Math.ceil(2 * Math.sqrt(Number(n))) + 1), where = String(rest[rest.indexOf(flag) + 1]).split(',');
  // x,y,z: they stand on the ground
  const to = where.length === 3 ? `${where[0]},${where[2]}` : where.join(',');
  rest = rest.filter((w, i) => ![flag, '--dist'].includes(w) && ![flag, '--dist'].includes(rest[i - 1]));
  return { words: [...lead, ...rest, '--scatter', n, '--near', to, '--radius', radius], said: `--count ${n} as --scatter ${n}: spread within ${radius} m of it, each clear of the others; --row ${n} --gap <m> stands them in a line` };
}
