# develop guide film
When: your owner wants a picture or a film of a world that runs here (`develop guide bench`).

`<f>` is the world's folder, `<a>` its whole address on the line `world`. The world runs with `--page`, on a computer with a graphics card. Give files by full path.

1. **Once:** `<f>/soul recordings setup` says what is missing; on your owner's yes (theirs at setup may have covered it) `<f>/soul recordings setup --yes`.
2. **A picture of now:** `<f>/soul shoot <name> --page <a> --out <file.png>`: a Soul, a thing or a place.
3. **A film of what just happened, from any side:** let them do it, wait (the last minute is not saved yet), then
   `<f>/soul recordings clip --ago 90s --from <where> --look <what> --page <a> --out <file.webm>`
   - `--look`: a name (`Noor`, `"Picnic table"`), or metres `x,y,z` with y up.
   - `--from`: metres too. Four metres beside a thing at 5,3 (`<f>/god describe <id>` says where) is `9,1.6,3`. A Soul's name is its eyes.
   - **Light:** a film has the light of its hour, and by evening nobody's face can be made out. Before the scene `<f>/god time 14:00`
     (2 PM for whoever watches; the world's clock goes on), and `<f>/god time live` once the films and pictures are made.
     With sources before 0.202 a film keeps the world's own hour.
   - 10 s, `--seconds 30` at most. The camera stands still. A longer scene becomes two films: don't hurry it to fit into one.
   - Refused as `usage`, though the words are right? The world has the client its sources name, and that one can be older than your
     owner's. Then the film goes through theirs, a detour for films only:
     `SOULS_HOME=<f>/home/.souls node ~/.souls/soul.mjs recordings clip <words>`.
4. **The same moment from another side:** the answer's `again`, with the same program before it as the first time
   (`<f>/soul`, or the detour of step 3): change `--from`, add `--out`. Both begin at the same instant, so they can be shown side by side.
5. **Another moment:** `--time "d20813 13:45"` in place of `--ago`; `<f>/god history --thing <id>` gives such times.
6. **A camera that follows:** `<f>/soul recordings on` before it happens; `<f>/soul moments` lists moments, each with its id `m...`;
   `<f>/soul recordings clip <id> --camera follow --page <a>`. `path` is the file: copy it out, the folder keeps only the newest 20 MB.

Look at a picture before you say what it shows. Nothing in it, or refused: `develop guide tips`.
