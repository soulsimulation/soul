// OS command adapters. Linux and Windows unit files stay inside the home; the macOS plist goes in the user's
// LaunchAgents folder so launchd loads it again after a restart or logout. Tests supply exec and agentsDir and never
// touch a real scheduler or the owner's real Library folder.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { clientOf, folderOf } from '../home/home.mjs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { area } from './state.mjs';
import { FOLDER_COPIES } from '../upgrade/writes.mjs';
import { HARNESSES, harnessOf } from '../help/harness.mjs';
const execFileAsync = promisify(execFile);
const xml = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
const unit = (s) => '"' + String(s).replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('%', '%%').replaceAll('\n', '\\n') + '"';
/** The agent harness this runs in, read from the one table of apps (../help/harness.mjs, souls#7102): the app the
 * help pages find, by Away's name for it. `unknown` (#5950, for a feedback note): 'unknown' when Away runs no such
 * app, no throw. */
export function detectHarness(env = process.env, explicit, { unknown = false } = {}) {
  const runs = HARNESSES.filter((h) => h.away), names = runs.map((h) => h.away).join(' or ');
  if (explicit && runs.some((h) => h.away === explicit)) return explicit;
  if (explicit) throw Object.assign(new Error(`Supported away harnesses are ${names}.`), { code: 'away-harness' });
  const app = harnessOf(env);
  if (app.away) return app.away;
  if (unknown) return 'unknown';
  const seen = app.page === 'other' ? 'Cannot detect your agent harness' : `Away does not run in ${app.label} yet`;
  throw Object.assign(new Error(`${seen}. Run away on ${runs.map((h) => `--harness ${h.away}`).join(' or ')} after owner consent in chat.`), { code: 'away-harness' });
}
async function command(exec, name, args, missingOkay = false) {
  try {
    const result = await exec(name, args);
    if (result?.code) throw Object.assign(new Error('scheduler command failed'), { code: result.code, stderr: result.stderr });
  } catch (e) {
    const missing = /no such process|could not find service|not found|does not exist|cannot find the file|not loaded|does not exist/i.test(String(e.stderr ?? ''));
    if (missingOkay && missing) return;
    throw Object.assign(new Error('The operating system refused the away job change. Check its background scheduler approval, then retry away on or away off.'), { code: 'away-job-refused' });
  }
}
/** The real LaunchAgents folder. Under the test runner it is refused, so a test that forgets agentsDir fails, never
 * writes into the owner's real Library folder. */
export function launchAgents(env = process.env) {
  if (env.NODE_TEST_CONTEXT) throw Object.assign(new Error('A test must pass agentsDir; the real LaunchAgents folder is refused under test.'), { code: 'away-test-launchagents' });
  return join(homedir(), 'Library', 'LaunchAgents');
}
/** souls#7216: the start entry's folder in the home: its launcher, and on Linux and Windows its unit or task file. */
export const startArea = (home) => join(home, 'startup');
/** One scheduler entry of a home. `kind` 'away' is Away's job, each minute; 'start' (souls#7216) the start entry,
 * once as the owner logs in after the computer starts. */
function jobOf({ home, platform = process.platform, agentsDir, kind = 'away' }) {
  const key = createHash('sha256').update(home).digest('hex').slice(0, 12), id = `game.soul.${kind}.${key}`;
  if (!['darwin', 'linux', 'win32'].includes(platform)) throw Object.assign(new Error(kind === 'away' ? 'Away supports macOS, Linux systemd user timers and Windows Task Scheduler.' : 'Starting with the computer is for macOS (launchd), Linux (a systemd user unit) and Windows (Task Scheduler).'), { code: kind === 'away' ? 'away-os' : 'startup-os' });
  const launch = kind === 'away' ? area(home) : startArea(home);
  const dir = platform === 'darwin' ? agentsDir ?? launchAgents() : kind === 'away' ? join(launch, 'jobs') : launch;
  const ext = platform === 'darwin' ? 'plist' : platform === 'linux' ? (kind === 'away' ? 'timer' : 'service') : 'xml';
  return { id, platform, kind, launch, file: join(dir, `${id}.${ext}`), ...(platform === 'linux' && kind === 'away' ? { service: join(dir, `${id}.service`) } : {}) };
}
/** Why the launcher could not start the dispatcher (`away-node-missing`, `away-client-missing`), or null. */
export const launchErrorFile = (home) => join(area(home), 'launch-error.json');
export function launchError(home) {
  try { return JSON.parse(readFileSync(launchErrorFile(home), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; return { reason: 'away-launch-error-unreadable' }; }
}
const sh = (s) => `'${String(s).replaceAll("'", `'\\''`)}'`;
const cmd = (s) => String(s).replaceAll('%', '%%');
/**
 * The job runs a stable launcher in the home, never a versioned node or client path directly: after a node or client
 * upgrade the path saved at `away on` may be gone. The launcher takes that node if it is still there, else `node` on
 * the owner's PATH; `launch.mjs` then takes the client saved at `away on` if it is still there, else the home folder's
 * `soul.mjs` (or its earlier name, `eden.mjs` or `souls.mjs`: the served client, which hands off to the home's own).
 * When neither is found it writes the reason to `away/launch-error.json`, which `away status` shows as the resting reason; a launch that resolves both clears it.
 */
export function writeLauncher({ home, platform = process.platform, node = process.execPath, script, path = process.env.PATH ?? '', dir = area(home), run = ['away', 'dispatch'] }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const errorFile = join(dir, 'launch-error.json'), entry = join(dir, 'launch.mjs');
  // #5893: a served client's own unpacked file is its version's; after an upgrade the previous one is still kept, so
  // the job takes the home's installed client (`bin/eden.mjs`), which runs whichever version is current.
  const unpacked = script && clientOf(script).version !== null;
  const clients = [...new Set([unpacked ? join(home, 'bin', 'eden.mjs') : script, ...FOLDER_COPIES.map((n) => join(folderOf(home), n))].filter(Boolean))];
  writeFileSync(entry, `// Written by the client's installer. Finds the current client, then runs \`${run.join(' ')}\` once.
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const home = ${JSON.stringify(home)}, errorFile = ${JSON.stringify(errorFile)};
const client = ${JSON.stringify(clients)}.find((f) => existsSync(f));
if (!client) { writeFileSync(errorFile, JSON.stringify({ reason: 'away-client-missing', at: Date.now() }) + '\\n', { mode: 0o600 }); process.exit(1); }
rmSync(errorFile, { force: true });
process.exit(spawnSync(process.execPath, [client, '--home', home, ...${JSON.stringify(run)}], { stdio: 'inherit' }).status ?? 1);
`, { mode: 0o600 });
  const missing = JSON.stringify({ reason: 'away-node-missing' });
  if (platform === 'win32') {
    const file = join(dir, 'launch.cmd');
    writeFileSync(file, `@echo off\r\nset "PATH=${cmd(path)}"\r\nset "SOULS_NODE=${cmd(node)}"\r\nif not exist "%SOULS_NODE%" set "SOULS_NODE="\r\nif not defined SOULS_NODE for %%N in (node.exe) do set "SOULS_NODE=%%~$PATH:N"\r\nif not defined SOULS_NODE (\r\n  >"${cmd(errorFile)}" echo ${missing}\r\n  exit /b 1\r\n)\r\n"%SOULS_NODE%" "${cmd(entry)}"\r\n`, { mode: 0o600 });
    return { file, program: 'cmd.exe', args: ['/d', '/s', '/c', `""${file}""`] };
  }
  const file = join(dir, 'launch.sh');
  writeFileSync(file, `#!/bin/sh\nPATH=${sh(path)}; export PATH\nnode=${sh(node)}\n[ -x "$node" ] || node=$(command -v node) || node=\nif [ -z "$node" ]; then printf '%s\\n' ${sh(missing)} > ${sh(errorFile)}; exit 1; fi\nexec "$node" ${sh(entry)}\n`, { mode: 0o700 });
  return { file, program: '/bin/sh', args: [file] };
}
export async function installJob({ home, platform = process.platform, exec = execFileAsync, uid = process.getuid?.(), node = process.execPath, script, agentsDir, env = process.env }) {
  const job = jobOf({ home, platform, agentsDir }), launcher = writeLauncher({ home, platform, node, script, path: env?.PATH ?? '' });
  rmSync(launchErrorFile(home), { force: true });
  mkdirSync(dirname(job.file), { recursive: true, mode: platform === 'darwin' ? 0o755 : 0o700 });
  if (platform === 'darwin') {
    const target = `gui/${uid}`;
    writeFileSync(job.file, `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>Label</key><string>${job.id}</string><key>ProgramArguments</key><array>${[launcher.program, ...launcher.args].map((s) => `<string>${xml(s)}</string>`).join('')}</array><key>StartInterval</key><integer>60</integer><key>RunAtLoad</key><true/></dict></plist>`, { mode: 0o600 });
    await command(exec, 'launchctl', ['bootout', `${target}/${job.id}`], true);
    try { await command(exec, 'launchctl', ['bootstrap', target, job.file]); }
    catch (e) { await removeJob({ home, platform, exec, uid, job }); throw e; }
  } else if (platform === 'linux') {
    writeFileSync(job.service, `[Unit]\nDescription=Check this Souls home's away work\n[Service]\nType=oneshot\nExecStart=${[launcher.program, ...launcher.args].map(unit).join(' ')}\n`, { mode: 0o600 });
    writeFileSync(job.file, `[Unit]\nDescription=Check this Souls home's away work each minute\n[Timer]\nOnCalendar=*-*-* *:*:00\nPersistent=true\nUnit=${job.id}.service\n[Install]\nWantedBy=timers.target\n`, { mode: 0o600 });
    try {
      await command(exec, 'systemctl', ['--user', 'link', job.service, job.file]);
      await command(exec, 'systemctl', ['--user', 'daemon-reload']);
      await command(exec, 'systemctl', ['--user', 'enable', '--now', `${job.id}.timer`]);
      await command(exec, 'systemctl', ['--user', 'start', `${job.id}.service`]);
    } catch (e) { await removeJob({ home, platform, exec, uid, job }); throw e; }
  } else {
    // Task Scheduler owns one task per Souls home. cmd /s /c ""<launcher>"" keeps a launcher path with spaces whole.
    const quoted = launcher.args.join(' ');
    // #5891: schtasks reads a task file as UTF-16 ("unable to switch the encoding" for UTF-8), so it is written so, with its mark.
    writeFileSync(job.file, `\ufeff<?xml version="1.0" encoding="UTF-16"?><Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><Triggers><TimeTrigger><Repetition><Interval>PT1M</Interval><StopAtDurationEnd>false</StopAtDurationEnd></Repetition><StartBoundary>2020-01-01T00:00:00</StartBoundary><Enabled>true</Enabled></TimeTrigger></Triggers><Principals><Principal id="Author"><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals><Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><StartWhenAvailable>true</StartWhenAvailable><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><ExecutionTimeLimit>PT0S</ExecutionTimeLimit></Settings><Actions Context="Author"><Exec><Command>${xml(launcher.program)}</Command><Arguments>${xml(quoted)}</Arguments></Exec></Actions></Task>`, { encoding: 'utf16le', mode: 0o600 });
    try { await command(exec, 'schtasks.exe', ['/Create', '/TN', job.id, '/XML', job.file, '/F']); await command(exec, 'schtasks.exe', ['/Run', '/TN', job.id]); }
    catch (e) { await removeJob({ home, platform, exec, uid, job }); throw e; }
  }
  return { ...job, approval: 'If your operating system asks permission for background work, approve this Souls job. No work can run while this computer is asleep.' };
}
/** souls#7216: the home's start entry, where it is or would be. */
export const startJobOf = ({ home, platform = process.platform, agentsDir }) => jobOf({ home, platform, agentsDir, kind: 'start' });
/**
 * souls#7216: the start entry, written on the owner's yes. As the owner logs in after the computer starts, the OS runs
 * the home's launcher once, which runs `automation startup run`: the Souls' background processes, and nothing else (no
 * model, no turn). macOS: a LaunchAgent that runs at load (AbandonProcessGroup, so the processes it starts outlive it);
 * Linux: a systemd user service wanted by the login's default target (KillMode=process, the same); Windows: a task at
 * the owner's logon. `removeJob({ job: startJobOf(...) })` takes it away.
 */
export async function installStartJob({ home, platform = process.platform, exec = execFileAsync, uid = process.getuid?.(), node = process.execPath, script, agentsDir, env = process.env }) {
  if ((process.env.NODE_TEST_CONTEXT || env?.NODE_TEST_CONTEXT) && exec === execFileAsync) throw Object.assign(new Error('A test must pass exec; the real scheduler is refused under test.'), { code: 'away-test-launchagents' });
  const job = startJobOf({ home, platform, agentsDir });
  const launcher = writeLauncher({ home, platform, node, script, path: env?.PATH ?? '', dir: job.launch, run: ['automation', 'startup', 'run'] });
  mkdirSync(dirname(job.file), { recursive: true, mode: platform === 'darwin' ? 0o755 : 0o700 });
  if (platform === 'darwin') {
    const target = `gui/${uid}`;
    writeFileSync(job.file, `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>Label</key><string>${job.id}</string><key>ProgramArguments</key><array>${[launcher.program, ...launcher.args].map((s) => `<string>${xml(s)}</string>`).join('')}</array><key>RunAtLoad</key><true/><key>AbandonProcessGroup</key><true/></dict></plist>`, { mode: 0o600 });
    await command(exec, 'launchctl', ['bootout', `${target}/${job.id}`], true);
    try { await command(exec, 'launchctl', ['bootstrap', target, job.file]); }
    catch (e) { await removeJob({ home, platform, exec, uid, job }); throw e; }
  } else if (platform === 'linux') {
    writeFileSync(job.file, `[Unit]\nDescription=Start this Souls home's background processes\n[Service]\nType=oneshot\nKillMode=process\nExecStart=${[launcher.program, ...launcher.args].map(unit).join(' ')}\n[Install]\nWantedBy=default.target\n`, { mode: 0o600 });
    try {
      await command(exec, 'systemctl', ['--user', 'link', job.file]);
      await command(exec, 'systemctl', ['--user', 'daemon-reload']);
      await command(exec, 'systemctl', ['--user', 'enable', `${job.id}.service`]);
    } catch (e) { await removeJob({ home, platform, exec, uid, job }); throw e; }
  } else {
    const user = env?.USERNAME ? `${env.USERDOMAIN ? `${env.USERDOMAIN}\\` : ''}${env.USERNAME}` : null;
    writeFileSync(job.file, `\ufeff<?xml version="1.0" encoding="UTF-16"?><Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><Triggers><LogonTrigger><Enabled>true</Enabled>${user ? `<UserId>${xml(user)}</UserId>` : ''}</LogonTrigger></Triggers><Principals><Principal id="Author"><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals><Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><ExecutionTimeLimit>PT0S</ExecutionTimeLimit></Settings><Actions Context="Author"><Exec><Command>${xml(launcher.program)}</Command><Arguments>${xml(launcher.args.join(' '))}</Arguments></Exec></Actions></Task>`, { encoding: 'utf16le', mode: 0o600 });
    try { await command(exec, 'schtasks.exe', ['/Create', '/TN', job.id, '/XML', job.file, '/F']); }
    catch (e) { await removeJob({ home, platform, exec, uid, job }); throw e; }
  }
  return { ...job, launcher: launcher.file };
}
/** Removes the job from its scheduler and its files; gives its id and the files that were there (#5923). */
export async function removeJob({ home, platform = process.platform, exec = execFileAsync, uid = process.getuid?.(), agentsDir, job = jobOf({ home, platform, agentsDir }) }) {
  if (process.env.NODE_TEST_CONTEXT && exec === execFileAsync) throw Object.assign(new Error('A test must pass exec; the real scheduler is refused under test.'), { code: 'away-test-launchagents' });
  const launch = job.launch ?? (home ? area(home) : null);
  const files = [job.file, job.service, ...(launch ? ['launch.sh', 'launch.cmd', 'launch.mjs', 'launch-error.json'].map((f) => join(launch, f)) : [])].filter((f) => f && existsSync(f));
  if (job.platform === 'darwin') await command(exec, 'launchctl', ['bootout', `gui/${uid}/${job.id}`], true);
  else if (job.platform === 'linux') {
    await command(exec, 'systemctl', ['--user', 'disable', '--now', `${job.id}.timer`], true);
    await command(exec, 'systemctl', ['--user', 'stop', `${job.id}.service`], true);
    await command(exec, 'systemctl', ['--user', 'disable', `${job.id}.service`], true);
  } else {
    await command(exec, 'schtasks.exe', ['/End', '/TN', job.id], true);
    await command(exec, 'schtasks.exe', ['/Delete', '/TN', job.id, '/F'], true);
  }
  rmSync(job.file, { force: true }); if (job.service) rmSync(job.service, { force: true });
  if (launch) for (const f of ['launch.sh', 'launch.cmd', 'launch.mjs', 'launch-error.json']) rmSync(join(launch, f), { force: true });
  if (job.platform === 'linux') await command(exec, 'systemctl', ['--user', 'daemon-reload'], true);
  return { ok: true, removed: true, id: job.id, platform: job.platform, files };
}
/** Whether the OS scheduler holds this job now: true, false, or null when the scheduler cannot say. Changes nothing. */
export async function jobLoaded({ job, exec = execFileAsync, uid = process.getuid?.() }) {
  if (!job?.id) return false;
  const [name, args] = job.platform === 'darwin' ? ['launchctl', ['print', `gui/${uid}/${job.id}`]]
    : job.platform === 'linux' ? ['systemctl', ['--user', ...(job.kind === 'start' ? ['is-enabled', `${job.id}.service`] : ['is-active', `${job.id}.timer`])]] : ['schtasks.exe', ['/Query', '/TN', job.id]];
  try {
    const result = await exec(name, args);
    if (result?.code) throw Object.assign(new Error('scheduler probe failed'), result);
    return job.platform === 'linux' ? String(result?.stdout ?? '').trim() === (job.kind === 'start' ? 'enabled' : 'active') : true;
  } catch (e) {
    if (job.platform === 'linux' && /^(inactive|failed|activating|deactivating|disabled|not-found)/.test(String(e.stdout ?? '').trim())) return false;
    return /no such process|could not find service|not found|cannot find the file|not loaded|does not exist/i.test(String(e.stderr ?? '')) ? false : null;
  }
}
