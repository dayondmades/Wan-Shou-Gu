# Cheems, Pepe and the Village Kit (Blender, speed mode)
Same pipeline as the Elder and the Ronin: Blender, rig, Draco GLB, React Three Fiber. Speed mode: at most ONE approval stop, after both characters are posed side by side with the Elder and Ronin for scale.

## Reference
- apps/web/public/art/key_art_square_1600.png: Cheems is bottom-left, Pepe bottom-right. Faces MUST read at once as the famous meme characters.
- Keep the same style as the Elder and Ronin: realistic but heroic, believable fur and cloth, slightly larger head and hands so silhouettes read from far away. Mature, muted palette.

## 1. Cheems (the baker)
- A chubby, round Shiba on two legs, about 1.3 m tall. The iconic Cheems face: puffy round cheeks, small sheepish pursed mouth, soft worried eyes, ears slightly back.
- Warm cream-gold coat, rounder body than the Elder. Cream apron with flour smudges, rolled sleeves, a red neckerchief, a rolling pin as a hand prop (separate object).
- Expressions: nervous, happy, panicked.

## 2. Pepe (the herbalist)
- Tall, lanky green frog on two legs, about 1.5 m. The iconic Pepe face: wide mouth, red lips, heavy-lidded tired eyes, a dry half-smirk. Smooth matte green skin with slight wet sheen, no fur.
- Dark satchel coat with a rope belt, hanging herb bundles, small glass bottles, a tea flask. Tired, sarcastic posture.
- Expressions: deadpan, smirk, rare real smile.

## Shared character specs (both)
- 8,000 triangles each at most, 3 materials at most, 1024 px textures, under 1 MB each, Draco.
- Reuse the Ronin bone names and a similar skeleton so clips can be shared. Face shape keys: blink, smile, jaw open, plus the expressions above.
- Clips at 30 fps: idle, talk (gesturing), walk, wave, cheer, panic (Cheems), sit_idle (Pepe), pickup. idle and talk loop.
- Export to apps/web/public/models/cheems.glb and pepe.glb. Replace any placeholder Cheems or Pepe in the game (ElderNpc-style NPC components) and keep the Talk button and dialogue working.

## 3. Village kit (new location: the village square)
New kit apps/web/public/models/village-kit.glb, under 1.5 MB, built in Blender from the same stone, wood and moss texture style as env-kit.glb (warm light-grey stone, dark wood, muted green moss):
- Bakery: small two-storey house, stone oven with a chimney, shuttered windows, a hanging sign that says "Daily" (the "Fresh" half torn off), bread racks, a flour barrel, an empty bread cart.
- Herbalist stall: open wooden stall, hanging herb bundles, tea kettle, shelves of bottles, an unlit lamp post beside it.
- 3 plain village houses with closed shutters (variants), 1 stone well, low stone walls, a muddy-stone market square floor tile, wooden crates, barrels, a small noticeboard.
- Bread sacks and Pepe's lantern as separate pickup props (replace the current ones if they are placeholders).
- All static meshes merged by material wherever possible. The village scene must stay at 60 draw calls or fewer and 120k triangles or fewer for the whole scene. Lantern glow stays cheap.

## 4. Place it in the game
- Put the village square at the end of the Spring Path where the Beat 5 villagers stand, with an open view of the bridge. Keep collision on walls, houses, well and stall.
- Cheems stands at the bakery door, Pepe sits at the herbalist stall. Their idle and sit_idle play, and they turn to face the Ronin when he is near.
- Door and shutter art only. No interiors needed.

## Done when
- Cheems and Pepe look like the meme characters at game camera distance (screenshots at 5 m and 10 m next to the Ronin and Elder).
- The village is walkable on phone and desktop, within budget, and the Beat 5 quests still work.
- One review screenshot sheet: both characters (front, side, face) and the village kit. Then continue without waiting if I am away.
