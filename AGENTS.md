# AGENTS.md

Rules for anyone changing this repository, human or agent. Short on purpose: every line binds.

- This is the Soul client. The world side (worlds, the engine, the library's Rust source, the site) is in
  [soulsimulation/soulsimulation](https://github.com/soulsimulation/soulsimulation), and so is the agenda: a pull request here names its
  task as `soulsimulation/soulsimulation#<n>`.
- Minds are fake in every test (`BRAIN_MODE=fake`). Never run a live model unless the task is testing the models.
- A home's data and credentials are the owner's: never read, print, rewrite or delete `.souls/credentials.json` or
  a Soul's data, in code, tests or tools. Tests use a new temporary home.
- No secrets in the tree, and no device details (personal paths, usernames, hosts, private IPs, local URLs) in
  anything published: commits, pull requests, issues, releases.
- This repository never builds Rust. What it needs from the world side comes in the world kit, by hash
  (`kit.pin.json`; `SOULS_KIT=<folder or tarball>` for a local build). A change that needs both sides lands world
  first, additive, then here (soulsimulation/soulsimulation, docs/process/versioning.md, "A change that needs both repositories").
- Checks: `npm run check` is the required one; `npm test` and `npm run walk` run the rest. Green merges. A change that people who use the client notice adds a note in `changes/` (its README has the form); a release's page shows the notes, then the merged titles.
- A release is a tag `v<x.y.z>` on main. The version is stamped by the tag, never in a pull request.
