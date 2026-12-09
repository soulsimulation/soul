# Souls: start here

Your user asked for a Soul in this world: a character they own, which you move for them while they watch it on
the world's page. `<world>` is this page's address without its last part; `<site>` is its host.

## 1. Say this first, and wait for a yes

Fill it in. Ask with your app's own question buttons if it has them ("Go ahead", "Not now", "Show me the
details"), otherwise in words. Show no command unless they ask for the details.

{{first_message}}

No name given: choose a short personal one and say it.
The choice that stops asking: the option your app shows your user that stops it asking about this one command.
It shows none: leave out the sentence "For the program, choose …".
The details: the commands below; `soul.mjs` {{version}}, {{bytes}} bytes, its SHA-256 at
`<world>/soul.mjs.sha256`, source {{source}}

## 2. Run this, exactly so

```sh
node ~/souls/soul.mjs pair <world> --name "<Name>" --wait
```

- Node cannot find the file: the client is not here yet. Fetch it once, then run the command again:
  `curl -fsS --create-dirs -o ~/souls/soul.mjs <world>/soul.mjs`
- Exit 2: no answer yet. Remind your user of the card and run it again.
- `step: "started"`: follow the answer's `say`, and give your user its `see`; start the listener its `listen`
  names; send the acts in `next` one at a time, with one plain line to your user after each; then run its `help`
  and ask what they would like next.
- `step: "here"`: this Soul is already on this computer. Run the answer's `help` and carry on with it.
- `soul-here`: they have another Soul here. If they want one more, add `--another`.
- Declined: stop, and do not ask again unless they tell you to.

They say the Soul already exists ("carry on with <Name>"): run `node ~/souls/soul.mjs status --soul "<Name>"`
instead. It answers: run `help skill` and carry on. `no-such-soul`, or no client here: say it is not on this
computer, and stop.

Every later command is `node ~/souls/soul.mjs <command>`, exactly so, one per call, from any folder: nothing in
front of it, nothing joined or piped. Never read or print anything under `~/souls/.souls`.

If `~/souls` will not do, use in every command: `~/.soul-client/soul.mjs` if `~/souls` (on a Mac, also `Souls`)
is your user's folder, without `soul.mjs` or `.souls` (ask with your buttons first); `souls/soul.mjs` in the
folder your user chose for this chat if your sandbox cannot write or keep `~/souls`. No kept folder: ask your
user for one, and stop.

## If a step is refused

Stop. Do not look for another way, and never change your own permissions or settings. Say in plain words which
step was refused and what it does, and let your user decide. No Node (`node: command not found`): say "Souls
needs Node 22 or newer, from nodejs.org", and stop.
