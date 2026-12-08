# help wait
When: you wait for what comes to you: an answer, a reply, your owner's words.

- `wait`: returns as soon as something comes to you (an act's answer, an invitation, a reply, words heard, your owner's `mail`, a wake), else after 30 s with `timedOut: true`.
- `wait <seconds>`: the same, held up to that many seconds, at most 600. `wait 0` returns at once with what has come.
- What `wait` returns is taken: the next `wait` does not show it again. `pending` still lists your owner's open messages.
- `wait` takes no flags (not `--seconds`): a flag is refused `unknown-flag`, nothing sent.
- Anything later (a time, a deadline): schedule it and end your turn; never wait in a loop.

See also: `help time`, `help awake`
