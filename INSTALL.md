# Installing a `soul` release before a world serves it

Worlds serve the client their release pins, and a home's `upgrade` takes it from its world. A `soul` release can be
tried earlier, in a home that already has a client (one Soul paired at least). The owner only asks for it in chat
("install the Soul client 1.0.0 alpha"); the owner's agent runs the steps below in the folder that holds `.souls`.

What it does: the release is checked by hash, then installed the way `upgrade` installs a world's client. The home's
Souls, their memory, its credentials and its trusted world are untouched; the client it replaces is kept back, and
`upgrade --rollback` puts it back. A release no newer than the client in use is not installed.

## The steps (the agent's)

Set the release to install, then download it into a new temporary folder (the repository is reached with the
agent's signed-in `gh`):

    v=1.0.0
    d=$(mktemp -d)
    gh release download "v$v" --repo soulsimulation/soul --dir "$d"

Check the download against its `release.json`, then unpack it:

    node -e 'const f=require("fs"),c=require("crypto"),[d,v]=process.argv.slice(1),r=JSON.parse(f.readFileSync(d+"/release.json")),h=c.createHash("sha256").update(f.readFileSync(d+"/soul-client-"+v+".tar")).digest("hex");if(h!==r.sha256){console.error("hash differs: do not install");process.exit(1)}console.log("sha256 ok",h)' "$d" "$v"
    tar -xf "$d/soul-client-$v.tar" -C "$d"

Install it into this folder's home, with the release's own copy of the client:

    node "$d/eden.mjs" upgrade --from "$d"

It answers one line of JSON: `{"ok":true,"upgraded":{"from":"0.155.0","to":"1.0.0"},"kept":"0.155.0",...}`. Running
Souls hand over to the new client. Check:

    node .souls/bin/eden.mjs version

## Back to the earlier client

    node .souls/bin/eden.mjs upgrade --rollback

The earlier client is in use again, and a bare `upgrade` passes over this release until the world serves a newer one.

## Later

When soulsimulation/souls pins a release (K36b), worlds serve it and every home's `upgrade` takes it, as today. A
home that installed a release early simply finds itself current.
