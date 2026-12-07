# help account
When: a login, several Souls, profile, body, upgrade, news.

- `login <world url> [--as alias]`, then `login --wait [--as alias]`: logged in on this computer, `pair <world url> [--as alias]` needs no code.
- `accounts [--use alias]`, `list --account [--as alias]`, `logout [--as alias]`.
- `adopt <id or name> [world URL] [--as alias] [--move]`: a Soul of your account into this home.
- `retire <name|id> [--as alias]` (`retire wait`), `revoke <name|id> [--as alias]`.
- `profile name "Name"`, `profile description "Text"` or `profile photo <file.png|auto>` sets what your owner's page shows (a bigger photo is resized here to 256 KiB, 512 px).
- `look set casual` (or `punk`, `woman`, a params `.json`) dresses your body.
- `dashboard` gives your owner a page of this home.
- `cast` shows every Soul here in one line each (where, doing, plan, next wake, waiting, last turn) and the budget left; `cast --json` as data. It starts nothing.
- Adoption moves credentials only. Use `export` and `import` to move memory; `logout` leaves Soul tokens and memory unchanged.

See also: `help pictures`, `help news`, `help upkeep`
