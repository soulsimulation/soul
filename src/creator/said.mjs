// The one reader of how a creator's agent writes a place, a turn, a side, a length or an hour (soulsimulation/soulsimulation#11607).
// `(3, 4)`, `3 4`, `3m,4m`, `x=3 z=4`; `90`, `90deg`; `North`; `2h`; `8pm`: each verb read its own one form and refused the
// others, though what was meant was clear. So the WORDS of a command are written in that one form at the door
// (`saidPlainly`, the first thing `requestOf` does), and every verb, and every line of a batch, has all of them. A word
// that is in its one form stays as it is, letter for letter, and one that is none of these (a name, an id) is left alone.

const NUMBER = '[-+]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)', UNIT = '(?:\\s*(?:m|metres?|meters?))?';
const ONE = new RegExp(`^(?:([xyz])\\s*[=:]\\s*)?(${NUMBER})${UNIT}$`, 'i');
const plain = (n) => n.replace(/^\+/, '').replace(/\.$/, '').replace(/^(-?)\./, '$10.');
/** `text` without the brackets round the whole of it. */
const bare = (text) => { let t = String(text ?? '').trim(); while (/^\([^()]*\)$|^\[[^[\]]*\]$|^\{[^{}]*\}$/.test(t)) t = t.slice(1, -1).trim(); return t; };
/** The numbers `text` is, as written, each `{ n, of: 'x' | 'y' | 'z' | undefined }`; null where anything else is in it. */
function numbersIn(text) {
  // "3 m" is one number, "3 4" two
  const parts = bare(text).replace(/(\d)\s+(?=(?:m|metres?|meters?)\b)/gi, '$1').replace(/([xyz])\s*([=:])\s*/gi, '$1$2').split(/\s*[,;]\s*|\s+/).filter(Boolean);
  const out = parts.map((p) => { const m = ONE.exec(p); return m && { n: plain(m[2]), of: m[1]?.toLowerCase() }; });
  return out.length && out.every(Boolean) ? out : null;
}

/** A point in metres, `{ x, z }`, with `y` where a height was written; null for anything else. */
export function pointOf(text) {
  const p = numbersIn(text);
  if (!p || p.length < 2 || p.length > 3) return null;
  const by = p.every((v) => v.of) ? Object.fromEntries(p.map((v) => [v.of, v.n])) : p.some((v) => v.of) ? {} : p.length === 2 ? { x: p[0].n, z: p[1].n } : { x: p[0].n, y: p[1].n, z: p[2].n };
  if (by.x === undefined || by.z === undefined || Object.keys(by).length !== p.length) return null;
  return Object.fromEntries(['x', 'y', 'z'].filter((k) => by[k] !== undefined).map((k) => [k, Number(by[k])]));
}
/** `text` as `x,z` or `x,y,z`, its numbers as they were written; null where it is no point. */
const pointSaid = (text) => {
  if (!pointOf(text)) return null;
  const p = numbersIn(text);
  return (p[0].of ? [...p].sort((a, b) => (a.of < b.of ? -1 : 1)) : p).map((v) => v.n).join(',');
};
/** `text` as `n` numbers with commas between them; null for anything else. */
const listSaid = (text, n) => { const p = numbersIn(text); return p?.length === n && !p.some((v) => v.of) ? p.map((v) => v.n).join(',') : null; };

/** What a length may be written in beside metres, in metres. */
const OTHER = { mm: 0.001, cm: 0.01, km: 1000, ft: 0.3048, foot: 0.3048, feet: 0.3048 };
/** Metres: `3`, `3m`, `3 metres`, `180cm`, `6 ft`. A number, or null. */
export function metresOf(text) {
  const p = numbersIn(text), o = p ? null : new RegExp(`^(${NUMBER})\\s*(mm|cm|km|ft|foot|feet)$`, 'i').exec(bare(text));
  return p?.length === 1 && !p[0].of ? Number(p[0].n) : o ? Math.round(Number(o[1]) * OTHER[o[2].toLowerCase()] * 1e6) / 1e6 : null;
}

/** A whole turn in radians, with room for one written to two places. */
const TURN = 2 * Math.PI + 0.01;
/** A turn: `{ mdeg, rad }`, with `said` where a number alone was read as degrees: more than a whole turn is no radians. */
export function turnOf(text) {
  const m = new RegExp(`^(${NUMBER})\\s*(°|deg|degs|degrees?|rad|rads|radians?)?$`, 'i').exec(bare(text));
  if (!m) return null;
  const n = Number(m[1]), rad = /^r/i.test(m[2] ?? ''), deg = m[2] ? !rad : Math.abs(n) > TURN;
  const degrees = deg ? n % 360 : (n * 180) / Math.PI;
  return { mdeg: Math.round(degrees * 1000), rad: deg ? (degrees * Math.PI) / 180 : n, ...(deg && !m[2] ? { said: `${m[1]} read as degrees: more than a whole turn is no radians` } : {}) };
}

const SIDES = { north: 'n', east: 'e', south: 's', west: 'w', northeast: 'ne', southeast: 'se', southwest: 'sw', northwest: 'nw' };
/** A side of the compass, `n` to `nw`: `North`, `NE`, `north-east`; null for anything else. */
export function sideOf(text) {
  const t = String(text ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '').replace(/wards?$/, '');
  return Object.values(SIDES).includes(t) ? t : Object.hasOwn(SIDES, t) ? SIDES[t] : null;
}

/** The turn that looks to each side, radians: +z, the way a thing faces unturned, is south. */
const TOWARD = { s: 0, se: Math.PI / 4, e: Math.PI / 2, ne: (3 * Math.PI) / 4, n: Math.PI, nw: (-3 * Math.PI) / 4, w: -Math.PI / 2, sw: -Math.PI / 4 };

/** Plain names of colours, as paint and cloth have them, not as a screen's. */
const COLOURS = {
  red: 'c0392b', orange: 'e07b28', yellow: 'e8c547', green: '4a8f4a', blue: '2f6fb5', purple: '7d4fa0', violet: '7d4fa0', pink: 'e79ab5', brown: '7a4f2e', black: '1f1f1f', white: 'f5f3ee',
  grey: '8a8a8a', gray: '8a8a8a', beige: 'd9c7a3', cream: 'f1e6c8', tan: 'c9a678', navy: '1f3557', teal: '2a8c8c', turquoise: '3fb6b2', cyan: '35b5cf', gold: 'd4a63a', silver: 'c0c4c8', maroon: '6e2430',
  olive: '7a7a3a', lilac: 'b79ad1', magenta: 'c2338f', lime: 'a4cc3c', coral: 'ef7b63', terracotta: 'c4633f', ochre: 'c98a2b', mint: '9fd8bd', charcoal: '36393d',
};
/** A colour as `#rrggbb`: `#F80`, `ff8800`, `rgb(255, 136, 0)`, `red`, `dark green`; null for anything else. */
export function colourOf(text) {
  const t = String(text ?? '').trim().toLowerCase(), hex = /^#?([0-9a-f]{6})$/.exec(t) ?? /^#([0-9a-f]{3})$/.exec(t), rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(t);
  if (hex) return `#${hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1]}`;
  if (rgb) return rgb.slice(1).every((n) => Number(n) < 256) ? `#${rgb.slice(1).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}` : null;
  const [, tone, name] = /^(?:(light|pale|dark|deep)[\s_-]*)?([a-z]+)$/.exec(t) ?? [];
  if (!Object.hasOwn(COLOURS, name ?? '')) return null;
  const to = /^(?:light|pale)$/.test(tone ?? '') ? 255 : 0;
  return `#${COLOURS[name].match(/../g).map((c) => { const n = parseInt(c, 16); return Math.round(tone === undefined ? n : n + (to - n) * 0.45).toString(16).padStart(2, '0'); }).join('')}`;
}
/** `red`, `seat=red` as `#c0392b`, `seat=#c0392b`: `{ text, said? }`; null for what is no colour. A hex colour stays as it is written. */
export function colourSaid(text) {
  const [, part = '', c] = /^([\w-]+=)?([^=]+)$/.exec(String(text)) ?? [], v = c === undefined ? null : colourOf(c);
  return v && { text: part + (/^#?[0-9a-f]{6}$/i.test(c) ? c : v), ...(/^[a-z]/i.test(c) && !/^(?:rgb\(|[0-9a-f]{6}$)/i.test(c) ? { said: `${c} as ${v}` } : {}) };
}

/** A colour in a kit or a record, as `#rrggbb`, where only one can be meant: a word or a hex (`colourOf`), a list of one, three numbers 0 to
 *  255, or three from 0 to 1 with a fraction among them; null for anything else (soulsimulation/soulsimulation#12101). */
export function colourMeant(v) {
  if (typeof v === 'string') return /^#[0-9a-f]{6}$/i.test(v) ? v : colourOf(v);
  if (!Array.isArray(v)) return null;
  if (v.length === 1) return typeof v[0] === 'string' ? colourMeant(v[0]) : null;
  if (v.length !== 3 || !v.every((n) => Number.isFinite(n) && n >= 0)) return null;
  const of = v.every(Number.isInteger) && v.some((n) => n > 1) && v.every((n) => n <= 255) ? 1 : v.every((n) => n <= 1) && !v.every(Number.isInteger) ? 255 : 0;
  return of ? `#${v.map((n) => Math.round(n * of).toString(16).padStart(2, '0')).join('')}` : null;
}

/** Minutes: `90`, `90min`, `2h`, `1h30`, `1.5 hours`, `2 days`; null for anything else. */
export function minutesOf(text) {
  const t = String(text ?? '').trim().toLowerCase(), both = /^(\d+)\s*h(?:ours?)?\s*(\d{1,2})\s*(?:m|min|minutes?)?$/.exec(t);
  if (both) return Number(both[1]) * 60 + Number(both[2]);
  const m = /^(\d+(?:\.\d+)?)\s*(m|mins?|minutes?|h|hrs?|hours?|d|days?)?$/.exec(t);
  return m ? Math.round(Number(m[1]) * ({ h: 60, d: 1440 }[m[2]?.[0]] ?? 1) * 1000) / 1000 : null;
}

const two = (n) => String(n).padStart(2, '0');
/** An hour of the day as `HH:MM`: `7:15`, `8pm`, `2:30 pm`, `14h30`, `noon`; with `alone` a number too (`14`, `1430`). Null else. */
export function hourOf(text, { alone = false } = {}) {
  const t = String(text ?? '').trim().toLowerCase().replace(/\s*o'?\s?clock$/, ':00');
  if (t === 'noon' || t === 'midday') return '12:00';
  if (t === 'midnight') return '00:00';
  const m = /^(\d{1,2})(?:[:.h](\d{2})(?::00)?|h)?\s*(am|pm|a\.m\.|p\.m\.)?$/.exec(t) ?? (alone ? /^(\d{2})(\d{2})$/.exec(t) : null);
  if (!m || (m[2] === undefined && !m[3] && !/h$/.test(t) && !alone)) return null;
  let h = Number(m[1]);
  if (m[3]) { if (h < 1 || h > 12) return null; h = (h % 12) + (m[3][0] === 'p' ? 12 : 0); }
  return h < 24 && Number(m[2] ?? 0) < 60 ? `${two(h)}:${m[2] ?? '00'}` : null;
}
/** Opening hours as `HH:MM-HH:MM`, with the days as they were: `9-17`, `9am-5pm@mon-fri`; null where the end is not later
 *  and nothing says that it is the next day's (`9-5`). */
function openSaid(text) {
  const [span, ...days] = String(text).split('@'), ends = span.split(/\s*(?:-|–|\bto\b|\buntil\b)\s*/);
  if (ends.length !== 2) return null;
  const [from, to] = ends.map((e) => (e.trim() === '24:00' ? '24:00' : hourOf(e, { alone: true }))), said = (e) => /[:.hap]/i.test(e);
  if (!from || !to || (to <= from && !ends.every(said))) return null;
  return `${from}-${to}${days.length ? `@${days.join('@').replace(/\s+/g, '')}` : ''}`;
}

/** Points in a line as JSON: `0,0 10,0 10,8`, `(0,0),(10,0)`, `0,0;10,0`, `0,0 -> 10,0`; null for what is JSON already, or is none. */
function pathSaid(text) {
  const t = String(text).trim();
  try { if (typeof JSON.parse(t) === 'object') return null; } catch { /* not JSON: read below */ }
  const pairs = t.split(/\s*(?:->|→|;|\)\s*,?\s*(?=\()|\]\s*,?\s*(?=\[))\s*|\s+(?=[-+(\[]?\s*[\d.]+\s*m?\s*,)/i).map((p) => pointOf(p.replace(/^[([]+|[)\]]+$/g, '').replace(/,\s*$/, '')));
  return pairs.length >= 2 && pairs.every(Boolean) ? JSON.stringify(pairs.map((p) => [p.x, p.z])) : null;
}

/** `select --size`: how many times as large (soulsimulation/soulsimulation#11544): `twice as big`, `half`, `1.5x`, `150%` as one number, `1.2 to 1.5` as `1.2..1.5`; null for what is that already, or is none. */
const TIMES = { half: 0.5, halved: 0.5, twice: 2, double: 2, doubled: 2, thrice: 3, triple: 3 };
function timesSaid(text) {
  const low = String(text).trim().toLowerCase();
  if (/\bagain$/.test(low)) return null; // `half as big again` is 1.5 to one and 0.5 to another
  const small = /^(\S+(?:\s+times)?)\s+as\s+(?:small|short|tiny|little)\b/.exec(low), times = small && Number(timesSaid(small[1]) ?? small[1]);
  if (small) return times > 1 ? String(Math.round(1000 / times) / 1000) : null;
  if (/\sas\s+(?:small|short|tiny|little)\b/.test(low)) return null;
  const t = low.replace(/\s+(?:as|the|its|of)\s.*$/, '').replace(/\s*times\b/, 'x').trim();
  if (Object.hasOwn(TIMES, t)) return String(TIMES[t]);
  const by = /^(\d*\.?\d+)\s*(x|%)\s*(?:(bigger|larger|taller|more)|smaller|shorter|less)$/.exec(t), round = (v) => String(Math.round(v * 1000) / 1000);
  // `50% bigger` is 1.5 times as large, `3 times bigger` said for 3
  if (by) return by[2] === '%' ? round(1 + (by[3] ? 1 : -1) * Number(by[1]) / 100) : round(by[3] ? Number(by[1]) : 1 / Number(by[1]));
  const m = /^(\d*\.?\d+)\s*(x|%)?(?:\s*(?:\.\.|to|-)\s*(\d*\.?\d+)\s*(x|%)?)?$/.exec(t);
  if (!m) return null;
  // `80% to 1.2`: each by its own sign; `80 to 120%`: the one without is a percentage too where it can be nothing else
  const one = (v, unit, other) => (unit === '%' || (!unit && other === '%' && Number(v) > 5) ? round(Number(v) / 100) : String(Number(v)));
  const out = m[3] === undefined ? one(m[1], m[2]) : `${one(m[1], m[2], m[4])}..${one(m[3], m[4], m[2])}`;
  return out === String(text) ? null : out;
}
/** `3m x 4m`, `3 by 4` as `3x4`; null for what is that already, or is no size. */
const sizeSaid = (text) => { const m = new RegExp(`^(${NUMBER})${UNIT}\\s*(?:x|×|\\*|by)\\s*(${NUMBER})${UNIT}$`, 'i').exec(String(text).trim()); return m ? `${plain(m[1])}x${plain(m[2])}` : null; };

const POINT = ['--at', '--near', '--from', '--to', '--by', '--step', '--face', '--facing', '--beside', '--gap'], TURNS = ['--yaw', '--turn'];
const SIDE = ['--facing', '--dir', '--toward'], LISTS = { '--rect': 4, '--circle': 3, '--box': 3, '--bounds': 4 }, PATHS = ['--path', '--area', '--along'];
const LENGTHS = ['--dist', '--shift', '--gap', '--step', '--radius', '--width', '--height', '--depth', '--level', '--amount', '--peak', '--edge', '--metres', '--ahead', '--pad', '--up'];
const COLOUR = ['--colour', '--color', '--recolor'], COLOUR_LIST = ['--colors'], MINUTES = ['--minutes', '--for'], HOUR = ['--when'], OPEN = ['--open'], SIZES = ['--size'];
/** Commands whose first word may be a point. */
const AT_FIRST = ['strike', 'where', 'clear', 'look'];
/** A word that is one number of a list, with the comma or the bracket that stood by it. */
const LOOSE = new RegExp(`^[([]?\\s*(?:[xyz]\\s*[=:]\\s*)?${NUMBER}${UNIT}\\s*[,;)\\]]*$`, 'i'), UNITS = /^(?:mm|cm|km|m|metres?|meters?|ft|foot|feet|°|deg|degrees?|rad|radians?|min|minutes?|h|hours?|days?|am|pm)$/i;

/** How the value of `verb`'s `flag` is written plainly: `{ take: how many words it was, text, said? }`, or null to leave it. */
function plainly(flag, words, verb) {
  const [one] = words, one2 = words.length > 1 && UNITS.test(words[1]) ? `${one} ${words[1]}` : null, run = words.findIndex((w) => !LOOSE.test(w)), loose = run < 0 ? words.length : run;
  const tryAll = (read, most) => { // the longest run of single numbers that reads as one value; else the word alone
    // `3 4 m`: the unit after the last number is said for all of them
    const done = (n, text) => ({ take: n + (/^(?:m|metres?|meters?)$/i.test(words[n] ?? '') ? 1 : 0), text });
    if (LOOSE.test(one)) for (let n = Math.min(most, loose); n > 1; n--) { const text = read(words.slice(0, n).join(' ')); if (text !== null) return done(n, text); }
    const text = read(one);
    return text === null ? null : done(1, text);
  };
  const withUnit = (read) => { for (const [text, take] of [[one2, 2], [one, 1]]) { const v = text === null ? null : read(text); if (v !== null && v !== undefined) return { take, ...v }; } return null; };
  if (SIDE.includes(flag)) { const s = sideOf(one); if (s) return { take: 1, text: s }; }
  // `select --turn 30`: degrees, up to so much to either side (vary.mjs)
  if (flag === '--turn' && verb === 'select') return withUnit((t) => { const v = /^[-+.\d]+$/.test(bare(t)) ? null : turnOf(t); return v && { text: String(v.mdeg / 1000) }; });
  if (TURNS.includes(flag)) return withUnit((t) => { const v = turnOf(t); return v && { text: Number(t) === v.rad ? t : String(Math.round(v.rad * 1e6) / 1e6), ...(v.said ? { said: `${flag} ${v.said}` } : {}) }; });
  if (POINT.includes(flag)) { const p = tryAll(pointSaid, 3); if (p) return p; }
  if (LISTS[flag]) return tryAll((t) => listSaid(t, LISTS[flag]), LISTS[flag]);
  if (PATHS.includes(flag)) {
    if (flag === '--area') { const box = tryAll((t) => listSaid(t, 4), 4); if (box) return box; }
    let n = 0;
    while (n < words.length && (/^(?:->|→)$/.test(words[n]) || (n < 512 && pointOf(words[n].replace(/[,;]$/, ''))))) n++;
    if (n > 1) { const text = pathSaid(words.slice(0, n).join(' ')); if (text) return { take: n, text }; }
    const text = pathSaid(one);
    return text === null ? null : { take: 1, text };
  }
  if (COLOUR.includes(flag)) {
    // `dark green` is two words
    for (const n of [2, 1]) { const v = n <= words.length ? colourSaid(words.slice(0, n).join(' ')) : null; if (v) return { take: n, ...v }; }
    return null;
  }
  if (COLOUR_LIST.includes(flag)) {
    const many = words.join(' ').split(/\s*,\s*/).map((c) => colourSaid(c)?.text);
    return many.every((c) => c && !c.includes('=')) ? { take: words.length, text: many.join(',') } : null;
  }
  if (LENGTHS.includes(flag)) return withUnit((t) => { const v = metresOf(t); return v === null ? null : { text: numbersIn(t)?.[0].n ?? String(v) }; });
  if (MINUTES.includes(flag)) return withUnit((t) => { const v = minutesOf(t); return v === null ? null : { text: String(v) }; });
  if (HOUR.includes(flag)) return withUnit((t) => { const v = hourOf(t); return v && { text: v }; });
  if (OPEN.includes(flag)) return withUnit((t) => { const v = openSaid(t); return v && { text: v }; });
  if (SIZES.includes(flag)) {
    if (verb === 'select') {
      // these words turn the meaning of those before them: read whole or not at all
      const least = /\bagain\b|\bas\s+(?:small|short|tiny|little)\b/i.test(words.join(' ')) ? words.length : 1;
      for (let n = Math.min(words.length, 6); n >= least; n--) { const text = timesSaid(words.slice(0, n).join(' ')); if (text !== null) return { take: n, text }; }
      return null;
    }
    const n = words.length > 2 && /^(?:x|×|by)$/i.test(words[1]) ? 3 : 1, text = sizeSaid(words.slice(0, n).join(' '));
    // one number is both sides
    return text ? { take: n, text } : withUnit((t) => { const v = metresOf(t); return v > 0 ? { text: `${v}x${v}` } : null; });
  }
  return null;
}

/** `--at=-3,4` as `--at -3,4`. */
export const flagsApart = (argv) => argv.flatMap((w) => { const m = /^(--[a-z][a-z-]*)=([^]*)$/.exec(w); return m ? [m[1], m[2]] : [w]; });
/**
 * A command's words with each place, turn, side, length and hour in its one form: `{ words, said }`, `said` what was read
 * otherwise than it may have been meant, in words, or null. A point given to `place`, `move`, `strike`, `where`, `clear` or
 * `look` without a flag is its spot.
 */
export function saidPlainly(given) {
  const argv = flagsApart(given), out = [], said = [], verb = argv[verbAt(argv)];
  for (let i = 0; i < argv.length; i++) {
    out.push(argv[i]);
    const flag = String(argv[i]);
    if (!flag.startsWith('--') || argv[i + 1] === undefined || String(argv[i + 1]).startsWith('--')) continue;
    let end = i + 1;
    while (end < argv.length && !String(argv[end]).startsWith('--')) end++;
    const v = plainly(flag, argv.slice(i + 1, end).map(String), verb);
    if (!v) { if (KNOWN.has(flag)) out.push(argv[++i]); continue; }
    out.push(v.text);
    if (v.said) said.push(v.said);
    i += v.take;
  }
  return { words: spotted(out), said: said.length ? said.join('; ') : null };
}
const KNOWN = new Set([...POINT, ...TURNS, ...SIDE, ...Object.keys(LISTS), ...PATHS, ...LENGTHS, ...COLOUR, ...COLOUR_LIST, ...MINUTES, ...HOUR, ...OPEN, ...SIZES]);

/** Where the command's own verb stands: after the seat, and after `check`. */
function verbAt(words) {
  let at = 0;
  while (['--creator', '--claim'].includes(words[at])) at += 2;
  return words[at] === 'check' ? at + 1 : at;
}
/** `words` with a point that has no flag where its verb looks for it, and the short forms of a turn and a lift. */
function spotted(words) {
  const at = verbAt(words), verb = words[at], first = at + 1, has = (f) => words.includes(f);
  if (AT_FIRST.includes(verb)) {
    const k = words[first] === '--' ? first + 1 : first, rest = words.slice(k).map(String), n = rest.findIndex((w) => !LOOSE.test(w)), loose = n < 0 ? rest.length : n;
    const sized = (after) => { const size = verb === 'clear' && !has('--size') && after.length ? sizeSaid(after.join(' ')) ?? (/^[\d.]+x[\d.]+$/.test(after[0]) && after.length === 1 ? after[0] : null) : null; return size ? ['--size', size] : after; };
    for (let m = Math.min(3, loose); m > 1; m--) { const p = pointSaid(rest.slice(0, m).join(' ')); if (p) return [...words.slice(0, first), p, ...sized(words.slice(k + m))]; }
    const p = rest.length ? pointSaid(rest[0]) : null;
    if (p) return [...words.slice(0, first), p, ...sized(words.slice(k + 1))];
    // the same point behind `--at`
    if (['where', 'clear'].includes(verb) && rest[0] === '--at' && pointSaid(rest[1])) return [...words.slice(0, first), pointSaid(rest[1]), ...words.slice(k + 2)];
    // a name of two words without its quotes
    const n2 = rest.findIndex((w) => w.startsWith('--')), name = n2 < 0 ? rest : rest.slice(0, n2);
    return verb === 'where' && name.length > 1 ? [...words.slice(0, first), name.join(' '), ...words.slice(k + name.length)] : words;
  }
  // `free 10 10 0,0`, `free 10m x 10m --near 0,0`
  if (verb === 'free') {
    const rest = words.slice(first).map(String), n = [3, 2, 1].find((m) => sizeSaid(rest.slice(0, m).join(' ')) || (m === 2 && rest.slice(0, 2).every((w) => /^[\d.]+m?$/.test(w)))) ?? 0;
    if (!n) return words;
    const size = sizeSaid(rest.slice(0, n).join(' ')) ?? rest.slice(0, 2).map((w) => plain(w.replace(/m$/, ''))).join('x'), at = has('--near') ? null : pointSaid(rest.slice(n).join(' '));
    return [...words.slice(0, first), size, ...(at ? ['--near', at] : rest.slice(n))];
  }
  if (verb === 'time' && words[first] === '--at' && words.length > first + 1) return [...words.slice(0, first), ...words.slice(first + 1)];
  if ((verb === 'place' || verb === 'move') && !has('--at') && words[first] !== undefined && !String(words[first]).startsWith('--')) {
    const rest = words.slice(first + 1).map(String), n = rest.findIndex((w) => !LOOSE.test(w)), loose = n < 0 ? rest.length : n;
    // two bare numbers behind a move could be two more things to move: with a comma or a bracket they are none
    for (const m of verb === 'place' ? [3, 2, 1] : [1]) if (m === 1 || m <= loose) { const p = rest.length ? pointSaid(rest.slice(0, m).join(' ')) : null; if (p) return [...words.slice(0, first + 1), '--at', p, ...words.slice(first + 1 + m)]; }
    if (verb === 'move' && has('--to') && pointSaid(words[words.indexOf('--to') + 1])) return words.map((w) => (w === '--to' ? '--at' : w));
  }
  if (verb === 'move' && !['--at', '--by', '--in', '--slot', '--beside', '--facing', '--near', '--inside', '--against', '--between', '--on', '--to'].some(has)) {
    const up = words.indexOf('--up'), lift = up < 0 ? null : metresOf(words[up + 1]);
    if (lift !== null) return [...words.slice(0, up), '--by', `0,${lift},0`, ...words.slice(up + 2)];
    // to turn it where it stands
    if (has('--yaw') || has('--turn')) return [...words, '--by', '0,0'];
  }
  if (verb === 'select' && !['--by', '--line-up', '--spread', '--face'].some(has)) {
    const k = words.indexOf('--facing'), side = k < 0 ? null : sideOf(words[k + 1]);
    if (side && !has('--yaw')) return [...words.slice(0, k), '--yaw', String(Math.round(TOWARD[side] * 1e6) / 1e6), ...words.slice(k + 2), '--by', '0,0'];
    if (k >= 0 && !side) return words.map((w, i) => (i === k ? '--face' : w));
    if (has('--yaw')) return [...words, '--by', '0,0'];
  }
  return words;
}
