# Traversal v1: bridges, stairs, climbing (speed mode)

Current collision is an analytical heightfield + circles. Extend it, don't replace it.

## 1. Walkable surfaces (do first)
- Bridge: arched wooden bridge is walkable. Add a "walk surface" patch (height function along the
  deck, with railing colliders as thin boxes). Player walks on, over, and off it with the camera
  following smoothly. No snapping or floating.
- Stairs and stone steps: ground height follows the steps (smooth ramp collider, no bunny-hopping).
  Step-up for small ledges (<= 0.35 m) automatically.
- Slopes: slow slightly uphill, speed up downhill, never stick on slopes <= 45 deg.
- Fix any prop or rock the player clips into.

## 2. Climbing (new state)
- Ladders / bamboo scaffolds / vine walls: press E (or tap the Interact button) near a climbable
  to attach. Move up/down with W/S, climb animation (loop), E or Jump to let go.
- Ledges: jump toward a ledge (<= 1.6 m high) and he grabs and mantles up automatically.
- Climb clips needed: climb_idle, climb_up (loop), mantle. Retarget on the Ronin rig. Staff stays
  on the back while climbing.
- Camera: pull back slightly and tilt while climbing, return on release.

## 3. Level hooks
- Spring Path: make the bridge actually cross the stream and add one short bamboo ladder up to a
  small ledge with a lantern shrine (reward: a small XP pickup) to test climbing.
- Mark climbable surfaces in the scene data with a type and bounds so enemies/NPCs can reuse them.

## 4. Rules
- Mobile: add an Interact button next to Strike/Dodge (shows only near a climbable). Joystick up/
  down climbs.
- Keep <= 60 draw calls, phone fps >= 30. Report with ?debug.
- Enemies (Paper Hands) can't follow up ladders in v1. Keep that simple.
