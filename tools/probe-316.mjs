// Temporary (soul#316): how long one process-table read takes on this machine, by query and environment.
import { execFileSync } from 'node:child_process';

const queries = {
  cim: "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -match 'daemon.mjs.+--home.+--soul' } | " +
    "Select-Object ProcessId,WorkingSetSize,@{n='Up';e={[int]((Get-Date)-$_.CreationDate).TotalSeconds}},CommandLine | ConvertTo-Json -Compress",
  cimTree: 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,@{n=\'Started\';e={if ($_.CreationDate) { ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() }}} | ConvertTo-Json -Compress',
  wql: "foreach ($p in ([wmisearcher]'SELECT ProcessId,ParentProcessId,CreationDate,WorkingSetSize,Name,CommandLine FROM Win32_Process').Get()) { " +
    "$c = ''; if ($p.Name -eq 'node.exe' -and $p.CommandLine -match 'daemon.mjs.+--home.+--soul') { $c = $p.CommandLine }; " +
    "[string]$p.ProcessId + \"`t\" + $p.ParentProcessId + \"`t\" + $p.CreationDate + \"`t\" + $p.WorkingSetSize + \"`t\" + $c }",
  nothing: '1',
};
const full = process.env;
const stripped = { PATH: process.env.PATH, HOME: process.env.RUNNER_TEMP, USERPROFILE: process.env.RUNNER_TEMP, ...(process.env.SYSTEMROOT ? { SYSTEMROOT: process.env.SYSTEMROOT } : {}) };
const bare = { PATH: process.env.PATH, HOME: process.env.RUNNER_TEMP };
for (const [envName, env] of [['full', full], ['path+home+systemroot', stripped], ['path+home', bare]]) {
  for (const [name, q] of Object.entries(queries)) {
    for (const round of [1, 2]) {
      const t = Date.now();
      let text = '', err = '';
      try { text = String(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', q], { encoding: 'utf8', windowsHide: true, env, maxBuffer: 256 << 20 })); }
      catch (e) { err = String(e.message).slice(0, 200); }
      console.log(`${envName.padEnd(22)} ${name.padEnd(8)} #${round} ${String(Date.now() - t).padStart(6)} ms  ${text.length} chars ${err}`);
      if (name === 'wql' && round === 1 && envName === 'full') console.log(text.split('\n').slice(0, 3).join('\n'));
    }
  }
}
