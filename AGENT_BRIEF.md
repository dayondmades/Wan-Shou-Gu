# Wàn Shòu Gǔ: Elder Shiba 3D build brief (for the Blender agent)

This folder is the game project. For now we are only building character models; the first one is the Elder Shiba.

## Goal
Build the pilot character, the Elder Shiba, as a rigged, animated GLB that loads in a Three.js test scene. Build the **world version** (15,000 triangles or fewer) first. The higher-detail showcase version comes only after the world version is approved.

Read `CHARACTER_SHEET.md` for the character. The approved look is `art/characters/elder-shiba/reference/concept-sheet-v3-golden.png` (front, side and three-quarter views, plus calm, amused and stern faces). Match it, especially the warm cream-gold coat (not grey).

## Outputs
- `art/characters/elder-shiba/elder-shiba.blend` (working file)
- `art/characters/elder-shiba/exports/elder-shiba.glb` (backup export)
- `apps/web/public/models/elder-shiba.glb` (final, used by the web game)

## Fur constraint
Blender hair particles and geometry-node fur do not export to glTF. Build fur as alpha-card strips over a baked fur base texture so it works in a browser.

## Specs (hard caps unless noted)
| Area | Spec |
| --- | --- |
| Scale and origin | 1 unit = 1 meter, standing height about 1.5 m, origin on the floor between the feet, A-pose |
| Mesh | 15,000 triangles at most, quads with clean edge loops around eyes, mouth and joints, transforms applied |
| Parts | Separate objects for body, robe, beads and staff, so the staff can be a hand prop |
| Rig | Rigify biped base plus a 4-bone tail and 2 bones per ear, a jaw bone, 70 deform bones at most, 4 weights per vertex at most |
| Face shape keys | blink, brow raise, brow furrow, smile, jaw open, plus calm, amused and stern presets |
| Animations | idle, walk, run, jump, bow, and an ability cast (Much Focus); 30 fps; idle, walk and run loop |
| Materials | 4 at most (skin and fur, robe, wood and beads, eyes); PBR metallic-roughness |
| Textures | 1024 px; base color, normal and a packed occlusion-roughness-metal map |
| Fur | Alpha-card strips layered over a baked fur base texture, kept inside the triangle cap |
| Export | glTF binary (.glb), Y up, modifiers applied by hand before export, Draco compression, animations and shape keys included, file under 3 MB |

## Work order
Work in this order. **Stop and ask for approval, with screenshots, after steps 2, 4 and 8.** Organic modeling is the hardest part for a scripted agent, so expect a few rounds on steps 2 to 4.

1. **Set up.** Confirm the Blender connection, run `scripts/blender/setup_scene.py`, and place the front and side reference views as background images.
2. **Base mesh.** First try an image-to-3D tool (Meshy, Tripo or Hunyuan3D) on the front view and import the result. If the mesh is unusable, block the body out by hand from the reference. STOP and show it next to the concept sheet.
3. **Clean-up to budget.** Retopologize to 15,000 triangles or fewer with clean loops around the face and joints.
4. **UVs and textures.** Unwrap, bake normal and occlusion maps from the detailed mesh, and paint coat colors from the concept sheet. STOP and show the textured model.
5. **Robe and props.** Build the robe, rope belt, beads and staff as separate objects.
6. **Fur cards.** Add alpha-card strips along the back, tail, chest and ears. Re-check the triangle count.
7. **Rig.** Add the Rigify rig, tail and ear bones, weight paint, and build the face shape keys.
8. **Animate.** Create idle, walk, run, jump, bow and the ability cast. STOP and show a preview of each.
9. **Export and test.** Run `scripts/blender/export_glb.py`, then load the GLB in a Three.js test scene and fix anything that differs from Blender.
10. **Review.** Go through the checklist below and report any item that fails.

## Acceptance checklist
- [ ] Reads as an old, dignified shiba from 5 meters away, matching the concept sheet
- [ ] Coat is warm cream-gold, not grey
- [ ] 15,000 triangles or fewer
- [ ] GLB under 3 MB
- [ ] Loads in the Three.js test scene without errors
- [ ] All six animations play, and idle, walk and run loop cleanly
- [ ] Face shape keys work and the three expressions are recognizable
- [ ] No stretched or clipping mesh in any animation
- [ ] Staff attaches to the hand and moves with it
- [ ] Runs at 60 fps on desktop and 30 fps or better on a mid-range phone

## Working rules
- Save the .blend often, and keep a numbered backup before big changes (`elder-shiba_v001.blend`, and so on, in `exports/`).
- Log each step in `PROGRESS.md`: what you did, what failed, and any script you had to fix.
- Never delete files you did not create.
- Original design only: do not copy any existing character, logo or artwork.
- The scripts in `scripts/blender/` were written without testing on Blender 5.3. If an API call fails, fix it and note the change in `PROGRESS.md`.
