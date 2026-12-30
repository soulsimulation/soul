// soulsimulation/soulsimulation#11620: houses with rooms inside their storeys, for the tests that build, furnish and walk through them.
import { readdirSync, readFileSync } from 'node:fs';

/** Twelve houses as people ask for them. */
export const HOUSES = {
  family: { size: [10, 8], storeys: [['kitchen', 'hall', 'bedroom', 'bedroom'], ['studio', 'bath']] },
  flat: { size: [9, 7], storeys: [['living room', 'kitchen', 'bedroom', 'bathroom']] },
  two: { size: [6, 5], storeys: [['kitchen', 'bedroom']] },
  town: { size: [7, 10], storeys: [['hall', 'living room', 'kitchen'], ['landing', 'bedroom', 'bedroom', 'bath'], ['studio', 'store']] },
  corner: { polygon: [[-6, 6], [6, 6], [6, -1], [0, -1], [0, -7], [-6, -7]], storeys: [['hall', 'kitchen', 'living room', 'bath'], ['landing', 'bedroom', 'bedroom', 'bath']] },
  attic: { size: [8, 8], storeys: [['hall', 'kitchen', 'living room'], 'attic'] },
  cafe: { size: [12, 8], storeys: [['cafe', 'kitchen', 'store', 'toilet']], doors: [{ wide: 1.4 }, { side: 'back' }] },
  school: { size: [16, 10], storeys: [['hall', 'classroom', 'classroom', 'classroom', 'office', 'toilet']], roof: 'flat' },
  inn: { size: [14, 10], storeys: [['lobby', 'dining room', 'kitchen', 'office'], ['corridor', 'guest room', 'guest room', 'guest room', 'guest room', 'bath']] },
  clinic: { size: [11, 9], storeys: [{ rooms: ['entrance', 'waiting room', 'exam room', 'exam room', 'bath'], high: 3.4 }], roof: 'flat' },
  artist: { size: [7, 7], storeys: [['studio', 'kitchen'], ['bedroom', 'bath']] },
  villa: { size: [13, 9], storeys: [['hall', 'living room', 'dining room', 'kitchen', 'bath'], ['hall', 'bedroom', 'bedroom', 'bedroom', 'bath', 'library']] },
};

const S = '0'.repeat(32), hex = (t) => ({ hex: Buffer.from(t).toString('hex') });
const pose = (frame, at = [0, 0, 0]) => ({ frame, at, orientation: [1 << 30, 0, 0, 0], support: { which: 1, node: frame, height: 0 } });
/** The library's records by kind, as the kit has them. */
export const library = () => {
  const dir = new URL('../kit/share/content/kinds/', import.meta.url);
  return Object.fromEntries(readdirSync(dir).flatMap((d) => readdirSync(new URL(`${d}/`, dir)).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(`${d}/${f}`, dir), 'utf8')))).map((e) => [e.kind, e]));
};
/** The library as a world's pinned kinds: each thing takes things in the slots its record has for them. */
export const pinnedOf = (all) => Object.fromEntries([...Object.keys(all), 'eden:room'].map((k) => {
  const slots = Object.fromEntries(Object.values(all[k]?.slots ?? {}).map((s, i) => [i + 1, [s.admits]]));
  return [`${k}@1`, k === 'eden:room' ? { owner: 'room', admits: ['thing'], slots: {} } : { owner: 'thing', admits: Object.values(slots).some(([a]) => a === 'thing') ? ['thing'] : [], slots }];
}));
/** The rows of one `kind` with the `building` section `b` as the world puts it down, `<32 zeros>-2`: a floor a level, its rooms, their
 *  doorways and windows, its stairs. */
export function putDown(b, kind) {
  const id = (n) => `${S}-${n}`, ids = Object.fromEntries(b.rooms.map((r, i) => [r.id, id(10 + i)]));
  const turned = (mdeg) => { const a = (mdeg / 1000) * (Math.PI / 360); return [Math.round(Math.cos(a) * 2 ** 30), 0, Math.round(Math.sin(a) * 2 ** 30), 0]; };
  return [
    { id: id(1), kind: 'eden:ground@1', parent: null, fields: {} },
    { id: id(2), kind: `${kind}@1`, parent: id(1), fields: { 2: hex(b.def ?? kind) }, pose: pose(id(1)) },
    ...[...new Set(b.rooms.map((r) => r.floor))].map((level) => ({ id: id(50 + level), kind: 'eden:floor@1', parent: id(2), pose: pose(id(2)),
      fields: { 5: level, 14: b.floors.filter((f) => f.level === level).map((f) => [f.y, f.polygon]), 21: (b.stairs ?? []).filter((s) => s.from === level).map((s, i) => [{ id: id(200 + i) }, 'eden:stairs', s.to, s.width, s.y0, s.y1, s.path]) } })),
    ...b.rooms.map((r) => {
      const doors = b.openings.map((o, i) => ({ ...o, link: id(100 + i) })).filter((o) => o.kind === 'door' && o.from === r.id);
      return { id: ids[r.id], kind: 'eden:room@1', parent: id(50 + r.floor), pose: { ...pose(id(50 + r.floor), r.pose.slice(0, 3).map((v) => v * 1000)), orientation: turned(r.pose[3]) },
        fields: { 1: hex(`e_1/${r.id}`), 11: r.polygon, 22: doors.map((o) => [{ id: o.link }, 'eden:door', ...o.at, o.yaw, o.width, o.height]) },
        links: doors.map((o) => ({ id: o.link, type: 'eden:doorway', ends: [ids[r.id], ids[o.to] ?? id(1)], owner: 0 })) };
    }),
    ...b.openings.filter((o) => o.kind === 'window' && o.inRoom && ids[o.from]).map((o, i) => ({ id: id(500 + i), kind: 'eden:window@1', parent: ids[o.from], fields: {},
      pose: { ...pose(ids[o.from], [o.inRoom[0] * 1000, 0, o.inRoom[2] * 1000]), orientation: turned(o.inRoom[3]) } })),
  ];
}
