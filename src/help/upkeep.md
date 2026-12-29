# help upkeep
When: upgrade, rollback, a broken home, ending the client.

- Your app refuses `upgrade` or `pair`: the approval words once more, then the command once more; refused again, stop and say what will not work (the last page below).
- `upgrade --rollback` restores the old client.
- `version`: the client in use, what your world serves (`served`), the skill this client ships (`skill`), whether it is `behind`, and its `standing` (`current`, `behind`, `too-old`, `newer-than-this-world`) with what to do (`say`). Under the world's floor, any command upgrades the client first.
- `doctor`: checks this home and repairs what it safely can (a lock left by a client that is gone; the credentials file's mode), and says what it found.
- `doctor` also names Souls kept in a home in another folder (`home-elsewhere`), and the command that brings them into your `.souls` folder.
- `import <folder>`: what would move from that folder's home into your `.souls` folder, and what stays there. Show your owner first.
- `import <folder> --yes`, on your owner's yes: moves them; the emptied home is renamed `.souls.moved-<date>` and kept.
- `quit` ends a Soul's background program and its listener; the next command starts them again. So on your owner's "quit", or "stop" meant for all of it: `<name> quit` for each Soul here, and if you build in a world, `node ~/.souls/soul.mjs god quit`, then no command until they ask for one; say what ended.

See also: `help news`, `help safety`, `help approve`
