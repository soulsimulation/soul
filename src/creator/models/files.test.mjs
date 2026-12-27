// soulsimulation/soulsimulation#10670: glTF with files beside it, OBJ, and what goes through the owner's own Blender. A model
// from a stranger must not carry a file of the owner's into a world, nor hang or fill this computer.
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { ball, shapeGlb } from '../../../test/shape-glb.mjs';
import { adoptOf } from '../adopt.mjs';
import { DATA_KINDS, MODIFIERS, NODES } from './blender-known.mjs';
import { blenderHere } from './blender.mjs';
import { convert } from './convert.mjs';
import { openGlb } from './glb.mjs';
import { boxOf, trianglesOf } from './model.mjs';
import { writePng } from './png.mjs';
import { readModel } from './read.mjs';
import { inOneLine, tell } from './words.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-10670-files-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const posix = process.platform !== 'win32';
const red = writePng({ width: 4, height: 4, data: new Uint8ClampedArray(64).map((_, i) => (i % 4 === 0 || i % 4 === 3 ? 255 : 0)) });
let folders = 0;
/** A new folder with `files` in it. */
function folder(files) {
  const at = join(dir, `f${folders++}`, 'model');
  mkdirSync(at, { recursive: true });
  for (const [name, bytes] of Object.entries(files)) {
    if (name.includes('/')) mkdirSync(join(at, name.slice(0, name.lastIndexOf('/'))), { recursive: true });
    writeFileSync(join(at, name), bytes);
  }
  return at;
}
/** A glTF of a ball with its data and one picture beside it. */
function gltf(change = () => {}) {
  const { json, bin } = openGlb(
    shapeGlb([ball(12, { across: true })], [{ name: 'paint', pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }]),
  );
  json.buffers[0].uri = 'ball.bin';
  json.images = [{ uri: 'pictures/red%20paint.png' }];
  json.textures = [{ source: 0 }];
  change(json);
  return folder({ 'ball.gltf': JSON.stringify(json), 'ball.bin': bin, 'pictures/red paint.png': red });
}
const SQUARE = 'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\n';
const obj = (text, files = {}) => join(folder({ 'm.obj': text, ...files }), 'm.obj');
const code = (c) => (e) => {
  assert.equal(e.code, c, e.message);
  return true;
};

test('a glTF comes with the data and the pictures beside it, and what was read is told', async () => {
  const { rich, report } = await convert(join(gltf(), 'ball.gltf'), { light: false });
  assert.equal(openGlb(rich).json.images.length, 1);
  assert.deepEqual(report.source.files.sort(), ['ball.bin', 'pictures/red paint.png']);
  assert.match(inOneLine(report.source, report.rich), /^Made into a GLB on this computer, read with .*ball\.bin/);
});

test('a glTF names nothing but its own files: no other folder, no address, no hidden file, no link that leads out', async () => {
  for (
    const uri of [
      '../../secret.png',
      '/etc/hosts',
      'https://example.com/a.png',
      'file:///etc/hosts',
      '//example.com/a.png',
      '..\\..\\secret.png',
      '%2e%2e/%2e%2e/secret.png',
      '.env',
      '.private/a.png',
      'C:\\secret.png',
      'notes.txt',
      'a\0.png',
    ]
  ) {
    const at = gltf((j) => {
      j.images[0].uri = uri;
    });
    writeFileSync(join(at, '..', '..', 'secret.png'), red);
    writeFileSync(join(at, 'notes.txt'), 'mine');
    writeFileSync(join(at, '.env'), 'KEY=1');
    await assert.rejects(readModel(join(at, 'ball.gltf')), code('file.outside'), uri);
    const as = gltf((j) => {
      j.buffers[0].uri = uri;
    });
    await assert.rejects(readModel(join(as, 'ball.gltf')), code('file.outside'), `data: ${uri}`);
  }
});

test('a link beside the model that leads to a file elsewhere, or to a hidden one, is not followed', { skip: !posix }, async () => {
  for (const to of ['outside', 'hidden']) {
    const at = gltf((j) => {
      j.images[0].uri = 'paint.png';
    });
    const secret = to === 'outside' ? join(at, '..', 'secret.png') : join(at, '.secret.png');
    writeFileSync(secret, red);
    symlinkSync(secret, join(at, 'paint.png'));
    await assert.rejects(readModel(join(at, 'ball.gltf')), code('file.outside'), to);
  }
});

test('data that is not there stops it; a picture that is not there is asked about', async () => {
  const no = gltf((j) => {
    j.buffers[0].uri = 'gone.bin';
  });
  await assert.rejects(readModel(join(no, 'ball.gltf')), code('file.part-missing'));
  const at = gltf((j) => {
    j.images[0].uri = 'gone.png';
  });
  await assert.rejects(convert(join(at, 'ball.gltf'), { light: false }), (e) => e.code === 'ask.owner' && /gone\.png/.test(tell(e.asks)[0].found));
  await convert(join(at, 'ball.gltf'), { light: false, 'without-pictures': true });
});

test('an OBJ: corners, places on pictures, its colours and the picture beside it, though the list names the folder of its maker', async () => {
  const path = obj(`mtllib m.mtl\n${SQUARE}vt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\nusemtl red one\nf 1/1 2/2 3/3 4/4\nusemtl glass\nf -4 -3 \\\n -2\n`, {
    'm.mtl': 'newmtl red one\nKd 1 1 1\nmap_Kd -s 1 1 1 C:\\Users\\someone\\Desktop\\Red Paint.png\nnewmtl glass\nKd 0.5 0.5 0.5\nd 0.4\nNs 200\n',
    'red paint.PNG': red,
  });
  const m = await readModel(path);
  assert.equal(trianglesOf(m.pieces), 3);
  assert.deepEqual(boxOf(m.pieces), [[0, 0, 0], [1, 1, 0]]);
  assert.equal(m.materials[0].pictures.colour, 0);
  assert.equal(m.materials[1].see, 'through');
  assert.ok(Math.abs(m.materials[1].rough - 0.32) < 0.01, `${m.materials[1].rough}`);
  assert.deepEqual([...m.pieces[0].across.slice(0, 4)], [0, 1, 1, 1], 'a picture counts from below in an OBJ, from above in a GLB');
  assert.deepEqual(m.files.map((f) => f.toLowerCase()).sort(), ['m.mtl', 'red paint.png']);
  assert.ok(m.notes.some((n) => n.code === 'up.assumed'));
});

/** A download as they often come: the model in `source/`, its pictures in `textures/` beside it. `more`: other files, from the top. */
function download(files, more = {}) {
  const at = folder(Object.fromEntries([...Object.entries(files).map(([n, b]) => [`source/${n}`, b]), ...Object.entries(more)]));
  return { at, source: join(at, 'source') };
}
test('pictures in `textures/` beside `source/` are found, also in another kind than the model names, and that is told', async () => {
  const mtl = 'newmtl a\nmap_Kd C:\\work\\Wall.psd\nnewmtl b\nmap_Kd door.png\n', faces = `mtllib m.mtl\n${SQUARE}vt 0 0\nvt 1 0\nvt 1 1\nusemtl a\nf 1/1 2/2 3/3\nusemtl b\nf 1/1 3/2 4/3\n`;
  const blue = writePng({ width: 4, height: 4, data: new Uint8ClampedArray(64).map((_, i) => (i % 4 > 1 ? 255 : 0)) });
  const { source } = download({ 'm.obj': faces, 'm.mtl': mtl }, { 'textures/wall.tga': 'none', 'textures/wall.png': red, 'Textures 2/door.png': red, 'source/tex/Door.PNG': blue });
  const m = await readModel(join(source, 'm.obj'));
  assert.deepEqual(m.pictures.map((p) => [p.kind, p.bytes.equals(blue)]), [['png', false], ['png', true]]);
  assert.deepEqual(m.notes.filter((n) => /^picture/.test(n.code)).map((n) => [n.code, n.where, n.taken]), [['picture.stood-in', 'Wall.psd', 'wall.png']]);
  assert.match(tell(m.notes).find((x) => x.code === 'picture.stood-in').found, /"Wall\.psd"; it is not there, and "wall\.png"/);
  assert.deepEqual([...m.files].sort(), ['../textures/wall.png', 'm.mtl', 'tex/Door.PNG'], 'what was read is told');
  const { json, bin } = openGlb(shapeGlb([ball(12, { across: true })], [{ name: 'paint', pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }]));
  json.buffers[0].uri = 'ball.bin';
  json.images = [{ uri: 'pictures/red%20paint.jpg' }, { uri: '../textures/Red%20Paint.png' }];
  json.textures = [{ source: 0 }];
  const gl = download({ 'ball.gltf': JSON.stringify(json), 'ball.bin': bin }, { 'textures/Red Paint.png': red });
  const g = await readModel(join(gl.source, 'ball.gltf'));
  assert.deepEqual([g.pictures.map((p) => p.kind), g.notes.filter((n) => n.code === 'picture.stood-in').map((n) => n.taken)], [['png', 'png'], ['Red Paint.png']]);
  assert.deepEqual([...g.files].sort(), ['../textures/Red Paint.png', 'ball.bin']);
});

test("a model names no picture of the owner's: not in `Pictures/` beside it, not by a link, not hidden", async () => {
  const faces = `mtllib m.mtl\n${SQUARE}usemtl a\nf 1 2 3\n`, files = { 'm.obj': faces, 'm.mtl': 'newmtl a\nmap_Kd me.png\n' };
  for (const [name, more] of Object.entries({ Pictures: { 'Pictures/me.png': red }, images: { 'images/me.jpg': red }, hidden: { 'textures/.me.png': red }, other: { 'textures/me.txt': 'mine' } })) {
    const m = await readModel(join(download(files, more).source, 'm.obj'));
    assert.deepEqual([m.pictures.length, m.notes.filter((n) => n.code === 'picture.missing').length], [0, 1], name);
  }
  // Beside a folder of any other name nothing is looked for.
  const at = folder({ 'house/m.obj': faces, 'house/m.mtl': files['m.mtl'], 'textures/me.png': red });
  assert.equal((await readModel(join(at, 'house', 'm.obj'))).pictures.length, 0);
  if (!posix) return;
  const secret = join(folder({ 'me.png': red }), 'me.png');
  for (const link of ['file', 'folder']) {
    const { at: top, source } = download(files);
    if (link === 'file') mkdirSync(join(top, 'textures'));
    symlinkSync(link === 'file' ? secret : join(secret, '..'), link === 'file' ? join(top, 'textures', 'me.png') : join(top, 'textures'));
    assert.equal((await readModel(join(source, 'm.obj'))).pictures.length, 0, `a link as a ${link}`);
  }
});

test('a face with a dent is cut along its own edges', async () => {
  // An L: a fan from its first corner would cover the dent.
  const m = await readModel(obj('v 2 0 0\nv 2 1 0\nv 1 1 0\nv 1 2 0\nv 0 2 0\nv 0 0 0\nf 1 2 3 4 5 6\n')), { at, index } = m.pieces[0];
  let area = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [at[index[i + k] * 3], at[index[i + k] * 3 + 1]]),
      one = ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    assert.ok(one > 0, 'none turned over');
    area += one;
  }
  assert.equal(area, 3);
});

test('an OBJ built to do harm ends soon, in plain words', async () => {
  const from = Date.now();
  for (
    const [text, c] of [
      ['', 'file.empty'],
      ['v 1 2\nf 1 1 1\n', 'file.unreadable'],
      ['v 1 2 1e99\n', 'file.unreadable'],
      [`${SQUARE}f 1 2 99999999999999999999\n`, 'file.unreadable'],
      [`${SQUARE}f 1 2 -9\n`, 'file.unreadable'],
      [`${SQUARE}f 1 2 x\n`, 'file.unreadable'],
      [`${Array.from({ length: 25 }, (_, i) => `mtllib ${i}.mtl\n`).join('')}${SQUARE}f 1 2 3\n`, 'file.too-much'],
      [`${SQUARE}${Array.from({ length: 20_002 }, (_, i) => `usemtl m${i}\nf 1 2 3\n`).join('')}`, 'file.too-much'],
    ]
  ) await assert.rejects(readModel(obj(text)), code(c), text.slice(0, 40));
  // One corner with a hundred thousand places on a picture, and faces of many dents.
  const many = 100_000, places = Array.from({ length: many }, (_, i) => `vt ${i / many} 0`).join('\n');
  const one = await readModel(
    obj(`${SQUARE}${places}\n${Array.from({ length: many - 2 }, (_, i) => `f 1/${i + 1} 1/${i + 2} 2/${i + 3}`).join('\n')}\n`),
  );
  assert.equal(trianglesOf(one.pieces), many - 2);
  const star = Array.from({ length: 400 }, (_, i) => `v ${Math.cos(i * Math.PI / 200) * (1 + i % 2)} ${Math.sin(i * Math.PI / 200) * (1 + i % 2)} 0`)
    .join('\n');
  const face = `f ${Array.from({ length: 400 }, (_, i) => i + 1).join(' ')}\n`;
  assert.equal(trianglesOf((await readModel(obj(`${star}\n${face.repeat(500)}`))).pieces), 398 * 500);
  assert.ok(Date.now() - from < 20_000, `${Date.now() - from} ms`);
});

test("an OBJ names no file of the owner's: a list or a picture elsewhere counts as missing", async () => {
  const path = obj(`mtllib ../../list.mtl\nmtllib m.mtl\n${SQUARE}usemtl a\nf 1 2 3\n`, {
    'm.mtl': 'newmtl a\nmap_Kd ../../secret.png\nmap_Ke .env\n',
    '.env': 'KEY=1',
  });
  writeFileSync(join(path, '..', '..', '..', 'secret.png'), red);
  writeFileSync(join(path, '..', '..', '..', 'list.mtl'), 'newmtl a\n');
  const m = await readModel(path);
  assert.deepEqual(m.pictures, []);
  assert.deepEqual(m.files, ['m.mtl']);
  assert.equal(m.notes.filter((n) => n.code === 'picture.missing').length, 3);
});

/** A stand-in for Blender: a program of `lines` in sh, `$out` and `$told` as the workshop hands them over. */
function standIn(lines) {
  const path = join(folder({}), 'blender');
  writeFileSync(path, `#!/bin/sh\nwhile [ "$1" != "--" ]; do echo "$1" >> "$0.args"; shift; done\nout="$3"; told="$4"\npwd > "$0.where"\n${lines}\n`);
  chmodSync(path, 0o755);
  return path;
}
test("Blender and FBX files: only through a Blender that is here, with the file's own scripts off", { skip: !posix }, async () => {
  const file = join(folder({ 'lamp.blend': 'BLENDER' }), 'lamp.blend'), glb = join(folder({}), 'x.glb');
  writeFileSync(glb, shapeGlb([ball(12)], [{ name: 'paint' }]));
  await assert.rejects(readModel(file, { blender: null }), code('needs.blender'));
  const told = (o) => `cat > "$told" <<'X'\n${JSON.stringify({ made: [], gone: [], moves: 0, unit: 1, elsewhere: null, ...o })}\nX`;
  const good = standIn(`cp '${glb}' "$out"\n${told({ gone: ['x`\u202e.png'], left: ['node Import Text (Sign)', 'a', 'a', 'b', 'c'], unit: 0.01 })}`);
  const m = await readModel(file, { blender: good });
  assert.equal(m.unitScale, 0.01);
  assert.doesNotMatch(m.notes.find((n) => n.code === 'picture.missing').where, /[`\u202e]/);
  const left = m.notes.find((n) => n.code === 'blender.left-out');
  assert.match(tell([left])[0].found, /^Left out of the Blender file: node Import Text \(Sign\), a, b and 1 more\. /);
  const args = readFileSync(`${good}.args`, 'utf8').split('\n');
  for (const a of ['--background', '--factory-startup', '--disable-autoexec']) assert.ok(args.includes(a), a);
  assert.equal(existsSync(readFileSync(`${good}.where`, 'utf8').trim()), false, 'its folder is gone afterwards');
  for (
    const [lines, c] of [
      ['exit 3', 'blender.failed'],
      ['exit 0', 'blender.failed'],
      ['kill -SEGV $$', 'blender.stopped'],
      [`${told({ elsewhere: 'house.blend' })}`, 'file.part-missing'],
      [`cp '${glb}' "$out"\n${told({ unknown: 'node Import Text' })}`, 'blender.unknown-part'],
      ['sleep 30', 'blender.too-long'],
    ]
  ) await assert.rejects(readModel(file, { blender: standIn(lines), minutes: 0.02 }), code(c), lines);
});

test('only what belongs to the model itself is taken from a .blend: the lists hold nothing else', () => {
  const all = [NODES.GeometryNode, NODES.FunctionNode, NODES.ShaderNode, NODES.Node, MODIFIERS, DATA_KINDS].map((l) => l.trim().split(/\s+/));
  assert.ok(all[0].length > 200 && all[4].length > 50 && all[5].length > 30);
  assert.deepEqual(all.flat().filter((n) => /^Import|^Bake$|Simulation|CACHE|FLUID|OCEAN|^volumes$|^cache_files$/.test(n)), []);
});

test('looking for Blender does not stop at a folder one may not read', { skip: posix && process.getuid?.() !== 0 ? false : 'every folder can be read here' }, () => {
  const home = folder({}), shut = join(home, 'Applications'), was = process.env.HOME;
  mkdirSync(shut);
  chmodSync(shut, 0);
  process.env.HOME = home;
  try {
    assert.doesNotThrow(() => blenderHere({ PATH: shut }, 'darwin'));
    assert.equal(blenderHere({ PATH: shut, ProgramFiles: shut }, 'win32'), null);
  } finally {
    process.env.HOME = was;
    chmodSync(shut, 0o700);
  }
});

const real = blenderHere();
test('a picture in tiles is read like any other: only files beside the model', { skip: !real || !posix ? 'no Blender here' : false }, async () => {
  const at = folder({ 'one.png': red, 't.1001.png': red }), work = join(folder({ 't.png': red }), 'make.py');
  symlinkSync(join(work, '..', 't.png'), join(at, 't.1002.png'));
  writeFileSync(work, `
import bpy
for name in ('one', 't.1001'):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.mesh.primitive_cube_add()
    m = bpy.data.materials.new('Paint'); m.use_nodes = True; bpy.context.object.data.materials.append(m)
    n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(${JSON.stringify(at)} + '/' + name + '.png')
    if name != 'one': n.image.source = 'TILED'; len(n.image.tiles) > 1 or n.image.tiles.new(1002); n.image.filepath = ${JSON.stringify(at)} + '/t.1001.png'
    m.node_tree.links.new(n.outputs[0], next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Base Color'])
    bpy.ops.wm.save_as_mainfile(filepath=${JSON.stringify(at)} + '/' + name + '.blend')
`);
  const made = spawnSync(real, ['--background', '--factory-startup', '--python-exit-code', '3', '--python', work], { stdio: 'ignore', timeout: 60_000 });
  assert.equal(made.status, 0);
  const one = await readModel(join(at, 'one.blend')), tiles = await readModel(join(at, 't.1001.blend'));
  assert.deepEqual([one.pictures.length, one.notes.filter((n) => n.code === 'picture.missing').length], [1, 0]);
  assert.deepEqual([tiles.pictures.length, tiles.notes.filter((n) => n.code === 'picture.missing').map((n) => n.where)], [0, ['t.1001.png']]);
});

/** What `script` makes with the Blender that is here; `AT` in it is the folder given back. */
function madeHere(script) {
  const at = folder({}), work = join(folder({}), 'make.py');
  writeFileSync(work, `import bpy\nAT = ${JSON.stringify(at)}\n${script}`);
  const made = spawnSync(real, ['--background', '--factory-startup', '--python-exit-code', '3', '--python', work], {
    stdio: 'ignore',
    timeout: 60_000,
    env: { ...process.env, HOME: join(work, '..') }, // it keeps a small picture of each file it writes there
  });
  assert.equal(made.status, 0);
  return at;
}
test('an FBX with a lamp in it is read like any other', { skip: !real ? 'no Blender here' : false }, async () => {
  // The elder of Blender's two readers falls over a lamp in Blender 5.1.
  const at = madeHere(`
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_cube_add(size=2)
bpy.ops.object.light_add(type='POINT', location=(0, 0, 3))
bpy.ops.export_scene.fbx(filepath=AT + '/room.fbx', object_types={'MESH', 'LIGHT'})
`);
  const m = await readModel(join(at, 'room.fbx'));
  assert.equal(trianglesOf(m.pieces), 12);
  assert.deepEqual(boxOf(m.pieces).flat().map((x) => Math.round(x * 100) / 100), [-1, -1, -1, 1, 1, 1]);
});

test('a .blend and an FBX find their pictures in `textures/` beside `source/` too', { skip: !real ? 'no Blender here' : false }, async () => {
  const made = madeHere(`
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.mesh.primitive_cube_add(size=1)
m = bpy.data.materials.new('Paint'); m.use_nodes = True; bpy.context.object.data.materials.append(m)
i = bpy.data.images.new('wall', 4, 4); i.filepath_raw = AT + '/Wall.png'; i.file_format = 'PNG'; i.save(); i.source = 'FILE'; i.filepath = AT + '/Wall.psd'
n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = i
m.node_tree.links.new(n.outputs[0], next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Base Color'])
bpy.ops.wm.save_as_mainfile(filepath=AT + '/a.blend')
bpy.ops.export_scene.fbx(filepath=AT + '/a.fbx', path_mode='ABSOLUTE')
`);
  for (const file of ['a.blend', 'a.fbx']) {
    const { source } = download({ [file]: readFileSync(join(made, file)) }, { 'textures/wall.png': red });
    const m = await readModel(join(source, file));
    assert.deepEqual([m.pictures.length, m.notes.filter((n) => /^picture/.test(n.code)).map((n) => [n.code, n.where, n.taken])], [1, [['picture.stood-in', 'Wall.psd', 'wall.png']]], file);
    assert.deepEqual(m.files, ['../textures/wall.png'], `${file}: what was read is told`);
  }
});

test('of a .blend, a part that is not known is left out and told, and brings nothing in from this computer', { skip: !real || !posix ? 'no Blender here' : false }, async () => {
  const secret = join(folder({ 'secret.txt': 'KEY' }), 'secret.txt');
  const at = madeHere(`
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_cube_add(size=1); chair = bpy.context.object; chair.name = 'Chair'
chair.modifiers.new('Paint', 'DYNAMIC_PAINT')
bpy.ops.wm.save_as_mainfile(filepath=AT + '/chair.blend')
bpy.ops.mesh.primitive_cube_add(size=1, location=(3, 0, 0)); sign = bpy.context.object; sign.name = 'Sign'
t = bpy.data.node_groups.new('Letters', 'GeometryNodeTree'); t.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry'); t.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
start, text, curves, fill, join, end = [t.nodes.new(n) for n in ('NodeGroupInput', 'GeometryNodeImportText', 'GeometryNodeStringToCurves', 'GeometryNodeFillCurve', 'GeometryNodeJoinGeometry', 'NodeGroupOutput')]
text.inputs[0].default_value = ${JSON.stringify(secret)}
for a, b in ((text.outputs[0], curves.inputs[0]), (curves.outputs[0], fill.inputs[0]), (fill.outputs[0], join.inputs[0]), (start.outputs[0], join.inputs[0]), (join.outputs[0], end.inputs[0])): t.links.new(a, b)
sign.modifiers.new('Letters', 'NODES').node_group = t
smoke = bpy.data.volumes.new('Smoke'); smoke.filepath = ${JSON.stringify(secret)}; bpy.context.collection.objects.link(bpy.data.objects.new('Smoke', smoke))
bpy.ops.wm.save_as_mainfile(filepath=AT + '/room.blend')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_cube_add(size=1); cloth = bpy.context.object; cloth.name = 'Cloth'
t = bpy.data.node_groups.new('Fall', 'GeometryNodeTree'); t.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry'); t.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
start, into, out, end = [t.nodes.new(n) for n in ('NodeGroupInput', 'GeometryNodeSimulationInput', 'GeometryNodeSimulationOutput', 'NodeGroupOutput')]
into.pair_with_output(out)
for a, b in ((start.outputs[0], into.inputs['Geometry']), (into.outputs['Geometry'], out.inputs['Geometry']), (out.outputs['Geometry'], end.inputs[0])): t.links.new(a, b)
cloth.modifiers.new('Fall', 'NODES').node_group = t
bpy.ops.wm.save_as_mainfile(filepath=AT + '/fall.blend')
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(AT + '/room.blend', link=True) as (there, here): here.objects = ['Sign']
bpy.context.collection.objects.link(here.objects[0])
bpy.ops.wm.save_as_mainfile(filepath=AT + '/linked.blend')
`);
  const m = await readModel(join(at, 'room.blend')), left = m.notes.find((n) => n.code === 'blender.left-out');
  assert.equal(trianglesOf(m.pieces), 24, 'the two cubes, and no letter');
  assert.deepEqual([left.measured, left.where], [3, 'modifier dynamic paint (Chair), node Import Text (Letters), volumes (Smoke)']);
  assert.match(tell([left])[0].found, /Import Text/);
  // The same thing taken from another file beside it.
  const linked = await readModel(join(at, 'linked.blend'));
  assert.deepEqual([trianglesOf(linked.pieces), linked.notes.find((n) => n.code === 'blender.left-out').where], [12, 'node Import Text (Letters)']);
  // The whole shape goes through what is not known: nothing is left, and that is said, not only that the file is empty.
  await assert.rejects(readModel(join(at, 'fall.blend')), (e) => e.code === 'blender.unknown-part' && /Simulation.*\(Fall\)/.test(e.where ?? e.message));
});

test('ended while Blender works, by a time limit or by hand, it leaves neither Blender nor its folder behind', { skip: !posix }, async () => {
  const file = join(folder({ 'lamp.blend': 'BLENDER' }), 'lamp.blend'), read = new URL('./read.mjs', import.meta.url).href;
  const there = (pid) => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  const until = async (f) => {
    for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 50));
    return f();
  };
  for (const sign of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
    // A launcher that starts the real one, as on Linux: both must go.
    const blender = standIn('sleep 60 &\necho "$$ $!" > "$0.pids.new"\nmv "$0.pids.new" "$0.pids"\nwait'), pids = `${blender}.pids`;
    const work = `const { readModel } = await import(${JSON.stringify(read)}); await readModel(${JSON.stringify(file)}, { blender: ${JSON.stringify(blender)} });`;
    const child = spawn(process.execPath, ['--input-type=module', '-e', work], { stdio: 'ignore' }), over = new Promise((r) => child.on('exit', (code, by) => r(by ?? code)));
    assert.ok(await until(() => existsSync(pids)), 'the stand-in is at work');
    const both = readFileSync(pids, 'utf8').trim().split(' ').map(Number), where = readFileSync(`${blender}.where`, 'utf8').trim();
    assert.ok(existsSync(where));
    child.kill(sign);
    assert.equal(await over, sign, 'it ends as it would have without us');
    assert.ok(await until(() => !both.some(there)), `${sign}: ${both.map(there)}`);
    assert.equal(existsSync(where), false, sign);
  }
});

test('the folder of a client that was killed outright goes with the next start, when it is an hour old', { skip: !posix }, async () => {
  const file = join(folder({ 'lamp.blend': 'BLENDER' }), 'lamp.blend'), old = join(tmpdir(), 'souls-model-Old123'), young = join(tmpdir(), 'souls-model-New123');
  after(() => rmSync(young, { recursive: true, force: true }));
  for (const at of [old, young]) mkdirSync(at, { recursive: true });
  const then = new Date(Date.now() - 2 * 3_600_000);
  utimesSync(old, then, then);
  await assert.rejects(readModel(file, { blender: standIn('exit 3') }), code('blender.failed'));
  assert.deepEqual([existsSync(old), existsSync(young)], [false, true]);
});

test('Blender is looked for by whole paths alone, never in the folder one stands in', { skip: !posix }, () => {
  const at = folder({ blender: '#!/bin/sh\n' });
  const was = process.cwd();
  process.chdir(at);
  try {
    assert.equal(blenderHere({ PATH: `.:${''}:bin` }, 'other'), null);
    assert.equal(blenderHere({ SOULS_BLENDER: 'blender' }, 'other'), null);
    assert.equal(blenderHere({ PATH: at }, 'other'), join(at, 'blender'));
  } finally {
    process.chdir(was);
  }
});

test('adopt takes the five kinds of file, and no other', () => {
  for (const f of ['a.glb', 'a.gltf', 'a.obj', 'a.fbx', 'a.BLEND']) assert.ok(adoptOf([f, '--name', 'mine:a']).file.endsWith(f));
  assert.throws(() => adoptOf(['a.stl', '--name', 'mine:a']));
  assert.ok(readdirSync(dir).length);
});
