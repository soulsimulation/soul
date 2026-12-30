// soulsimulation/soulsimulation#10670: what the check of a model found, and what making it light changed, in plain words
// for its owner. The check and the converter speak in codes and numbers only (`{ code, measured, limit?, where?,
// fixed_by_convert }`); every sentence is here. A code without words fails words.test.mjs.
//
// Each finding becomes `{ code, found, next }`: what it is and what it costs, then who does what about it. `next` follows
// `fixed_by_convert`: true, the tool does it by itself; 'ask', only the owner knows, and it names the word that answers;
// false, it is the owner's to change in the program the model was made in, or to accept.

const n = (v) => Number(v).toLocaleString('en');
const mb = (bytes) => `${(bytes / 1e6).toFixed(bytes < 9.95e6 ? 1 : 0)} MB`;
const bytes = (v) => (v < 1e5 ? `${n(Math.max(1, Math.round(v / 1000)))} kB` : mb(v));
const metres = (v) => (v < 0.01 ? `${n(+(v * 1000).toPrecision(2))} mm` : v < 1 ? `${n(+(v * 100).toPrecision(2))} cm` : `${n(+v.toPrecision(3))} m`);
const many = (v, one, more = `${one}s`) => `${n(v)} ${v === 1 ? one : more}`;
/** A picture's, a material's or a mesh's name inside the file, never a path. */
const named = (f, what) => (f.where ? `the ${what} "${String(f.where).split(/[\\/]/).pop().slice(0, 60)}"` : `a ${what}`);
/** One material by its name, or "each of 7 materials (Paint, Rubber, …)": the sentence after it is the same for both. */
const material = (
  f,
) => (f.measured > 1 && f.where
  ? `each of ${n(f.measured)} materials (${String(f.where).slice(0, 80)}${f.measured > String(f.where).split(', ').length ? ', …' : ''})`
  : f.where
  ? `the material "${String(f.where).slice(0, 60)}"`
  : 'a material');
const cap = (s) => s[0].toUpperCase() + s.slice(1);
/** What was left out of a Blender file: the first three by name, the rest counted (blender.mjs). */
const leftOut = (f) => `${f.where}${f.measured > 3 ? ` and ${n(f.measured - 3)} more` : ''}`;
/** What pictures of so many points take on a graphics card, with their smaller copies. */
export const onCard = (points) => Math.round((points * 4 * 4) / 3);

const gb = (v) => `${n(Math.ceil(v / 1e9))} GB`;
/** Said before the work starts, when it is long (limits.mjs `needsOf`): null for what takes a few seconds. */
export function ahead({ seconds, memory }) {
  if (seconds < 15 && memory < 2e9) return null;
  const time = seconds < 60 ? `${Math.max(Math.ceil(seconds / 10) * 10, 10)} seconds` : many(Math.ceil(seconds / 60), 'minute');
  return `Making it light on this computer takes about ${time} and up to ${gb(memory)} of memory, longer on a slow computer: let this command run to its end. Nothing is sent meanwhile.`;
}

/** By code: `found(finding)`, and `next` for each answer `fixed_by_convert` may give. */
export const WORDS = {
  'file.bytes': {
    found: (f) => `The file is ${mb(f.measured)}; a world takes at most ${mb(f.limit)}, because everyone who visits downloads it.`,
    true: 'The tool makes it smaller: fewer triangles, smaller pictures.',
  },
  triangles: {
    found: (f) =>
      `It has ${n(f.measured)} triangles; a world takes at most ${n(f.limit)}. Every one is drawn again in every picture, for everyone who looks.`,
    true: 'The tool takes away the ones that matter least and tells you, in millimetres, how far the outline moved.',
  },
  'picture.side': {
    found: (f) => `${cap(named(f, 'picture'))} is ${n(f.measured)} points on its longer side; a world takes at most ${n(f.limit)}.`,
    true: 'The tool makes it smaller.',
  },
  'picture.bytes': {
    found: (f) => `${cap(named(f, 'picture'))} is ${bytes(f.measured)}; a world takes at most ${bytes(f.limit)} for one picture.`,
    true: 'The tool saves it again, smaller.',
  },
  'picture.count': {
    found: (f) => `It brings ${many(f.measured, 'picture')}; a world takes at most ${n(f.limit)} in one model.`,
    true: 'The tool leaves out the ones nothing uses, keeps equal ones once and drops the least important.',
  },
  'picture.points': {
    found: (f) =>
      `Unpacked, all its pictures together take ${mb(onCard(f.measured))} on the graphics card, however small the file is; a world takes at most ${
        mb(onCard(f.limit))
      }.`,
    true: 'The tool makes them smaller, the colour last.',
  },
  'picture.kind': {
    found: (f) => `${cap(named(f, 'picture'))} is ${f.measured ? `of the kind ${f.measured}` : 'of another kind'}; a world takes only PNG and JPEG.`,
    ask:
      'Save it as PNG or JPEG in the program the model was made in, and export the model again; or go on without it (--without-pictures): what it covers is then plain.',
    true: 'The tool saves it as a JPEG, or as a PNG where it is see-through.',
    false: 'Save it as PNG or JPEG in the program the model was made in, and export the model again.',
  },
  'picture.left-out': {
    found: (f) =>
      `${cap(named(f, 'picture'))} could not be read${
        f.measured ? ` (it is of the kind ${f.measured})` : ''
      } and was left out; that part is one plain colour.`,
    false: 'Save it as PNG or JPEG in the program the model was made in, and export the model again.',
  },
  'picture.unreadable': {
    found: (f) => `${cap(named(f, 'picture'))} is broken and can't be read; that part is one plain colour.`,
    false: 'Open it in a picture program, save it again and put it back.',
  },
  'picture.damaged': {
    found: (f) => `${cap(named(f, 'picture'))} ends too early: its lower part is missing.`,
    false: 'It was used as far as it goes. A whole copy of it would be better.',
  },
  'picture.odd-jpeg': {
    found: (f) => `${cap(named(f, 'picture'))} is a JPEG of a rare kind, often one made for print.`,
    false: 'Save it as an ordinary JPEG or PNG in a picture program, and put it back.',
  },
  'picture.too-large': {
    found: (f) => `${cap(named(f, 'picture'))} has more than 268 million points, too many to open safely here.`,
    false: 'Make it smaller in a picture program: 2,048 points on the longer side is all a world shows.',
  },
  'picture.second-layout': {
    found: (f) => `${cap(material(f))} lays its pictures over the shape in two different ways; a world's page knows one.`,
    true: 'The tool keeps the colour and leaves out the pictures laid the other way.',
  },
  'mesh.packed': {
    found: (f) => `Its shape is packed${f.where ? ` (${f.where})` : ''}; a world refuses that, because it can't tell the true size before unpacking.`,
    true: 'The tool unpacks it.',
    false: 'Export it again without compression of the shape.',
  },
  'size.unlikely': {
    found: (f) =>
      `Its longest side would be ${metres(f.measured)}, which is unlikely for a thing in a world. Often the file counts in centimetres or inches.`,
    ask: 'Say how high it really is, in metres (--height 1.8), or which unit the file counts in (--unit cm).',
  },
  'size.flat': {
    found: () => 'It is flat: it has no height that could be set.',
    false: 'If it should stand up, say which way is up (--up z); else give its unit instead of a height (--unit cm).',
  },
  'materials.many': {
    found: (f) => `It has ${many(f.measured, 'material')}, and each is drawn on its own, so it costs as much as ${many(f.measured, 'thing')}.`,
    true: 'The tool joins equal ones, and puts plain colours together in one.',
  },
  'material.old-shine': {
    found: (f) => `${cap(material(f))} says how it shines in the old way, which this light can't use.`,
    true: 'The tool turns it into roughness and metal.',
  },
  'material.unlit': {
    found: (f) => `${cap(material(f))} takes no light: it would be as bright at night as at noon.`,
    true: "The tool lets it take the world's light.",
  },
  'material.unsaid': {
    found: (f) => `${cap(material(f))} does not say whether it is metal, and by the letter that means bare metal, nearly black indoors.`,
    true: 'The tool takes it as plain and dull. If it is metal, write a metallicFactor of 1 and a roughness.',
  },
  'normals.missing': {
    found: () => 'The file does not say how its surfaces are meant to catch the light; they would look faceted.',
    true: 'The tool works it out from the shape: soft where it bends gently, sharp at edges.',
  },
  'surface.not-see-through': {
    found: (f) => `${cap(material(f))} is marked as see-through but is solid everywhere.`,
    true: 'The tool makes it plainly solid, which is quicker to draw and looks the same.',
  },
  'surface.half-metal': {
    found: (f) => `${cap(material(f))} is half metal, half not, which no real surface is.`,
    true: 'The tool makes it one or the other, whichever is nearer.',
  },
  'surface.mirror': {
    found: (f) => `${cap(material(f))} is as smooth as a perfect mirror.`,
    true: 'The tool makes it a very little rougher, as real polished things are.',
  },
  'surface.too-black': {
    found: (f) => `${cap(material(f))} is blacker than any real thing, and would look like a hole.`,
    true: 'The tool lifts it to the black of coal.',
  },
  'surface.glow': {
    found: (f) => `${cap(material(f))} glows so strongly that it would be a white patch.`,
    true: 'The tool turns the glow down to what a lamp has here.',
  },
  'surface.see-through': {
    found: (f) => `${cap(material(f))} is see-through. Such surfaces are drawn after everything else, so many of them in a row are slow.`,
    true: 'The tool makes it thin clear glass, and solid where nothing shows through.',
    false: 'It stays as it is.',
  },
  'movement.dropped': {
    found: (f) => `It has bones or movements${f.measured ? ` (${many(f.measured, 'movement')})` : ''}, and making it lighter can't keep them yet.`,
    ask:
      'If it may stand still in its first pose, say so: --still. To keep the movement, make the file fit the limits in the program it was made in.',
  },
  'mesh.copies-left-out': {
    found: () => 'It has things that are drawn many times from one shape, and those copies are not read yet.',
    false: 'They are missing in the result. Turn them into ordinary shapes in the program it was made in, and export it again.',
  },
  'needs.parts': {
    found: (f) => 'No single file of the size a world takes can hold it and still look like it.',
    false: 'It is better as several things: cut it into parts in the program it was made in, and bring each one in.',
  },
  'file.failed': {
    found: () => 'The light version came out broken, and was thrown away.',
    false: 'Tell the makers of the client which program made the file; meanwhile bring it in parts.',
  },
  'file.own': { found: (f) => `The folder already holds your own file "${f.where}".`, false: 'Name another folder with --out.' },
  'file.none': { found: (f) => `There is no file ${f.where ? `"${f.where}"` : 'of that name'} here.`, false: 'Look at the name and the folder.' },
  'file.kind': {
    found: (f) => `${f.where ? `A .${f.where} file` : 'This file'} is not one the tool reads.`,
    false: 'It reads GLB, glTF, OBJ, Blender and FBX files: export the model as one of them, best as a GLB.',
  },
  'file.too-large': {
    found: (f) => `The file is ${mb(f.measured)}; the tool opens at most ${mb(f.limit)}.`,
    false: 'Export a smaller one, or cut the model into parts.',
  },
  'file.empty': {
    found: () => 'The file holds no surfaces, only points, lines or nothing at all.',
    false: 'Check in the program it was made in that the shapes are chosen when you export.',
  },
  'file.unreadable': { found: () => 'The file is broken or cut short.', false: 'Copy or export it again.' },
  'file.old-gltf': { found: () => 'It is a glTF of the first version, which is no longer in use.', false: 'Export it again as glTF 2 or GLB.' },
  'picture.missing': {
    found: (f) => {
      const name = f.where ? String(f.where).split(/[\\/]/).pop().slice(0, 60) : '';
      return `The model names ${
        /\.mtl$/i.test(name) ? `the list of its colours, "${name}"` : name ? `the picture "${name}"` : 'a picture'
      }, and it is not beside it.`;
    },
    ask: 'Put it in the folder of the model and adopt it again, or go on without it (--without-pictures): what it covers is then plain.',
  },
  'picture.stood-in': {
    found: (f) => `The model names the picture "${f.where}"; it is not there, and ${f.taken ? `"${f.taken}"` : 'one'} of the same name was taken for it.`,
    false: 'If that is another picture, put the right one beside the model and adopt it again.',
  },
  'picture.mask-apart': {
    found: (f) => `${cap(material(f))} says in a picture of its own where it is see-through.`,
    false: 'That picture is not read yet, so the part is solid. Export the model with the see-through parts inside the colour picture (PNG).',
  },
  'picture.bump': {
    found: (f) => `${cap(material(f))} has a grey height picture for its fine relief.`,
    false: 'It is not read yet, so that part is smooth. A relief picture of the usual blue kind (a normal map) is kept.',
  },
  'file.part-missing': {
    found: (f) =>
      `The model asks for ${f.where ? `"${String(f.where).split(/[\\/]/).pop().slice(0, 60)}"` : 'another file'}, and it is not beside it.`,
    false: 'Put it in the folder of the model and adopt it again, or export the model with everything inside.',
  },
  'up.assumed': {
    found: () => 'The file does not say which way is up; it was read with y up.',
    false: 'Look at it in the world. If it lies on its side, adopt it again with --up z.',
  },
  'needs.blender': {
    found: (f) => `${f.where ? `A .${f.where} file` : 'This file'} is read with Blender, and no Blender was found on this computer.`,
    false: 'Install Blender (free, blender.org) and try again, or export the model as a GLB from the program it was made in.',
  },
  'blender.unknown-part': {
    found: (f) => `Only what belongs to the model itself is taken from a Blender file, and of this in it that is not certain: ${f.where || 'a part'}.`,
    false:
      'In Blender, on a copy: turn what shapes it into plain surfaces (Object > Apply > Visual Geometry to Mesh; a text: Object > Convert > Mesh), take out the rest, save, and adopt that; or export a GLB.',
  },
  'blender.left-out': {
    found: (f) =>
      `Left out of the Blender file: ${leftOut(f)}. Only what surely belongs to the model itself is taken from it, and of ${f.measured > 1 ? 'these' : 'this'} that is not certain.`,
    false:
      'Look at the light file. If its shape is wrong without it: in Blender, on a copy, make plain surfaces of it (Object > Apply > Visual Geometry to Mesh), save, and adopt that.',
  },
  'blender.too-long': {
    found: () => 'Blender took too long to read the file, and was stopped.',
    false: 'Open it in Blender yourself, leave out what is not needed (hidden parts, fine modifiers), and export it as a GLB.',
  },
  'blender.failed': {
    found: () => "Blender could not read the file; it may be damaged, or made by a newer Blender than this computer's.",
    false: 'Open it in the program it was made in and export it as a GLB.',
  },
  'material.made-by-rule': {
    found: (f) => `${cap(material(f))} makes its colours by a rule inside Blender, and no picture holds them.`,
    false: 'It is one plain colour here. For the real look, bake it into a picture in Blender first, and adopt it again.',
  },
  'blender.stopped': {
    found: () => 'Blender is on this computer, but it stopped by itself before it had read anything.',
    false:
      'In the closed-off place an agent often works in, Blender may not be able to start: your owner may allow this one command outside it. Else export the model as a GLB from Blender.',
  },
  'file.outside': {
    found: (f) =>
      `The model asks for ${
        f.where ? `"${f.where}"` : 'another file'
      } in a way the tool never follows: it reads only pictures and data in the model's own folder.`,
    false: 'Export it again as one GLB with everything inside.',
  },
  'file.circle': {
    found: (f) => `Node ${f.where} of the model holds itself through the nodes below it, and nodes may not go round in a circle.`,
    false: 'Export it again.',
  },
  'file.memory': {
    found: (f) => `Making it light takes about ${gb(f.measured)} of memory; this computer has ${gb(f.limit)}.`,
    false: 'Export it with fewer triangles or smaller pictures, cut it into parts, or do this on a larger computer.',
  },
  'file.too-much': {
    found: (f) => `The file asks for more than the tool opens on this computer: ${f.where} (${n(f.measured)}, at most ${n(f.limit)}).`,
    false: 'Cut the model into parts in the program it was made in, and bring each one in.',
  },
};

/** One finding in words. An unknown code is said as it is, never hidden. */
export function wordsOf(f) {
  const w = WORDS[f.code];
  if (!w) {
    return {
      code: f.code,
      found: `The check found "${f.code}"${
        f.measured !== undefined ? ` (${f.measured}${f.limit !== undefined ? `, at most ${f.limit}` : ''})` : ''
      }.`,
      next: 'This client has no words for it: a newer one may.',
    };
  }
  return { code: f.code, found: w.found(f), next: w[String(f.fixed_by_convert ?? false)] ?? w.false ?? w.true ?? w.ask };
}

/**
 * All findings for an owner, the most pressing first: what waits for their answer, what the tool can't do, what it does by
 * itself. Findings of one code are one entry with how many (`times`): 40 pictures too large are not 40 sentences.
 */
export function tell(findings) {
  const rank = (f) => (f.fixed_by_convert === 'ask' ? 0 : f.fixed_by_convert === true ? 2 : 1), by = new Map();
  for (const f of findings) {
    const key = `${f.code} ${f.fixed_by_convert}`, had = by.get(key);
    if (!had) by.set(key, { f, times: 1 });
    else {
      had.times++;
      if (Number(f.measured) > Number(had.f.measured)) had.f = f;
    } // the worst one is told
  }
  return [...by.values()].sort((a, b) => rank(a.f) - rank(b.f)).map(({ f, times }) => {
    const w = wordsOf(f);
    return times > 1 ? { ...w, times, found: `${w.found} ${many(times - 1, 'other')} like it.` } : w;
  });
}

/**
 * One line for each number that changed: the check's `facts` before, a result's `report` after (`report.source` and
 * `report.rich` of a conversion). Pictures are `[wide, high]` each.
 */
export function change(before, after) {
  const points = (l) => l?.reduce((sum, [w, h]) => sum + w * h, 0);
  const row = (
    what,
    a,
    b,
    say,
  ) => (a === undefined || b === undefined ? null : a === b ? `${what}: ${say(a)}, unchanged` : `${what}: ${say(a)} to ${say(b)}`);
  return [
    row('File', before.bytes, after.bytes, bytes),
    row('Triangles', before.triangles, after.triangles, n),
    row('Drawn in', before.draws, after.draws, (v) => many(v, 'part')),
    row('Pictures', before.pictures?.length, after.pictures?.length, n),
    row('Pictures on the graphics card', points(before.pictures), points(after.pictures), (p) => (p ? bytes(onCard(p)) : 'none')),
  ].filter(Boolean);
}

/**
 * What was changed, for the owner, in one line: the file, its shape, its pictures, and by how much the outline is off.
 * Only what changed is named.
 */
export function inOneLine(before, after, sideways = false, left = null, moves = null) {
  const { most_mm: most, nearly_all_mm: nearly } = after.outline,
    off = (v) => (v < 1 ? 'less than 1 mm' : v < 1000 ? `${n(+v.toPrecision(2))} mm` : `${n(+(v / 1000).toPrecision(2))} m`),
    parts = [`${bytes(before.bytes)} to ${bytes(after.bytes)}`];
  if (after.triangles < before.triangles) parts.push(`${n(before.triangles)} to ${n(after.triangles)} triangles`);
  if (before.pictures.length) {
    const side = (l) => Math.max(0, ...l.flat());
    if (after.pictures.length !== before.pictures.length) parts.push(`${many(before.pictures.length, 'picture')} to ${n(after.pictures.length)}`);
    if (after.pictures.length && side(after.pictures) < side(before.pictures)) {
      parts.push(`pictures at most ${n(side(after.pictures))} points a side, before ${n(side(before.pictures))}`);
    }
  }
  const beside = before.files?.length
      ? `, read with ${before.files.slice(0, 4).join(', ')}${before.files.length > 4 ? ` and ${before.files.length - 4} more` : ''}`
      : '',
    turn = sideways ? ' The file does not say which way is up: if it lies on its side, adopt it again with --up z.' : '',
    out = left ? ` Left out: ${leftOut(left)}.` : '',
    still = moves?.measured ? ' It stands still: its movement is left out, because making it lighter cannot keep that yet.' : '';
  return `Made ${before.kind === 'glb' || !before.kind ? 'light' : 'into a GLB'} on this computer${beside}: ${parts.join('; ')}. The outline is ${
    off(nearly)
  } off nearly everywhere, ${off(most)} at worst. Your own file is unchanged.${out}${still}${turn}`;
}

/** How true the result is, from its report: how far the outline moved, and from where nobody can see it. */
export function trueTo({ outline, unseen_from_m: from, coarse }) {
  const mm = (v) => (v < 1 ? 'less than 1 mm' : `${n(+v.toPrecision(2))} mm`);
  const shift = outline.most_mm < 1
    ? 'The outline is nowhere more than 1 mm off the original.'
    : `Nearly everywhere the outline is ${mm(outline.nearly_all_mm)} off the original (at worst ${mm(outline.most_mm)}).`;
  return `${shift}${from >= 0.5 ? ` From about ${n(from)} m away one hardly sees it.` : ''}${
    coarse ? ' Close up it looks coarser than the original.' : ''
  }`;
}

/** The size it will have, always told: only the owner knows whether a thing 90 m high is a tower or a chair in centimetres. */
export const sizeWords = ({ size_m: [wide, high, deep] }) =>
  `In the world it is ${metres(wide)} wide, ${metres(high)} high and ${metres(deep)} deep. If that is wrong: --height 1.8 (metres), or --unit cm.`;
