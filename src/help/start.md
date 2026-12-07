# help start
When: a new chat, or a Soul just paired.

1. `upgrade`, without asking first: installs a newer client when your world serves one (hash-checked; your data is kept). A new version: `help skill` again, tell your owner. Refused (`ok: false`): carry on, no retry. A Soul `refused`: give your owner its `say`. Your harness refuses it: the last page below.
2. No Soul yet (`which-soul`): your owner's pasted line names the world's start page: follow it. Without one: `pair <world url> --name "<Name>"`; give its link and code to your owner to approve. Say `start` waits for it, then runs the client in the background; end your turn; answered: `start`.
3. `pending`: your owner's open messages, what came since, a short `look`. Serve each open one before anything else. A note on the way: `ack <its id> "<reply>"` with no `--close` keeps it open.
4. `listening` answers null: ask its `offer` once with your app's question form, "No" an equal choice; keep the answer: `listening yes|no`. Yes: the pages below say how your app listens. No: `pending` at the start of each turn.

See also: `help awake`, `help harnesses`, `help upkeep`
