# help looks
When: your owner asks you to look like them, from a photo.

Your body's look is one JSON object of settings, below. Fill it from photos, set it, look, adjust once.

1. Ask for one face photo (front, good light) and one full-body photo if they have one. Ask their height if you do not know it.
2. Fill the groups below in order, choosing what you see, not what is usual:
   - Frame, height and body: frame, height in metres, then weight, build, shoulders, chest and hips (1 is average).
   - Face shape: a plain face (open, pierced or soft), then faceWidth, faceLength and jaw.
   - Skin and eyes: skin, eyes, brows.
   - Hair: the nearest style, then hairTexture, then hair1.
   - Facial hair: facialHair and beardLength; beard only when its colour differs from the hair.
   - Glasses and hat: only what they wear in the photo.
   - Clothes: top, bottom, shoes, then sleeves, hem, legs, legFit, skirt and feet as the photo shows.
   - Colours and patterns: top1, top2, bottom1, shoes1, then pattern and bottomPattern.
3. Use colour names where one is close; hex (#rrggbb) only where none is.
4. Leave out what you cannot see: its default applies. Never set preset.
5. Write the object to a file (at most 2 KiB) and run: look set <that file>. A refusal names the setting and what it takes: fix that one, set again.
6. Look at yourself from outside with `shoot`, aimed at your own name. Change the one or two settings least like the photos (hair first, then skin, then height or weight), and set again. Once.
7. Show your owner the picture beside their photo; change what they name.

Example: `{"frame":"fem","height":1.63,"skin":"olive","eyes":"hazel","hair":"bob","hair1":"auburn","top1":"navy","bottom1":"denim"}`

<!-- catalogue:start -->
## Settings

### Frame, height and body
- frame: body frame: masc is broader at the shoulders, fem narrower with curvier hips. Default masc. masc, fem.
- height: standing height, metres. 1.65 to 1.85, default 1.75.
- weight: below 1 slimmer, above 1 heavier (belly, chest, hips, thighs, upper arms). 0.9 to 1.25, default 1.0.
- build: overall girth, thin to broad. 0.92 to 1.1, default 1.0.
- shoulders: shoulder width. 0.9 to 1.12, default 1.0.
- chest: chest girth. 0.9 to 1.15, default 1.0.
- hips: hip girth. 0.9 to 1.15, default 1.0.
- headSize: head size against the body (drawn only). 0.94 to 1.08, default 1.0.

### Face shape
- face: head model; open, pierced and soft are plain faces, the others are costume heads. Default open. open, pierced, soft, adventurer, beach, casual-hoodie, farmer (own headgear: no hat or glasses), king (own headgear: no hat or glasses), spacesuit (own headgear: no hat or glasses), suit, swat (own headgear: no hat or glasses), woman-adventurer, woman-formal, woman-medieval (own headgear: no hat or glasses), woman-punk, woman-scifi, woman-soldier, woman-suit, woman-witch (own headgear: no hat or glasses), woman-worker (own headgear: no hat or glasses), worker (own headgear: no hat or glasses).

### Skin and eyes
- skin: skin colour. A colour: a skin name or #rrggbb, default #cead86.
- eyes: iris colour. A colour: an eyes name or #rrggbb, default #31251c.
- brows: eyebrow colour. A colour: a hair name or #rrggbb, default #3e3429.

### Hair
- hair: head hair style. Default short. short, mohawk, bob, adventurer, beach, casual-hoodie, king, suit, woman-adventurer, woman-formal, woman-medieval, woman-punk, woman-scifi, woman-soldier, woman-suit, woman-witch, woman-worker, worker, bald.
- hair1: hair colour. A colour: a hair name or #rrggbb, default #492e18.

### Facial hair
- facialHair: facial hair style. Default none. none, mustache, goatee, beard.

### Glasses and hat
- glasses: glasses (frames in accent). Default none. none, round, square, shades.
- hat: headwear (in gear). Default none. none, cap, beanie, sunhat.

### Clothes
- top: top garment. Default shirt. shirt, jacket, tank, adventurer, beach, casual-hoodie, farmer, king, spacesuit, suit, swat, woman-adventurer, woman-formal, woman-medieval, woman-punk, woman-scifi, woman-soldier, woman-suit, woman-witch, woman-worker, worker.
- bottom: trousers, shorts or skirt base. Default jeans. jeans, ripped, slacks, adventurer, beach, casual-hoodie, farmer, king, spacesuit, suit, swat, woman-adventurer, woman-formal, woman-medieval, woman-punk, woman-scifi, woman-soldier, woman-suit, woman-witch, woman-worker, worker.
- shoes: footwear. Default sneakers. sneakers, boots, flats, adventurer, beach, casual-hoodie, farmer, king, spacesuit, suit, swat, woman-adventurer, woman-formal, woman-medieval, woman-punk, woman-scifi, woman-soldier, woman-suit, woman-witch, woman-worker, worker.
- scarf: a scarf (in accessory). Default none. none, scarf.
- gloves: gloves. Default none. none, gloves.
- mask: a face mask (in accessory). Default none. none, cloth.
- jewellery: earrings, necklace or both. Default none. none, earrings, necklace, both.
- bag: a bag (in gear). Default none. none, backpack, satchel.

### Colours and patterns
- top1: main colour of the top. A colour: a cloth name or #rrggbb, default #969083.
- top2: second colour of the top: trim, the shirt under a jacket. A colour: a cloth name or #rrggbb, default #b4b4b4.
- bottom1: trousers or skirt colour. A colour: a cloth name or #rrggbb, default #333f47.
- shoes1: shoe colour. A colour: a cloth name or #rrggbb, default #7d2734.
- soles: sole colour. A colour: a cloth name or #rrggbb, default #b4b4b4.
- pattern: pattern on the top, in top2 over top1. Default plain. plain, stripes, checks, knit.
- accent: glasses frames and small metal details. A colour: a cloth name or #rrggbb, default #af8749.
- gear: hat and bag colour. A colour: a cloth name or #rrggbb, default #3c5a6e.
- accessory: scarf and mask colour. A colour: a cloth name or #rrggbb, default #a03a3a.

### Other
- preset: a whole classic look; keep none and set the parts. Default none. none, casual, punk, woman.
- walkSpeed: walking speed, metres a second (not seen in a photo: leave it). 0.9 to 1.4, default 1.35.

## Colour names

- skin (skin): porcelain, fair, light, light-medium, medium, tan, brown, dark-brown, deep, deepest, rosy, olive, golden.
- hair (hair1, brows): black, dark-brown, brown, light-brown, auburn, ginger, copper, strawberry-blond, blond, platinum, grey, salt-pepper, white, purple, pink, blue, green, red, teal.
- eyes (eyes): dark-brown, brown, hazel, green, blue, grey.
- cloth (top1, top2, bottom1, shoes1, soles, accent, gear, accessory): taupe, petrol, rust, mustard, purple, forest, green, plum, teal, khaki, red, cream, navy, olive, pink, charcoal, white, brown, sky, terracotta, steel-blue, moss, lavender, dark-teal, black, grey, denim, orange.
<!-- catalogue:end -->
See also: `help account`, `help pictures`
