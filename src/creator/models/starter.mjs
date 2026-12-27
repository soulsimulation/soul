// A well, as an example: change it into what your owner asked for. Metres and degrees; y is up, +z the front; the ground is y 0.
import { around, box, dice, join, lathe, lump, make, metal, rod, row, scales, skin, stone, tube, wood } from './making.mjs';

// What it is covered with. A ready skin takes a colour; `skin` draws one of your own: a colour, how high, how rough at each spot.
const oak = wood('#7a5636'), wall = stone('#8c867a', { blocks: 5, moss: 0.5 }), iron = metal('#4a4a4c'), shingles = scales('#6b5140', { edge: '#4a382c', n: 6, size: 0.9 });
const rope = skin('rope', { size: 0.06, points: 64, draw: (u, v, t) => ({ colour: t.shade('#b0966a', 0.6 + 0.4 * Math.abs(Math.sin((u + v) * Math.PI))), high: 0.003 * Math.abs(Math.sin((u + v) * Math.PI)) }) });
const water = skin('water', { colour: '#2f4f55', rough: 0.08 }), chance = dice(4);

// A ring of stone: its outline up the outside, over the edge and down the inside, turned once around.
const ring = lathe([[0.62, 0], [0.62, 0.62], [0.66, 0.64], [0.66, 0.74], [0.44, 0.74], [0.44, 0.05], [0, 0.05]], { sides: 36, skin: wall }).rough(0.012, 0.2);
const posts = box(0.1, 2.24, 0.12, { skin: oak }).at(0.58, 0, 0).mirror();
// A roof side: a slab for the boards under it and rows of shingles that lie over one another.
const side = join(box(1.6, 0.03, 0.86, { skin: oak }), row(5, [0, 0.012, 0.17], (i) => box(1.64, 0.02, 0.22, { skin: shingles }).turn(0, 6).at(0, 0.03, 0))).turn(0, 38).at(0, 2.02, 0.32);
// Where the two sides cross at the ridge their ends would lie in one plane and flicker: one is a little shorter.
const roof = join(side, side.turn(180).scale(0.99, 1, 1), tube([[-0.86, 2.31, 0], [0.86, 2.31, 0]], 0.07, { skin: oak }));
// The roller with its rope and crank, and a bucket that hangs over the edge of the water.
const roller = join(tube([[-0.6, 1.5, 0], [0.6, 1.5, 0]], 0.09, { smooth: 1, skin: oak }), tube([[0.6, 1.5, 0], [0.78, 1.5, 0], [0.78, 1.24, 0], [0.94, 1.24, 0]], 0.03, { skin: iron }),
  tube(Array.from({ length: 60 }, (_, i) => [-0.15 + i * 0.005, 1.5 + 0.06 * Math.cos(i * 0.9), 0.06 * Math.sin(i * 0.9)]), 0.024, { smooth: 1, sides: 6, skin: rope }), tube([[0.1, 1.5, 0.06], [0.1, 1.02, 0.05]], 0.024, { smooth: 1, sides: 6, skin: rope }));
const bucket = join(lathe([[0, 0], [0.11, 0], [0.14, 0.24], [0.125, 0.24], [0.1, 0.02], [0, 0.02]], { sides: 20, skin: oak }), [0.05, 0.18].map((y) => lathe([[0.121 + y * 0.12, 0], [0.128 + y * 0.12, 0], [0.128 + y * 0.12, 0.025], [0.121 + y * 0.12, 0.025]], { sides: 20, skin: iron }).at(0, y, 0)),
  tube([[-0.135, 0.22, 0], [-0.1, 0.37, 0], [0, 0.43, 0], [0.1, 0.37, 0], [0.135, 0.22, 0]], 0.014, { skin: iron })).at(0.1, 0.62, 0.05);
const stones = around(9, (i) => lump(chance(0.08, 0.16), 0.07, 0.1, { seed: i, skin: stone('#8c867a', { moss: 0.8 }) }).at(0, -0.02, chance(0.72, 0.85)), { from: 20, to: 330 });

make('well', join(ring, rod(0.45, 0.02, { skin: water }).at(0, 0.4, 0), posts, roof, roller, bucket, stones), { about: 'a stone well with a shingled roof, a bucket on its rope' });
