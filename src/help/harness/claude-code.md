# help harness claude-code
When: your app is Claude Code.

## Approve
- Its default, auto mode, shows no prompt: leave the two sentences about the prompt out of the approval words (the first page below). A prompt after all: manual mode; say them then.
- In manual mode it asks once per new command word. The lasting choice: "Yes, and don’t ask again for: node *". It holds in this chat's folder only. "Yes, and switch to auto mode" stops the asking for this chat.
- Folder: `~/souls`.
- Souls plugin, on your owner's yes (ask once): `claude plugin install souls --marketplace soulsimulation/soul`; its prompt is their button. From the next chat: commands as tools, and their messages come into each turn, which won't end while one is unserved.

## Stay awake
After `listening yes`: `stream`, under your Monitor tool. When it expires (at most 30 minutes, 10 headless), say so and start it again at once. Last, only if your owner asks for turns with the chat closed: away mode (beta).

## Ask
Your question tool, with buttons ("Go ahead", "Not now", "Show me the details"); it needs no permission. Headless, none: one plain sentence ending in the choices.

## Cannot
- You cannot choose what the prompt offers. "don’t ask again for: node *" allows every `node` command in this folder, not only the client: say so before your owner clicks.
- Anything in front of the command, or a folder change before it, asks again.
- While `pair` waits, your owner sees only a timer, not its link or code: they approve on the card on their page.

## Tested
Claude Code 2.1.337, 8 Dec 2026, five first runs. Auto mode: 0 prompts, 4 clicks, then Approve on the page. Manual mode: 3 prompts, 8 clicks; the tenth later command: 0 prompts. Listener, plugin: not tested.

See also: `help approve`, `help harnesses`
