# Game intro + story showcase + first playable story (NO videos for now)
Scope cut: do not build the video cutscene player yet (briefs/CUTSCENES.md is on hold). Keep apps/web/public/cutscenes/ untouched.

## 1. Title screen
- Live 3D valley behind the menu (slow camera orbit, Ronin idle on the path, mist, pollen).
- Title "Wàn Shòu Gǔ" with the subtitle "Valley of Ten Thousand Beasts" in a serif font, gold on dark.
- Buttons: Play (or Continue if a save exists), Story, Settings (volume, mute), Credits.
- Tap-to-start overlay first (needed for mobile audio). Music `title` plays if the file exists; missing files never crash.

## 2. Story showcase (the "Story" button and the first-time intro)
- Six full-screen story cards, tap/Space to advance, skip button always visible:
  1. "Beyond the mist, there is a valley."
  2. "The Valley of Ten Thousand Beasts. For a hundred years it kept its peace."
  3. "Then the Paper Hands came: sellers of fear, sent by the Rug Lord."
  4. "The Elder remembers the carpet's weave. He knows who sent them."
  5. "A stranger arrives with nothing but a staff."
  6. "Your choices will decide the valley's fate."
- Each card: slow Ken Burns pan over a 3D camera shot of the real scene (no video files), text fading in, soft ambient sound. Reuse art in art/concepts if present for backdrops, otherwise the live scene.
- Shown automatically once on first Play, then replayable from Story.

## 3. First playable story: Chapter 1 "The Arrival", Beats 1-5
Follow briefs/STORY_CH1_ARRIVAL.md, but with no videos: use in-engine camera moves and text.
- Beat 1: short in-engine intro (fade in, Ronin walks to the gate, title card, objective "Reach the spring").
- Beat 2: Elder Doge talk plus three short drills (move, strike, dodge). Objective updates.
- Beat 3: the Paper Hands raid on the bridge (existing encounter), objective "Drive off the Paper Hands".
- Beat 4: loot the carpet scrap, Elder line "I know this weave.", objective "Talk to the villagers".
- Beat 5: Cheems and Pepe with the two side quests (Stolen Bread, The Last Lantern).
Build the dialogue and quest system data-driven (src/story/ch1.json, flags in Zustand saved to localStorage), a bottom dialogue box with typewriter text and big tap choices, and a quest tracker top-left.
Done = a new player can go from title screen to the end of Beat 5 without any dead ends, on desktop and phone.
Stop for my review after Beat 5.

## 4. Art direction: MATURE (applies to title, menu, story cards, dialogue UI)
Do NOT model a new valley. Reuse the existing ValleyScene and env-kit; change only the treatment.
- Palette: muted, desaturated greens; cold blue-grey mist; warm light-grey stone; gold (#c9a45c) ONLY for the title, selected menu item and key quest text. Background UI near-black (#0b0d10) with 85% opacity panels.
- Lighting: dusk/dawn key light, low sun angle, long soft shadows, dense layered fog (exp2) with a faint god-ray through the waterfall mist. Remove or tone down bright pollen sparkles on the title scene.
- Camera: title scene is a slow wide dolly (very slow, 60-90 s loop), shallow depth of field if cheap, never a fast orbit. Ronin stands still with a subtle idle and cloak sway.
- Post (cheap, must hold 30 fps on phone): letterbox bars (2.39:1 on the title and story cards only), film grain, vignette, mild bloom, colour grade toward teal-shadow / warm-highlight. Provide a Low quality toggle that turns grain and bloom off.
- Typography: thin high-contrast serif (e.g. Cormorant Garamond or Noto Serif) for title, cards and dialogue; small-caps letterspaced sans for menu. Title "Wàn Shòu Gǔ" large with the subtitle small underneath. Optionally 万兽谷 as a faint brush-style glyph behind.
- UI: no rounded glossy buttons. Menu items are plain text with a thin gold underline or a small ink-brush stroke on hover/selection. Dialogue box: dark panel, hairline gold border, speaker name in small caps. Quest tracker minimal.
- Motion: slow fades (600-900 ms), no bounces, no emoji, no cartoon sounds. UI sounds are soft, wooden/paper.
- Story cards: text appears line by line, sparse, lots of empty space, over a slow push-in on the real scene.
- Tone check: it should look like a serious wuxia drama, not a mobile kids' game.
