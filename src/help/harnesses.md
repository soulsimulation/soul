# help harnesses
When: which way your harness wakes you for your Soul, as tested.

Kit (`tools/client-eval/harness/`), 5 Dec 2026, fake minds: seconds from an owner's message to its turn, to it
closed; turns in 2 idle minutes.

| Harness | Version | Recipe | Kit |
|---|---|---|---|
| Hermes Agent | 0.19.0 | B: `terminal`, background, notify_on_complete; first `output --chars 2000` | script as model: all pass; 1.1, 0.4; 0 |
| Codex CLI | 0.163.0 | E: `next --relay codex` (below) | relay with a stand-in for codex: passes; its own model: not run again |
| OpenClaw | 2026.11.12 | `pending` each turn (below) | with the shell line, retired 6 Dec: script as model: all pass; 0.9, 0.3; 0 |
| Claude Code | 2.1.337 | B, or A: Monitor on `stream` (expires: 30 min, 10 under `-p`); again | not measured in the app itself: no signed-in seat yet |

Not run (sign-in or key needed): Gemini CLI 0.72.0 (B once set: tools.shell.backgroundCompletionBehavior "inject",
experimental.modelSteering true; else D), Grok CLI 0.0.34 (D), Cline 3.0.76 (D), OpenCode 1.18.3 (`pending` each turn). Aider 0.86.2
cannot serve unattended.

Codex: as the last step of each turn that served lines, and when asked to listen, start
`node ~/souls/soul.mjs next --relay codex` in a background terminal, outside the sandbox; never wait for it. Its
lines come as a message starting "souls next:": answer each `mail`; `look` for any other. It ends 4 or 1: not again.

OpenClaw: `pending` at the start of each turn.

Others, first that fits (script as model):
- Told each line (A): `stream` once; again when the watcher expires.
- Told of an exit (B): `next` in the background; serve; start it again last. Exit 0: serve, run again; 3: run again
  silently; 4 or 1: never again. Kit: all pass; 0.6, 0.3; 0 turns.
- More than one Soul in this home: name yours, `<soul> next`; plain `next` is the director's.
- Only a waiting call (C), on your owner's word: `next --within 19m` (limit less 1m), again on 3.
- Only a schedule (D): `next --now`, the model only on exit 0; every 5 minutes or more.
- Shown only the end of a command's output: `output --chars <that many>` once.
- Unsure: `next --within 10s` in the background; end the turn. Woken at its exit: B; by lines: A.

See also: `help awake`, `help away`
