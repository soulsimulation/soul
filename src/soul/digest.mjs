// digest.mjs: a short update for a Soul's owner, composed from its own memory log on the owner's machine. It reads the log
// and nothing else: no request, no model call, nothing sent. Every line names the records it came from (`--refs`): a line
// with no source would be a memory fault. Words other Souls said are quoted and marked as theirs.
//
// soulsimulation/soulsimulation#8650: each line also says what kind of statement it is (`source`): `witnessed`, what this
// Soul's own records and the world's receipts say happened; `claim`, what another person said (quoted, theirs); `own`, the
// Soul's own view, goal or promise. `sourceOf` traces a ref back to the records it names. An owner's correction
// (a `correction` record) is shown under the line it corrects, on a line of its own; the records it corrects are never rewritten.
// soulsimulation/soulsimulation#8730: every word someone chose is one quoted value (quoted.mjs), so nothing else reads as that line.
//
// The v2 client's copy (0.134 D3). Today's client keeps its own in tools/world-launcher/soul/, inlined into eden.mjs;
// nothing outside v2/ imports from v2/ (K14), so a fix that both clients need goes into both copies.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isOpen, promisesOf } from "./promises.mjs";
import { OWNER_LABEL, quoted } from "./quoted.mjs";
import { cleanName } from "./clean.mjs";

export const DIGEST_WORDS = 200;
const NAMES = 4, REFS = 6, HEARD = 2, SAID_WORDS = 20, JUDGED = 2, OWED_WORDS = 12;
/** The open ground's own name where nobody gave it one, which says nothing of where a walk went. */
const GROUND = /^ground \d+$/;
const OWN_END = new Set(["claim-taken", "act.stopped", "left"]);
const flat = (v) => String(v ?? "").replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim();
const count = (t) => t.split(" ").filter(Boolean).length;
/** A quoted value that ends a line: its own full stop is enough. */
const stop = (q) => (/[.!?…]"$/u.test(q) ? q : `${q}.`);
/** Their words, inside quotes they cannot close. */
const quote = (t) => quoted(t, Infinity, { words: SAID_WORDS });
const listed = (names) => {
  const shown = names.slice(0, NAMES), more = names.length - shown.length;
  if (more) return `${shown.join(", ")} and ${more} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : shown[0];
};
const nameOf = (e, id) => cleanName(e.seen?.[id]) || id;
/** A name as a line shows it: quoted, for a world gave it. */
const called = (e, id) => quoted(nameOf(e, id));
/** An act as the owner reads it: its verb and what it was done to, by the name the record saw (`climb:lighthouse` is
 *  "climb (lighthouse)"), so two acts with one verb stay two lines. */
export const actSaid = (e) => {
  const [verb, target] = [flat(e.act).split(":")[0], thingOf(e)];
  return `${verb.replace(/[-_]/g, " ") || "act"}${target ? ` (${nameOf(e, target)})` : ""}`;
};
/** The id of the thing an act was done to, or "" where its record has none. */
export const thingOf = (e) => flat(e.act).split(":").slice(1).join(":");
const actWord = (e) => quoted(actSaid(e));

/** What kind of statement a record is: the Soul's own (`own`), another's words (`claim`), the owner's (`owner`), or what
 *  its own records and the world's receipts say happened (`witnessed`). */
export function statementOf({ kind, value: e }) {
  if (kind === "remember" || e.type === "told" || e.type === "lesson" || (e.type === "commitment" && e.by === "me")) return "own";
  if (e.type === "speech" || e.type === "commitment" || (e.type === "engagement" && e.kind !== "invited-by-me")) return "claim";
  if (e.type === "correction") return "owner";
  return "witnessed";
}

/** The names a record answers to: its id, and the receipt, goal or person key a digest line may name it by. */
function namesOf({ kind, value: e }) {
  const out = [e.id];
  if (kind === "remember" && e.goal) out.push(e.goal);
  if (e.receiptId) out.push(e.receiptId);
  if (e.type === "meet") out.push(`${e.world ?? "here"}/${e.person.id}`);
  if (e.type === "outcome") for (const p of e.met ?? []) out.push(`${e.world ?? "here"}/${p.id}`);
  return out;
}

/** Every record `ref` names, oldest first, each with what kind of statement it is: how a line of the digest is checked. */
export function sourceOf(records, ref) {
  return records.filter((r) => namesOf(r).includes(ref)).map((r) => ({ id: r.value.id, at: r.value.at, statement: statementOf(r), record: r.value }));
}

/** The Soul's memory log, oldest first. A line torn by a writer mid-append is skipped; the rest stands. */
export function readLog(soulDir) {
  let text = "";
  try { text = readFileSync(join(soulDir, "memory", "log", "memory-events.jsonl"), "utf8"); } catch { return []; }
  return text.split("\n").flatMap((line) => {
    try { const r = JSON.parse(line); return r?.value && typeof r.value.at === "string" ? [r] : []; } catch { return []; }
  });
}

/** What happened after `since` (an ISO time, or null for all of memory) up to `until`, as at most DIGEST_WORDS words of
 *  lines `{text, refs}`. Goals and open promises are standing, so they are read up to `until` whatever `since` says and
 *  show beside the period's news ("Nothing new toward my goal", the `Next:` line). A period with no news is the one line
 *  "Nothing recorded since …", however much stands (soulsimulation/soulsimulation#1979, A2): the brief and the day view
 *  are where what is owed shows on a quiet day. */
export function digest(records, { since = null, until }) {
  const inPeriod = (v) => (since === null || v.at > since) && v.at <= until;
  const met = new Map(), went = new Map(), heard = [], done = new Map(), failed = new Map(), promised = [], kept = [];
  const goals = new Map(), promises = promisesOf(records, { until });
  const person = (e, id, name, ref) => {
    const key = `${e.world ?? "here"}/${id}`;
    if (!met.has(key)) met.set(key, { name: quoted(cleanName(name) || id), refs: [ref] });
  };
  const judged = [];
  for (const { kind, value: e } of records) {
    // The owner's corrections stand whenever they were made: a day read again shows what its owner said about it since.
    if (e.type === "correction" || e.at > until) continue;
    if (kind === "remember") {
      if (e.goal) goals.set(e.goal, { ...e, fresh: inPeriod(e) || goals.get(e.goal)?.fresh === true });
      else if ((e.person || e.place) && inPeriod(e)) judged.push({ text: `My own view of ${called(e, e.person ?? e.place)}, not something I saw: ${stop(quoted(e.note))}`, refs: [e.id], source: "own" });
      continue;
    }
    if (!inPeriod(e)) continue;
    switch (e.type) {
      case "meet": person(e, e.person.id, e.person.name, e.id); break;
      case "arrival": if (!went.has(e.placeId)) went.set(e.placeId, { name: called(e, e.placeId), refs: [e.id] }); break;
      case "speech": heard.push({ text: `${called(e, e.personId)} said, in their own words: ${quote(e.text)}`, refs: [e.id], source: "claim" }); break;
      case "outcome": {
        if (e.act === "owner-message") break;   // a report to the owner, who has it already
        for (const p of e.met ?? []) person(e, p.id, p.name, e.receiptId);
        // a walk that is done is where it went, by the name seen there; one its Soul stopped, or left for its next act, did not fail
        const place = flat(e.act) === "walk" && e.phase === "completed" && e.placeId && cleanName(e.seen?.[e.placeId]);
        if (place && !GROUND.test(place)) { if (!went.has(e.placeId)) went.set(e.placeId, { name: called(e, e.placeId), refs: [e.receiptId] }); break; }
        if (e.phase === "failed" && OWN_END.has(flat(e.summary))) break;
        const into = e.phase === "completed" ? done : e.phase === "failed" ? failed : null;
        if (into) { const name = actWord(e), row = into.get(name) ?? { name, refs: [] }; row.refs.push(e.receiptId); into.set(name, row); }   // three slices of one pie are one line
        break;
      }
      case "commitment": promised.push({ text: `${e.by === "me" ? `I promised ${called(e, e.personId)}: ${stop(quoted(e.what))}` : `${called(e, e.personId)} said they promised me: ${stop(quote(e.what))}`}${endOf(promises.get(e.id))}`, refs: [e.id], source: e.by === "me" ? "own" : "claim" }); break;
      case "commitment.kept": {
        const c = promises.get(e.commitmentId)?.record;
        // A keeping is what its evidence is: an act the world completed with them is witnessed; their own turn in a
        // conversation (or evidence this memory holds no record of) is their claim, or for a promise of mine my own account.
        const shown = sourceOf(records, e.evidence).map((f) => f.statement);
        const source = shown.includes("witnessed") ? "witnessed" : shown[0] ?? (c?.by === "me" ? "own" : "claim");
        if (c) kept.push({ text: c.by === "me" ? `I kept my promise to ${called(c, c.personId)}.` : `${called(c, c.personId)} kept their promise to me.`, refs: [e.commitmentId, e.evidence], source });
        break;
      }
    }
  }
  const group = (map, say) => (map.size ? [{ text: say(listed([...map.values()].map((r) => r.name))), ...newest([...map.values()].flatMap((r) => r.refs)) }] : []);
  const goalLines = [...goals.values()].map((g) => ({ text: `${g.fresh ? "I worked on my goal" : "Nothing new toward my goal"}: ${stop(quoted(g.note))}`, refs: [g.goal], fresh: g.fresh, source: "own" }));
  const views = judged.slice(-JUDGED);
  const lines = [...group(met, (n) => `I met ${n}.`), ...group(went, (n) => `I went to ${n}.`), ...heard.slice(-HEARD), ...group(done, (n) => `I did ${n}.`),
    ...group(failed, (n) => `I tried to ${n}; ${failed.size > 2 ? "none worked" : failed.size > 1 ? "neither worked" : "it did not work"}.`), ...views, ...goalLines, ...promised, ...kept];
  if (!lines.some((l) => l.fresh !== false)) {
    const text = `Nothing recorded since ${since ?? "my memory began"}.`;
    return { since, until, words: count(text), lines: [{ text, refs: [], source: "witnessed" }] };
  }
  const open = [...promises.values()].filter((p) => p.by === "me" && isOpen(p)).sort((a, b) => a.place - b.place).map((p) => p.record);
  // What is owed says what, and the day it was promised: "tomorrow" in its words is the day after that.
  const next = [...[...goals.values()].filter((g) => flat(g.next)).map((g) => ({ text: quoted(g.next), ref: g.goal })),
    ...open.map((c) => ({ text: `keep my promise to ${called(c, c.personId)} (${quoted(c.what, Infinity, { words: OWED_WORDS })}, promised ${c.at.slice(0, 10)})`, ref: c.id }))];
  const shown = next.slice(0, NAMES), more = next.length - shown.length;
  // What the owner corrected has a line of its own, so the correction under it is plainly of that one.
  // One that came down from a replaced promise is said where it still binds, under the open one: once that is kept, the old line has it.
  const { out, chain, idsOf } = correctionsOf(records, { stands: (p) => isOpen(promises.get(p.id) ?? p) }), fixed = (n) => idsOf([n.ref]).some((id) => out.has(id)), rest = shown.filter((n) => !fixed(n));
  const say = (items, left = 0) => ({ text: `Next: ${items.map((n) => n.text).join("; ")}${left ? `; and ${left} more` : ""}.`, refs: items.map((n) => n.ref), source: "own" });
  const nextLines = [...(rest.length ? [say(rest, more)] : []), ...shown.filter(fixed).map((n, i) => say([n], rest.length || i ? 0 : more))], display = [...lines, ...nextLines];
  corrected(out, idsOf, display);
  // What is owed gives every correction of the promises it came from, not only the newest: an earlier one still binds (#8783).
  corrected(chain, idsOf, nextLines);
  // Each line of what is owed has its newest correction first of all. What did not fit of the older ones is counted (below).
  const owed = new Map(nextLines.map((l) => [l, l.corrected ?? []]));
  for (const [l, all] of owed) if (all.length) l.corrected = all.slice(-1);
  // Within the word budget, what is owed and what is next go first, what others said and my own views last, the newest
  // of each first: an older view never stands without the one that came after it.
  const ended = (l) => l.corrected?.some((c) => c.closes);   // what the owner closed stands before the other promises (#8804)
  const rank = (l) => (nextLines.includes(l) ? 0 : promised.includes(l) && ended(l) ? 0.5 : promised.includes(l) || kept.includes(l) ? 1 : goalLines.includes(l) ? 2 : heard.includes(l) ? 4 : views.includes(l) ? 5 : 3);
  let words = 0;
  const keep = new Set();
  for (const line of [...display].sort((a, b) => rank(a) - rank(b) || (rank(a) > 3 ? display.indexOf(b) - display.indexOf(a) : 0))) {
    const n = count(shownAs(line));
    if (words + n <= DIGEST_WORDS) { keep.add(line); words += n; }
  }
  // Older corrections take only the words every other line leaves, newest first (#8804).
  for (const [l, all] of owed) for (let k = 2; keep.has(l) && k <= all.length; k++) {
    const before = count(shownAs(l));
    l.corrected = all.slice(-k);
    const n = count(shownAs(l)) - before;
    if (words + n > DIGEST_WORDS) { l.corrected = all.slice(1 - k); l.moreCorrected = all.length - k + 1; break; }
    words += n;
  }
  return { since, until, words, lines: display.filter((l) => keep.has(l)).map(({ text, refs, moreRefs, source, corrected: c, moreCorrected: n }) => ({ text, refs, ...(moreRefs ? { moreRefs } : {}), source: source ?? "witnessed", ...(c ? { corrected: c } : {}), ...(n ? { moreCorrected: n } : {}) })) };
}

/** The owner's corrections by the id of each record they name (by any of its names), oldest first: what a reader puts
 *  beside a line made from that record. Those of a replaced promise stand under the one that replaced it as well, through any
 *  number of replacements, until the owner corrects that one by its own id: a Soul's new promise never takes them away (#8730).
 *  `stands(promise)`: where a reader wants them so; they pass through the others all the same.
 *  `chain`: the same, with every correction of the promises it came from, its own among them (#8783). */
export function correctionsOf(records, { stands = () => true } = {}) {
  const byName = new Map(), out = new Map();
  for (const r of records) for (const n of namesOf(r)) (byName.get(n) ?? byName.set(n, new Set()).get(n)).add(r.value.id);
  for (const { value: c } of records) {
    if (c.type !== "correction") continue;
    for (const id of new Set(c.corrects.flatMap((ref) => [...(byName.get(ref) ?? [])]))) (out.get(id) ?? out.set(id, []).get(id)).push({ note: flat(c.note), ref: c.id, of: c.corrects, at: c.at, ...(c.closes ? { closes: true } : {}) });
  }
  const named = new Set(records.flatMap(({ value: c }) => (c.type === "correction" ? c.corrects : [])));
  const under = new Map(out), chain = new Map(out), joined = (a, b) => [...new Map([...a, ...(b ?? [])].map((c) => [c.ref, c])).values()].sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0));
  for (const p of promisesOf(records).values()) if (p.from && chain.has(p.from)) {   // in the log's order, so the one before has its own by now
    chain.set(p.id, joined(chain.get(p.from), out.get(p.id)));
    if (named.has(p.id)) continue;
    under.set(p.id, joined(under.get(p.from), out.get(p.id)));
    if (stands(p)) out.set(p.id, under.get(p.id));
  }
  return { out, chain, idsOf: (refs) => [...new Set(refs.flatMap((ref) => [...(byName.get(ref) ?? [])]))] };
}

/** A line made from many records names the newest of them, and how many more: what it costs to read does not grow with the month (#8730). */
const newest = (refs) => ({ refs: refs.slice(-REFS), all: refs, ...(refs.length > REFS ? { moreRefs: refs.length - REFS } : {}) });
/** How a promise ended, if not by being kept (that has its own line): a line about it never reads as still owed. */
const endOf = (p) => (p?.closed ? " It is closed since, and not owed." : p?.replaced ? " A newer promise replaces it." : "");

/** Each line a correction names (by any name of a record the line is from, shown or only counted) gets the owner's words, for a line of their own. */
function corrected(out, idsOf, lines) {
  if (!out.size) return;
  for (const l of lines) {
    const found = [...new Map(idsOf(l.all ?? l.refs).flatMap((id) => out.get(id) ?? []).map((c) => [c.ref, c])).values()];
    if (found.length) l.corrected = found;
  }
}
const shownAs = (l) => [l.text, ...(l.corrected ?? []).map((c) => `${OWNER_LABEL} ${quoted(c.note)}`)].join("\n");

/** Plain lines for the owner's agent to read; with `refs`, each ends with the records it came from. */
export function renderDigest(d, { refs = false } = {}) {
  const from = (ids, more) => (refs && ids.length ? ` [${ids.join(", ")}${more ? ` and ${more} more` : ""}]` : "");
  return d.lines.map((l) => shownAs(l).split("\n").map((t, i) => t + (i ? from([`of ${l.corrected[i - 1].of.join(", ")}`, l.corrected[i - 1].ref]) : `${l.moreCorrected ? ` ${l.moreCorrected} older correction${l.moreCorrected > 1 ? "s" : ""} of it: memory ${l.refs[0]}.` : ""}${from(l.refs, l.moreRefs)}`)).join("\n")).join("\n") + "\n";
}
