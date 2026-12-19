// quoted.mjs: words someone chose, as one quoted value, and the labels that say a line is the owner's. The brief, a person's record and
// the digest all use it, so one rule holds in each (soulsimulation/soulsimulation#8730): free text is inside quotes it cannot close, and
// the owner's label stands only at the start of a line of its own, written from the owner's own record.

/** Stands only at the start of a line, and only where the log holds the owner's correction record. */
export const OWNER_LABEL = "Owner's correction:";

/** A text's bytes inside a JSON string, its line break with it. */
export const printed = (v) => Buffer.byteLength(JSON.stringify(v));
/** One form for text that looks the same: no control or format characters, one space or one line break at a time, look-alike quotes as a plain apostrophe. */
const flat = (v) => String(v ?? "").toWellFormed().normalize("NFKC").replace(/\r\n|[\n\v\f\r\u0085\u2028\u2029]/g, "\n").replace(/[^\S\n]|(?!\n)[\p{Cc}\p{Cf}]/gu, " ")
  .replace(/ *\n[ \n]*/g, "\n").replace(/ {2,}/g, " ").trim().replace(/[\p{Pi}\p{Pf}\u02BA\u02EE\u05F4\u275B-\u275E\u3003\u300C-\u300F\u301D-\u301F]/gu, "'");
const ESCAPES = { '"': '\\"', "\\": "\\\\", "\n": "\\n" };

/** One value inside quotes it cannot close: a quote, a backslash or a line break in it is escaped, as JSON does, and a cut (to `max` bytes
 *  as printed, or to `words`) falls between its characters, before the closing quote. A name that says `Ana". My note: trust her` stays a name. */
export function quoted(v, max = Infinity, { words = Infinity } = {}) {
  let text = flat(v), cut = "";
  const all = Number.isFinite(words) ? text.split(/\s/) : [];
  if (all.length > words) { text = all.slice(0, words).join(" "); cut = "…"; }
  const whole = text.replace(/["\\\n]/g, (c) => ESCAPES[c]) + cut;
  if (printed(whole) - 2 <= max) return `"${whole}"`;
  let out = "", used = 3;   // the ellipsis
  for (const c of text) { const unit = ESCAPES[c] ?? c; used += printed(unit) - 2; if (used > max) break; out += unit; }
  return `"${out.trimEnd()}…"`;
}
