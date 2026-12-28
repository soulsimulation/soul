// The first build a new creator is told to make, as one command that can be sent as it is printed
// (soulsimulation/soulsimulation#10091). Where one of the client's scenes fits FIRST_BUILD, that scene at a free spot; else
// the kinds `recommend` picks for it, as a batch with the ground's id and a spot for each. The spot is the nearest to
// where Souls arrive that leaves the arrival itself clear, is free on the creator's copy and that the world would take:
// each is asked of the world as a check-only edit of the very things, which writes nothing.

import { kindsIn } from '../check/state.mjs';
import { commandPrefix } from '../cli/help-text.mjs';
import { commandWord } from '../cli/command-names.mjs';
import { kindsDir } from '../home/kinds-dir.mjs';
import { libraryOf, recommend, sceneFor } from './catalog.mjs';
import { homeScenes, runScene, scenesHere } from './scenes.mjs';
import { copySpace, freeSpots, GATHER_M, PROBE_MOST, SPOT_TAKEN } from './space.mjs';

/** What the first build asks the library for. */
export const FIRST_BUILD = 'a place to sit by a fire';
/** The root's field that says where the world's host puts new Souls, `[x, z]` mm (souls#6723). */
export const ARRIVES_FIELD = '93';
/** Ground kept clear round the point Souls arrive at, and between the things of a batch, m. */
export const ARRIVAL_CLEAR_M = 2, APART_M = 1;
/** How long the search for a spot may take, all its asks together. */
export const FIRST_BUILD_WITHIN_MS = 15_000;

const SCENE_TAKEN = new Set([...SPOT_TAKEN, 'scene.no-room']);
const mm = (v) => Math.round(v * 1000) / 1000;

/** Where the world's host puts new Souls, `[x, z]` metres, from the creator's copy; null when the world says none or
 *  the copy cannot be read. */
export async function arrivesOf(ask) {
  const root = await ask({ op: 'fields' }).catch(() => null), v = root?.fields?.[ARRIVES_FIELD];
  return Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) ? v.map((n) => Math.round(n / 100) / 10) : null;
}

/** The kinds of `example` in a row along x round `[x, z]`, `sizes` m each: a batch's operations, in metres. */
function rowAt(example, sizes, [x, z], width) {
  let left = x - width / 2;
  return example.map((o, i) => {
    const at = [mm(left + sizes[i][0] / 2), 0, z];
    left += sizes[i][0] + APART_M;
    return { ...o, at, on_ground: true };
  });
}

/**
 * The first build for the creator whose client answers `ask(req)`, its home `home`, in `world`: `{command, what}`, the
 * command as it is run and what it places in a few words; null when no spot was found in time or the copy cannot be read.
 * `which`: the words that choose this world, in a home with several.
 */
export async function firstBuildOf({ home, world, ask, which = '', scenes = scenesHere(homeScenes(home)), within = FIRST_BUILD_WITHIN_MS, now = Date.now, sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)) }) {
  const until = now() + within, p = commandPrefix();
  // a client connected a moment ago may not hold the world yet
  let copy, ground;
  for (; ;) {
    copy = await ask({ op: 'space' }).catch(() => null);
    ground = copy?.nodes?.find((n) => /:ground$/.test(String(n.kind ?? '').split('@')[0]));
    if (ground) break;
    if (copy?.nodes?.length || now() + 500 > until) return null; // a world with no open ground, or no copy in time
    await sleep(500);
  }
  const { nodes } = copy;
  const near = (await arrivesOf(ask)) ?? [0, 0];
  const input = { ...copySpace(nodes).gather(near.join(','), GATHER_M), point: near };
  /** The first spot for a `[w, d]` m footprint that `takes(spot)` (`{ok, code}`), or null. */
  const spotFor = async ([w, d], taken, takes) => {
    let asked = 0;
    for (const { p: at } of freeSpots(input, [w, d])) {
      if (Math.abs(at[0] - near[0]) < w / 2 + ARRIVAL_CLEAR_M && Math.abs(at[1] - near[1]) < d / 2 + ARRIVAL_CLEAR_M) continue;
      if (asked++ >= PROBE_MOST || now() > until) return null;
      const a = await takes(at);
      if (a?.ok) return at;
      if (!taken.has(a?.code)) return null; // no other spot would mend it (a kind this world lacks)
    }
    return null;
  };
  // the world checks no batch that carries words (`edit.check-has-words`): a thing's title and names do not move it
  const unsaid = (o) => (o.fields ? { ...o, fields: Object.fromEntries(Object.entries(o.fields).filter(([, v]) => v?.words === undefined)) } : o);
  const check = (ops) => ask({ op: 'edit', check: true, ops: ops.map(unsaid) });

  const mine = homeScenes(home), scene = sceneFor(scenes, FIRST_BUILD);
  if (scene) {
    const entries = kindsIn(kindsDir(home, world));
    const askScene = async (r) => (r.op === 'space' ? copy : r.op === 'check' ? check(r.ops) : ask(r));
    const at = await spotFor(scene.footprint_m, SCENE_TAKEN, (spot) => runScene({ act: 'place', scene: scene.name, at: spot, dry: true }, askScene, { entries, mine }));
    if (at) return { command: `${p} god scene place ${scene.name} --at ${at.join(',')}${which}`, what: `the scene ${scene.name}` };
  }

  const library = libraryOf(home, world), { example } = recommend(library, FIRST_BUILD, { root: String(ground.id) });
  if (!example.length) return null;
  const sizes = example.map((o) => { const b = library.find((e) => e.kind === o.kind)?.geometry?.bounds_mm; return b ? [b[0] / 1000, b[2] / 1000] : [1, 1]; });
  const width = sizes.reduce((s, [w]) => s + w, 0) + APART_M * (sizes.length - 1), depth = Math.max(...sizes.map(([, d]) => d));
  const at = await spotFor([width, depth], SPOT_TAKEN, (spot) => check(rowAt(example, sizes, spot, width).map((o) => ({ ...o, at: o.at.map((v) => Math.round(v * 1000)) }))));
  if (!at) return null;
  return { command: `${p} god batch ${commandWord(JSON.stringify(rowAt(example, sizes, at, width)))}${which}`, what: example.map((o) => o.kind.split(':').pop().split('@')[0].replaceAll('_', ' ')).join(' and ') };
}
