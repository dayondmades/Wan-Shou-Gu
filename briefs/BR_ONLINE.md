# Battle Royale Phase 2 — Online Multiplayer Design (`The Pull`)

> **Status:** Design only (do not build until Phase 1 solo-vs-bots is reviewed and locked).

## 1. Architecture Overview
- **Authoritative Server:** Node.js + TypeScript using **Colyseus** (WebSocket rooms, schema delta compression, built-in room lifecycle).
- **Hosting:** Single lightweight container (Cloud Run / Fly.io / Railway) close to players; static client remains on Firebase Hosting (`wan-shou-gu.web.app`).
- **Room Capacity:** `20` fighters per room (`maxClients = 20`). Any empty slots when the 10 s lobby countdown ends are automatically filled by server-side AI bots using the exact same `BotRuntime` logic from Phase 1.

## 2. Tick Rate, Snapshots & Client Prediction
- **Server simulation tick:** `20 Hz` (50 ms step) — runs authoritative movement validation, zone shrink (`The Pull`), loot pickups, bridge rope HP, crate destruction, projectile raycasts, melee hit checks, and injury timers (bleed/limp/heal channels).
- **Client input stream:** Client sends compact input packets (`seq`, `moveX`, `moveZ`, `yaw`, `actions` bitmask: strike / duck / jump / focus / interact) at 20–30 Hz.
- **Client-side prediction & reconciliation:**
  - Local player runs `resolveBrCollisions` and `getBrSurfaceHeight` immediately at 60 fps for responsive mobile feel, buffering unacknowledged inputs by `seq`.
  - When a `20 Hz` server snapshot arrives, client snaps/lerps if error > `0.25 m` and replays buffered inputs.
- **Remote fighter interpolation:** Remote players and server bots render with a `100 ms` interpolation buffer (`lerp` position + shortest-arc `yaw`), keeping 19 other fighters smooth on 4G/LTE mobile networks.

## 3. Matchmaking, Lobby Codes & Bot Backfill
- **Quick Match (`joinOrCreate('the_pull')`):** Joins the newest open room in `'lobby'` or `'countdown'` state. Once 4+ humans join (or 1 human clicks Start), a 10 s countdown begins; at `0 s` the room locks and fills remaining slots up to 20 with named bots.
- **Private Lobby Codes:** `create('the_pull', { private: true })` generates a 5-character room code (e.g. `SHIBA`). Friends enter the code in the Lobby screen to join the same room; host can start early with bot backfill.
- **Reconnect:** Short 15 s Colyseus `allowReconnection` grace window for mobile app switches / network blips.

## 4. Anti-Cheat Basics (Authoritative Rules)
- **Movement validation:** Server clamps max displacement per tick (`RUN_SPEED * dt * 1.15`, factoring in `limp` and `inWater` multipliers) and resolves collisions server-side — clients cannot teleport or walk through cover/barriers.
- **Hit & Damage authority:** Clients only send `attack` / `shoot` intents with timestamp + aim `yaw`. Server runs the reach/cone check, barrier raycast (`raycastBarrier`), i-frame check (`isDucking` / `isAirborne`), armour absorption, bleed/limp rolls, and kill attribution.
- **Stealth authority:** Server omits/masks positions of players who are `hidden` (tall grass or inside an active smoke cloud) from other clients' snapshots beyond 3 m, preventing wallhack/minimap leaks.
- **Loot & Bridge authority:** First valid pickup/hit message wins on the server; client never mutates inventory or `bridgeCut` unilaterally.

## 5. Phase 1 → Phase 2 Refactor Map (Zero Throwaway Work)
Phase 1 was structured so almost all code moves cleanly into Phase 2:

| Phase 1 File | What Changes for Phase 2 |
| --- | --- |
| `src/br/brTypes.ts` | **Shared 1:1** into a `packages/shared/` package imported by both client and Colyseus server. |
| `src/br/brMap.ts` | **Shared 1:1** (`SPAWN_SHRINES`, `BR_COVER_BOXES`, `resolveBrCollisions`, `getBrSurfaceHeight`, `raycastBarrier`) — pure TypeScript with zero Three.js dependencies, so the Node server runs identical collision & raycast math! |
| `src/br/brStore.ts` | Replace local `tickLobbyAndZone` / `damagePlayerBr` / `pickupNearbyLoot` mutations with thin WebSocket senders (`room.send(...)`) and a `room.onStateChange` listener that hydrates the exact same Zustand state fields. |
| `src/br/BattleRoyaleScene.tsx` | Move the 5 Hz bot AI & projectile simulation loop (`useFrame` steps 2–6) to the Colyseus room tick; keep all `InstancedMesh` rendering, Crimson Pull shader, and VFX untouched on the client. |
| `src/br/BattleRoyaleHud.tsx` | Keep 100% of the mobile HUD, lobby, countdown, spectate, and result UI; add a 5-char Lobby Code input/display in the Lobby panel. |
