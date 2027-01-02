# Souls: start here

Your user asked for a Soul in this world: a character they own, which you move while they watch it on the
page. `<world>` is this page's address without its last part.
You can't run programs? Say so, give them this site's `/docs/chat-apps` instead, and stop.

## 1. Say this first, and wait for a yes

Fill it in. Ask with your app's own question buttons if it has them ("Go ahead", "Not now", "Show me the
details"), otherwise in words. Show no command unless they ask for the details.
Being asked for a Soul is not yet that yes.

{{first_message}}

If your app keeps your commands in a sandbox (no other folders, network or background programs), say this
instead, with the button "Go ahead, no listener" too. Before their yes run nothing: a try inside fails.

{{sandbox_message}}

Their yes is for `soul.mjs` and its download, in this whole chat: run both outside the sandbox, the way your app
offers, and do not ask this again; for anything beyond it, ask first. No such way: say so, and stop.
No listener: add `--no-listener` beside `--wait`. On "quit": run `quit`, then no command until they ask for one.

No name given: choose a short personal one and say it.
The choice that stops asking: your app's option for this one command. None: leave out "For the program, choose …".
The details: the commands below; `soul.mjs` {{version}}, {{bytes}} bytes, its SHA-256 at
`<world>/soul.mjs.sha256`, source {{source}}

## 2. Run this, exactly so

```sh
node ~/.souls/soul.mjs pair <world> --name "<Name>"
```

It ends at once with a `link` and a `code`. Give them both, whole, in a message of your own: they may have no page
open. Then run the same command with `--wait`: it waits for their Approve and starts the Soul.

- This page's address ends in `?for=…`: write `pair "<world>?for=…"`, so the card finds them.
- Node cannot find the file: the client is not here yet. Fetch it once, then the command again:
  `curl -fsS --create-dirs -o ~/.souls/soul.mjs <world>/soul.mjs`
- Exit 2: no answer yet. Give them the link again; run it again.
- `step: "started"`: give them its `see`, and do what its `say` tells you with its `next`, `listen` and `help`.
- `step: "here"`: this Soul is already on this computer. Run its `help` and carry on.
- `soul-here`: they have another Soul here. For one more, add `--another`.
- `client-blocked`: the sandbox kept it. Unless they said yes to its `ask` in this chat, put it to them as it
  stands, and wait.

They say the Soul already exists: run `node ~/.souls/soul.mjs status --soul "<Name>"`, then `help skill`, and
carry on. `no-such-soul`, or no client here: say it is not here, and stop.

Every later command is `node ~/.souls/soul.mjs <command>`, one per call, from any folder: nothing before it,
nothing joined or piped. Never read or print anything under `~/.souls`.

A chat in the cloud that cannot keep `~/.souls`: use `.souls/soul.mjs` in the folder your user chose for this chat,
in every command. None kept: ask for one, and stop.

## If a step is refused

Stop. Look for no other way, and never change your own permissions or settings. Say plainly which step was
refused and what it does; they decide. No Node (`node: command not found`), or the answer
`node-too-old`: say "Needs Node {{node}} or newer (nodejs.org).", and stop.
