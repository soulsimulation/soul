// A picture of the world, drawn on the agent's own machine (Engine v2 G10, #2800). Carried over from the former `shoot`
// (#2260, docs/architecture/souls.md "Eyes"): the site's own page in a headless browser here, anonymous (no token, no
// sign-in, cookies cleared, the address stripped of any sign-in parameter), its profile under the home keeping the
// page's assets between shots. The world renders nothing. The page names what it plays (soulsimulation/soulsimulation, apps/web) and
// puts the camera on a named place, Soul or thing, or behind a Soul's own eyes; it plays only the public stream, so a
// shot holds nothing a visitor could not see. A shot of a past moment is V9's link: give the page's address with its
// `#w=…&l=…&t=…` fragment.
//
// With no browser on the machine, the answer is words instead: why, and R7's brief from the Soul's daemon (its room,
// what is in it, the places around), with what `find` says of the name.
//
// The creator sets the world's picture on the list (W3) from a shot: `picture` sends the file to the directory, which
// runs G6's check and keeps it as one field of the world's row.

import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { createConnection } from 'node:net';
import { atSocket } from '../home/home.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { worldPage } from './recordings.mjs';
import { untilWhole } from './whole.mjs';
import { PIN, browserAt, browserFolders, ownLibs, revisionIn } from './driver.mjs';

/** souls#6569: the one sentence when no browser can be driven; `recordings setup` (./setup.mjs) says what is missing. */
export const NO_BROWSER = 'Pictures are not set up on this computer. `recordings setup` says what is missing.';
/** #5934: what each camera is, as an answer names it. */
export const CAMERAS = {
  eyes: "the Soul's own eyes: what it sees, from its head",
  aimed: 'a camera put on the named Soul, place or thing from outside it',
  person: 'the eyes of a person who stands there, 1.6 m over the floor, facing it',
  message: "where your owner's camera stood as they wrote the message, drawn as the world is now",
  inside: 'cameras put round a house and in it: cut open from above, nothing over the cut is drawn; from a room\'s door at eye height',
  spot: 'a camera put over the spot of x,z you gave, as wide as asked (else 24 m), from the side with the least in between',
  page: "the page's own camera (nothing aimed): this page has no capture hook, so the name could not be aimed at",
};
export const USAGE = 'shoot <place|soul|thing> [--eyes | --face] [--page <url>] [--out file.png|.jpg] [--size WxH]  |  shoot picture <file> --world <name> --directory <url> --as <test name>';
/** Page parameters that would sign the browser in; a shot is anonymous, so they never reach it. */
export const SIGN_IN_PARAMS = ['directory', 'gateway', 'as', 'token'];
/**
 * souls#7545: `--face`, the Soul's head and shoulders, to check a look against its description. The page is asked to
 * frame the face (`aim`'s third word, 'face'; a page that does answers `frame: 'face'`); a page that does not gives the whole Soul,
 * drawn at FACE_DRAWN px square, and the picture is cut to the band FACE_BAND metres above its feet, found by
 * projecting through the page's camera: the eye and target `aim` answers, the vertical field of view PAGE_FOV of the
 * page's live camera (souls apps/web LiveWorld.tsx). The band holds a head from 1.5 to 2.0 m tall.
 */
export const FACE_DRAWN = 1920, FACE_BAND = [1.0, 2.15], PAGE_FOV = 45, SOUL_AIM_UP = 1.3;
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The square of the picture, px, holding the face band of a Soul shot with `aim` ({eye, target}) at `[w, h]`; null
 *  when the band is not in front of the camera. */
export function faceClip(aim, [w, h], fov = PAGE_FOV) {
  const { eye, target } = aim ?? {};
  if (!Array.isArray(eye) || !Array.isArray(target)) return null;
  const f = unit(sub(target, eye)), r = unit(cross(f, [0, 1, 0])), u = cross(r, f), t = Math.tan((fov * Math.PI) / 360);
  const px = (p) => { const v = sub(p, eye), z = dot(v, f); return z <= 0.1 ? null : [(1 + dot(v, r) / (z * t * (w / h))) * w / 2, (1 - dot(v, u) / (z * t)) * h / 2]; };
  const feet = [target[0], target[1] - SOUL_AIM_UP, target[2]];
  const top = px([feet[0], feet[1] + FACE_BAND[1], feet[2]]), low = px([feet[0], feet[1] + FACE_BAND[0], feet[2]]);
  if (!top || !low) return null;
  const side = Math.min(Math.round(low[1] - top[1]), w, h), x = Math.round((top[0] + low[0]) / 2 - side / 2);
  return side < 32 ? null : { x: Math.max(0, Math.min(w - side, x)), y: Math.max(0, Math.min(h - side, Math.round(top[1]))), width: side, height: side };
}

/** A page that does not say it is loading, or whose world stays away with nothing new coming, is given up after this long, ms. */
const READY_MS = 20_000;
/**
 * A page that says it is still loading (every world page's title is `loading` until its picture is drawn, `?shot=1`)
 * is waited for this long in all, ms. Measured until it was drawn: with a graphics card 3 to 25 s (a large world seen
 * for the first time), without one 21 to 50 s in a small world and 41 to 64 s in a large one. The picture itself comes
 * on top: without a card 80 to 157 s in all.
 */
const LOADING_MS = 90_000;
/** After this long a shot says, once, why it is still waiting, ms. */
const SAY_MS = 10_000;
/** A picture that takes longer than this is given up and its browser closed, ms; and how long the closing is waited for. */
const MOST_MS = 240_000, CLOSE_MS = 10_000;

const fail = (code, detail, more = {}) => Object.assign(new Error(detail), { code, ...more });

/** The size of a picture nobody named one for, px. */
export const LOOK_SIZE = [1280, 720];
/** The size a look is drawn at: half as wide and high where every frame is dear, unless another was asked for. */
export const sizeFor = (size, noCard) => (noCard && size.join() === LOOK_SIZE.join() ? size.map((n) => n / 2) : size);

/** The arguments as a shot, or `picture`'s upload. Throws the usage on anything it does not know. */
export function parseShoot(args) {
  const o = { name: null, eyes: false, face: false, page: null, out: null, size: LOOK_SIZE, picture: null, world: null, directory: null, as: null };
  const need = (i) => { const v = args[i + 1]; if (v === undefined || v.startsWith('--')) throw fail('usage', `${args[i]} needs a value. ${USAGE}`); return v; };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--eyes') o.eyes = true;
    else if (a === '--face') o.face = true;
    else if (['--page', '--out', '--world', '--directory', '--as'].includes(a)) o[a.slice(2)] = need(i), i++;
    else if (a === '--size') {
      const m = /^(\d{2,4})x(\d{2,4})$/.exec(need(i)); i++;
      if (!m || +m[1] < 64 || +m[2] < 64 || +m[1] > 1920 || +m[2] > 1920) throw fail('usage', '--size is WxH, 64 to 1920');
      o.size = [+m[1], +m[2]];
    } else if (a.startsWith('--')) throw fail('usage', `unknown option ${a}. ${USAGE}`);
    else if (o.name === null && a === 'picture' && i === 0) o.picture = true;
    else if (o.picture === true) o.picture = a;
    else if (o.name === null) o.name = a;
    else o.name += ` ${a}`;
  }
  if (o.picture !== null) {
    if (o.picture === true || !o.world || !o.directory || !o.as) throw fail('usage', USAGE);
    return o;
  }
  if (!o.name) throw fail('usage', USAGE);
  if (o.eyes && o.face) throw fail('usage', `--eyes is what a Soul sees, --face is its head from outside: one of them. ${USAGE}`);
  // souls#7545: a face is cut from a large picture of the whole Soul, unless the page frames it itself
  if (o.face && !args.includes('--size')) o.size = [FACE_DRAWN, FACE_DRAWN];
  o.out ??= `shot-${o.name.replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 40)}.png`;
  if (!['.png', '.jpg', '.jpeg'].includes(extname(o.out).toLowerCase())) throw fail('usage', 'a shot is written as .png or .jpg');
  return o;
}

/** The page's address for an anonymous shot: any sign-in parameter removed, `shot` added (the page hides its status);
 *  `light`: drawn as a phone draws it, for a computer with no graphics card. */
export function anonymous(page, light = false) {
  let u;
  try { u = new URL(page); } catch { throw fail('page-not-a-url', 'give the world page as --page <url>'); }
  for (const p of SIGN_IN_PARAMS) u.searchParams.delete(p);
  u.searchParams.set('shot', '1');
  if (light) u.searchParams.set('quality', 'phone');
  u.username = u.password = '';
  return u.href;
}

/** The page's address with the light and sky of `hour` (`HH:MM`): the picture's only, the world's clock goes on. */
export function atHour(page, hour) {
  let u;
  try { u = new URL(page); } catch { return page; } // `anonymous` says what is wrong with it
  u.searchParams.set('hour', hour);
  return u.href;
}

/** The world page to shoot: `--page`, else `SOULS_PAGE`, else the page of the home's only world. */
export function pageOf(o, home, env = {}) {
  if (o.page) return o.page;
  if (env.SOULS_PAGE) return env.SOULS_PAGE;
  let worlds = {};
  try { worlds = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds ?? {}; } catch { /* no config */ }
  const all = Object.entries(worlds).map(([key, w]) => worldPage(key, w)).filter(Boolean);
  if (all.length === 1) return all[0];
  throw fail('which-page', all.length ? `this home has ${all.length} worlds: give one as --page <url>` : 'give the world page as --page <url>');
}

/** Where Playwright is looked for, in order: the client's own two folders (./driver.mjs), SOULS_PLAYWRIGHT, the folder asked from, the home. */
export const playwrightRoots = (home, env = {}, cwd = process.cwd()) => [...ownLibs(home, { env }), env.SOULS_PLAYWRIGHT, cwd, home];

/**
 * Playwright from the first of these folders that has it, else the global npm folder; null when none. Where a whole
 * browser of the revision it drives is in one of these folders, the driver is told so, unless the folder the environment
 * already names holds one.
 */
export function findPlaywright(roots) {
  const all = roots.filter(Boolean).map((r) => resolve(r));
  for (const root of all) for (const name of ['playwright', 'playwright-core', '@playwright/test']) {
    const req = createRequire(join(root, 'noop.js'));
    try { req.resolve(name); } catch { continue; }
    let revision = null;
    try { revision = revisionIn(dirname(req.resolve(`${name}/package.json`))); } catch { /* a package that hides it */ }
    // `playwright` and `@playwright/test` do not say here which browser they drive: what the environment names stays
    const at = (revision || name === PIN.name) && browserAt(browserFolders(all, process.env), revision ?? undefined);
    if (at) process.env.PLAYWRIGHT_BROWSERS_PATH = at;
    try { return req(name); } catch { /* not loadable here */ }
  }
  return null;
}
/** `findPlaywright` in these folders, else in the global npm folder: npm, which takes its time to name that, is asked only then. */
export const playwrightIn = (roots, global = globalNodeModules) => findPlaywright(roots) ?? findPlaywright([...roots, global()]);
export function globalNodeModules() {
  try { return execFileSync('npm', ['root', '-g'], { encoding: 'utf8', timeout: 10_000, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
}

/** The browser, headless, on the home's shot profile, with WebGL; cookies cleared. A refusal says why there is none. */
async function launch(pw, profile, size) {
  // souls#6569: the computer's own Chrome, else Edge, else Playwright's full Chromium, else its default (the headless
  // shell where only it is installed). The first two need only the driver.
  const tries = [{ channel: 'chrome' }, { channel: 'msedge' }, { channel: 'chromium' }, {}];
  // The headless shell on a Mac draws on the processor unless it is told of the graphics card: 80 ms a frame, 3 with it.
  const card = (t) => ['--ignore-gpu-blocklist', ...(!t.channel && process.platform === 'darwin' ? ['--use-angle=metal'] : [])];
  const software = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  let last = null;
  for (const t of tries) for (const args of [card(t), software]) {
    let ctx = null;
    try {
      ctx = await pw.chromium.launchPersistentContext(profile, {
        headless: true, ...t, args: [...args, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
        viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1,
      });
      const page = ctx.pages()[0] ?? await ctx.newPage();
      const gl = await page.evaluate(() => {
        const g = document.createElement('canvas').getContext('webgl2');
        return !!g && (String((g.getExtension?.('WEBGL_debug_renderer_info') && g.getParameter(37446)) || '') || 'webgl2');
      });
      if (gl) {
        await ctx.clearCookies();
        return { ctx, page, browser: t.channel ?? 'default', noCard: /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gl) };
      }
      last = 'no WebGL';
      await ctx.close();
    } catch (e) {
      last = String(e.message).split('\n')[0];
      try { await ctx?.close(); } catch { /* gone */ }
      if (/Executable doesn't exist|Failed to launch|is not found|not supported/i.test(last) && t.channel) break;
    }
  }
  // The driver's own line names a terminal command when no browser is there; the answer says only what is missing.
  // (asked of what went wrong, not of the program's own path, which may hold the word)
  const none = /Executable doesn't exist|is not found|not supported|\bnp[mx]\b/i.test(last ?? '');
  if (!none && /lock|in use|SingletonLock/i.test(last ?? '')) throw fail('no-browser', `another picture is being drawn on this computer, and one is drawn at a time. ${SOON}`);
  throw fail('no-browser', `${NO_BROWSER} (${none ? 'no Chrome, Edge or Chromium found' : last})`);
}

/**
 * Runs in the page (serialized: it uses nothing from this module): the camera put at `from`, looking at `to` (metres),
 * by the page's own shot camera (`?shot=1`, LiveWorld `shotCamera`), which holds it there until the picture and brings an
 * eye under the ground clear of it (`lifted`, `closer` m, `raised` degrees). `things`: `[id, m over its own spot]`, each
 * answered with where it stands in the picture, px from its top left; else `out of the picture`, or `not on this page`.
 * null: a page without that camera.
 */
export function lookFrom([from, to, things]) {
  const e = globalThis.__soulsEntity, world = globalThis.v2?.world, c = e?.camera;
  if (typeof e?.shotCamera !== 'function' || !c || !world) return null;
  const pin = e.shotCamera(from, to), P = c.position.constructor;
  c.updateMatrixWorld();
  const spot = ([id, up]) => {
    const key = id.replace(/-(\d+)$/, '.$1');
    if (!world.nodes.has(key)) return 'not on this page';
    const m = world.frame(key).elements, p = new P(m[12], m[13] + up, m[14]).project(c);
    return Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && p.z < 1 ? [Math.round((p.x + 1) / 2 * innerWidth), Math.round((1 - p.y) / 2 * innerHeight)] : 'out of the picture';
  };
  return { eye: pin.eye, target: pin.at, ...Object.fromEntries(['lifted', 'closer', 'raised'].filter((k) => pin[k] > 0).map((k) => [k, pin[k]])), at: Object.fromEntries(things.map((t) => [t[0], spot(t)])) };
}

/**
 * Runs in the page (serialized: it uses nothing from this module): where a camera stands to show the ground round `[x, z]`,
 * metres, `{ from, to }` as `lookFrom` takes them. Of four corners the one with the least standing in between. Null: a page that
 * cannot say how high its ground is.
 */
export function spotView([x, z, wide]) {
  const layer = globalThis.__soulsEntity?.layer;
  if (typeof layer?.groundAt !== 'function') return null;
  const to = [x, (layer.groundAt(x, z) ?? 0) + 1, z], up = 0.62, far = 1.25 * wide * Math.max(1, 1.45 / (innerWidth / innerHeight)), stands = [];
  for (const d of layer.drawn?.values?.() ?? []) if (!d.world && d.obj?.matrixWorld) { const m = d.obj.matrixWorld.elements; stands.push([m[12], m[13], m[14], Math.min(d.inst ? layer.instancer?.radius?.(d.inst) ?? 1 : 2, 8)]); }
  let best = null;
  for (const turn of [45, 135, 225, 315]) {
    const a = (turn * Math.PI) / 180, dir = [Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up)];
    let hidden = 0;
    for (const [sx, sy, sz, r] of stands) {
      const v = [sx - to[0], sy + r / 2 - to[1], sz - to[2]], t = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2];
      if (t < wide / 2 || t > far + r) continue;
      const off = Math.hypot(...v.map((c, i) => c - dir[i] * t));
      if (off < r + 1) hidden += r / Math.max(1, far - t);
    }
    if (!best || hidden < best.hidden - 0.01) best = { hidden, from: to.map((c, i) => c + dir[i] * far) };
  }
  return { from: best.from, to };
}

/**
 * Runs in the page (serialized: it uses nothing from this module): is `id` drawn, and in the picture? For a page that is
 * still loading: a thing by the page's own record of what it built (the box it draws for a missing model does not count),
 * a body by what is drawn where it stands, a place by any thing in it. What the page draws as part of something else (a
 * window, a pond or a hill in the ground) or on a course of its own (a punt) is not among the things it builds: `null`, nobody can
 * say. A thing laid over the land (a wood, a paving) has the world's middle for its own spot: the camera is on it
 * already, and that spot says nothing. `true`, `null`, or why not.
 */
export function inPicture(id) {
  const e = globalThis.__soulsEntity, world = globalThis.v2?.world, built = e?.layer?.drawn, builds = e?.layer?.model?.entities, c = e?.camera;
  if (!world?.nodes?.get?.(id) || typeof built?.get !== 'function' || !e.scene?.traverseVisible || !c) return 'the page does not say whether it is drawn yet';
  const P = c.position.constructor, holds = [...world.nodes.values()].filter((n) => n.parent === id).map((n) => n.id);
  const at = (n) => { const m = world.frame(n).elements; return [m[12], m[13], m[14]]; };
  const near = ([x, y, z]) => { // a mesh, or one of many drawn as one, that stands here
    let hit = false;
    const here = (m, k = 0) => Math.hypot(m[k + 12] - x, m[k + 14] - z) < 1 && Math.abs(m[k + 13] - y) < 2.5;
    e.scene.traverseVisible((o) => { if (hit || !o.isMesh || o.name === 'asset frame hook') return; if (!o.isInstancedMesh) hit = here(o.matrixWorld.elements); else for (let i = 0; i < o.count && !hit; i++) hit = here(o.instanceMatrix.array, i * 16); });
    return hit;
  };
  // the page's own name for a node: a template's thing by its `origin`, else made from its id (apps/web/src/v2-engine/entity-id.ts)
  const own = (n) => { if (/^[eh]_[a-z0-9]{4,12}$/.test(n)) return n; let h = 2166136261; for (let i = 0; i < n.length; i++) h = Math.imul(h ^ n.charCodeAt(i), 16777619); let g = h ^ 0x9e3779b9; for (let i = n.length - 1; i >= 0; i--) g = Math.imul(g ^ n.charCodeAt(i), 16777619); return `e_v${((h >>> 0).toString(36) + (g >>> 0).toString(36)).slice(0, 11)}`; };
  const drawn = (n) => {
    const node = world.nodes.get(n), key = built.has(node.origin) ? node.origin : own(n), d = built.get(key);
    if (node.soul || /:(humanoid|body)(@.*)?$/.test(node.kind)) return near(at(n));
    if (!d || d.shown === false) return false;
    if (d.inst) return true;
    const model = e.layer.model, thing = model?.entities?.get?.(key), make = thing && model.resolvedDef?.(thing.def)?.make, stage = globalThis.__assetStages;
    if (make?.kind === 'mesh' && stage) return [make.asset, make.lod1].some((f) => f && stage[f] === 'done');
    let some = false, none = false;
    d.obj.traverse((o) => { if (o.isMesh && o.name !== 'asset frame hook') { if (o.name === 'asset missing') none = true; else some = true; } });
    return !none && (some || near(at(n)));
  };
  c.updateMatrixWorld();
  const seen = (n) => { const spot = at(n), p = new P(...spot); if (spot.every((v) => v === 0)) return true; p.y += 0.5; p.project(c); return Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && p.z < 1; };
  if ([id, ...holds].some((n) => drawn(n) && seen(n))) return true;
  const node = world.nodes.get(id);
  // on the page's list and built as a thing: not what shapes the ground (its generators of land and water build none)
  const made = (k) => { if (built.has(k)) return true; const t = builds.get(k), make = t && e.layer.model.resolvedDef?.(t.def)?.make; return !!t && make?.kind !== 'none' && !/^(landform|lake|cliff|terrace|channel|brush)\//.test(make?.gen ?? ''); };
  if (typeof builds?.get === 'function' && !node.soul && !/:(humanoid|body)(@.*)?$/.test(node.kind) && ![node.origin, own(id)].some(made)) return null;
  return [id, ...holds].some(drawn) ? 'it is out of the picture' : 'the page does not list it as drawn';
}

/**
 * One shot of `o.name` from the page at `page` into `out` (absolute). Answers what was shot: the spot, the camera, the
 * world time drawn and the milliseconds taken. `pw` is Playwright (found when not given). `o.view` (`{ from, to }`,
 * metres; `look --message`) puts the camera there instead of aiming at a name; `o.things` (as `lookFrom` takes them) are looked for in it.
 * `o.around` (`[x, z, wide]`, metres; `look x,z`) shows that ground. `o.rooms`: a room or a house is shown inside too (inside.mjs).
 */
export async function shoot(o, { page: address, out, profile, roots = [], pw = playwrightIn(roots), waits }) {
  const started = Date.now(), made = !!(o.made || o.around || o.whole);
  return withWorld({ address: o.hour ? atHour(address, o.hour) : address, profile, size: o.size, pw, fallback: true, nearly: !o.view, waits, most: MOST_MS, light: made }, async (page, drawn) => (made ? (await import('./made.mjs')).takeMade : takeShot)({ ...o, size: drawn.size }, { page, drawn, out, started }));
}

/** The shot itself, on a page that has drawn its world (`drawn`, as `drawnOf` says): `shoot`'s own, and that of the page
 *  kept open between looks (`./keeper.mjs`). */
export async function takeShot(o, { page, drawn, out, started = Date.now() }) {
  // #5934: a page with no capture hook is drawn with its own camera, and the answer says so; eyes need the hook.
  if (!drawn.capture) {
    if (o.view) throw fail('page-not-drawing', 'this page has no capture hook, so its camera cannot be put where your owner\'s stood');
    if (o.around) throw fail('page-not-drawing', 'this page has no capture hook, so its camera cannot be put over a spot');
    if (o.face) throw fail('face-needs-capture', `this page has no capture hook, so it cannot find ${o.name}'s face; shoot without --face draws it with the page's own camera`);
    if (o.eyes) throw fail('eyes-need-capture', `this page has no capture hook, so it cannot show ${o.name}'s own eyes; shoot without --eyes draws it with the page's own camera`);
    await settle(page);
    const at = await picture(page, out);
    return { ok: true, picture: out, spot: null, camera: { mode: 'page', is: CAMERAS.page }, fallback: drawn.why, at, eyes: false, browser: drawn.browser, ms: Date.now() - started };
  }
  if (o.view || o.around) {
    const view = o.view ?? await page.evaluate(spotView, o.around), put = () => page.evaluate(lookFrom, [view.from, view.to, o.things ?? []]);
    if (!view || !await put()) throw fail('page-not-drawing', `this page has no camera that can be put ${o.view ? 'where your owner\'s stood' : 'over a spot'}`);
    await settle(page);
    const whole = await wholeOf(page, drawn), { at: found, eye, target, ...moved } = await put(), at = await picture(page, out); // again: what was selected may move
    const r1 = (p) => p.map((n) => Math.round(n * 10) / 10);
    const mode = o.view ? 'message' : 'spot';
    return { ok: true, picture: out, ...(o.view ? {} : { at_m: o.around.slice(0, 2) }), camera: { mode, is: CAMERAS[mode], eye: r1(eye), target: r1(target), ...moved }, ...(o.things?.length ? { in_picture: found } : {}), ...(whole.note ? { note: whole.note } : {}), at, browser: drawn.browser, ms: Date.now() - started };
  }
  const frame = o.face ? 'face' : undefined;
  const aimed = await page.evaluate(([n, e, f]) => globalThis.v2.capture.aim(n, e, f), [o.name, o.eyes, frame]);
  if (!aimed) {
    const why = await page.evaluate((n) => globalThis.v2.capture.why?.(n) ?? null, o.name);
    if (why) throw fail('not-placed', `${nameSaid(o.name)} is in the world, and ${/not drawn now$/.test(why) ? 'is not drawn now' : 'the page cannot tell where'}: no picture of somewhere else is taken for it. \`look x,z\` shows a spot you know`);
    const known = await page.evaluate(() => globalThis.v2.capture.where().filter((s) => !/^souls:kind\b/.test(globalThis.v2.world?.nodes?.get?.(s.id)?.kind ?? '')).slice(0, 12).map((s) => s.name));
    throw fail('nothing-by-that-name', `no Soul, place or thing called "${o.name}" in the page; some there: ${known.map((n) => nameSaid(n)).join(', ')}`);
  }
  if (o.eyes && aimed.spot.role !== 'soul') throw fail('eyes-are-a-souls', `${nameSaid(aimed.spot.name)} is a ${aimed.spot.role}: --eyes takes a Soul`);
  if (o.face && aimed.spot.role !== 'soul') throw fail('face-is-a-souls', `${nameSaid(aimed.spot.name)} is a ${aimed.spot.role}: --face takes a Soul`);
  // A few frames for the camera's move to draw, what is still being drawn there, then the camera again (a body moves) and the picture.
  await settle(page);
  const whole = await wholeOf(page, drawn, aimed.spot.id);
  const again = await page.evaluate(([n, e, f]) => globalThis.v2.capture.aim(n, e, f), [o.name, o.eyes, frame]);
  const there = drawn.ready === 'loading' ? await page.evaluate(inPicture, aimed.spot.id) : true;
  if (there !== true && there !== null) throw fail('page-not-drawing', `${drawn.note.replace(/:.*/, '')}, and ${aimed.spot.name} cannot be shown: ${there}. ${AGAIN}`, { aimed: true });
  const aim = (again ?? aimed).aim, framed = (again ?? aimed).frame === 'face', clip = o.face && !framed ? faceClip(aim, o.size) : null;
  const at = await picture(page, out, clip);
  const mode = o.eyes ? 'eyes' : 'aimed';
  const face = o.face ? { face: framed ? { framed: 'page' } : clip ? { framed: 'cut', clip } : { framed: 'whole', why: 'the face was not in the picture: the whole picture is kept' } } : {};
  return { ok: true, picture: out, ...(drawn.note ? { note: there === null ? `${drawn.note}; whether ${nameSaid(aimed.spot.name)} is drawn yet the page does not say` : drawn.note } : whole.note ? { note: whole.note } : {}), spot: aimed.spot, camera: { mode, is: CAMERAS[mode], ...aim }, at, eyes: o.eyes, ...face, browser: drawn.browser, ms: Date.now() - started };
}

/** Everything in the picture drawn (`./whole.mjs`), and what of it did not come. A page given up as still loading has had its time. */
export const wholeOf = async (page, drawn, asked = null) => (drawn.ready === 'loading' ? { note: null } : untilWhole(page, asked, { noCard: drawn.noCard, ...drawn.whole }));

/** A few frames and a moment, for a camera's move to draw. */
export const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 400)))));

/** One more frame, unless what is to be seen was `drawn` just now, then the page as `out` (.png, or .jpg at quality 85), cut to
 *  `clip` when given; answers the world time drawn. */
export async function picture(page, out, clip = null, drawn = false) {
  if (!drawn) await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const at = await page.evaluate(() => globalThis.v2?.director?.t ?? null);
  const jpeg = /\.jpe?g$/i.test(out);
  try { await page.screenshot({ path: out, type: jpeg ? 'jpeg' : 'png', ...(jpeg ? { quality: 85 } : {}), ...(clip ? { clip } : {}) }); } catch (e) {
    // The browser's own limit (30 s), not reached with a graphics card: the same refusal as a page that is still drawing
    if (e?.name !== 'TimeoutError' && !/Timeout \d+ms exceeded/.test(e?.message ?? '')) throw e;
    throw fail('page-not-drawing', `the page is there, and this computer did not get a picture of it drawn in time. ${AGAIN}`);
  }
  return at;
}

/** In the page: how it shows it has drawn the world, or that it has none; false while neither. */
const DRAWN = () => {
  const g = globalThis;
  if (g.document?.title === 'no-entity-world') return 'no-world';
  if (g.v2?.capture?.ready()) return 'capture';
  return g.__shotReady && !g.v2?.capture ? 'shot-ready' : false;
};
/** What to do after a refusal: every one of them ends with a next step. */
const ONCE = 'If it is refused again, go on without the picture and tell your owner so.';
export const AGAIN = `Give the same command once more: what the page fetched is kept. ${ONCE}`;
const SOON = `Give the same command again in a minute. ${ONCE}`;
/** In the page: does it say it is loading, has its world come (its snapshot: a page whose server is gone marks the
 *  steps after it all the same), and how long ago did anything new come (a step of its arrival, or a file
 *  not fetched before: one asked for again and again is nothing new), ms; `seen`: its opening card is gone and it can
 *  aim, though it still waits for some of its things. */
const LOADING = () => {
  const files = new Map(), steps = performance.getEntriesByType('mark').filter((m) => m.name.startsWith('sim:'));
  for (const f of performance.getEntriesByType('resource')) { const name = f.name.split(/[?#]/)[0]; if (!files.has(name)) files.set(name, f.responseEnd); }
  return { loading: ['loading', 'ready'].includes(document.title), here: steps.some((m) => m.name === 'sim:snapshot-model-ready'),
    seen: steps.some((m) => m.name === 'sim:card-done') && !!globalThis.v2?.capture,
    quiet: performance.now() - Math.max(0, ...files.values(), ...steps.map((m) => m.startTime)) };
};
/** What the page says of its loading; `busy` when it does not answer `within` (it is computing), null when it cannot. */
async function loadingOf(page, within = 2_000) {
  let timer;
  const late = new Promise((r) => { timer = setTimeout(r, within, { busy: true }); });
  try { return await Promise.race([Promise.resolve(page.evaluate(LOADING)).then((v) => v ?? null, () => null), late]); } finally { clearTimeout(timer); }
}
const goesOn = (at, within) => !!at && (at.busy || (at.loading && (at.here || at.quiet < within)));

/**
 * How the page at hand shows it has drawn the world (#5934): its capture hook ready (`capture`); else, with
 * `fallback`, the `?shot=1` flag every world page sets once drawn (`shot-ready`). `{capture, why, ready}`, or refused
 * `page-not-drawing`: after `within` when the page does not say it is loading, or its world stays away and nothing new
 * comes; a page still loading is waited for up to `upTo`, and `say` hears once, after `sayAt`, why it takes long. Then,
 * with `nearly`, a page whose world is on screen counts all the same (`ready` 'loading', with a `note` that something may
 * be missing): the caller looks whether what it wants is drawn (`inPicture`).
 * What a page looks like never counts: a site's front page is a large picture too, and no world's.
 */
export async function drawnOf(page, { fallback = false, nearly = false, within = READY_MS, upTo = LOADING_MS, sayAt = SAY_MS, noCard = false, say = (line) => process.stderr.write(`${line}\n`) } = {}) {
  const t0 = Date.now();
  const drawn = (ms) => page.waitForFunction(DRAWN, null, { timeout: ms, polling: 100 }).then((h) => (typeof h?.jsonValue === 'function' ? h.jsonValue() : 'capture'), () => null);
  let how = null, at = null, over = false;
  const saying = setTimeout(async () => {
    const now = await loadingOf(page);
    if (over || !goesOn(now, within)) return;
    say(`Still waiting for the picture: ${noCard ? 'this computer draws without a graphics card, so one can take up to 3 minutes'
      : `${now.here || now.busy ? 'the world is there, and its models and light are being prepared, which takes longest the first time' : 'the world is still arriving'}; this can take up to ${Math.round(upTo / 1000)} s`}. If this command is cut off before it answers, give it once more, with more time.`);
  }, sayAt);
  try {
    how = await drawn(within);
    while (!how && goesOn(at = await loadingOf(page), within) && Date.now() - t0 < upTo) how = await drawn(Math.max(1, Math.min(within / 4, upTo - (Date.now() - t0))));
  } finally { over = true; clearTimeout(saying); }
  if (how === 'capture') return { capture: true, ready: 'capture' };
  if (how === 'shot-ready' && fallback) return { capture: false, ready: 'shot-ready', why: 'this page has no capture hook (an older world page), so the picture is the page\'s own camera' };
  const seconds = Math.round((Date.now() - t0) / 1000);
  if (!how && nearly && goesOn(at, within) && (await loadingOf(page, within))?.seen) return { capture: true, ready: 'loading', note: `the page was still loading after ${seconds} s: something may be missing in the picture` };
  throw fail('page-not-drawing', how === 'no-world' ? `the page has no world to draw: the world may be starting. ${SOON}`
    : goesOn(at, within) ? `the page was still loading the world after ${seconds} s. ${AGAIN}`
      : at?.loading ? `the page says it is loading, but its world did not come and nothing new did for ${Math.round(at.quiet / 1000)} s: the connection or the world may be down. ${SOON}` : `the page drew no world within ${within / 1000} s, and does not say it is loading. ${AGAIN}`);
}

/** The world a page's address names (`/w/<world>/`), or null. */
const worldIn = (address) => /^\/w\/([^/]+)/.exec(new URL(address).pathname)?.[1] ?? null;

/**
 * The page at `address`, anonymous, in the headless browser on `profile`, once it has drawn the world: `f(page, drawn)`'s
 * answer, the browser closed after. `shoot` and `view` (#3687) both look through it. With `fallback` (#5934), a page
 * with no capture hook still counts once drawn, and `drawn.capture` is false: `f` takes the page's own camera.
 * `nearly`: as `drawnOf`'s. `prepare(page)` runs before the page loads (K57's clip: its routes and init script).
 * `waits`: other limits than `drawnOf`'s own, for a test.
 */
export async function withWorld({ most = null, ...world }, f) {
  let close = null, late = null, over = false;
  const tooLong = new Promise((_, no) => { if (most) late = setTimeout(() => { over = true; no(fail('page-not-drawing', `the page did not answer for ${Math.round(most / 1000)} s. ${AGAIN}`)); void close?.(); }, most); });
  const work = async () => { const w = await openWorld({ ...world, began: (c) => { close = c; if (over) void c(); } }); return f(w.page, { ...w.drawn, size: w.size }); };
  try {
    const done = work();
    done.catch(() => {}); // what is cut off by the time has nobody to tell
    return await Promise.race([done, tooLong]);
  } finally { clearTimeout(late); await close?.(); }
}

/** `withWorld`'s page, open and drawn: `{ page, size, drawn, close }`. Whoever opens it closes it; `began(close)` is told as soon as
 *  there is a browser, so that it can be ended while its page still loads. */
export async function openWorld({ address, profile, size, pw, fallback = false, nearly = false, timings = null, prepare = null, waits = {}, keeper = false, light = false, began = null }) {
  if (!pw) throw fail('no-browser', NO_BROWSER);
  mkdirSync(profile, { recursive: true, mode: 0o700 });
  // one browser at a time on the profile: a page kept open between looks (which is `keeper` itself) lets go of it first
  if (!keeper && (existsSync(keeperAt(profile)) || process.platform === 'win32')) await atKeeper(keeperAt(profile), { op: 'quit' }, 8_000).catch(() => {});
  const t0 = Date.now(), { ctx, page, browser, noCard } = await launch(pw, profile, size);
  if (timings) timings.launchMs = Date.now() - t0;   // #6086: what a picture costs, step by step
  // the browser is gone whatever happened; one that will not close is not waited for: it ends with this process
  let closes = null;
  const close = () => (closes ??= new Promise((ok) => { const t = setTimeout(ok, CLOSE_MS); ctx.close().catch(() => {}).then(() => { clearTimeout(t); ok(); }); }));
  began?.(close);
  try {
    if (prepare) await prepare(page);
    if (light && sizeFor(size, noCard) !== size) { const [width, height] = (size = sizeFor(size, noCard)); await page.setViewportSize({ width, height }); }
    await page.goto(anonymous(address, light && noCard), { waitUntil: 'domcontentloaded', timeout: READY_MS })
      .catch((e) => { throw fail('page-not-reachable', `the page did not load: ${String(e.message ?? e).split('\n')[0].slice(0, 120)}. ${SOON}`); });
    if (timings) timings.loadMs = Date.now() - t0 - timings.launchMs;
    // the site may answer a world it does not have with another page of its own: never a picture of that
    const itsOwn = () => { const asked = worldIn(address), shown = page.url?.() ?? address; if (asked !== null && worldIn(shown) !== asked) throw fail('page-not-drawing', `the site answered with another page than the world ${asked}'s (${new URL(shown).pathname}): the world may be gone, renamed or not open to visitors. Ask your owner for the address of its page and give it as --page <url>`); };
    itsOwn();
    const drawn = await drawnOf(page, { fallback, nearly, noCard, ...waits });
    itsOwn();
    if (timings) timings.drawnMs = Date.now() - t0 - timings.launchMs - timings.loadMs;
    return { page, size, drawn: { ...drawn, browser, noCard }, close };
  } catch (e) { await close(); throw e; }
}

/** Where the page kept open on a profile listens (`./keeper.mjs`). */
export const keeperAt = (profile) => `${profile}.sock`;
/** One question to the page kept open between looks, listening at `socket`; its answer. */
export function atKeeper(socket, req, ms) {
  return new Promise((ok, no) => {
    const c = atSocket(socket, (path) => createConnection(path)), t = setTimeout(() => { c.destroy(); no(fail('keeper-silent', 'no answer')); }, ms);
    let said = '';
    const over = (f, v) => { clearTimeout(t); c.destroy(); f(v); };
    c.on('connect', () => c.write(`${JSON.stringify(req)}\n`));
    c.on('data', (d) => { said += d; if (said.includes('\n')) { try { over(ok, JSON.parse(said.slice(0, said.indexOf('\n')))); } catch (e) { over(no, e); } } });
    c.on('error', (e) => over(no, e));
    c.on('close', () => over(no, fail('keeper-gone', 'it ended')));
  });
}

/**
 * The words a shot gives when there is no browser: why, and R7's brief from the Soul's daemon (`look`) with what
 * `find` says of the name. `ask` is the daemon call (`(req) => answer`), or null when the home has no Soul.
 */
export async function inWords(o, why, ask) {
  const out = { ok: true, picture: null, why, name: o.name };
  if (!ask) return { ...out, words: null, note: 'no Soul in this home to describe it' };
  const [brief, found] = await Promise.all([ask({ op: 'look' }).catch(() => null), ask({ op: 'find', words: o.name, limit: 5 }).catch(() => null)]);
  return { ...out, words: { brief, found } };
}

/** `picture`: the creator sends a shot to the directory as the world's list picture (G6's check there). */
export async function setListPicture({ directory, world, as, file }, get = fetch) {
  const picture = readFileSync(file).toString('base64url');
  const r = await get(new URL('/v1/worlds/settings', directory).href, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer test:${as}` },
    body: JSON.stringify({ world, picture }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(body.refused ?? `http-${r.status}`, `the directory refused the picture: ${body.refused ?? r.status}`);
  return { ok: true, world, picture: typeof body.world?.picture === 'string' ? `${body.world.picture.length} characters` : null };
}

/** `souls.mjs shoot …`: a shot, its words when there is no browser, or `picture`. `ask` reaches the Soul's daemon. */
export async function runShoot(args, { home, env = {}, cwd = process.cwd(), ask = null, pw } = {}) {
  const o = parseShoot(args);
  if (o.picture) return setListPicture({ directory: o.directory, world: o.world, as: o.as, file: resolve(cwd, o.picture) });
  const page = pageOf(o, home, env);
  try {
    return await shoot(o, { page, out: resolve(cwd, o.out), profile: join(home, 'cache', 'shoot-browser'), roots: playwrightRoots(home, env, cwd), ...(pw !== undefined ? { pw } : {}) });
  } catch (e) {
    if (e.code !== 'no-browser') throw e;
    return inWords(o, e.message, ask);
  }
}
