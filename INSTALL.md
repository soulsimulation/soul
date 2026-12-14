# Installing a `soul` release before a world serves it

**The promise (soulsimulation/soulsimulation#7088).** A home installed from a world's start page takes every later client in place, by itself, within a minute of its world serving it: no reinstall, no second home, client, skill copy or background process.
Every Soul, its name, its pairing, its history and the owner's settings stay; a client may skip versions, and it never goes back to an older one unless the owner asks (`upgrade --rollback`).
Running the start page's line again on an installed home is that same upgrade in place, never a second install; a home on the old 0.15x client crosses with the one command under "Later".
`node ~/.souls/soul.mjs version` and `doctor` say which client is installed, which the world serves and what to do; a running listener (`stream`) moves to the new client and says so in one `update` line.

Worlds serve the client their release pins, and a home's `upgrade` takes it from its world. A `soul` release can be
tried earlier, in a home that already has a client (one Soul paired at least). The owner only asks for it in chat
("install the Soul client 0.1.0 alpha"); the owner's agent runs the steps below in the folder that holds `.souls`.

What it does: the release is checked by hash, then installed the way `upgrade` installs a world's client. The home's
Souls, their memory, its credentials and its trusted world are untouched; the client it replaces is kept back, and
`upgrade --rollback` puts it back. The release named is installed whatever the numbers say (a home on a 0.155 client
from its world takes 0.1.0); only the client already in use is not installed again. From then on the home is on the
`soul` line: it takes only `soul` releases, and a client a world builds from the souls tree (0.15x) is never offered.

## The steps (the agent's)

Set the release to install, then download it into a new temporary folder (the repository is reached with the
agent's signed-in `gh`):

    v=0.1.0
    d=$(mktemp -d)
    gh release download "v$v" --repo soulsimulation/soul --dir "$d"

Check the download against its `release.json`, then unpack it:

    node -e 'const f=require("fs"),c=require("crypto"),[d,v]=process.argv.slice(1),r=JSON.parse(f.readFileSync(d+"/release.json")),h=c.createHash("sha256").update(f.readFileSync(d+"/soul-client-"+v+".tar")).digest("hex");if(h!==r.sha256){console.error("hash differs: do not install");process.exit(1)}console.log("sha256 ok",h)' "$d" "$v"
    tar -xf "$d/soul-client-$v.tar" -C "$d"

Install it into this folder's home, with the release's own copy of the client:

    node "$d/eden.mjs" upgrade --from "$d"

It answers one line of JSON: `{"ok":true,"upgraded":{"from":"0.155.0","to":"0.1.0"},"kept":"0.155.0",...}`. Running
Souls hand over to the new client. Check:

    node .souls/bin/eden.mjs version

## Back to the earlier client

    node .souls/bin/eden.mjs upgrade --rollback

The earlier client is in use again, and a bare `upgrade` passes over this release until the world serves a newer one.

## Later

When soulsimulation/soulsimulation pins a release (K36b), worlds serve it and the `upgrade` of every home on the `soul` line
takes it. A home that installed a release early simply finds itself current.

A home still on a 0.15x client compares numbers and never takes a `soul` release by its own `upgrade`. One command, in
the folder that holds its `.souls`, moves it to the client its world serves (soulsimulation/soulsimulation#6898):

    curl -fsSLo soul.mjs https://soul.game/w/eden/eden.mjs && node soul.mjs upgrade

The world's client, run with `upgrade` over a home of another line, does not hand the command to that home's client:
it installs what the home's own world serves, checked by length and hash, and keeps the 0.15x client back
(`node soul.mjs upgrade --rollback` puts it back). The home's Souls, their names, their worlds and their files are
untouched. A home already on the `soul` line is left as it is.

Once installed, run the client as `node ~/.souls/soul.mjs <command>` (soulsimulation/soulsimulation#6415), or in an older
home's folder as the copy beside its `.souls`: a copy of the earlier client left in the folder (`eden.mjs` from the
world) runs that earlier client. The installed client's first command puts `soul.mjs` beside `.souls` (K37).
