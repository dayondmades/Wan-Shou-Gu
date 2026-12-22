# Battle Royale: combat actions, realistic enemies, swimming. SPEED MODE
Battle Royale only. No story work. Keep what exists (stamina, block, input buffer, tiers Grunt/Veteran/Elite). Phone first: 30 fps, 60 draw calls or fewer, 120k tris or fewer. FIX FIRST: the BR scene is now about 385k tris and 71-78 draw calls. Bring it back under budget (instancing, merge static meshes, LOD, hide far zones, cheaper shadows) before adding anything.
Stop for review once, after Part 1 and 2 are playable.

## Part 1: Player combat actions
- Light attack (tap), heavy attack (hold: slower, more damage, breaks block), 3-hit staff combo with a short cancel window into dodge.
- Directional dodge roll with brief invulnerability, costs stamina. Back-step for short spacing.
- Block reduces damage and costs stamina. Parry = block in the first 0.2 s: no damage, the attacker is staggered and open to a counter.
- Kick/shove to break a blocking enemy.
- Sprint attack and jump attack (plunge).
- Weight: attack wind-up, hit, recovery. Hit freeze about 60 ms, small camera shake, sparks on block and parry, body reactions on both sides.
- Hits have real reach and arc. Swings can miss. Friendly hit detection by weapon sweep, not a radius.
- Lock-on (tap) for duels, release on tap. Auto-face the target when locked.
- Finisher on a staggered or downed enemy (short, no gore).
- Controls on phone: big HIT, BLOCK, DODGE, JUMP buttons, swipe or tap lock-on. Touch targets 44 px or more.

## Part 2: Enemies that act like people, not robots
Paper Hands only, tiers stay: Grunt, Veteran, Elite. Each bot gets a personality at spawn (random mix): Aggressive, Cautious, Cowardly, Opportunist.
- Reaction time varies (150-450 ms) and has random mistakes. Dodge, block and parry chances depend on skill and tier. Not perfect, not identical.
- Never attack on a fixed timer. They circle, feint, bait, back off, wait for your recovery, and attack when you are open.
- Fear and morale: bots at low health run, hide, heal, or surrender-drop loot. Grunts panic when their group falls. Cowardly bots avoid fair fights. Elites hunt hurt players.
- Fatigue: bots get tired, breathe heavy (slower), and miss more.
- Group behaviour: a couple of bots can team up, call for help, flank, or one waits while another attacks. Bots can also fight each other.
- They hear and see: sprinting is loud, grass and smoke hide you, they investigate noises, lose track, search, and give up. No wall-hacks.
- They use cover and the map: peek around walls, ambush at doors, avoid the carpet zone, heal in safe spots, fall back across the bridge and cut it.
- Visible tells before heavy attacks (red duck, yellow jump, purple Focus). Variation: some attacks are quick and faint, so you cannot just wait for a tell.
- Hit reactions by size of hit: flinch, stagger, knockdown, limp. Idle animations: shifting weight, checking behind, talking gestures. Short barks (muffled paper voice) when spotting, hurt, fleeing.
- Difficulty (Easy/Normal/Hard) changes reaction time, mistakes, aggression and teamwork, not just damage.

## Part 3: Swimming
- Any water (creek, spring pool, plunge pool, sea/lake if present) with depth over about 1 m becomes swimmable. Shallow wading stays walking, 30 percent slower.
- Swimming state: swim animation (reuse or add a simple paddle/tread clip), speed 60 percent of walking, no sprint, no jump, no block. Camera sits lower, with a gentle bob.
- Stamina drains slowly while swimming. At zero stamina you sink slowly and take small damage until you reach shore (no instant death).
- You cannot attack in deep water except a weak shove. Items cannot be picked up. Splash on enter, ripples while moving, quiet muffled sound underwater.
- Hiding: submerged crouch (hold Duck) hides you from bots for a few seconds, hidden unless a bot is close.
- Heavy loadout: no change for now.
- Bots swim, avoid water when wounded, and can chase across. Falling from the cut bridge lands in the creek and the player swims out.
- Ledge exit: press Jump at shore edge to climb out.
- Make sure all bodies of water have shore exits (ramps or low banks).
- No drowning kills in v1. Water drains stamina and fire/burn state clears.

## Done when
- Full match on phone viewport, stable 30 fps, under budget. Report real tris and draw calls (the debug overlay must be accurate).
- Screenshots or clips: light, heavy, block, parry, dodge, finisher, lock-on duel, a bot fleeing, a bot feinting, swimming across the creek, falling off the cut bridge.
- List anything not tested.

## Part 4: Enemy nearby / approaching indicator (HUD)
Subtle but noticeable. No big arrows, no red flashing.
- Edge awareness: a thin, soft arc on the screen edge pointing toward the nearest threat, brighter and slightly wider as the enemy gets closer. Fades out when no enemy is within about 35 m or when the enemy is on screen.
- Distance tiers: far (faint, grey-gold), near within 18 m (brighter), close within 8 m (a gentle pulse, slightly warm). Use the game palette, not neon.
- Also on the minimap: a small dim dot for enemies you have heard or seen, hidden if they are out of sight, and a faint ring that grows when enemies are near.
- Awareness only follows what the player could plausibly know: line of sight or noise. Hiding in tall grass, smoke or water makes the indicator weaker (and bots lose you too).
- Direction ticks from the edge arc for several enemies at once (up to 3), each fading separately.
- A soft low sound cue (not a beep) when a new enemy comes within 18 m. A heartbeat or breathing tone builds slightly as one gets close.
- Option in Settings: Off / Subtle / Clear.
- No effect on performance: update at 5 Hz, one small HUD element.
