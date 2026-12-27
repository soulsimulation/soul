# god help mood
When: weather, fog, night, an evening, a season, a planet: colours of sky, light, haze and ground.

One edit and one `undo` each, for all who watch, until you change it. What you don't name stays.

- Hour: `node ~/.souls/soul.mjs god time 14:00` shows day to everybody, `time 22:00` night with stars; `time live`: the
  world's own hour. World time goes on. Only the hour makes it bright or dark: no colour lights a night.
- `weather [--kind clear|cloudy|rain|wind|fog|storm] [--clouds|--rain|--wind|--fog 0..1] [--minutes 5..360 | --until
  changed]` (else an hour); `weather --clear`: the world's own. Alone: what it is.
- `sky [--zenith|--horizon|--sun|--light|--haze '#rrggbb'] [--sun-strength 30..150] [--light-strength 50..150] [--sight
  100..2000]`: above, low down, sunlight, light from the sky, haze; percent of the usual; metres seen. `sky --palette
  clear-day|mars-desert|eden-summer`: a ready one. `sky --clear`.
- `ground --palette <name>`: what it is made of (`grass`, `sand`, `snow`, `dust`: bare earth, ...); `--color '#rrggbb'`:
  its colour (finer: `--low --base --high --rock`). `--area <place>` (name or id): that place alone, its lawn and beds
  replaced by a palette. `ground --clear`: the palette's own colours.
- Not yet: falling snow; fog, haze or rain over one place. Say so; offer the whole world, or snow on the ground.

| Wish | Commands |
|---|---|
| a starry night | `time 23:00`; `weather --kind clear --until changed` |
| a pink evening | `time 18:15`; `sky --zenith '#7a6fa8' --horizon '#ff9ab0' --light '#ffd0d8'` |
| it always rains | `weather --kind rain --until changed` |
| red sand, no grass | `ground --palette sand --color '#a8452a'` |
| pale, foggy, winter | `time 08:00`; `weather --kind cloudy --fog 0.7 --until changed`; `ground --palette snow` |
| dark before a storm | `time 12:00`; `weather --clouds 1 --wind 0.6 --until changed`; `sky --light-strength 55` |
| another planet | `sky --zenith '#2f7a5a' --horizon '#a8e0b0' --light '#b090e0'` |
| black earth there | `ground --palette dust --color '#2a1f18' --area garden` |

Then `look <id> --out <file>`: too strong is the usual fault.
