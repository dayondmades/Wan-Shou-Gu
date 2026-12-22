# Battle Royale mode: "The Pull" (solo vs bots first). SPEED MODE
Goal: a playable match mode in the current valley. A player enters a lobby, starts a match against 19 AI fighters, and the last one standing wins. Story work is paused until this is playable. Reuse the existing combat, traversal, Paper Hands AI, audio and HUD. Mobile first: 30 fps on a phone, 60 draw calls or fewer, 120k triangles or fewer. Missing assets must never crash the game.
Stop for my review only once: when the first full match is playable (Phase 1 done). Then continue.

## Phase 1: the match (build now)
### Flow
1. Title screen gets a new button: "Battle". Lobby screen: hero pick (Shiba Ronin for now, others locked), name, "Start Match".
2. Lobby countdown (10 s, skippable) with a filling roster of 20 names (1 player + 19 bots, bot names are funny meme-style names).
3. Drop-in: all fighters spawn at shrine points spread around the map (min 25 m apart), 5 s freeze, "Fight!" banner.
4. Match runs about 6-8 min with 3 shrinking-zone phases. Last fighter alive wins.
5. Result screen: placement (#1 to #20), kills, damage, time survived, XP. Win shows title "Valley Guardian" and unlocks a trophy scarf. Buttons: Play Again, Back to Title.
Players also get a quick spectate (follow the nearest living fighter) after dying, with a Skip button to the result screen.

### The zone: "The Pull"
- The Rug Lord's crimson carpet spreads inward from the map edge. Standing on it drains health (1% per second, growing per phase). The floor rippling and tiles dropping at the edge are visual only, cheap shader.
- Phases: wait 60 s, shrink 40 s, then repeat 3 times, final zone about 12 m radius. A top-centre timer and a minimap ring show the safe zone and the next one. Audio: tension music when the zone closes.

### Map
Use the current valley, extended into named zones the player can recognise: Spring Path, Bamboo Grove, Village (use village-kit if it exists, else simple houses), Waterfall Cliffs, the Bridge, Mill Ruins, High Pass ledge. Keep to the current scene budget: simple props, no new heavy assets. Add 20 spawn shrines and 30-40 loot spots.

### Combat and barriers
- Melee staff combo (existing), plus: blade (fast, low reach), bow (ranged, arc and travel time), paper stars (throw 3, short range).
- Shield scroll blocks one hit. Smoke tea bomb makes a 5 s cloud that blocks sight. Focus scroll gives one Much Focus use.
- Hit detection by real colliders. Walls, houses, crates, stone and rocks block arrows and thrown stars. Bamboo and wooden fences can be broken by 2 strong hits. Tall grass hides players when crouching or still (not when attacking). Ledges and ladders can be climbed; the bridge can be cut by attacking its two rope posts, so players fall to the creek.
- Water slows movement by 30 %.

### Injuries and health
- Health 100 plus armour. Scarves are armour tiers: green 20, blue 40, silver 60 absorb damage first. Mature and clean: hit flashes, hurt animation, short stagger. No blood spray, no gore.
- Leg wound: after a heavy hit there is a 25 % chance of a limp (speed down 20 %, no sprint) until healed.
- Bleed: arrows and blades can cause bleed (2 dmg per second for 6 s) until a bandage is used.
- Heal items: bandage (stops bleed, +20 over 3 s), tea (+40 over 5 s, interrupted by hits), rice ball (+15 instantly).
- At 0 health the fighter drops their loot and plays defeated.

### Loot
Pickups glow softly, tap or press E/G to take. Inventory is 5 slots: weapon, ranged, 3 consumables. Rarity colours: white, green, blue, gold. Loot tables favour melee early, and ranged and armour in the mid zones.

### Bots (19)
- State machine on the Paper Hands pattern: loot, rotate to safe zone, hunt, fight, flee low health (bots may flee, Paper Hands in the STORY do not), heal.
- Three skill levels (easy, normal, hard) set in the lobby, changing reaction time, aim error and dodge chance.
- Use the existing Ronin, Paper Hands and Elder models with different tints and cloaks as temporary skins. Bots have no unfair knowledge of hidden players.
- Keep AI cost low: update 5 Hz, simple navigation (reuse barrier aware movement and the leash approach).

### HUD (mobile first)
Health and armour bars bottom-left, weapon and item slots bottom-centre, attack, dodge, jump, interact and Focus buttons right (existing), alive counter and kill feed top-right, zone timer top-centre, minimap with zone ring top-left. Kill feed lines like "Ronin defeated Soggy Bot". Large touch targets (44 px or more). Safe-area padding.

### Save and settings
Persist: player name, best placement, wins, total kills, last difficulty, trophy scarf. Use localStorage for now.

## Phase 2 (design only, do not build yet)
Write a short server design in briefs/BR_ONLINE.md: authoritative server (Node, Colyseus or similar), 20-player rooms, 20 Hz snapshots, client prediction, matchmaking and lobby codes, bot fill when lobbies are not full, anti-cheat basics. List what has to change in the Phase 1 code so it is not thrown away.

## Done when (Phase 1)
- From a cold start on a phone: tap, key art, title, Battle, lobby, a 20-fighter match, a win or loss result screen, Play Again. No dead ends, no crashes.
- The zone, loot, bleed, limp, cover and the cut bridge all work. Report phone FPS and draw calls with screenshots of: lobby, mid-match HUD, zone close, result screen.
