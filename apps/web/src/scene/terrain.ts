// Valley layout, analytical heightfield, walkable bridge/stairs/ledge surfaces,
// solid barrier colliders (fences, bridge railings, shrine, rocks, lanterns, cliff wall),
// and climbable surface metadata (shared by player & enemies).

export const SPRING_POS = { x: 0, z: -10.5, radius: 4.2 };
export const ELDER_POS = { x: 2.8, z: -6.8 };
export const SHRINE_POS = { x: 6.2, z: -8.8 };
export const PLAYER_SPAWN = { x: 0, z: 6.5 };
export const WORLD_RADIUS = 30;

export interface CircleCollider {
  x: number;
  z: number;
  r: number;
}

/** Oriented 2D box barrier (blocks characters from both sides — fences, bridge railings, walls). */
export interface BoxBarrier {
  x: number;
  z: number;
  halfW: number; // half-width along local X
  halfD: number; // half-depth along local Z
  ry: number; // rotation around Y (radians)
  /** Optional Y range; if omitted, blocks at all heights */
  minY?: number;
  maxY?: number;
}

/** Climbable surface metadata (shared by player traversal & future NPC/enemy awareness). */
export interface ClimbableSurface {
  id: string;
  type: 'ladder' | 'scaffold' | 'vine';
  x: number;
  z: number;
  minY: number;
  maxY: number;
  normalX: number;
  normalZ: number;
  halfWidth: number;
  topX: number;
  topZ: number;
}

/** Walkable arched wooden bridge crossing the western spring outlet stream. */
export const BRIDGE_CONFIG = {
  x: -6.4,
  z: -10.5,
  length: 5.2, // along Z (-13.1 .. -7.9)
  width: 2.35, // along X (-7.57 .. -5.23)
  archHeight: 0.55,
  plankTopBase: 0.19, // exact top of Env_Bridge planks (0.14 center + 0.045 half-thickness)
  baseY: -0.10,
};

/** Spring Path climbing test spot: mossy rocky terrace with lantern shrine & XP pickup. */
export const CLIMB_LEDGE = {
  x: 6.6,
  z: 1.6,
  halfW: 2.05,
  halfD: 2.05,
  topY: 2.95,
  xpPos: { x: 6.8, y: 3.65, z: 1.6 },
};

export const CLIMBABLES: ClimbableSurface[] = [
  {
    id: 'spring_path_ladder',
    type: 'ladder',
    x: CLIMB_LEDGE.x - CLIMB_LEDGE.halfW - 0.14,
    z: CLIMB_LEDGE.z,
    minY: 0.0,
    maxY: CLIMB_LEDGE.topY,
    normalX: -1,
    normalZ: 0,
    halfWidth: 0.65,
    topX: CLIMB_LEDGE.x - CLIMB_LEDGE.halfW + 0.72,
    topZ: CLIMB_LEDGE.z,
  },
];

/** Path centerline X as a gentle S-curve from spawn (z=10) to the Spring (z=-7). */
export function getPathCenterX(z: number): number {
  return Math.sin(z * 0.16) * 1.35;
}

/** Distance from point (x, z) to the worn dirt path (0 = center of path). */
export function getPathFactor(x: number, z: number): number {
  if (z < -10.5 || z > 15.0) return 0;
  const cx = getPathCenterX(z);
  const d = Math.abs(x - cx);
  const halfW = 1.95;
  if (d >= halfW + 1.4) return 0;
  const t = Math.max(0, Math.min(1, 1 - (d - halfW * 0.45) / 2.2));
  return t * t * (3 - 2 * t);
}

// Shared deterministic placements for fences & lanterns so visuals and solid barriers match 1:1
export const FENCE_PLACEMENTS: Array<{ x: number; z: number; ry: number }> = (() => {
  const arr: Array<{ x: number; z: number; ry: number }> = [];
  for (let z = 6.2; z >= -3.5; z -= 2.55) {
    const fx = getPathCenterX(z) - 2.35;
    const nextFx = getPathCenterX(z - 2.55) - 2.35;
    const yaw = Math.atan2(nextFx - fx, -2.55) + Math.PI * 0.5;
    arr.push({ x: fx, z, ry: yaw });
  }
  return arr;
})();

export const LANTERN_PLACEMENTS: Array<{ x: number; y: number | null; z: number; ry: number }> = [
  { x: getPathCenterX(4.8) - 2.15, y: null, z: 4.8, ry: 0.2 },
  { x: getPathCenterX(0.4) - 2.25, y: null, z: 0.4, ry: -0.15 },
  { x: getPathCenterX(-3.6) - 2.1, y: null, z: -3.6, ry: 0.1 },
  { x: getPathCenterX(2.4) + 2.15, y: null, z: 2.4, ry: -0.25 },
  { x: 4.3, y: null, z: -5.8, ry: -0.4 },
  { x: CLIMB_LEDGE.x + 1.15, y: CLIMB_LEDGE.topY - 0.02, z: CLIMB_LEDGE.z - 0.85, ry: -0.8 },
];

export const ROCK_PLACEMENTS: Array<{ x: number; z: number; sx: number; sy: number; sz: number; ry: number }> = [
  { x: -3.2, z: -13.9, sx: 1.5, sy: 1.0, sz: 1.2, ry: 1.2 },
  { x: 0.4, z: -15.0, sx: 1.8, sy: 1.2, sz: 1.3, ry: 2.1 },
  { x: 3.8, z: -13.5, sx: 1.4, sy: 0.9, sz: 1.1, ry: 0.9 },
  { x: 4.5, z: -9.8, sx: 1.2, sy: 0.8, sz: 1.0, ry: 2.6 },
  { x: -3.4, z: -7.5, sx: 1.0, sy: 0.65, sz: 0.9, ry: 1.7 },
  { x: -5.8, z: 2.5, sx: 1.6, sy: 1.1, sz: 1.3, ry: 0.5 },
  { x: -7.2, z: -3.5, sx: 1.9, sy: 1.25, sz: 1.5, ry: 2.8 },
  { x: 7.8, z: -4.2, sx: 1.7, sy: 1.1, sz: 1.4, ry: 0.3 },
  { x: -4.8, z: 9.2, sx: 1.3, sy: 0.85, sz: 1.1, ry: 1.1 },
  { x: 5.2, z: 8.6, sx: 1.5, sy: 1.0, sz: 1.2, ry: 2.4 },
  { x: -11.5, z: -8.5, sx: 2.4, sy: 1.7, sz: 2.0, ry: 0.7 },
  { x: 11.8, z: -9.2, sx: 2.2, sy: 1.6, sz: 1.8, ry: 1.6 },
  { x: -10.2, z: 4.8, sx: 2.0, sy: 1.4, sz: 1.7, ry: 2.2 },
  { x: 10.6, z: 5.5, sx: 2.1, sy: 1.35, sz: 1.6, ry: 0.2 },
  { x: 0.8, z: -18.5, sx: 2.8, sy: 1.9, sz: 2.2, ry: 1.4 },
  { x: -6.5, z: -17.2, sx: 2.5, sy: 1.75, sz: 2.0, ry: 2.9 },
  { x: 7.2, z: -16.8, sx: 2.4, sy: 1.65, sz: 1.9, ry: 0.8 },
];

export const COLLIDERS: CircleCollider[] = [
  // Spring basin (keep player on shore)
  { x: SPRING_POS.x, z: SPRING_POS.z, r: SPRING_POS.radius - 0.55 },
  // Elder Doge NPC
  { x: ELDER_POS.x, z: ELDER_POS.z, r: 0.75 },
  // Elder's Spring Shrine plinth
  { x: SHRINE_POS.x, z: SHRINE_POS.z, r: 2.55 },
  // Banner pole
  { x: 3.6, z: -4.4, r: 0.32 },
  // Ground-level Stone Lanterns
  ...LANTERN_PLACEMENTS.filter((l) => l.y === null).map((l) => ({ x: l.x, z: l.z, r: 0.42 })),
  // Waterfall cliff rocks
  { x: -2.6, z: -15.4, r: 1.8 },
  { x: 2.7, z: -15.3, r: 1.8 },
  { x: 0.0, z: -16.6, r: 2.3 },
  { x: -2.0, z: -14.2, r: 1.15 },
  { x: 2.1, z: -14.1, r: 1.15 },
  // Valley rocks
  ...ROCK_PLACEMENTS.map((r) => ({ x: r.x, z: r.z, r: Math.max(r.sx, r.sz) * 0.74 })),
];

/** Solid oriented box barriers: bridge side railings (blocks from BOTH inside & outside!) + rustic fences! */
export const BOX_BARRIERS: BoxBarrier[] = [
  // Bridge Left Railing (solid wall along X = BRIDGE_CONFIG.x - 1.12)
  {
    x: BRIDGE_CONFIG.x - BRIDGE_CONFIG.width * 0.5,
    z: BRIDGE_CONFIG.z,
    halfW: 0.14,
    halfD: BRIDGE_CONFIG.length * 0.5 + 0.08,
    ry: 0,
  },
  // Bridge Right Railing (solid wall along X = BRIDGE_CONFIG.x + 1.12)
  {
    x: BRIDGE_CONFIG.x + BRIDGE_CONFIG.width * 0.5,
    z: BRIDGE_CONFIG.z,
    halfW: 0.14,
    halfD: BRIDGE_CONFIG.length * 0.5 + 0.08,
    ry: 0,
  },
  // Rustic wooden path fences (blocks walking through barricades!)
  ...FENCE_PLACEMENTS.map((f) => ({
    x: f.x,
    z: f.z,
    halfW: 1.32,
    halfD: 0.16,
    ry: f.ry,
  })),
];

/** Smooth valley terrain height at world (x, z) — base ground without bridge/ledge patches. */
export function getGroundHeight(x: number, z: number): number {
  const distSpring = Math.hypot(x - SPRING_POS.x, z - SPRING_POS.z);
  const basin = distSpring < 6.2 ? -0.58 * Math.pow(Math.max(0, 1 - distSpring / 6.2), 1.7) : 0;

  // Shallow western outlet stream channel under the walkable bridge
  const inStreamX = x < -3.5 && x > -11.5;
  const streamDistZ = Math.abs(z - BRIDGE_CONFIG.z);
  const streamCarve =
    inStreamX && streamDistZ < 2.2 ? -0.42 * Math.pow(1 - streamDistZ / 2.2, 1.5) : 0;

  // Gentle organic valley rolling hills across the entire 112m+ Battle Royale arena
  const roll =
    Math.sin(x * 0.085) * Math.cos(z * 0.075) * 0.42 +
    Math.sin((x + z) * 0.15) * 0.14 +
    Math.cos(x * 0.038 - z * 0.042) * 0.55;

  // Soft valley rim hills ONLY outside the 58 m Battle Royale arena (never giant vertical walls inside the map!)
  const rCenter = Math.hypot(x, z + 4.0);
  const rim = rCenter > 58.0 ? Math.min(8.5, Math.pow((rCenter - 58.0) * 0.14, 1.5) * 1.4) : 0;

  const pathFlat = getPathFactor(x, z);
  const elderDist = Math.hypot(x - ELDER_POS.x, z - ELDER_POS.z);
  const elderFlat = elderDist < 2.4 ? 1 - elderDist / 2.4 : 0;
  const flatMask = Math.max(pathFlat * 0.78, elderFlat * 0.9);

  return Math.min(basin, streamCarve) + roll * (1 - flatMask * 0.72) + rim;
}

/**
 * Arched wooden bridge walk surface height.
 * Because BOX_BARRIERS solidly block side entry, any character inside the bridge corridor
 * entered cleanly through the open front/back ends and ALWAYS walks ON TOP of the arched deck!
 */
export function getBridgeDeckY(x: number, z: number): number | null {
  const dx = Math.abs(x - BRIDGE_CONFIG.x);
  const dz = z - BRIDGE_CONFIG.z;
  const halfLen = BRIDGE_CONFIG.length * 0.5;
  const halfW = BRIDGE_CONFIG.width * 0.5;
  if (dx > halfW || Math.abs(dz) > halfLen + 0.35) return null;

  // Smooth entry/exit ramp blend at the very ends so there's zero pop
  const absDz = Math.abs(dz);
  const t = Math.min(1, absDz / halfLen);
  const deckY = BRIDGE_CONFIG.baseY + (1 - t * t) * BRIDGE_CONFIG.archHeight + BRIDGE_CONFIG.plankTopBase;

  if (absDz > halfLen) {
    const blend = Math.max(0, 1 - (absDz - halfLen) / 0.35);
    const groundY = getGroundHeight(x, z);
    return groundY * (1 - blend) + deckY * blend;
  }
  return deckY;
}

/**
 * Walkable surface height at (x, z) given the character's current Y:
 * smoothly follows terrain, stone steps, arched bridge deck, and climbable ledge top.
 */
export function getSurfaceHeight(x: number, z: number, currentY: number): number {
  let y = getGroundHeight(x, z);

  // Smooth stone-step ramp boost along the Spring Path
  const pathW = getPathFactor(x, z);
  if (pathW > 0.25 && z <= 8.4 && z >= -6.2) {
    y += 0.09 * Math.min(1, (pathW - 0.25) / 0.5);
  }

  // Arched wooden bridge deck — always walkable on top whenever inside the bridge corridor!
  const bridgeY = getBridgeDeckY(x, z);
  if (bridgeY !== null) {
    y = Math.max(y, bridgeY);
  }

  // Walkable climb ledge terrace top
  const lx = Math.abs(x - CLIMB_LEDGE.x);
  const lz = Math.abs(z - CLIMB_LEDGE.z);
  if (lx <= CLIMB_LEDGE.halfW + 0.15 && lz <= CLIMB_LEDGE.halfD + 0.15) {
    if (currentY >= CLIMB_LEDGE.topY - 0.45) {
      y = Math.max(y, CLIMB_LEDGE.topY);
    }
  }

  return y;
}

export function checkLedgeMantle(
  x: number,
  y: number,
  z: number,
  yaw: number
): { topX: number; topY: number; topZ: number } | null {
  const heightDiff = CLIMB_LEDGE.topY - y;
  if (heightDiff < 0.35 || heightDiff > 1.65) return null;

  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  const probeX = x + fwdX * 0.65;
  const probeZ = z + fwdZ * 0.65;

  const inX = Math.abs(probeX - CLIMB_LEDGE.x) <= CLIMB_LEDGE.halfW;
  const inZ = Math.abs(probeZ - CLIMB_LEDGE.z) <= CLIMB_LEDGE.halfD;
  if (!inX || !inZ) return null;

  return {
    topX: x + fwdX * 0.85,
    topY: CLIMB_LEDGE.topY,
    topZ: z + fwdZ * 0.85,
  };
}

export function findNearestClimbable(x: number, y: number, z: number): ClimbableSurface | null {
  for (const c of CLIMBABLES) {
    const dx = x - c.x;
    const dz = z - c.z;
    const horizDist = Math.hypot(dx, dz);
    if (horizDist <= 1.25 && y >= c.minY - 0.6 && y <= c.maxY + 0.6) {
      return c;
    }
  }
  return null;
}

/** Push circle (nx, nz, charRadius) out of an oriented 2D BoxBarrier from EITHER side! */
function resolveOrientedBox(
  nx: number,
  nz: number,
  charRadius: number,
  box: BoxBarrier
): { x: number; z: number } {
  const cos = Math.cos(-box.ry);
  const sin = Math.sin(-box.ry);
  const dx = nx - box.x;
  const dz = nz - box.z;
  // Transform into box local coordinates
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;

  const clampedX = Math.max(-box.halfW, Math.min(box.halfW, lx));
  const clampedZ = Math.max(-box.halfD, Math.min(box.halfD, lz));
  const diffX = lx - clampedX;
  const diffZ = lz - clampedZ;
  const distSq = diffX * diffX + diffZ * diffZ;

  if (distSq >= charRadius * charRadius) {
    return { x: nx, z: nz };
  }

  let pushLx = 0;
  let pushLz = 0;
  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const push = charRadius - dist;
    pushLx = (diffX / dist) * push;
    pushLz = (diffZ / dist) * push;
  } else {
    // Center is inside box: push out along shallowest axis
    const penX = box.halfW - Math.abs(lx) + charRadius;
    const penZ = box.halfD - Math.abs(lz) + charRadius;
    if (penX < penZ) {
      pushLx = lx >= 0 ? penX : -penX;
    } else {
      pushLz = lz >= 0 ? penZ : -penZ;
    }
  }

  // Transform push vector back to world coordinates
  const cosW = Math.cos(box.ry);
  const sinW = Math.sin(box.ry);
  return {
    x: nx + (pushLx * cosW - pushLz * sinW),
    z: nz + (pushLx * sinW + pushLz * cosW),
  };
}

/**
 * Barrier-aware collision resolver for player & enemies:
 * blocks walking through fences, bridge side railings (both sides!), climb ledge base,
 * rocks, shrine, lanterns, waterfall cliffs, and valley boundary.
 */
export function resolveCollisions(
  x: number,
  z: number,
  y = 0,
  charRadius = 0.45
): { x: number; z: number } {
  let nx = x;
  let nz = z;

  // 1. Solid oriented box barriers (bridge side railings + rustic fences)
  for (const box of BOX_BARRIERS) {
    if (box.minY !== undefined && y < box.minY) continue;
    if (box.maxY !== undefined && y > box.maxY) continue;
    const res = resolveOrientedBox(nx, nz, charRadius, box);
    nx = res.x;
    nz = res.z;
  }

  // 2. Climb ledge rock base box collider (blocks when below ledge top)
  if (y < CLIMB_LEDGE.topY - 0.45) {
    const minX = CLIMB_LEDGE.x - CLIMB_LEDGE.halfW - charRadius;
    const maxX = CLIMB_LEDGE.x + CLIMB_LEDGE.halfW + charRadius;
    const minZ = CLIMB_LEDGE.z - CLIMB_LEDGE.halfD - charRadius;
    const maxZ = CLIMB_LEDGE.z + CLIMB_LEDGE.halfD + charRadius;
    if (nx > minX && nx < maxX && nz > minZ && nz < maxZ) {
      const penL = nx - minX;
      const penR = maxX - nx;
      const penB = nz - minZ;
      const penF = maxZ - nz;
      const m = Math.min(penL, penR, penB, penF);
      if (m === penL) nx = minX;
      else if (m === penR) nx = maxX;
      else if (m === penB) nz = minZ;
      else nz = maxZ;
    }
  }

  // 3. Circle colliders (rocks, spring, Elder, Shrine, lanterns, waterfall cliffs)
  for (const c of COLLIDERS) {
    const dx = nx - c.x;
    const dz = nz - c.z;
    const dist = Math.hypot(dx, dz);
    const minD = c.r + charRadius;
    if (dist < minD) {
      const ux = dist > 1e-4 ? dx / dist : 1;
      const uz = dist > 1e-4 ? dz / dist : 0;
      nx = c.x + ux * minD;
      nz = c.z + uz * minD;
    }
  }

  // 4. Keep inside playable valley floor
  const rLim = 24.5;
  const r = Math.hypot(nx, nz + 2.0);
  if (r > rLim) {
    const s = rLim / r;
    nx *= s;
    nz = (nz + 2.0) * s - 2.0;
  }

  return { x: nx, z: nz };
}
