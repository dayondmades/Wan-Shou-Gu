# Enemies v1: Paper Hands + first fight (speed mode, two stops max)

Reference: art/characters/hero-ronin-ref-fight.png (the masked, ragged grey-cloaked fighters).
Paper Hands = ragged hooded fighters with a crumpled-paper mask and a thin curved blade.
Cowardly but sneaky: they flee when their group is beaten. Same pipeline and style as the Ronin
(Blender 5.3, alpha-card cloth/fur not needed, cloth + mask is mostly hard surface).

## Model (one base, 2 variants by texture/prop swap)
- Biped, human-ish animal proportions, hooded ragged cloak, paper mask with a black ink slash.
- Variant A "Slasher": curved blade. Variant B "Thrower": throws paper shuriken.
- <= 6,000 tris each, <= 2 materials shared between variants, 512-1024 px textures, GLB < 1 MB.
- Reuse the Ronin rig bone names so idle/walk/run/hurt can be retargeted.

## Animations (30 fps)
idle, walk, run, telegraph_high (wind-up for a head-height swing), swing_high (horizontal slash),
telegraph_low, sweep_low, throw, hurt, stagger, defeated (collapse into scattered paper), flee.

## Attack telegraph colors (key design rule)
Every attack shows a 0.6 s warning, then lands:
- RED flash on weapon + red ground line = HIGH swing  -> player DUCKS (Shift)
- YELLOW flash + yellow ground arc = LOW sweep        -> player JUMPS (Space)
- PURPLE flash + purple ring = HEAVY / unblockable    -> player uses FOCUS (F), slow-mo window
Telegraph must read at phone size. Keep a 0.6 s window on easy, shorter on later chapters.

## Game logic (apps/web)
- Enemy state machine: idle -> chase -> telegraph -> attack -> recover -> (hurt | flee | defeated).
- Hit detection: simple cylinder/arc vs player; duck and jump i-frames dodge the matching attack.
- Player strike combo damages enemies, hit-stop + sparks already exist: reuse CombatVfx.
- Health bars: player top-left HUD, enemy small bar above head.
- Defeated enemies burst into paper pieces (pooled particles) and give XP (HUD XP bar fills).
- First encounter: 3 Paper Hands (2 Slasher, 1 Thrower) in a clearing past the spring.
  Beat them to complete the quest "Drive off the Paper Hands" (new quest after talking to the Elder).
- Player death: fade, respawn at the spring with a short "The Spring remembers" line.

## Budgets
Whole scene still <= 60 draw calls and <= 120k tris (current: 65 draw calls, 112k tris, trim
some environment to fit, e.g. merge static props). Phone fps >= 30. Report with ?debug.

## Process
Stop A: models + telegraph test clip render. Stop B: playable fight, report fps/tris/draw calls.
Update PROGRESS.md.
