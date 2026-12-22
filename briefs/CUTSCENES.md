# Story Cutscenes (video narration system)
Goal: at key story moments a short video plays on its own, fades in over the game, then fades out and the player sees their objective. Keeps players locked in and explains what to do.

## Player behaviour
- Trigger by story event id (e.g. `ch1_village_destroyed`), once per save; replayable from a "Story" menu.
- Sequence: game fades to black (0.5 s) -> video plays full screen, letterboxed, with subtitles -> fade out (0.5 s) -> objective banner slides in ("Objective: ...") and the quest tracker updates.
- Tap/Esc/Space shows "Skip"; hold or double-tap skips. Never block longer than 30 s.
- Mobile: must start from a user gesture (we already have tap-to-start). Use `<video playsinline muted>` first frame, unmute after the tap. Preload the next clip while the player is playing.
- Pause game input and audio mix: lower music 70 percent, play the clip's own audio.
- Fallback: if the file is missing or fails, show a still image with the subtitles for 4 s, then continue. Never crash.
- Data file `src/story/cutscenes.json`: {id, file, poster, subtitles[{t,text}], onEnd:{objective, setFlag}}.
- Files: `apps/web/public/cutscenes/<id>.mp4` (H.264, 720x1280 portrait AND 1280x720 landscape variants, <6 MB each, 30 fps) plus `<id>.jpg` poster. Pick by screen orientation.

## Chapter 1 cutscene list (I will produce these)
1. `ch1_opening`: mist, gate, the Ronin arrives (20 s).
2. `ch1_valley_before`: peaceful village, then the first shadow of paper (15 s). Objective: reach the spring.
3. `ch1_village_destroyed`: Paper Hands flood the village, bread carts burn, villagers flee (25 s). Objective: drive off the Paper Hands.
4. `ch1_carpet_clue`: close on the carpet scrap, Elder remembers Rugo (15 s). Objective: ask the villagers.
5. `ch1_rugo_past`: flashback of Rugo as a hero, then the bad trade (25 s). Plays after Choice 2.
6. `ch1_bridge_night`: Rug Lord on the bridge (20 s). Plays before Choice 3.
7. `ch1_end_variants`: three short endings (refuse, pretend, challenge), 10 s each.

## Look
Same style as the trailer: AI concept art with slow camera moves, particles, film grain, subtitles in Noto Serif, taiko score. Each clip ends on a clean frame so the fade-out feels smooth.

## Note
Cutscenes are real in-game footage (Ronin, Paper Hands, village models) with narrator voice-over and score baked in. Duck the game music while a clip plays.
