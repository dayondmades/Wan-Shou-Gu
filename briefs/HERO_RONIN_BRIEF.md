# Hero: the Shiba Ronin (player character, v1)

The first playable hero. One hero, done well. Other animals come later and reuse this pipeline.
Same pipeline, budgets and approval stops as the Elder (see AGENT_BRIEF.md). Blender 5.3 via MCP.
Work in a new file: hero-ronin_v001.blend. Never overwrite the Elder files.

## Who he is
A young Shiba Inu who arrives in the valley with nothing. Underdog, brave, a bit stubborn. The player
should want to be him. Realistic but heroic, same look family as the Elder (alpha-card fur,
painted-realistic textures), NOT cartoon, NOT low-poly.

## Look (match art/ concept images and the trailer art)
- Species: Shiba Inu. Warm orange-red coat (#d9822b range), cream chest, cream cheeks, cream
  "socks", white tail underside. No grey, no white eyebrows (that is the Elder's age mark).
- Head: ROUNDER and stockier than the Elder. Short muzzle, strong cheeks, small upright triangular
  ears. Reviewer note: the Elder's head read too foxy. Fix that here: wider skull, shorter snout.
- Eyes: dark, expressive, determined. Slight furrow by default.
- Tail: big round curled fluffy ball (use the radial tail-card approach from the Elder v009).
- Build: compact, athletic, slightly shorter than the Elder (~1.2 m standing). Sturdy legs.
- Outfit: worn green linen tunic with cream trim, rope belt, wrapped forearms, simple travel
  satchel, small bamboo pack-frame on back. Plain cloth shoes or bare paws with wraps.
- Weapon: long bamboo staff carried on the back (rope sling), removable/hand-held for attacks.
  Staff has a slightly darker iron-capped tip.
- Colour story: green + orange against the valley's gold. He must pop against greens and mist.
- No logos, no meme text, no coin symbols on the model.

## Budgets (same as Elder, world version)
- <= 15,000 triangles including fur cards and staff.
- GLB < 3 MB (Draco), <= 4 materials, 1024 px textures, WebP.
- Fur = alpha-cutout cards (MASK), no alpha blending.
- <= 70 bones. Reuse the Elder rig template: copy ElderShiba_Rig, retarget to the new mesh
  so all Elder animation clips transfer. Keep bone names identical.

## Animations (30 fps, loops where noted)
Reuse and re-tune from the Elder (heroic posture, more energy, less old-man):
idle (loop), walk (loop), run (loop), jump, much_focus (the Shiba focus ability).
NEW:
- strike_1: quick forward staff swing (about 0.5 s)
- strike_2: reverse swing (about 0.5 s)
- strike_3: heavy overhead slam (about 0.8 s)
- dodge: fast side roll or hop (about 0.5 s)
- hurt: flinch back (about 0.4 s)
- talk: small gesturing idle for dialogue (loop)
- victory: staff raised, short fist-pump (about 1.5 s)
Export clean named clips. Root motion OFF.

## Face shape keys (make them clearly DIFFERENT from each other)
Elder review: calm / amused / stern looked too similar. Fix here.
blink, brow_raise, brow_furrow, smile, jaw_open, determined, hurt, shout.
Each must be obvious at game camera distance.

## Process and approval stops
1. Proportions and silhouette from references. STOP, I review a front/side/3-4 render.
2. Base mesh + head. STOP for approval.
3. Textures + fur cards + outfit + staff. STOP for approval.
4. Rig (copy from Elder) + shape keys + test pose.
5. Animations. STOP, I review strips and a short turntable.
6. Export hero-ronin.glb to apps/web/public/models/ and exports/.
7. Wire into the game (below). Report numbers.

Save a render for every step in reviews/hero_ronin/. Update PROGRESS.md after every step.

## Game integration (step 7)
- In PlayerController.tsx replace the temporary Elder clone with hero-ronin.glb.
- Keep the same controls. Map clips: idle, walk, run, jump, much_focus on F.
- Add keys: J / left-click = strike combo (strike_1 -> 2 -> 3), Shift = dodge. Mobile: add Strike and
  Dodge buttons bottom-right (Jump/Focus stay).
- Hero name shown in HUD: "Ronin".
- Run with ?debug and report FPS, triangles and draw calls, desktop and phone.

## Definition of done
Meets every budget, all clips play in the web build, face keys distinct, hero reads clearly
against the valley at game camera distance, and it feels good to move. Then tell me and I review.
