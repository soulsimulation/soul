// A trial, never merged: on a computer that shows no Chrome or Edge, the client's own setup, one picture and two seconds
// of film of a plain local page, with the headless browser alone and then with the full one, for comparison.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ownLibs, sharedLib } from '../../src/shoot/driver.mjs';
import { playwrightFor } from '../../src/shoot/recall.mjs';
import { setupCommand, state } from '../../src/shoot/setup.mjs';
import { parseShoot, shoot } from '../../src/shoot/shoot.mjs';
import { rangeTrack, takeSpan } from '../../src/shoot/clip.mjs';

const root = mkdtempSync(join(tmpdir(), 'first-film-')), out = process.argv[2], home = join(root, 'souls'), none = join(root, 'none');
mkdirSync(home); mkdirSync(none); mkdirSync(out, { recursive: true });
// No Chrome and no Edge for the client and its driver; the cache folder is a new one.
if (process.platform === 'win32') for (const k of Object.keys(process.env)) if (/^(localappdata|programfiles|programfiles\(x86\)|programw6432)$/i.test(k)) process.env[k] = none;
const PAGE = `<!doctype html><title>plain</title><body style="margin:0"><canvas id="c" aria-label="Live 3D view of the world" style="display:block;width:100vw;height:100vh"></canvas><script>
const c = document.getElementById('c'); c.width = innerWidth; c.height = innerHeight; const g = c.getContext('webgl2', { preserveDrawingBuffer: true });
const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); return x; }, p = g.createProgram();
g.attachShader(p, sh(g.VERTEX_SHADER, '#version 300 es\\nvoid main(){vec2 v=vec2(gl_VertexID%2*4-1,gl_VertexID/2*4-1);gl_Position=vec4(v,0,1);}'));
g.attachShader(p, sh(g.FRAGMENT_SHADER, '#version 300 es\\nprecision highp float;uniform float t;uniform vec2 r;out vec4 o;void main(){vec2 u=(gl_FragCoord.xy*2.-r)/r.y;float d=length(u-vec2(sin(t),cos(t*.7))*.5);o=vec4(mix(vec3(.2,.5,.2),vec3(.9,.7,.2),smoothstep(.31,.3,d)),1);}'));
g.linkProgram(p); g.useProgram(p); const T = g.getUniformLocation(p, 't'); g.uniform2f(g.getUniformLocation(p, 'r'), c.width, c.height); g.viewport(0, 0, c.width, c.height);
(function draw() { g.uniform1f(T, performance.now() / 1000); g.drawArrays(g.TRIANGLES, 0, 3); requestAnimationFrame(draw); })();
const e = g.getExtension('WEBGL_debug_renderer_info');
globalThis.v2 = { director: { get t() { return Math.round(performance.now() * 1000); } }, capture: { ready: () => true, where: () => [], aim: (n) => ({ spot: { id: 'n-1', name: n, role: 'thing' }, aim: { eye: [0, 1, 5], target: [0, 0, 0] } }) }, gl: e ? g.getParameter(37446) : '' };
globalThis.__soulsShot = { cue: () => true, play: () => true };
</script>`;
// The page is a file on this machine's disk; the browser is handed it for the one name the client's own tests use, so no
// server runs and nothing is asked of the network.
const file = join(root, 'page.html'), page = 'https://soul.example/w/plain/'; writeFileSync(file, PAGE);
const withPage = (pw) => ({ chromium: { launchPersistentContext: async (...a) => {
  const ctx = await pw.chromium.launchPersistentContext(...a);
  await ctx.route((u) => u.href.startsWith(page), (r) => r.fulfill({ path: file, contentType: 'text/html' }));
  return ctx;
} } });
const size = (d) => readdirSync(d, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).reduce((n, f) => n + statSync(join(f.parentPath, f.name)).size, 0);
const say = (k, v) => console.log(k, JSON.stringify(v));
let bad = 0;
async function once(kind) {
  const pw = withPage(playwrightFor(home, process.env, none)), profile = join(root, `profile-${kind}`);
  try {
    const s = await shoot(parseShoot(['ball']), { page, out: join(out, `${kind}.png`), profile, pw });
    say(`${kind} picture`, { ok: s.ok, browser: s.browser, ms: s.ms, bytes: statSync(join(out, `${kind}.png`)).size });
    const t = await takeSpan({ address: page, profile, pw, seconds: 2, bps: 4_000_000, track: rangeTrack(0, 10), aim: async () => ({}), wrong: () => null, after: async (p) => ({ gl: await p.evaluate(() => globalThis.v2.gl) }) });
    const film = Buffer.concat(t.chunks); writeFileSync(join(out, `${kind}.webm`), film);
    say(`${kind} film`, { gl: t.gl, mime: t.mime, size: t.size, frames: t.frames, seconds: t.seconds, fps: t.fps, bytes: film.length, webm: film.subarray(0, 4).toString('hex') === '1a45dfa3', refused: t.refused });
    if (!t.frames || t.refused || film.subarray(0, 4).toString('hex') !== '1a45dfa3') bad++;
  } catch (e) { bad++; say(`${kind} failed`, { code: e.code, message: e.message }); }
}
say('before', state(home, { cwd: none }));
const set = await setupCommand(home, ['--yes', '--browser'], { cwd: none });
say('setup', set);
if (!set.ready) bad++;
const lib = sharedLib(process.env);
say('kept', { shared: ownLibs(home, { env: process.env })[0] === lib, there: readdirSync(join(lib, 'browsers')), mb: Math.round(size(lib) / 1e6), home: readdirSync(home) });
await once('headless');
const full = join(root, 'full'), got = spawnSync(process.execPath, [join(lib, 'node_modules', 'playwright-core', 'cli.js'), 'install', 'chromium', '--no-shell'], { env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: full }, stdio: 'ignore' });
say('full browser', { status: got.status, mb: Math.round(size(full) / 1e6) });
process.env.PLAYWRIGHT_BROWSERS_PATH = full;
await once('full');
console.log(bad ? `FAILED ${bad}` : 'ALL WORKED');
process.exit(bad ? 1 : 0);
