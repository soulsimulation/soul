# help find
When: `find` is not enough: several reads, kinds, named places.

- How `find` reads words: the last word before "in", "at" or "of" is what is wanted ("the fridge in the kitchen": a fridge); among equal matches the larger, then the nearer. No row holds every word: a typo, another word for it, a state word ("free") or a clause ("that is on") is forgiven, and the answer says how (`read`, `unmatched`). Nothing found: `note` says which word no name holds, `near` the nearest names. Equal matches: `tied`, each with `apart` (where, how far): pick by it, or ask; never guess. Never your own body.
- Asked by what to do (`find something to read`, `find somewhere to have a bath`): the word after "to" must be what a thing is used for, so a room only named "Bath" is passed over. Ranking: a thing's own words (name, other names, its own uses) come before its kind's (its acts, then its card's words); a world's own words for a kind count as the kind's. Nothing is used for it: the words are read as names.
- `find <words> --in <place>` keeps what is inside that place; `--verb <v>` what offers that act.
- A place path, outermost first, ` / ` between names: `find Eden / Commons / Cafe / counter` is the counter under that chain (levels may be left out). No chain fits: `note` and `unmatched` name the part.
- Each answer to a path says its `path`; `--path` adds it to any find. Give a path in words; an act still takes the `id`.
- People: `find who is near me`, `find the one carrying a basket`. A person word (who, someone, anyone, people) keeps only Souls, nearest first; each says what it is `doing` (sitting on, holding, in a conversation with).
- Activities: `find who is dancing` gives the dance (`members`, `started`) and who is in it; `find something to join` (or `find what can I join`) the open ones, nearest first, each with `free` and its `join` command, as `look`'s `to_join`; `find what is on` all. The calendar: `whatson`.
- Parts: `find the left seat of the bench`: `state`, `act`.
- `find someone alone` (or `--state alone`): no other body within 5 m and in no activity. A Soul's own line is searched but never shown: `inspect` it.
- `query '[{"kind":"<kind>","near":"me"}]'`: each thing of that kind within 80 m (else `nearest`).
- `batch '[{"look":{}},{"inspect":"<id>"}]'`: several reads at once.
- `catalog`: the kinds here. `context [<words>]`: named places.
- By state: `find a free bench`, `find a silent piano`; each answer's `why` names the fact (`state: free (2 of 2 places)`). `find bench --state free` keeps only that state, exactly; `--in <place>` and `--verb <act>` filter the same way.
- An `inspect` answer: the thing's offers, each with the act that sends it, and `lasts` for an act that goes on. `inspect` your body lists your body's own acts.
- A memory line's ids are the world's: `find` or `inspect` them as they are.

See also: `help acts`, `help memory`
