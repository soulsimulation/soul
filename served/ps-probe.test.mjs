// TEMPORARY (souls#7567): times one process listing under each environment on Windows; removed before review.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const LIST = "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Select-Object ProcessId,@{n='Up';e={[int]((Get-Date)-$_.CreationDate).TotalSeconds}},CommandLine | ConvertTo-Json -Compress";
const NAMED = `Import-Module CimCmdlets, Microsoft.PowerShell.Utility; ${LIST}`;

test('K7567 probe: a process listing per environment', { skip: process.platform !== 'win32' }, (t) => {
  const home = mkdtempSync(join(tmpdir(), 'k7567-'));
  const bare = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, SYSTEMROOT: process.env.SYSTEMROOT };
  const lad = { ...bare, LOCALAPPDATA: join(home, 'lad'), APPDATA: join(home, 'ad') };
  const run = (name, env, script) => {
    const t0 = Date.now();
    let ok = 'ok';
    try { execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { env, encoding: 'utf8', windowsHide: true, timeout: 60_000 }); } catch (e) { ok = e.code ?? String(e.message).slice(0, 80); }
    t.diagnostic(`K7567 ${name}: ${Date.now() - t0} ms ${ok}`);
  };
  run('full', process.env, LIST);
  run('full named', process.env, NAMED);
  run('bare named', bare, NAMED);
  run('bare', bare, LIST);
  run('bare+localappdata 1', lad, LIST);
  run('bare+localappdata 2', lad, LIST);
});
