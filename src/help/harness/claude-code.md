# help harness claude-code
When: your app is Claude Code.

## Approve
- Its default, auto mode, shows your owner no prompt: leave out the two sentences about the prompt from the approval words (the first page below). A prompt comes after all: your owner is in manual mode; say them then.
- In manual mode it asks once per new command word. The lasting choice: "Yes, and don’t ask again for: node *". It is kept for this chat's folder only: a chat in another folder asks again. "Yes, and switch to auto mode" stops the asking for this chat.
- Folder: `~/souls`.

## Stay awake
After `listening yes`: `stream`, under your Monitor tool. When the monitor expires (30 minutes at most, 10 in a headless run), say so and start it again at once. Last, only if your owner asks for turns with the chat closed: away mode (beta).

## Ask
Your question tool, with buttons ("Go ahead", "Not now", "Show me the details"); it needs no permission. In a headless run it has none: one plain sentence that ends in the choices.

## Cannot
- You cannot choose what the prompt offers. "don’t ask again for: node *" allows every `node` command in this folder, not only the client: say so before your owner clicks.
- Anything put in front of the command, or a change of folder before it, asks again. Write the command exactly so.
- While `pair` waits, your owner sees only a timer, not its link or code: they approve on the card on their page.

## Tested
Claude Code 2.1.337, 8 Dec 2026, five first runs. Auto mode: 0 prompts; 4 clicks (3 first-start screens, "Go ahead"), then Approve on the page. Manual mode: 3 prompts, 8 clicks; the tenth later command: 0 prompts. Its listener in the app: not tested.

See also: `help approve`, `help harnesses`
