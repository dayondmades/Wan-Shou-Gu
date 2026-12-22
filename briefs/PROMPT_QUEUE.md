# Prompt queue for the agent (send in this order, one at a time)

## 0. Paper Hands rebuild (if not finished)
Rebuild the Paper Hands by hand in Blender to match art/characters/paper-hands/*-sheet.png (<=6,000 tris, warm grey-brown cloak, white readable mask, 8-12 ragged cloak cards). One review stop with renders in reviews/paper_hands/.

## 1. Environment texture fix (if not landed)
Fix the path stones, rocks and cliff textures (they look like camouflage blotches): use calm, low-contrast stone with clear edges and moss accents. Make the waterfall clearly visible (white foam, mist, sound later). Keep draw calls <=60 and phone fps >=30.

## 2. Audio
New brief: briefs/AUDIO.md. Build the audio system (AudioManager, music states, positional spring water, surface footsteps, volume settings, tap-to-start on mobile). Sound effects already exist in apps/web/public/audio/sfx/. Music and ambience files will be added by me with the exact names in the brief. Missing files must never crash the game.

## 3. Intro, story showcase and Chapter 1 Beats 1-5 (no videos)
New brief: briefs/INTRO_AND_PLAYABLE_STORY.md.

## 4. On hold: cutscene video player (briefs/CUTSCENES.md)

## 5. Story Beats 6-9 (choices, flags, bridge, endings)
Continue briefs/STORY_CH1_ARRIVAL.md.

## 6. Boss: Rug Lord (later)
Separate brief after Chapter 1 review.

## 7. Cheems, Pepe and the village kit (Blender)
New brief: briefs/CHEEMS_PEPE_VILLAGE.md.

## 8. PRIORITY: Battle Royale mode, solo vs bots (briefs/BATTLE_ROYALE.md)
Story work is paused until this is playable.

## 9. Battle Royale world map, 7 zones (briefs/BR_WORLD_MAP.md)
Stage A blockout first (one review stop), then model zones and integrate. Moodboards in briefs/locations/.

## 10. Battle Royale combat, realistic enemies, swimming (briefs/BR_COMBAT_REALISM.md)
Fix BR scene budget first (385k tris, 71-78 draws).

## 11. Battle Royale characters and select screen (briefs/BR_CHARACTERS.md)
5 playable characters (Ronin, Pepe, Bonk, Pengu, Popcat), select screen after Battle Royale. Floki cut. Cheems and Elder Doge are story-only.
