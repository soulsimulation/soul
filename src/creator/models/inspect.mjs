// What a file is, held against the world's limits, before anything is changed: numbers and codes, no words (words.mjs has those).
import { LIKELY, LIMITS } from './limits.mjs';
import { boxOf, trianglesOf } from './model.mjs';
import { finding } from './problem.mjs';

const UNITS = { m: 1, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048 };
/** What the owner may say of a file: its height in metres, its unit, which way is up, that it may stand still. */
export function answersOf({ height, unit, up, still = false, 'without-pictures': without = false } = {}) {
  return { height: height === undefined ? undefined : Number(height), unit, scale: unit === undefined ? 1 : UNITS[unit], up, still, without };
}

/** `{ facts, findings, asks }` of a model as read. `asks`: the findings that only the owner can answer, and has not. */
export function inspected(model, given = answersOf()) {
  const [lo, hi] = boxOf(model.pieces),
    up = given.up ?? 'y',
    raw = hi.map((x, i) => (x - lo[i]) * (given.unit ? given.scale : model.unitScale ?? 1)),
    size = up === 'z' ? [raw[0], raw[2], raw[1]] : up === 'x' ? [raw[1], raw[0], raw[2]] : raw;
  if (given.height) {
    const k = given.height / size[1];
    for (let i = 0; i < 3; i++) size[i] *= k;
  }
  const triangles = trianglesOf(model.pieces),
    used = new Set(model.pieces.map((p) => p.material)),
    side = Math.max(0, ...model.pictures.map((p) => Math.max(p.width, p.height))),
    points = model.pictures.reduce((s, p) => s + p.width * p.height, 0),
    heavy = Math.max(0, ...model.pictures.map((p) => p.bytes.length)),
    largest = Math.max(...size);
  const findings = model.notes.filter((f) => f.code !== 'up.assumed' || !given.up),
    over = (code, measured, limit, more) => {
      if (measured > limit) findings.push(finding(code, measured, { limit, ...more }));
    };
  over('file.bytes', model.bytes, LIMITS.bytes);
  over('triangles', triangles, LIMITS.triangles);
  over('picture.side', side, LIMITS.side);
  over('picture.bytes', heavy, LIMITS.pictureBytes);
  over('picture.count', model.pictures.length, LIMITS.pictures);
  over('picture.points', points, LIMITS.points);
  over('materials.many', used.size, 16);
  for (const p of model.pictures) {
    if (p.bytes.length && p.kind !== 'png' && p.kind !== 'jpeg') {
      findings.push(finding('picture.kind', p.kind, { where: p.name, fixed_by_convert: 'ask', answer: '--without-pictures' }));
    }
  }
  const bare = model.pieces.filter((p) => !p.towards).length;
  if (bare) findings.push(finding('normals.missing', bare));
  if (!(largest >= LIKELY[0] && largest <= LIKELY[1])) {
    findings.push(finding('size.unlikely', Math.round(largest * 1e4) / 1e4, { limit: LIKELY, fixed_by_convert: 'ask', answer: '--height <metres>' }));
  }
  const answered = {
    'size.unlikely': given.height !== undefined || given.unit !== undefined,
    'movement.dropped': given.still,
    'picture.kind': given.without,
    'picture.missing': given.without,
  };
  return {
    facts: {
      bytes: model.bytes,
      kind: model.kind,
      ...(model.files?.length ? { files: model.files } : {}),
      size_m: size.map((x) => Math.round(x * 1000) / 1000),
      triangles,
      draws: model.pieces.length,
      materials: used.size,
      points,
      pictures: model.pictures.map((p) => [p.width, p.height]),
    },
    findings,
    asks: findings.filter((f) => f.fixed_by_convert === 'ask' && !answered[f.code]),
  };
}
