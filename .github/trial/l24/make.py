# The bench's world is the one src/creator/under-ground.world.test.mjs starts; tail.mjs times commands on it. make.py <out>
import re, sys
h = open('src/creator/under-ground.world.test.mjs').read()
h = h[:h.index("const god = (...args) => cli(GOD, godHome, args);")]
def swap(a, b):
    global h
    assert a in h, a
    h = h.replace(a, b)
swap("import { after, before, test } from 'node:test';", "import net from 'node:net';")
swap("import { copySpace } from './space.mjs';\n", "")
swap("dirname(fileURLToPath(import.meta.url))", "process.env.CLIENT_SRC + '/src/creator'")
for a in ('../../test/home.mjs', '../daemon/client.mjs', '../home/home.mjs', '../../kit/share/v2/tools/teardown/stop.mjs'):
    to = '/' + a[6:] if a.startswith('../../') else '/src/' + a[3:]
    h, n = re.subn(r"import (\{[^}]*\}) from '" + re.escape(a) + "';", lambda m: "const " + m.group(1) + " = await import(process.env.CLIENT_SRC + '" + to + "');", h)
    assert n == 1, a
swap("before(async () => {", "async function begin() {")
swap("  ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind)).id;\n});", "  ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind)).id;\n}")
swap("after(async () => {", "async function end() {")
swap("  await stopThenRemove(procs, dir);\n});", "  await stopThenRemove(procs, dir);\n}")
swap("ws://${m[1]}/v2/ws", "ws://${await relay(m[1])}/v2/ws")
swap("'--things', '0'", "'--things', THINGS")
swap("'testworld-s1-t0.facts.json'", "`testworld-s1-t${THINGS}.facts.json`")
swap("console.log(`$ souls-god ${args.join(' ')}\\n${last.slice(0, 600)}`);", "")
swap("let godHome, ground, socket;", "const THINGS = process.env.THINGS ?? '0';\nlet godHome, ground, socket;")
open(sys.argv[1], 'w').write(h + open('.github/trial/l24/tail.mjs').read())
