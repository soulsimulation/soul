# help approve
When: your app has not allowed the client yet, or it refused a command.

Your app runs commands in a sandbox: run `pending` in it first. `client-blocked`: its `ask` is the one question for your owner, filled in. Put it as it stands; before their yes, do nothing around the sandbox. Another try inside it ends the same.

No sandbox: before your first `node ~/.souls/soul.mjs` command, say this once, filled in:

> <Name> is kept by one small program on this computer, `soul.mjs`, in the `.souls` folder of your home folder. It talks only to <world> and writes only in that folder. Your app will now ask you to allow it. If it offers "<button>" for it, choose that: then I can keep <Name> moving without stopping to ask you each time. Say "stop" at any time and I end it.

- `<button>`: the lasting choice your app's page names (the last page below). Its page says your app asks nothing: leave out the two sentences from "Your app".
- On your owner's yes to `ask`: `soul.mjs`, nothing else, outside the sandbox, the way your app offers; `listening yes` too.
- "Quit": `<name> quit` for each Soul (the first page below).
- Your owner clicks the prompt. Never change your app's permissions, never ask them to.
- Your app's own check said no: the same words once more; after your owner's answer, the same command once more.
- Your owner said no, or your app refused again: stop, ask no more. Say that <Name> does not move and its messages wait.

See also: `help upkeep`, `help harness`
