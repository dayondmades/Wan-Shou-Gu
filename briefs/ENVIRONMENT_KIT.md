# Environment kit v1 — make the valley look like the concept art

Reference: art/characters/hero-ronin-ref-walk.png (stone steps, bamboo, pagoda, spring, waterfall)
and the valley concept art in art/. Goal: the first area, "The Spring Path", should look like those
images. Realistic but heroic: warm golden hour, mist, moss, lanterns, turquoise spring.
Speed mode applies: two review stops only, don't polish, reuse scripts.

## Build as a modular kit (Blender 5.3 via MCP, one .blend: environment-kit_v001.blend)
Export ONE GLB with named pieces (apps/web/public/models/env-kit.glb), placed by code with
InstancedMesh wherever repeated. Budgets: whole kit <= 4 MB Draco, <= 6 materials, 1024 px
textures (tileable stone/moss/wood/roof atlases), each piece <= 3,000 tris, LOD2 for bamboo.

Pieces (priority order):
1. Stone steps (straight, curved, landing), moss-covered, 3 variants
2. Real rocks and boulders, 5 variants with moss (replace the faceted placeholder rocks)
3. Bamboo: 3 stalk variants with leaf cards (alpha-cutout), grove clusters, wind sway in shader
4. Pagoda / small shrine (the Elder's spring shrine), curved tiled roof, wooden pillars
5. Wooden bridge + railing, fence segments
6. Stone lantern (glowing), hanging paper lantern (emissive), banner pole
7. Water: spring pool rim stones, small waterfall (animated scrolling-texture plane + mist sprite)
8. Ground: tileable grass/path/moss blend textures, fern + grass tuft cards, flower patches
9. Distant backdrop: 3 layered cliff/mountain silhouette planes with fog gradient (cheap, 4 draw calls)
   to reproduce the tall misty karst peaks from the concept art.

## Scene layout: "The Spring Path"
Replace the current boulders/bamboo in ValleyScene.tsx with the kit.
- Winding stone-step path from the spawn point up to the spring.
- Shrine beside the spring with the Elder Doge NPC in front of it.
- Bamboo grove left, cliffs + waterfall behind the spring, lanterns lining the path.
- Backdrop mountain layers with fog.
- Keep colliders simple (circles/boxes as now). Keep the player's spawn and Elder position.

## Look
- Keep the current warm lighting (it works). Add light bloom on lanterns and the spring.
- Fog colour #e8c9a0, add height fog so valleys fill with mist.
- Water: turquoise with gold glints, soft foam at edges.
- No logos or text on the environment.

## Performance rules (phone first)
- <= 60 draw calls total, <= 120k triangles on screen, one shadow light, fps >= 30 on a mid
  phone. Use instancing, merged static geometry, texture atlases, cheap shaders.
- Test with ?debug, report fps/tris/draw calls on desktop AND phone.

## Process
Stop A: after the kit pieces are modelled and textured: one turntable-style contact sheet.
Stop B: after the scene is built in the game: 3 screenshots from the player camera.
Update PROGRESS.md after each step.
