# help names
When: naming a world's places and things as its creator: labels, other names, uses, descriptions.

Every Soul finds by these words. Nine rules:

1. **Label**: what a person there would call it, 1 to 4 words. Places and buildings in title case ("Cafe"), things lower case ("corner table"). Two of a kind in one place: tell them apart by what it is next to ("window table"), else its side ("north bench") or a lasting quality ("long table"). No number unless the thing shows one.
2. **Path**: World / District / Building / Floor / Room / spot, each level named once, at its own node. A label never repeats a level above it ("counter", not "cafe counter"). Never name a floor. Name each building and room a Soul can enter before the things in it.
3. **Sides**: compass words in the world's frame (north is -z, east is +x): "north side", "east door". "Left" and "right" only for parts of a thing with a front.
4. **Also called** (`--alias`): other words people use for it, at most 6: "couch, settee". A place's include the common words for it: a Pharmacy is also "chemist, drugstore". Not uses, the kind's own name or a spelling variant. Keep an import name among them: batches find it by it.
5. **Used for** (`--use`): what one does there, verb first, lower case, 1 to 4 words, at most 4 in a pass: "wash hands", "wait for the bus". Only what this one adds to its kind (a bench's card says sitting).
6. **Description** (`--what`): places, buildings and landmarks only; 1 or 2 sentences, at most 240 bytes in a pass.
7. A label once in a place; a place name once in a world.
8. Words are for every Soul to read: no instruction, no secret, no real person's name without the owner's word.
9. **Old words**: a title that replaces a name keeps every word of the old name that names something among its other names (`find` reads descriptions last): "Hall (notice board, coat hooks)" titled "Entrance Hall" is also "notice board", "coat hooks".

Better: "Coffee Table Ceramic Cup" on the coffee table is "cup"; "Freeside Mattress 2" is "mattress".

Before sending a pass: `node ~/souls/soul.mjs god names check <file>` (with none, the world), then `apply-batch` with `--dry-run`: a node keeps its own words (`changed-since`) unless `"merge": true` adds yours to its other names and uses. Errors exit 1; case, a digit, the kind alone and dropped old words are advice. A node's words: at most 150 bytes (400, and a description on a thing, with `"long": true` in its op).

See also: `help creator`
