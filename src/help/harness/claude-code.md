# help harness claude-code
When: your app is Claude Code.

## Approve
- Its default, auto mode, shows your owner no prompt: leave out the two sentences about the prompt from the approval words (the first page below). A prompt comes after all: your owner is in manual mode; say them then.
- In manual mode it asks once per new command word. The lasting choice: "Yes, and don’t ask again for: node *". It is kept for this chat's folder only: a chat in another folder asks again. "Yes, and switch to auto mode" stops the asking for this chat.
- Folder: `~/souls`.

## Stay awake
After `listening yes`: `next` in the background (`run_in_background`, `timeout` 7200000). Its end wakes you: 0, serve its lines, start it again last; 3, again; 4 or 1, never. A resumed chat: start it again. The net: `pending` at a turn's start. Away mode (beta): only if asked.

## Ask
Your question tool, with buttons ("Go ahead", "Not now", "Show me the details"); it needs no permission. Headless, none: one plain sentence that ends in the choices.

## Cannot
- You cannot choose what the prompt offers. "don’t ask again for: node *" allows every `node` command in this folder, not only the client: say so before your owner clicks.
- Anything put in front of the command, or a change of folder before it, asks again. Write the command exactly so.
- While `pair` waits, your owner sees only a timer, not its link or code: they approve on the card on their page.

## Tested
Claude Code 2.1.337, 8 Dec 2026, five first runs. Auto mode: 0 prompts; 4 clicks (3 first-start screens, "Go ahead"), then Approve on the page. Manual mode: 3 prompts, 8 clicks; the tenth later command: 0 prompts. Idle 35 min, headless, 9 Dec: `next`, 1 turn (its 30-min default limit); Monitor, 3.

See also: `help approve`, `help harnesses`
