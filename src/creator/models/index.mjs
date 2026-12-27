// What `god adopt` does with a model that a world would not take as it is: it is made light here, on this computer, before
// anything is sent. The owner's file is only read. The work itself (convert.mjs and the reducer with it) is loaded when a
// model needs it, never when the client starts.
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { takeOpt, usage } from '../flags.mjs';
import { problem } from './problem.mjs';
import { ahead, change, inOneLine, sizeWords, tell, trueTo, wordsOf } from './words.mjs';

/** The owner's answers taken out of `args`: only those that were given. */
export function takeAnswers(args) {
  const flag = (name) => {
    const i = args.indexOf(name);
    if (i < 0) return false;
    args.splice(i, 1);
    return true;
  };
  const height = takeOpt(args, '--height'), unit = takeOpt(args, '--unit'), up = takeOpt(args, '--up'), o = {};
  if (height !== undefined) {
    if (!(Number(height) > 0 && Number.isFinite(Number(height)))) throw usage('--height <metres>, e.g. --height 1.8');
    o.height = Number(height);
  }
  if (unit !== undefined) {
    if (!['m', 'cm', 'mm', 'in', 'ft'].includes(unit)) throw usage('--unit is one of m, cm, mm, in, ft');
    o.unit = unit;
  }
  if (height !== undefined && unit !== undefined) throw usage('--height or --unit, not both');
  if (up !== undefined) {
    if (!['x', 'y', 'z'].includes(up)) throw usage('--up is y, z or x: the way that is up in the file');
    o.up = up;
  }
  if (flag('--still')) o.still = true;
  if (flag('--without-pictures')) o['without-pictures'] = true;
  return o;
}

/** A stop in words: what was found, what to do, nothing done. Any other error goes on as it is. */
function stopped(e) {
  if (!e.code || !e.model) throw e;
  if (e.code === 'ask.owner') {
    return {
      ok: false,
      code: 'model.ask',
      detail: 'Only your owner knows this: ask, then run the same command with the answer, in the words named here. Nothing was made or sent.',
      size: sizeWords(e.facts),
      found: tell(e.asks),
      also: tell(e.findings.filter((f) => !e.asks.includes(f))),
    };
  }
  const w = wordsOf(e);
  return { ok: false, code: e.code, detail: w.found, fix: w.next };
}

/** `file` made light into the folder `out`, under the thing's own name `name`: `{ file, made }`, or `{ stop }` with the answer to print. */
export async function madeForWorld(file, out, answers, name) {
  try {
    // Said on the error stream, before the long part: the answer itself stays one piece of JSON.
    const before = (need) => ahead(need) && console.error(ahead(need));
    const { convert } = await import('./convert.mjs'), { rich, report } = await convert(file, { ...answers, name, light: false, ahead: before });
    mkdirSync(out, { recursive: true });
    const put = (as, bytes) => {
      const to = join(out, as), here = statSync(to, { throwIfNoEntry: false }), own = statSync(file);
      if (here && here.ino === own.ino && here.dev === own.dev) {
        throw problem('file.own', "the folder holds the owner's own file under this name", { where: as });
      }
      writeFileSync(to, bytes);
      return to;
    };
    const made = put('rich.glb', rich);
    put('report.json', `${JSON.stringify(report, null, 1)}\n`);
    const found = (code) => report.findings.find((f) => f.code === code);
    return {
      file: made,
      made: {
        told: inOneLine(report.source, report.rich, !!found('up.assumed'), found('blender.left-out'), found('movement.dropped')),
        file: made,
        size: sizeWords(report.source),
        found: tell(report.findings),
        changed: change(report.source, report.rich),
        did: tell(report.changed),
        true_to: trueTo(report.rich),
      },
    };
  } catch (e) {
    return { stop: stopped(e) };
  }
}
