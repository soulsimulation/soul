# god help mood
When: an evening, a season, a planet: colours of sky, light, haze and ground, fog, weather that stays.

Say only what the wish names; the rest stays as it is. Each command is one edit and one `undo`, for all who watch.
The world's clock goes on, and night stays night.

- `node ~/.souls/soul.mjs god sky [--zenith|--horizon|--sun|--light|--haze '#rrggbb'] [--sun-strength 30..150]
  [--light-strength 50..150] [--sight 100..2000]`: above, at the horizon, the sun's light, the light from the sky,
  the haze; strengths in percent of the usual, `--sight` in metres. `sky --clear`: none of it.
- `ground --color '#9c3b22' [--area <place>]`: the whole ground's colour, or one place's. `--palette <name>` says what
  it is made of (`grass`, `sand`, `snow`, ...): give both. Finer: `--low --base --high --rock`. `ground --clear`.
- `weather [--kind ...] [--clouds|--rain|--wind|--fog 0..1] [--minutes 5..360 | --until changed]`: the whole world's.
- `time <HH:MM>`: the hour everybody sees, until `time live`.

| Wish | Commands |
|---|---|
| a pink evening that stays | `time 18:15`; `sky --zenith '#7a6fa8' --horizon '#ff9ab0' --light '#ffd0d8'` |
| red sand, no grass | `ground --palette sand --color '#a8452a'` |
| a pale foggy winter morning | `time 08:00`; `weather --kind cloudy --fog 0.7 --until changed`; `sky --light '#dfe8f2' --sun-strength 50`; `ground --palette snow` |
| dark and threatening at noon | `time 12:00`; `weather --kind storm --rain 0 --until changed`; `sky --zenith '#2a2f38' --horizon '#5a5f66' --light-strength 55` |
| a green sky, violet light | `sky --zenith '#2f7a5a' --horizon '#a8e0b0' --sun '#c8a0ff' --light '#b090e0'` |
| black earth in the garden | `ground --color '#2a1f18' --area garden` |

Then look: `look <id> --out <file>`. Too strong is the usual fault: go halfway back.
