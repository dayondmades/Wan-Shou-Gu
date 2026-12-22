# Battle Royale: playable characters + character select. SPEED MODE
Roster (5): Ronin (Doge), Pepe, Bonk, Pengu, Popcat. These are for BOTH Battle Royale and Story mode. Cheems and Elder Doge are Story-mode characters and are NOT in the Battle Royale roster for now (keep their models and briefs for the story). Floki is cut. The "Shadow Fox" placeholder in the lobby is removed.
References (match the look): briefs/characters/ (bonk, pengu, pepe, popcat portraits), briefs/locations/ for mood, apps/web/public/art/key_art_square_1600.png for the Doge and Pepe faces, existing hero-ronin.glb. Pepe also see briefs/CHEEMS_PEPE_VILLAGE.md. Pepe must work in both Story and Battle Royale, so build him once with the shared rig.
Battle Royale only. Phone first: each character 15k tris or fewer, under 1 MB GLB (Draco), 3 materials, 30 fps on phone, scene 60 draw calls or fewer.
Stop for review ONCE: after the first 3 characters (Pepe, Bonk, Pengu) are in the game and the select screen works. Then finish Popcat.

## 1. Models (Blender, then Draco GLB)
Reuse the Ronin skeleton and bone names so all clips and combat code work for every character, scaled per character. Proportions can differ but the rig must be shared (4-leg animals stand upright like Ronin). Clips each character needs: idle, walk, run, light_attack x3, heavy_attack, block, parry, dodge_roll, hurt, knockdown, death, jump, swim, victory, select_pose (a signature idle for the select screen). Reuse Ronin clips where the rig allows, retarget, then add small per-character differences (a different swing arc, stance, idle).
Files: char-ronin.glb (existing hero-ronin), char-pepe.glb, char-bonk.glb, char-pengu.glb, char-popcat.glb.
Per character look and kit:
1. Ronin (Doge): existing. Green tunic, bamboo staff. Add select_pose.
2. Pepe: lanky green frog, ~1.5 m, patched dark satchel coat, hood down, belt lantern, paper throwing stars, half-lidded eyes, red lips. Hunched relaxed stance.
3. Bonk: scarred young Shiba, dark leather armour, torn crimson sash, huge chipped club-bat, nicked ear, cocky grin.
4. Pengu: stoic emperor penguin monk, upright, layered dark travelling robe with a hood, iron-tipped walking staff, small beak scars, calm face.
5. Popcat: wiry beige tabby cat street-fighter, round head, wide open-mouth shout, sleeveless tunic, wrapped hands and bandaged forearms, crouched stance.
Expression: every character needs face control (shape keys or simple morphs) for idle blink and a shout on heavy attack, so personality shows.

## 2. Stats and skills (data file, easy to tune)
Create src/br/characters.ts with one entry per character: id, name, title, model path, stats (1-10 for display) and real multipliers, three skills with icon id and cooldown, a one-line tip, unlock rule.
| Character | Title | Health | Speed | Power | Defence | Stealth | Skills |
|---|---|---|---|---|---|---|---|
| Ronin | The Wandering Blade | 6 | 6 | 6 | 6 | 5 | Staff Combo, Counter Parry, Focus Surge |
| Pepe | The Ghost Frog | 4 | 9 | 5 | 3 | 9 | Paper Stars, Lantern Smoke, Swamp Step (fast swim, hides in water and grass) |
| Bonk | The Bat of Doom | 7 | 5 | 9 | 4 | 3 | Overhead Bonk (heavy, staggers), Home Run (knockback), Battle Cry (damage buff) |
| Pengu | The Cold Monk | 8 | 4 | 6 | 8 | 5 | Ice Slide (long dash on any ground), Stone Stance (damage reduction), Frost Staff (slows) |
| Popcat | The Pop Menace | 3 | 10 | 6 | 2 | 6 | Pop Combo (fast many-hit chain), Pounce (leap attack), Screech (stuns close enemies) |
Balance rule: totals about equal (the five bars add up to about 27-31 per character). Differences are in feel: speed, stamina cost, combo length, parry window, damage, health, swim speed. Keep numbers in one file for tuning.
Passive per character (small): Pepe swims fastest, Pengu moves normally on snow and ice, Popcat dodges cheaply, Bonk breaks blocks, Ronin balanced.
Story mode note: Ronin, Pepe, Bonk, Pengu and Popcat are also story characters, so keep their models and rigs reusable outside Battle Royale. Cheems and Elder Doge stay story-only (see CHEEMS_PEPE_VILLAGE.md and elder-shiba.glb).

## 3. Character select screen
Flow: Title > Battle Royale > Select Character > Lobby (name, bot skill) > Start Match. Selected character saved in localStorage.
Layout (phone first):
- Big centre stage: the selected character's 3D model, slowly rotating, with select_pose looping and soft dusk light, mist, and a crimson rim light. Drag to rotate. Quick fade/slide transition between characters.
- Bottom: a horizontal carousel of 5 portrait tiles. Locked tiles show a silhouette and unlock hint.
- Name, title, and a one-line tip above the model.
- Stat bars (Health, Speed, Power, Defence, Stealth) with a short animated fill when switching.
- Three skill icons with name and a one-line description; tap or hold to see a short in-engine preview or a looping move on the model.
- Primary button "Select" (and "Locked" disabled). Back button.
- Desktop: model left, details right. Same data.
- Performance: one Canvas, one loaded character at a time plus a low-poly preview for tiles (use the portrait PNG as tile art). Dispose the previous model on change. Keep under budget, avoid a second WebGL context.
Unlocks (start simple): Ronin, Pepe, Bonk unlocked. Pengu unlocks after 3 matches. Popcat after 10 total kills. Stored in localStorage, one constant to unlock all for testing (UNLOCK_ALL).
Also: show the character's name and model in the match, on the result screen, and as the player's marker on the minimap.

## 4. Gameplay hookup
- All combat code reads stats from characters.ts (health, speed, damage, stamina cost, parry window, swim speed).
- Skills use the existing skill/cooldown buttons. Mobile: a skill button row near Hit. Keep it to two skill buttons plus one ultimate that charges with fights.
- Bots keep using Paper Hands. Only the player picks a character for now.

## Done when
- Select screen works on a phone viewport, smooth, all 5 shown (locked ones with hints).
- Pepe, Bonk and Pengu playable in a full match, then Popcat.
- Report tris, draw calls, fps, load size per character with screenshots of the select screen, each character in-match, and a skill in use. List anything not tested.
