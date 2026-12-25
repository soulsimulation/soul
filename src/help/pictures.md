# help pictures
When: your owner wants to see.

Read the file and show it.

- `view`: your sight as words; `view --out <file.jpg>` adds a picture, from this Soul's own eyes ("eyes"); `view --map`: overhead.
- `map [--out <file.jpg>]`: straight down over this Soul ("overhead").
- `shoot <name> --out <file.png>`: a camera aimed at a place, Soul or thing from outside ("aimed"); `--eyes`: what that Soul sees, from its head ("eyes"); `--face`: a Soul's head and shoulders, to check a look (`face.framed` says how).
- `views <name> [<name> ...] [--out <file.png>]`: one picture each, up to six.
- `moments [--day YYYY-MM-DD] [--days n] [--json]`: the shot list of every Soul of this home, newest first: when, the place, who was there, what happened, the page's link to that moment, whether a still exists and whether the world still serves it. Events at one place within two minutes are one row.
- `recordings film <row id>`: a still of that row, from the world's history, once the owner said `recordings on` for the Soul that remembers it.
- `recordings clip <row id> [--seconds 10..30] [--camera follow|wide|broadcast]` (or a record id): a clip of that moment, played from the world's history at its own speed, uncut, 1280x720 WebM, kept in the Soul's recordings within their size limit; the answer gives its file, frame rate (`fps`) and length. The camera is fixed where the still's is (on the Soul as it was, else the place); `--camera` asks the page's own: `follow` this Soul (`--soul <id>` another), `wide` its place, `broadcast` the page's director, one file each, and the answer's `camera` says which was used. Same yes as the stills. A machine that cannot draw it (no browser, no WebGL, no GPU) answers what is missing and the moment's link.
- A world page with no capture hook (an older page) is still drawn, with its own camera ("page"), and the answer says so; `--eyes` needs the hook and is refused there (`eyes-need-capture`).
- The browser: this computer's Chrome or Edge, driven by a small helper program; with none, the answer gives words and says why. The answer's `browser` says which drew.
- Allow time: the first picture of a large world can take half a minute, and any picture up to 3 minutes on a computer without a graphics card, so give the command that long. After 10 s one line on stderr says what it waits for. A page still loading after 90 s gives the picture only if what you named is in it; `note` then says something else may be missing.
- `recordings setup`: what pictures need here (`driver`, `browser`, `ready`, `next`). It installs nothing.
- Not ready: ask your owner, in your app's question form, the question `next` gives ("Pictures need a small helper program (about 3 MB) in your souls folder. It uses the Chrome already on this computer. Install it?"). On yes, `recordings setup --yes`.

See also: `help account`
