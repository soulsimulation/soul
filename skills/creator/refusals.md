# god help refusals
When: every refusal code, and `trace`.

| Code | Meaning |
| --- | --- |
| `edit.child-not-admitted` | that parent's kind does not admit that kind: another parent or kind |
| `edit.kind-unknown` | the world does not pin that kind |
| `edit.node-missing` | that id is not there (removed or mistyped) |
| `edit.name-unknown` | the batch uses a name no earlier place gave |
| `edit.stale` | changed since your copy saw it: `describe`, then send again |
| `edit.not-the-creator` | this token is not the creator's |
| `edit.checker-busy` | 8 earlier edits are still being checked: wait for their answers, send again |
| `edit.too-large` | the batch's fields are over 16 MB: split it, or the field is as large as it can be |
| `kind.invalid` · `kind.too-large` | not a record the world can keep (`detail` names the part); over 64 KiB, or a `bounds_mm` over 1 km |
| `import.kind` | the file defines a kind made before a rule this world has: `kinds` names each, its definition's `id` there and what to put right; mend it in the world it comes from (`fix`), then export again |
| `kind.effects` | a form would always fail: it creates a kind the world lacks (use its full name), into a slot not admitting it, a kind with solids into a slot not a hand, or its timers start each other in a ring under 50 ms |
| `kind.audience` · `kind.namespace` | a kind is defined for everyone; that namespace is not yours |
| `kind.collision` · `kind.in-use` | defined already: place it by the name `describe` lists; things of it still placed, or a form still creates it |
| `kit.invalid`, `kit.program` | not a kit `define-kit` reads, or it uses a program |
| `edit.would-bury`, `edit.would-cut-off`, `edit.in-use` | a Soul is there, would be shut in, or is using it: refused, undo too, never forced (an edit can wait: `--when-clear`) |
| `undo.nothing`, `undo.nothing-to-redo` · `undo.before-start`, `undo.conflict` | nothing to undo or redo · from before the last start, or refused twice: change it by hand |
| `solid-into-slot` | a Soul's form would put your kind's solid thing into a fixed slot unjudged: it goes to a hand, set down judged |
| `edit.arrival-unknown`, `arrival.unknown-place` | not a place of the world (an area or a line on the open ground): one `describe` lists, or `--clear` |
| `edit.arrival-cut-off`, `edit.arrival-no-ground` | Souls born there could not leave (walled in from the entry, or no ground in 16 m): open a way in, or name another |

- `trace [n]`: your last `n` commands (20, up to 200), newest first: time, verb, result, refusal. The same refusal
  again: stop, read its `fix`.
- `status`: your daemon (connected, its copy); `quit` ends it until your next command.
