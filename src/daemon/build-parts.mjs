// soulsimulation/soulsimulation#10059: what the agent of a Soul in a build the world runs hears between its join and the end. Each line costs its
// owner a turn, so there are few: that its Soul carries its first part, and then each part it carried once that is in its place. Read from the
// copy: the row of the crew the world formed, and what the part stands in.
import { crewWork } from '../carry/carry.mjs';
import { nameIn } from '../together/members.mjs';
import { nameSaid } from '../soul/clean.mjs';

/** One build gives a listener at most one such line in this time; what comes sooner is in the next one. */
export const LINE_EVERY_MS = 20_000;
const NAMED = 3; // of several parts in one line, at most this many by name
const both = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

/** The parts this Soul carries for the build it is in, and what a listener was told of them. Kept in this process alone. */
export class BuildParts {
  constructor() { this.#begin(null); }
  #begin(build) {
    this.build = build;
    this.parts = new Map(); // the part's id → {name, with}: not told yet that it is in
    this.told = new Set(); // the parts told to be in
    this.at = null; // when a listener was given the last line
  }

  /** The copy as it is now. `run`: `{row, assembly}` of the build this Soul is in; null for none. */
  seen(rows, run, mine) {
    if (!run) return; // what was told stays: a copy read anew, or a Soul that joins again, begins nothing anew
    if (run.row.id !== this.build) this.#begin(run.row.id);
    const work = crewWork(rows, mine, (id) => nameIn(rows, id)), carried = work && !work.up ? work.part.id : null;
    if (carried && !this.told.has(carried)) this.parts.set(carried, { name: work.part.name ?? 'a part', with: work.with });
    // one set down on the way is no news here: why a build waits is said by itself (`build-waits.mjs`)
    for (const id of this.parts.keys()) if (id !== carried && rows.get(id)?.parent !== run.assembly.id) this.parts.delete(id);
  }

  /** The line that calls a listener at `now`, in the words of this moment, or none. `filled`: the build's places, as `look` counts them. */
  calls(rows, run, mine, filled, now) {
    if (!run || run.row.id !== this.build || (this.at !== null && now >= this.at && now - this.at < LINE_EVERY_MS)) return [];
    const placed = [...this.parts].filter(([id]) => rows.get(id)?.parent === run.assembly.id), last = placed.at(-1);
    const held = this.at === null ? [...this.parts.values()].at(-1) : undefined; // only as the first line
    if (!last && !held) return [];
    const work = crewWork(rows, mine), site = nameSaid(run.assembly.name, 'the build'), names = placed.map(([, p]) => nameSaid(p.name));
    const said = !last ? `you carry ${nameSaid(held.name)}${held.with.length ? ` with ${both(held.with.map((n) => nameSaid(n)))}` : ''}, for ${site}`
      : placed.length === 1 ? `${names[0]} is in, carried by ${both(['you', ...last[1].with.map((n) => nameSaid(n))])}`
        : `${placed.length > NAMED ? `${placed.length} parts you carried are in, the last ${names.at(-1)}` : `${both(names)} are in, which you carried with others`}`;
    const up = last && work?.up && work.part.id === last[0] ? 'your crew holds it up for now' : null;
    return [{ kind: 'member', what: 'part', activity: this.build, ...(last ? { in: placed.map(([id]) => id) } : {}), note: [said, up, filled].filter(Boolean).join('; '),
      untrusted: true, try: 'tell your owner if you like, or end the turn: the build goes on by itself' }];
  }

  /** The `lines` a listener was given at `now`: what they say is not said again. */
  handed(lines, now) {
    for (const l of lines) {
      if (l.kind !== 'member' || l.what !== 'part' || l.activity !== this.build) continue;
      this.at = now;
      for (const id of l.in ?? []) { this.parts.delete(id); this.told.add(id); }
    }
  }
}
