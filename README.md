# Wàn Shòu Gǔ (万兽谷)

A browser game (Three.js) set in the Valley of Ten Thousand Beasts. This folder is the game project.

**Current phase: character models only.** The first model is the Elder Shiba (pilot character). The game code in `apps/web/` comes later.

## Start here
1. Read `AGENT_BRIEF.md` (goal, specs, work order, checklist).
2. Read `CHARACTER_SHEET.md` (who the character is).
3. Look at `art/characters/elder-shiba/reference/concept-sheet-v3-golden.png` (the approved look).
4. Keep a running log in `PROGRESS.md`.

## Layout
```
wan-shou-gu/
  README.md
  AGENT_BRIEF.md
  CHARACTER_SHEET.md
  PROGRESS.md
  art/characters/elder-shiba/
    reference/            approved concept sheet (archive/ holds older versions)
    textures/             baked and painted textures
    exports/              backup GLB exports
    elder-shiba.blend     working file (created by scripts/blender/setup_scene.py)
  apps/web/public/models/ final elder-shiba.glb for the web game
  scripts/blender/
    setup_scene.py        units, collections, first save
    export_glb.py         budget check and GLB export
```

## Prompt to give the agent
> Open this folder. Read README.md, AGENT_BRIEF.md and CHARACTER_SHEET.md, then follow the work order in AGENT_BRIEF.md. Stop for my approval after steps 2, 4 and 8, with screenshots. Log progress in PROGRESS.md. Never delete files you did not create.
