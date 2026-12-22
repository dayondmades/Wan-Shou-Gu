# Lighting + feel pass (playable slice) — do this first, ~20 min

No new models. Settings and small effects only.

1. Sun: warm golden-hour (#ffd9a0), intensity ~1.5x current, low angle, long shadows.
2. Fog: warm haze (#e8c9a0), lower density. Distance should look misty, not dark.
3. Hemisphere fill: sky #ffe9c4, ground #7a8f5a, brighter than now.
4. Ground: lighter, greener grass tint. Dirt path in warm tan.
5. Boulders: lighter warmer stone, a little moss green on top.
6. Sun shafts: 3-4 translucent additive cone meshes through the bamboo.
7. Drifting dust/pollen: one Points object, ~150 particles.
8. Rename every "Elder Shiba" to "Elder Doge" (Hud.tsx, terrain.ts, comments too).
9. Add a ?debug URL flag showing FPS, draw calls, triangles. Hidden otherwise.
10. Keep under 30 draw calls, one shadow light.

Done = screenshot saved to reviews/playable_slice/lighting_v1.png, PROGRESS.md updated.
