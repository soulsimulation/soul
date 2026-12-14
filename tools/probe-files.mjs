// Temporary (soul#316): when each test file ran.
const f = process.argv[1] ?? '';
if (/\.test\.mjs$/.test(f)) {
  const t0 = new Date().toISOString();
  process.on('exit', () => console.log(`PROBE-FILE ${t0} ${new Date().toISOString()} ${f.split(/[\\/]/).slice(-2).join('/')}`));
}
