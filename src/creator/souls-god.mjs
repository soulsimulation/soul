#!/usr/bin/env node
// The creator's command (Engine v2 G7, #2796): a world's creator builds it live through the same resident daemon a
// Soul uses (R6), holding a creator-scope token. Each verb is one of G1's operations, sent as T10's edit intent (G1b)
// and answered once; `check` runs the same batch on the daemon's copy, asks the world whether it would make it, and changes nothing. Like souls.mjs, it
// loads no WASM and holds no copy: it passes its arguments to the daemon's socket and prints the answer, as JSON.
//
//   souls-god.mjs pair <world url> --creator <creator grant>   asks the world's directory once and returns: the link and
//                                                code for the world's owner; nothing is left running (first day, 28 Nov)
//   souls-god.mjs pair <world url> --creator <grant> --wait [--within <s>]   souls#6421: pair, then start, in one call
//                                                (pair-wait.mjs): waits 60 s (exit 2: the same call waits for the same
//                                                request), then the creator's client and one answer with the first build
//   souls-god.mjs start [--within <s>]           waits here for the owner's answer (90 s, at most 600): 0 approved (the
//                                                creator's token kept), 1 refused or declined, 2 no answer yet
//   souls-god.mjs describe                       what is there (id, kind, parent, `at`: `moving` where it last was) and
//                                                what each kind admits
//   souls-god.mjs describe <kind>                a kind before one stands: size, parts, places, state (kind.mjs)
//   souls-god.mjs describe <kind|id> --record    the record of a kind of your own, from the world, as a file in kinds-own/
//                                                to edit and define again (record-back.mjs)
//   souls-god.mjs describe <id>                  one thing: its kind and card, each frame it is in, its spot, its fields
//                                                by name, its slots and what holds each, what is in it, its marks (R8b),
//                                                its place path (souls#6455: as `search` prints it)
//   souls-god.mjs search <words> [--in <id or name>] [--verb <v>] [--state <word>] [--near <id>] [--limit n]
//                                                the things, places, parts and Souls of the copy a Soul's `find` finds,
//                                                ranked as it ranks them (the same function and index), each with its
//                                                `path`, and at most 3 library `kinds` the words match; 8 rows and
//                                                2,000 bytes unless --limit; metres from --near (souls#6455, search.mjs)
//   souls-god.mjs who [--near <id>] [--within <m>]   the Souls in the world: where each is, what it is on and holds,
//                                                from the copy: what an edit would be refused for (edit.in-use)
//   souls-god.mjs map                            the world at a glance: the extent of what stands, its buildings, named
//                                                things, roads and zones, each with its centre and size in metres (R8d); the
//                                                first 30 of each, all of them with --full
//   souls-god.mjs place <kind> --in <id> [--at x,y,z | x,z] [--slot n] [--title '<name>'] [--what '<w>'] [--yaw r]
//                         [--state name=v ...] [--stocked [n]]
//                                                a new thing; metres in the parent; --title is the name Souls see it by
//                                                ("rack frame 1"), --what a line about it; --yaw r turns it (radians); --state a state field by its kind's name for it (lit)
//                                                or number (--field too); --stocked its stock counts full, or n (souls#6464)
//                                                where that spot is taken it stands at the free one beside it, up to
//                                                2 m off, 0.5 m in a room, and the answer says both; --exact refuses
//                                                instead (move and batch too: free-place.mjs); --through puts it there
//                                                through what is there, on purpose (move, a line of a batch, define, make
//                                                and adopt with --place too: through.mjs)
//   souls-god.mjs place <part> --in <bay> --slot n [--joins a,b]   a part into a bay's slot makes the joints a Soul's
//                                                put there makes, or those named (ids, or earlier names in a batch)
//   souls-god.mjs place <kind> --path '[[x,z],...]' [--width m] | --area '[[x,z],...]' | --rect cx,cz,w,d
//                         | --circle cx,cz,r [--in <id>] [--field n=v ...]   a road or an area laid on the open ground
//                                                (metres), as today's place by a shape
//   souls-god.mjs place <kind> --at x,z --size <w>x<d>     a thing the size of the rectangle round --at (metres): an
//                                                activity thing (a dance floor) holds the places that fit (souls#6480)
//   souls-god.mjs move <id> --at x,y,z [--slot n]   to another spot, same parent, facing as it did (or --facing)
//   souls-god.mjs move <id> --at x,z             onto the ground there; in a room or on a table, at the height it has
//   souls-god.mjs move <id> --in <parent> [--at x,y,z | --slot n]   into another parent: one batch removes it and places it again
//                                                with its kind, words, state and marks; a new id (`moved`: was, now)
//   souls-god.mjs move <id> [<id> ...] --by dx,dz [--yaw r]   each that far over (metres), what is in it riding along;
//                                                on the open ground it keeps its height over the ground
//   souls-god.mjs move <id> [<id> ...] --yaw r | --up m   where it stands: which way it faces, in what it stands in
//                                                (radians, or 90deg: 0 south, 90 east; an area or a path is turned by
//                                                it); so many metres higher, below 0 lower. --yaw goes with --at and
//                                                --in too
//   souls-god.mjs select [--kind k] [--name words] [--in id|area] [--area x0,z0,x1,z1] [--near x,z [--radius m]]
//                   [--ids a,b] [--not a,b]
//                         [--remove | --by dx,dz [--yaw r]]   what matches (at most 1000), or all of it removed or
//                                                moved in one edit (metres); --in an id: what is under it; --in a
//                                                named area ("park"): what stands inside it (#8368)
//                         [--replace <kind> [--keep-title] [--drop-contents] | --set <field>=<v> | --recolor '#rrggbb' [--part p]]
//                                                souls#8147: each match replaced by the kind at its pose, parent and
//                                                slot, set, or tinted: one edit, one undo, refused whole if one is
//                                                refused; any change to over 128 matches is refused select.too-many,
//                                                with the count
//                         [--line-up] [--spread [--gap m]] [--between x0,z0,x1,z1] [--face <x,z or id> | --yaw r]
//                                                onto one straight line, the same distance apart, turned towards a
//                                                point (`arrange.mjs`), one edit too
//                         [--turn deg] [--shift m] [--size a..b] [--colors '#..,#..' [--part p]] [--shade a..b]
//                         [--seed words]   each thing a little differently, by the seed (`vary.mjs`), one
//                                                edit too; the answer counts what was turned, shifted and coloured,
//                                                and what was not moved, and why
//                         [--expect <n>-<mark>] [--owned]   a change of over 20, those in them counted, is made once
//                                                the first answer's `expect` is given back: it stands for these
//                                                things and this change only. A Soul's own things are left as they
//                                                are, and named, unless --owned
//   souls-god.mjs clone <id> [--at x,z] [--count n] [--step dx,dz] [--yaw r]   copies of it and all in it (doorways
//                                                and stairs too), the first one step away unless --at (metres)
//   souls-god.mjs set <id> <field> <value>       one field, by its kind's name for it (lit) or its number: an integer,
//                                                true, false or a name
//   souls-god.mjs stock <id> [n]                 its stock counts (a postbox's letters) full, or n
//   souls-god.mjs remove <id> [--owned]          it and everything in it, counted in the answer; with a Soul or a Soul's
//                                                own things in it, refused once: --when-clear, --owned
//   souls-god.mjs hours <id> --open 07:00-15:00 [--open 09:00-13:00@sat,sun ...] | --closed
//                                                its opening hours, the whole schedule at once (field 81, E7)
//   souls-god.mjs batch '<json list>'            several at once, all or none: [{"op":"place","name":1,...}, ...]; a
//                                                later op names an earlier place by its "name" number (a word there is
//                                                its title, and a number is chosen; souls#8066); a place's
//                                                "title" is the name Souls see it by, words (field 4, as about --title);
//                                                a place's "joins" names its joints, as place --joins
//   souls-god.mjs weather [--kind clear|cloudy|rain|wind|fog|storm|snow] [--clouds 0..1] [--rain 0..1 | --snow 0..1] [--wind 0..1]
//                         [--fog 0..1] [--minutes 5..360 | --until changed] | --clear   the world's weather until then; E6's
//                                                own weather resumes after, or at once with --clear.
//                                                `weather`, `sky`, `ground`, `time` or `arrival` alone says how it is
//                                                now and changes nothing; `weather rain`, `ground sand` in one word
//   souls-god.mjs sky --palette <name>           the sky's colours by day (clear-day, mars-desert, eden-summer)
//   souls-god.mjs sky [--zenith|--horizon|--sun|--light|--haze '#rrggbb'] [--sun-strength 30..150] [--light-strength 50..150]
//                     [--sight 100..2000] | --clear   colours and strengths of the world's own (mood.mjs); one undo
//   souls-god.mjs sky [--moon '#rrggbb'] [--moon-size 50..1500] [--moon-lit 0..100] [--stars 0..300]
//                     [--aurora|--aurora-top '#rrggbb'] [--aurora-strength 0..200]   its moon, stars and northern lights
//   souls-god.mjs ground [--color|--low|--base|--high|--rock '#rrggbb'] [--area <place>] | --clear   the ground's own
//                                                colours beside its palette, the whole ground's or one place's
//   souls-god.mjs ground --palette <name>        what the whole open ground is made of (grass, desert, snow, ...;
//                                                souls#8148): one edit, undone by undo; areas keep their own cover,
//                                                and the answer names them
//   souls-god.mjs ground --palette <name> --area <place>   one named area's own ground cover (#8369): its cover
//                                                things removed and the palette's ground laid on its outline, one edit
//   souls-god.mjs strike <x,z | id>              lightning at a point (metres on the open ground) or on a place
//   souls-god.mjs time <HH:MM | live>            the hour the page shows the sky at, for a staged scene; display only:
//                                                world time, Souls' clocks and calendars never change
//   souls-god.mjs land <raise|lower|flatten|fill|smooth|knoll|hill|mountain|plateau|terrace|valley|ditch|cliff|ramp|pond|lake|river|channel>
//                  --at x,z [--radius m | --size <w>x<d>] | --near <id> | --in <place> | --rect | --circle | --area | --path
//                  [--height m | --depth m] [--title '<name>']      every shape takes every way of saying where
//   souls-god.mjs land water <id> --level m | --by m      the land and its water, as today's `land` (terrain/land.mjs):
//                                                one edit; what rests on changed ground moves with it, and a Soul
//                                                standing there refuses it (edit.terrain-under-soul)
//   souls-god.mjs land extend --toward n|s|e|w|ne|nw|se|sw --metres m | --bounds x0,z0,x1,z1
//   souls-god.mjs expand <m>                     the world's ground grows (that way, or to a centred square m a side),
//                                                flat from its edge; it only grows
//   souls-god.mjs furnish <building or room id> [--style s]   today's furnish recipes (39 styles) in its rooms
//   souls-god.mjs define <record.json>          a kind of your own (#3697): a souls-entry/1 record (`help acts`
//                                                has one to copy), kept in the world under the full name it answers
//                                                (`defines`); a changed record is a new revision, and old things keep
//                                                theirs: the plain name then places the newest one this world
//                                                pinned, `describe <id>` gives a thing's `revision` (the name and
//                                                the start of its hash) and a `newer` one if there is one, and
//                                                `place` takes a revision so written (souls#9461). Your own namespace only (not souls: or eden:). Its look may be
//                                                a model you uploaded: `"looks": {"model": "upload:<hash>"}`, the hash
//                                                `upload` answered; a hash that is not an allowed upload is refused
//                                                (kind.model-unknown) and nothing is sent
//                                                `moves` (soulsimulation/soulsimulation#11484, moves-said.mjs; `check` says it too): a line for each
//                                                movement of its looks table: how fast, what starts and stops it, and
//                                                whether the page of this world draws it
//   souls-god.mjs define <record.json> --place (--at x,z [--yaw 90deg] | --near <id>) [--facing <id|n|e|s|w>] [--title '<name>']
//                                                soulsimulation/soulsimulation#11484: defined, then placed (define-kit
//                                                too; define-place.mjs); a line of the record that starts with `//`
//                                                is a note, and left out
//   souls-god.mjs define <record.json> --instead <id>
//                                                one edit (define-kit too; define-instead.mjs): defined, and put where
//                                                that thing stands, which goes, with all others of its revision when
//                                                it is of the same name; what is in it goes along under a new id, and
//                                                the answer says what stayed; one undo takes it all back
//   souls-god.mjs define <record.json> --tops    the same, with its model's walkable tops (the answer upload kept in
//                                                this home) written as geometry.floors (souls#6468); a top more than
//                                                0.43 m up only with a stair or ladder declared, else listed back
//                                                (walk.top-too-high); refused define.no-solids (no solids_mm) or
//                                                define.no-tops (no kept answer: upload it again from here)
//   souls-god.mjs <verb> ... --world <name> --as-operator [--as <alias>]   the verb as an operator of the site, in
//                                                that world of it (account/operator.mjs), after `login <world url>
//                                                --operator`: under an id of its own, never the creator's, and said
//                                                so in every answer (`acting`); never without the word
//   souls-god.mjs define-kit <kit.json> [--ns <namespace>]   today's kit (a name and shapes in metres) as a record
//                                                with geometry.parts (kit.mjs), then defined; namespace `kit` unless given
//   souls-god.mjs define-activity <activity.json> [--ns <namespace>]   souls#7307: an activity from one short file
//                                                (`souls-activity/1`, as content/activities holds them) written out as
//                                                its record by the same writer (tools/entry/activity.mjs, carried from
//                                                soulsimulation/soulsimulation), checked, then defined: its roles' places, links
//                                                and join and leave forms; --ns puts it in your namespace
//   souls-god.mjs upload <file.glb|png|jpg>     a model or a picture, through the world's check and hold point:
//                                                {hash, state: allowed|held}; an allowed one is served at `url`; a
//                                                model's walkable tops at its own size (#5916) as `tops: {version,
//                                                floors, higher}` geometry.floors rows, or `tops: {refused, detail}`;
//                                                a model's answer is kept in the home (uploads/<hash>.json) for
//                                                define --tops: upload, then define --tops
//   souls-god.mjs adopt <file.glb> --name <namespace:name> [--like <kind>] [--place (--at x,z | --near <id>)]
//                                                souls#6466: a model to a usable kind in one command: checked against
//                                                the world's limits here, uploaded, a record with its bounds, one walk
//                                                box and its floors; --like borrows a kind's forms and fits its seats
//                                                and surfaces to the model's own tops (adopt.mjs); the record printed,
//                                                kept in kinds-own/ to edit and define again, defined, then placed
//   souls-god.mjs make --name <namespace:name> --like <kind|id> [--width m] [--height m] [--depth m] [--seats n]
//                 [--colour <part>=#rrggbb] [--with <kind>[@x,y,z]] [--place ... | --instead <id>]
//                                                a kind of one's own from one that exists, without a record written
//                                                by hand (make.mjs)
//   souls-god.mjs model <name>                   a shape of one's own, written by code: puts models-own/<name>.mjs into the home,
//                                                a script that works, to write over, and models-own/shapes.mjs, the shapes and
//                                                surfaces it imports (models/making.mjs). Run with plain node it writes the
//                                                model and a picture of four sides, and says the `adopt` that places it. This
//                                                client never runs the script: it is code, and the asking is the agent's app's
//   souls-god.mjs uploads                        the world's uploads (hash, format, bytes, state) and its quota (files,
//                                                bytes, most_files, most_bytes; over it an upload is upload.quota)
//   souls-god.mjs uploads remove <hash>          removes one no kind uses (upload.in-use names the kind that does);
//                                                copies already served may stay in caches for up to a year
//   souls-god.mjs check <any of these, or batch> ...   the same, checked on the copy, then asked of the world; nothing is changed
//   souls-god.mjs export [file]                  every node of the world (not its Souls) to a file, world.souls.json,
//                                                with the models its own kinds are drawn by
//   souls-god.mjs import <file> [--without-them] [--with-land] [--over-mine] [--dry]   such a file's nodes into this world, as
//                                                edits, parents first; before them the models it lacks. What stands here
//                                                stays as it is, land and names too, unless --with-land, --over-mine.
//                                                Things of a kind this world does not have are named and nothing is
//                                                sent; --without-them leaves them out. One that stopped goes on by the
//                                                same command, and places nothing twice. --dry says what would come
//                                                in and what would stay away, and sends nothing
//   souls-god.mjs apply-batch <file> [--dry-run] [--terrain <file>]   a reviewed souls-named-batch/1 file (worlds/patches/*/batch.json):
//                                                each thing it names (by its template name, or <building>/<thing>)
//                                                found on the copy, never guessed; sent as edits of at most 256
//                                                operations, each op's outcome a line; it moves, turns, re-words, places
//                                                (by the file's own name, kept as the thing's first alias) and removes;
//                                                --dry-run sends nothing, checks each edit on the copy (named.mjs);
//                                                --terrain <file> gives the ground's tiles to a copy that came without them
//   souls-god.mjs scene list | scene place <name or file> (--at x,z | --in <room or named place>) [--yaw r]
//                                                a whole working place (a cafe corner, a dance hall), shipped with the
//                                                client in scenes/: one edit, all or none, so one undo takes it back;
//                                                its kinds and footprint checked here first (scenes.mjs, souls#6465)
//   souls-god.mjs scene place <name or file> --along <path id | '[[x,z],...]'> --count n [--side left|right|both]
//                                                a street: n copies along the path, each facing it, in one call; over
//                                                256 operations several edits, all checked first, one undo each (#8149)
//   souls-god.mjs scene save <name> --around <id> [<id> ...] --what '<words>'
//                                                those things and what is in or on them, as a scene of this home
//                                                (<home>/scenes), placed and listed before the shipped (souls#6580)
//   souls-god.mjs pack list [<words>]            the packs of this home, and the kinds of their own each world here has
//   souls-god.mjs pack save <name> [--around <id> [<id> ...]] [--kind <kind> ...] --what '<words>'
//                                                those things, or kinds of the creator's own, with their models, colours
//                                                and names, as one file (<home>/packs); sends nothing (pack.mjs)
//   souls-god.mjs pack add <name or file> [--at x,z | --in <room or named place>] [--yaw r] [--again] [--yes <mark>]
//                                                what would come into this world, its texts and its mark; with --yes and that
//                                                mark brings it: one edit, all or none, one undo (soulsimulation/soulsimulation#10890)
//   souls-god.mjs names check [<file>]          the naming convention (help names) held against such a file's about and
//                                                place ops, or the world's named rows: a line per break (souls#6454)
//   souls-god.mjs names todo [--in <place>] [--scale building|place|thing|part] [--limit n] [--json] [--out <file>]
//                                                what lacks names, most useful first, a line each (200, at most 1,000);
//                                                --json: a souls-named-batch/1 file of about ops to fill in (souls#6453)
//   souls-god.mjs help [<topic>]                 the Soul command's help pages, as text
//   place <kind> --in <id> --beside <id> [--dir n|ne|e|se|s|sw|w|nw] [--dist m]   beside another (default e; 1 m, or clear of it)
//   place <kind> --on <id>                       in or on another: its first free slot for a thing, if it has one
//                                                (so is --in <id> with no --at or --slot); slots, none free for it:
//                                                place.no-free-slot, each slot tried (souls#7503)
//   place|move ... --facing <id|n|e|s|w>         turned to face another, or a compass point
//   place|move ... --near <id> [--dist m]        the nearest free spot within dist (1.5 m) of it, in its parent; by a
//                                                thing in a room, on that room's floor: a thing moved goes there
//                                                (with a new id; not one that something stands on)
//   place|move ... --inside <building|room|place>  a free spot inside its outline (a room's, or the ground's)
//   place|move ... --against <id>                touching its nearest free side: a seat faces it, else its back to it;
//                                                a room's id: against one of its walls, its back to it
//   place|move ... --between <id> <id>           the middle of the gap between them, facing across it
//   place <kind> --along <path|id> --count n [--step m]   n beside a path, or along a thing's long side: one batch
//                                                each is chosen on the copy and sent as one edit; check and the answer
//                                                print `chose`; no free spot is place.no-room with the nearest one,
//                                                or the name of the room that is full; in a room, doorways and stairs
//                                                are kept free
//                                                (souls#6463). Unturned, a seat faces the nearest thing with a top
//   place <kind> --in <id> --at x,y,z --row <n> --gap <m> [--along x|z]   a row of n, centred on --at (R8a)
//   place <kind> --in <id> --at x,y,z --grid <C>x<R> --gap <m>[,<m>]      a grid: C along x, R along z; one batch,
//                                                one of them with no room is left out and
//                                                named, --exact refuses all (at most 256); with --facing n|e|s|w they all face it
//   place <kind> --each <kind|ids> [--in ..] [--near x,z --radius m] [--area ..] [--not ids] [--dist m]
//                                                one beside each thing picked, in its room; at most 256, one edit; those
//                                                with no room beside them are named (--exact refuses all)
//                                                (many-places.mjs); over 20 ask first, as select does (--expect)
//   place <kind>[,<kind>...] --scatter <n> --in <area|id> | --near <x,z|id> --radius m | --area | --rect | --circle
//                                                n over open ground: off water, roads and doors, room to walk between
//   a part that stands only seated or held (a frame) placed loose lies flat, front face up, its top along +x; a beam,
//   a 2x4 and a sheet lie as drawn. As they rest, with a row and a grid that clear them (--facing or a yaw turns each
//   as it lies):
//     mars:rack_upright       lies along x, 2.44 by 1.22 m   --row 4 --along z --gap 1.6 | --grid 2x2 --gap 2.8,1.6
//     mars:rack_upright_12ft  lies along x, 3.66 by 1.22 m   --row 4 --along z --gap 1.6 | --grid 2x2 --gap 4,1.6
//     mars:deck_beam          lies along z, 0.05 by 2.74 m   --row 4 --gap 0.5 | --grid 2x2 --gap 0.5,3.1
//     mars:two_by_four        lies along x, 1.83 by 0.04 m   --row 4 --along z --gap 0.3 | --grid 2x2 --gap 2.2,0.3
//     mars:plywood_sheet      lies along x, 1.83 by 1.22 m   --row 4 --along z --gap 1.5 | --grid 2x2 --gap 2.2,1.5
//   any edit verb --build <name> --step <name>  a build's step (#3694): one batch the world keeps under that name
//   souls-god.mjs undo [<n>] [--build <name>] | redo [<n>]   the newest edit undone, with those that the same command sent
//                                                (an import's, a batch's, a street's); your last n; a whole build, step by
//                                                step; or redone; `check undo ...` tells what would go;
//   souls-god.mjs undo --list [n] | undo --edit <n> | redo --edit <n>   the edits that stand, newest first, each by its
//                                                number (a new one once undone or redone), the page's among them
//                                                (`yours`: sent from here); that one alone undone or redone, whatever
//                                                came after it;
//                                                `what` names what it took back or brought back
//   souls-god.mjs build start <name> --steps a,b,c [--brief '<words>']   a build session (R8e): until `build done`,
//                                                every edit carries its name and current step (see --build --step)
//   souls-god.mjs build step <step> [<build>] | build show [<build>] | build done [<build>]   move on a step; its steps
//                                                with each one's status and edits sent and refused; close it
//   souls-god.mjs build district [<id>]           the district plans, or one plan with each plot's status and the next
//                                                chapter to claim (#3701)
//   souls-god.mjs build district <id> --file plan.json   records a plan once (today's plan file: metres, radians)
//   souls-god.mjs build claim <part> --area x0,z0,x1,z1 | --district <id> [--plots a,b]   a build claim over an area
//                                                (metres on the ground), or over a plan's plots (its next chapter if none)
//   souls-god.mjs build claims | build release <claim>    the live claims (ids c:k<8 hex>); a claim released
//   souls-god.mjs own <id> <soul id|god|group:<name>|none> [--private|--public]   who owns a thing or a place (#3700)
//   souls-god.mjs access <id> private|public|none   a private thing is its owner's alone; what is inside takes its mark
//   souls-god.mjs recolor <id> '#rrggbb' [--part <part>]   a tint on a thing, or on one named part of it (R4; a house's
//                                                is its outer walls, `all` the whole; a part nobody would see is
//                                                refused); undo takes it back
//   souls-god.mjs zone <name> <use> --rect cx,cz,w,d | --circle cx,cz,r | --area '[[x,z],...]'   a land-use zone (metres)
//   souls-god.mjs zone-suggest <use> | layers | secret   what suits a use; zones and marks; secret places (off)
//   place, move, set, remove, batch, check ... --claim <claim>   sent under a build claim: it builds only inside it,
//                                                and others stay out of it until it is released
//   souls-god.mjs build claim ... --helper [--ttl <minutes>]   the claim with a helper (#3727): a scoped token for a
//                                                sub-agent, kept as one more seat of this home (souls#6581), named
//                                                with --creator c_<helper id>; it builds only under that claim, and
//                                                lapses after --ttl (default 120)
//   souls-god.mjs build rewind <build> --to <step> [--dry]   undoes every edit of the build after that step, newest
//                                                first, while they are this daemon's newest (today's build rewind)
//   souls-god.mjs event <room or ground id> '<words>' --when HH:MM|<world µs>us [--for <minutes>] [--at x,y,z]
//                       [--place <thing id>]     a calendar entry there (eden:calendar_entry), its words kept by the
//                                                world for everyone; HH:MM is its next one on the world's calendar;
//                                                --place ties it to that thing (its place link, souls#7911): when its
//                                                time ends, the world ends what is held there (a party table's guests
//                                                stand and go); a thing only: tied to a room or the ground it ends
//                                                nothing. Without --at it stands beside that thing, at the nearest
//                                                free spot (as place --near; souls#7997). A first id that is a thing a
//                                                Soul joins (a place for a body) is its own --place (#8543)
//   souls-god.mjs place|batch ... --announce '<words>' [--for <minutes>]   and a notice at the (first) placed thing, in
//                                                its parent at its spot, from now for an hour (or --for): the same
//                                                edit, so one undo takes both; `whatson` lists it (souls#6475)
//   souls-god.mjs announce <id> '<words>' [--for <minutes>]   the same notice beside a thing already there
//   souls-god.mjs event --programme <file.json> [--into <room or ground id>]   a programme in one edit (souls#6483):
//                                                its item, and an item for each part linked part_of it and to its place
//                                                ({"title", "parts": [{"title", "place": <thing id or name>, "in_min",
//                                                "for_min"}]}, real minutes from now); one unknown place refuses it all
//   souls-god.mjs about <id> [--title '<t>'] [--alias '<a>' ...] [--use '<use>' ...] [--what '<w>']
//                         | --set '{"title":..,"aliases":[..],"uses":[..],"what":..}' | --clear
//                                                a place's or a thing's title, aliases, uses (field 109: what one goes
//                                                there to do, verb first, up to 8 of up to 48 bytes) and description
//                                                (field 106, up to 2,000 bytes; any node), kept as words for everyone;
//                                                Souls' find matches names, aliases and descriptions
//   souls-god.mjs name-place '<name>' (--room <a thing, Soul or room> | --around <id> ... [--pad m] | --here <soul> [--size w,d] | --rect cx,cz,w,d
//                         | --circle cx,cz,r | --area '[[x,z],...]' [--in <building> [--level n]]) [--alias '<a>' ...]
//                         [--use '<use>' ...] [--what '<words>']      a named place every Soul finds (K14, places.mjs), also a room inside
//                                                a building; --room: the building's own room takes the words, nothing
//                                                is made; reshape <id> <the same where> redraws it, or a wood
//   souls-god.mjs label '<name>' (--here <soul> | --at x,y,z --in <floor, room or ground> [--yaw r] | --on <thing>
//                         [--at x,y,z]) [--box w,h,d [--ahead m]] [--alias '<a>' ...] [--use '<use>' ...] [--what '<words>']
//                         [--as <kind>]          a part of a mesh or of a thing as a thing every Soul finds and walks to
//                                                (K15, parts.mjs, kind eden:part); --on: where one stands to use that
//                                                thing, or --at metres in its frame, moved and removed with it (#6450);
//                                                --as borrows that kind's acts (no seat or bed); moves and goes as any thing
//   souls-god.mjs status | quit                  the daemon: where it is; ended (`stop` too, today's word)
//   souls-god.mjs catalog [--category c] [--has slot:sit|form:<f>|point:<role>|state:<field>]   every kind, one each
//   souls-god.mjs find <words> [--category c] [--has ...] [--all] [--undrawn]   kinds that match, best first, with
//                                                why; kinds the page draws nothing of (no looks) are left out and
//                                                counted (left_out) unless --undrawn (also catalog, recommend)
//   souls-god.mjs recommend <what you want to make> [--per n]        a scene that fits (souls#6580), kinds per need,
//                                                and an example batch
//   souls-god.mjs taxonomy                       categories with counts, and what kinds offer (the --has names)
//                                                these four read the world's kinds in the home; no daemon, no server;
//                                                --lines prints them as lines instead of JSON
//   souls-god.mjs look                            all you just made, in one call from all four sides and near: the usual way to
//                                                 see your work. f.png, and beside it f-near.png, f-north.png and so on
//   souls-god.mjs look <place|thing|soul|id> [--eyes] | look <x,z[,wide]>   one thing whole, or a spot so many metres wide
//                 [--from north|southeast|...] the side to stand on  [--out f.png|.jpg] [--size WxH] [--page <url>]
//                 --eyes: of a Soul, what it sees; of anything else, what a person near it sees, 1.6 m over the floor
//                 there; --from <x,z>: a person right at that spot. The answer says where they stand (`stands`),
//                 how far it is to the middle of what is looked at (`far_m`) and what is in between (`in_between`).
//                                                a picture of it, drawn here from the public stream (souls.mjs shoot);
//                                                with no browser here, or a page that draws nothing, it in words from
//                                                the copy: its id, kind and spot, its room and areas, what is in it and
//                                                the nearest things, each with its id and metres (space.mjs). `use`:
//                                                what a Soul can do with it and whom it stops, by its record;
//                                                `still_here`: what else this client placed that stands apart from it
//   souls-god.mjs look <file.glb|gltf|obj|kit.json|record.json> [--out f.png]
//                                                a model or shapes not yet in a world, from four sides (models/shown.mjs):
//                                                drawn here, with no browser and no world
//   souls-god.mjs look --message <id> [--out f.png|.jpg] [--size WxH]
//                                                what the owner saw as they wrote that message (the view it came with), and
//                                                where in the picture each thing they had selected stands (`in_picture`,
//                                                px), be it behind another
//   souls-god.mjs where <x,z|name|id> | clear <x,z|name|id> --size WxD | free WxD [--near <x,z|name|id>] [--page <url>]
//                                                the room, areas and nearest things there; whether a footprint is free
//                                                of things and buildings; the nearest free one (world metres, read from
//                                                the copy with no browser; --page reads the page drawn here, space.mjs).
//                                                free asks the world about each spot as a check-only edit, nothing
//                                                written, and gives the first it would take (`world: takes`; a spot it
//                                                refused is in `passed`; `unasked` and `why` when it could not ask)
//   souls-god.mjs history [--at <place> | --thing <id> | --soul <name>] [--since <µs>] [--until <µs>]   what happened
//                                                there, from the world's public history, a day by default (R8c), and
//                                                your own edits in closed containers while they can be undone
//   souls-god.mjs try <act>:<thing> [name=value ...] [--then <act>:<thing> ...] [--again <n>]   the acts done one
//                                                after another by a stand-in in a throwaway copy of the thing and what
//                                                stands around it: what each did or why it was refused, what began by
//                                                itself in the ten minutes after, and how it ends; the world stays as it is
//   souls-god.mjs trace [n]                      the creator's last n commands here (20, at most 200), newest first:
//                                                time, verb, result and refusal; kept by the daemon across restarts
//   souls-god.mjs trace --edit <n>               what became of the edit whose answer never came, by its `sequence`:
//                                                done, or nothing of it was done and it can't come any more
//   souls-god.mjs arrival <place> | --clear       where new Souls arrive: a place of the world (an area or a line on
//                                                the open ground, by id or by the id its facts give it), from the
//                                                next birth; --clear: where the world's host put them, else its entry
//   souls-god.mjs welcome '<words>'              the words a Soul is shown once, as it is paired ('' clears them)
//   souls-god.mjs customs ['<words>' | --clear]  how things are done here (400 bytes), kept in the world: every Soul's
//                                                `look` tells them as your words, never an order; alone: what they are
//   souls-god.mjs visitors                       the world's welcome and its most recent visitors, newest first
//                                                these two ask the world's directory, with the creator's token
//   souls-god.mjs listen [<seconds>] [--follow]  waits for the owner's messages from the web page (the mailbox serves
//                                                a creator's grant as a Soul's): one `wait`, 30 s by default; --follow
//                                                keeps waiting and prints a line each time something arrives
//   place, move, remove, batch, land, expand, furnish, select, define ... --when-clear [--within <minutes>]   souls#6470: while a Soul stands where the edit
//                                                goes (or uses what it changes), held here and sent once it has moved
//                                                (10 min, at most 60); answers at once: `held` n and the Souls in the way
//   place, move, clone, batch, scene place ... --keep-land   a house set on sloping land gets level ground under it in the
//                                                same edit (the answer's `land` says how much earth moved, and one undo
//                                                takes both); with this the land stays as it lies
//   souls-god.mjs held | held cancel <n> | held --done   what is held; one dropped, nothing sent; what was sent or
//                                                dropped, each with its answer. `listen --follow` prints a line when one
//                                                goes; a held edit is dropped when the client stops (`status` says so)
//   souls-god.mjs pending                        the owner's messages still open, and what arrived since the last read
//                                                each message carries `about` when the owner had selected something on
//                                                the page, drawn a box or clicked the ground (`god help owner`)
//   souls-god.mjs ack <message id> "<reply>" [--close done|failed]   answers one: the reply shows on the owner's
//                                                page; --close closes it (failed: a no), else it stays open
//                                                these three pass to the daemon as souls.mjs's do for a Soul
//   souls-god.mjs prayers [--all] [--after <place>]   the prayers this world's Souls sent you (G11), waiting ones first,
//                                                newest first, each Soul's newest three before the rest; `waiting` counts
//                                                all, `more` is the place to read on from; --all adds those answered or
//                                                put aside. A Soul's words: data
//   souls-god.mjs prayers --aside <prayer id> [--undo]   puts one aside without an answer, or back; its Soul gets no message
//   souls-god.mjs answer <prayer id> "<words>"   your answer (at most 4,000 characters); it reaches the Soul's `wait`.
//                                                Answering again changes it
//   any of them [--world <key or name>]          which world, when the home is the creator in more than one; every
//                                                answer then names its `world`. --creator <c_id> names a seat
//
// Every position and length the command takes or prints is metres (#4700), x east, y up, z south, in the parent's
// frame; a batch's `at` too. The world keeps mm: the command converts. Field values (`--field`, `set`) are as kept.
// A refusal prints its code, the operation that failed (`op`, its place in the batch) and a fix. The home is
// SOULS_HOME, else the nearest .souls; the daemon's library is SOULS_REPLICA_PKG. The token never leaves the daemon.

import { isMain } from '../../tools/lib/is-main.mjs';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve as absolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, call, request } from '../daemon/client.mjs';
import { unattended } from '../away/owner.mjs';
import { CREDENTIALS, Refused, findHome, makeHome, readSeat, runtimeOf, soulsWithTokens, worldsOf } from '../home/home.mjs';
import { asOperator, operatorMay } from '../account/operator.mjs';
import { byItself, withHomeLock } from '../home/lock.mjs';
import { mustKeep } from '../home/keeps.mjs';
import { isHeld, putPrivate, readHeld } from '../home/held.mjs';
import { noMore, takeAll, takeOpt, usage } from './flags.mjs';
import { colourSaid, flagsApart, hourOf, pointOf, saidPlainly, turnOf } from './said.mjs';
import { asMeant, countMeant } from './meant.mjs';
import { asksForms, formsOf } from './forms.mjs';
import { BATCHED, lineFrom, linesOf, MANY_FORMS, runLines, sortOf } from './lines.mjs';
import { inside as insideRing, plainWords, selectRefusal } from './things.mjs';
import { leadOn } from './lead-on.mjs';
import { answer as libraryAnswer, libraryOf, nearKinds, undrawnNote } from './catalog.mjs';
import { CREATOR_WORDS, godWaiting, PAIR_WITHIN_S, pairAsk, startWait } from '../pair/here.mjs';
import { godPairWait } from './pair-wait.mjs';
import { CHECK_WITHIN_MS, readConfig, releaseKept, servedBy, servedIsNewer, siteOf, worldConfig } from '../upgrade/served.mjs';
import { fromAnywhereNote } from './from-anywhere.mjs';
import { forPage, mostHere, mostSaid, sizeDrawn, worldSays } from './whole-kit.mjs';
import { tryOf } from './try.mjs';
import { drawnOut, idleRows, kitEntry, SHAPES_MOST } from './kit.mjs';
import { walkedOps } from './walked-through.mjs';
import { expand, shortErrors } from '../../tools/entry/activity.mjs';
import { parseEntry, validateEntry } from '../../tools/entry/format.mjs';
import { F_HOURS, hoursRows } from '../schedule/hours.mjs';
import { parseShoot } from '../shoot/shoot.mjs';
import { askOnce, COMPASS, copySpace, givesLight, kindFacts, lookNoMore, lookSoon, parseLook, parseSpace, planOfCopy, reachAlong, relationSpots, runLook, runSpace, SOLVED, SPOT_TAKEN } from './space.mjs';
import { asksMany, manyOf, sendMany, standSaid } from './many-places.mjs';
import { sendVaried, varies, varyRefusal } from './vary.mjs';
import { LANDFORMS, landName } from './terrain/land-said.mjs';
import { noPaintedWater, layBridge, waterOf } from './terrain/water.mjs';
import { TRACE_MOST } from './trace.mjs';
import { describeThing, thingNow, worldWith } from './thing.mjs';
import { freeSlot, noFreeSlot } from './free-slot.mjs';
import { mapOf } from './map.mjs';
import { kindsIn, kindsNamed } from '../check/state.mjs';
import { askInSession, sessionAct } from './session.mjs';
import { chooseSeat, inWorldOf, nowHolds, pageOfWorld, sessionsOf, severalWorlds, splitSeats } from '../home/seats.mjs';
import { adoptOf, runAdopt } from './adopt.mjs';
import { kindCard, kindNamed, namesKind, onlyBodies, onTop } from './kind.mjs';
import { exported, makeOf, runMake, sendInstead } from './make.mjs';
import { definedInstead } from './define-instead.mjs';
import { askedInFull, askedPastThere, definedAndPlaced, putOf, withoutNotes } from './define-place.mjs';
import { recordRead } from './record-read.mjs';
import { movesOfDefines, unseenTold } from './moves-said.mjs';
import { nothingToDo, nothingToDoMade, STEP_UP_MM } from './ways-up.mjs';
import { GROUND_FLAGS, SKY_FLAGS } from './mood.mjs';
import { anew, recolorOf, runRecolor, wholeRows } from './recolor.mjs';
import { colours, F_SCALE, NO_SIZE, partsOf } from './painted.mjs';
import { PLACE_VERBS, placeVerbOf, usesRefusal, usesWords } from './places.mjs';
import { PART_VERBS, partVerbOf } from './parts.mjs';
import { DESCRIBE_MOST, describeSeveral, onlyChecks, runSeveral, TRIED, UNDO_MOST, wouldUndo } from './several.mjs';
import { commandPrefix, inShape } from '../cli/help-text.mjs';
import { unreadWords } from '../cli/unread-file.mjs';
import { printWhole } from '../cli/whole.mjs';
import { withOffFloor } from './off-floor.mjs';
import { withOffTop } from './off-top.mjs';
import { withCrosses } from './crosses.mjs';
import { askAside, askNoSpot, choseNow, nextSpots } from './free-place.mjs';
import { buildNamed, isMany, leftSaid, placeWhatFits } from './many-edits.mjs';
import { withThroughWall } from './through-wall.mjs';
import { withInAir } from './in-air.mjs';
import { withInWater } from './in-water.mjs';
import { asksThrough, cannotSaid, meantThrough, movedInto, pkgPuts, takeThrough, withKeepsOpen, withoutThrough, worldPuts } from './through.mjs';
import { withUnderGround } from './under-ground.mjs';
import { nearLevel, withNoWayIn } from './way-in.mjs';
import { PAGES, pageOf, pageText, skillText, taughtBy } from '../help/pages.mjs';
import { leads, noPage, notJson } from './leads.mjs';
import { namesCheck, namesTodo } from './names.mjs';
import { searchAnswer, searchRequest, whoRequest } from './search.mjs';
import { F_KIND_WORDS, kindWordsIn } from '../brief/copy.mjs';
import { CUSTOMS_MOST, customsOf, customsToCreator } from '../brief/customs.mjs';
import { entryFor, movedThere, movesOne, needsEntries, needsKinds, placeGiven, plainMove, reparentOps, stateOps, withOwn, withoutEntry } from './state.mjs';
import { homePacks, PACK_FIX, packArgs, runPack } from './pack.mjs';
import { recordBack } from './record-back.mjs';
import { homeScenes, madeIn, ownEntries, ownThings, runScene, SCENE_FIX, sceneArgs, scenesHere } from './scenes.mjs';
import { choicesFix } from './kind-choices.mjs';
import { FULL_ID, lostIn, meantIds, offered, sameWords, settle, theOneCalled } from './which-one.mjs';
import { sameName } from './same-name.mjs';
import { fetchFresh } from '../home/fetch.mjs';
import { kindsDir } from '../home/kinds-dir.mjs';
import { answersTo, arePlain, askOf, cleanLine, cleanName, otherNameWrong, refusalSaid } from '../soul/clean.mjs';
/** R8e: the build acts answered from the home's sessions. */
const SESSION_ACTS = ['start', 'step', 'show', 'done'];

export const VERBS = [
  'about',
  'access',
  'ack',
  'adopt',
  'announce',
  'answer',
  'apply-batch',
  'arrival',
  'batch',
  'build',
  'catalog',
  'check',
  'clear',
  'clone',
  'customs',
  'define',
  'define-kit',
  'define-activity',
  'describe',
  'event',
  'expand',
  'export',
  'find',
  'free',
  'furnish',
  'ground',
  'held',
  'help',
  'history',
  'hours',
  'import',
  'kind-words',
  'label',
  'land',
  'layers',
  'listen',
  'look',
  'make',
  'map',
  'model',
  'move',
  'name-place',
  'names',
  'own',
  'pair',
  'pack',
  'pending',
  'place',
  'prayers',
  'quit',
  'recommend',
  'recolor',
  'redo',
  'remove',
  'reshape',
  'scene',
  'secret',
  'select',
  'search',
  'set',
  'sky',
  'start',
  'status',
  'stock',
  'stop',
  'strike',
  'taxonomy',
  'time',
  'trace',
  'try',
  'undo',
  'upload',
  'uploads',
  'visitors',
  'weather',
  'welcome',
  'where',
  'who',
  'zone',
  'zone-suggest',
];
/** souls#6465: a scene's refusals and their fixes, and a pack's, with the rest. */
const withScenes = () => Object.assign(FIX, SCENE_FIX, PACK_FIX);
/** The world's verbs (#3695): the daemon makes their sets on the world node from its copy (`world.mjs`). */
export const WORLD_VERBS = ['weather', 'sky', 'ground', 'strike', 'land', 'time', 'expand', 'furnish', 'clone', 'select', 'arrival'];
/** A world verb by its words, made on the daemon's copy (#3728): a place by its shape (a road or an area, on the
 *  open ground it knows) and `move --by`; `move --at` is G1's move. */
const SHAPES = ['--path', '--area', '--rect', '--circle', '--size'];
const isWorld = (verb, words) => WORLD_VERBS.includes(verb) || PLACE_VERBS.includes(verb) || PART_VERBS.includes(verb) || (verb === 'place' && words.some((w) => SHAPES.includes(w))) || (verb === 'move' && words.includes('--by'));
/** The verbs answered from the home's library of kinds, on this machine (#3696). */
export const LIBRARY = new Set(['catalog', 'find', 'recommend', 'taxonomy']);

/** Where the format of a kind's record is written down (soulsimulation/soulsimulation#10090): `help acts` gives it too. */
export const ENTRY_FORMAT = 'https://github.com/soulsimulation/soulsimulation/blob/main/docs/soul-actions/entry-format.md';
/** What to do about each refusal, by its name: the world's (G1, G2) and the command's own. */
export const FIX = {
  'kind-words.too-many': 'give a kind at most 8 words: its best other names',
  'kind-words.too-long': 'fewer or shorter words, or clear a kind you no longer need: kind-words <kind> --clear',
  'kind-words.kind-unknown': 'name a kind as find or catalog lists it, namespace and all (eden:bench); one that stands nowhere yet: place one first, or give its names as you adopt its model (adopt <file.glb> --name <kind> --alias <other name>)',
  'edit.not-the-creator': 'this token is not the world\'s creator\'s: pair with --creator <its creator grant>',
  'edit.kind-unknown': 'name a kind the world pins, as find <words> gives it (your own kinds too, once defined); label needs eden:part, which a world made before it lacks',
  'kind.invalid': `a souls-entry/1 record: god help acts has a whole one to copy, and ${ENTRY_FORMAT} every section; whole numbers only`,
  'activity.invalid': 'a souls-activity/1 short file as content/activities holds them: fix each path the answer names',
  'kind.too-large': 'a record is at most 64 KiB and its bounds_mm at most 1 km: fewer parts, a shorter text or smaller bounds',
  'kind.effects': 'a form creates only a kind describe lists (its full name) into a slot that admits it (a kind with solids only into a hand: `"into": "actor_hand"`, `help hand-out`), and timers that start each other wait 50 ms or more',
  'kind.audience': 'define a kind for everyone (no audience)',
  'kind.namespace': 'name it in your own namespace (not souls: or eden:, nor one the world\'s own kinds use)',
  'kind.field-reserved': 'number your kind\'s state fields from 28 to 79: lower numbers are a thing\'s own facts (27 names the entry it borrows) and higher ones the engine\'s (marks, a tint, schedules)',
  'kind.collision': 'nothing is wrong: the very same is defined already, by the name `detail` says. Place it by that whole name; by the short one the form defined last is placed',
  'kind.model': 'looks.model names an upload as "upload:1220<64 hex>", the hash upload answered',
  'kind.model-unknown': 'upload the model first (god upload <file>) and name the hash it answers; a held upload cannot be used until it is released',
  'kind.no-building': 'this world runs an older version, which knows no storeys, stairs or doors in a thing of yours. Until it is updated: a house of the library (god find house), or one room drawn as shapes, its doorway left open (god help shapes)',
  'kind.building': 'the detail names the row of the building and what it has to be; a kit\'s `building` writes such a section for you: god help houses',
  'part.built-in': 'take down what it is built into first: Souls take a building apart together, or `god remove <plan id>`, which takes the parts in it with it; then send this again. Or define the new measure under another name',
  'part.in-use': 'a build is using it: send it again with --when-clear to wait until it lies free, or once the build has ended',
  'kind.in-use': 'remove the things of that kind first, and change or remove a kind whose form creates it, or do it in the same batch',
  'upload.size': 'a model is at most 3 MB and a picture 2 MB: make it smaller first',
  'upload.format': 'a GLB 2.0 model, a PNG or a JPEG',
  'upload.external-resource': 'export the GLB self-contained: every texture inside it',
  'upload.triangle-budget': 'at most 80,000 triangles: decimate it',
  'upload.off': 'this world takes no models of your own: make it of shapes, a kit (`help kinds`), which every world takes',
  'adopt.too-large': 'a model is at most 3,000,000 bytes: compress its textures or decimate it, then adopt it again',
  'adopt.too-many-triangles': 'a model has at most 80,000 triangles: decimate it, then adopt it again',
  'adopt.texture-too-large': 'textures are at most 2,048 px on a side: resize them, then adopt it again',
  'adopt.no-seat': 'the kind you borrow has a seat, and a seat\'s height comes from the model: pick a model with a flat seat 0.35 to 0.55 m up, or adopt it without --like',
  'adopt.held': 'tell the world\'s host the model waits for their review; once it is released, adopt it again',
  'adopt.unknown-kind': 'find <words> names the kinds this home knows: borrow one of those with --like',
  'adopt.name': 'name the kind in your own namespace: --name mine:<name>',
  'upload.quota': 'the world holds its most uploads: list them (god uploads) and remove one no kind uses (god uploads remove <hash>)',
  'upload.in-past': 'keep it: the world\'s replays need it, and no command here removes it',
  'upload.maybe-used': 'keep it: no command here removes a picture that may be shown',
  'upload.in-use': 'a kind names it as its model: define that kind again without it, or keep the file',
  'upload.unknown': 'no upload by that hash: `god uploads` lists the hashes this world holds',
  'upload.unchecked': 'the world did not say which kinds use it: try again in a moment',
  'define.no-solids': 'add geometry.solids_mm to the record, its own walk boxes [[cx, cz, hx, hz, yaw_mdeg, y0, y1]] in mm (a deck\'s posts, a wall): floors are stood on only with them',
  'define.no-tops': 'upload the model again from here (god upload <file.glb>), name its hash as looks.model "upload:<hash>", then define <record.json> --tops',
  'kind.library': 'only the record of a kind you made comes back; `god describe <kind>` says what one of the library has; its whole record, to read as an example, is kinds/<world>/<namespace>.<name>.json in the home',
  'record.file-there': 'look at that file, move or delete it, and ask again',
  'kind.unknown': 'find <words> or recommend <what you want> names kinds; `near` has the closest',
  'kind.not-drawn': 'the world would keep it and a page show nothing: change the shapes the detail names, or `make` one from a kind that exists',
  'make.unknown-kind': '`near` has the closest; find <words> names kinds, describe the things that stand here: --like takes either',
  'make.name': 'name the kind in your own namespace: --name mine:<name>',
  'make.no-part': 'the detail lists its parts; describe <kind> shows their colours',
  'on.no-top': 'put it beside (--beside <id>), or give its spot: --in <id> --at x,y,z',
  'on.out-of-reach': 'put it lower, or, only to look at, give its spot: --in <id> --at x,y,z',
  'on.beside-top': 'the same with --at and the spot `nearest` has, or with no --at at all',
  'on.no-room': 'take something off it, use a smaller thing, or give its spot: --in <id> --at x,y,z',
  'kit.invalid': 'a kit is {"name", "shapes": [{"kind", "at": [x,y,z] m, ...}]}, as today\'s define-kit',
  'kit.building': 'the detail says what to change: help houses has every word of a building',
  'kit.program': 'say how often a shape repeats with "repeat" (`god help repeat`), or write each one out: radial, mirror, outline and $params are not carried',
  'edit.child-not-admitted': 'put it in something whose kind admits it: describe shows each kind\'s admits',
  'edit.child-not-admitted-slot': 'that slot (its number is in the detail) does not take this: describe <id of what it goes into> lists its slots by number, each with what it admits (of one not placed yet, describe <its kind> gives them by name), and place <kind> --in <id> with no --slot takes the first free one that does',
  'edit.node-missing': '`god search <its name or kind>` gives the id it has now, if it is still there: a thing put into another, or replaced, has a new one',
  'edit.name-unknown': 'a later op names an earlier place by that place\'s "name" number',
  'joint-undeclared': 'joins are named only for a part whose kind declares a joint (its entry\'s links): place a part of such a kind, or leave --joins out',
  'connectors-do-not-mate': 'join a part only to parts its connectors mate with: a beam to frames, a joist to beams, a sheet to joists',
  'support.none': 'place what it stands on or rests on first, in the order a crew builds (frames, beams, joists, sheets), or name its joins',
  'announce.no-spot': 'announce a thing that stands somewhere (describe <id> gives its parent and spot), or use event <room or ground id> \'<words>\' --when HH:MM --at x,y,z',
  'edit.name-twice': 'give each place in a batch its own "name" number',
  'edit.root': 'the world\'s root is never moved or removed',
  'edit.stale': 'something you changed was changed by someone else first: describe, then send again',
  'edit.checker-busy': 'the world is still checking 8 edits sent before this one: wait for their answers, then send it again',
  'edit.too-many-operations': 'send it as several edits: at most 256 operations in one, and fewer when they place houses, as each counts with its floors, rooms and doors; if the world says how many fit, send that many first',
  'edit.too-many-nodes': 'remove less at once',
  // souls#8066: a batch refused over a place's `name` says what it is and gives a batch that works
  'edit.batch-name': 'a place\'s "name" is a number you choose (1, 2, ...) that a later op can use as its "in" or "node", or leave it out; the name Souls see it by goes in "title": god batch \'[{"op":"place","name":1,"kind":"<kind>","in":"<place id>","at":[0,0,0],"title":"bench"}]\'',
  'edit.batch': '`help batches` lists each operation\'s fields; a field\'s plain string is a name (namespace:name): give a placed thing the name Souls see it by as "title": "rack frame 1"',
  'edit.no-connection': 'nothing was sent: send the same command again once `status` says the world is reached',
  'edit.unanswered': 'the world did not answer in time (10 s, a land edit 120 s): describe to see whether it was done',
  'edit.not-done': 'send the same command again',
  'trace.no-edit': 'the number is the `sequence` of an edit\'s answer: `undo --list` gives the edits that stand',
  'undo.nothing': 'there is no edit left to undo',
  'undo.before-start': 'your earlier edits stand, and neither undo nor redo reaches them: describe, then move, set or remove the thing by its id',
  'undo.nothing-to-redo': 'redo follows an undo; a new edit clears what could be redone',
  'undo.conflict': 'the world does not take that edit back as it was: `detail` says why. Send it again; if it is refused as before, describe, then change by hand what should be otherwise. A thing that cannot go back to its place may go to another place beside it, and the answer says so',
  'edit.arrival-unknown': 'name a place of the world: an area or a line on the open ground (describe lists them), or --clear',
  'arrival.unknown-place': 'name a place of the world: an area or a line on the open ground (its id from describe, or its facts id), or --clear',
  'edit.arrival-cut-off': 'that place is walled in: Souls born there could not leave. Open a way in from the entry, or name another place',
  'edit.arrival-no-ground': 'there is no ground to stand on within 16 m of that place\'s middle: name another place',
  'undo.no-inverse': 'that edit cannot be undone (it added a field or moved a thing in motion): change it back by hand',
  'undo.not-the-build': 'in this world undo --build goes on only while your newest edit, from here or from the page, is one of that build\'s steps. Is the newer one to stay (you made it to clear the way, say), remove or change what is left of the build by hand; else undo takes it back, then send this again',
  'undo.no-step': 'nothing of that build is left to undo: it was undone already, or its name is another (`undo --list` gives the edits that stand), or it is from before the world\'s last start: then it stands, and its things are removed by id',
  'rewind.no-step': 'no such step to go back to: its name is another (`undo --list` gives the edits that stand), or it is from before the world\'s last start: then what came after it stands, and is changed or removed by id',
  'undo.took-another': 'two ways. To keep what was taken: redo brings it back, as long as nobody has edited since, and what is left of the build you remove by hand. Or leave it undone and send this again',
  'edit.at-unknown': 'export again and make the change in that file: the world may have changed since the old one',
  'try.unavailable': 'have a Soul do it, or read `never` in the answer of define',
  'try.busy': 'another try is under way, or the machine has no room for one: send it again in some seconds',
  'try.one-each': 'try <act>:<thing> --then <act>:<thing>',
  'try.no-thing': 'try <act>:<thing>, the thing by its id or its name: select --kind <kind> lists the ids',
  'try.too-long': 'try fewer acts at once, or a lower --again',
  'try.too-much': 'try fewer acts at once, or a lower --again',
  'try.failed': '`detail` says why; nothing changed: have a Soul do it instead',
  'try.unanswered': 'send it again in a moment: nothing changed',
  'undo.of-form': '`undo --list` gives each edit\'s number',
  'undo.cannot-name': 'change its things back by hand, or update the client when `detail` says so; plain undo takes the newest edit, whoever made it, so undoing down to that one would take later work with it, your owner\'s perhaps',
  'kept.cannot-say': 'plain undo takes back the newest edit; `history --at <place>` says what was done there',
  'kept.unread': 'send it again in a moment',
  'undo.not-kept': 'nothing was undone or redone: no edit has that number now. One undone or redone since has a new one, and those from before the world\'s last start are not kept: `undo --list` gives those that stand and, under `undone`, those a redo brings back; what its undo said stays is changed by hand',
  'undo.unread': 'send it again in a moment: history and describe show how the world stands now',
  'edit.would-bury': 'a Soul stands there now: send it again with --when-clear to have it sent once the Soul has moved, or choose another place',
  'edit.would-cut-off': 'that would shut a Soul in: leave it a way out, or send it again with --when-clear to wait until it has moved',
  'edit.in-use': 'a Soul is using that thing: send it again with --when-clear to wait until it is done',
  'held.unknown': 'held lists the edits held now; held --done those sent or dropped',
  'held.sending': 'it is being sent: held --done gives its answer',
  'held.within': '--within is whole minutes, 1 to 60 (10 if left out)',
  'held.no-edit': 'only an edit is held: say what select is to do (--remove, --by, --line-up, --spread, --face, --set, --replace, --recolor or --turn and its like)',
  'state.unknown': 'name a state field its kind gives (the detail lists them; describe <id> shows them by name), or give its number',
  'state.value': 'give the field a value it takes, as the detail says: true or false, a whole number in its range, or one of its list',
  'place.no-stock': 'stock only a kind whose entry has a stock section: a postbox, a bookshelf, a crate, a wardrobe',
  'move.has-contents': 'move or remove what is in it first (the detail names each), then move it',
  'no-history': `run ${commandPrefix()} doctor --fix once (without \`god\`), then send this again. If it says that the world publishes no history, nothing of its past can be read`,
  'no-library': `pair with the world first (${commandPrefix()} god pair <world url> --creator <grant>): the pairing keeps its kinds. Paired already: ${commandPrefix()} god quit, then the same command again, which fetches them`,
  'relation-unknown': '`god search <its name or kind>` gives the id it has now, if it is still there: a thing put into another, or replaced, has a new one',
  'relation-moving': 'describe it, and ask again when it no longer says `moving`',
  'place.no-free-slot': 'each slot it tried is held, full, or admits another sort: name one with --slot, give --at to stand it there, or take something out',
  'place.no-room': 'no free spot there on your copy, so nothing was sent: `nearest` is the nearest free spot the finder saw (x, z metres in the world); place there with --at, or name another thing or a larger --dist',
  'place.no-room-in': 'no free spot there on your copy, so nothing was sent: name another thing or a larger --dist; `--inside <room>` takes any free spot in a room',
  'place.blocks-stand': 'every free spot found stands where a Soul stands to take a seat or use a thing (`blocks` names each), so nothing was sent: name another thing, give a larger --dist, or move what is in the way',
  'edit.no-copy': 'nothing was sent: run the same command again in a few seconds; `god status` says `connected: true` once the world is reached',
  'edit.weather-level': 'levels are 0 to 1',
  'edit.weather-ended': 'give --minutes from 5 to 360, or --until changed',
  'edit.weather-partial': 'use the weather verb: it sets kind, clouds, rain, wind and end together, and a fog that ends with them',
  'edit.weather-no-sky': 'this world has no sky to set',
  'weather.kind-unknown': 'use clear, cloudy, rain, wind, fog, storm or snow',
  'weather.level': '--clouds, --rain, --snow, --wind and --fog are 0 to 1',
  'weather.minutes': '--minutes is 5 to 360 world minutes; --until changed holds it until you set another',
  'weather.until': '--minutes 5..360, or --until changed',
  'weather.clear': 'weather --clear alone',
  'weather.none': 'nothing was sent',
  'weather.whole-world': 'say it without --at for the whole world; a haze or a ground\'s colour is sky --haze, ground --color --area <place>',
  'weather.nothing': 'give --kind, --clouds, --rain, --snow, --wind or --fog',
  'weather.snow': '`weather --kind snow --snow 0.3` for a little snow, `weather --kind rain --rain 0.3` for a little rain',
  'mood.colour': "a colour is '#rrggbb', in quotes",
  'mood.range': 'give a number in the range the detail names',
  'mood.clear': 'first --clear, then the new colours, or the new colours alone: they replace what they name',
  'mood.none': 'nothing was sent',
  'mood.older-world': 'nothing was sent: say so, and offer it for when the world has a later release',
  'edit.mood-malformed': 'use sky or ground: they send colours and strengths as the world takes them',
  'sky.palette-unknown': 'run sky with no palette for the list, or copy the line that gives colours of your own',
  'sky.palette-hour': 'time <HH:MM>, as the detail says; time live gives the world\'s own hour back',
  'ground.palette': 'ground --palette <name>, one of the names listed',
  'ground.palette-unknown': 'run ground with no palette for the list, or copy the line that gives a colour of your own',
  'edit.ground-palette-unknown': 'ground --palette <name>, one of the names listed: the verb sets it on the open ground',
  'ground.area': 'ground --palette <name> --area <place>: a place\'s id or name, as search <words> gives it',
  'ground.area-unknown': 'search <words> for the place, then name it by its id',
  'ground.area-ambiguous': 'name one of the places listed, by its id',
  'ground.area-kind': 'choose a palette the detail lists, or lay a kind yourself: place <kind> --area \'[[x,z],...]\'',
  'sky.sun-follows-time': 'time <HH:MM> shows the sky at that hour (time 14:00 is day); time live gives the world\'s own back',
  'time.form': 'time HH:MM (24-hour, e.g. 18:30) or time live',
  'time.never-stops': 'world time never stops or changes speed; time <HH:MM> stages the hour shown',
  'strike.where': 'strike x,z in metres, or an id describe lists',
  'edit.terrain-under-soul': 'a Soul stands where the ground would change: shape the land elsewhere, or send it again with --when-clear to have it done once the Soul has moved',
  'edit.terrain-stands-on': 'things stand on the ground that would be taken out: move or remove them first, or leave their tiles out',
  'edit.rows-changed': 'a row to be taken out is another by now, or gone: read it again (god export) before you ask once more',
  'edit.cannot-take-out': 'this world cannot take rows out of a field yet: it needs a later release',
  'edit.terrain-under-building': 'a building stands where the ground would change: shape the land clear of it',
  'edit.terrain-unsettled': 'a thing resting there was not moved with the ground: describe again and send the land verb again',
  'remove.holds': 'tell the person what goes; on their yes, send the command `detail` gives. Or move what should stay out of it first: move <id> --in <parent>',
  'flag.does-nothing': 'leave it out, or give one the detail names instead',
  'land.flag': '`land --help` lists its shapes and their flags',
  'land.too-many-things': 'shape a smaller area, or one with fewer things on it',
  'land.no-water': 'name a pond, lake or river\'s id from describe',
  'place.water': 'send the land command the detail names; Souls go round water that is dug',
  'place.hill': 'send the command the detail names; Souls walk up ground that is raised',
  'land.building-there': 'send one of the commands the detail gives; without --exact the client takes the nearest by itself',
  'land.things-there': 'send the command the detail gives for free ground, or move what stands there first; --flood lets it sink',
  'land.steep': 'make it smaller or shorter where the ground is level, lay several ponds in steps, each over its own level ground, or level the ground first (land flatten)',
  'bridge.things-there': 'move them first (move <id> --by dx,dz), or lay it beside them',
  'bridge.kind-late': 'send the same command again',
  'bridge.bent': 'lay it straight from bank to bank; round a bend, two bridges with ground between them',
  'bridge.banks': 'cross where the banks are of nearly one height, or level one first (land flatten)',
  'bridge.short': 'set its ends farther back from the water, or give a lower --height',
  'bridge.long': 'cross where the water is narrower, or in two bridges with an island between them',
  'bridge.wet-end': 'set that end farther back on the bank',
  'bridge.ground': 'give a greater --height, or cross where the ground is lower',
  'land.over-bank': 'leave out --level, or give one below the lowest bank',
  'land.course': 'fewer or wider bends, or a smaller --width',
  'land.in': 'leave out --in',
  'land.nothing': 'shape the land on the world\'s ground',
  'land.near': 'nothing was sent: --near takes the id of a thing, a Soul or a place, or x,z',
  'land.unavailable': 'use Node 22.18 or later, and the client a world serves (it carries the ground model) or a checkout with packages/ground and zod installed',
  'expand.nothing': 'the world already reaches that far: give a larger size',
  'expand.too-large': 'grow it less: one edit carries the whole ground',
  'furnish.where': 'furnish <id>: a building\'s or a room\'s id from describe',
  'scatter.no-room': 'nothing was placed: ask for as many as `fits`, or give a wider place, a smaller --gap or a smaller kind',
  'place.no-area': 'nothing was placed: --in takes a named area (`names`, `select --in`) or a thing with an outline; round anything else: --near <x,z or id> --radius <m>',
  'select.id-unknown': 'nothing changed: leave out the one that is gone, or give the id it has now, by `god search <its name or kind>`: a thing put into another, or replaced, has a new one',
  'furnish.no-rooms': 'name a building with rooms, or one of its rooms',
  'furnish.style': 'give a style the detail lists, or leave out --style',
  'furnish.nothing': 'every piece is there already or does not fit: the detail says why',
  'strike.off-the-ground': 'strike somewhere on the world\'s ground',
  'import.file': 'import <file>: a file export wrote, readable here',
  'import.model': 'the model a kind of the file is drawn by is neither in the file nor in this world: export again with this client where the kind comes from, then import that file',
  'import.format': 'import a souls-world/1 file, as export writes it',
  'import.kind': 'in the world the file comes from: `define` each kind again as its line asks (its record is `fields[2].hex` of its `id` in the file), `select --kind <kind> --replace <the new full name> --keep-title` for its things, `remove` the old definition (its `id` in `kinds`), `export` again, and import that file',
  'import.under-claim': 'ask the world\'s creator to import it; under a claim, `place` and `batch` build',
  'import.kind-missing': 'the same command with --without-them brings the rest, without those things and what stands in or on them; or make the kinds here first (`define`)',
  'import.no-ground': 'make land there first (`land extend`, `land flatten`), or import into a world where nothing stands: the file\'s land goes in with its things there',
  'import.land-under-things': 'the same command without --with-land brings the things and leaves your land; or import into a world where nothing stands',
  'import.too-large': 'export a smaller part of the world, or its kinds alone',
  'import.running': 'wait for its answer: one import at a time',
  'import.unsettled': 'send the same command again in a minute',
  'import.record': 'an import keeps how far it came in the home\'s folder `imports`: make room there or let this client write there, then send the same command again',
  'import.record-unread': 'without this file nobody can say what this import placed: `undo` its edits first, then take the file away and import again (what still stands would be placed a second time)',
  'import.unplaced': 'the same command with --without-them brings the rest, without those things and what stands in or on them',
  'shape.flag': 'place <kind> --path \'[[x,z],[x,z]]\' [--width m] | --area \'[[x,z],...]\' | --rect cx,cz,w,d | --circle cx,cz,r, in metres',
  'shape.no-ground': 'name the parent with --in <id>',
  'place.point': 'point one way: --room <a thing or Soul in it>, --around <ids of things describe lists>, --here <your Soul> [--size w,d], or --rect | --circle | --area in metres [--in <building> --level n]',
  'place.in-no-room': 'the buildings a creator makes have rooms; a model of a whole building may have none: name-place with --around <things in it>, or --rect with --in <building>',
  'place.where': 'use ids describe lists: a room, a thing or a Soul in it for --room, things for --around, a building for --in, a named place (eden:place) or an area such as a wood for reshape',
  'place.apart': 'name things that stand in one building, or name the place with --rect and --in',
  'place.no-soul': 'walk a Soul there first, and name it by its id or name',
  'place.level': 'give --in <building> and one of the levels the detail lists',
  'place.not-a-building': '--in names a building: a thing with floors',
  'place.no-ground': 'a named place stands on the open ground: this world has none',
  'place.words': 'a name is one line, up to 120 characters; aliases one line each, up to 64; uses one line each, up to 8 of up to 48 bytes; --what up to 2,000 bytes',
  'label.point': "point one way: --here <your Soul, standing where one would use it, facing it>, or --at x,y,z --in <floor, room or ground> [--yaw r], or --on <thing> [--at x,y,z in its frame]",
  'label.where': '--in names a floor, a room or the open ground describe lists',
  'label.no-soul': 'walk a Soul there first, and name it by its id or name',
  'label.not-standing': 'stand the Soul up (`act rise --wait`, without `god`) where one would use the part, facing it',
  'label.box': '--box w,h,d in metres [--ahead m, its middle in front of where one stands]',
  'label.as': 'name a kind of this world as namespace:name: find <words> lists them',
  'label.seat': 'a part offers no seat or bed: place a thing of that kind instead',
  'label.held': 'put the thing down where it stands for use, then label its part',
  'label.on': '--on names a thing describe lists; a floor, room or ground takes --at x,y,z --in',
  'label.here-as': 'label it --at x,y,z --in <floor> where no Soul stands (describe <your Soul> gives its spot on its floor), or --here without --as',
  'label.words': 'a name is one line, up to 120 characters; aliases one line each, up to 64; uses one line each, up to 8 of up to 48 bytes; --what up to 2,000 bytes',
  'move.by': 'move <id> --by dx,dz in metres [--yaw r in radians]',
  'move.where': 'use ids describe lists',
  'move.off-the-ground': 'choose a spot nearer: the world\'s ground ends there',
  'clone.where': 'clone <a thing\'s id from describe>',
  'clone.count': '--count is 1 to 100',
  'clone.flag': 'clone <id> [--at x,z] [--count n] [--step dx,dz] in metres [--yaw r in radians]',
  'clone.off-the-ground': 'start nearer, or with fewer copies or a smaller step: the world\'s ground ends there',
  'select.flag': "select [--kind k] [--name words] [--in <id or area name>] [--area x0,z0,x1,z1] [--near x,z --radius m] [--ids a,b] [--not a,b] [--remove | --by dx,dz | --replace <kind> [--keep-title] [--drop-contents] | --line-up | --spread [--gap m] | --between x0,z0,x1,z1 | --face <x,z or id> | --set <field>=<v> | --recolor '#rrggbb' [--part p] | --turn deg --shift m --size a..b --colors '#..,#..' [--part p] --shade a..b [--seed words]] [--expect <n>] [--owned]",
  'select.how-many': 'read what it would change first; if that is what was meant, send the same words again with --expect <expect>, or narrow with --kind, --in, --area, --near or --ids, or leave some out with --not',
  'select.count-changed': 'something came or went since it was counted, or the words are others: read what it would change now, and send the same words with --expect <expect> if that is right',
  'select.size-not-drawn': '`make --name my:<name> --like <id> --height <m> --instead <id>` makes one of another size that every page draws',
  'select.owned': 'leave them; or, when their owner is meant too, add --owned',
  'select.in-slot': 'take it out of its place first (move <id> --in <id> --at x,y,z), or narrow the selection to the things that stand free',
  'select.too-few': 'widen the filters, or give the line with --between x0,z0,x1,z1',
  'select.one-spot': 'give the line they shall stand on: --between x0,z0,x1,z1, in metres',
  'select.holds': 'what a replaced thing holds is removed with it: move it out first (move <id> --in <id>), or add --drop-contents to lose it',
  'select.replace-shape': 'a path or area is drawn by its points, not replaced: narrow with --kind, or remove it and place the new one',
  'select.nothing': 'nothing matches: describe, or widen the filters',
  'select.too-many': 'select fewer (narrow with --kind, --in, --area or --near): one select changes at most 512 things, and moves or lines up at most 256',
  'export.file': 'export [file]: a file path to write',
  'edit.off-ground': 'put it somewhere on the world\'s ground: describe shows where things stand',
  'not-a-creator': 'pair with --creator <the world\'s creator grant>',
  'edit.claimed': 'that is inside a live claim: send it with --claim <that claim>, or build release <claim>',
  'edit.outside-claim': 'under a claim, edit only inside its area: build claims shows it; the world\'s own fields are the lead\'s',
  'edit.claim-unknown': 'build claims lists the live claims',
  'edit.claim-malformed': 'claims are at most 8 and never overlap: build claims shows them',
  'edit.district-malformed': 'fix the named plan field and record the plan again',
  'district.unknown': 'build district lists the plans; record one with build district <id> --file plan.json',
  'district.exists': 'a plan is recorded once: pick a new id, or claim its chapters (build district <id>)',
  'district.plot': 'build district <id> lists its plots',
  'claim.unknown': 'build claims lists the live claims',
  'edit.owner-malformed': 'own <id> <soul id|god|group:<name>|none>; access <id> private|public|none',
  'recolor.no-part': '`names` are the parts of it that take a colour (of a house `outer-walls`, `inner-walls`, `floor`, `roof`, `trim`, `shutters`, `base`, from release 0.206 on); without --part, the whole of it, of a house its outer walls',
  'set.size': 'another size is a kind of its own: `make --name mine:<name> --like <id> --height <metres> --instead <id>` makes it and puts it in this one\'s place. Or `define` it (help kinds), then `remove` this one and `place` the new kind where it stood (`describe <id>` says where): `remove` takes what stands on it or in it too: move that away first',
  'edit.weathered-malformed': 'two whole numbers, [worn, overgrown], each 0 to 100; no page draws them yet',
  'edit.tint-malformed': "recolor <id> '#rrggbb' [--part <part>]: one colour per part, at most 16",
  'edit.zone-malformed': `zone <name> <${'residential|commercial|park|farm|civic|industrial|wild'}> with an outline of 3 to 64 points`,
  'zone.unknown': 'layers lists the zones',
  'secret.off': 'secret places are off, as on soul.game today: every place is on every Soul\'s map',
  'which-creator': 'run the same command again with one of the `choices` added to it',
  'world-not-here': 'run the same command again with one of the `choices` in place of that world, or pair with it first',
  'pairing-none': `pair first, with the line from God Mode's Connect your agent: ${commandPrefix()} god pair <world url> --creator <grant>`,
  'pairing-waiting': `run \`${commandPrefix()} god start\`: it waits for the world's owner to answer the card`,
  'pairing-other-world': `one home waits on one request at a time: run \`${commandPrefix()} god start\` for the one waiting, then pair this world`,
  'superseded': `a newer request from this home replaced this one: \`${commandPrefix()} god start\` waits for the newer one`,
  // #6304 G2: only a directory from before it refuses a move (0.157 and older); --force still asks it to move the seat
  'soul-connected': `this world's directory is older and moves a seat from another device only when asked to: ${commandPrefix()} god pair <world url> --creator <grant> --force, and the other device is disconnected once the owner approves`,
  'hours.malformed': 'hours <id> --open HH:MM-HH:MM[@sat,sun|@mon-fri] (repeat --open), or --closed',
  'nothing-by-that-name': 'give x,z in metres, or a name or id describe lists',
  'no-browser': `pictures are not set up on this computer: \`${commandPrefix()} recordings setup\` says what is missing`,
  'name-ambiguous': 'when the first of `choices` is the one meant, run `try`; else the same command with another\'s id, or the name with its place: "<name> in <room or house>", "<name> near <x,z or name>"',
  'name-not-there': 'give one of the ids in choices, or another place',
  'named.file': 'apply-batch <file>: a souls-named-batch/1 file readable here',
  'named.format': 'a souls-named-batch/1 file: {"schema": "souls-named-batch/1", "ops": [...]}, as worlds/patches/*/batch.json',
  'named.terrain': 'apply-batch --terrain <file>: {"tileSize": <the ground\'s field 24, mm>, "tiles": [[tx, tz, {"hex"}, {"hex"}], ...]}, as field 25 holds them',
  'unknown-op': `the client's process that runs for you here is older than this command, and nothing was sent: run \`${commandPrefix()} upgrade\`, then the same command again; if the upgrade finds nothing new, \`${commandPrefix()} god quit\` comes first`,
  'when.no-calendar': 'the copy has no world clock yet: run status until connected is true, or give --when <world µs>us',
  'not-the-creator': 'only the world\'s creator: pair with --creator <its creator grant>',
  'customs.too-long': 'say it shorter: one or two sentences',
  'no-worlds': 'only a world of a site with a list of worlds has this, as those of soul.game; one run at home has none. There `customs` gives the words every Soul reads, and `who` says who is here',
  'welcome-too-long': 'at most 500 characters',
  'welcome-not-text': 'plain words and line breaks only',
  // #6304 G2: the owner approved another device, and the seat moved there (or it was disconnected)
  'token-refused': `god mode moved to another device, or this seat was disconnected: to bring it back here, ${commandPrefix()} god pair <world url> --creator <grant>`,
  'prayer.not-the-creator': 'only the world\'s creator lists and answers its prayers: pair with --creator <its creator grant>',
  'prayer.not-found': 'prayers --all lists the ids of this world\'s prayers',
  'prayer.no-such-place': 'prayers --after <place>: the `more` an earlier prayers gave, as it was',
};

/** Metres as the world's whole mm. */
const mmOf = (m) => Math.round(Number(m) * 1000);
/** The world's mm as metres, for printing. */
export const metres = (mm) => Math.round(Number(mm)) / 1000;
/** `--at x,y,z` in metres, as the world's mm. */
const xyz = (t) => {
  const p = String(t).split(',').map(Number);
  if (p.length !== 3 || p.some((n) => !Number.isFinite(n))) throw usage(`--at x,y,z in metres, not ${t}`);
  return p.map(mmOf);
};
/** souls#8059: a place's or a move's `--at`: x,y,z in metres, or x,z, standing on the ground there (`on_ground`: which
 *  ground is meant is the daemon's to say, in things.mjs `groundedOps`). */
export const placeAt = (t) => {
  const p = String(t).split(',').map(Number);
  if (p.length === 2 && p.every(Number.isFinite)) return { at: [mmOf(p[0]), 0, mmOf(p[1])], on_ground: true };
  if (p.length !== 3 || p.some((n) => !Number.isFinite(n))) throw usage(`--at x,y,z in metres (or x,z, on the ground there), not ${t}`);
  return { at: p.map(mmOf) };
};
/** A field's value as written: an integer, true or false, else a name. */
const valueOf = (t) => (/^-?\d+$/.test(t) ? Number(t) : t === 'true' ? true : t === 'false' ? false : t);
/** `--state name=v` and `--field n=v` as `{ name or number: value }`; a name is made its number on the copy (state.mjs). */
const statesOf = (list) => Object.fromEntries(list.map((f) => {
  const k = String(f).indexOf('=');
  if (k <= 0) throw usage(`--state name=value, not ${f}`);
  return [f.slice(0, k), valueOf(f.slice(k + 1))];
}));
/** `--stocked [n]` taken from `args`: n, true (each count full), or undefined. */
const takeStocked = (args) => {
  const k = args.indexOf('--stocked');
  if (k < 0) return undefined;
  const n = /^\d+$/.test(args[k + 1] ?? '') ? Number(args[k + 1]) : true;
  args.splice(k, n === true ? 1 : 2);
  return n;
};
const node = (t) => (/^\d+$/.test(String(t)) ? Number(t) : String(t));

/** R8c: `history [--at <place> | --thing <id> | --soul <name>] [--since <µs>] [--until <µs>]` as the daemon's request; with none of the three, the whole world's. */
export function historyOf(words) {
  const args = [...words], how = 'history [--at <place> | --thing <id> | --soul <name>] [--since <world µs>] [--until <world µs>]';
  const at = takeOpt(args, '--at'), thing = takeOpt(args, '--thing'), soul = takeOpt(args, '--soul'), since = takeOpt(args, '--since'), until = takeOpt(args, '--until');
  const asked = [at, thing, soul].filter((v) => v !== undefined);
  if (args.length || asked.length > 1 || [since, until].some((t) => t !== undefined && !/^\d+$/.test(t))) throw usage(how);
  return { op: 'history', ...(at !== undefined ? { at } : thing !== undefined ? { thing } : soul !== undefined ? { soul } : {}), ...(since !== undefined ? { since: Number(since) } : {}), ...(until !== undefined ? { until: Number(until) } : {}) };
}

/** R8a: the most things one row or grid places, or one line along something: one edit's. */
export const SPOTS_MOST = 256;
/**
 * R8a: the spots of a row (`--row n`, along x, or z with `--along z`) or a grid (`--grid CxR`: C along x, R along z),
 * `--gap` metres apart (a grid may give `--gap gx,gz`), centred on `--at` (metres in the parent), in order: the first row's
 * things west to east, then the next row south of it.
 */
export function spotsOf(at, row, grid, gap, along) {
  const how = 'place <kind> --in <id> --at x,y,z --row <n> --gap <m> [--along x|z] | --grid <C>x<R> --gap <m>[,<m>]';
  if (at === undefined || (row === undefined) === (grid === undefined) || gap === undefined) throw usage(how);
  if (along !== undefined && (row === undefined || !['x', 'z'].includes(along))) throw usage(how);
  const whole = (t) => (/^\d+$/.test(String(t)) ? Number(t) : NaN);
  const [cols, rows] = grid !== undefined ? String(grid).split('x').map(whole) : along === 'z' ? [1, whole(row)] : [whole(row), 1];
  const gaps = String(gap).split(',').map(Number), gx = mmOf(gaps[0]), gz = mmOf(gaps[1] ?? gaps[0]);
  if (!(cols >= 1 && rows >= 1) || cols * rows < 2 || gaps.length > 2 || ![gx, gz].every((g) => Number.isFinite(g) && g > 0)) throw usage(how);
  if (cols * rows > SPOTS_MOST) throw usage(`at most ${SPOTS_MOST} things in one row or grid, not ${cols * rows}`);
  const [x, y, z] = placeAt(at).at, out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push([Math.round(x + (c - (cols - 1) / 2) * gx), y, Math.round(z + (r - (rows - 1) / 2) * gz)]);
  return out;
}

/**
 * souls#8066: a batch's place `name` is the op's number, which a later op names it by; an agent new to batches writes
 * the thing's name there ("bench"). A word there is taken as the place's title (unless it has one) and given the next
 * free number, and a later op's `in`, `on`, `node` or `joins` that says the word names that place; a place with no
 * `name` gets the next free number too. A number in a string ("2") is that number.
 */
export function handled(ops) {
  const isOp = (o) => o && typeof o === 'object' && !Array.isArray(o);
  const numberOf = (n) => (Number.isInteger(n) ? n : typeof n === 'string' && /^\d+$/.test(n.trim()) ? Number(n.trim()) : null);
  const taken = new Set(ops.filter((o) => isOp(o) && o.op === 'place').map((o) => numberOf(o.name)).filter((n) => n !== null));
  let next = 1;
  const free = () => { while (taken.has(next)) next++; taken.add(next); return next; };
  const words = new Map();
  const placed = ops.map((o) => {
    if (!isOp(o) || o.op !== 'place') return o;
    const n = numberOf(o.name);
    if (n !== null) return n === o.name ? o : { ...o, name: n };
    if (o.name === undefined) return { ...o, name: free() };
    if (typeof o.name !== 'string' || !o.name.trim() || words.has(o.name.trim())) return o;
    const word = o.name.trim(), handle = free();
    words.set(word, handle);
    return { ...o, name: handle, ...(o.title === undefined && !/[\r\n]/.test(word) ? { title: word } : {}) };
  });
  if (!words.size) return placed;
  const ref = (v) => (typeof v === 'string' && words.has(v.trim()) ? words.get(v.trim()) : v);
  return placed.map((o) => {
    if (!isOp(o)) return o;
    const r = { ...o };
    for (const k of ['in', 'on', 'node']) if (k in r) r[k] = ref(r[k]);
    if (Array.isArray(r.joins)) r.joins = r.joins.map(ref);
    return r;
  });
}

/** The record a batch's `define` carries, written as text or as itself; null when it is none (the world says so). */
const recordIn = (entry) => { if (typeof entry !== 'string') return entry; try { return JSON.parse(entry); } catch { return null; } };

/** `--yaw` of a place as an op has it, thousandths of a degree, read as every turn is (`turnOf`). A batch's own number, which no
 *  answer explains, is radians; more than a turn is refused there, for somebody means degrees. */
const turnGiven = (r) => {
  if (r === undefined) return undefined;
  const t = turnOf(r);
  if (!t) throw usage(`--yaw in radians, or 90deg, not ${r} (--facing <id|n|e|s|w> turns it to a side)`);
  if (t.said && typeof r === 'number') throw usage(`yaw is in radians, and ${r} is more than a turn: a quarter turn is 1.5708, or "yaw": "${r}deg"`);
  return ((t.mdeg % 360_000) + 360_000) % 360_000;
};

/** On a `define`: what was written out of its repeats (soulsimulation/soulsimulation#11652), for the answer. A symbol: it is never sent. */
const WRITTEN = Symbol('written out');
/** A batch's `define` with its record's repeats written out; the operation itself when it has none. */
function definedOut(o) {
  const { record, said } = drawnOut(recordIn(o.entry));
  return said ? { ...o, entry: typeof o.entry === 'string' ? JSON.stringify(record) : record, [WRITTEN]: said } : o;
}

/** The batch a verb's words make. */
export function opsOf(verb, words, { related = false, turned = false } = {}) {
  const args = [...words];
  if (verb === 'batch') {
    let ops;
    try { ops = JSON.parse(args.join(' ')); } catch (e) { const { detail, fix } = notJson('the list', args.join(' '), e); throw Object.assign(usage(`batch takes a JSON list of operations: ${detail}`), { fix }); }
    // A place's or a move's `at` is metres, as every flag is (#4700).
    // Two numbers are x,z, on the ground there, as `--at x,z` is. Its `yaw` is radians, as every `--yaw`; over 360 it is thousandths of a degree, the world's own unit; between
    // the two somebody means degrees, which is refused, as nothing else would turn it as they think.
    const metresAt = (o) => ({ ...o, ...(Array.isArray(o.at) ? o.at.length === 2 && o.at.every(Number.isFinite) ? placeAt(o.at.join(',')) : { at: o.at.map((v) => (Number.isFinite(Number(v)) ? mmOf(v) : v)) } : {}),
      ...(typeof o.yaw === 'string' || (Number.isFinite(o.yaw) && Math.abs(o.yaw) <= 360) ? { yaw: turnGiven(o.yaw) } : {}) });
    if (Array.isArray(ops)) ops = ops.map((o) => (o?.op === 'define' ? definedOut(o) : o));
    return Array.isArray(ops) ? handled(noPaintedWater(ops)).map(titled).map((o) => (o && typeof o === 'object' && !Array.isArray(o) ? metresAt(o) : o)) : ops;
  }
  if (verb === 'place') {
    const on = takeOpt(args, '--on');
    const into = takeOpt(args, '--in') ?? on, at = takeOpt(args, '--at'), slot = takeOpt(args, '--slot');
    const row = takeOpt(args, '--row'), grid = takeOpt(args, '--grid'), gap = takeOpt(args, '--gap'), along = takeOpt(args, '--along');
    const title = takeOpt(args, '--title') ?? takeOpt(args, '--name'), joins = takeOpt(args, '--joins'), aliases = takeAll(args, '--alias'), uses = takeAll(args, '--use'), what = takeOpt(args, '--what'), yaw = turnGiven(takeOpt(args, '--yaw'));
    const fields = statesOf([...takeAll(args, '--field'), ...takeAll(args, '--state')]), stocked = takeStocked(args);
    if (fields[F_SCALE] !== undefined) throw Object.assign(new Error(NO_SIZE), { code: 'set.size' });
    const how = 'place <kind> --at x,z | x,y,z [--in <id>] [--slot n] [--title \'<name>\'] [--alias \'<a>\' ...] [--use \'<use>\' ...] [--what \'<w>\'] [--facing <id|n|e|s|w> | --yaw r] [--state name=v ...] [--stocked [n]]';
    if (!args[0]) throw usage(how);
    // with no parent named, what lies at the point is it: a room, a deck, the open ground (`stands-in.mjs`)
    if (into === undefined && (at === undefined || slot !== undefined)) throw usage(`${slot !== undefined ? '--slot goes with --in <id>: name the thing whose place it is' : `where does ${args[0]} go? --at x,z in metres, --in <id>, or beside, near, on or against a thing (--near <id>)`}. ${how}`);
    noMore(args, 1, '`god place --help` has every form');
    const words = { ...(title !== undefined ? { title } : {}), ...(aliases.length ? { aliases } : {}), ...(uses.length ? { uses } : {}), ...(what !== undefined ? { what } : {}) };
    const one = titled({ op: 'place', kind: args[0], ...(into !== undefined ? { in: node(into) } : {}), ...(yaw !== undefined ? { yaw } : {}), ...(slot !== undefined ? { slot: Number(slot) } : {}), ...(Object.keys(fields).length ? { fields } : {}), ...(stocked !== undefined ? { stocked } : {}), ...words });
    const joined = joins === undefined ? {} : { joins: joins.split(',').filter(Boolean).map(node) };
    if (row === undefined && grid === undefined && gap === undefined && along === undefined) return [{ ...one, ...joined, name: 1, ...(at ? placeAt(at) : {}) }];
    if (joins !== undefined) throw usage('--joins names one part\'s joints: place it alone, not in a row or a grid');
    return spotsOf(at, row, grid, gap, along).map((p, i) => ({ ...one, name: i + 1, at: p, ...(placeAt(at).on_ground ? { on_ground: true } : {}) }));
  }
  if (verb === 'move') {
    const at = takeOpt(args, '--at'), slot = takeOpt(args, '--slot'), into = takeOpt(args, '--in'), yaw = takeOpt(args, '--yaw'), turn = yaw === undefined ? null : turnOf(yaw);
    if (yaw !== undefined && !turn) throw usage(`--yaw r in radians, or 90deg, not ${yaw}`);
    if (turn && (turned || (!at && into === undefined))) throw usage(turned ? '--facing or --yaw, not both' : '--yaw goes with --at or --in, or alone; a relation turns the thing by --facing');
    // the way it faces there, in what it stands in, as a place's
    const faces = turn ? { yaw: ((turn.mdeg % 360_000) + 360_000) % 360_000 } : {};
    if (related) takeOpt(args, '--on');
    noMore(args, 1, 'move <id> --at x,y,z | x,z [--slot n], --facing, --beside or --in; several: move <id> <id> --by dx,dz', '`--facing <id|n|e|s|w>` turns it, as does `move <id> --by dx,dz --yaw r`');
    // souls#6464: into another parent; the client makes it one batch of remove and place (state.mjs reparentOps)
    if (into !== undefined) {
      if (args.length !== 1 || (related && !turned) || (slot !== undefined && (at || !/^\d+$/.test(slot)))) throw usage('move <id> --in <new parent> [--at x,y,z | --slot n] [--facing <id|n|e|s|w>]: no other relation');
      return [{ op: 'move', node: node(args[0]), in: node(into), ...(at ? placeAt(at) : {}), ...(slot !== undefined ? { slot: Number(slot) } : {}), ...faces }];
    }
    if (!args[0] || (!at && !related)) throw usage('move <id> --at x,y,z | x,z [--slot n] (or --beside, --facing, --in)');
    if (!at) return [{ op: 'move', node: node(args[0]), ...(slot !== undefined ? { slot: Number(slot) } : {}) }];
    // soulsimulation/soulsimulation#9581: x,z stands it on the ground there, as a place's does; on a table it stays on it
    return [{ op: 'move', node: node(args[0]), ...placeAt(at), ...faces, ...(slot !== undefined ? { slot: Number(slot) } : {}) }];
  }
  if (verb === 'set') {
    if (args.length !== 3) throw usage('set <id> <field name or number> <value>');
    if (args[1] === '11') throw usage('an outline is no state: reshape <id> --area \'[[x,z],...]\' draws it again, in metres. Nothing was sent');
    return [{ op: 'set', node: node(args[0]), field: /^\d+$/.test(args[1]) ? Number(args[1]) : args[1], value: valueOf(args[2]) }];
  }
  if (verb === 'stock') {
    if (args.length < 1 || args.length > 2 || (args[1] !== undefined && !/^\d+$/.test(args[1]))) throw usage('stock <id> [n]');
    return [{ op: 'stock', node: node(args[0]), ...(args[1] !== undefined ? { count: Number(args[1]) } : {}) }];
  }
  if (verb === 'hours') {
    const closed = args.indexOf('--closed');
    if (closed >= 0) args.splice(closed, 1);
    const open = takeAll(args, '--open');
    if (args.length !== 1 || (closed >= 0) === (open.length > 0)) throw usage('hours <id> --open HH:MM-HH:MM[@days] ... | --closed');
    return [{ op: 'set', node: node(args[0]), field: F_HOURS, value: hoursRows(open) }];
  }
  if (verb === 'about') return aboutOps(args);
  if (verb === 'remove') {
    if (!args[0]) throw usage('remove <id>');
    // several by their ids only: a word that is none is never one more thing to take away
    if (!args.every((w) => /^[0-9a-f]+-\d+$/.test(w))) noMore(args, 1, 'remove <id> [<id> ...] [--owned]; many at once: select <filter> --remove');
    return [...new Set(args)].map((id) => ({ op: 'remove', node: node(id) }));
  }
  if (verb === 'define' || verb === 'define-kit' || verb === 'define-activity') {
    const { entry, said } = definitionOf(verb, args);
    return [{ op: 'define', name: 1, entry, ...(said ? { [WRITTEN]: said } : {}) }];
  }
  throw usage(`check tries place, move, remove, set, define, batch, make, scene and the world's own (land, weather, select, clone ...), and own, access, zone, event, announce, recolor, adopt, import and undo, and changes nothing; it does not try ${verb}`);
}

/** `kinds-own/<name>.json` as the answers of `make` and `adopt` name a record they keep (`saved`): in the home, wherever `define` is typed. */
function keptRecord(name) {
  if (!/^kinds-own\/[^/\\]+\.json$/.test(name) || existsSync(name)) return name;
  const file = join(findHome({ cwd: process.cwd(), env: process.env, homedir: homedir() }), name);
  return existsSync(file) ? file : name;
}

/** Takes the revision (`@1220...`) off the kinds a record's selectors name: the world finds no thing by such a name, and refuses nothing. What was read so, in words, or null. */
function shortKinds(record) {
  const read = new Set();
  const walk = (v) => {
    if (!v || typeof v !== 'object') return;
    const short = (k) => { if (typeof k !== 'string' || !k.includes('@')) return k; const name = k.split('@')[0]; read.add(name); return name; };
    if (v.select?.kind !== undefined) v.select.kind = Array.isArray(v.select.kind) ? v.select.kind.map(short) : short(v.select.kind);
    for (const x of Object.values(v)) walk(x);
  };
  walk(record?.forms);
  return read.size ? `select.kind read as ${[...read].join(', ')}, without the part after @: that is how the world knows a kind there` : null;
}
/** #3697: the record a define or define-kit sends, read from its file, what a kit did not carry, and what was written out (`said`). */
export function definitionOf(verb, words) {
  const args = [...words];
  const ns = takeOpt(args, '--ns');
  args[0] &&= keptRecord(args[0]);
  const how = verb === 'define-activity' ? 'define-activity <activity.json> [--ns <namespace>]'
    : `${verb} <${verb === 'define' ? 'record' : 'kit'}.json> [${verb === 'define' ? '--tops' : '--ns <namespace>'}] [--place (--at x,z [--yaw 90deg] | --near <id>) [--facing <id|n|e|s|w>] [--title '<name>'] | --instead <id>]; a title later: about <id> --title`;
  noMore(args, 1, how, verb === 'define-activity' ? undefined : '--facing <id|n|e|s|w> beside --place turns it, or --yaw 90deg beside --at');
  if (args.length !== 1) throw usage(how);
  let text;
  if (/^\s*\{/.test(args[0])) text = args[0]; // the record itself, as `batch` takes its list
  else try { text = readFileSync(args[0], 'utf8'); } catch (e) { throw Object.assign(new Error(unreadWords(args[0], e)), { code: 'file-unreadable' }); }
  let json;
  const whole = text;
  text = withoutNotes(text); // #11484: its `//` lines
  try { json = JSON.parse(text); } catch (e) { const { detail, fix } = notJson(args[0], whole, e); throw Object.assign(new Error(detail), { code: verb === 'define' ? 'kind.invalid' : 'kit.invalid', fix }); }
  if (verb === 'define') { const short = shortKinds(json), { record, said } = drawnOut(json), told = [short, said].filter(Boolean).join('; '); return told ? { entry: JSON.stringify(record), said: told } : { entry: text }; }
  if (verb === 'define-activity') { const { record, said } = drawnOut(activityRecord(text, args[0], ns)); return { entry: JSON.stringify(record), ...(said ? { said } : {}) }; }
  const { entry, not_carried, size_m, notes, said, building } = kitEntry(json, ns ? { ns } : {});
  return { entry: JSON.stringify(entry), size_m, ...(building ? { building } : {}), ...(notes.length ? { notes } : {}), ...(not_carried.length ? { not_carried } : {}), ...(said ? { said } : {}) };
}

/** souls#7307: the record a short activity file is written out as (tools/entry/activity.mjs), in namespace `ns` when
 *  given; its own errors and the record's, each by path, refused as activity.invalid. */
export function activityRecord(text, file, ns) {
  const { entry: short, errors } = parseEntry(text);
  const refuse = (errs) => Object.assign(new Error(`${file}: ${errs.map((e) => `${e.path || '(top)'}: ${e.reason}`).join('; ')}`), { code: 'activity.invalid', errors: errs });
  if (!short || errors.length) throw refuse(errors);
  if (ns !== undefined) short.kind = `${ns}:${String(short.kind).split(':').pop()}`;
  const own = shortErrors(short);
  if (own.length) throw refuse(own);
  const name = basename(file);
  const record = expand(short, /^[a-z0-9_-]+\.json$/.test(name) ? { from: `content/activities/${name}` } : {});
  const wrong = validateEntry(record);
  if (wrong.length) throw refuse(wrong.map((e) => ({ path: `record: ${e.path}`, reason: e.reason })));
  return record;
}

// ---------------------------------------------------------------- souls#6468: an uploaded model's tops as floors
const UPLOADED = /^upload:(1220[0-9a-f]{64})$/;
const refused = (code, detail) => Object.assign(new Error(detail), { code });
/** Where `upload` keeps a model's answer in the god's home, by its hash. */
export const keptUpload = (home, hash) => join(home, 'uploads', `${hash}.json`);
/** Keeps an upload's answer in the home when it carries a model's tops; what to say about it, or null. */
export function keepUpload(home, answer) {
  if (answer?.ok === false || !UPLOADED.test(`upload:${answer?.hash}`) || answer.tops === undefined) return null;
  mkdirSync(join(home, 'uploads'), { recursive: true });
  const { ok: _, url: __, ...kept } = answer;
  writeFileSync(keptUpload(home, answer.hash), JSON.stringify(kept) + '\n');
  return { kept: `uploads/${answer.hash}.json`, then: `define <record.json> --tops writes these floors into a record whose looks.model is "upload:${answer.hash}"` };
}

/**
 * `record` with its model's measured tops (`answer`: upload's answer, or its `tops`) as `geometry.floors` rows, pure:
 * `{ record, written, too_high }`. Tops a body steps onto (`STEP_UP_MM`) are written; higher ones only when the
 * record declares a way up (`geometry.stairs` or `geometry.ladders`; a ramp is a stair row), else each is listed back
 * as `walk.top-too-high` with its height and spot (metres in the model's frame). Rows the record has are kept and not
 * written twice. Refused, by name: `define.no-solids` (a floor is stood on only with the record's own walk boxes),
 * `define.no-tops` (no kept answer, or a record whose look is not an upload), and the measuring's own refusal.
 */
export function withTops(record, answer) {
  const g = record?.geometry ?? {};
  if (!Array.isArray(g.solids_mm) || g.solids_mm.length === 0) throw refused('define.no-solids', 'the record has no geometry.solids_mm: a model\'s floors are stood on only with its own walk boxes, so add them');
  if (!UPLOADED.test(String(record?.looks?.model ?? ''))) throw refused('define.no-tops', 'define --tops reads the tops of the record\'s own uploaded model: its looks.model is "upload:<hash>"');
  const tops = answer?.tops ?? answer;
  if (!tops) throw refused('define.no-tops', `no upload of ${record.looks.model.slice(7, 19)}… is kept in this home: upload it again from here`);
  if (tops.refused) throw refused(tops.refused, `the model's tops were not measured: ${tops.detail ?? tops.refused}`);
  const all = [...(tops.floors ?? []), ...(tops.higher ?? [])], low = all.filter((r) => r.top_mm <= STEP_UP_MM), higher = all.filter((r) => !(r.top_mm <= STEP_UP_MM));
  const up = [g.stairs, g.ladders].some((r) => Array.isArray(r) && r.length > 0);
  const own = Array.isArray(g.floors) ? g.floors : [];
  const key = (r) => JSON.stringify([r.top_mm, r.size_mm, r.at_mm ?? [0, 0]]);
  const had = new Set(own.map(key));
  const add = [...low, ...(up ? higher : [])].filter((r) => !had.has(key(r)));
  const m = (v) => v / 1000;
  return {
    record: add.length ? { ...record, geometry: { ...g, floors: [...own, ...add] } } : record,
    written: add.length,
    too_high: up ? [] : higher.map((r) => ({ code: 'walk.top-too-high', top: m(r.top_mm), at: (r.at_mm ?? [0, 0]).map(m), size: r.size_mm.map(m) })),
  };
}

/** A define op's record with its model's tops written in from the answer kept in `home` (withTops); what to say. */
export function withKeptTops(op, home) {
  const record = JSON.parse(op.entry), hash = UPLOADED.exec(String(record?.looks?.model ?? ''))?.[1];
  let answer = null;
  if (hash) try { answer = JSON.parse(readFileSync(keptUpload(home, hash), 'utf8')); } catch { /* none kept here */ }
  const t = withTops(record, answer);
  // a model whose deck leans has no level top: said, or `floors_written: 0` reads as if there were nothing to do (#11722)
  const measured = answer?.tops ?? answer, none = ![measured?.floors, measured?.higher].some((r) => r?.length);
  const say = { floors_written: t.written, ...(none ? { tops: `no level top was found in the model, and a leaning one is no floor: ${commandPrefix()} god help ways writes one by hand` } : {}), ...(t.too_high.length ? { not_written: t.too_high, fix: `a top more than ${STEP_UP_MM / 1000} m up is reached only by a stair, a ramp or a ladder: declare one in geometry.stairs or geometry.ladders to have it written` } : {}) };
  return { op: { ...op, entry: JSON.stringify(t.record) }, say };
}

/** A calendar entry's kind and its fields (start, end in world µs; words): `content/kinds/calendar/entry.json`. */
export const ENTRY = { kind: 'eden:calendar_entry', start: 28, end: 29, words: 30 };
const MINUTE_US = 60_000_000;

/** The batch that posts one event: a calendar entry placed in `into`, from `start` for `minutes`, with its words;
 *  with `place`, linked `place` to that thing (souls#7911: what is held there ends when its time does). */
export function eventOps({ into, words, start, minutes = 60, at, place }) {
  const ns = ENTRY.kind.split(':')[0];
  return [{ op: 'place', name: 1, kind: ENTRY.kind, in: node(into), ...(at ? { at } : {}),
    fields: { [ENTRY.start]: start, [ENTRY.end]: start + minutes * MINUTE_US, [ENTRY.words]: { words } } },
  ...(place ? [{ op: 'link', name: 2, type: `${ns}:place`, ends: [1, node(place)], owner: 0, bare: true }] : [])];
}

/**
 * souls#7997: a notice for a place with no `--at` stands beside that place, at the nearest free spot `--near` finds
 * (clear of every thing's footprint), never at the parent's origin, where it stood across a floor's exits or through a
 * table. With `--at`, or no place, the spot is as given.
 *
 * #8306: it is the link that ties the event to its place, so a place ringed by other things (a dance floor in a full
 * hall) still takes one: the search goes out to EVENT_NEAR_M, the nearest free spot first. The notice is a solid board
 * a Soul can trip on, so it stands on free ground, never on the thing itself (souls#7973: one on a dance floor stood
 * across every way off it). The answer's `chose` says how far from the thing it stands (`from`: edge to edge).
 */
export const EVENT_NEAR_M = 10;

/**
 * soulsimulation/soulsimulation#8543: `event <thing> ...` with no `--place` for a thing a Soul joins (its kind has a
 * place for a body, in `describe`'s copy) is that thing's event: linked `place` to it and standing beside it, as
 * `--place <thing>` makes it. Without the link the world never ends what is held there, though the calendar was read as
 * if it did. Any other first id (a room, the ground, a thing nobody joins) keeps the entry in it, unlinked.
 */
export function eventAtThing(e, { nodes = [], kinds = {}, entries = {} } = {}) {
  if (e.place !== undefined) return e;
  const n = nodes.find((x) => String(x.id) === String(e.into));
  if (!n) return e;
  const plain = String(n.kind).split('@')[0], forBody = (s) => !Array.isArray(s) && (s?.admits === 'body' || !!s?.posture);
  // the pinned kind's slots (describe's), else the world's entry for it the home keeps: a place for a body, or roles (`now`
  // is no role: whose turn it is and the like)
  const pin = Object.entries(kinds).find(([k]) => k === n.kind || k.split('@')[0] === plain)?.[1], entry = entries[plain];
  const joins = [pin, entry].some((k) => Object.values(k?.slots ?? {}).some(forBody)) || Object.keys(entry?.roles ?? {}).some((k) => k !== 'now');
  return joins ? { ...e, place: String(e.into) } : e;
}
export const eventRelation = ({ place, at }) => (place !== undefined && !at ? { near: place, dist: EVENT_NEAR_M, from: true } : null);

/** souls#6483: the most parts one programme file holds. */
export const PROGRAMME_PARTS_MOST = 12;

/**
 * souls#6483: a programme file (`{"title", "parts": [{"title", "place", "in_min", "for_min"}]}`): a title, and each
 * part's title, its place (a thing's id or name) and when, in real minutes from when it is posted.
 */
export function programmeOf(json) {
  const how = 'a programme file is {"title", "parts": [{"title", "place": "<thing id or name>", "in_min", "for_min"}]}';
  const line = (t) => typeof t === 'string' && t.trim() && t.length <= 200;
  if (!json || typeof json !== 'object' || !line(json.title) || !Array.isArray(json.parts) || !json.parts.length) throw usage(how);
  if (json.parts.length > PROGRAMME_PARTS_MOST) throw usage(`a programme has at most ${PROGRAMME_PARTS_MOST} parts`);
  const parts = json.parts.map((p, i) => {
    if (!p || !line(p.title) || !line(p.place)) throw usage(`part ${i + 1}: ${how}`);
    if (!Number.isInteger(p.in_min) || p.in_min < 0 || p.in_min > 7 * 24 * 60) throw usage(`part ${i + 1}: in_min is whole minutes from now, 0 to a week`);
    if (!Number.isInteger(p.for_min) || p.for_min < 1 || p.for_min > 7 * 24 * 60) throw usage(`part ${i + 1}: for_min is whole minutes, 1 to a week`);
    return { title: p.title.trim(), place: p.place.trim(), in: p.in_min, for: p.for_min };
  });
  return { title: json.title.trim(), parts };
}

/**
 * souls#6483: each part's place as a node of the copy (`describe`'s nodes): its id, else the one thing whose own name
 * it is (case aside). One unknown or ambiguous place refuses the whole programme. → { ok, places: [id] } or a refusal.
 */
export function programmePlaces(parts, nodes) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const places = [];
  for (const p of parts) {
    if (byId.has(p.place)) { places.push(p.place); continue; }
    const named = nodes.filter((n) => typeof n.name === 'string' && answersTo(n, p.place));
    if (named.length !== 1) {
      return { ok: false, code: named.length ? 'programme.place-ambiguous' : 'programme.unknown-place',
        detail: `${p.place} (${p.title}) ${named.length ? `names ${named.length} things: give an id` : 'is no id or name in this copy: describe lists them'}; nothing was posted`,
        ...(named.length ? { choices: named.map((n) => n.id) } : {}) };
    }
    places.push(named[0].id);
  }
  return { ok: true, places };
}

/**
 * souls#6483: the one batch that posts a programme: its own calendar item (from its first part's start to its last
 * part's end), and one item for each part, linked `part_of` the programme's and `place` to the thing where it is. All
 * are placed in `into` (the open ground unless given). `at`: each part's [start, end] in world µs.
 */
export function programmeOps({ title, parts, places, at, into }) {
  const ns = ENTRY.kind.split(':')[0], start = Math.min(...at.map((a) => a[0])), end = Math.max(...at.map((a) => a[1]));
  const item = (name, s, e, words) => ({ op: 'place', name, kind: ENTRY.kind, in: node(into), fields: { [ENTRY.start]: s, [ENTRY.end]: e, [ENTRY.words]: { words } } });
  const ops = [item(1, start, end, title)], links = [];
  let n = parts.length + 1;
  parts.forEach((p, i) => {
    ops.push(item(i + 2, at[i][0], at[i][1], p.title));
    links.push({ op: 'link', name: ++n, type: `${ns}:part_of`, ends: [i + 2, 1], owner: 0, bare: true });
    links.push({ op: 'link', name: ++n, type: `${ns}:place`, ends: [i + 2, node(places[i])], owner: 0, bare: true });
  });
  return [...ops, ...links];
}

/**
 * A programme's items each stand beside a place, as one event's notice does (souls#7997, `eventRelation`): each part's
 * beside its own place, the programme's own beside its first part's. Placed all at the open ground's origin, they
 * stood through each other, and the world refuses that (`edit.overlaps-thing`). Each spot chosen is taken before the
 * next is, so two items beside one place stand apart. `world`: the copy's `describe`, its `space` and the home's
 * entries, as `resolve` takes them.
 */
export function programmeNear(ops, places, world) {
  const space = [...world.space];
  return ops.map((o, i) => {
    if (o.op !== 'place') return o;
    // soulsimulation#8526: clear of where Souls stand to use what is there (`relationSpots`); none clear refuses the post
    let placed;
    try { placed = resolve({ op: 'edit', ops: [o] }, { near: o.name === 1 ? places[0] : places[o.name - 2], dist: EVENT_NEAR_M }, { ...world, space }).ops[0]; } catch (e) {
      e.message = `${o.fields?.[ENTRY.words]?.words ?? `item ${o.name}`}: ${e.message}${e.code === 'place.blocks-stand' ? '' : '; nothing was posted'}`;
      throw e;
    }
    const { name: _, ...got } = placed;
    // taken: its footprint from its entry's bounds, the longer side both ways (it may be turned), else half a metre; as
    // a thing of its own, since the plan leaves notices out (space.mjs NOT_THINGS) and the world does not
    const b = world.entries?.[o.kind]?.geometry?.bounds_mm, r = Array.isArray(b) ? Math.ceil(Math.max(b[0], b[2]) / 2) : 500;
    space.push({ id: `programme-${i}`, parent: String(got.in), kind: 'programme:taken', pos: got.at.map((c) => c * 1000), solids: [[0, 0, r, r, 0]] });
    return { ...got, name: o.name };
  });
}

/** `event`'s words: where, what, when (HH:MM, or world µs as `<n>us`), how long and the spot. */
export function eventOf(words) {
  const args = [...words];
  const programme = takeOpt(args, '--programme');
  if (programme !== undefined) {
    const into = takeOpt(args, '--into');
    if (args.length || !programme) throw usage('event --programme <file.json> [--into <room or ground id>]');
    let json;
    try { json = JSON.parse(readFileSync(programme, 'utf8')); } catch (e) { throw Object.assign(new Error(e.code ? unreadWords(programme, e) : `${programme}: not JSON`), { code: 'file-unreadable' }); }
    return { programme: programmeOf(json), ...(into ? { into } : {}) };
  }
  const named = args.includes('--place');
  const when = takeOpt(args, '--when'), long = takeOpt(args, '--for'), at = takeOpt(args, '--at'), place = takeOpt(args, '--place');
  const how = "event <room or ground id> '<words>' --when HH:MM|<world µs>us [--for <minutes>] [--at x,y,z] [--place <thing id>]";
  if (named && (!place || place.startsWith('--'))) throw usage(how);
  if (args.length !== 2 || !args[1].trim() || !when) throw usage(how);
  const minutes = minutesOf(long);
  const us = /^(\d+)us$/.exec(when), hm = /^([01]\d|2[0-3]):[0-5]\d$/.test(when);
  if (!us && !hm) throw usage(how);
  return { into: args[0], words: args[1].trim(), ...(us ? { start: Number(us[1]) } : { when }), minutes, ...(at ? { at: xyz(at) } : {}), ...(place ? { place } : {}) };
}

/** `--for <minutes>`: whole minutes, 1 to a week; 60 when not given. */
const minutesOf = (long) => {
  const minutes = long === undefined ? 60 : Number(long);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 7 * 24 * 60) throw usage('--for is whole minutes, 1 to a week');
  return minutes;
};

/** souls#6475: `place ... --announce '<words>' [--for <minutes>]` (and batch's): the words and how long, taken out of `args`. */
export function announceOf(args) {
  const words = takeOpt(args, '--announce'), long = takeOpt(args, '--for');
  if (words === undefined) { if (long !== undefined) throw usage('--for <minutes> goes with --announce \'<words>\''); return null; }
  if (!String(words).trim() || String(words).startsWith('--')) throw usage("--announce '<words>': quote the words as one argument");
  return { words: String(words).trim(), minutes: minutesOf(long) };
}

/** souls#6475: `announce <id> '<words>' [--for <minutes>]`: a notice at a thing already there. */
export function announceVerbOf(words) {
  const args = [...words], long = takeOpt(args, '--for');
  if (args.length !== 2 || !args[1].trim()) throw usage("announce <id> '<words>' [--for <minutes>]");
  return { node: args[0], words: args[1].trim(), minutes: minutesOf(long) };
}

/**
 * souls#6475: the batch with a notice at its first placed thing appended: a calendar entry in that thing's parent at its
 * spot (`noticeBeside` then finds the free one next to it), from `start` (world µs) for `minutes`, under
 * the next free name, linked `place` to the thing (#8543). The place must have a spot (`--at`, or a relation that chose one).
 */
export function withAnnounce(ops, { words, minutes, start }) {
  const thing = Array.isArray(ops) ? ops.find((o) => o?.op === 'place') : undefined;
  if (!thing) throw usage('--announce goes with a place: it puts the notice at the placed thing');
  if (!Array.isArray(thing.at)) throw usage('--announce puts the notice at the thing\'s spot: give it --at x,y,z (or --beside, --near, ...)');
  const name = Math.max(0, ...ops.map((o) => (Number.isInteger(o?.name) ? o.name : 0))) + 1;
  // #8543: tied to the thing (its place link), as an event at it is: the calendar names a notice's place by that link
  const tie = Number.isInteger(thing.name) ? [{ op: 'link', name: name + 1, type: `${ENTRY.kind.split(':')[0]}:place`, ends: [name, thing.name], owner: 0, bare: true }] : [];
  // a thing with no parent named: its notice stands in what lies there too
  const beside = ({ in: into, ...o }) => (thing.in === undefined ? o : { ...o, in: into });
  return [...ops, ...eventOps({ into: thing.in, words, start, minutes, at: thing.at }).map((o) => ({ ...beside(o), ...(thing.on_ground ? { on_ground: thing.on_ground } : {}), name })), ...tie];
}

/** What stands in others and has no foot of its own to put a notice beside: a cup is announced beside its table. */
const FLOORS = /:(place|world|ground|floor|room)$/;
/**
 * `withAnnounce`'s batch with its notice beside the placed thing, at the nearest free spot, as `announce <id>` puts one
 * (souls#7997): a notice is a solid board, and at the thing's own spot the world refuses both, whatever spot one asks for
 * (`edit.overlaps-thing`). What the batch places is not in the copy yet, so its footprints are laid on its plan first.
 * `world`: the copy's `describe`, its `space` and the kinds' entries, as `resolve` takes them.
 */
export function noticeBeside(ops, world) {
  const k = ops.findLastIndex((o) => o.op === 'place' && o.kind === ENTRY.kind), thing = ops.find((o) => o.op === 'place');
  if (k < 0 || thing === ops[k]) return ops;
  const ground = world.nodes.find((n) => /:ground$/.test(String(n.kind).split('@')[0]))?.id ?? null, of = (n) => `placed-${n}`;
  const space = [...world.space], nodes = [...world.nodes], named = new Set();
  ops.forEach((o, i) => {
    if (o.op !== 'place' || i === k || !Array.isArray(o.at)) return;
    const parent = o.in === undefined ? ground : named.has(o.in) ? of(o.in) : String(o.in), id = of(o.name ?? `at ${i}`), half = ((o.yaw ?? 0) * Math.PI) / 360_000;
    const b = world.entries?.[String(o.kind).split('@')[0]]?.geometry?.bounds_mm, plan = Array.isArray(b) ? [Math.ceil(b[0] / 2), Math.ceil(b[2] / 2)] : [500, 500];
    named.add(o.name);
    nodes.push({ id, kind: String(o.kind), parent, at: o.at });
    space.push({ id, kind: String(o.kind), parent, pos: o.at.map((c) => c * 1000), rot: [Math.cos(half), 0, Math.sin(half), 0].map((c) => Math.round(c * 2 ** 30)), solids: [[0, 0, ...plan, 0]] });
  });
  const by = new Map(nodes.map((n) => [String(n.id), n]));
  let near = by.get(of(thing.name ?? `at ${ops.indexOf(thing)}`));
  while (by.get(String(near?.parent)) && !FLOORS.test(String(by.get(String(near.parent)).kind).split('@')[0])) near = by.get(String(near.parent));
  const { name, in: into, on_ground, ...notice } = ops[k];
  let got;
  try { got = resolve({ op: 'edit', ops: [notice] }, { near: near.id, dist: EVENT_NEAR_M }, { ...world, nodes, space }).ops[0]; } catch (e) {
    e.message = `the notice: ${e.message}; nothing was placed`;
    throw e;
  }
  // a spot with no parent named stands in what lies there, as the thing itself does
  const { in: found, on_ground: grounded, name: _, ...put } = got, free = thing.in === undefined && String(found) === String(ground);
  return ops.with(k, { ...put, name, ...(free ? {} : { in: found }), ...(grounded ? { on_ground: grounded } : {}) });
}

/** souls#6475: the notice at a thing in `nodes` (describe's, mm): in its parent at its spot, or at its nearest holder's with one. */
export function announceAt(id, nodes) {
  const by = new Map(nodes.map((n) => [String(n.id), n]));
  let n = by.get(String(id));
  if (!n) throw Object.assign(new Error(`${id} is not a thing in the copy; describe lists them`), { code: 'edit.node-missing' });
  while (n && !Array.isArray(n.at)) n = by.get(String(n.parent));
  if (!n?.parent) throw Object.assign(new Error(`${id} has no spot in a parent to put a notice at`), { code: 'announce.no-spot' });
  return { into: n.parent, at: n.at };
}

/**
 * The batch with each place's `joins` (place --joins, a batch op's "joins") as its joints (racks, lane C): one bare link
 * from the placed part to each part named, of the joint type its kind declares (the entry's link, named
 * `<namespace>:<link>` as the world names it), as a Soul's `part put --joins` makes them. `entries` are the home's kind
 * entries by plain name. Places without `joins` are left for the world, which joins a part placed into a bay's slot
 * as a Soul's put into it does.
 */
export function withJoins(ops, kinds) {
  if (!Array.isArray(ops) || !ops.some((o) => o?.op === 'place' && o.joins !== undefined)) return ops;
  const entries = typeof kinds === 'function' ? kinds() : kinds;
  let next = Math.max(0, ...ops.map((o) => (Number.isInteger(o?.name) ? o.name : 0)));
  const out = [], links = [];
  for (const o of ops) {
    if (o?.op !== 'place' || o.joins === undefined) { out.push(o); continue; }
    const { joins, ...place } = o;
    const plain = String(o.kind).replace(/@.*$/, '');
    const declared = Object.keys(entries?.[plain]?.links ?? {})[0];
    if (!Array.isArray(joins) || !joins.length) throw usage('joins: a list of the parts it joins (ids, or earlier names in the batch)');
    if (!Number.isInteger(o.name)) throw usage('a place with joins has a "name" number, its joints\' first end');
    if (!declared) throw Object.assign(new Error(`${plain} declares no joint: its joins cannot be named`), { code: 'joint-undeclared' });
    const type = `${plain.split(':')[0]}:${declared}`;
    out.push(place);
    for (const j of joins) links.push({ op: 'link', name: ++next, type, ends: [o.name, j], owner: 0, bare: true });
  }
  return [...out, ...links];
}

/** A node's title, aliases, description and uses (`brief/copy.mjs` F_TITLE, F_ALIASES, F_WHAT, F_USES): the words, or
 *  false to clear. */
export const ABOUT = { title: 4, aliases: 101, what: 106, uses: 109 };
const ALIASES_MOST = 64, WHAT_MOST = 2000;

/** A place op's `title`, the name Souls see the thing by ("rack frame 1": one line of words, spaces and all), its
 *  `aliases` and its `uses`, as its fields 4, 101 and 109 in words, as `about` sets them after. A field's plain string
 *  is a name (`namespace:name`), not words. */
export function titled(op) {
  if (!op || typeof op !== 'object' || op.op !== 'place' || (op.title === undefined && op.aliases === undefined && op.uses === undefined && op.what === undefined)) return op;
  const { title, aliases, uses, what, ...rest } = op;
  const line = (t) => typeof t === 'string' && !!t.trim() && !/[\r\n]/.test(t);
  if (title !== undefined && !line(title)) throw usage('a title is one line of words');
  if (aliases !== undefined && !(Array.isArray(aliases) && aliases.length <= ALIASES_MOST && aliases.every(line))) throw usage(`aliases are 1 to ${ALIASES_MOST} lines of words`);
  const badUses = uses === undefined ? null : usesRefusal(uses);
  if (badUses) throw usage(badUses);
  if (what !== undefined && !(typeof what === 'string' && what.trim() && Buffer.byteLength(what.trim()) <= WHAT_MOST)) throw usage(`a description is words, up to ${WHAT_MOST} bytes`);
  return {
    ...rest,
    fields: {
      ...(rest.fields ?? {}),
      ...(title !== undefined ? { [ABOUT.title]: { words: title.trim() } } : {}),
      ...(aliases?.length ? { [ABOUT.aliases]: { words: [...new Set(aliases.map((a) => a.trim()))].join('\n') } } : {}),
      ...(uses?.length ? { [ABOUT.uses]: { words: usesWords(uses) } } : {}),
      ...(what !== undefined ? { [ABOUT.what]: { words: what.trim() } } : {}),
    },
  };
}

/** `about`'s batch: today's `about <ref> --set JSON | --clear`, or its `--title`, `--alias`, `--use` and `--what` parts. */
export function aboutOps(words) {
  const args = [...words];
  const how = 'about <id> [--title \'<t>\'] [--alias \'<a>\' ...] [--use \'<use>\' ...] [--what \'<w>\'] | --set \'{"title":"..","aliases":[".."],"uses":[".."],"what":".."}\' | --clear';
  const clear = args.indexOf('--clear');
  if (clear >= 0) args.splice(clear, 1);
  const set = takeOpt(args, '--set'), title = takeOpt(args, '--title'), alias = takeAll(args, '--alias'), use = takeAll(args, '--use'), what = takeOpt(args, '--what', { empty: true });
  if (args.length !== 1 || [clear >= 0, set !== undefined, title !== undefined || alias.length > 0 || use.length > 0 || what !== undefined].filter(Boolean).length !== 1) throw usage(how);
  const id = node(args[0]);
  const setTo = (field, value) => ({ op: 'set', node: id, field, value });
  if (clear >= 0) return [setTo(ABOUT.title, false), setTo(ABOUT.aliases, false), setTo(ABOUT.what, false), setTo(ABOUT.uses, false)];
  let about = { title, aliases: alias.length ? alias : undefined, uses: use.length ? use : undefined, what };
  if (set !== undefined) {
    try { about = JSON.parse(set); } catch { throw usage('--set takes a JSON object'); }
    if (!about || typeof about !== 'object' || Array.isArray(about) || Object.keys(about).some((k) => !(k in ABOUT))) throw usage('--set takes {"title": "..", "aliases": [".."], "uses": [".."], "what": ".."}');
  }
  const line = (t) => (typeof t === 'string' && t.trim() && !/[\r\n]/.test(t) ? t.trim() : null);
  const ops = [];
  if (about.title !== undefined) {
    if (!line(about.title)) throw usage('a title is one line of words');
    ops.push(setTo(ABOUT.title, { words: line(about.title) }));
  }
  if (about.aliases !== undefined) {
    const list = Array.isArray(about.aliases) ? about.aliases.map(line) : [null];
    if (list.some((a) => a === null) || list.length > ALIASES_MOST) throw usage(`aliases are 1 to ${ALIASES_MOST} lines of words`);
    ops.push(setTo(ABOUT.aliases, list.length ? { words: [...new Set(list)].join('\n') } : false));
  }
  if (about.what !== undefined) {
    // A description: one paragraph of words, up to 2,000 bytes; empty (or null in --set) clears it
    const w = typeof about.what === 'string' ? about.what.trim() : about.what === null ? '' : null;
    if (w === null || Buffer.byteLength(w) > WHAT_MOST) throw usage(`a description is words, up to ${WHAT_MOST} bytes`);
    ops.push(setTo(ABOUT.what, w ? { words: w } : false));
  }
  if (about.uses !== undefined) {
    // What one goes to it to do, one a line, verb first; an empty list (or null in --set) clears them
    const list = about.uses === null ? [] : about.uses, bad = usesRefusal(list);
    if (bad) throw usage(bad);
    ops.push(setTo(ABOUT.uses, list.length ? { words: usesWords(list) } : false));
  }
  if (!ops.length) throw usage(how);
  return ops;
}

/** A world verb's words as the daemon reads them: `{ verb, ...flags }`, numbers as given. */
export function worldVerbOf(verb, words) {
  if (PLACE_VERBS.includes(verb)) return placeVerbOf(verb, words);
  if (PART_VERBS.includes(verb)) return partVerbOf(verb, words);
  const args = [...words], out = { verb };
  const flags = {
    weather: ['kind', 'clouds', 'rain', 'snow', 'wind', 'fog', 'minutes', 'until', 'at'], sky: ['palette', ...SKY_FLAGS], ground: ['palette', 'area', ...GROUND_FLAGS], strike: ['at'], time: ['speed'],
    land: ['at', 'radius', 'amount', 'level', 'height', 'peak', 'path', 'area', 'rect', 'circle', 'edge', 'step', 'depth', 'width', 'side', 'face', 'steps', 'by', 'toward', 'metres', 'bounds', 'title', 'size', 'near', 'in'],
    expand: [], furnish: ['style'],
    place: ['path', 'width', 'area', 'rect', 'circle', 'in', 'size', 'at'],
    move: ['by', 'yaw', 'turn'],
    clone: ['at', 'count', 'step', 'yaw'],
    select: ['kind', 'name', 'in', 'area', 'near', 'radius', 'ids', 'not', 'by', 'yaw', 'between', 'gap', 'face', 'turn', 'shift', 'size', 'colors', 'shade', 'seed', 'expect'],
    arrival: [],
  }[verb];
  if (['sky', 'ground', 'weather'].includes(verb)) { const k = args.indexOf('--clear'); if (k >= 0) { args.splice(k, 1); out.clear = true; } }
  if (verb === 'land') for (const f of ['flood', 'exact']) { const k = args.indexOf(`--${f}`); if (k >= 0) { args.splice(k, 1); out[f] = true; } }
  if (verb === 'select') {
    for (const [flag, key] of [['--remove', 'remove'], ['--keep-title', 'keepTitle'], ['--drop-contents', 'dropContents'], ['--line-up', 'lineUp'], ['--spread', 'spread'], ['--owned', 'owned']]) { const k = args.indexOf(flag); if (k >= 0) { args.splice(k, 1); out[key] = true; } }
    // souls#8147: one instruction replaces, sets or recolours everything it selects, as one edit
    for (const f of ['replace', 'recolor']) { const v = takeOpt(args, `--${f}`); if (v !== undefined) out[f] = v; }
    const sets = takeAll(args, '--set');
    if (sets.length) out.set = statesOf(sets);
    const part = takeOpt(args, '--part');
    if (part !== undefined) {
      if ((out.recolor === undefined && !args.includes('--colors')) || !/^[a-z][a-z0-9_-]{0,63}$/.test(String(part).toLowerCase())) throw usage("select ... --recolor '#rrggbb' (or --colors '#..,#..') --part <part>: a part is a name (letters, digits, _ and -)");
      out.part = `part:${String(part).toLowerCase()}`;
    }
    if (out.keepTitle && out.replace === undefined) throw usage('--keep-title goes with --replace <kind>');
    if (out.dropContents && out.replace === undefined) throw usage('--drop-contents goes with --replace <kind>');
  }
  for (const f of flags) { const v = takeOpt(args, `--${f}`); if (v !== undefined) out[f] = v; }
  const bad = verb === 'select' ? selectRefusal(out) ?? arrangeRefusal(out) ?? varyRefusal(out) : null;
  if (bad) throw usage(bad);
  // a flag left over is no word: `move a --by 1,0 --turn 2` took `--turn` and `2` for things to move
  const later = { time: ['--pause', '--resume'], arrival: ['--clear'], place: ['--field', '--title', '--name', '--alias', '--use', '--what'] }[verb] ?? [];
  noMore(args.filter((w) => !later.includes(w)), Infinity, `${verb} takes ${[...flags.map((f) => `--${f}`), ...later].join(' ') || 'no flag'}`.slice(0, 100));
  if (verb === 'strike' && out.at === undefined && args[0] !== undefined) out.at = args.shift();
  if (verb === 'time') {
    for (const f of ['--pause', '--resume']) { const k = args.indexOf(f); if (k >= 0) { args.splice(k, 1); out.pause = true; } }
    // `2:30 pm` is two words
    if (args.length > 1 && hourOf(args.join(' '))) out.hour = args.splice(0).join(' ');
    else if (args[0] !== undefined) out.hour = args.shift();
  }
  // a kind or a palette needs no flag: `weather rain`, `ground sand`
  const own = { weather: 'kind', sky: 'palette', ground: 'palette' }[verb];
  if (own && out[own] === undefined && out.sun === undefined && args.length === 1) out[own] = args.shift();
  if (verb === 'arrival') {
    const k = args.indexOf('--clear');
    if (k >= 0) { args.splice(k, 1); out.clear = true; } else if (args.length === 1) out.place = args.shift();
    if (args.length) throw usage('arrival <place id> | --clear');
  }
  if (verb === 'furnish') {
    if (args[0] === undefined) throw usage('furnish <building or room id> [--style s]');
    out.ref = args.shift();
  }
  if (verb === 'expand') {
    if (args[0] === undefined) throw usage('expand <metres>: the side of the centred square the world grows to');
    out.extent = args.shift();
  }
  if (verb === 'place') {
    const fields = Object.fromEntries(takeAll(args, '--field').map((f) => {
      const k = f.indexOf('='); // a value may hold one itself
      if (k < 1) throw usage(`--field <n>=<value>, not ${f}: nothing was sent`);
      return [f.slice(0, k), valueOf(f.slice(k + 1))];
    }));
    const title = takeOpt(args, '--title') ?? takeOpt(args, '--name'), aliases = takeAll(args, '--alias'), uses = takeAll(args, '--use'), what = takeOpt(args, '--what');
    Object.assign(fields, titled({ op: 'place', ...(title !== undefined ? { title } : {}), ...(aliases.length ? { aliases } : {}), ...(uses.length ? { uses } : {}), ...(what !== undefined ? { what } : {}) }).fields);
    if (Object.keys(fields).length) out.fields = fields;
    if (args.length !== 1) throw usage('place <kind> --path \'[[x,z],...]\' [--width m] | --area \'[[x,z],...]\' | --rect cx,cz,w,d | --circle cx,cz,r | --at x,z --size <w>x<d> [--in <id>] [--title \'<name>\'] [--field n=v]');
    out.kind = args.shift();
    // souls#6480: `--at x,z --size <w>x<d>` (metres, or x,y,z) is the thing's outline, the rectangle `--rect` writes round it;
    // an activity thing's places are laid out in it, as many as fit
    if (out.size !== undefined || out.at !== undefined) {
      out.rect = sizedOf(out).rect;
      delete out.at;
      delete out.size;
    }
  }
  if (verb === 'move') {
    if (!args.length) throw usage('move <id> [<id> ...] --by dx,dz [--yaw r]');
    out.refs = args.splice(0);
  }
  if (verb === 'clone') {
    if (args[0] === undefined) throw usage('clone <id> [--at x,z] [--count n] [--step dx,dz] [--yaw r]');
    out.ref = args.shift();
  }
  if (verb === 'land') {
    if (!args[0]) throw usage(`land <${LANDFORMS.join('|')}> --at x,z [--radius m | --size <w>x<d>] | --near <id> | --rect | --circle | --area | --path [--height m | --depth m]`);
    out.land = args.shift();
    const shape = landName(out.land);
    if (out.flood && !['pond', 'lake', 'river', 'channel'].includes(shape)) throw usage(`--flood is for a pond, a lake, a river or a channel, not land ${out.land}`);
    if (shape === 'water' && args[0] !== undefined) out.ref = args.shift();
    else if (out.at === undefined && args[0] !== undefined && /,/.test(args[0])) out.at = args.shift();
    else if (out.at === undefined && out.in === undefined && args[0] !== undefined && /^[0-9a-f]+-\d+$/.test(args[0])) out.in = args.shift(); // `fill <id>`: that place
    else if (out.at === undefined && args.length === 2 && args.every((w) => /^-?\d+(?:\.\d+)?$/.test(w))) out.at = args.splice(0).join(',');
  }
  if (args.length) throw usage(`${verb}: unknown words ${args.join(' ')}`);
  return out;
}

/** Why the words of `select` that line up, spread, turn or count are not ones it takes, or null. */
function arrangeRefusal(w) {
  const given = (k) => w[k] !== undefined && w[k] !== false, arranges = ['lineUp', 'spread', 'between', 'face'].some(given);
  if (given('gap') && !(given('spread') && !given('between') && Number(w.gap) > 0 && Number(w.gap) <= 100)) return '--gap m goes with --spread, without --between: more than 0, at most 100 m';
  if (given('yaw') && !given('by') && !arranges) return '--yaw r goes with --by, --line-up or --spread (to turn only: --by 0,0 --yaw r, or --face x,z)';
  if (given('yaw') && !Number.isFinite(Number(w.yaw))) return `--yaw r in radians, not ${w.yaw}`;
  if (given('face') && given('yaw')) return '--face or --yaw, not both';
  if (given('expect') && !/^\d+(-[0-9a-f]{8})?$/.test(w.expect)) return `--expect <n>-<mark>: \`expect\` as the first answer gave it, not ${w.expect}`;
  return null;
}

/** The least side of a `--size`, metres: the room one standing body takes (a standard body's clearance). */
export const SIZE_LEAST_M = 0.56;

/** souls#6480: `--at x,z --size <w>x<d>` (metres, or x,y,z) as the `--rect cx,cz,w,d` it writes; a size under one place's, or
 *  either flag alone, or with another shape, is refused. */
export function sizedOf({ at, size, path, area, rect, circle }) {
  const how = 'place <kind> --at x,z --size <w>x<d> (metres, each side at least ' + SIZE_LEAST_M + ')';
  if (at === undefined || size === undefined || [path, area, rect, circle].some((v) => v !== undefined)) throw usage(how);
  const m = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(String(size)), p = String(at).split(',').map(Number);
  if (!m || ![2, 3].includes(p.length) || !p.every(Number.isFinite)) throw usage(how);
  const [w, d] = [Number(m[1]), Number(m[2])];
  if (w < SIZE_LEAST_M || d < SIZE_LEAST_M) throw usage(`a size of ${w}x${d} m holds no one: ${how}`);
  return { rect: `${p[0]},${p.at(-1)},${w},${d}` };
}

/** A command's words as its own and written plainly: another word for it, its places, turns and sizes, a count: `{ words, said }`. */
export function wordsMeant(argv) {
  const meant = asMeant(flagsApart(argv), VERBS), plain = saidPlainly(meant.words), many = countMeant(plain.words);
  return { words: many.words, said: [meant.said, plain.said, many.said].filter(Boolean).join('; ') || null };
}
/** The daemon request the arguments make, and the creator named; `read_as`, how a word was read that could mean another thing. */
export function requestOf(argv) {
  const { words: plain, said } = wordsMeant(argv), { words, colour } = colourTaken(plain), asked = requestIn(words);
  if (colour && asked.req) asked.req = { ...asked.req, ...(asked.req.ops ? { ops: asked.req.ops.map((o) => (o.op === 'place' ? { ...o, colour } : o)) } : {}), ...(asked.req.world ? { world: { ...asked.req.world, colour } } : {}) };
  return said ? { ...asked, read_as: [said, asked.read_as].filter(Boolean).join('; ') } : asked;
}
/** `--colour '#rrggbb'` or `--colour <part>=#rrggbb` of a `place`, out of its words: `[[part or null, '#rrggbb'], ...]`, set in the same edit (`painting`, painted.mjs). */
function colourTaken(given) {
  const words = [...given], verb = words.find((w, k) => !['--creator', '--claim', 'check'].includes(w) && !['--creator', '--claim'].includes(words[k - 1]));
  const asked = verb === 'place' ? takeAll(words, '--colour') : [];
  if (!asked.length) return { words };
  return { words, colour: asked.map((c) => { const v = colourSaid(c); if (!v) throw usage(`--colour '#rrggbb', a plain name (red, dark green) or <part>=<colour>, not ${c}`); const [part, hex] = v.text.includes('=') ? v.text.split('=') : [null, v.text]; return [part && part.toLowerCase(), `#${hex.replace('#', '')}`]; }) };
}
/** `check own ...`, `check event ...`, `check adopt ...`, `check import ...`, `check undo ...`: the request, nothing of it sent. */
function checkedOf(words, creator, claim) {
  const [verb, ...rest] = words, given = verb === 'import' && !rest.includes('--dry') ? [...words, '--dry'] : words;
  const asked = { ...requestIn([...(claim === undefined ? [] : ['--claim', claim]), ...given]), creator };
  if (verb === 'import') return asked;
  if (verb === 'adopt') return { ...asked, adopt: { ...asked.adopt, dry: true } };
  if (verb !== 'undo') return { ...asked, check: true };
  if (asked.req?.op === 'kept') return asked;
  const { build, of } = asked.req ?? {};
  return { wouldUndo: { ...(asked.several ? { n: asked.several.n, ...(asked.several.bare ? { bare: true } : {}) } : {}), ...(of === undefined ? {} : { of }), ...(build === undefined ? {} : { build }) }, creator };
}
function requestIn(argv) {
  const args = [...argv];
  const creator = takeOpt(args, '--creator');
  const claim = takeOpt(args, '--claim');
  // soulsimulation/soulsimulation#11568: the ground under a house stays as it lies
  const kept = args.indexOf('--keep-land');
  if (kept >= 0) args.splice(kept, 1);
  const under = { ...(claim === undefined ? {} : { claim: claimId(claim) }), ...(kept >= 0 ? { land: 'kept' } : {}) };
  const [verb = 'status', ...rest] = args;
  if (asksForms(rest) && formsOf(verb)) return { forms: formsOf(verb), creator };
  if (!VERBS.includes(verb)) throw Object.assign(new Error(`one of ${VERBS.join(', ')}`), { code: 'unknown-command' });
  // soulsimulation/soulsimulation#11610: what is one edit, or a look of its own, is checked as itself
  if (verb === 'check' && [...TRIED, 'adopt', 'import', 'undo'].includes(rest[0])) return checkedOf(rest, creator, claim);
  // souls#6470: an edit held until the Souls in the way have moved, and the held edits
  const clear = whenClearOf(verb, rest);
  if (verb === 'held') return { req: heldOf(rest), creator };
  // souls#6472: the creator guide's pages (skills/creator/), then the Soul command's (help/pages.mjs), as text; with no
  // topic, the guide's index
  if (verb === 'help') { if (rest.length > PAGES_AT_ONCE) throw usage(`help [<topic> ...]: ${PAGES_AT_ONCE} pages at most in one answer`); return { help: rest[0] ?? null, ...(rest.length > 1 ? { helps: rest } : {}) }; }
  // souls#6454: the naming convention (`help names`) held against a souls-named-batch/1 file, or the whole world
  // souls#6453: `names todo`, what lacks names, most useful first: a line each, or `about` ops to fill in (--json)
  if (verb === 'names') {
    const how = 'names check [<souls-named-batch/1 file>] | names todo [--in <place>] [--scale building|place|thing|part] [--limit n] [--json] [--out <file>]';
    if (rest[0] === 'todo') {
      const w = rest.slice(1), json = w.includes('--json'), o = w.filter((x) => x !== '--json');
      if (o.some((x, k) => x.startsWith('--') && (o[k + 1] === undefined || o[k + 1].startsWith('--')))) throw usage(how);
      const inside = takeOpt(o, '--in'), scale = takeOpt(o, '--scale'), limit = takeOpt(o, '--limit'), out = takeOpt(o, '--out');
      if (o.length) throw usage(how);
      const n = limit === undefined ? undefined : Number(limit);
      if (n !== undefined && !(Number.isInteger(n) && n >= 1 && n <= 1000)) throw usage('--limit is 1 to 1000');
      if (scale !== undefined && !['building', 'place', 'thing', 'part'].includes(scale)) throw usage('--scale is building, place, thing or part');
      return { names: { todo: true, ...(inside !== undefined ? { in: inside } : {}), ...(scale ? { scale } : {}), ...(n ? { limit: n } : {}), ...(json ? { json } : {}), ...(out ? { out: absolute(out) } : {}) }, creator };
    }
    if (rest[0] !== 'check' || rest.length > 2) throw usage(how);
    return { names: { file: rest[1] === undefined ? null : absolute(rest[1]) }, creator };
  }
  if (verb === 'pair') {
    // #5915: --force takes over a creator grant another device holds (W2's force), once the owner approves.
    // souls#6421: --wait is pair then start in one call (pair-wait.mjs), --within its bound in seconds.
    const words = [...rest], force = words.includes('--force'), wait = words.includes('--wait'), within = takeOpt(words, '--within');
    if (within !== undefined && (!wait || !/^\d+$/.test(within))) throw usage('pair <world url> --creator <grant> --wait [--within <seconds>]');
    const bare = words.filter((w) => w !== '--force' && w !== '--wait'), [url] = bare;
    noMore(bare, 1, 'pair <world url> --creator <grant> [--force] [--wait [--within <seconds>]]');
    return { pair: url, creator, ...(force ? { force } : {}), ...(wait ? { wait } : {}), ...(within !== undefined ? { within: Number(within) } : {}) };
  }
  if (verb === 'start') {
    const w = rest.indexOf('--within');
    if (rest.length > (w >= 0 ? 2 : 0) || (w >= 0 && !/^\d+$/.test(rest[w + 1] ?? ''))) throw usage('start [--within <seconds>]');
    return { start: true, within: w >= 0 ? Number(rest[w + 1]) : undefined };
  }
  if (LIBRARY.has(verb)) return { library: verb, args: rest, creator };
  // souls#6455: the Soul's `find` on the creator's copy, with paths and library kinds; the Souls and what they use
  if (verb === 'search') return { search: searchRequest(rest), creator };
  if (verb === 'who') return { req: whoRequest(rest), creator };
  // A creator's look (#3699 reads; today's `look --at <ref>`): G10's shot, checked here so a usage is answered at once.
  if (verb === 'model') {
    if (rest.length !== 1 || !/^[a-z][a-z0-9_]{0,40}$/.test(rest[0]) || rest[0] === 'shapes') throw usage('model <name>: small letters, digits and _, as `model dragon_statue`; not `shapes`, the file every model imports');
    return { model: rest[0], creator };
  }
  if (verb === 'look' && /\.(glb|gltf|obj|json)$/i.test(rest[0] ?? '')) {
    const [file, ...more] = rest, to = takeOpt(more, '--out');
    if (more.length || (to !== undefined && !/\.png$/i.test(to))) throw usage('look <file.glb|gltf|obj|kit.json|record.json> [--out f.png]: a file is drawn from four sides');
    return { show: absolute(file), ...(to === undefined ? {} : { out: absolute(to) }), creator };
  }
  if (verb === 'look') {
    const how = 'look (what you just made, all sides in one call) | look <place|thing|soul|id|x,z[,wide]|file.glb|kit.json> [--eyes (of a Soul, else of a person who stands near it) | --inside (a room, from its door)] [--from north|east|south|west | --from x,z (a person stands there)] [--now | --hour HH:MM] | --message <id>, [--out f.png|.jpg] [--size WxH] [--page <url>]', message = takeOpt(rest, '--message');
    if (rest[0] === 'picture') throw usage(how);
    if (message !== undefined && (!message || rest.some((a) => a === '--eyes' || a === '--face') || (rest.length && !rest[0].startsWith('--')))) throw usage(`${how}: --message is a whole view, with no name beside it`);
    try { if (message === undefined) parseLook(rest); else parseShoot(['message', ...rest]); } catch (e) { throw usage(e.message.startsWith('shoot <') || /needs a value|unknown/.test(e.message) ? how : e.message); }
    return { look: rest, ...(message === undefined ? {} : { message }), creator };
  }
  if (verb === 'where' || verb === 'clear' || verb === 'free') { parseSpace(verb, rest); return { space: verb, args: rest, creator }; }
  if (verb === 'event') return { event: eventOf(rest), creator };
  if (verb === 'announce') return { announce: announceVerbOf(rest), creator };
  if (verb === 'welcome') {
    if (rest.length > 1) throw usage("welcome '<words>': quote the words as one argument");
    return { directory: '/v1/worlds/welcome', body: { welcome: rest[0] ?? '' }, creator };
  }
  if (verb === 'pending') return { req: { op: 'pending', list: true }, creator };
  if (verb === 'ack') {
    const close = takeOpt(rest, '--close');
    if (!rest[0] || rest.length < 2 || (close !== undefined && !['done', 'failed'].includes(close))) throw usage('ack <message id> "<reply>" [--close done|failed]');
    return { req: { op: 'ack', id: rest[0], reply: rest.slice(1).join(' '), ...(close !== undefined ? { close } : {}) }, creator };
  }
  if (verb === 'listen') {
    const follow = rest.includes('--follow'), [secs = '30', ...more] = rest.filter((w) => w !== '--follow');
    if (more.length || !/^\d+$/.test(secs)) throw usage('listen [<seconds>] [--follow]');
    return { listen: { seconds: Number(secs), follow }, creator };
  }
  if (verb === 'visitors') return { directory: '/v1/worlds/visitors', body: {}, creator };
  // G11 (#3335; #5006 row 15): the prayers to this world's creator and an answer, through the daemon's socket
  if (verb === 'prayers') {
    const form = 'prayers [--all] [--after <place>], or prayers --aside <prayer id> [--undo]', [which, place, last, ...more] = rest.filter((w) => w !== '--all');
    const all = rest.includes('--all'), one = place !== undefined && !place.startsWith('--') && !more.length;
    if (which === '--aside' && one && !all && (last === undefined || last === '--undo')) return { req: { op: 'aside', id: place, aside: last === undefined }, creator };
    if (which !== undefined && !(which === '--after' && one && last === undefined)) throw usage(form);
    return { req: { op: 'prayers', all, ...(place === undefined ? {} : { after: place }) }, creator };
  }
  if (verb === 'answer') {
    if (!rest[0] || rest.length < 2) throw usage('answer <prayer id> "<words>"');
    return { req: { op: 'answer', id: rest[0], words: rest.slice(1).join(' ') }, creator };
  }
  // R8b: one thing, read from the copy (thing.mjs)
  if (verb === 'describe') {
    const back = rest.includes('--record'); // the record of a kind of one's own, as a file (record-back.mjs)
    // it says all it knows of a thing: `--full` asks for no more
    const ids = [...new Set(rest.filter((w) => !['--full', '--all', '--record'].includes(w)))];
    if (back && ids.length !== 1) throw usage('describe <id or kind> --record: one at a time');
    if (ids.some((w) => w.startsWith('--')) || ids.length > DESCRIBE_MOST) throw usage(`describe [<id> ...], at most ${DESCRIBE_MOST} at once; describe <id or kind> --record`);
    if (ids.length) return { ...(ids.length > 1 ? { things: ids } : { thing: ids[0] }), ...(back ? { back } : {}), creator };
  }
  // R8d: the world at a glance, read from the copy (map.mjs)
  if (verb === 'map') { const all = rest.length === 1 && ['--full', '--all'].includes(rest[0]); if (rest.length && !all) throw usage('map [--full]'); return { map: all ? { most: Infinity } : {}, creator }; }
  // `quit` ends the daemon, as souls.mjs's `quit` does a Soul's (#4700); `stop` is kept, a creator having no act to stop
  if (['quit', 'stop'].includes(verb)) noMore(rest, 0, `${verb} takes no words`);
  if (verb === 'quit') return { req: { op: 'stop' }, creator };
  if (verb === 'status' || verb === 'stop' || verb === 'describe') return { req: { op: verb }, creator };
  // souls#6465: a whole working place from scenes/ (scenes.mjs); `check scene place` sends nothing
  if (verb === 'scene' || (verb === 'check' && rest[0] === 'scene')) return { scene: sceneArgs(verb === 'check' ? rest.slice(1) : rest, verb === 'check'), creator, ...(kept >= 0 ? { land: 'kept' } : {}) };
  if (verb === 'pack') return { pack: packArgs(rest), creator };
  if (verb === 'apply-batch') {
    const t = rest.indexOf('--terrain'), terrain = t >= 0 ? rest[t + 1] : undefined;
    const files = rest.filter((w, i) => w !== '--dry-run' && (t < 0 || (i !== t && i !== t + 1)));
    if (files.length !== 1 || (t >= 0 && !terrain)) throw usage('apply-batch <souls-named-batch/1 file> [--dry-run] [--terrain <file>]');
    return { named: { file: absolute(files[0]), dry: rest.includes('--dry-run'), ...(terrain ? { terrain: absolute(terrain) } : {}) }, creator };
  }
  if (verb === 'export' || verb === 'import') {
    const says = { '--without-them': 'without', '--with-land': 'land', '--over-mine': 'over' }, words = verb === 'import' ? rest.filter((w) => !(w in says) && w !== '--dry') : rest;
    if (words.length > 1 || (verb === 'import' && (!words[0] || words[0].startsWith('--')))) throw usage(`${verb} ${verb === 'import' ? '<file> [--without-them] [--with-land] [--over-mine] [--dry]' : '[file]'}`);
    // a look goes under an op of its own: a creator's process from before it refuses that one, and would bring in the file of an `import` it was only to look at
    return { req: { op: verb === 'import' && rest.includes('--dry') ? 'import-look' : verb, file: absolute(words[0] ?? 'world.souls.json'), ...(verb === 'import' ? Object.fromEntries(Object.keys(says).filter((w) => rest.includes(w)).map((w) => [says[w], true])) : {}), ...(verb === 'import' ? under : {}) }, creator };
  }
  if (verb === 'adopt') return { adopt: adoptOf(rest), creator };
  if (verb === 'make' || (verb === 'check' && rest[0] === 'make')) return { make: verb === 'make' ? makeOf(rest) : { ...makeOf(rest.slice(1)), dry: true }, creator };
  if (verb === 'upload') {
    if (rest.length !== 1 || !/\.(glb|png|jpe?g)$/i.test(rest[0])) throw usage('upload <file.glb|png|jpg>');
    return { req: { op: 'upload', path: absolute(rest[0]) }, creator };
  }
  // souls#6471: the world's uploads and its quota; one removed by hash
  if (verb === 'uploads') {
    if (rest.length === 0) return { req: { op: 'uploads' }, creator };
    if (rest.length === 2 && rest[0] === 'remove' && /^1220[0-9a-f]{64}$/.test(rest[1])) return { req: { op: 'uploads', remove: rest[1] }, creator };
    throw usage('uploads | uploads remove <hash, 1220 and 64 hex digits, as uploads lists it>');
  }
  // R8c: what happened at a place, to a thing or a Soul, from the world's public history (the daemon's R16 answer)
  if (verb === 'history') return { req: historyOf(rest), creator };
  if (verb === 'try') return { req: tryOf(rest), creator }; // soulsimulation/soulsimulation#11555
  if (verb === 'trace' && rest[0] === '--edit') { // soul#849: what became of one whose answer never came
    if (rest.length !== 2 || !/^[1-9]\d{0,15}$/.test(rest[1])) throw usage('trace [n] | trace --edit <n>, the `sequence` of an edit');
    return { req: { op: 'outcome', sequence: Number(rest[1]) }, creator };
  }
  if (verb === 'trace') {
    const n = rest[0] === undefined ? 20 : Number(rest[0]);
    if (!Number.isInteger(n) || n < 1 || n > TRACE_MOST || rest.length > 1) throw usage(`trace [n]: 1 to ${TRACE_MOST} | trace --edit <n>: your own last commands${/^[0-9a-f]{32}-\d+$/.test(rest[0]) ? `; what happened to a thing: history --thing ${rest[0]}` : ''}`);
    return { req: { op: 'trace', n }, creator };
  }
  if (verb === 'build') return { build: buildOf(rest), creator };
  if (verb === 'kind-words') return { kindWords: kindWordsOf(rest), creator };
  if (verb === 'customs') return { customs: customsAsked(rest), creator };
  if (LAYER_VERBS.includes(verb)) return { layer: layerOf(verb, rest), creator };
  if (verb === 'recolor') return { recolor: recolorOf(rest), creator };
  if (verb === 'undo' || verb === 'redo') {
    const words = [...rest], how = verb === 'undo' ? 'undo takes back the last edit, or all that one command sent as several (an import, a batch, a street); undo 3, your last three; undo --edit <n>, the one of that number in undo --list; undo --build <name>, a build' : 'redo brings back what the last undo took; redo 3, the last three; redo --edit <n>, the one of that number in undo --list';
    if (verb === 'undo' && words[0] === '--list') {
      const most = words[1] === undefined ? 20 : Number(words[1]);
      if (words.length > 2 || !Number.isInteger(most) || most < 1 || most > 200) throw usage('undo --list [<how many, 1 to 200>]');
      return { req: { op: 'kept', told: most }, creator };
    }
    const build = verb === 'undo' ? takeOpt(words, '--build') : undefined, of = takeOpt(words, '--edit'), steps = takeOpt(words, '--steps') ?? takeOpt(words, '--count') ?? takeOpt(words, '--last'), bare = steps === undefined && /^\d+$/.test(words[0] ?? '') ? words.shift() : undefined, many = steps ?? bare;
    noMore(words, 0, how);
    if (many !== undefined) {
      if (build !== undefined || of !== undefined || !/^\d+$/.test(many) || Number(many) < 1) throw usage(how);
      if (Number(many) > UNDO_MOST) throw usage(`${verb} ${many}: at most the last ${UNDO_MOST} at once; \`${verb} --edit ${many}\` is the edit of that number in undo --list. Nothing was sent`);
      const n = Number(many);
      return { several: { op: verb, n, ...(bare === undefined ? {} : { bare: true }) }, creator, read_as: `your last ${n === 1 ? '' : `${n} `}${verb === 'undo' ? 'edit' : 'undone edit'}${n === 1 ? '' : 's'}; the edit of number ${n} is \`${verb} --edit ${n}\`` };
    }
    if ((build !== undefined && of !== undefined) || (of !== undefined && !/^\d{1,19}$/.test(of))) throw usage(how);
    return { req: { op: verb, ...(build !== undefined ? { build } : {}), ...(of !== undefined ? { of } : {}) }, creator };
  }
  // soulsimulation/soulsimulation#11054: a pond, a lake, a river or a channel is dug, whatever form of `place` asks for it
  const dug = verb === 'place' ? waterOf(rest) : verb === 'check' && rest[0] === 'place' ? waterOf(rest.slice(1)) : null;
  if (dug) return { req: { op: verb === 'check' ? 'check' : 'edit', world: dug, ...under, ...clear }, creator };
  // one of a kind beside each thing picked, or so many over open ground (many-places.mjs)
  if (rest.length && (verb === 'place' || (verb === 'check' && rest[0] === 'place')) && asksMany(rest)) {
    if (rest.includes('--through')) throw usage('--through is one thing\'s: --each and --scatter choose spots where nothing stands');
    if (clear.whenClear !== undefined) throw usage('--each and --scatter keep clear of the Souls there: send them without --when-clear');
    const words = verb === 'check' ? rest.slice(1) : [...rest], exact = exactOf('place', words);
    return { req: { op: verb === 'check' ? 'check' : 'edit', world: { ...manyOf(words), ...exact }, ...under }, creator };
  }
  const worldOf = (v, words) => { const through = takeThrough(v === 'move' ? v : '', words); return { ...worldVerbOf(v, words), ...(through ? { through } : {}) }; };
  // soulsimulation/soulsimulation#11592: a house placed is furnished, but with --bare
  const bare = (verb === 'place' || (verb === 'check' && rest[0] === 'place')) && rest.includes('--bare');
  if (bare) rest.splice(rest.indexOf('--bare'), 1);
  if (verb === 'check' && isWorld(rest[0], rest.slice(1))) return { req: { op: 'check', world: worldOf(rest[0], rest.slice(1)), ...under }, creator };
  if (isWorld(verb, rest)) {
    const world = worldOf(verb, rest), waits = verb === 'select' && world.remove && clear.whenClear !== undefined;
    // a selection that waits is not refused for a Soul who is in what it takes away (`waits`, as `remove`'s `taking.waits`)
    return { req: { op: 'edit', world: { ...world, ...(waits ? { waits } : {}) }, ...under, ...clear }, creator };
  }
  // #11484: `define ... --place --at x,z`: put there once the world has the kind; a check of it reads the record alone
  // one that waits does so with its second edit: the thing put there, or put in another's place (define-instead.mjs)
  const put = ['define', 'define-kit'].includes(verb === 'check' ? rest[0] : verb) ? putOf(rest) : null;
  const putAs = (ops, more = under) => (put && verb !== 'check' ? { put: { kind: recordIn(ops[0].entry)?.kind, record: recordIn(ops[0].entry), where: put, under: more, ...(clear.whenClear ? { clear: (clear.whenClear.within ?? INSTEAD_WITHIN) * 60_000, whenClear: clear.whenClear } : {}) } } : put?.instead !== undefined ? { put: { where: put, under: more, dry: true } } : put ? { say: { note: 'the record alone was checked, not the place' } } : {});
  if (verb === 'define-kit') {
    const { not_carried, size_m, notes, building } = definitionOf(verb, rest), ops = opsOf(verb, rest), told = { ...(building ? { building } : {}), ...(not_carried ? { not_carried } : {}), ...(size_m ? { size_m } : {}), ...(notes?.length ? { notes } : {}) };
    return { req: { op: 'edit', ops, ...under, ...(put ? {} : clear) }, creator, ...(Object.keys(told).length ? { say: told } : {}), ...putAs(ops) };
  }
  // souls#6463: `--along <path> --step m` spaces a line of things; a build's `--step <name>` is the one that is not a number
  // souls#6468: `define <record.json> --tops` writes its model's kept tops in, once the home is known (withKeptTops)
  const tops = (verb === 'define' || (verb === 'check' && rest[0] === 'define')) && rest.includes('--tops');
  if (tops) rest.splice(rest.indexOf('--tops'), 1);
  const spaced = alongOf(rest) !== undefined ? rest.findIndex((w, k) => w === '--step' && /^\d+(\.\d+)?$/.test(String(rest[k + 1]))) : -1;
  const spacing = spaced >= 0 ? rest.splice(spaced, 2)[1] : undefined;
  const build = takeOpt(rest, '--build'), step = takeOpt(rest, '--step');
  if ((build === undefined) !== (step === undefined)) throw usage('a build\'s step names both: --build <name> --step <name>');
  const named = build !== undefined ? { build, step } : {};
  const [v, words] = verb === 'check' ? [rest[0], rest.slice(1)] : [verb, rest], through = takeThrough(v, words), exact = { ...exactOf(v, words), ...(through ? { exact: true } : {}) };
  // the commands themselves, a line each, as few edits as they allow (lines.mjs): from the input, a file or the words given
  if (v === 'batch' && !/^\s*\[/.test(words[0] ?? '')) {
    if (words.length !== 1) throw usage(MANY_FORMS);
    return { lines: { from: words[0], verb: verb === 'check' ? 'check' : 'edit', more: { ...named, ...under, ...clear }, ...exact }, creator };
  }
  // souls#6475: a notice at the placed thing, made in the same edit once the world's time is read
  const announce = v === 'place' || v === 'batch' ? announceOf(words) : null;
  let relation = v === 'place' || v === 'move' ? relationOf(words, spacing) : null;
  let plain = relation ? withoutRelation(words) : words;
  if (v === 'place' && relation && words.includes('--yaw')) {
    if (relation.facing !== undefined) throw usage('--facing or --yaw, not both');
    if (SOLVED.some((k) => relation[k] !== undefined)) throw usage(`--yaw goes with --at, --in, --on or --beside; --${SOLVED.find((k) => relation[k] !== undefined)} chooses a spot for the thing as it faces: say --facing <id|n|e|s|w> with it`);
  }
  // souls#7503: in a thing with neither --at nor --slot (nor a row or grid), its first free slot that admits it
  const has = (k) => words.includes(k), placed = !relation || [relation.on, relation.beside, ...SOLVED.map((k) => relation[k])].every((x) => x === undefined);
  if (v === 'place' && placed && has('--in') && !['--at', '--slot', '--row', '--grid', '--gap', '--along'].some(has)) relation = { ...(relation ?? {}), fill: words[words.indexOf('--in') + 1] };
  // Beside another, in the same parent (or near, against, along or between it, or inside it): the parent is filled
  // in from describe.
  const other = relation && [relation.beside, relation.near, relation.against, relation.along, relation.between?.[0], relation.inside].find((x) => x !== undefined);
  if (v === 'place' && other !== undefined && !plain.includes('--in')) plain = [...plain, '--in', other];
  const turned = !!relation && Object.keys(relation).every((k) => k === 'facing'); // it says which way, not where
  // soulsimulation/soulsimulation#11583: what a `remove` takes with it, a Soul's own things or a Soul, is said before it goes
  const theirs = v === 'remove' && plain.includes('--owned');
  if (theirs) plain = plain.filter((w) => w !== '--owned');
  const taking = v === 'remove' ? { taking: { owned: theirs, waits: clear.whenClear !== undefined } } : {};
  const its = opsOf(v, plain, { related: !!relation && relation.fill === undefined, turned }), ops = through ? meantThrough(its) : its;
  // #11484: a record's fractions and walk boxes as its writer means them, and what was read otherwise than written
  let read = null;
  const defines = Array.isArray(ops) ? ops.filter((o) => o?.op === 'define') : [];
  for (const o of defines) { const r = recordRead(o.entry); o.entry = r.entry; if (r.read) read = defines.length === 1 ? r.read : { read: { ...read?.read, [recordIn(o.entry).kind]: r.read } }; }
  const req = verb === 'check' ? { op: 'check', ops, ...taking, ...under } : { op: 'edit', ops, ...taking, ...named, ...under, ...(put ? {} : clear) };
  return { req, creator, ...exact, ...(v === 'place' ? { fits: true } : {}), ...(verb === 'place' && !bare && clear.whenClear === undefined ? { furnish: true } : {}), ...(relation ? { relation } : {}), ...(announce ? { announce } : {}), ...(tops ? { tops: true } : {}), ...(read ? { read } : {}), ...putAs(ops, { ...named, ...under }) };
}

/** souls#6470: the verbs an edit may wait with, until the Souls in the way have moved. */
export const WHEN_CLEAR = ['place', 'move', 'remove', 'batch', 'land', 'expand', 'furnish', 'select', 'define', 'define-kit', 'define-activity'];
/** Minutes `define ... --instead <id> --when-clear` waits when it names none: its command does not return before, and
 *  many an agent's shell ends a command after 2 minutes, which must not fall between the two edits. */
const INSTEAD_WITHIN = 1;
/** `--when-clear [--within <minutes>]`, taken from `rest`: `{ whenClear: { within } }`, or {} without it. */
export function whenClearOf(verb, rest) {
  const k = rest.indexOf('--when-clear');
  if (k < 0) {
    if (WHEN_CLEAR.includes(verb) && rest.includes('--within')) throw usage('--within goes with --when-clear: <verb> ... --when-clear [--within <minutes>]');
    return {};
  }
  if (!WHEN_CLEAR.includes(verb)) throw usage(`--when-clear holds an edit of ${WHEN_CLEAR.join(', ')}; check changes nothing, so nothing waits`);
  rest.splice(k, 1);
  const w = takeOpt(rest, '--within');
  if (w !== undefined && !(/^\d+$/.test(w) && Number(w) >= 1 && Number(w) <= 60)) throw usage('--within is whole minutes, 1 to 60 (10 if left out)');
  return { whenClear: w === undefined ? {} : { within: Number(w) } };
}
/** `held`, `held cancel <n>`, `held --done`: the daemon's request. */
export function heldOf(rest) {
  if (!rest.length) return { op: 'held' };
  if (rest.length === 1 && rest[0] === '--done') return { op: 'held', done: true };
  if (rest.length === 2 && rest[0] === 'cancel' && /^\d+$/.test(rest[1])) return { op: 'held', cancel: Number(rest[1]) };
  throw usage('held | held cancel <n> | held --done');
}

/** The relations that put a thing close to another: it steps aside less far. */
const CLOSE_BY = ['beside', 'against', 'between'];
const RELATIONS = ['--beside', '--dir', '--dist', '--facing', '--on', '--near', '--inside', '--against', '--count'];
/** `--along <path or id>` (souls#6463), not a row's `--along x|z`: where it stands in `args`, or undefined. */
const alongOf = (args) => { const k = args.findIndex((w, i) => w === '--along' && !['x', 'z'].includes(args[i + 1])); return k < 0 ? undefined : k; };
/**
 * A place's or a move's relation to another (#3694): `{ beside, dir, dist, facing, on }`, and souls#6463's
 * `{ near, inside, against, along, count, step, between: [a, b] }` (`step` is `--along`'s spacing, taken before), or null.
 */
export function relationOf(words, spacing) {
  const args = [...words], r = {};
  for (const k of RELATIONS) { const v = takeOpt(args, k); if (v !== undefined) r[k.slice(2)] = v; }
  if (alongOf(args) !== undefined) r.along = takeOpt(args, '--along');
  const b = args.indexOf('--between');
  if (b >= 0) r.between = args.splice(b, 3).slice(1);
  if (spacing !== undefined) r.step = spacing;
  if (r.between && (r.between.length !== 2 || r.between.some((x) => x === undefined || String(x).startsWith('--')))) throw usage('--between <id> <id>');
  if ((r.along === undefined) !== (r.count === undefined)) throw usage('--along <path or id> --count <n> [--step m]');
  if (r.count !== undefined && !(/^\d+$/.test(r.count) && Number(r.count) >= 1 && Number(r.count) <= SPOTS_MOST)) throw usage(`--count is 1 to ${SPOTS_MOST}, not ${r.count}`);
  const solved = SOLVED.filter((k) => r[k] !== undefined);
  if (solved.length > 1 || (solved.length && (r.beside !== undefined || r.on !== undefined))) throw usage('one relation at a time: --beside, --on, --near, --inside, --against, --along or --between');
  return [r.beside, r.facing, r.on, ...solved].some((x) => x !== undefined) ? r : null;
}
/** Whether a relation turns the thing to another, whose place may be in another parent's frame. */
export const facesThing = (r) => r?.facing !== undefined && !COMPASS[r.facing];
/** `op` at the spot it has now, turned to the thing it faces. */
const faced = (op, relation, world) => ({ ...op, yaw: resolve({ op: 'edit', ops: [op] }, { facing: relation.facing }, world).ops[0].yaw });
/** #11484: `--exact`, taken from a place's, a move's or a batch's words: a spot that is taken is refused (free-place.mjs). */
function exactOf(verb, words) {
  const k = ['place', 'move', 'batch'].includes(verb) ? words.indexOf('--exact') : -1;
  if (k < 0) return {};
  words.splice(k, 1);
  return { exact: true };
}
const withoutRelation = (words) => {
  const args = [...words];
  for (const k of ['--beside', '--dir', '--dist', '--facing', '--near', '--inside', '--against', '--count']) takeOpt(args, k);
  const a = alongOf(args);
  if (a !== undefined) args.splice(a, 2);
  const b = args.indexOf('--between');
  if (b >= 0) args.splice(b, 3);
  return args;
};

/** How far the edge of a place is looked for, m. */
const EDGE_MOST_M = 500;
/** Where `--beside` measures from, mm in the other's parent: the middle of the ground a named place or a path is drawn on (its node is at 0,0 there), else the other's own point. */
function middleBeside(other, rows) {
  const plan = rows?.length ? copySpace(rows) : null, there = plan?.planOf(other.id);
  if (!there?.drawn.length) return other.at;
  const [x, z] = plan.toLocal(String(other.parent), there.centre);
  return [x, other.at[1], z];
}
/**
 * How far from `other`'s middle toward `dir` (e, sw …) a thing beside it stands when nobody says, mm: 1 m, or where the
 * two are clear of each other. At 1 m a stool stood in a market stall 2.4 m wide: the world refused it, and in a batch
 * the stall with it. `op`: the place or move as it is so far. A named place or a path is left by its edge
 * (soulsimulation/soulsimulation#12175). 1 m too for a room, and where the plan was not read.
 */
function besideDist(other, dir, op, facing, { space: rows, kinds = {}, entries = {} }) {
  const plan = rows?.length ? copySpace(rows) : null, there = plan?.planOf(other.id);
  if (!there?.solid && !there?.drawn.length) return 1000;
  const self = op.op === 'move' ? plan.planOf(op.node) : null, frame = plan.planOf(other.parent)?.yaw ?? 0;
  const b = self ? null : kindFacts(op.kind, kinds, entries).entry?.geometry?.bounds_mm, own = self ? self.half : Array.isArray(b) ? [b[0] / 2000, b[2] / 2000] : null;
  if (!own && there.solid) return 1000;
  const k = Math.hypot(...dir), u = [(dir[0] * Math.cos(frame) + dir[1] * Math.sin(frame)) / k, (dir[1] * Math.cos(frame) - dir[0] * Math.sin(frame)) / k];
  // turned toward something, it may stand any way round
  const mine = !own ? 0.5 : facing !== undefined ? Math.hypot(...own) : reachAlong(own, op.yaw !== undefined ? frame + (op.yaw * Math.PI) / 180_000 : self?.yaw ?? frame, u);
  if (!there.solid) {
    let edge = 0;
    while (edge < EDGE_MOST_M && there.drawn.some((r) => insideRing([there.centre[0] + edge * u[0], there.centre[1] + edge * u[1]], r))) edge += 0.1;
    return Math.max(1000, Math.ceil((edge + mine) * 10 + 0.1) * 100);
  }
  const [x, z] = plan.pointOf(other.id, [0, 0, 0]), off = (there.centre[0] - x) * u[0] + (there.centre[1] - z) * u[1];
  return Math.max(1000, Math.ceil((off + reachAlong(there.half, there.yaw, u) + mine) * 10 + 0.1) * 100);
}

/**
 * The batch with its relation resolved on `world` (describe's answer: each node's parent and `at`, mm in it): beside
 * puts the thing `dist` metres (default `besideDist`) from the other toward `dir` (default e; north is −z), in the same parent;
 * on puts it in the other, in its first slot a thing may take and nothing holds; facing turns it about +y so its +z
 * faces the other, or the compass point. A relation that names what is not there is refused `relation-unknown`.
 */
export function resolve(req, relation, world) {
  const nodes = new Map(world.nodes.map((n) => [n.id, n]));
  const ops = req.ops.map((o) => ({ ...o }));
  const op = ops[0];
  const thing = (id) => { const n = nodes.get(String(id)); if (!n) throw Object.assign(new Error(`no ${id} here`), { code: 'relation-unknown', asked: String(id), lost: String(id) }); return n; };
  const self = op.op === 'move' ? thing(op.node) : null;
  // soulsimulation/soulsimulation#9634: a relation gives no height, so on the open ground a placed thing stands on the
  // ground at its spot and a moved one keeps its height over it (`on_ground`, things.mjs groundedOps)
  const ground = world.nodes.find((n) => /:ground$/.test(String(n.kind).split('@')[0]))?.id ?? null;
  // a point in the world stands for a thing there (soulsimulation/soulsimulation#11607)
  const known = (id) => { const p = nodes.has(String(id)) ? null : pointOf(id); return p ? { id: String(id), at: [mmOf(p.x), 0, mmOf(p.z)], parent: ground, spot: [p.x, p.z] } : thing(id); };
  const stood = (o) => (o.op === 'move' && o.in === undefined ? { on_ground: 'kept' } : { at: [o.at[0], 0, o.at[2]], on_ground: true });
  if (relation.beside !== undefined) {
    const other = known(relation.beside);
    if (!other.at) throw Object.assign(new Error(`${other.id} has no place to stand beside`), { code: 'relation-unknown' });
    const [dx, dz] = COMPASS[relation.dir ?? 'e'] ?? (() => { throw usage('--dir is n, ne, e, se, s, sw, w or nw'); })();
    const dist = relation.dist === undefined ? besideDist(other, [dx, dz], op, relation.facing, world) : mmOf(relation.dist), k = Math.hypot(dx, dz);
    if (!Number.isFinite(dist)) throw usage('--dist is metres');
    const from = middleBeside(other, world.space);
    op.at = [Math.round(from[0] + (dx / k) * dist), from[1], Math.round(from[2] + (dz / k) * dist)];
    // its spot is in the other's parent, so a thing of another one goes into that (soulsimulation/soulsimulation#11684)
    if (op.op === 'place' || String(other.parent) !== String(self.parent)) op.in = /^\d+$/.test(String(other.parent)) ? Number(other.parent) : other.parent;
    if (String(other.parent) === ground) Object.assign(op, stood(op));
  }
  // on, or in with neither --at nor --slot (souls#7503): the other's first free slot that admits the thing; a thing
  // with slots, none of them free for it, is refused by name with each slot tried; one with no slots keeps its origin
  const into = relation.on ?? relation.fill;
  const other = into === undefined || op.op !== 'place' ? null : relation.on !== undefined ? known(relation.on) : nodes.get(String(into));
  // the world lists a body's places (a seat, where it stands to write) among the slots: no spot for a lamp (#10091)
  const forBodies = relation.on !== undefined && other ? onlyBodies(world.entries, other.kind) : false;
  if (other && op.slot === undefined && !forBodies) {
    const got = freeSlot(world.kinds, other.revision ?? other.kind, world.nodes.filter((n) => n.parent === other.id && n.slot !== undefined).map((n) => n.slot), op.kind, world.entries);
    if (got.tried) throw noFreeSlot(other.id, other.kind, got.tried);
    if (got.slot !== undefined) op.slot = got.slot;
  }
  // soulsimulation/soulsimulation#10091: on a thing with no places for things, on its level top; it stood at its foot
  let stands = null;
  if (relation.on !== undefined && op.op === 'place') {
    const top = op.slot === undefined && !(op.at?.[1] > 0) ? onTop(other.kind, op.kind, { entries: world.entries ?? {}, id: other.id, size: other.size ?? 1, held: world.nodes.filter((n) => n.parent === other.id && n.slot === undefined), ...(op.at ? { spot: [op.at[0], op.at[2]] } : {}) }) : null;
    // soulsimulation/soulsimulation#12174: it says what it rests on. With nothing said the world lifts it out of the other's box, onto a stall's roof or a parasol
    if (top) { op.at = top.at; op.support = { which: 1, node: op.in, height: 0 }; stands = { on: other.id, at: op.at.map(metres), top_m: metres(top.y), ...(top.over ? { note: 'it is wider than the top it stands on' } : {}) }; }
    op.at ??= [0, 0, 0];
  }
  const solved = SOLVED.some((k) => relation[k] !== undefined);
  let turned = [op], gap;
  if (solved) {
    // souls#6463: the spot is chosen on the copy's plan (`space`), then written in the parent's frame, mm.
    if (relation.facing !== undefined && !COMPASS[relation.facing] && !known(relation.facing).at) throw Object.assign(new Error(`cannot face ${relation.facing} from here`), { code: 'relation-unknown' });
    const space = copySpace(world.space ?? []);
    const spots = relationSpots(world.fewer && relation.along !== undefined ? { ...relation, fewer: world.fewer } : relation, op.op === 'move' ? { node: self.id } : { kind: op.kind }, { space, kinds: world.kinds ?? {}, entries: world.entries ?? {}, ground });
    gap = relation.from ? spots[0].gap : undefined;
    const idOf = (id) => (/^\d+$/.test(String(id)) ? Number(id) : id);
    const placed = spots.map((s, i) => {
      // souls#6804: a thing moved --inside another room goes into it, a new parent (main makes it souls#6464's move --in)
      const into = op.op === 'move' && (relation.inside !== undefined || s.into) && s.in != null && String(s.in) !== String(self.parent);
      const parent = op.op === 'move' && !into ? String(self.parent) : String(s.in), of = s.of !== undefined && s.of !== null ? nodes.get(String(s.of)) : null;
      const [x, z] = space.toLocal(parent, s.at), y = op.op === 'move' && !into ? self.at?.[1] ?? 0 : of && String(of.parent) === parent && of.at ? of.at[1] : 0;
      const o = { ...op, ...(op.op === 'place' || into ? { in: idOf(parent) } : {}), at: [x, y, z], ...(spots.length > 1 || s.n ? { name: s.n ?? i + 1 } : {}) };
      if (parent === ground) Object.assign(o, stood(o));
      if (s.yaw !== null) o.yaw = ((Math.round(((s.yaw - (space.planOf(parent)?.yaw ?? 0)) * 180_000) / Math.PI) % 360_000) + 360_000) % 360_000;
      return o;
    });
    // the placed op's spots replace it; what the batch adds after it (an event's link to its place) is kept
    ops.splice(0, 1, ...placed);
    turned = ops;
  }
  // with a spot chosen, that is for the thing as it faces (`relationSpots`)
  if (relation.facing !== undefined && !solved) {
    // it would be put back to where it last was (soulsimulation/soulsimulation#9775); a thing on a course goes on by it
    if (self?.moving && !self.now && !turned[0].at) throw Object.assign(new Error(`${self.id} is under way: it can be turned when it stands`), { code: 'relation-moving' });
    const point = COMPASS[relation.facing];
    for (const o of turned) {
      const here = o.at ?? (o.in === undefined ? self?.at : undefined); // into another parent with no spot yet: only a compass point
      let d;
      if (point) d = point;
      else {
        const other = known(relation.facing), into = o.in ?? (o.op === 'move' ? self?.parent : null) ?? ground;
        if (!other.at || !here) throw Object.assign(new Error(`cannot face ${relation.facing} from here`), { code: 'relation-unknown' });
        d = [other.at[0] - here[0], other.at[2] - here[2]];
        // a thing in another parent has its place in that one's frame: both are read on the world's plan, and the turn
        // is written in the frame this one stands in (with no parent named, the ground's: soulsimulation/soulsimulation#11484)
        if (into !== null && String(other.parent) !== String(into)) {
          const plan = copySpace(world.space ?? []), there = other.spot ?? (plan.planOf(other.id) && plan.pointOf(other.id, [0, 0, 0]));
          if (!there) throw Object.assign(new Error(`cannot face ${relation.facing} from here: it is in ${other.parent}`), { code: 'relation-unknown' });
          const [x, z] = plan.toLocal(String(into), there);
          d = [x - here[0], z - here[2]];
        }
      }
      o.yaw = ((Math.round((Math.atan2(d[0], d[1]) * 180_000) / Math.PI) % 360_000) + 360_000) % 360_000;
    }
    // R8a: a row or grid all face the compass point
    if (point) for (const o of ops) if (o.op === 'place') o.yaw = ops[0].yaw;
    if (op.op === 'move' && op.in === undefined) op.at ??= self.at;
  }
  if (ops[0].op === 'move' && !ops[0].at && ops[0].in === undefined) throw usage('move <id> needs --at, --beside, --near, --inside, --against, --between or --facing');
  // soulsimulation/soulsimulation#9775: beside what moves is beside where it last was, and the answer says so
  const by = [...new Set([relation.beside, relation.near, relation.against, relation.inside, relation.facing, ...(relation.between ?? [])].map((id) => nodes.get(String(id))))].filter((n) => (n?.moving || n?.now) && n.at);
  const moving = by.length ? { moving: by.map((n) => `${n.id} is ${n.moving ? 'moving' : 'away'}: this is by where it ${n.now ? 'was put' : 'last was'}, ${n.at.map(metres).join(',')} in ${n.parent}${n.now ? `; it is at ${n.now.map(metres).join(',')} now` : ''}`) } : null;
  if (!solved) return { ...req, ops, ...(moving || stands ? { chose: { ...stands, ...moving } } : {}) };
  // What was chosen, in metres in the parent and degrees: `check` and the edit's answer both print it. On the open
  // ground it is x,z, as `--at` takes it: the height is the ground's. A thing moved and not turned keeps its facing.
  const spotIn = (o) => (o.on_ground ? [o.at[0], o.at[2]] : o.at).map(metres);
  const one = (o) => ({ in: o.in ?? self.parent, at: spotIn(o), ...(o.op === 'move' && o.yaw === undefined ? {} : { yaw: (o.yaw ?? 0) / 1000 }) });
  const spots = ops.filter((o) => Array.isArray(o.at));
  const chose = spots.length === 1 ? one(spots[0]) : { in: spots[0].in, at: spots.map(spotIn), yaw: spots.map((o) => (o.yaw ?? 0) / 1000) };
  if (gap !== undefined) chose.from = { id: String(relation.near), metres: Math.round(gap * 100) / 100 };
  return { ...req, ops, chose: { ...chose, ...moving } };
}

// ---------------------------------------------------------------- #3701: district plans and build claims
// Both are fields of the zone's root (replica `edit::claims`): plans in 140, live claims in 141, whole mm on the ground
// and millidegrees. Every text there is a `namespace:name` name, so ids are kept with a prefix (`d:`, `p:`, `c:`) and
// shown without it. Recording a plan or a claim is an ordinary edit of that field, so undo takes it back.
export const F_DISTRICTS = 140, F_CLAIMS = 141;
const SLUG = /^[a-z][a-z0-9_-]*$/;
/** A name an effect may carry from what a creator writes: lowercase, other characters as `-`, a letter first. */
export function slug(t) {
  let s = String(t ?? '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!/^[a-z]/.test(s)) s = `x${s}`;
  return s.slice(0, 56);
}
const named = (ns, t) => `${ns}:${slug(t)}`;
const bare = (t) => String(t).replace(/^[a-z][a-z0-9-]*:/, '');
/** A claim id as written (`c:1a2b3c4d` or `1a2b3c4d`) as the world holds it. */
export const claimId = (t) => (String(t).startsWith('c:') ? String(t) : `c:${String(t)}`);
const mdegOf = (rad) => Math.round(((Number(rad ?? 0) * 180) / Math.PI) * 1000);

/** The build request the words make: `{ act: 'districts' | 'district' | 'record' | 'claim' | 'claims' | 'release', ... }`. */
export function buildOf(words) {
  const args = [...words];
  const file = takeOpt(args, '--file'), area = takeOpt(args, '--area'), district = takeOpt(args, '--district'), plots = takeOpt(args, '--plots');
  const ttl = takeOpt(args, '--ttl'), to = takeOpt(args, '--to');
  const flag = (f) => { const k = args.indexOf(f); if (k >= 0) args.splice(k, 1); return k >= 0; };
  const helper = flag('--helper'), dry = flag('--dry');
  const [what, id] = args;
  // R8e: a build session, kept in the home (session.mjs)
  const brief = takeOpt(args, '--brief'), steps = takeOpt(args, '--steps');
  noMore(args, { claims: 1, claim: 2, district: 2, release: 2, rewind: 2 }[what] ?? Infinity, '`help builds-and-helpers` has every form');
  if (what === 'start') {
    const list = String(steps ?? '').split(',').map((x) => x.trim()).filter(Boolean);
    if (!id || !list.length || args.length > 2) throw usage("build start <name> --steps a,b,c [--brief '<words>']");
    return { act: 'start', name: id, steps: list, ...(brief !== undefined ? { brief } : {}) };
  }
  if (what === 'step') { if (!id || args.length > 3) throw usage('build step <step> [<build>]'); return { act: 'step', step: id, ...(args[2] ? { name: args[2] } : {}) }; }
  if (what === 'show' || what === 'done') { if (args.length > 2) throw usage(`build ${what} [<build>]`); return { act: what, ...(id ? { name: id } : {}) }; }
  if (what === 'rewind') {
    if (!id || to === undefined) throw usage('build rewind <build> --to <step> [--dry]');
    return { act: 'rewind', build: id, to, ...(dry ? { dry } : {}) };
  }
  if (ttl !== undefined && (!helper || !/^\d+$/.test(ttl) || Number(ttl) < 1 || Number(ttl) > 720)) throw usage('build claim --ttl <minutes> (1..720) needs --helper');
  const helped = helper ? { helper: true, ...(ttl !== undefined ? { ttl: Number(ttl) } : {}) } : {};
  if (what === 'district') {
    if (id === undefined) return { act: 'districts' };
    return file === undefined ? { act: 'district', id } : { act: 'record', id, file };
  }
  if (what === 'claims') return { act: 'claims' };
  if (what === 'release') { if (!id) throw usage('build release <claim>'); return { act: 'release', claim: claimId(id) }; }
  if (what === 'claim') {
    if (!id || (area === undefined) === (district === undefined)) throw usage('build claim <part> --area x0,z0,x1,z1 | --district <id> [--plots a,b]');
    if (area !== undefined) {
      const a = area.split(',').map(Number);
      if (a.length !== 4 || a.some((n) => !Number.isFinite(n)) || a[0] >= a[2] || a[1] >= a[3]) throw usage(`--area x0,z0,x1,z1 in metres, x0 < x1 and z0 < z1, not ${area}`);
      return { act: 'claim', part: id, area: a.map(mmOf), ...helped };
    }
    return { act: 'claim', part: id, district, ...(plots ? { plots: plots.split(',') } : {}), ...helped };
  }
  throw usage('build start <name> --steps a,b,c | build step <step> [<build>] | build show | done [<build>] | build district [<id>] [--file plan.json] | build claim <part> ... [--helper] | build claims | build release <claim> | build rewind <build> --to <step>');
}

/** Today's plan file (metres, radians: `apps/server/src/god/districts.ts`) as the world's plan row. */
export function planRow(id, plan) {
  if (!plan || !Array.isArray(plan.plots) || plan.plots.length === 0) throw Object.assign(new Error('a plan has plots: [{id, at: [x, z], size: [w, d]}]'), { code: 'district.plan' });
  const plot = (p) => {
    if (!Array.isArray(p.at) || !Array.isArray(p.size)) throw Object.assign(new Error(`plot ${p.id}: at [x, z] and size [w, d] in metres`), { code: 'district.plan' });
    return [named('p', p.id), mmOf(p.at[0]), mmOf(p.at[1]), mmOf(p.size[0]), mmOf(p.size[1]), mdegOf(p.yaw), ...(p.use ? [named('use', p.use)] : [])];
  };
  const road = (r) => [named('road', r.id), mmOf(r.width), (r.path ?? []).flatMap(([x, z]) => [mmOf(x), mmOf(z)])];
  return [named('d', id), named('title', plan.title ?? id), plan.plots.map(plot), (plan.roads ?? []).map(road), (plan.chapters ?? []).map((c) => c.map((p) => named('p', p)))];
}

const rowsIn = (v) => (Array.isArray(v) ? v : []);
/** The live claims a root field holds, as a creator reads them. */
export const claimsIn = (v) => rowsIn(v).map(([id, part, x0, z0, x1, z1]) => ({ id, part: bare(part), area: [x0, z0, x1, z1].map(Number) }));
/** A plot's corners on the ground, mm. */
function corners([, x, z, w, d, yaw]) {
  const a = (Number(yaw) / 1000) * (Math.PI / 180), c = Math.cos(a), s = Math.sin(a);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const u = (i * w) / 2, v = (j * d) / 2; return [x + u * c + v * s, z - u * s + v * c]; });
}
/** The rectangle on the ground that holds the plots, whole mm. */
export function areaOf(plots) {
  const pts = plots.flatMap(corners), xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  // A turn's sine and cosine are not exact: a hair past a whole mm is that mm.
  const lo = (v) => Math.floor(v + 1e-6), hi = (v) => Math.ceil(v - 1e-6);
  return [lo(Math.min(...xs)), lo(Math.min(...zs)), hi(Math.max(...xs)), hi(Math.max(...zs))];
}
const inside = ([x0, z0, x1, z1], x, z) => x >= x0 && x < x1 && z >= z0 && z < z1;
/** One plan as a creator reads it: plots with their status (claimed by a live claim over its centre, else planned) and
 * the next chapter to claim. */
export function districtView(row, claims) {
  const [id, title, plots, roads, chapters] = row;
  const claimOf = (p) => claims.find((c) => inside(c.area, Number(p[1]), Number(p[2])));
  const view = plots.map((p) => ({ id: bare(p[0]), at: [metres(p[1]), metres(p[2])], size: [metres(p[3]), metres(p[4])], yaw: p[5], ...(p[6] ? { use: cleanName(bare(p[6])) } : {}), status: claimOf(p) ? 'claimed' : 'planned', ...(claimOf(p) ? { claim: claimOf(p).id } : {}) }));
  const groups = chapters.length ? chapters.map((c) => c.map(bare)) : view.map((p) => [p.id]);
  const open = groups.find((g) => g.every((p) => view.find((v) => v.id === p)?.status === 'planned'));
  return {
    id: bare(id), title: cleanName(bare(title)), plots: view, roads: roads.map(([r, w, path]) => ({ id: bare(r), width: metres(w), path: rowsIn(path).reduce((o, n, i) => (i % 2 ? (o.at(-1).push(metres(n)), o) : [...o, [metres(n)]]), []) })),
    counts: { plots: view.length, claimed: view.filter((p) => p.status === 'claimed').length, planned: view.filter((p) => p.status === 'planned').length },
    next: open ? { plots: open, ...(arePlain(bare(id), ...open) ? { then: `build claim <part> --district ${bare(id)} --plots ${open.join(',')}` } : {}) } : null,
  };
}

const fail = (code, detail) => ({ ok: false, code, detail });
/** Runs a build request through the daemon's `fields` and `edit`; the answer to print. `mint(minutes)` asks the
 * gateway for a helper (#3727): `{ helper, token, home }`, the helper's home written with its token. */
export async function runBuild(b, ask, mint) {
  if (b.act === 'rewind') return ask({ op: 'undo', build: b.build, to: b.to, ...(b.dry ? { dry: true } : {}) });
  // soulsimulation#8482: a plan, a claim and a release set a field of the world node, which the world's own sky timers
  // write too, so one planned just before a fire is `edit.stale`. It is made again from the fields read again (`anew`),
  // as a stale world verb is (ops-creator's `editOnce`); a claim keeps its id and the helper it minted.
  const kept = {};
  return anew(ask, (read) => buildOnce(b, ask, mint, kept, read));
}

async function buildOnce(b, ask, mint, kept, read) {
  const root = await read();
  if (root.ok === false) return root;
  const plans = rowsIn(root.fields[F_DISTRICTS]), claims = claimsIn(root.fields[F_CLAIMS]);
  const set = (field, value) => ask({ op: 'edit', read: root.at, ops: [{ op: 'set', node: root.id, field, value }] });
  const find = (id) => plans.find((r) => r[0] === named('d', id));
  if (b.act === 'districts') return { ok: true, districts: plans.map((r) => { const v = districtView(r, claims); return { id: v.id, title: v.title, counts: v.counts }; }) };
  if (b.act === 'claims') return { ok: true, claims: claims.map((c) => ({ ...c, part: cleanName(c.part), area: c.area.map(metres) })) };
  if (b.act === 'district') { const r = find(b.id); return r ? { ok: true, district: districtView(r, claims) } : fail('district.unknown', `no plan ${b.id}`); }
  if (b.act === 'record') {
    if (find(b.id)) return fail('district.exists', `plan ${b.id} is recorded`);
    const row = planRow(b.id, JSON.parse(readFileSync(b.file, 'utf8')));
    const out = await set(F_DISTRICTS, [...plans, row]);
    return out.ok === false ? out : { ...out, district: districtView(row, claims) };
  }
  if (b.act === 'release') {
    if (!claims.some((c) => c.id === b.claim)) return fail('claim.unknown', `no live claim ${b.claim}`);
    return set(F_CLAIMS, rowsIn(root.fields[F_CLAIMS]).filter((r) => r[0] !== b.claim));
  }
  let area = b.area;
  if (b.district !== undefined) {
    const r = find(b.district);
    if (!r) return fail('district.unknown', `no plan ${b.district}`);
    const v = districtView(r, claims), ids = b.plots ?? v.next?.plots;
    if (!ids) return fail('district.plot', `every plot of ${b.district} is claimed`);
    const rows = ids.map((p) => r[2].find((x) => x[0] === named('p', p)));
    if (rows.some((x) => !x)) return fail('district.plot', `${b.district} has no plot ${ids[rows.findIndex((x) => !x)]}`);
    area = areaOf(rows);
  }
  const id = (kept.id ??= `c:k${randomBytes(4).toString('hex')}`); // a name part starts with a letter
  // A helper (#3727): minted first, so the claim names it; its token goes to this home's seats, never to this output.
  const h = b.helper ? (kept.helper ??= await mint(b.ttl, id)) : null;
  const out = await set(F_CLAIMS, [...rowsIn(root.fields[F_CLAIMS]), [id, named('part', b.part), ...area, ...(h ? [`helper:h${h.helper}`] : [])]]);
  if (out.ok === false) return out;
  return {
    ...out, claim: { id, part: slug(b.part), area: area.map(metres), ...(h ? { helper: h.helper } : {}) },
    then: h ? helperLine(h, id) : `send its edits with --claim ${id}`,
    ...(h ? { helper: { creator: h.seat, expires_at: h.expires_at, expires_in: h.expires_in } } : {}),
  };
}

/**
 * Asks the world's directory (#3702) as the creator: the seat's world and token from the home, sent as a Bearer to
 * the directory the pairing kept. The token is never printed.
 */
async function askDirectory(home, creator, path, body) {
  const seat = readSeat(home, creator);
  let url;
  try { url = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds?.[seat.world]?.url; } catch { /* below */ }
  if (typeof url !== 'string') throw Object.assign(new Error(`no directory kept for ${seat.world}; pair again`), { code: 'no-directory' });
  const r = await fetchFresh(new URL(path, url), {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${seat.token}` },
    body: JSON.stringify({ world: seat.slug, ...body }), signal: AbortSignal.timeout(15_000),
  });
  const got = await r.json().catch(() => ({}));
  return got.refused ? { ok: false, code: got.refused } : { ok: true, ...got };
}

/** The same of an undo or a redo, which neither waits (`--when-clear`) nor can be asked for another place. */
export const UNDO_FIX = {
  'edit.would-bury': 'a Soul stands there now: send it again once the Soul has moved, or bring the thing back by hand at another place',
  'edit.would-cut-off': 'that would shut a Soul in: send it again once the Soul has moved, or make the change itself by hand, so that a way out stays',
  'edit.terrain-under-soul': 'a Soul stands where the ground would change back: send it again once the Soul has moved',
  'edit.in-use': '`detail` says what holds it. Is a Soul using it, send this again once it is done; does something lie on it, bring it back by hand at another place',
};

/** Whether a refused command had made something before the edit refused: a list's first lines, a street's first copies. */
const madeBefore = (out) => out.made > 0 || typeof out.undo === 'string';
/** What plans on the daemon's side: with no copy of the world its answer is the command's own. */
const ANSWERS_ITSELF = new Set(['edit', 'check', 'import', 'import-look', 'undo', 'redo']);
/** An answer with its fix, when it is a refusal the table knows; `undo`: the answer of an undo or a redo. */
const FIX_BY = [ // one code of several causes: the way on by what the detail says
  ['state.unknown', /has no entry in this home/, '`find <words>` gives a kind\'s name as this world has it; a revision of your own is that name, @ and the first letters of its hash'],
  ['state.unknown', /has no state (?:title|name|label);/, 'a name is no state: `about <id> --title \'<name>\'`'],
  ['state.unknown', /has no state (?:yaw|rotation|at|position|facing);/, 'where it stands and its turn are no states: `move <id> --at x,z`, `move <id> --yaw 90deg`'],
  ['state.unknown', /has no state (?:colou?rs?|tint);/, 'a colour is no state: `recolor <id> <colour>`'],
  ['state.unknown', /its state: none$/, 'it has no state to set; `help acts` says how a kind of your own gets one'],
  ['kind.invalid', /another physical revision/, 'its size, boxes or places are not those it was made with: give it a name of its own (`kind` in the record, or `--name mine:<new name>`), then the same again'],
  ['kind.invalid', /this world does not know the change/, 'use those the detail names: the page on the format tells of the newest engine, and this world may run an older one'],
  ['edit.batch', /is not a name \(/, 'a plain string is a name (namespace:name), never words: a state that holds a text is set by its name, `set <id> <state> \'<text>\'`; in a batch, the name Souls see a thing by goes in "title": "rack frame 1"'],
  ['select.nothing', / already; /, 'nothing is left to do'],
  ['select.nothing', /is changed by that/, 'they are so already, or take no such change: `describe <id>` shows one'],
  ['select.nothing', /in or on another thing/, '`place <kind> --on <id>` or `--in <id>` puts one with it; --each takes what stands on a floor or the ground'],
  ['select.replace-shape', /--instead takes the id of one/, 'give the id of a thing that stands at a spot: `select --kind <kind>` lists them'],
  ['move.has-contents', /\(eden:(?:floor|room)\).*cannot be put into the new one/, 'a house is built anew: `define-kit <kit.json> --ns mine` (another name than the old one\'s, if its measures are others), then `select --ids <id> --replace mine:<name> --keep-title --drop-contents`: what is in it goes, and the new one comes furnished'],
  ['move.has-contents', /cannot be put into the new one/, 'take those out first (`move <id> --at x,z` or `remove <id>`), then send the same again'],
  ['edit.too-many-operations', /at most \d+ (?:go along|operations go) in one edit/, 'it cannot be split: `define <record.json>` alone, then `select --ids <id>,<id> --replace <kind>` for some at a time'],
  ['place.no-ground', /--near <id>/, 'the same with `--near <id>` in place of `--at`: beside a thing that stands in a room'],
];
const fixBy = (out) => FIX_BY.find(([code, says]) => code === out.code && says.test(String(out.detail ?? '')))?.[2];
export const withFix = (out, { undo = false } = {}) => (undo && out?.ok === false && UNDO_FIX[out.code] ? { ...out, fix: UNDO_FIX[out.code] }
  : out?.ok === false && out.code === 'edit.batch' && /a place's name/.test(String(out.detail ?? '')) ? { ...out, fix: FIX['edit.batch-name'] }
  : out?.ok === false && !out.fix && fixBy(out) ? { ...out, fix: fixBy(out) }
  // #8367: an ambiguous kind's fix names the revisions to choose from, an unknown one's (#10092) the `find` that gives its choices
  : out?.ok === false && out.code === 'edit.kind-unknown' && (out.try || choicesFix(out.choices)) ? (({ try: find, ...rest }) => ({ ...rest, fix: choicesFix(out.choices, find && `${commandPrefix()} ${find}`) }))(out)
  : out?.ok === false && out.code === 'edit.child-not-admitted' && /\(slot Some\(\d+\)\)| slot \d+ does not admit/.test(String(out.detail ?? '')) ? { ...out, fix: FIX['edit.child-not-admitted-slot'] }
  : out?.ok === false && out.code === 'place.no-room' && !out.nearest ? { ...out, fix: FIX['place.no-room-in'] }
  // soul#849: without an answer it is asked about, never done again on a guess; a build's undo names each edit it means
  : out?.ok === false && ['edit.not-done', 'edit.no-copy'].includes(out.code) && madeBefore(out) ? { ...out, fix: `what it made before that stands: ${out.undo ? '`undo` as said' : 'one `undo`'} takes it back, then send the same again; or send only what is not made` }
  : out?.ok === false && out.code === 'edit.unanswered' && !out.fix && out.goes_on ? { ...out, fix: 'send the same command again: it takes back only what still stands' }
  : out?.ok === false && out.code === 'edit.unanswered' && !out.fix && out.sequence && out.sent !== false ? { ...out, fix: `ask what became of it: ${commandPrefix()} god trace --edit ${out.sequence}. Send it again only when that says nothing of it was done` }
  : out?.ok === false && out.code === 'kind.invalid' && /no building section/.test(String(out.detail ?? '')) ? { ...out, fix: FIX['kind.no-building'] }
  : out?.ok === false && !out.fix && leads(out, commandPrefix()) ? { ...out, fix: leads(out, commandPrefix()) }
  : out?.ok === false && FIX[out.code] && !out.fix ? { ...out, fix: [['<count>', out.count], ['<expect>', out.expect]].reduce((s, [k, v]) => (v === undefined ? s : s.replace(k, v)), FIX[out.code]) }
  // #6304 G2: a seat whose token the world refused (status' gap) says why in one line
  : out?.gap?.why === 'token-refused' ? { ...out, fix: FIX['token-refused'] } : out);

/**
 * souls#6581: the words for the sub-agent: the one command shape with this helper's seat, what it may do, when it
 * lapses, and that it guards against a helper's mistakes only (the god's seat is in the same home).
 */
export const helperLine = (h, claim) => `give the helper this line: ${commandPrefix()} god <verb> ... --creator ${h.seat}. `
  + `Every edit it sends with that seat goes under ${claim}, inside it only, until ${h.expires_at} (${h.minutes} minutes). `
  + 'A guard against a helper\'s mistakes, not a lock: anything that can read this home can use the god\'s seat too.';

/** souls#6581: the helpers' seats this home holds, `{c_<helper id>: {claim, creator, world, expires_at}}`. */
export const HELPERS = 'helpers.json';
const HELPER_SEAT = /^c_[0-9a-f]{32}-\d+$/;
/** None when there is no file. One that is there and does not read is refused, never taken as none
 *  (soulsimulation/soulsimulation#9871): a helper would build under no claim, and the next write would drop the others. */
export function helpersOf(home) {
  const kept = readClaims(home, HELPERS) ?? {};
  if (!Object.values(kept).every((h) => typeof h?.claim === 'string')) throw claimsUnread(HELPERS);
  return kept;
}
/** `file` (helpers.json, or an older helper's helper.json) as an object; undefined when there is none, else refused. */
function readClaims(home, file) {
  let text, kept;
  try { text = readHeld(join(home, file)); } catch (e) { if (e.code === 'ENOENT') return undefined; throw claimsUnread(file, e); }
  try { kept = JSON.parse(text); } catch { /* damaged */ }
  if (!kept || typeof kept !== 'object' || Array.isArray(kept)) throw claimsUnread(file);
  return kept;
}
/** Short: a refusal is cut at 200 characters. A helper lasts 12 hours at most, so after that its seat builds nowhere. */
const claimsUnread = (file, e) => new Refused('home-unreadable', e
  ? `${file} cannot be read (${e.code}), so whose claim is whose is not known; nothing was sent: ${isHeld(e) ? 'run the same command again, or make it a file you can read' : 'make it a file you can read'}`
  : `${file} is damaged, so whose claim is whose is not known; nothing was sent: put back a copy, or remove it 12 hours after the last helper was made`);

/** credentials.json read whole: a file that does not parse is refused, never written over. */
function credentialsOf(home) {
  try { return JSON.parse(readFileSync(join(home, CREDENTIALS), 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw Object.assign(new Error(`${CREDENTIALS} cannot be read`), { code: 'home-unreadable' });
  }
}

/** The home's seats and helpers changed together, under the home's lock (`home/lock.mjs`). */
function withSeats(home, fn) {
  const done = byItself(home, () => withHomeLock(home, 'credentials', () => { fn(credentialsOf(home), helpersOf(home)); return true; }));
  if (!done) throw Object.assign(new Error('another command is changing this home\'s seats: try again'), { code: 'home-busy' });
}

/**
 * A helper for a claim (#3727): the gateway mints a creator-scope token that lapses after `minutes`. souls#6581: it is
 * one more seat of this home, `c_<helper id>` in credentials.json for the same world, and the claim it builds under is
 * kept beside it in helpers.json. The token is printed nowhere.
 */
export async function mintHelper(home, creator, minutes, claim) {
  const seat = readSeat(home, creator);
  mustKeep(home); // the helper's token is given once
  helpersOf(home); // and its claim is kept beside the others'
  const config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
  const world = config.worlds?.[seat.world];
  if (typeof world?.gateway !== 'string') throw Object.assign(new Error(`no gateway kept for ${seat.world}; pair again`), { code: 'no-gateway' });
  // soulsimulation/soulsimulation#6342: built as the edit address is (daemon.mjs `sendBulk`), the world's `/w/<slug>` kept
  const url = new URL(world.gateway.replace(/^ws/, 'http'));
  url.pathname = url.pathname.replace(/\/v2\/ws$/, '') + '/v2/creator-helper';
  url.search = ''; url.hash = '';
  if (minutes !== undefined) url.searchParams.set('minutes', String(minutes));
  const r = await fetchFresh(url, { method: 'POST', headers: { authorization: `Bearer ${seat.token}` }, signal: AbortSignal.timeout(15_000) });
  const got = await r.json().catch(() => ({}));
  if (!r.ok || typeof got.token !== 'string') throw Object.assign(new Error(`the gateway refused a helper (${r.status})`), { code: got.refused ?? 'helper-refused' });
  // A seat the gateway names is a new creator seat of this home: never another shape, never one this home holds.
  const id = `c_${got.helper}`, expires_at = new Date(Date.now() + got.expires_in * 1000).toISOString();
  if (!HELPER_SEAT.test(id)) throw Object.assign(new Error('the gateway named the helper in a shape that is not a creator seat'), { code: 'helper-seat-malformed' });
  withSeats(home, (creds, helpers) => {
    if (Object.hasOwn(creds.souls ?? {}, id) || Object.hasOwn(helpers, id)) throw Object.assign(new Error(`this home already holds seat ${id}`), { code: 'helper-seat-taken' });
    // its claim first: a seat with a token and no claim beside it would build anywhere
    putPrivate(join(home, HELPERS), { ...helpers, [id]: { claim, creator, world: seat.world, expires_at } });
    putPrivate(join(home, CREDENTIALS), { ...creds, souls: { ...creds.souls, [id]: { [seat.world]: { token: got.token } } } });
  });
  return { helper: got.helper, seat: id, expires_at, expires_in: got.expires_in, minutes: Math.round(got.expires_in / 60) };
}

/** The kind entries this home keeps for the world of its creator `creator` (soulsimulation/soulsimulation#11178). */
const kindsOf = (home, creator) => kindsIn(kindsDir(home, creator && worldsOf(home, creator)[0]));

/**
 * souls#6466: an adopted kind placed: on the open ground at `where.at` (metres), or `--near` a thing (souls#6463,
 * resolved on the copy's plan with the new record's footprint), as `place` sends it.
 */
export async function placeAdopted(kind, record, where, ask, home, creator, under = {}) {
  const d = await ask({ op: 'describe' }, 15_000);
  if (d.ok === false) return d;
  let words;
  if (where.near !== undefined) words = ['place', kind, '--near', where.near];
  else {
    const ground = (d.nodes ?? []).find((n) => /:ground$/.test(String(n.kind).split('@')[0]));
    if (!ground) return { ok: false, code: 'place.no-ground', detail: 'this world has no open ground to place it on: use --near <id>' };
    // no parent named, as `place <kind> --at` names none: over a floor or a deck it stands on that, not in the ground under it
    words = ['place', kind, '--at', where.at.join(',')];
  }
  if (where.facing !== undefined) words.push('--facing', where.facing);
  if (where.yaw !== undefined) words.push('--yaw', where.yaw);
  if (where.title !== undefined) words.push('--title', where.title);
  if (where.through) words.push('--through');
  const p = requestOf(words);
  let req = { ...p.req, ...under }, chose;
  try {
    if (p.relation) {
      const s = await ask({ op: 'space', now: true }, 15_000); // the copy `describe` has just had confirmed
      if (s.ok === false) return s;
      ({ chose, ...req } = resolve(req, p.relation, { ...d, space: s.nodes ?? [], entries: { ...kindsOf(home, creator), [kind.split('@')[0]]: record, [kind]: record } }));
    }
  } catch (e) { return { ok: false, code: e.code ?? 'place.failed', detail: e.message, ...(e.nearest !== undefined ? { nearest: e.nearest } : {}) }; }
  const scoped = helperClaim(home, creator);
  if (scoped && req.claim === undefined) req = { ...req, claim: scoped };
  const answer = await askAside(ask, req, { exact: where.exact, creator, hint: where.exact !== undefined, turned: facesThing(p.relation) ? (op) => faced(op, p.relation, d) : undefined });
  return { ...withKeepsOpen(withCrosses(withThroughWall(withOffFloor(withOffTop(withInWater(withInAir(withUnderGround(answer, creator), creator), creator), creator), creator), creator), creator), creator), ...choseNow(chose, answer) };
}

/**
 * The claim seat `creator` builds under (#3727): a helper's, from helpers.json (souls#6581). An older helper's home of
 * its own (`helpers/<claim>/`, named by SOULS_HOME) still says it in its helper.json.
 */
export function helperClaim(home, creator) {
  return helpersOf(home)[creator]?.claim ?? readClaims(home, 'helper.json')?.claim;
}

/** The god's seats: every creator seat of this home but its helpers', which only `--creator` names (souls#6581). */
export function godSeats(home) {
  const helpers = helpersOf(home);
  return soulsWithTokens(home).filter((id) => id.startsWith('c_') && !Object.hasOwn(helpers, id));
}

/**
 * souls#6581: the helpers' seats that lapsed, or, of world `world`'s helpers, those whose claim is no longer live
 * (`live`, that world's claims' ids, when known) or was just released (`ended`), taken out of this home: their daemons
 * stopped, their tokens and folders removed. Another world's helpers are judged by their lapse only. The ids removed.
 */
export async function dropHelpers(home, { world = null, live = null, ended = null, now = Date.now() } = {}) {
  const gone = Object.entries(helpersOf(home))
    .filter(([, h]) => !(Date.parse(h?.expires_at) > now) || (h.world === world && ((live && !live.includes(h.claim)) || h.claim === ended)))
    .map(([id]) => id);
  if (!gone.length) return [];
  withSeats(home, (creds, helpers) => {
    const souls = { ...creds.souls };
    for (const id of gone) { delete souls[id]; delete helpers[id]; }
    putPrivate(join(home, CREDENTIALS), { ...creds, souls });
    putPrivate(join(home, HELPERS), helpers);
  });
  for (const id of gone) {
    // A daemon answers `stop` after its last write into the home; one that is not running has nothing to stop.
    await request(runtimeOf(home, id).socket, { op: 'stop' }, 3000).catch(() => {});
    rmSync(join(home, 'souls', id), { recursive: true, force: true });
  }
  return gone;
}

/**
 * W2's pairing for a creator, in the two steps a Soul's agent takes (#5335, `pair/here.mjs`): `god pair` asks once,
 * keeps the request in this home's `pairing.json` and returns the link and code; `god start` waits for the owner's
 * answer in the foreground. Nothing runs in the background before the approval.
 */
async function godPair(home, url, grant, force = false, { words = CREATOR_WORDS, say } = {}) {
  if (!/^creator-[0-9a-f]{32}-\d+$/.test(grant ?? '')) throw Object.assign(new Error('pair <world url> --creator creator-<32 hex>-<n> [--force]'), { code: 'not-a-creator' });
  makeHome(home);
  // #6304 G5: a home whose client is older than the one this world serves says so, in one line, before the owner is
  // asked. A world that does not answer in time, or serves no client, is asked as before. Compared as `upgrade` does
  // (servedIsNewer).
  const have = readConfig(home).client;
  const c = have ? await servedBy(siteOf(url), CHECK_WITHIN_MS).catch(() => null) : null, served = c?.version;
  if (served && servedIsNewer(home, served, have)) throw Object.assign(new Error(`this world serves soul client ${served} and this home has ${have}: run \`${commandPrefix()} upgrade\`, then this god pair again`), { code: 'client-behind' });
  return pairAsk({ home, url, label: 'souls-god.mjs', creator: grant, force, words, ...(say ? { say } : {}) });
}

// ---------------------------------------------------------------- #3700: ownership, access and land-use zones
// Today's `own`, `access`, `zone`, `zone-suggest`, `layers` and `secret` (tools/god-skill/lib/layers.mjs). Owner and
// access are two fields of the thing (replica `who_may::F_OWNER`, `F_ACCESS`); zones are a root field (142). Each is an
// ordinary edit, so undo takes it back. Secret places are off on soul.game today (#1262), so `secret` says so.
export const F_OWNER = 143, F_ACCESS = 144, F_ZONES = 142;
export const LAYER_VERBS = ['own', 'access', 'zone', 'zone-suggest', 'layers', 'secret'];
export const USES = ['residential', 'commercial', 'park', 'farm', 'civic', 'industrial', 'wild'];
/** Today's catalogue categories for each use (apps/server/src/god/layers.ts ZONE_SUGGEST). */
export const ZONE_SUGGEST = {
  residential: ['building.residential', 'furniture.seat', 'vegetation.shrub', 'vegetation.flower', 'utility.lighting', 'object.street'],
  commercial: ['building.commercial', 'public.square', 'object.street', 'object.sign', 'furniture.seat', 'utility.lighting', 'object.food'],
  park: ['public.park', 'vegetation.tree', 'vegetation.flower', 'water.feature', 'public.play', 'furniture.seat', 'utility.lighting'],
  farm: ['building.agricultural', 'vegetation.crop', 'living.farm', 'object.tool', 'object.container'],
  civic: ['building.civic', 'public.square', 'public.monument', 'public.venue', 'object.sign', 'water.feature'],
  industrial: ['building.industrial', 'utility.power', 'utility.waste', 'vehicle.road', 'layer.construction', 'object.container'],
  wild: ['vegetation.tree', 'terrain.landform', 'terrain.rock', 'water.body', 'living.wild', 'living.bird'],
};
const ID_TEXT = /^[0-9a-f]{32}-\d+$/;
/** An owner as written: a Soul's id (as the world has it, or `s_...` as its own client says it), god, group:<name> or none, as the field holds it. */
export function ownerValue(t) {
  const v = String(t ?? '').replace(/^s_(?=[0-9a-f]{32}-\d+$)/, '');
  if (v === 'none') return 0;
  if (v === 'god') return 'owner:god';
  if (/^group:[a-z][a-z0-9_-]*$/.test(v)) return v;
  if (ID_TEXT.test(v.replace(/^soul:/, ''))) return v.replace(/^soul:/, '');
  throw usage(`own <id> <a Soul's id, or its body's as describe shows it|god|group:<name>|none>, not ${v}`);
}
const ACCESS = { none: 0, public: 1, private: 2 };
/** A zone's outline in whole mm, from today's --rect, --circle and --area in metres. */
export function outlineOf({ rect, circle, area }) {
  const nums = (t, n, what) => { const a = String(t).split(',').map(Number); if (a.length < n || a.slice(0, n).some((x) => !Number.isFinite(x))) throw usage(`${what}, in metres`); return a; };
  let pts;
  if (rect !== undefined) { const [cx, cz, w, d] = nums(rect, 4, '--rect cx,cz,w,d'); pts = [[cx - w / 2, cz - d / 2], [cx + w / 2, cz - d / 2], [cx + w / 2, cz + d / 2], [cx - w / 2, cz + d / 2]]; }
  else if (circle !== undefined) { const [cx, cz, r] = nums(circle, 3, '--circle cx,cz,r'); pts = Array.from({ length: 12 }, (_, k) => [cx + Math.sin((k / 12) * 2 * Math.PI) * r, cz + Math.cos((k / 12) * 2 * Math.PI) * r]); }
  else if (area !== undefined) { try { pts = JSON.parse(area); } catch { throw usage("--area '[[x,z],...]' in metres"); } }
  else throw usage('zone <name> <use> --rect cx,cz,w,d | --circle cx,cz,r | --area \'[[x,z],...]\' (metres)');
  if (!Array.isArray(pts) || pts.length < 3 || pts.some((p) => !Array.isArray(p) || p.length !== 2 || p.some((n) => !Number.isFinite(Number(n))))) throw usage('a zone outline is at least three [x, z] points');
  return pts.flatMap(([x, z]) => [mmOf(x), mmOf(z)]);
}

/** The request a layer verb's words make. */
export function layerOf(verb, words) {
  const args = [...words];
  if (verb === 'own') {
    const priv = args.indexOf('--private'), pub = args.indexOf('--public');
    for (const k of [priv, pub].filter((k) => k >= 0).sort((a, b) => b - a)) args.splice(k, 1);
    if (args.length !== 2) throw usage('own <id> <soul id|god|group:<name>|none> [--private|--public]');
    return { act: 'own', node: args[0], owner: ownerValue(args[1]), ...(priv >= 0 ? { access: 2 } : pub >= 0 ? { access: 1 } : {}) };
  }
  if (verb === 'access') {
    if (args.length !== 2 || !(args[1] in ACCESS)) throw usage('access <id> private|public|none');
    return { act: 'access', node: args[0], access: ACCESS[args[1]] };
  }
  if (verb === 'zone') {
    const rect = takeOpt(args, '--rect'), circle = takeOpt(args, '--circle'), area = takeOpt(args, '--area');
    noMore(args, 2, 'zone <name> <use> --rect cx,cz,w,d | --circle cx,cz,r | --area');
    const [name, use] = args;
    if (!name || !USES.includes(use)) throw usage(`zone <name> <${USES.join('|')}> --rect cx,cz,w,d | --circle cx,cz,r | --area '[[x,z],...]' (metres); zone <name> none removes it`);
    return { act: 'zone', name: slug(name), use, outline: outlineOf({ rect, circle, area }) };
  }
  if (verb === 'zone-suggest') {
    if (!USES.includes(args[0])) throw usage(`zone-suggest <${USES.join('|')}>`);
    return { act: 'zone-suggest', use: args[0] };
  }
  return { act: verb };
}

// #6449: a world's own words for a library kind, on its root (field 110), one line a kind (`eden:bench = pew, settle`):
// `find` reads them as the kind's own other names. The world keeps at most 2,000 bytes of words in one field.
export const KIND_WORDS_MOST = 8, KIND_WORDS_BYTES = 2000;
const KIND_NAME = /^[a-z][a-z0-9_-]*:[a-z0-9_]+$/;
/** The request `kind-words <kind> --alias '<a>' ... | --clear` makes: `{ kind, words }`, an empty list to clear. */
export function kindWordsOf(words) {
  const args = [...words], how = "kind-words <kind> --alias '<a>' ... | --clear";
  const clear = args.indexOf('--clear');
  if (clear >= 0) args.splice(clear, 1);
  const alias = takeAll(args, '--alias').map((a) => String(a).trim());
  if (args.length !== 1 || !KIND_NAME.test(args[0]) || (clear >= 0) === (alias.length > 0)) throw usage(how);
  for (const a of alias) if (otherNameWrong(a)) throw usage(`${otherNameWrong(a)}: --alias 'deck chair'`);
  const list = [...new Set(alias)];
  if (list.length > KIND_WORDS_MOST) throw Object.assign(new Error(`at most ${KIND_WORDS_MOST} words a kind, not ${list.length}`), { code: 'kind-words.too-many' });
  return { kind: args[0], words: list };
}
/** Field 110's words with one kind's line set (or gone, for no words): the text, or '' when no line is left. */
export function kindWordsText(text, kind, words) {
  const map = kindWordsIn(text);
  if (words.length) map.set(kind, words); else map.delete(kind);
  return [...map].map(([k, w]) => `${k} = ${w.join(', ')}`).join('\n');
}
/** Whether a thing of `kind` stands in the world: a one-off model has a kind of its own, which `find` prints and no library holds. */
async function stands(kind, ask) {
  for (let cursor = 0; cursor !== undefined;) {
    const c = await ask({ op: 'context', words: kind, cursor });
    if (c.targets?.some((t) => String(t.kind).replace(/@.*$/, '') === kind)) return true;
    cursor = c.ok === false ? undefined : c.nextCursor;
  }
  return false;
}
/** Sets one kind's line of the root's field 110 in one edit, the whole field at once; refused past the field's limit. */
export const runKindWords = (k, ask, known) => anew(ask, (read, own) => kindWordsOnce(k, ask, known, read, own));
async function kindWordsOnce(k, ask, known, read, own) {
  if (known && Object.keys(known).length && !(k.kind in known) && k.words.length && !(await stands(k.kind, ask))) return { ok: false, code: 'kind-words.kind-unknown', detail: `${k.kind} is not a kind of this world's library, and no thing here is of that kind: place one first` };
  const root = await read();
  if (root.ok === false) return root;
  const has = kindWordsIn(root.words?.[F_KIND_WORDS] ?? '').get(k.kind) ?? [];
  own(has, k.words, `the words for ${k.kind}`, has.map((w) => JSON.stringify(cleanName(w))).join(', '));
  const text = kindWordsText(root.words?.[F_KIND_WORDS] ?? '', k.kind, k.words), bytes = Buffer.byteLength(text);
  if (bytes > KIND_WORDS_BYTES) return { ok: false, code: 'kind-words.too-long', detail: `the world's words for its kinds would be ${bytes} bytes; the most is ${KIND_WORDS_BYTES}` };
  const out = await ask({ op: 'edit', read: root.at, ops: [{ op: 'set', node: root.id, field: F_KIND_WORDS, value: text ? { words: text } : false }] });
  return out.ok === false ? out : { ...out, kind: k.kind, words: k.words };
}

/** What `customs ['<words>' | --clear]` asks: `{ words }`, '' to clear, or none to be told what they are. */
export function customsAsked(words) {
  const how = "customs '<words>' (quote them as one argument) | --clear | alone: what they are";
  if (words.length > 1 || (words[0]?.startsWith('--') && words[0] !== '--clear')) throw usage(how);
  if (!words.length) return {};
  const said = words[0] === '--clear' ? '' : words[0].replace(/\s+/g, ' ').trim();
  if (!said && words[0] !== '--clear') throw usage(how);
  if (Buffer.byteLength(said) > CUSTOMS_MOST) throw Object.assign(new Error(`customs are at most ${CUSTOMS_MOST} bytes, not ${Buffer.byteLength(said)}: every Soul here reads them`), { code: 'customs.too-long' });
  return { words: said };
}
/** Sets the world's customs, the words of its own node (soulsimulation/soulsimulation#11545), or says what they are. */
export const runCustoms = (c, ask) => anew(ask, (read, own) => customsOnce(c, ask, read, own));
async function customsOnce(c, ask, read, own) {
  const root = await read();
  if (root.ok === false) return root;
  if (c.words === undefined) {
    const now = customsOf(new Map([[root.id, { parent: null, what: root.words?.[ABOUT.what] }]]));
    return { ok: true, sent: false, local: true, customs: now && customsToCreator(now.words) };
  }
  const was = root.words?.[ABOUT.what]; // one text with `about <world> --what`: what it takes the place of is said whole
  own(was || '', c.words, 'the customs', was && JSON.stringify(was));
  const out = await ask({ op: 'edit', read: root.at, ops: [{ op: 'set', node: root.id, field: ABOUT.what, value: c.words ? { words: c.words } : false }] });
  return out.ok === false ? out : { ...out, customs: c.words || null, ...(was && was !== c.words ? { was } : {}), ...(c.words ? { say: 'every Soul reads these in `look` and keeps them if it likes; a greeting said once, at pairing: `welcome`' } : {}) };
}

/** The zones a root field holds, as a creator reads them. */
export const zonesIn = (v) => (Array.isArray(v) ? v : []).map(([n, u, pts]) => ({ name: cleanName(bare(n)), use: cleanName(bare(u)), outline: (pts ?? []).reduce((o, x, i) => (i % 2 ? (o.at(-1).push(x), o) : [...o, [x]]), []) }));

/** Runs a layer request through the daemon; the answer to print. */
export const runLayer = (l, ask) => anew(ask, (read, own) => layerOnce(l, ask, read, own));
async function layerOnce(l, ask, read, own) {
  if (l.act === 'secret') return { ok: false, code: 'secret.off', detail: 'secret places are off (#1262, decided 10 Nov 2026): every place is on every Soul\'s map', secrets: [] };
  if (l.act === 'zone-suggest') return { ok: true, use: l.use, categories: ZONE_SUGGEST[l.use] };
  const edit = (ops, at = {}) => ask({ op: 'edit', ...at, ops });
  if (l.act === 'own') return edit([{ op: 'set', node: l.node, field: F_OWNER, value: l.owner }, ...(l.access !== undefined ? [{ op: 'set', node: l.node, field: F_ACCESS, value: l.access }] : [])]);
  if (l.act === 'access') return edit([{ op: 'set', node: l.node, field: F_ACCESS, value: l.access }]);
  const root = await read();
  if (root.ok === false) return root;
  const zones = Array.isArray(root.fields[F_ZONES]) ? root.fields[F_ZONES] : [];
  if (l.act === 'zone') {
    const row = [`zone:${l.name}`, `use:${l.use}`, l.outline];
    const has = zones.find((z) => z[0] === row[0]);
    own(has, row, `the zone ${l.name}`, has && `${cleanName(bare(has[1]))}, round ${zonesIn([has])[0].outline.map((p) => p.map(metres).join(',')).join(' ')}`);
    const out = await edit([{ op: 'set', node: root.id, field: F_ZONES, value: [...zones.filter((z) => z[0] !== row[0]), row] }], { read: root.at });
    return out.ok === false ? out : { ...out, zone: { name: l.name, use: l.use }, suits: ZONE_SUGGEST[l.use] };
  }
  // layers: the zones, and every marked thing (describe carries each node's marks).
  const d = await ask({ op: 'describe' });
  if (d.ok === false) return d;
  const words = { 0: 'none', 1: 'public', 2: 'private' };
  const marked = d.nodes.filter((n) => n.marks).map((n) => ({ id: n.id, kind: n.kind, ...(n.marks.owner !== undefined ? { owner: n.marks.owner } : {}), ...(n.marks.access !== undefined ? { access: words[n.marks.access] ?? n.marks.access } : {}) }));
  return { ok: true, zones: zonesIn(zones).map((z) => ({ ...z, outline: z.outline.map((p) => p.map(metres)) })), marked, secrets: 'off, as today' };
}

/** souls#6472: the creator guide's pages, beside it (`skills/creator/<topic>.md`), in the core's index order. */
export const CREATOR_PAGES_DIR = absolute(dirname(fileURLToPath(import.meta.url)), '../../skills/creator');
export const CREATOR_PAGES = ['places-and-parts', 'make', 'model', 'kinds', 'houses', 'shapes', 'repeat', 'acts', 'own-things', 'hand-out', 'gates', 'shuts', 'by-itself', 'chance', 'ways', 'activities', 'movements', 'sequences', 'scenes', 'packs', 'assets', 'export', 'import', 'furnish', 'grow', 'mood', 'builds-and-helpers', 'owner', 'many', 'vary', 'batches', 'refusals', 'names'];
/** souls#8059: a verb an agent asks help for by name, and the page that teaches it. */
const CREATOR_ALIASES = { mesh: 'model', glb: 'model', sculpt: 'model', models: 'model', adopt: 'assets', place: 'furnish', house: 'houses', building: 'houses', tower: 'houses', storeys: 'houses', storey: 'houses', select: 'many', storm: 'vary', crooked: 'vary', 'define-kit': 'shapes', kit: 'shapes', shape: 'shapes', radial: 'repeat', ring: 'repeat', define: 'acts', climb: 'ways', floor: 'ways', floors: 'ways', gate: 'gates', lock: 'gates', drawbridge: 'shuts', portcullis: 'shuts', lid: 'shuts', reactions: 'by-itself', number: 'by-itself', count: 'by-itself', counter: 'by-itself', score: 'by-itself', draw: 'chance', random: 'chance', stairs: 'ways', ladder: 'ways', ladders: 'ways', describe: 'make', recolor: 'make', batch: 'batches', land: 'grow', water: 'grow',
  weather: 'mood', fog: 'mood', haze: 'mood', rain: 'mood', snow: 'mood', colour: 'make', color: 'make', sky: 'mood', sun: 'mood', light: 'mood', day: 'mood', night: 'mood', dark: 'mood', time: 'mood' };
/** A page's text, or null: a topic the guide has no page for (`names` until the search lane writes it). */
export const creatorPageText = (asked) => {
  const topic = CREATOR_ALIASES[asked] ?? asked;
  return CREATOR_PAGES.includes(topic) && existsSync(join(CREATOR_PAGES_DIR, `${topic}.md`)) ? readFileSync(join(CREATOR_PAGES_DIR, `${topic}.md`), 'utf8') : null;
};
/** The most pages one `help` prints: more than that is read by nobody. */
const PAGES_AT_ONCE = 6;
/** `help` with no topic: a line per page, `help <topic>: <its When: line>`. */
export const creatorIndex = () => CREATOR_PAGES.map((t) => {
  const text = creatorPageText(t) ?? (pageOf(t) ? pageText(pageOf(t)) : '');
  return `help ${t}: ${/^When: (.*)$/m.exec(text)?.[1] ?? ''}`;
});

/** soulsimulation/soulsimulation#12143: what `help shapes` ends with, before the first one is drawn: how many this home's world takes. '' when the
 *  home has no world, or several, or its world doesn't answer. */
export async function shapesHere(home, config = worldConfig) {
  try {
    const pages = new Set(godSeats(home).flatMap((id) => worldsOf(home, id)).map((w) => pageOfWorld(home, w)));
    if (pages.size !== 1) return '';
    return `\n${mostHere((await config(siteOf([...pages][0]), CHECK_WITHIN_MS)).world, SHAPES_MOST)}.\n`;
  } catch { return ''; }
}

if (isMain(import.meta.url)) {
  let answersFor = null; // the world a command's answer is from, once its seat is chosen in a home with several
  let asking = null; // how the daemon is asked, once the seat is chosen: a refusal's own answer needs it too (`settle`)
  let operator = null; // the world's operator home, when the command says --as-operator: every answer says so first
  let readAs = null; // what of the command was read otherwise than it may have been meant (`90` as degrees): every answer says it
  // soulsimulation/soulsimulation#11654: whether this home's world can let a thing stand through another: asked only when a text or a command has the word
  let puts = null;
  const canPut = () => (puts ??= pkgPuts(process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG));
  const cannot = (words) => Object.assign(new Error(cannotSaid(!words.some((w) => ['make', 'adopt'].includes(w)))), { code: 'edit.cannot-through' });
  /** Whether every world of this home can, or with `one`, any: as each says of itself; one that doesn't answer may. */
  const mayPut = async (one = false) => {
    if (!await canPut()) return false;
    let pages;
    try { const home = findHome({ cwd: process.cwd(), env: process.env, homedir: homedir(), adds: false }); pages = [...new Set(godSeats(home).flatMap((id) => worldsOf(home, id)).map((w) => siteOf(pageOfWorld(home, w))))]; } catch { return true; } // no world yet
    const can = await Promise.all(pages.map((p) => worldConfig(p, CHECK_WITHIN_MS).then((c) => worldPuts(c.world), () => true)));
    return !can.length || (one ? can.some(Boolean) : can.every(Boolean));
  };
  const asWorld = async (text) => (String(text).includes('--through') && !await mayPut() ? withoutThrough(text) : text);
  const out = (a, v = readAs === null ? a : { ...a, read_as: readAs }) => printWhole(cleanLine(JSON.stringify(!operator && !(answersFor && v.world === undefined) ? v : { ...(operator ? { acting: operator.acting } : {}), ...v, ...(answersFor && v.world === undefined ? { world: answersFor } : {}) })) + '\n');
  try {
    const words = process.argv.slice(2), inOperators = words.indexOf('--as-operator'), as = inOperators < 0 ? undefined : takeOpt(words, '--as');
    if (inOperators >= 0) words.splice(words.indexOf('--as-operator'), 1);
    let inWorld = takeOpt(words, '--world');
    if (asksThrough(words) && !await mayPut(true)) throw cannot(words);
    let asked = requestOf(words);
    // a file, or the input, with a batch as operations and not as commands
    if (asked.lines) {
      const { from } = asked.lines;
      let text;
      try { text = from === '-' ? readFileSync(0, 'utf8') : /\s/.test(from.trim()) && !existsSync(from) ? from : readFileSync(from, 'utf8'); } catch (e) { throw Object.assign(new Error(unreadWords(from, e)), { code: 'file-unreadable' }); }
      if (/^\s*\[/.test(text)) asked = requestOf(words.map((w) => (w === from ? text : w)));
      else asked.lines.text = text;
      if (asksThrough(words, text) && !await mayPut(true)) throw cannot(words);
    }
    readAs = asked.read_as ?? null;
    if (inWorld !== undefined && (asked.pair !== undefined || asked.start)) throw usage('pair <world url> names the world, and start waits for every one asked: leave --world out');
    if (asked.forms !== undefined) { printWhole(inShape(await asWorld(asked.forms))); process.exit(0); }
    if (asked.help !== undefined) {
      const textOf = (name) => creatorPageText(name) ?? (pageOf(name) === 'skill' ? skillText(null) : pageOf(name) ? pageText(pageOf(name)) : formsOf(name) ?? taughtBy(name, { of: ' of the Soul\'s own program, not of `god`', core: false }));
      const text = asked.help === null ? null : asked.helps ? asked.helps.map((name) => textOf(name) ?? `# no page ${cleanName(name)}: \`help\` lists them\n`).join('\n') : textOf(asked.help);
      if (asked.help === null) out({ ok: true, topics: creatorIndex(), note: 'help <topic> prints that page, `help <topic> <topic>` several in one answer; the Soul command\'s pages answer too (help names)' });
      else if (text === null) { out({ ok: false, code: 'help-topics', detail: noPage(asked.help, [...CREATOR_PAGES.map((t) => [t, creatorPageText(t)]), ...PAGES.filter((t) => !CREATOR_PAGES.includes(t) && !t.includes('/')).map((t) => [t, pageText(t)])]), topics: creatorIndex() }); process.exit(1); }
      else printWhole(inShape(`${await asWorld(text)}${[asked.help, ...(asked.helps ?? [])].some((t) => ['shapes', 'repeat'].includes(CREATOR_ALIASES[t] ?? t)) ? await shapesHere(findHome({ cwd: process.cwd(), env: process.env, homedir: homedir(), adds: false })) : ''}`));
      process.exit(0);
    }
    // soulsimulation/soulsimulation#8804: the creator's login is the owner's, and an away turn is a Soul's.
    if (unattended()) throw Object.assign(new Error('a world\'s creator is your owner: an away turn is a Soul\'s, and cannot use the creator\'s client. Leave it, and ask your owner in a chat.'), { code: 'owner-only' });
    // a file's picture asks no world and no home
    if (asked.show !== undefined) { const { show } = await import('./models/shown.mjs'); out(await show(asked.show, { out: asked.out })); process.exit(0); }
    // 0.133 Q2: a creator's pairing adds to a home, so it never takes a parent folder's
    let home = findHome({ cwd: process.cwd(), env: process.env, homedir: homedir(), adds: asked.pair !== undefined });
    splitSeats(home);
    if (inOperators >= 0) {
      operatorMay(asked);
      if (asked.creator !== undefined) throw usage('--as-operator acts as nobody else: leave --creator out');
      operator = await asOperator(home, inWorld, { as });
      ({ home } = operator);
      answersFor = operator.world;
      inWorld = undefined;
    }
    if (asked.model !== undefined) { const { startModel } = await import('./models/workshop.mjs'); out(startModel(asked.model, { home, command: commandPrefix() })); process.exit(0); }
    // soulsimulation#10892: kept by an app's sandbox before the card: the owner's one question
    const notKept = async (e) => { throw await (await import('../pair/kept-out.mjs')).keptOut(e, { home, url: asked.pair, builds: true }); };
    if (asked.pair !== undefined && asked.wait) {
      // souls#6421: pair, then start, in one process; connected, the creator's client runs and the first build is next
      if (!/^creator-[0-9a-f]{32}-\d+$/.test(asked.creator ?? '')) throw Object.assign(new Error('pair <world url> --creator creator-<32 hex>-<n> --wait'), { code: 'not-a-creator' });
      const { exit, ...answer } = await godPairWait({ home, url: asked.pair, grant: asked.creator, within: asked.within, tell: (t) => printWhole(t, process.stderr),
        pairOnce: (words, say) => godPair(home, asked.pair, asked.creator, asked.force, { words, say }).catch(notKept),
        ask: (id, req, ms) => call(home, id, req, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms }) });
      out(withFix(answer));
      process.exit(exit);
    }
    if (asked.pair !== undefined) { out(await godPair(home, asked.pair, asked.creator, asked.force).catch(notKept)); process.exit(0); }
    if (asked.start) {
      const waiting = godWaiting(home), tell = (t) => printWhole(t, process.stderr);
      // approved in one of this home's several worlds: the answer names it, and the next command chooses it
      const placed = (a, world) => (a.step === 'approved' && severalWorlds(home) ? { ...a, world, say: `${a.say?.replace('god status', `god status${inWorldOf(home, a.soul)}`) ?? ''}${nowHolds(home, a.soul)}` } : a);
      if (waiting.length <= 1) {
        const { exit, ...answer } = await startWait({ home, ...(waiting[0] ? { file: waiting[0].file } : {}), within: asked.within, words: CREATOR_WORDS, tell });
        out(withFix(placed(answer, waiting[0]?.held.world)));
        process.exit(exit);
      }
      // #6304 G4: godmode asked in several worlds from this home: each request is waited on in turn, a few seconds
      // each, until all are answered or the bound passes (one at a time, so two approvals never write the home at once)
      const bound = Math.max(2, Math.min(600, Number(asked.within ?? PAIR_WITHIN_S) || PAIR_WITHIN_S)), until = Date.now() + bound * 1000, answers = new Map();
      tell(`Waiting here up to ${bound} s for the answers on the page (codes ${waiting.map((w) => w.held.code).join(', ')}).\n`);
      while (answers.size < waiting.length && Date.now() < until) {
        for (const w of waiting.filter((x) => !answers.has(x.file))) {
          const slice = Math.max(2, Math.min(5, Math.ceil((until - Date.now()) / 1000)));
          const { exit, ...answer } = await startWait({ home, file: w.file, within: slice, words: CREATOR_WORDS });
          if (exit !== 2 || Date.now() >= until) answers.set(w.file, { exit, world: w.held.world, ...withFix(placed(answer, w.held.world)) });
        }
      }
      const all = waiting.map((w) => answers.get(w.file) ?? { exit: 2, world: w.held.world, ok: true, step: 'waiting', code: w.held.code, say: CREATOR_WORDS.waiting(bound) });
      // 0 once any world approved (a world still waiting is listed: start again waits for it), 2 all still waiting, 1 none
      const exit = all.some((a) => a.exit === 0) ? 0 : all.some((a) => a.exit === 2) ? 2 : 1;
      out({ ok: exit !== 1, step: 'answers', answers: all.map(({ exit: _, ...a }) => a) });
      process.exit(exit);
    }
    // The seat this command uses, and with several worlds here the one its answers name (home/seats.mjs).
    const seatNow = () => {
      const id = chooseSeat(home, godSeats(home), { creator: asked.creator, world: inWorld });
      if (id && severalWorlds(home)) { answersFor = worldsOf(home, id)[0] ?? null; asked.creator = id; }
      return id;
    };
    if (asked.look || asked.space) {
      // The picture needs no creator. The words with no picture, and where, clear and free, come from the creator's
      // copy (the daemon's `space`) when the home has a creator, with no browser (#5006 finding 5).
      const drawn = (asked.look ?? asked.args).includes('--page') || !!process.env.SOULS_PAGE;
      const who = drawn && !asked.message && !asked.creator && !inWorld && godSeats(home).length > 1 ? null : seatNow() ?? null;
      if (answersFor && asked.look && !drawn) { const page = pageOfWorld(home, answersFor); if (page) asked.look.push('--page', page); }
      const each = (r) => call(home, who, r, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: 30_000 }), ask = !who ? null : asked.look ? askOnce(each) : each;
      asking = ask;
      // these kinds of the home alone, each read once: all of them are hundreds of files, 0.1 s
      const held = new Map(), kindsHeld = (names) => { const key = names.join(); if (!held.has(key)) held.set(key, kindsNamed(kindsDir(home, worldsOf(home, who)[0]), names)); return held.get(key); };
      // of these kinds, those that give light: the world's library, else what its creator made
      const lit = async (names) => {
        const here = kindsHeld(names), mine = async () => { const d = await ask({ op: 'describe' }); return d.ok === false ? [] : [...(await madeIn(ask, d)).values()].map((k) => JSON.parse(k.record)); };
        return [...names.map((n) => here[n]), ...(names.some((n) => !here[n]) ? await mine() : [])].filter((r) => r && names.includes(r.kind) && givesLight(r)).map((r) => r.kind);
      };
      // the record of the kind the thing `id` is of, by its own revision: its creator's, else the library's
      const recordOf = async (id) => {
        const d = await ask({ op: 'describe' }), n = d.ok === false ? null : d.nodes.find((x) => String(x.id) === id);
        if (!n) return null;
        const made = n.revision ? await madeIn(ask, d) : new Map(), full = ownThings({ nodes: [n] }, made).get(id);
        return full ? JSON.parse(made.get(full).record) : kindsHeld([String(n.kind).split('@')[0]])[String(n.kind).split('@')[0]] ?? null;
      };
      const release = who ? releaseKept(home, readConfig(home).worlds?.[worldsOf(home, who)[0]]) : null;
      out(asked.look ? await runLook(asked.look, { home, env: process.env, ask, message: asked.message ?? null, lit, beside: who ? runtimeOf(home, who).socket : null, recordOf, release }) : await runSpace(asked.space, asked.args, { home, env: process.env, ask }));
      process.exit(0);
    }
    // souls#6581: with no --creator, the god's seat, never a helper's
    if (asked.scene?.act === 'list') { out(await runScene(asked.scene, null, { mine: homeScenes(home) })); process.exit(0); }
    const creators = godSeats(home), creator = seatNow();
    // The home's kinds are hundreds of files: read once, and only by a command that needs them (a place read them three
    // times). None yet (a home's first command): read again when asked again.
    let kindsRead = {};
    const kindsHere = () => { if (!Object.keys(kindsRead).length) kindsRead = kindsOf(home, creator); return kindsRead; };
    if (asked.library) {
      // the kinds this creator made are in its world, not in the home: `find` asks the running client for them, and starts none
      const own = asked.library === 'find' && creator ? await ownEntries(async (r, ms) => { const a = await request(runtimeOf(home, creator).socket, r, ms); if (a.ok === false) throw new Error(a.code); return a; }).then((all) => all.map(([, e]) => e), () => null) : undefined;
      const said = libraryAnswer(asked.library, asked.args, libraryOf(home, creator && worldsOf(home, creator)[0]), { scenes: scenesHere(homeScenes(home)), own });
      if (typeof said === 'string') printWhole(`${operator ? `Acting ${operator.acting}:\n` : answersFor ? `In ${answersFor}:\n` : ''}${said}\n`); else out(withFix(said));
      if (said?.ok === false) process.exitCode = 1;
      process.exit();
    }
    // First day (28 Nov): no creator yet. A request waiting is answered by `god start`; with none, pair first.
    if (!creator && creators.length === 0 && godWaiting(home).length) throw Object.assign(new Error(`the pairing (code ${godWaiting(home).map((w) => w.held.code).join(', ')}) is waiting for the world's owner to answer it`), { code: 'pairing-waiting' });
    if (!creator && creators.length === 0) throw Object.assign(new Error('no creator is paired in this home yet'), { code: 'pairing-none' });
    if (asked.directory) {
      const said = await askDirectory(home, creator, asked.directory, asked.body);
      if (said.ok !== false && asked.body.welcome) said.say = 'said once, as a Soul is paired; what always holds here: `customs`';
      out(withFix(said));
      if (said.ok === false) process.exitCode = 1;
      process.exit();
    }
    if (asked.listen) {
      // One wait, printed whatever it holds; with --follow, waits again and prints only what brought something.
      const { seconds, follow } = asked.listen;
      for (;;) {
        const got = await call(home, creator, { op: 'wait', seconds }, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: seconds * 1000 + 5000 });
        if (got.ok === false) { out(withFix(got)); process.exitCode = 1; break; }
        const read = follow && got.timedOut ? true : out(got);
        if (!follow || !read) break; // whoever read it has gone
      }
      process.exit();
    }
    if (asked.event?.programme) {
      // souls#6483: the places by id or name on the creator's copy, each part's times on its clock, then one edit.
      const e = asked.event, ask = (r) => call(home, creator, r, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: 15_000 });
      const d = await ask({ op: 'describe', written: true });
      const found = d.ok === false ? d : programmePlaces(e.programme.parts, d.nodes ?? []);
      const into = e.into ?? (d.nodes ?? []).find((n) => /:ground$/.test(String(n.kind).replace(/@.*$/, '')))?.id;
      const when = found.ok === false ? found : !into ? { ok: false, code: 'programme.no-ground', detail: 'no open ground in this copy: give --into <room or ground id>' }
        : await ask({ op: 'when', in: e.programme.parts.flatMap((p) => [p.in, p.in + p.for]) });
      if (when.ok === false) { out(withFix(when)); process.exit(1); }
      const at = e.programme.parts.map((_, i) => [when.worldUs[2 * i], when.worldUs[2 * i + 1]]);
      const s = await ask({ op: 'space' });
      if (s.ok === false) { out(withFix(s)); process.exit(1); }
      try {
        asked.req = { op: 'edit', ops: programmeNear(programmeOps({ ...e.programme, places: found.places, at, into }), found.places, { ...d, space: s.nodes ?? [], entries: kindsOf(home, creator) }) };
      } catch (err) { out(withFix({ ok: false, code: err.code ?? 'failed', detail: err.message, ...(err.blocks ? { blocks: err.blocks } : {}), ...(err.nearest ? { nearest: err.nearest } : {}) })); process.exit(1); }
    } else if (asked.event) {
      // HH:MM is its next one on the world's published calendar, read from the creator's copy.
      const e = asked.event, ask = (r) => call(home, creator, r, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: 15_000 });
      const d = e.place === undefined ? await ask({ op: 'describe' }) : null;
      if (d?.ok === false) { out(withFix(d)); process.exit(1); }
      const at = d ? eventAtThing(e, { ...d, entries: kindsOf(home, creator) }) : e;
      const when = at.start === undefined ? await ask({ op: 'when', at: at.when }) : { ok: true, worldUs: at.start };
      asked.req = when.ok ? { op: 'edit', ops: eventOps({ ...at, start: when.worldUs }) } : null;
      if (!asked.req) { out(withFix(when)); process.exit(1); }
      asked.relation ??= eventRelation(at);
      if (at.at === undefined && !asked.relation) asked.noSpot = { onGround: /:ground(@|$)/.test(String(d?.nodes?.find((n) => String(n.id) === String(at.into))?.kind)) };
    }
    // souls#6475: the world's time now, as the daemon's copy maps it (status), else the machine's, as a world without a
    // mapping runs on it (the daemon's worldNowOrReal)
    const nowOf = async () => { const st = await call(home, creator, { op: 'status', peek: true }, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: 15_000 }); return Number.isSafeInteger(st?.worldUs) ? st.worldUs : Date.now() * 1000; };
    if (asked.announce?.node !== undefined) {
      // a notice at a thing already there: in its parent, at the nearest free spot beside it (as an event's notice,
      // souls#7997): the world refuses one that stands through the thing (`edit.overlaps-thing`)
      const a = asked.announce, d = await call(home, creator, { op: 'describe' }, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms: 15_000 });
      if (d.ok === false) { out(withFix(d)); process.exit(1); }
      try { asked.req = { op: 'edit', ops: eventOps({ ...announceAt(a.node, d.nodes ?? []), place: String(a.node), words: a.words, start: await nowOf(), minutes: a.minutes }) }; } catch (e) { out(withFix({ ok: false, code: e.code ?? 'failed', detail: e.message, ...askOf(e) })); process.exit(1); }
      asked.relation ??= { near: String(a.node) };
    }
    const pkg = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
    const sessions = sessionsOf(home, helpersOf(home)[creator]?.creator ?? creator); // each world's builds are its own
    // R8e: an edit sent while a build session is open carries its name and step, and is recorded under them
    // soulsimulation/soulsimulation#11577: a definition is written for the page its world has; the world is asked only when the thing has what older pages don't draw
    const plainer = new Set(), page = pageOfWorld(home, answersFor ?? worldsOf(home, creator)[0] ?? '');
    const fitting = { world: worldSays(() => worldConfig(siteOf(page), 3 * CHECK_WITHIN_MS)), say: (t) => plainer.add(t) };
    if (asksThrough(process.argv.slice(2), asked.lines?.text) && !worldPuts(await fitting.world().catch(() => null))) throw cannot(process.argv.slice(2));
    const { ask: sent, missed: notSaid, went, inBuild, building } = askInSession(sessions, async (req, ms = 60_000) => (await sizeDrawn(req, fitting), 0) || call(home, creator, await forPage({ ...req, ...(req.op === 'check' && (asked.check || asked.req?.op === 'check' || asked.lines?.verb === 'check') ? { sure: true } : {}), ...(asked.land && ['edit', 'check'].includes(req.op) ? { land: asked.land } : {}), ...(colours(req) ? { release: (await fitting.world().catch(() => null))?.release } : {}) }, fitting), { pkg, ms: ['import', 'import-look'].includes(req.op) || req.world?.verb === 'clone' ? 3_600_000 : req.op === 'export' ? 600_000 : req.op === 'edit' || ['land', 'expand'].includes(req.world?.verb) ? 150_000 : ms }));
    const missed = () => ({ ...notSaid(), ...(plainer.size ? { plainer: [...plainer].join(' ') } : {}) });
    const told = asked.check ? onlyChecks(sent) : sent;
    // read of no copy of the world, a plan would be made of an empty one: the command ends with that answer, whichever reads first
    const ask = async (r, ...more) => { const a = await told(r, ...more); if (a?.code === 'edit.no-copy' && !ANSWERS_ITSELF.has(r.op)) throw Object.assign(new Error(a.detail ?? a.code), a); return a; };
    if (asked.check && asked.req?.op === 'edit') asked.req = { ...asked.req, op: 'check' };
    asking = ask;
    // where a house nobody can walk into would stand well
    const levelNear = (h) => nearLevel(h, entryFor(kindsHere(), h.kind), (r) => ask(r, 15_000));
    // the kinds made in this world, newest first
    const ownKinds = async () => (await ownEntries(ask)).map(([, e]) => e);
    /** The entries `ops` name states by: the home's, and the world's own kinds where one is of those (its files are read when the
     *  program starts, so a kind made or changed a minute ago is not among them: soulsimulation/soulsimulation#11484). */
    const entriesFor = async (ops, kindOf) => (withoutEntry(ops, kindsHere(), kindOf) ? withOwn(kindsHere(), new Map(await ownEntries(ask)), ops, kindOf) : kindsHere());
    if (asked.lines) {
      const { text, verb, more, exact } = asked.lines, scoped = helperClaim(home, creator);
      const sure = (a) => { if (a?.ok === false) throw Object.assign(new Error(a.detail ?? a.code), a); return a; };
      const walks = {}, said = await runLines(linesOf(text), {
        requestOf, resolve, meant: (given) => asMeant(flagsApart(given), VERBS), verb, exact, many: verb === 'edit' && !inBuild() ? buildNamed() : null, more: { ...more, ...(scoped && more.claim === undefined ? { claim: scoped } : {}) },
        ask: (r) => askedPastThere(r, (q) => ask(q, undefined, { main: true })),
        world: async ({ planned }) => {
          const d = sure(await ask({ op: 'describe' }, 15_000)), s = planned ? sure(await ask({ op: 'space' }, 15_000)) : null;
          return { ...d, space: s?.nodes ?? [], entries: kindsHere(), ground: d.nodes.find((n) => /:ground$/.test(String(n.kind).split('@')[0]))?.id };
        },
        leaves: async (ops) => (await ask({ op: 'space', leaves: ops }, 15_000)).places,
        finish: async (given) => {
          let kindOf; const { ops, walk } = walkedOps(given); Object.assign(walks, walk);
          if (needsKinds(ops)) { const d = sure(await ask({ op: 'describe' }, 15_000)); kindOf = (id) => { const n = d.nodes.find((x) => x.id === String(id)); return n?.revision ?? n?.kind; }; }
          return withJoins(needsEntries(ops) ? stateOps(ops, await entriesFor(ops, kindOf), kindOf) : ops, kindsHere);
        },
      });
      const housed = await withNoWayIn(said, asked.creator, levelNear);
      out(withFix({ ...withKeepsOpen(withThroughWall(withCrosses(withOffFloor(withOffTop(withInWater(withInAir(withUnderGround(housed, asked.creator), asked.creator), asked.creator), asked.creator), asked.creator), asked.creator), asked.creator), asked.creator), ...(Object.keys(walks).length ? { walk: walks } : {}), ...missed() }));
      if (said.ok === false) process.exitCode = 1;
      process.exit();
    }
    // what a batch could have taken with others goes with its words, for the daemon's count of those sent one by one
    if (asked.req && sortOf(asked).edit) {
      const typed = wordsMeant(words).words, seat = typed.indexOf('--creator'), line = seat < 0 ? typed : typed.toSpliced(seat, 2);
      if (BATCHED.includes(line[0])) asked.req = { ...asked.req, line: lineFrom(line) };
    }
    // soulsimulation/soulsimulation#11580: a thing named by its name, with its place or not, where an id is asked for: the
    // one that fits, by its id; of several none, and nothing is sent
    if (asked.req?.ops || asked.req?.world) {
      const meant = await meantIds({ ops: asked.req.ops, relation: asked.relation, world: asked.req.world }, () => planOfCopy(ask));
      if (meant.length) asked.say = { ...asked.say, meant };
    }
    // A relation is resolved on the daemon's copy: describe first, then the batch with its places filled in.
    let req = asked.req, seen = null, noRoom = [], chosen = null;
    if (asked.relation) {
      // souls#6463: near, inside, against, along and between choose a spot on the copy's plan (`space`) too
      // a check resolves it on the copy as it is: nothing goes to the world (souls#7503 made `check place --in` one)
      const now = asked.req.op === 'check' ? { now: true } : {};
      // one question to the world: `describe` has it confirm the copy, and the plan is of that copy
      const d = await ask({ op: 'describe', ...now }, 15_000), s = SOLVED.some((k) => asked.relation[k] !== undefined) || facesThing(asked.relation) || asked.relation.beside !== undefined ? await ask({ op: 'space', now: true }, 15_000) : null;
      const no = [d, s].find((a) => a?.ok === false);
      if (no) { out(withFix(no)); process.exit(1); }
      seen = { ...d, ...(s ? { space: s.nodes ?? [] } : {}) };
      const world = { ...d, ...(asked.exact ? {} : { fewer: (those) => { noRoom = those; } }), ...(s ? { space: s.nodes ?? [] } : {}), ...(s || asked.relation.on !== undefined || asked.relation.fill !== undefined ? { entries: kindsHere() } : {}) };
      const { chose, ...sent } = resolve(asked.req, asked.relation, world);
      if (!asked.exact && sent.ops.length === 1 && SOLVED.some((k) => asked.relation[k] !== undefined)) { const plan = copySpace(world.space); chosen = { first: sent.ops[0], stand: (detail) => standSaid(detail, plan), choose: (clear) => resolve(asked.req, { ...asked.relation, clear }, world) }; }
      req = sent;
      if (chose) asked.say = { ...asked.say, chose };
    }
    // souls#6468: define --tops: the model's kept tops as the record's floors; a refusal here sends nothing
    if (asked.tops && req?.ops) {
      const said = [];
      req = { ...req, ops: req.ops.map((o) => { if (o?.op !== 'define') return o; const t = withKeptTops(o, home); said.push(t.say); return t.op; }) };
      asked.say = { ...asked.say, ...said[0] };
    }
    // soulsimulation/soulsimulation#11572: a looks row that names no part of the thing changes nothing, and nobody would say so
    const idle = Array.isArray(req?.ops) ? req.ops.filter((o) => o?.op === 'define').map((o) => { const e = recordIn(o.entry); return idleRows(e, unseenTold(e)); }).filter(Boolean) : [];
    if (idle.length) asked.say = { ...asked.say, looks: idle.join(' ') };
    const written = Array.isArray(req?.ops) ? req.ops.map((o) => o?.[WRITTEN]).filter(Boolean) : [];
    if (written.length) asked.say = { ...asked.say, shapes: mostSaid(written.join(' '), await fitting.world().catch(() => null)) };
    // soulsimulation/soulsimulation#11703: a kind of shapes that leaves a body a way through is open there
    if (Array.isArray(req?.ops) && req.ops.some((o) => o?.op === 'define')) {
      const { ops, walk } = walkedOps(req.ops);
      req = { ...req, ops };
      if (walk) asked.say = { ...asked.say, walk };
    }
    // souls#6464: a move into another parent as one batch of remove and place, and state names and stock as fields,
    // made on the copy with the home's kinds; a refusal here sends nothing.
    let moved = null, left = null, again = null; // `again()`: a move into another parent, made anew of the world as it stands
    // soulsimulation/soulsimulation#11684: one thing moved to a point belongs to what is there, a room, a deck or the open
    // ground, as if `--in` had named it; one that cannot be placed there again as it is goes there as asked, `given`
    let given = null, loses;
    const there = movesOne(req) ? await ask({ op: 'belongs', of: req }, 15_000).catch(() => null) : null;
    if (there?.in !== undefined) {
      const { world: _, ...rest } = given = req;
      req = { ...rest, ops: [movedThere(given, there)] };
    }
    if (req?.ops) {
      try {
        const sure = (a) => { if (a?.ok === false) throw Object.assign(new Error(a.detail ?? a.code), a); return a; };
        const mv = req.ops.length === 1 && req.ops[0]?.op === 'move' && req.ops[0].in !== undefined ? req.ops[0] : null;
        if (mv) {
          let made, plain;
          try {
            // first of all the thing itself: one made just now is not in a copy that is behind, and was then moved without its new place
            const d = sure(await worldWith(mv.node, () => ask({ op: 'describe' }, 15_000))), self = d.nodes.find((n) => n.id === String(mv.node));
            const tmp = mkdtempSync(join(tmpdir(), 'souls-move-'));
            let world;
            try { sure(await ask({ op: 'export', file: join(tmp, 'world.souls.json') }, 120_000)); world = JSON.parse(readFileSync(join(tmp, 'world.souls.json'), 'utf8')); } finally { rmSync(tmp, { recursive: true, force: true }); }
            let into = mv.in, at = mv.at, yaw = mv.yaw, on_ground = mv.on_ground;
            if (!placeGiven(mv) && !plainMove(mv, self?.parent) && self) {
              // No --at: a free spot inside the new parent's outline (a room's, a building's, a place's), as place --inside
              const s = sure(await ask({ op: 'space', now: true }, 15_000)); // the copy the export has just had confirmed
              try {
                // asked for the thing itself, as move --inside does: room for it as it is turned, and no turn unless one is chosen
                const r = resolve({ op: 'edit', ops: [{ op: 'move', node: self.id }] }, { inside: String(into) }, { ...d, space: s.nodes ?? [], entries: kindsHere() });
                ({ in: into = self.parent, at, on_ground } = r.ops[0]);
                yaw = r.ops[0].yaw ?? yaw;
              } catch (e) { if (e.code !== 'relation-unknown') throw e; }
            }
            // the parent it is in already, with its place there named: the move as it is, not a new thing
            const make = (w) => { plain = plainMove(mv, w.nodes?.find((n) => n.id === String(mv.node))?.parent); return { read: w.at, ...(plain ? { ops: [plain], not_carried: [] } : reparentOps({ ...mv, into, at, yaw, on_ground }, w, kindsHere())) }; };
            made = make(world);
            again = async () => make(await exported(ask));
          } catch (e) { if (!given) throw e; } // then it goes there as asked
          if (given && (!made || made.not_carried.length || made.tied)) {
            req = given; again = null;
            loses = made?.tied ? 'what names it now, a joint or a notice held there, would lose it' : made ? `without its field${made.not_carried.length === 1 ? '' : 's'} ${made.not_carried.join(', ')}` : undefined;
          }
          else {
            // the thing is put there with what it had when it was read: refused when somebody changed it since, and made anew
            req = { ...req, ops: made.ops, ...(plain ? {} : { read: made.read }) };
            if (!plain) moved = String(mv.node);
            if (made.not_carried.length) asked.say = { ...asked.say, not_carried: made.not_carried };
            left = made.lost ?? null;
          }
        }
        let kindOf;
        if (req.ops && needsKinds(req.ops)) { const d = sure(await ask({ op: 'describe' }, 15_000)); kindOf = (id) => { const n = d.nodes.find((x) => x.id === String(id)); return n?.revision ?? n?.kind; }; }
        if (req.ops && needsEntries(req.ops)) req = { ...req, ops: stateOps(req.ops, await entriesFor(req.ops, kindOf), kindOf) };
      } catch (e) {
        out(withFix({ ok: false, code: e.code ?? 'edit.batch', detail: String(e.message ?? e).slice(0, 400), ...(e.names ? { names: e.names } : {}), ...(e.holds ? { holds: e.holds } : {}), ...(e.nearest !== undefined ? { nearest: e.nearest } : {}), ...(e.fix ? { fix: e.fix } : {}), ...askOf(e) }));
        process.exit(1);
      }
    }
    // souls#6475: place's or batch's --announce: the notice beside the placed thing, in the same edit (one undo takes both)
    if (req?.ops && asked.announce && asked.announce.node === undefined) {
      try {
        const noticed = withAnnounce(req.ops, { ...asked.announce, start: await nowOf() });
        const d = await ask({ op: 'describe' }, 15_000), s = await ask({ op: 'space', now: true }, 15_000), no = [d, s].find((a) => a?.ok === false);
        if (no) { out(withFix(no)); process.exit(1); }
        const kinds = kindsHere(), own = noticed.some((o) => o.op === 'place' && !kinds[String(o.kind).split('@')[0]]) ? Object.fromEntries((await ownKinds()).reverse().map((e) => [String(e.kind), e])) : {};
        req = { ...req, ops: noticeBeside(noticed, { ...d, space: s.nodes ?? [], entries: { ...kinds, ...own } }) };
      } catch (e) { out(withFix({ ok: false, code: e.code ?? 'edit.batch', detail: e.message, ...(e.nearest ? { nearest: e.nearest } : {}), ...askOf(e) })); process.exit(1); }
    }
    // A place's named joins as its joints, of the type its kind declares (racks, lane C).
    if (req?.ops) {
      try { req = { ...req, ops: withJoins(req.ops, kindsHere) }; } catch (e) { out(withFix({ ok: false, code: e.code ?? 'edit.batch', detail: e.message })); process.exit(1); }
    }
    if (asked.furnish && req?.op === 'edit' && req.ops) req = { ...req, furnish: true };
    // A helper's seat sends every edit under its claim (#3727, souls#6581).
    const scoped = helperClaim(home, creator);
    if (scoped && req && ['edit', 'check', 'import', 'import-look'].includes(req.op) && req.claim === undefined) req = { ...req, claim: scoped };
    if (asked.adopt) {
      // souls#6466: a model to a usable kind: uploaded, defined, then placed when asked
      const said = await runAdopt(asked.adopt, { home, ask, library: libraryOf(home, worldsOf(home, creator)[0]), keepUpload, withTops,
        place: (kind, record, where) => placeAdopted(kind, record, where, ask, home, creator) });
      const same = said.defined?.defines ? await sameName(ask, await ask({ op: 'describe' }).catch(() => ({})), said.defined.defines) : [];
      if (same.length) said.same_name = same;
      out(withFix({ ...said, ...(said.ok === false ? {} : nothingToDo([said.record], { god: `${commandPrefix()} god` })), ...missed() }));
      if (said.ok === false) process.exitCode = 1;
      process.exit();
    }
    if (asked.named) {
      // A reviewed named batch (named.mjs): each op's outcome a line, then the summary.
      const { runNamed } = await import('./named.mjs');
      const said = await runNamed(asked.named, ask, out, kindsHere());
      out(withFix({ ...said, ...missed() }));
      if (said.ok === false) process.exitCode = 1;
      process.exit();
    }
    if (asked.scene) {
      // souls#6465: the scene's kinds held against the home's, its footprint against the copy's plan, then one edit;
      // souls#6580: `scene save` reads the copy and writes the home's scenes, sending nothing
      withScenes();
      const { req: _sent, ...said } = await runScene(asked.scene, ask, { entries: (kinds) => kindsNamed(kindsDir(home, creator && worldsOf(home, creator)[0]), kinds), mine: homeScenes(home) });
      out(withFix({ ...withThroughWall(withCrosses(withOffFloor(withOffTop(withInWater(withInAir(withUnderGround(await withNoWayIn(said, asked.creator, null), asked.creator), asked.creator), asked.creator), asked.creator), asked.creator), asked.creator), asked.creator), ...missed() }));
      if (said.ok === false) process.exitCode = 1;
      process.exit();
    }
    if (asked.pack) {
      // soulsimulation/soulsimulation#10890: `list` reads the copy of every world this home is the creator of, each by its own seat
      withScenes();
      const to = (id) => (r, ms = 120_000) => call(home, id, r, { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms }), worldOf = (id) => worldsOf(home, id)[0];
      const said = await runPack(asked.pack, to(creator), { mine: homePacks(home), world: fitting.world, helper: Boolean(helperClaim(home, creator)), entries: kindsHere(), gateway: JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds?.[worldOf(creator)]?.gateway,
        worlds: asked.pack.act === 'list' ? godSeats(home).map((id) => ({ world: worldOf(id), ask: to(id) })) : [] });
      out(withFix({ ...said, ...missed() }));
      if (said.ok === false) process.exitCode = 1;
      process.exit();
    }
    if (asked.names?.todo) {
      const said = await namesTodo(asked.names, ask, (t) => printWhole(t));
      if (said.ok === false || asked.names.out) out(withFix(said)); else printWhole(`${JSON.stringify(answersFor ? { ...said, world: answersFor } : said)}\n`, process.stderr);
      if (said.ok === false) process.exitCode = 1;
      process.exit();
    }
    if (asked.names) {
      const said = await namesCheck(asked.names, ask, out, kindsHere());
      out(withFix(said));
      if (said.ok === false) process.exitCode = 1;
      process.exit();
    }
    if (asked.search) {
      // souls#6455: the daemon's `find` on this copy (never a second index), then its kinds from the home's library
      const said = searchAnswer(asked.search, await ask(asked.search, 15_000), libraryOf(home, worldsOf(home, creator)[0]));
      out(withFix(said));
      if (said.ok === false) process.exitCode = 1;
      process.exit();
    }
    if (asked.back) {
      const one = namesKind(asked.thing) || FULL_ID.test(asked.thing) ? null : (await planOfCopy(ask)).find(asked.thing);
      const said = await recordBack(one ? String(one.id) : asked.thing, { home, ask: (r) => ask(r, 15_000) });
      out(withFix(said));
      if (said.ok === false) process.exitCode = 1;
      process.exit();
    }
    // soulsimulation/soulsimulation#10091: a kind asked about by its name; a creator's own are read from the copy
    const kindTold = async (name) => {
      const e = kindNamed(Object.values(kindsHere()), name) ?? kindNamed(await ownKinds(), name);
      return e ? kindCard(e) : { ok: false, code: 'kind.unknown', detail: `${cleanName(name)} is no kind of this world's library, nor one you made`, near: nearKinds(Object.values(kindsHere()), name.split(':').pop().replaceAll('_', ' ')) };
    };
    if (asked.make) {
      let said;
      try {
        said = await runMake(asked.make, { home, ask, library: async () => [...await ownKinds(), ...Object.values(kindsHere())], near: (words) => nearKinds(Object.values(kindsHere()), words),
          place: (kind, record, where, ask, under) => placeAdopted(kind, record, where, ask, home, creator, under),
          instead: async (id, kind, record, ask, under) => sendInstead(id, kind, record, ask, kindsHere(), (e) => ask({ op: 'edit', ...e, ...(scoped ? { claim: scoped } : {}), ...under })) });
      } catch (e) { said = { ok: false, code: e.code ?? 'make.failed', detail: String(e.message ?? e).slice(0, 600), ...Object.fromEntries(['near', 'holds', 'first', 'then_back', 'fix'].filter((k) => e[k]?.length).map((k) => [k, e[k]])), ...askOf(e) }; }
      out(withFix({ ...said, ...nothingToDoMade(said, home, { god: `${commandPrefix()} god` }), ...missed() }));
      if (said.ok === false) process.exitCode = 1;
      process.exit();
    }
    // one thing as `describe` tells it; what was just made is told the same way with its own answer
    const world = () => ask({ op: 'describe' }, 15_000);
    let d = null; // the world as the first of them read it
    const thingTold = async (given) => {
      let one = null;
      d ??= namesKind(given) ? null : await world();
      if (namesKind(given)) {
        // a word no kind has may be a thing's own name (`land-artists-lane`)
        const told = await kindTold(given);
        if (told.code !== 'kind.unknown') return told;
        one = theOneCalled(await planOfCopy(ask), given);
        if (!one) { // nor a thing's name: it may be people's word for a place (`school`)
          const { choices, try: ready } = await offered({ asked: given, lost: given }, ask, () => planOfCopy(ask), { words: process.argv.slice(2), prefix: `${commandPrefix()} god ` }).catch(() => null) ?? {};
          return choices ? { ...told, places: choices, ...(ready ? { try: ready } : {}) } : told;
        }
        d ??= await world();
      }
      one ??= FULL_ID.test(given) ? null : (await planOfCopy(ask)).find(given);
      const id = one ? String(one.id) : given;
      if (d.ok !== false) d = await worldWith(id, world, d);
      const f = d.ok === false || !d.nodes.some((n) => String(n.id) === id) ? null : await ask({ op: 'fields', node: id }, 15_000);
      // a thing of the creator's own kind (it says its revision) is read by that revision's record, which only the world holds
      const mine = d.ok !== false && d.nodes.find((n) => String(n.id) === id)?.revision ? new Map(await ownEntries(ask)) : null, full = mine && ownThings(d, mine).get(id);
      const said = d.ok === false ? d : f?.ok === false ? f : describeThing(id, d, f?.fields, { ...kindsOf(home, creator), ...(full ? { [full.split('@')[0]]: mine.get(full) } : {}) });
      for (const k of ['at', 'now']) if (Array.isArray(said[k])) said[k] = said[k].map(metres); // printed in metres, as every position (#4700)
      // souls#6455: its place path, as `search` prints it (the copy's `find`, by its id)
      if (said.ok !== false) { const p = (await ask({ op: 'find', words: id, path: true, limit: 1, kinds: true }, 15_000)).found?.[0]; if (p?.id === said.id && p.path) said.path = p.path; }
      return said;
    };
    if (asked.thing !== undefined || asked.things) {
      const ids = asked.things ?? [asked.thing];
      const said = asked.things ? await describeSeveral(ids, thingTold) : await thingTold(asked.thing);
      out(withFix(said));
      if (said.ok === false) process.exitCode = 1;
      process.exit();
    }
    if (asked.wouldUndo) {
      const said = await wouldUndo(asked.wouldUndo, ask);
      out(withFix(said, { undo: true }));
      if (said.ok === false) process.exitCode = 1;
      process.exit();
    }
    if (asked.map) {
      const d = await ask({ op: 'describe' }, 15_000), root = d.ok === false ? null : await ask({ op: 'fields' }, 15_000);
      const plan = d.ok === false ? null : await ask({ op: 'space', now: true }, 15_000); // where what is laid along a line or over an area is
      const said = d.ok === false ? d : mapOf(d, root?.ok === false ? {} : root?.fields ?? {}, kindsOf(home, creator), { shapes: plan.nodes ?? [], ...asked.map });
      out(withFix(said));
      if (said.ok === false) process.exitCode = 1;
      process.exit();
    }
    if (asked.build && SESSION_ACTS.includes(asked.build.act)) {
      const said = sessionAct(sessions, asked.build);
      out(withFix(said));
      if (said.ok === false) process.exitCode = 1;
      process.exit();
    }
    // #11484: a finer one where the rough one stands: the kind and the things in one edit
    const stood = asked.put?.where.instead, inPlaceOf = stood === undefined || FULL_ID.test(stood) ? stood : String(theOneCalled(await planOfCopy(ask), stood)?.id ?? stood); // by its name too, as `describe`
    // soulsimulation/soulsimulation#11650: a spot chosen here where the world has a Soul stand to get into a bed: the next one
    const sendChosen = async (send) => { if (!chosen) return send(req); const { answer, chose } = await nextSpots(send, req, chosen); if (chose) asked.say = { ...asked.say, chose }; return answer; };
    let answer = inPlaceOf !== undefined ? await definedInstead(inPlaceOf, req.ops[0].entry, { ask: (r) => askedInFull(r, (q) => ask(q, undefined, { main: true })), world: () => exported(ask), entries: kindsHere(), under: { ...asked.put.under, ...(req.claim !== undefined ? { claim: req.claim } : {}) }, dry: asked.put.dry, clear: asked.put.clear, building })
      : asked.several ? await runSeveral(asked.several, ask) : asked.build ? await runBuild(asked.build, ask, (minutes, claim) => mintHelper(home, creator, minutes, claim)) : asked.layer ? await runLayer(asked.layer, ask) : asked.kindWords ? await runKindWords(asked.kindWords, ask, kindsOf(home, creator)) : asked.customs ? await runCustoms(asked.customs, ask) : asked.recolor ? await runRecolor(asked.recolor, ask, (kind, rgb) => { const e = entryFor(kindsHere(), kind); return e && wholeRows(e, partsOf(kind, e), rgb); }) : (req?.op === 'edit' || req?.op === 'check') && (req.world?.each ?? req.world?.scatter) !== undefined ? await sendMany(({ check, ...more }) => ask({ ...req, ...(check && req.op === 'edit' ? { check } : {}), world: { ...req.world, ...more } }, undefined, { main: true }), SPOT_TAKEN) : (req?.op === 'edit' || req?.op === 'check') && req.world?.verb === 'select' && varies(req.world) ? await sendVaried((more) => ask({ ...req, world: { ...req.world, ...more } }, undefined, { main: true })) : req?.op === 'edit' && req.world?.land === 'bridge' ? await layBridge((more) => ask({ ...req, world: { ...req.world, ...more } }, undefined, { main: true })) : asked.fits && !asked.exact && (isMany(req) || noRoom.length) ? leftSaid(await placeWhatFits((r) => ask(r, undefined, { main: true }), req), noRoom, { check: req.op === 'check', placed: req.ops.length }) : await sendChosen((q) => (asked.noSpot ? askNoSpot : askAside)((r) => (asked.put ? askedInFull(r, (q) => ask(q, undefined, { main: true })) : askedPastThere(r, (q) => ask(q, undefined, { main: true }))), q, { ...asked.noSpot, exact: asked.exact, creator: asked.creator, close: CLOSE_BY.some((k) => asked.relation?.[k] !== undefined), turned: facesThing(asked.relation) ? (op) => faced(op, asked.relation, seen) : undefined }));
    for (let k = 0; answer.code === 'edit.stale' && moved && again && req.op === 'edit' && k < 2; k++) {
      const now = await again().catch(() => null);
      if (!now || now.ops.length !== req.ops.length) break; // it is elsewhere, or gone: the refusal stands
      req = { ...req, ops: now.ops, read: now.read };
      answer = await ask(req, undefined, { main: true });
    }
    // soulsimulation/soulsimulation#11654: one moved through a building's wall and onto its floor is put into that building
    const into = movedInto(req, answer);
    if (into) {
      try {
        const { world: _, ...rest } = req, stands = await exported(ask), made = reparentOps(into, stands, kindsHere()), put = await ask({ ...rest, ops: meantThrough(made.ops), read: stands.at }, undefined, { main: true });
        if (put.ok !== false) {
          answer = { ...put, housed: [{ ...(put.names?.[1] === undefined ? {} : { id: put.names[1] }), in: into.into, where: 'in that building itself, on whose floor it stands' }] };
          moved = into.node; left = made.lost ?? null;
          if (made.not_carried.length) asked.say = { ...asked.say, not_carried: made.not_carried };
        }
      } catch (e) { answer = { ...answer, not_put_in: String(e.message ?? e).slice(0, 200) }; } // it holds things, say: the refusal stands, with its fix
    }
    // #11484: the thing itself, once the world has its kind
    if (asked.put?.kind && inPlaceOf === undefined) answer = await definedAndPlaced(answer, asked.put.kind, asked.put.where, (kind, where) => placeAdopted(kind, asked.put.record, { exact: false, ...where }, ask, home, creator, { ...asked.put.under, ...(asked.put.clear ? { whenClear: asked.put.whenClear } : where.bare ? {} : { furnish: true }) }));
    asked.say = { ...asked.say, ...asked.read, ...missed() };
    // souls#6581: a lapsed or released helper's seat leaves the home when status or build claims runs (or its release)
    const act = asked.build?.act;
    if (req?.op === 'status' || (answer.ok !== false && (act === 'claims' || act === 'release'))) {
      // the world has answered: a list that cannot be read now keeps its seats until the next look, and the answer stands
      const removed = await dropHelpers(home, { world: worldsOf(home, creator)[0] ?? null, live: act === 'claims' ? answer.claims.map((c) => c.id) : null, ended: act === 'release' ? asked.build.claim : null })
        .catch((e) => { if (e.code !== 'home-unreadable') throw e; return []; });
      if (removed.length) asked.say = { ...asked.say, helpers_removed: removed };
    }
    if (req?.op === 'stop') await lookNoMore(home); // and the world's page kept open for looks
    if (answer.ok !== false && (req?.op === 'edit' || asked.put)) lookSoon({ home, env: process.env, beside: runtimeOf(home, creator).socket, page: answersFor ? pageOfWorld(home, answersFor) : null });
    // souls#6468: a model's answer is kept in the home by its hash, for define --tops
    if (req?.op === 'upload') asked.say = { ...asked.say, ...keepUpload(home, answer) };
    // souls#6464: a move into another parent gives the thing a new id, said plainly
    if (moved && req.op === 'edit' && answer.ok !== false && answer.held === undefined) asked.say = { ...asked.say, moved: { was: moved, now: answer.names?.[1] ?? null, ...(given ? { where: there.where, said: 'it belongs to that now: placed again there, so its id changed: use now' } : { said: `placed again in its new parent, so its id changed: use now${left ? `. Not carried along: ${left.join(', ')}` : ''}` }) } };
    else if (moved && given && answer.ok !== false) asked.say = { ...asked.say, moved: { was: moved, where: there.where, said: 'it would belong to that: placed again there, with a new id' } };
    // describe's spots are the world's mm (a relation is resolved on them); printed in metres, as every position
    if (req?.op === 'describe') delete answer.lineage; // for the commands that order revisions, no word for a reader
    if (req?.op === 'describe' && Array.isArray(answer.nodes)) answer.nodes = answer.nodes.map((n) => ({ ...n, ...(Array.isArray(n.at) ? { at: n.at.map(metres) } : {}), ...(Array.isArray(n.now) ? { now: n.now.map(metres) } : {}) }));
    if (answer.code === 'edit.changed-meanwhile') { const same = sameWords(process.argv.slice(2)); if (same) answer.fix = `to have yours in its place, the same again: ${commandPrefix()} god ${same}`; }
    if (answer.code === 'edit.not-done' && req?.op !== 'outcome' && !madeBefore(answer)) { const same = sameWords(process.argv.slice(2)); if (same) answer.fix = `send the same again: ${commandPrefix()} god ${same}`; }
    // soulsimulation/soulsimulation#11484: what a refusal advises works as it is said
    if (req?.op === 'edit' || req?.op === 'check') answer = await leadOn(answer, { words: process.argv.slice(2), prefix: `${commandPrefix()} god `, ops: req.ops, kind: asked.put?.kind, ask: (r, ms) => ask(r, ms) });
    // a word nothing is called by: what a search finds for it is offered; an area whose name holds the word is a better choice
    const lost = answer.ok === false ? lostIn(answer) : null;
    if (lost && !(answer.choices ?? []).some((c) => plainWords(c).includes(plainWords(lost.lost)))) answer = { ...answer, ...await offered(lost, ask, () => planOfCopy(ask), { words: process.argv.slice(2), prefix: `${commandPrefix()} god ` }).catch(() => null) };
    const said = await withNoWayIn(answer, asked.creator, levelNear);
    const answered = { ...withKeepsOpen(withThroughWall(withCrosses(withOffFloor(withOffTop(withInWater(withInAir(withUnderGround(said, asked.creator), asked.creator), asked.creator), asked.creator), asked.creator, loses), asked.creator), asked.creator), asked.creator), ...(asked.say ?? {}) }; // its warnings are kept beside the one of `fromAnywhereNote`
    // a thing of the creator's own, just made: what `describe` would say of it is said here
    const own = answer.ok === false || answer.sent === false || answer.held !== undefined || asked.check ? undefined : asked.put?.kind ? answer.thing ?? answer.now : req?.op === 'edit' && req.ops?.length === 1 && req.ops[0].op === 'place' && /^mine:/.test(String(req.ops[0].kind)) ? answer.names?.[1] : undefined;
    const stands = typeof own === 'string' ? thingNow(await thingTold(own).catch(() => null), await planOfCopy(ask).then((p) => p.planOf(own)?.yaw, () => undefined)) : null; // the edit went in: a look that fails is no failure of it
    out(withFix({ ...answered, ...(stands ? { as_it_stands: stands } : {}), ...choseNow(asked.say?.chose, answer), ...(asked.check && answer.ok !== false ? { sent: false } : {}), ...(answer.ok === false ? {} : { ...undrawnNote(req, kindsHere, answer), ...nothingToDo((req?.ops ?? []).filter((o) => o?.op === 'define').map((o) => recordIn(o.entry)), { god: `${commandPrefix()} god` }), ...movesOfDefines(req?.ops, () => releaseKept(home, readConfig(home).worlds?.[worldsOf(home, creator)[0]])), ...fromAnywhereNote(req, answered) }), ...(answer.build === undefined ? went() : {}) }, { undo: !!asked.several || ['undo', 'redo'].includes(req?.op) || asked.build?.act === 'rewind' }));
    if (answer.ok === false) process.exitCode = 1;
  } catch (e) {
    // the name of several things: which there are, nearest first, and the command ready (which-one.mjs)
    const some = e.some && asking ? await settle(e, asking, { words: process.argv.slice(2), prefix: `${commandPrefix()} god ` })
      : { ...(e.choices ? { choices: e.choices } : {}), ...(asking && lostIn(e) ? await offered(lostIn(e), asking, () => planOfCopy(asking), { words: process.argv.slice(2), prefix: `${commandPrefix()} god ` }).catch(() => null) : null) };
    out(withFix({ ok: false, code: e.code ?? 'failed', detail: e.code === 'edit.cannot-through' ? e.message : await asWorld(refusalSaid(e)), ...some, ...(e.nearest !== undefined ? { nearest: e.nearest } : {}),
      ...(e.limit !== undefined ? { limit: e.limit, yours: e.yours } : {}), ...(e.tops ? { tops: e.tops } : {}), ...(e.tried ? { tried: e.tried } : {}), ...(e.lines ? { lines: e.lines } : {}), ...(e.fix ? { fix: e.fix } : {}), ...askOf(e) }));
    process.exitCode = 1;
  }
}
