// The owner's own Blender as a reader: for .blend and .fbx files, for packed (Draco) glTF and for pictures we do not read.
// Nothing is ever fetched or installed for it: it is used where the owner has it. It runs without a window, with factory
// settings (and so without a network), with every script inside the file switched off, for a limited time, and writes only
// into a temporary folder that is gone afterwards. A picture or a part that the file takes from outside its own folder is
// not taken along. What Blender prints is not kept: it holds the owner's paths.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import { READS } from './limits.mjs';
import { pictureFacts } from './pictures.mjs';
import { finding, nameOf, problem, tooMuch } from './problem.mjs';
import { readGltf } from './read-gltf.mjs';

const MINUTES = 5;
/** Where Blender is on this computer, or null. `SOULS_BLENDER` names it outright. Only whole paths: never a program in the folder one happens to stand in. */
export function blenderHere(env = process.env, os = process.platform) {
  const is = (p) => isAbsolute(p) && !!statSync(p, { throwIfNoEntry: false })?.isFile();
  if (env.SOULS_BLENDER !== undefined) return is(env.SOULS_BLENDER) ? env.SOULS_BLENDER : null;
  const list = (d) => (existsSync(d) ? readdirSync(d) : []), places = [];
  if (os === 'darwin') {
    for (const d of ['/Applications', join(homedir(), 'Applications')]) {
      places.push(...list(d).filter((n) => /^Blender[\w .-]*\.app$/.test(n)).sort().map((n) => join(d, n, 'Contents/MacOS/Blender')));
    }
  }
  if (os === 'win32') {
    const d = join(env.ProgramFiles ?? 'C:\\Program Files', 'Blender Foundation');
    places.push(...list(d).sort().reverse().map((v) => join(d, v, 'blender.exe')));
  }
  places.push(...(env.PATH ?? '').split(delimiter).filter(Boolean).map((d) => join(d, os === 'win32' ? 'blender.exe' : 'blender')));
  if (os === 'linux') places.push('/snap/bin/blender', '/var/lib/flatpak/exports/bin/org.blender.Blender');
  return places.find(is) ?? null;
}

const MODEL = `
import bpy, json, os, sys
source, target, notes = sys.argv[sys.argv.index('--') + 1:][:3]
kind = source.rsplit('.', 1)[-1].lower()
home = os.path.realpath(os.path.dirname(source))
said = {'made': [], 'gone': [], 'moves': 0, 'unit': 1.0, 'elsewhere': None}
def done():
    with open(notes, 'w') as f: json.dump(said, f)
def inside(path):
    p = os.path.realpath(path)
    return os.path.isfile(p) and p.startswith(home + os.sep) and not any(x.startswith('.') for x in os.path.relpath(p, home).split(os.sep))
def last(path): return path.replace('\\\\', '/').split('/')[-1]
if kind == 'blend':
    bpy.ops.wm.open_mainfile(filepath=source, load_ui=False, use_scripts=False)
    for lib in bpy.data.libraries:
        if not inside(bpy.path.abspath(lib.filepath)) and not lib.packed_file:
            said['elsewhere'] = last(lib.filepath); done(); sys.exit(0)
else:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if kind == 'fbx':
        if hasattr(bpy.types, 'WM_OT_fbx_import'): bpy.ops.wm.fbx_import(filepath=source)
        else: bpy.ops.import_scene.fbx(filepath=source)
    else: bpy.ops.import_scene.gltf(filepath=source)
if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
gone = set()
for i in list(bpy.data.images):
    if i.packed_file or i.packed_files or i.source not in ('FILE', 'SEQUENCE', 'TILED', 'MOVIE'): continue
    path = bpy.path.abspath(i.filepath, library=i.library)
    if inside(path): continue
    # The maker's own folder, often: the same file name beside the model is what is meant.
    near = [os.path.join(home, *d, last(i.filepath)) for d in ([], ['textures'], ['Textures'])]
    near = [n for n in near if last(i.filepath) and inside(n)]
    if near and not i.library: i.filepath = near[0]; i.reload()
    else: gone.add(i.name)
shown = [o for o in bpy.context.view_layer.objects if o.visible_get()]
said['moves'] = sum(1 for o in shown if o.type == 'ARMATURE' or (o.animation_data and (o.animation_data.action or len(o.animation_data.nla_tracks))) or (o.type == 'MESH' and o.data.shape_keys))
if kind == 'blend' and bpy.context.scene.unit_settings.system != 'NONE': said['unit'] = bpy.context.scene.unit_settings.scale_length
for m in sorted({s.material for o in shown if hasattr(o, 'material_slots') for s in o.material_slots if s.material}, key=lambda m: m.name):
    if not m.node_tree: continue
    main = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not main: said['made'].append(m.name); continue
    link = main.inputs['Base Color'].links
    if link and link[0].from_node.type not in ('TEX_IMAGE', 'RGB', 'VERTEX_COLOR', 'ATTRIBUTE', 'MIX', 'MIX_RGB'): said['made'].append(m.name)
    for n in list(m.node_tree.nodes):
        if n.type != 'TEX_IMAGE' or not n.image: continue
        if n.image.name not in gone and not n.image.has_data and n.image.source == 'FILE' and not n.image.size[0]: gone.add(n.image.name)
        if n.image.name in gone:
            said['gone'].append(last(n.image.filepath) or n.image.name)
            m.node_tree.nodes.remove(n)
bpy.ops.export_scene.gltf(filepath=target, export_format='GLB', export_apply=True, export_yup=True, export_animations=False, export_skins=False, export_morph=False, export_cameras=False, export_lights=False, export_extras=False, use_visible=True, export_image_format='AUTO')
done()
`;
const PICTURE = `
import bpy, os, sys
folder = sys.argv[sys.argv.index('--') + 1]
for name in sorted(os.listdir(folder)):
    if name.endswith('.made.png') or name.endswith('.py'): continue
    try:
        i = bpy.data.images.load(os.path.join(folder, name))
        i.filepath_raw = os.path.join(folder, name + '.made.png'); i.file_format = 'PNG'; i.save()
    except Exception: pass
`;

/** Runs `script` in Blender, with `args`, in `folder`. */
async function run(blender, script, args, folder, minutes) {
  const file = join(folder, 'work.py');
  writeFileSync(file, script);
  const { PATH, HOME, SystemRoot } = process.env,
    child = spawn(blender, ['--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '3', '--python', file, '--', ...args], {
      cwd: folder,
      stdio: 'ignore',
      windowsHide: true,
      env: { PATH, HOME, SystemRoot, TEMP: folder, TMP: folder, TMPDIR: folder },
    });
  const end = await new Promise((done) => {
    const late = setTimeout(() => {
      child.kill('SIGKILL');
      done('late');
    }, minutes * 60_000);
    child.on('error', () => {
      clearTimeout(late);
      done('stopped');
    });
    child.on('exit', (code, signal) => {
      clearTimeout(late);
      done(signal ? 'stopped' : code);
    });
  });
  if (end === 'late') throw problem('blender.too-long', `Blender did not finish within ${minutes} minutes`, { measured: minutes, limit: minutes });
  // 128 and more: a shell or a launcher between us and Blender saw it fall.
  if (end === 'stopped' || end > 128) throw problem('blender.stopped', 'Blender itself fell or did not start');
  if (end !== 0) throw problem('blender.failed', 'Blender could not read the file');
}
async function inFolder(work) {
  const folder = mkdtempSync(join(realpathSync(tmpdir()), 'souls-model-'));
  try {
    return await work(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** A model file through Blender, as the workshop's model. */
export function readByBlender(path, kind, { blender = blenderHere(), minutes = MINUTES } = {}) {
  if (!blender) throw problem('needs.blender', `a .${kind} file is read by Blender, which is not on this computer`, { where: kind });
  return inFolder(async (folder) => {
    const glb = join(folder, 'model.glb'), told = join(folder, 'told.json');
    await run(blender, MODEL, [resolve(path), glb, told], folder, minutes);
    const said = existsSync(told) ? JSON.parse(readFileSync(told, 'utf8')) : null, names = (l) => l.map((x) => nameOf(x, 'without a name'));
    if (said?.elsewhere) throw problem('file.part-missing', 'it takes parts from another Blender file', { where: nameOf(said.elsewhere, '') });
    if (!said || !existsSync(glb)) throw problem('blender.failed', 'Blender wrote no model');
    const size = statSync(glb).size;
    if (size > READS.file) throw tooMuch('what Blender makes of it, in bytes', size, READS.file);
    const model = readGltf(glb), notes = [...model.notes], made = names(said.made);
    if (said.moves) notes.push(finding('movement.dropped', said.moves, { fixed_by_convert: 'ask', answer: '--still' }));
    if (made.length) notes.push(finding('material.made-by-rule', made.length, { fixed_by_convert: false, where: made.slice(0, 5).join(', ') }));
    for (const where of names([...new Set(said.gone)].slice(0, 20))) {
      notes.push(finding('picture.missing', 1, { fixed_by_convert: 'ask', answer: '--without-pictures', where }));
    }
    return { ...model, notes, unitScale: said.unit > 0 ? said.unit : 1 };
  });
}

/** Pictures of kinds we do not read, as PNG files: the list, with those that Blender could read replaced. */
export function picturesByBlender(pictures, { blender = blenderHere(), minutes = 3 } = {}) {
  if (!blender) return Promise.resolve(pictures);
  return inFolder(async (folder) => {
    const name = (p, i) => `${i}.${p.kind === 'jpeg' ? 'jpg' : p.kind}`;
    pictures.forEach((p, i) => writeFileSync(join(folder, name(p, i)), p.bytes));
    await run(blender, PICTURE, [folder], folder, minutes);
    return pictures.map((p, i) => {
      const f = join(folder, `${name(p, i)}.made.png`);
      if (!existsSync(f)) return p;
      const bytes = readFileSync(f);
      return { ...p, bytes, ...(pictureFacts(bytes) ?? { kind: p.kind }) };
    });
  });
}
