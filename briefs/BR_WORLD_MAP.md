# Battle Royale world map: 7 zones in ONE big map. SPEED MODE
Moodboards (the look to match) are in briefs/locations/. Style: mature, muted palette, dusk light, mist, crimson only where the Rug Lord's carpet is. Reuse env-kit.glb pieces where they fit.
Stop for review ONCE: after Stage A (blockout map walkable on a phone). Then build the rest without stopping.

## Map layout (about 360 m across, playable circle radius 170 m, final zone 12 m)
- Centre: Village (square, bakery, well, houses).
- South: Spring Path leads from the spawn meadow up to the Village. Stepping stones, lanterns, the Spring.
- South-west: Bamboo Grove (dense, narrow trails, fallen stalks as cover, breakable fences).
- North-west: Waterfall Cliffs (tall rock, ledges, ladders, plunge pool, high ground with long sightlines).
- East: Mill Ruins by the river (rubble, bales, waterwheel, kiln chimney, strong cover).
- Between Village and Mill Ruins: the Bridge over a gorge/creek. Two rope posts. Cuttable, players fall to the creek below.
- North: High Pass (snow, wrecked wagons, Stone Arch, open and cold, wind). Highest point.
- Zone starts from the map edge so High Pass and the Bamboo Grove go first. The finale lands near the Village or the Spring (random per match).
- 20 spawn shrines: 3 in each outer zone, 2 at the Village.
- Loot spots (36+): rarer loot at high-risk places (Waterfall high ledges, Mill kiln, Stone Arch).

## Stage A: terrain and blockout
1. One terrain mesh (heightmap, about 200x200 grid), baked splat or vertex-colour texture (grass, rock, snow, wet earth). One material. Collision from the same heightmap.
2. Blockout every zone with simple grey boxes and ramps at final positions: walls, cover, ledges, the bridge, water volume. Walkable and fightable now. Mark spawn shrines and loot spots.
3. Replace the black void from the last test: ground, hills and a mist/cliff wall at the map edge so nothing floats and nothing is visible beyond the boundary.
4. Minimap with the zone names. Test on a phone-sized viewport and report fps and draw calls.
Stop here for review.

## Stage B: model each zone (Blender, then Draco GLB, one file per zone)
Files: zone-village.glb, zone-spring.glb, zone-bamboo.glb, zone-waterfall.glb, zone-bridge.glb, zone-mill.glb, zone-highpass.glb. Each under 1.5 MB, 20k tris or fewer. Props use instancing. Shared textures or vertex colours, 3 materials per zone max.
Order (hardest first): Village, Bridge, Waterfall Cliffs, Mill Ruins, Bamboo Grove, High Pass, Spring Path.
Per zone list (see moodboard):
- Village: stone well, bakery (oven, sign), herbalist stall, 3 to 5 shuttered houses, carts, crates, barrels, lanterns, paper scraps.
- Spring Path: stepping stones, mossy boulders, stone lanterns, small shrine, spring pool.
- Bamboo Grove: bamboo clusters (instanced, 3 variants), fallen stalks, broken fence, tall-grass patches, torn crimson cloth.
- Waterfall Cliffs: cliff walls, waterfall (animated texture), ledges, rope railings, ladders (climbable), plunge pool, carved steps.
- Bridge: rope bridge with 2 cuttable rope posts, stone watch hut, gorge walls, creek.
- Mill Ruins: collapsed mill walls, waterwheel (slow rotation), paper bales, kiln chimney, rubble cover, wet ground.
- High Pass: snowy switchbacks, wrecked wagons, Stone Arch, dead pines, banners, wind particles (cheap).
Blender: name objects clearly, apply transforms, export Draco, report tris per zone. Use collision proxies (separate simple meshes) for walls and cover.

## Stage C: integrate and optimise
- Load zones as chunks: keep only the player's zone plus neighbours visible, others as a low-poly silhouette or fog-hidden. Total at any time: 60 draw calls or fewer, 120k tris or fewer, 30 fps on a phone.
- Zone-specific mood: fog colour, light, ambient sound per zone (reuse existing audio, missing files must not crash).
- Update spawn shrines, loot, bot navigation and the Pull zone for the new map. Bots must path around walls, ledges and the cut bridge.
- Final check: full match on phone viewport, screenshots of all 7 zones and the minimap.
