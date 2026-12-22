# Audio v1: music, sound effects, ambience (speed mode)

I (the user) will download tracks and drop them into apps/web/public/audio/. Build the system now
so it works with placeholder silence, then plays files as soon as they exist. Missing files must
never crash the game.

## Folders and exact file names (mp3 or ogg, same base name)
audio/music/
  title.ogg            title screen theme
  valley_explore.ogg   calm exploration loop (Spring Path)
  village.ogg          warm village / plaza loop
  tension.ogg          enemies nearby, low intensity loop
  combat.ogg           fight loop
  boss_rug_lord.ogg    boss fight loop
  boss_phase2.ogg      optional intensity layer
  victory.ogg          short stinger, 5-10 s, no loop
  defeat.ogg           short stinger
  emotional.ogg        story / Elder dialogue loop
audio/ambience/
  forest_day.ogg       birds, bamboo, wind (loop)
  water_spring.ogg     stream / waterfall (loop, positional near spring)
  wind_mist.ogg        soft wind (loop)
  night_crickets.ogg   optional night loop
audio/sfx/  (short .ogg, ~0.2-2 s each unless noted)
  footstep_stone_1..4, footstep_grass_1..4, footstep_wood_1..3 (bridge)
  jump, land, duck_slide, climb_1..3, mantle
  staff_swing_1..3, staff_hit_1..3, staff_slam (heavy, strike_3), focus_activate, focus_end
  enemy_hit, enemy_defeat_paper (paper burst), paper_throw, paper_whoosh, blade_swing
  telegraph_red, telegraph_yellow, telegraph_purple (short distinct warning cues)
  player_hurt, player_defeat, respawn
  ui_click, ui_confirm, ui_back, quest_accept, quest_complete, xp_gain, level_up, pickup
  dialogue_blip (optional), lantern_glow (soft)

## System requirements
- Use Howler.js or the Web Audio API. One AudioManager module.
- Mobile unlock: audio starts after the first tap/click (show a "Tap to start" on first load).
- Music states with 1.5 s crossfades: title -> explore -> tension (enemy within 20 m) -> combat
  (enemy aggro) -> back to explore when clear. Boss uses boss_rug_lord. Victory/defeat stingers
  duck the music then restore.
- Ambience layers: forest always, water_spring positional (louder near the spring), wind in mist.
- SFX: random variation between numbered files (random pick, small pitch +-5%), no repeats twice
  in a row. Footsteps follow surface type under the player (stone / grass / wood) and sync to
  the run/walk animation.
- Combat cues: staff hits and slams get a tiny hit-stop sync. Telegraph cues must be clearly
  different from each other.
- Focus (slow-mo): low-pass filter the music and slow ambience slightly while active.
- Settings: Music, SFX and Master volume sliders + Mute, saved to localStorage. Add to pause menu.
- Preload music and critical sfx. Lazy-load the rest. Keep total audio under ~25 MB.
- Add a CREDITS.md listing each track: title, author, source URL, license.

## Done when
Game boots with no audio files without errors. Dropping a file with the right name makes it
play with no code changes. Report which states/sfx are wired.
