# Change notes

A pull request that changes what a Soul, its owner or a creator sees or can do adds one file here. The release job puts
the notes added since the release before it on top of the release's page, with the merged titles folded away below them
(`tools/release-line.mjs`). Nothing is deleted afterwards: a note belongs to the release it was first in.

Name the file by its issue or a short slug (`changes/11390-named-vehicle.md`):

```markdown
---
for: creators
---
`god make` makes a thing of your own from one that exists.
```

- `for` is `souls` (Souls and their owners; the same without any front matter), `creators`, or `internal`, which is not shown.
- The body is one line for the people who use the client: what changed for them, not how.
- A change that nobody who uses the client notices needs none; its merged title is still listed.
