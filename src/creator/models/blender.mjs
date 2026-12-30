// The owner's own Blender as a reader: for .blend and .fbx files, for packed (Draco) glTF and for pictures we do not read.
// Nothing is ever fetched or installed for it: it is used where the owner has it. It runs without a window, with factory
// settings (and so without a network), with every script inside the file switched off, for a limited time, and writes only
// into a temporary folder that is gone afterwards, also when this client is ended while Blender works. Only what belongs to
// the model itself is taken from it (blender-known.mjs). A picture or a part that the file takes from outside its own folder is
// not taken along. What Blender prints is not kept: it holds the owner's paths.
import { spawn } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { picturesNear } from './beside.mjs';
import { DATA_KINDS, MODIFIERS, NODES } from './blender-known.mjs';
import { READS } from './limits.mjs';
import { pictureFacts } from './pictures.mjs';
import { finding, nameOf, problem, stoodIn, tooMuch } from './problem.mjs';
import { readGltf } from './read-gltf.mjs';

const MINUTES = 5;
/** Where Blender is on this computer, or null. `SOULS_BLENDER` names it outright. Only whole paths: never a program in the folder one happens to stand in. */
export function blenderHere(env = process.env, os = process.platform) {
  // A folder this program may not look into, as in an agent's sandbox, holds no Blender; it is no reason to stop.
  const quiet = (look, otherwise) => { try { return look(); } catch { return otherwise; } };
  const is = (p) => isAbsolute(p) && quiet(() => statSync(p).isFile(), false);
  if (env.SOULS_BLENDER !== undefined) return is(env.SOULS_BLENDER) ? env.SOULS_BLENDER : null;
  const list = (d) => quiet(() => readdirSync(d), []), places = [];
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

/** Blender's own end, whatever became of this client: its watchdog needs neither us nor a script that goes on. */
const ENDS = (minutes) => `
import faulthandler, os
faulthandler.dump_traceback_later(${minutes * 60 + 5}, exit=True, file=open(os.devnull, 'w'))
`;
const words = (list) => list.trim().split(/\s+/), names = JSON.stringify;
const MODEL = `
import bpy, json, os, re, sys
NODES = set(${names(Object.entries(NODES).flatMap(([start, l]) => words(l).map((n) => start + n)))})
MODIFIERS = set(${names(words(MODIFIERS))})
DATA_KINDS = set(${names(words(DATA_KINDS))})
source, target, notes, pictures_near = sys.argv[sys.argv.index('--') + 1:][:4]
with open(pictures_near, encoding='utf-8') as f: FOUND = json.load(f)
kind = source.rsplit('.', 1)[-1].lower()
home = os.path.realpath(os.path.dirname(source))
said = {'made': [], 'gone': [], 'left': [], 'stood': [], 'beside': [], 'moves': 0, 'unit': 1.0, 'elsewhere': None, 'unknown': None}
def done():
    with open(notes, 'w') as f: json.dump(said, f)
def inside(path):
    p = os.path.realpath(path)
    return os.path.isfile(p) and p.startswith(home + os.sep) and not any(x.startswith('.') for x in os.path.relpath(p, home).split(os.sep))
def no(what):
    said['unknown'] = what; done(); sys.exit(0)
def last(path): return path.replace('\\\\', '/').split('/')[-1]
if kind == 'blend':
    bpy.ops.wm.open_mainfile(filepath=source, load_ui=False, use_scripts=False)
    for lib in bpy.data.libraries:
        at = os.path.realpath(bpy.path.abspath(lib.filepath))
        # Blender's own library of ready node groups lies in its own folder.
        own = os.path.realpath(bpy.utils.resource_path('LOCAL')) + os.sep
        if not inside(at) and not at.startswith(own) and not lib.packed_file:
            said['elsewhere'] = last(lib.filepath); done(); sys.exit(0)
else:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if kind == 'fbx':
        if 'fbx_import' in dir(bpy.ops.wm): bpy.ops.wm.fbx_import(filepath=source)
        else: bpy.ops.import_scene.fbx(filepath=source)
    else: bpy.ops.import_scene.gltf(filepath=source)
if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
# Only what belongs to the model itself (blender-known.mjs), wherever in the file it stands. What is not known is taken out of
# the opened copy and told; were anything of it still there, the checks below stop it.
def modifier_words(m): return 'modifier ' + m.type.replace('_', ' ').lower()
def node_words(n): return 'node ' + re.sub('(?<=[a-z])(?=[A-Z])', ' ', re.sub('^(Geometry|Function|Shader)?Node', '', n.bl_idname))
def other_kinds(): return [k.identifier for k in bpy.data.bl_rna.properties if k.type == 'COLLECTION' and k.identifier not in DATA_KINDS and len(getattr(bpy.data, k.identifier))]
def without(what, whose, take):
    try: take()
    except Exception: return
    said['left'].append(what + ' (' + whose + ')')
for o in bpy.data.objects:
    for m in [m for m in o.modifiers if m.type not in MODIFIERS]: without(modifier_words(m), o.name, lambda: o.modifiers.remove(m))
for t in bpy.data.node_groups:
    for n in [n for n in t.nodes if n.bl_idname not in NODES] if t.type == 'GEOMETRY' else []: without(node_words(n), t.name, lambda: t.nodes.remove(n))
for k in other_kinds():
    for d in list(getattr(bpy.data, k)): without(k.replace('_', ' '), d.name, lambda: bpy.data.batch_remove([d]))
for k in other_kinds(): no(k.replace('_', ' '))
def kept_outside(cache): return cache and (cache.use_external or cache.use_disk_cache)
for o in bpy.data.objects:
    for m in o.modifiers:
        if m.type not in MODIFIERS or getattr(m, 'is_external', False) or kept_outside(getattr(m, 'point_cache', None)): no(modifier_words(m))
    if any(kept_outside(p.point_cache) for p in o.particle_systems): no('particle cache')
for c in bpy.data.scenes:
    if c.rigidbody_world and kept_outside(c.rigidbody_world.point_cache): no('rigid body cache')
for t in bpy.data.node_groups:
    for n in (t.nodes if t.type == 'GEOMETRY' else ()):
        if n.bl_idname not in NODES: no(node_words(n))
for f in bpy.data.fonts:
    if f.filepath != '<builtin>' and not f.packed_file and not inside(bpy.path.abspath(f.filepath, library=f.library)): no('font ' + f.name)
gone = {}
for i in list(bpy.data.images):
    if i.source not in ('FILE', 'SEQUENCE', 'TILED', 'MOVIE'): continue
    # One picture in one file: of tiles, a film, a row of pictures or two eyes the name says only where the first lies.
    one, named = i.source == 'FILE' and not i.use_multiview, last(i.filepath)
    if one and i.packed_file: continue
    # Beside the model, where its name leads or, as often, under the same name: the maker's folder was another.
    near = [bpy.path.abspath(i.filepath, library=i.library)] + [os.path.join(home, *d, named) for d in ([], ['textures'], ['Textures']) if named]
    at = next((os.path.realpath(n) for n in near if inside(n)), None) if one else None
    # Where a download has it (beside.mjs, picturesNear), if need be in another kind.
    if one and not at and named and not i.library:
        at = FOUND['names'].get(named.lower()) or FOUND['stems'].get(os.path.splitext(named.lower())[0])
        if at and os.path.basename(at).lower() != named.lower(): said['stood'].append([named, os.path.basename(at)])
        if at and not inside(at): said['beside'].append(os.path.relpath(at, home).replace(os.sep, '/'))
    # From here on it has the name of the very file that was looked at, no link to it; one out of another file keeps its own.
    if at and i.library and os.path.realpath(near[0]) != at: at = None
    if at and not i.library: i.filepath = at; i.reload()
    if not at: gone[i.name_full] = named or i.name
shown = [o for o in bpy.context.view_layer.objects if o.visible_get()]
said['moves'] = sum(1 for o in shown if o.type == 'ARMATURE' or (o.animation_data and (o.animation_data.action or len(o.animation_data.nla_tracks))) or (o.type == 'MESH' and o.data.shape_keys))
if kind == 'blend' and bpy.context.scene.unit_settings.system != 'NONE': said['unit'] = bpy.context.scene.unit_settings.scale_length
def pictures(tree, seen):
    if tree is None or tree.name_full in seen: return
    seen.add(tree.name_full)
    for n in tree.nodes:
        if n.type == 'GROUP': yield from pictures(n.node_tree, seen)
        elif getattr(n, 'image', None): yield n.image
for m in sorted({s.material for o in shown if hasattr(o, 'material_slots') for s in o.material_slots if s.material}, key=lambda m: m.name):
    if not m.node_tree: continue
    for i in pictures(m.node_tree, set()):
        if i.name_full not in gone and not i.has_data and i.source == 'FILE' and not i.size[0]: gone[i.name_full] = last(i.filepath) or i.name
        if i.name_full in gone: said['gone'].append(gone[i.name_full])
    main = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not main: said['made'].append(m.name); continue
    link = main.inputs['Base Color'].links
    if link and link[0].from_node.type not in ('TEX_IMAGE', 'RGB', 'VERTEX_COLOR', 'ATTRIBUTE', 'MIX', 'MIX_RGB'): said['made'].append(m.name)
# Left out everywhere, and told where a shape depends on it.
for i in list(bpy.data.images):
    if i.name_full not in gone: continue
    if any(u.id_type == 'TEXTURE' or (u.id_type == 'NODETREE' and u.type == 'GEOMETRY') for u in bpy.data.user_map(subset=[i])[i]): said['gone'].append(gone[i.name_full])
    bpy.data.images.remove(i)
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

// What must not outlive this client, however it ends: Blender at work, and the folder it works in.
const running = new Set(), folders = new Set(), POSIX = process.platform !== 'win32', SIGNS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
const away = (folder) => rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
/** With all that it started: on Linux Blender often stands behind a launcher. */
function end(child) {
  try {
    if (POSIX && child.pid) process.kill(-child.pid, 'SIGKILL');
    else child.kill('SIGKILL');
  } catch { /* it has ended */ }
}
function clean() {
  for (const child of running) end(child);
  running.clear();
  for (const folder of folders) {
    try {
      away(folder);
    } catch { /* the next one takes it (`leftBehind`) */ }
  }
  folders.clear();
}
function ended(sign) {
  clean();
  watch(false);
  if (process.listenerCount(sign) === 0) process.kill(process.pid, sign); // as it would have ended without us
}
function watch(on) {
  for (const sign of SIGNS) process[on ? 'on' : 'off'](sign, ended);
  process[on ? 'on' : 'off']('exit', clean);
}
/** Folders of a client that was killed outright, an hour old or more. */
function leftBehind(at) {
  for (const n of readdirSync(at).filter((x) => /^souls-model-[A-Za-z0-9]{6}$/.test(x))) {
    try {
      const f = lstatSync(join(at, n));
      if (f.isDirectory() && (!POSIX || f.uid === process.getuid()) && Date.now() - f.mtimeMs > 3_600_000) away(join(at, n));
    } catch { /* not ours to take, or gone */ }
  }
}

/** Runs `script` in Blender, with `args`, in `folder`. */
async function run(blender, script, args, folder, minutes) {
  const file = join(folder, 'work.py');
  writeFileSync(file, ENDS(minutes) + script);
  const { PATH, HOME, SystemRoot } = process.env,
    child = spawn(blender, ['--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '3', '--python', file, '--', ...args], {
      cwd: folder,
      stdio: 'ignore',
      windowsHide: true,
      detached: POSIX, // a group of its own, so that `end` reaches all of it
      env: { PATH, HOME, SystemRoot, TEMP: folder, TMP: folder, TMPDIR: folder },
    });
  running.add(child);
  const how = await new Promise((done) => {
    const late = setTimeout(() => {
      end(child);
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
  running.delete(child);
  if (how === 'late') throw problem('blender.too-long', `Blender did not finish within ${minutes} minutes`, { measured: minutes, limit: minutes });
  // 128 and more: a shell or a launcher between us and Blender saw it fall.
  if (how === 'stopped' || how > 128) throw problem('blender.stopped', 'Blender itself fell or did not start');
  if (how !== 0) throw problem('blender.failed', 'Blender could not read the file');
}
async function inFolder(work) {
  const at = realpathSync(tmpdir());
  leftBehind(at);
  const folder = mkdtempSync(join(at, 'souls-model-'));
  if (!folders.size) watch(true);
  folders.add(folder);
  try {
    return await work(folder);
  } finally {
    away(folder);
    folders.delete(folder);
    if (!folders.size) watch(false);
  }
}

/** A model file through Blender, as the workshop's model. */
export function readByBlender(path, kind, { blender = blenderHere(), minutes = MINUTES } = {}) {
  if (!blender) throw problem('needs.blender', `a .${kind} file is read by Blender, which is not on this computer`, { where: kind });
  return inFolder(async (folder) => {
    const glb = join(folder, 'model.glb'), told = join(folder, 'told.json'), near = join(folder, 'near.json');
    writeFileSync(near, JSON.stringify(picturesNear(realpathSync(dirname(resolve(path))))));
    await run(blender, MODEL, [resolve(path), glb, told, near], folder, minutes);
    const said = existsSync(told) ? JSON.parse(readFileSync(told, 'utf8')) : null, names = (l) => l.map((x) => nameOf(x, 'without a name'));
    if (said?.elsewhere) throw problem('file.part-missing', 'it takes parts from another Blender file', { where: nameOf(said.elsewhere, '') });
    if (said?.unknown) throw problem('blender.unknown-part', 'it holds what is not known to belong to the model alone', { where: nameOf(said.unknown, '') });
    if (!said || !existsSync(glb)) throw problem('blender.failed', 'Blender wrote no model');
    const size = statSync(glb).size;
    if (size > READS.file) throw tooMuch('what Blender makes of it, in bytes', size, READS.file);
    const left = names([...new Set(said.left ?? [])]);
    let model;
    try {
      model = readGltf(glb);
    } catch (e) {
      // Nothing is left without what was taken out: that is what the owner needs to hear.
      if (e.code !== 'file.empty' || !left.length) throw e;
      throw problem('blender.unknown-part', 'without what is not known to belong to the model it holds nothing', { where: left.slice(0, 3).join(', ') });
    }
    const notes = [...model.notes], made = names(said.made);
    if (said.moves) notes.push(finding('movement.dropped', said.moves, { fixed_by_convert: 'ask', answer: '--still' }));
    for (const [name, taken] of (said.stood ?? []).slice(0, 20)) notes.push(stoodIn(name, taken));
    if (left.length) notes.push(finding('blender.left-out', left.length, { fixed_by_convert: false, where: left.slice(0, 3).join(', ') }));
    if (made.length) notes.push(finding('material.made-by-rule', made.length, { fixed_by_convert: false, where: made.slice(0, 5).join(', ') }));
    for (const where of names([...new Set(said.gone)].slice(0, 20))) {
      notes.push(finding('picture.missing', 1, { fixed_by_convert: 'ask', answer: '--without-pictures', where }));
    }
    return { ...model, notes, files: names([...new Set(said.beside ?? [])]), unitScale: said.unit > 0 ? said.unit : 1 };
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
