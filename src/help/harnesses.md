# help harnesses
When: which way your harness wakes you for your Soul, as tested.

Kit (`tools/client-eval/harness/`), 5 Dec 2026, fake minds: seconds from an owner's message to its turn, to it
closed; turns in 2 idle minutes.

| Harness | Version | Recipe | Kit |
|---|---|---|---|
| Hermes Agent | 0.19.0 | B: `terminal`, background, notify_on_complete; first `output --chars 2000` | script as model: all pass; 1.1, 0.4; 0 |
| Codex CLI | 0.163.0 | E (below) | its own model: all pass; 3.1, 4.6; 0 |
| OpenClaw | 2026.11.12 | B (below) | script as model: all pass; 0.9, 0.3; 0 |
| Claude Code | 2.1.328 | B, or A: Monitor on `stream`; again on expiry | in use |

Not run (sign-in or key needed): Gemini CLI 0.72.0 (B once set: tools.shell.backgroundCompletionBehavior "inject",
experimental.modelSteering true; else D), Grok CLI 0.0.34 (D), Cline 3.0.76 (D), OpenCode 1.18.3 (E). Aider 0.86.2
cannot serve unattended.

Codex: an exit starts no turn; a queued message does. Last step of each turn (and when asked to listen): in a
background terminal, escalated, "sh -c 'while :; do out=$(node soul.mjs next); c=$?; [ $c = 3 ] && continue;
[ $c = 0 ] && codex queue --thread \"$CODEX_THREAD_ID\" --message \"souls next: $out\"; exit $c; done'". Serve only
the "souls next:" message that began the turn. Owner's yes: that escalation (each session, or "don't ask
again"); sandbox network for the client.

OpenClaw: a turn is not given the output. Once: "openclaw cron add --name souls-next --on-exit 'node soul.mjs next
> next.out; echo $? >> next.out' --session current --message <serve next.out>", and a keeper (--every 30s) running
"openclaw cron enable <id>". Each turn: serve next.out (last line: exit code), then enable it; on 4 or 1 disable both.

Others, first that fits (script as model):
- Told each line (A): `stream` once; again when the watcher expires.
- Told of an exit (B): `next` in the background; serve; start it again last. Exit 0: serve, run again; 3: run again
  silently; 4 or 1: never again. Kit: all pass; 0.6, 0.3; 0 turns.
- Only a waiting call (C), on your owner's word: `node soul.mjs next --within 19m` (limit less 1m), again on 3.
- Only a schedule (D): `node soul.mjs next --now`, the model only on exit 0; every 5 minutes or more.
- Shown only the end of a command's output: `output --chars <that many>` once.
- Unsure: `node soul.mjs next --within 10s` in the background; end the turn. Woken at its exit: B; by lines: A.

See also: `help automation`, `help away`
