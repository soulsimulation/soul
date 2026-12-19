// digest.mjs: a short update for a Soul's owner, composed from its own memory log on the owner's machine. It reads the log
// and nothing else: no request, no model call, nothing sent. Every line names the records it came from (`--refs`): a line
// with no source would be a memory fault. Words other Souls said are quoted and marked as theirs.
//
// soulsimulation/soulsimulation#8650: each line also says what kind of statement it is (`source`): `witnessed`, what this
// Soul's own records and the world's receipts say happened; `claim`, what another person said (quoted, theirs); `own`, the
// Soul's own view, goal or promise. `sourceOf` traces a ref back to the records it names. An owner's correction
// (a `correction` record) is shown beside the line it corrects; the records it corrects are never rewritten.
//
// The v2 client's copy (0.134 D3). Today's client keeps its own in tools/world-launcher/soul/, inlined into eden.mjs;
// nothing outside v2/ imports from v2/ (K14), so a fix that both clients need goes into both copies.

import { readFileSync } from "node:fs";
import { join } from "node:path";

export const DIGEST_WORDS = 200;
const NAMES = 4, HEARD = 2, SAID_WORDS = 20, JUDGED = 2, OWED_WORDS = 12;
const flat = (v) => String(v ?? "").replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim();
const count = (t) => t.split(" ").filter(Boolean).length;
const clipWords = (t, n) => { const w = flat(t).split(" "); return w.length > n ? `${w.slice(0, n).join(" ")}…` : w.join(" "); };
/** Their words, inside quotes they cannot close. */
const quote = (t) => `"${clipWords(t, SAID_WORDS).replace(/["“”]/g, "'")}"`;
const listed = (names) => {
  const shown = names.slice(0, NAMES), more = names.length - shown.length;
  if (more) return `${shown.join(", ")} and ${more} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : shown[0];
};
const nameOf = (e, id) => flat(e.seen?.[id]) || id;
/** An act as the owner reads it: its verb and what it was done to, by the name the record saw (`climb:lighthouse` is
 *  "climb (lighthouse)"), so two acts with one verb stay two lines. */
const actWord = (e) => {
  const [verb, ...rest] = flat(e.act).split(":"), target = rest.join(":");
  return `${verb.replace(/-/g, " ") || "act"}${target ? ` (${nameOf(e, target)})` : ""}`;
};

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
  const goals = new Map(), promises = new Map(), keptIds = new Set();
  const person = (e, id, name, ref) => {
    const key = `${e.world ?? "here"}/${id}`;
    if (!met.has(key)) met.set(key, { name: flat(name) || id, refs: [ref] });
  };
  const judged = [], corrections = [];
  for (const { kind, value: e } of records) {
    // The owner's corrections stand whenever they were made: a day read again shows what its owner said about it since.
    if (e.type === "correction") { corrections.push(e); continue; }
    if (e.at > until) continue;
    if (kind === "remember") {
      if (e.goal) goals.set(e.goal, { ...e, fresh: inPeriod(e) || goals.get(e.goal)?.fresh === true });
      else if ((e.person || e.place) && inPeriod(e)) judged.push({ text: `My own view of ${nameOf(e, e.person ?? e.place)}, not something I saw: ${flat(e.note)}`, refs: [e.id], source: "own" });
      continue;
    }
    if (e.type === "commitment") promises.set(e.id, e);
    if (e.type === "commitment.kept") keptIds.add(e.commitmentId);
    if (!inPeriod(e)) continue;
    switch (e.type) {
      case "meet": person(e, e.person.id, e.person.name, e.id); break;
      case "arrival": if (!went.has(e.placeId)) went.set(e.placeId, { name: nameOf(e, e.placeId), refs: [e.id] }); break;
      case "speech": heard.push({ text: `${nameOf(e, e.personId)} said, in their own words: ${quote(e.text)}`, refs: [e.id], source: "claim" }); break;
      case "outcome": {
        if (e.act === "owner-message") break;   // a report to the owner, who has it already
        for (const p of e.met ?? []) person(e, p.id, p.name, e.receiptId);
        const into = e.phase === "completed" ? done : e.phase === "failed" ? failed : null;
        if (into) { const row = into.get(e.act) ?? { name: actWord(e), refs: [] }; row.refs.push(e.receiptId); into.set(e.act, row); }
        break;
      }
      case "commitment": promised.push({ text: e.by === "me" ? `I promised ${nameOf(e, e.personId)}: ${flat(e.what)}.` : `${nameOf(e, e.personId)} said they promised me: ${quote(e.what)}.`, refs: [e.id], source: e.by === "me" ? "own" : "claim" }); break;
      case "commitment.kept": {
        const c = promises.get(e.commitmentId);
        // A keeping is what its evidence is: an act the world completed with them is witnessed; their own turn in a
        // conversation (or evidence this memory holds no record of) is their claim, or for a promise of mine my own account.
        const shown = sourceOf(records, e.evidence).map((f) => f.statement);
        const source = shown.includes("witnessed") ? "witnessed" : shown[0] ?? (c?.by === "me" ? "own" : "claim");
        if (c) kept.push({ text: c.by === "me" ? `I kept my promise to ${nameOf(c, c.personId)}.` : `${nameOf(c, c.personId)} kept their promise to me.`, refs: [e.commitmentId, e.evidence], source });
        break;
      }
    }
  }
  const group = (map, say) => (map.size ? [{ text: say(listed([...map.values()].map((r) => r.name))), refs: [...map.values()].flatMap((r) => r.refs) }] : []);
  const goalLines = [...goals.values()].map((g) => ({ text: `${g.fresh ? "I worked on my goal" : "Nothing new toward my goal"}: ${flat(g.note)}.`, refs: [g.goal], fresh: g.fresh, source: "own" }));
  const views = judged.slice(-JUDGED).map((l) => ({ ...l, text: `${l.text.replace(/[.!?]?$/, "")}.` }));
  const lines = [...group(met, (n) => `I met ${n}.`), ...group(went, (n) => `I went to ${n}.`), ...heard.slice(-HEARD), ...group(done, (n) => `I did ${n}.`),
    ...group(failed, (n) => `I tried to ${n}; ${failed.size > 2 ? "none worked" : failed.size > 1 ? "neither worked" : "it did not work"}.`), ...views, ...goalLines, ...promised, ...kept];
  if (!lines.some((l) => l.fresh !== false)) {
    const text = `Nothing recorded since ${since ?? "my memory began"}.`;
    return { since, until, words: count(text), lines: [{ text, refs: [], source: "witnessed" }] };
  }
  const open = [...promises.values()].filter((c) => c.by === "me" && !keptIds.has(c.id));
  // What is owed says what, and the day it was promised: "tomorrow" in its words is the day after that.
  const next = [...[...goals.values()].filter((g) => flat(g.next)).map((g) => ({ text: flat(g.next), ref: g.goal })),
    ...open.map((c) => ({ text: `keep my promise to ${nameOf(c, c.personId)} (${clipWords(c.what, OWED_WORDS).replace(/[.!?]$/, "")}, promised ${c.at.slice(0, 10)})`, ref: c.id }))];
  const shown = next.slice(0, NAMES), more = next.length - shown.length;
  const nextLine = next.length ? { text: `Next: ${shown.map((n) => n.text).join("; ")}${more ? `; and ${more} more` : ""}.`, refs: shown.map((n) => n.ref), source: "own" } : null, display = [...lines, ...(nextLine ? [nextLine] : [])];
  corrected(records, display, corrections);
  // Within the word budget, what is owed and what is next go first, what others said last.
  const rank = (l) => (l === nextLine ? 0 : promised.includes(l) || kept.includes(l) ? 1 : goalLines.includes(l) ? 2 : heard.includes(l) || views.includes(l) ? 4 : 3);
  let words = 0;
  const keep = new Set();
  for (const line of [...display].sort((a, b) => rank(a) - rank(b))) { const n = count(line.text); if (words + n <= DIGEST_WORDS) { keep.add(line); words += n; } }
  return { since, until, words, lines: display.filter((l) => keep.has(l)).map(({ text, refs, source, corrected: c }) => ({ text, refs, source: source ?? "witnessed", ...(c ? { corrected: c } : {}) })) };
}

/** The owner's corrections by the id of each record they name (by any of its names), oldest first: what a reader puts
 *  beside a line made from that record. */
export function correctionsOf(records) {
  const byName = new Map(), out = new Map();
  for (const r of records) for (const n of namesOf(r)) (byName.get(n) ?? byName.set(n, new Set()).get(n)).add(r.value.id);
  for (const { value: c } of records) {
    if (c.type !== "correction") continue;
    for (const id of new Set(c.corrects.flatMap((ref) => [...(byName.get(ref) ?? [])]))) (out.get(id) ?? out.set(id, []).get(id)).push({ note: flat(c.note), ref: c.id, at: c.at });
  }
  return { out, idsOf: (refs) => [...new Set(refs.flatMap((ref) => [...(byName.get(ref) ?? [])]))] };
}

/** Each line a correction names (by any name of a record the line is from) gets the owner's words beside its own. */
function corrected(records, lines, corrections) {
  if (!corrections.length) return;
  const { out, idsOf } = correctionsOf(records);
  for (const l of lines) {
    const found = [...new Map(idsOf(l.refs).flatMap((id) => out.get(id) ?? []).map((c) => [c.ref, c])).values()];
    if (!found.length) continue;
    l.corrected = found;
    l.text = `${l.text}${found.map((c) => ` Owner's correction: ${c.note.replace(/[.!?]?$/, ".")}`).join("")}`;
    l.refs = [...l.refs, ...found.map((c) => c.ref)];
  }
}

/** Plain lines for the owner's agent to read; with `refs`, each ends with the records it came from. */
export function renderDigest(d, { refs = false } = {}) {
  return d.lines.map((l) => (refs && l.refs.length ? `${l.text} [${l.refs.join(", ")}]` : l.text)).join("\n") + "\n";
}
