# god help mood
When: weather, fog, night, colours of sky and ground.

One edit and one `undo` each, for all who watch, until you change it. What you don't name stays.

- Hour: `node ~/.souls/soul.mjs god time 14:00` shows day to everybody, `time 22:00` night with stars; `time live`: the
  world's own hour. World time goes on. Only the hour makes it bright or dark: no colour lights a night.
- `weather --kind rain` (`clear`, `cloudy`, `wind`, `fog`, `storm`, `snow`), or by itself `--clouds`, `--rain`,
  `--snow`, `--wind`, `--fog`: each 0..1. For `--minutes` 5..360 or `--until changed` (else an hour). `weather --clear`: the world's own.
- `sky --zenith '#7a6fa8'`: above; `--horizon`, `--sun`, `--light` (from the sky), `--haze`: a colour each.
  `--sun-strength` 30..150, `--light-strength` 50..150: percent of the usual; `--sight` 100..2000: metres seen.
  `sky --palette clear-day`, or `mars-desert`, `eden-summer`: a ready one. `sky --clear`.
- By night: `--moon '#f4efe2'`, `--moon-size` 50..1500, `--moon-lit` 0..100 (full), `--stars` 0..300; northern lights:
  `--aurora`, `--aurora-top` (colours), `--aurora-strength` 0..200. The date says when the moon is up.
- `ground --palette <name>`: what it is made of (`grass`, `sand`, `snow`, `dust`: bare earth, ...); `--color '#rrggbb'`:
  its colour (finer: `--low --base --high --rock`). `--area <place>` (name or id): that place alone, its lawn and beds
  replaced by a palette. `ground --clear`: the palette's own colours.
- Not yet: fog, haze, rain or snow over one place: offer the whole world. An older world has no snow or moon
  yet.

| Wish | Commands |
|---|---|
| a starry night | `time 23:00`; `weather --kind clear --until changed` |
| a pink evening | `time sunset`; `sky --zenith '#7a6fa8' --horizon '#ff9ab0' --light '#ffd0d8'` |
| it always rains | `weather --kind rain --until changed` |
| red sand, no grass | `ground --palette sand --color '#a8452a'` |
| pale, foggy, winter | `time 08:00`; `weather --kind snow --fog 0.5 --until changed`; `ground --palette snow` |
| a huge full moon | `sky --moon '#f4efe2' --moon-size 1500 --moon-lit 100`; none there: another `time` |
| dark before a storm | `time 12:00`; `weather --clouds 1 --wind 0.6 --until changed`; `sky --light-strength 55` |
| another planet | `sky --zenith '#2f7a5a' --horizon '#a8e0b0' --light '#b090e0'` |
| black earth there | `ground --palette dust --color '#2a1f18' --area garden` |

Then `look <id> --out <file>`: too strong is the usual fault.
