// Battle Royale ("The Pull") — 360 m World Map (7 Zones, playable radius 170 m, finale 12 m)
// Single analytical heightmap shared by the 200x200 terrain mesh and all physics/collision/AI.

import type { ClimbableSurface } from '../scene/terrain';
import type { LootItem, LootKind, LootRarity } from './brTypes';

export const BR_WORLD_SIZE = 380;
export const BR_ARENA_RADIUS = 170;

export interface NamedZone {
  id: 'village' | 'spring' | 'bamboo' | 'waterfall' | 'bridge' | 'mill' | 'highpass';
  name: string;
  shortName: string;
  x: number;
  z: number;
  radius: number;
}

export const BR_ZONES: NamedZone[] = [
  { id: 'village', name: 'Village', shortName: 'Village', x: 0, z: 0, radius: 34 },
  { id: 'spring', name: 'Spring Path', shortName: 'Spring', x: 0, z: 92, radius: 44 },
  { id: 'bamboo', name: 'Bamboo Grove', shortName: 'Bamboo', x: -88, z: 62, radius: 52 },
  { id: 'waterfall', name: 'Waterfall Cliffs', shortName: 'Cliffs', x: -86, z: -74, radius: 52 },
  { id: 'bridge', name: 'The Bridge', shortName: 'Bridge', x: 46, z: -6, radius: 22 },
  { id: 'mill', name: 'Mill Ruins', shortName: 'Mill', x: 96, z: -8, radius: 46 },
  { id: 'highpass', name: 'High Pass', shortName: 'High Pass', x: 0, z: -112, radius: 52 },
];

export const BR_BRIDGE_CONFIG = {
  x: 46,
  z: -6,
  lengthX: 24, // spans east-west across the gorge (x: 34 .. 58)
  widthZ: 5.2, // z: -8.6 .. -3.4
  deckY: 3.1,
  archHeight: 0.7,
};

// Two cuttable rope posts at each end of the rope bridge
export const BRIDGE_ROPE_POSTS: Array<{ index: 0 | 1; x: number; z: number }> = [
  { index: 0, x: BR_BRIDGE_CONFIG.x - BR_BRIDGE_CONFIG.lengthX * 0.46, z: BR_BRIDGE_CONFIG.z - 2.2 },
  { index: 1, x: BR_BRIDGE_CONFIG.x + BR_BRIDGE_CONFIG.lengthX * 0.46, z: BR_BRIDGE_CONFIG.z + 2.2 },
];

export interface CoverBox {
  id: string;
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  yOffset?: number;
  kind: 'house' | 'ruin' | 'crate' | 'wall' | 'arch' | 'pillar' | 'wagon' | 'well' | 'bamboo';
  destructible?: boolean;
  walkableTop?: boolean;
}

export interface WalkableRamp {
  id: string;
  x0: number;
  z0: number;
  y0: number;
  x1: number;
  z1: number;
  y1: number;
  halfWidth: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Single authoritative 360 m heightmap for Stage A terrain mesh + collision.
 * - Centre (0, 0): Village terrace (~2.8 m)
 * - South (0, +92): Spring Path meadow (~0.6 m -> 2.8 m) with Spring pool basin at (0, +88)
 * - SW (-88, +62): Bamboo Grove rolling hills (1.5 .. 4.5 m)
 * - NW (-86, -74): Waterfall Cliffs high plateau (+11.5 m) + plunge pool (-1.4 m at -72, -56)
 * - Gorge along x ≈ 46 (z: -60 .. +70): carved creek valley (-3.6 m) spanned by The Bridge
 * - East (+96, -8): Mill Ruins riverside terrace (~1.8 m)
 * - North (0, -112): High Pass snowy mountain ridge (highest point, +16.5 m)
 * - Beyond r > 168 m: perimeter cliff wall rising to +38 m so zero void is ever visible
 */
export function getBrTerrainHeight(x: number, z: number): number {
  // Base gentle valley undulation
  let h =
    2.4 +
    Math.sin(x * 0.032) * Math.cos(z * 0.028) * 1.15 +
    Math.sin(x * 0.075 + z * 0.06) * 0.42;

  // 1. Village centre terrace (flat playable square around 0, 0)
  const dVillage = Math.hypot(x, z);
  const villageFlat = 1 - smoothstep(18, 38, dVillage);
  h = h * (1 - villageFlat) + 2.8 * villageFlat;

  // 2. South Spring Path gentle slope + glowing Spring basin at (0, 88)
  const dSpringPath = Math.abs(x) < 16 && z > 22 && z < 142 ? 1 - smoothstep(6, 16, Math.abs(x)) : 0;
  const southSlope = smoothstep(25, 125, z);
  h -= southSlope * 1.8 * (0.4 + 0.6 * dSpringPath);
  const dSpringPool = Math.hypot(x, z - 88);
  if (dSpringPool < 12) {
    h -= (1 - smoothstep(4.5, 12, dSpringPool)) * 2.7;
  }

  // 3. North-West Waterfall Cliffs high rock plateau (-92, -84) + plunge pool (-68, -54)
  const dCliffPlateau = Math.hypot((x + 96) * 0.85, (z + 86) * 0.85);
  const cliffRise = 1 - smoothstep(22, 48, dCliffPlateau);
  h += cliffRise * 10.5;
  const dPlunge = Math.hypot(x + 66, z + 52);
  if (dPlunge < 16) {
    h -= (1 - smoothstep(6, 16, dPlunge)) * 3.9;
  }

  // 4. North High Pass snowy mountain ridge (highest point at 0, -118)
  const dHighPass = Math.hypot(x * 0.72, z + 118);
  const passRise = 1 - smoothstep(24, 72, dHighPass);
  h += passRise * 14.2;

  // 5. River Gorge running north-south between Village and Mill Ruins (x ≈ 46 + gentle meander)
  const gorgeCenterX = 46 + Math.sin(z * 0.028) * 5.0;
  const distGorge = Math.abs(x - gorgeCenterX);
  const gorgeWindow = (1 - smoothstep(85, 130, Math.abs(z))) * (1 - smoothstep(5.5, 16.5, distGorge));
  h -= gorgeWindow * 6.4;

  // 6. East Mill Ruins riverside terrace (flattened around +96, -8)
  const dMill = Math.hypot(x - 96, z + 8);
  const millFlat = 1 - smoothstep(18, 36, dMill);
  h = h * (1 - millFlat) + 1.8 * millFlat;

  // 7. Perimeter mountain cliff wall outside playable 170 m circle (eliminates black void!)
  const rEdge = Math.hypot(x, z);
  if (rEdge > 164) {
    const t = Math.min(1, (rEdge - 164) / 34);
    h += t * t * 36.0 + Math.sin(Math.atan2(z, x) * 14) * t * 3.5;
  }

  return h;
}

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function fbm2(x: number, z: number): number {
  let v = 0;
  let amp = 0.5;
  let fx = x;
  let fz = z;
  for (let i = 0; i < 3; i++) {
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const ux = fx - ix;
    const uz = fz - iz;
    const sx = ux * ux * (3 - 2 * ux);
    const sz = uz * uz * (3 - 2 * uz);
    const a = hash2(ix, iz);
    const b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1);
    const d = hash2(ix + 1, iz + 1);
    v += amp * (a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz);
    fx *= 2.05;
    fz *= 2.05;
    amp *= 0.5;
  }
  return v;
}

/** Rich high-contrast vertex splat color [r, g, b] for the terrain (grass, rock, mud, snow, cobble, paths). */
export function getBrTerrainColor(x: number, z: number, h: number, slope: number): [number, number, number] {
  const n1 = fbm2(x * 0.055, z * 0.055);
  const n2 = fbm2(x * 0.16 + 17.3, z * 0.16 - 9.1);

  // Base: sunlit natural valley grass with organic FBM variation
  let r = 0.28 + n1 * 0.12 + n2 * 0.05;
  let g = 0.42 + n1 * 0.14 + n2 * 0.06;
  let b = 0.21 + n1 * 0.06;

  // Bamboo Grove SW: rich shaded forest moss
  const dBamboo = Math.hypot(x + 88, z - 62);
  if (dBamboo < 62) {
    const bm = 1 - smoothstep(22, 62, dBamboo);
    r *= 1 - bm * 0.22;
    g *= 1 - bm * 0.14;
    b *= 1 - bm * 0.18;
  }

  // Worn warm dirt trails connecting Village -> Spring, Bamboo, Bridge, High Pass
  const onSouthPath = Math.abs(x - Math.sin(z * 0.05) * 3.5) < 4.5 && z > -8 && z < 134;
  const onEastPath = Math.abs(z + 6) < 4.2 && x > 14 && x < 98;
  const onNorthPath = Math.abs(x - Math.sin(z * 0.04) * 5.0) < 4.6 && z < -12 && z > -138;
  const onSwPath = Math.abs(x + z * 1.15) < 5.6 && x < -14 && x > -104 && z > 12 && z < 88;
  if (onSouthPath || onEastPath || onNorthPath || onSwPath) {
    const pm = 0.72 + n2 * 0.28;
    r = r * (1 - pm) + (0.48 + n1 * 0.10) * pm;
    g = g * (1 - pm) + (0.41 + n1 * 0.08) * pm;
    b = b * (1 - pm) + (0.29 + n1 * 0.06) * pm;
  }

  // Village warm sunlit cobblestone square
  const dVil = Math.hypot(x, z);
  if (dVil < 26) {
    const vm = 1 - smoothstep(16, 26, dVil);
    const cob = 0.44 + n2 * 0.12;
    r = r * (1 - vm) + cob * vm;
    g = g * (1 - vm) + (cob * 0.96) * vm;
    b = b * (1 - vm) + (cob * 0.90) * vm;
  }

  // Damp river bank earth near gorge creek, spring pool, plunge pool, and mill
  const gorgeCenterX = 46 + Math.sin(z * 0.028) * 5.0;
  const nearWater =
    h < 0.35 ||
    Math.abs(x - gorgeCenterX) < 13 ||
    Math.hypot(x, z - 88) < 13 ||
    Math.hypot(x + 66, z + 52) < 18 ||
    Math.hypot(x - 96, z + 8) < 22;
  if (nearWater && h < 2.2) {
    const mud = 0.62 + n2 * 0.22;
    r = r * (1 - mud) + (0.28 + n1 * 0.08) * mud;
    g = g * (1 - mud) + (0.25 + n1 * 0.07) * mud;
    b = b * (1 - mud) + (0.20 + n1 * 0.06) * mud;
  }

  // Steep slopes, cliff faces & perimeter mountains -> weathered limestone/slate rock
  const rockMix = smoothstep(0.24, 0.62, slope + (n1 - 0.5) * 0.14);
  if (rockMix > 0) {
    const rk = 0.40 + n2 * 0.14;
    r = r * (1 - rockMix) + (rk * 0.96) * rockMix;
    g = g * (1 - rockMix) + (rk * 0.98) * rockMix;
    b = b * (1 - rockMix) + (rk * 1.02) * rockMix;
  }

  // High Pass sunlit snow drifts
  const snowMix = smoothstep(8.2, 13.5, h + (n1 - 0.5) * 2.4) * smoothstep(-32, -74, z);
  if (snowMix > 0) {
    const sn = 0.84 + n2 * 0.12;
    r = r * (1 - snowMix) + (sn * 0.97) * snowMix;
    g = g * (1 - snowMix) + (sn * 0.99) * snowMix;
    b = b * (1 - snowMix) + (sn * 1.02) * snowMix;
  }

  return [r, g, b];
}

export function getZoneNameAt(x: number, z: number): string {
  let best = 'Valley Outskirts';
  let bestScore = Infinity;
  for (const zf of BR_ZONES) {
    const d = Math.hypot(x - zf.x, z - zf.z);
    if (d <= zf.radius && d < bestScore) {
      bestScore = d;
      best = zf.name;
    }
  }
  return best;
}

// 20 Spawn Shrines: 3 in each of the 6 outer zones + 2 at the Village = 20
export const SPAWN_SHRINES: Array<{ id: number; zone: NamedZone['id']; x: number; z: number }> = [
  // Village (2)
  { id: 0, zone: 'village', x: -16, z: 14 },
  { id: 1, zone: 'village', x: 16, z: -14 },
  // Spring Path (3)
  { id: 2, zone: 'spring', x: -14, z: 68 },
  { id: 3, zone: 'spring', x: 16, z: 96 },
  { id: 4, zone: 'spring', x: -4, z: 132 },
  // Bamboo Grove (3)
  { id: 5, zone: 'bamboo', x: -64, z: 46 },
  { id: 6, zone: 'bamboo', x: -102, z: 72 },
  { id: 7, zone: 'bamboo', x: -78, z: 102 },
  // Waterfall Cliffs (3)
  { id: 8, zone: 'waterfall', x: -58, z: -42 },
  { id: 9, zone: 'waterfall', x: -96, z: -64 },
  { id: 10, zone: 'waterfall', x: -116, z: -92 },
  // The Bridge (3 — west approach, south gorge bank, east watch approach)
  { id: 11, zone: 'bridge', x: 28, z: -16 },
  { id: 12, zone: 'bridge', x: 64, z: -16 },
  { id: 13, zone: 'bridge', x: 32, z: 22 },
  // Mill Ruins (3)
  { id: 14, zone: 'mill', x: 84, z: -34 },
  { id: 15, zone: 'mill', x: 116, z: -8 },
  { id: 16, zone: 'mill', x: 96, z: 26 },
  // High Pass (3)
  { id: 17, zone: 'highpass', x: -24, z: -98 },
  { id: 18, zone: 'highpass', x: 26, z: -104 },
  { id: 19, zone: 'highpass', x: 0, z: -136 },
];

// Stage A blockout geometry at final positions for all 7 zones (walls, cover, ledges, landmarks)
export const BR_COVER_BOXES: CoverBox[] = [
  // --- 1. VILLAGE (Centre: square, stone well, bakery, herbalist stall, 5 shuttered houses, carts/crates) ---
  { id: 'vil_well', x: 0, z: 0, w: 3.2, h: 1.5, d: 3.2, kind: 'well' },
  { id: 'vil_bakery', x: 14, z: 8, w: 8.5, h: 4.8, d: 6.4, kind: 'house' },
  { id: 'vil_herbalist', x: -13, z: 7, w: 6.2, h: 3.4, d: 4.4, kind: 'house' },
  { id: 'vil_house_nw', x: -15, z: -11, w: 8.0, h: 5.2, d: 6.5, kind: 'house' },
  { id: 'vil_house_ne', x: 14, z: -12, w: 7.8, h: 5.0, d: 6.2, kind: 'house' },
  { id: 'vil_house_s', x: -12, z: 21, w: 7.4, h: 4.6, d: 5.8, kind: 'house' },
  { id: 'vil_crate_1', x: 5, z: 7, w: 1.6, h: 1.3, d: 1.6, kind: 'crate', destructible: true },
  { id: 'vil_crate_2', x: -6, z: -6, w: 1.6, h: 1.3, d: 1.6, kind: 'crate', destructible: true },
  { id: 'vil_cart_1', x: -5, z: 12, w: 3.2, h: 1.5, d: 1.8, kind: 'wagon' },
  { id: 'vil_cart_2', x: 8, z: -4, w: 2.8, h: 1.4, d: 1.7, kind: 'wagon' },

  // --- 2. SPRING PATH (South: shrine, boulders, lanterns) ---
  { id: 'spr_shrine', x: 9, z: 88, w: 4.2, h: 3.8, d: 4.2, kind: 'house' },
  { id: 'spr_rock_1', x: -11, z: 74, w: 4.4, h: 2.6, d: 3.8, kind: 'ruin' },
  { id: 'spr_rock_2', x: 12, z: 62, w: 3.8, h: 2.2, d: 3.4, kind: 'ruin' },
  { id: 'spr_rock_3', x: -9, z: 108, w: 4.8, h: 2.8, d: 4.0, kind: 'ruin' },
  { id: 'spr_crate_1', x: 4, z: 78, w: 1.5, h: 1.2, d: 1.5, kind: 'crate', destructible: true },

  // --- 3. BAMBOO GROVE (SW: fallen stalks cover, breakable fences, dense bamboo pillars) ---
  { id: 'bam_stalk_1', x: -74, z: 56, w: 7.5, h: 1.1, d: 1.1, kind: 'wagon' },
  { id: 'bam_stalk_2', x: -94, z: 68, w: 1.2, h: 1.1, d: 8.0, kind: 'wagon' },
  { id: 'bam_fence_1', x: -82, z: 48, w: 6.5, h: 1.4, d: 0.7, kind: 'crate', destructible: true },
  { id: 'bam_fence_2', x: -98, z: 80, w: 6.2, h: 1.4, d: 0.7, kind: 'crate', destructible: true },
  { id: 'bam_clump_1', x: -72, z: 72, w: 2.4, h: 11.0, d: 2.4, kind: 'bamboo' },
  { id: 'bam_clump_2', x: -88, z: 52, w: 2.6, h: 12.0, d: 2.6, kind: 'bamboo' },
  { id: 'bam_clump_3', x: -106, z: 58, w: 2.8, h: 12.5, d: 2.8, kind: 'bamboo' },
  { id: 'bam_clump_4', x: -92, z: 88, w: 2.6, h: 11.5, d: 2.6, kind: 'bamboo' },
  { id: 'bam_clump_5', x: -64, z: 84, w: 2.4, h: 11.0, d: 2.4, kind: 'bamboo' },

  // --- 4. WATERFALL CLIFFS (NW: walkable mid & high ledges, carved steps, cliff cover) ---
  { id: 'wf_ledge_mid', x: -78, z: -66, w: 12.0, h: 4.2, d: 9.0, kind: 'wall', walkableTop: true },
  { id: 'wf_ledge_high', x: -92, z: -80, w: 14.0, h: 5.2, d: 10.0, kind: 'wall', walkableTop: true },
  { id: 'wf_pillar_1', x: -64, z: -72, w: 3.6, h: 9.5, d: 3.6, kind: 'ruin' },
  { id: 'wf_crate_1', x: -76, z: -66, w: 1.5, h: 1.2, d: 1.5, yOffset: 4.2, kind: 'crate', destructible: true },

  // --- 5. THE BRIDGE (East of Village: stone watch hut on east cliff) ---
  { id: 'br_watch_hut', x: 64, z: -6, w: 5.2, h: 4.2, d: 5.2, kind: 'house' },
  { id: 'br_cover_w', x: 31, z: -10, w: 2.4, h: 1.4, d: 1.4, kind: 'ruin' },

  // --- 6. MILL RUINS (East: collapsed mill walls, waterwheel block, kiln chimney, paper bales) ---
  { id: 'mill_wall_n', x: 94, z: -18, w: 14.0, h: 5.4, d: 1.8, kind: 'ruin' },
  { id: 'mill_wall_s', x: 96, z: 4, w: 11.0, h: 4.2, d: 1.8, kind: 'ruin' },
  { id: 'mill_wall_e', x: 105, z: -7, w: 1.8, h: 4.8, d: 12.0, kind: 'ruin' },
  { id: 'mill_wheel', x: 82, z: -10, w: 1.6, h: 6.4, d: 6.4, kind: 'wagon' },
  { id: 'mill_kiln', x: 112, z: -16, w: 3.8, h: 14.5, d: 3.8, kind: 'pillar' },
  { id: 'mill_bale_1', x: 92, z: -8, w: 2.2, h: 1.6, d: 2.2, kind: 'crate', destructible: true },
  { id: 'mill_bale_2', x: 98, z: -4, w: 2.2, h: 1.6, d: 2.2, kind: 'crate', destructible: true },
  { id: 'mill_bale_3', x: 95, z: -12, w: 2.2, h: 1.6, d: 2.2, kind: 'crate', destructible: true },

  // --- 7. HIGH PASS (North: Stone Arch pillars + lintel, wrecked wagons) ---
  { id: 'hp_arch_l', x: -6.5, z: -116, w: 3.0, h: 11.5, d: 3.4, kind: 'arch' },
  { id: 'hp_arch_r', x: 6.5, z: -116, w: 3.0, h: 11.5, d: 3.4, kind: 'arch' },
  { id: 'hp_wagon_1', x: -12, z: -102, w: 4.2, h: 2.1, d: 2.4, kind: 'wagon' },
  { id: 'hp_wagon_2', x: 11, z: -124, w: 4.4, h: 2.2, d: 2.5, kind: 'wagon' },
  { id: 'hp_crate_1', x: -7, z: -106, w: 1.6, h: 1.3, d: 1.6, kind: 'crate', destructible: true },
];

// Walkable ramps up onto Waterfall Cliffs ledges
export const BR_RAMPS: WalkableRamp[] = [
  {
    id: 'wf_ramp_1',
    x0: -68,
    z0: -66,
    y0: getBrTerrainHeight(-68, -66),
    x1: -73,
    z1: -66,
    y1: getBrTerrainHeight(-78, -66) + 4.2,
    halfWidth: 2.6,
  },
];

// Climbable ladders on Waterfall Cliffs ledges
export const BR_CLIMBABLES: ClimbableSurface[] = [
  {
    id: 'wf_ladder_mid',
    type: 'ladder',
    x: -78,
    z: -61.3,
    normalX: 0,
    normalZ: 1,
    minY: getBrTerrainHeight(-78, -61.3),
    maxY: getBrTerrainHeight(-78, -66) + 4.2,
    halfWidth: 0.9,
    topX: -78,
    topZ: -63.0,
  },
  {
    id: 'wf_ladder_high',
    type: 'ladder',
    x: -92,
    z: -74.8,
    normalX: 0,
    normalZ: 1,
    minY: getBrTerrainHeight(-92, -74.8),
    maxY: getBrTerrainHeight(-92, -80) + 5.2,
    halfWidth: 0.9,
    topX: -92,
    topZ: -77.0,
  },
];

// Tall grass stealth patches across Bamboo Grove, Spring Path, and Mill Ruins
export const TALL_GRASS_PATCHES: Array<{ x: number; z: number; r: number }> = [
  { x: -76, z: 62, r: 5.5 },
  { x: -96, z: 54, r: 5.8 },
  { x: -84, z: 78, r: 5.5 },
  { x: -58, z: 52, r: 4.8 },
  { x: -16, z: 86, r: 4.8 },
  { x: 18, z: 74, r: 4.5 },
  { x: 78, z: 14, r: 5.0 },
  { x: 108, z: 12, r: 4.8 },
  { x: -34, z: -24, r: 4.6 },
  { x: 24, z: 32, r: 4.6 },
];

export function isInTallGrass(x: number, z: number): boolean {
  for (const g of TALL_GRASS_PATCHES) {
    if (Math.hypot(x - g.x, z - g.z) <= g.r) return true;
  }
  return false;
}

export function getBrBridgeDeckY(x: number, z: number, bridgeCut: boolean): number | null {
  if (bridgeCut) return null;
  const dx = x - BR_BRIDGE_CONFIG.x;
  const dz = z - BR_BRIDGE_CONFIG.z;
  const halfLen = BR_BRIDGE_CONFIG.lengthX * 0.5;
  const halfW = BR_BRIDGE_CONFIG.widthZ * 0.5;
  if (Math.abs(dx) <= halfLen + 0.6 && Math.abs(dz) <= halfW) {
    const u = Math.min(1, Math.abs(dx) / halfLen);
    // Gentle suspension dip in the middle, anchored at gorge rims
    return BR_BRIDGE_CONFIG.deckY - (1 - u * u) * BR_BRIDGE_CONFIG.archHeight;
  }
  return null;
}

export interface BrWaterInfo {
  inWater: boolean;
  shallow: boolean;
  swimmable: boolean;
  surfaceY: number;
  depth: number;
}

/**
 * Authoritative water-depth query across all 3 BR water bodies:
 * - Gorge creek (y = -1.65)
 * - Waterfall plunge pool (y = -0.45)
 * - South Spring pool (y = -0.25)
 * Depth > 1.0 m -> swimmable; depth 0.08..1.0 m -> shallow wading (30% slower).
 */
export function getBrWaterInfo(x: number, z: number, y: number, bridgeCut: boolean): BrWaterInfo {
  if (getBrBridgeDeckY(x, z, bridgeCut) !== null && y >= BR_BRIDGE_CONFIG.deckY - 1.2) {
    return { inWater: false, shallow: false, swimmable: false, surfaceY: -99, depth: 0 };
  }

  let surfaceY: number | null = null;

  // 1. Gorge creek
  const gorgeCenterX = 46 + Math.sin(z * 0.028) * 5.0;
  if (Math.abs(x - gorgeCenterX) < 15.0 && Math.abs(z) < 108) {
    surfaceY = -1.65;
  }
  // 2. South Spring pool
  if (Math.hypot(x, z - 88) < 9.2) {
    surfaceY = surfaceY === null ? -0.25 : Math.max(surfaceY, -0.25);
  }
  // 3. Waterfall plunge pool
  if (Math.hypot(x + 66, z + 52) < 12.5) {
    surfaceY = surfaceY === null ? -0.45 : Math.max(surfaceY, -0.45);
  }

  if (surfaceY === null) {
    return { inWater: false, shallow: false, swimmable: false, surfaceY: -99, depth: 0 };
  }

  const floorY = getBrTerrainHeight(x, z);
  const depth = surfaceY - floorY;
  if (depth <= 0.08 || y > surfaceY + 0.65) {
    return { inWater: false, shallow: false, swimmable: false, surfaceY, depth: Math.max(0, depth) };
  }
  const swimmable = depth > 1.0;
  return {
    inWater: true,
    shallow: !swimmable,
    swimmable,
    surfaceY,
    depth,
  };
}

/** Find a walkable dry shore/bank exit within 2.8 m when pressing Jump at water's edge. */
export function findBrShoreExit(
  x: number,
  z: number,
  yaw: number,
  waterSurfaceY: number
): { topX: number; topY: number; topZ: number } | null {
  const dirs = [
    yaw,
    yaw + 0.55,
    yaw - 0.55,
    yaw + 1.15,
    yaw - 1.15,
    yaw + Math.PI,
  ];
  for (const ang of dirs) {
    const dx = Math.sin(ang);
    const dz = Math.cos(ang);
    for (const dist of [1.4, 2.2, 2.9]) {
      const tx = x + dx * dist;
      const tz = z + dz * dist;
      const ty = getBrTerrainHeight(tx, tz);
      if (ty >= waterSurfaceY - 0.15 && ty <= waterSurfaceY + 1.65) {
        return { topX: tx, topY: ty, topZ: tz };
      }
    }
  }
  return null;
}

/** Water check: Gorge creek, Spring pool, or Waterfall plunge pool. */
export function isInWater(x: number, z: number, y: number, bridgeCut: boolean): boolean {
  return getBrWaterInfo(x, z, y, bridgeCut).inWater;
}

/** Smooth BR surface height: terrain + walkable bridge + Waterfall Cliffs ledges & ramps. */
export function getBrSurfaceHeight(x: number, z: number, currentY: number, bridgeCut: boolean): number {
  let h = getBrTerrainHeight(x, z);

  // Walkable rope bridge over the gorge
  const bridgeY = getBrBridgeDeckY(x, z, bridgeCut);
  if (bridgeY !== null && currentY >= bridgeY - 2.2) {
    h = Math.max(h, bridgeY);
  }

  // Walkable elevated ledges, boulders, ruins & crates (jump on and walk over!)
  for (const b of BR_COVER_BOXES) {
    if (Math.abs(x - b.x) <= b.w * 0.5 + 0.28 && Math.abs(z - b.z) <= b.d * 0.5 + 0.28) {
      const baseY = getBrTerrainHeight(b.x, b.z) + (b.yOffset ?? 0);
      const topY = baseY + b.h;
      if (currentY >= topY - 1.15) {
        h = Math.max(h, topY);
      }
    }
  }

  // Walkable tops of dynamic rocks, boulders, cliffs & set-piece scaffolds
  for (const d of flatDynamicColliders) {
    if (x >= d.minX - 0.28 && x <= d.maxX + 0.28 && z >= d.minZ - 0.28 && z <= d.maxZ + 0.28) {
      if (currentY >= d.maxY - 1.05) {
        h = Math.max(h, d.maxY);
      }
    }
  }

  // Walkable tops of 1.0 m solid mesh cells (zone-*.glb rocks/cliffs/houses + M5 cliff domes)
  const fx0 = Math.floor(x - 0.25);
  const fx1 = Math.floor(x + 0.25);
  const fz0 = Math.floor(z - 0.25);
  const fz1 = Math.floor(z + 0.25);
  for (let gx = fx0; gx <= fx1; gx++) {
    for (let gz = fz0; gz <= fz1; gz++) {
      const cell = mergedMeshCells.get(meshCellKey(gx, gz));
      if (cell && currentY >= cell.maxY - 1.05) {
        h = Math.max(h, cell.maxY);
      }
    }
  }

  // Walkable carved ramps
  for (const rp of BR_RAMPS) {
    const dx = rp.x1 - rp.x0;
    const dz = rp.z1 - rp.z0;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-4) continue;
    const t = ((x - rp.x0) * dx + (z - rp.z0) * dz) / lenSq;
    if (t >= -0.05 && t <= 1.05) {
      const px = rp.x0 + dx * t;
      const pz = rp.z0 + dz * t;
      if (Math.hypot(x - px, z - pz) <= rp.halfWidth) {
        const rampY = rp.y0 + (rp.y1 - rp.y0) * Math.max(0, Math.min(1, t));
        h = Math.max(h, rampY);
      }
    }
  }

  return h;
}

/** Raycast horizontal segment against cover boxes (blocks arrows & paper stars). */
export function raycastBarrier(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  brokenCrateIds: Set<string>
): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return false;
  const steps = Math.max(2, Math.ceil(len / 0.8));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = x0 + dx * t;
    const pz = z0 + dz * t;
    for (const b of BR_COVER_BOXES) {
      if (b.destructible && brokenCrateIds.has(b.id)) continue;
      if (Math.abs(px - b.x) <= b.w * 0.5 && Math.abs(pz - b.z) <= b.d * 0.5) return true;
    }
  }
  return false;
}

export interface DynamicZoneCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

const dynamicZoneColliderMap = new Map<string, DynamicZoneCollider[]>();
let flatDynamicColliders: DynamicZoneCollider[] = [];

export interface SolidMeshCell {
  minY: number;
  maxY: number;
}

export function meshCellKey(gx: number, gz: number): number {
  return (gx + 512) * 1024 + (gz + 512);
}

const zoneMeshCellMap = new Map<string, Map<number, SolidMeshCell>>();
let mergedMeshCells = new Map<number, SolidMeshCell>();

/** Register 1.0 m solid heightmap cells extracted from merged zone-*.glb meshes or cliff domes. */
export function registerZoneMeshCells(zoneId: string, cells: Map<number, SolidMeshCell>): void {
  if (cells.size === 0) {
    zoneMeshCellMap.delete(zoneId);
  } else {
    zoneMeshCellMap.set(zoneId, cells);
  }
  const merged = new Map<number, SolidMeshCell>();
  for (const map of zoneMeshCellMap.values()) {
    for (const [k, c] of map.entries()) {
      const prev = merged.get(k);
      if (!prev) {
        merged.set(k, { minY: c.minY, maxY: c.maxY });
      } else {
        if (c.minY < prev.minY) prev.minY = c.minY;
        if (c.maxY > prev.maxY) prev.maxY = c.maxY;
      }
    }
  }
  mergedMeshCells = merged;
}

/** Auto ledge-grab & mantle check for BR & Campaign rocks, boulders, cliffs & scaffolds. */
export function checkBrLedgeMantle(
  x: number,
  y: number,
  z: number,
  yaw: number
): { topX: number; topY: number; topZ: number } | null {
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  for (const dist of [0.85, 1.35]) {
    const px = x + fwdX * dist;
    const pz = z + fwdZ * dist;
    let bestTop = -999;

    const cell = mergedMeshCells.get(meshCellKey(Math.floor(px), Math.floor(pz)));
    if (cell && cell.maxY > y + 0.35 && cell.maxY <= y + 2.35) {
      bestTop = Math.max(bestTop, cell.maxY);
    }
    for (const d of flatDynamicColliders) {
      if (px >= d.minX && px <= d.maxX && pz >= d.minZ && pz <= d.maxZ) {
        if (d.maxY > y + 0.35 && d.maxY <= y + 2.35) {
          bestTop = Math.max(bestTop, d.maxY);
        }
      }
    }
    for (const b of BR_COVER_BOXES) {
      if (Math.abs(px - b.x) <= b.w * 0.5 && Math.abs(pz - b.z) <= b.d * 0.5) {
        const topY = getBrTerrainHeight(b.x, b.z) + (b.yOffset ?? 0) + b.h;
        if (topY > y + 0.35 && topY <= y + 2.35) {
          bestTop = Math.max(bestTop, topY);
        }
      }
    }

    if (bestTop > -900) {
      return { topX: px, topY: bestTop, topZ: pz };
    }
  }
  return null;
}

/** Register solid rock/cliff/building bounding boxes extracted from loaded zone-*.glb chunks. */
export function registerZoneColliders(zoneId: string, boxes: DynamicZoneCollider[]): void {
  dynamicZoneColliderMap.set(zoneId, boxes);
  const all: DynamicZoneCollider[] = [];
  for (const list of dynamicZoneColliderMap.values()) {
    for (const b of list) all.push(b);
  }
  flatDynamicColliders = all;
}

/** BR collision resolver across the full 164 m playable circle + cover boxes + loaded zone rock/cliff meshes. */
export function resolveBrCollisions(
  x: number,
  z: number,
  y: number,
  brokenCrateIds: Set<string>,
  charRadius = 0.45
): { x: number; z: number } {
  let nx = x;
  let nz = z;

  for (const b of BR_COVER_BOXES) {
    if (b.destructible && brokenCrateIds.has(b.id)) continue;
    const baseY = getBrTerrainHeight(b.x, b.z) + (b.yOffset ?? 0);
    const topY = baseY + b.h;
    if (y >= topY - 0.55) continue; // Standing on top of walkable ledge/rock/crate!
    const minX = b.x - b.w * 0.5 - charRadius;
    const maxX = b.x + b.w * 0.5 + charRadius;
    const minZ = b.z - b.d * 0.5 - charRadius;
    const maxZ = b.z + b.d * 0.5 + charRadius;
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

  // Also collide with every solid rock, boulder, cliff & structure mesh extracted from zone-*.glb & Campaign set pieces!
  for (const d of flatDynamicColliders) {
    if (y >= d.maxY - 0.55 || y + 1.5 < d.minY) continue;
    const minX = d.minX - charRadius;
    const maxX = d.maxX + charRadius;
    const minZ = d.minZ - charRadius;
    const maxZ = d.maxZ + charRadius;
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

  // Collide smoothly (circle-vs-AABB, 2 passes) against 1.0 m solid mesh cells from zone-*.glb & M5 cliff domes!
  // Any cell <= y + 0.78 is walkable (step/climb right onto it); taller cells block horizontal entry!
  for (let pass = 0; pass < 2; pass++) {
    const cx = Math.floor(nx);
    const cz = Math.floor(nz);
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gz = cz - 1; gz <= cz + 1; gz++) {
        const cell = mergedMeshCells.get(meshCellKey(gx, gz));
        if (!cell) continue;
        if (cell.maxY <= y + 0.78 || y + 1.55 < cell.minY) continue;
        const clx = Math.max(gx, Math.min(gx + 1, nx));
        const clz = Math.max(gz, Math.min(gz + 1, nz));
        const ddx = nx - clx;
        const ddz = nz - clz;
        const dSq = ddx * ddx + ddz * ddz;
        if (dSq < charRadius * charRadius) {
          if (dSq > 1e-6) {
            const dist = Math.sqrt(dSq);
            const push = charRadius - dist;
            nx += (ddx / dist) * push;
            nz += (ddz / dist) * push;
          } else {
            const penL = nx - gx;
            const penR = gx + 1 - nx;
            const penB = nz - gz;
            const penF = gz + 1 - nz;
            const m = Math.min(penL, penR, penB, penF);
            if (m === penL) nx = gx - charRadius;
            else if (m === penR) nx = gx + 1 + charRadius;
            else if (m === penB) nz = gz - charRadius;
            else nz = gz + 1 + charRadius;
          }
        }
      }
    }
  }

  // Clamp inside playable valley floor before the steep perimeter mountain ring (begins at 164 m)
  const maxR = BR_ARENA_RADIUS - 6;
  const r = Math.hypot(nx, nz);
  if (r > maxR) {
    const s = maxR / r;
    nx *= s;
    nz *= s;
  }

  return { x: nx, z: nz };
}

/** Generate 40 deterministic loot spots across all 7 zones; high-risk landmarks get rarer gold/blue loot. */
export function generateInitialLoot(): LootItem[] {
  const highRiskSpots: Array<{ x: number; z: number; yAdd?: number; rarity: LootRarity; kind: LootKind }> = [
    // Waterfall high ledges
    { x: -78, z: -66, yAdd: 4.2, rarity: 'gold', kind: { category: 'ranged', id: 'bow', label: 'Longbow' } },
    { x: -92, z: -80, yAdd: 5.2, rarity: 'gold', kind: { category: 'armour', tier: 'silver', label: 'Silver Scarf (+60)' } },
    // Mill kiln & ruins
    { x: 109, z: -14, rarity: 'gold', kind: { category: 'melee', id: 'blade', label: 'Paper Blade' } },
    { x: 96, z: -9, rarity: 'blue', kind: { category: 'armour', tier: 'blue', label: 'Blue Scarf (+40)' } },
    // High Pass Stone Arch
    { x: 0, z: -116, rarity: 'gold', kind: { category: 'armour', tier: 'silver', label: 'Silver Scarf (+60)' } },
    { x: -8, z: -105, rarity: 'blue', kind: { category: 'ranged', id: 'bow', label: 'Longbow' } },
    // Village square & bakery
    { x: 6, z: 3, rarity: 'blue', kind: { category: 'consumable', id: 'tea', label: 'Herbal Tea (+40)' } },
    { x: -7, z: -2, rarity: 'blue', kind: { category: 'ranged', id: 'paper_stars', label: 'Paper Stars' } },
  ];

  const items: LootItem[] = highRiskSpots.map((sp, i) => ({
    uid: `loot_hr_${i}`,
    x: sp.x,
    y: getBrTerrainHeight(sp.x, sp.z) + (sp.yAdd ?? 0) + 0.12,
    z: sp.z,
    rarity: sp.rarity,
    kind: sp.kind,
    taken: false,
  }));

  let seed = 9041;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 32 additional loot spots distributed across all 7 zones
  for (let i = 0; i < 32; i++) {
    const zf = BR_ZONES[i % BR_ZONES.length];
    const ang = rand() * Math.PI * 2;
    const rad = 6 + rand() * (zf.radius * 0.65);
    const x = zf.x + Math.cos(ang) * rad;
    const z = zf.z + Math.sin(ang) * rad;
    const y = getBrTerrainHeight(x, z) + 0.12;
    const r = rand();

    let rarity: LootRarity = 'white';
    let kind: LootKind;
    if (r < 0.16) {
      rarity = 'green';
      kind = { category: 'melee', id: 'blade', label: 'Paper Blade' };
    } else if (r < 0.30) {
      rarity = 'blue';
      kind = { category: 'ranged', id: r < 0.23 ? 'bow' : 'paper_stars', label: r < 0.23 ? 'Longbow' : 'Paper Stars' };
    } else if (r < 0.48) {
      rarity = 'green';
      kind = { category: 'armour', tier: 'green', label: 'Green Scarf (+20)' };
    } else if (r < 0.65) {
      kind = { category: 'consumable', id: 'bandage', label: 'Bandage (+20)' };
    } else if (r < 0.80) {
      kind = { category: 'consumable', id: 'rice_ball', label: 'Rice Ball (+15)' };
    } else if (r < 0.90) {
      rarity = 'green';
      kind = { category: 'consumable', id: 'tea', label: 'Herbal Tea (+40)' };
    } else {
      rarity = 'blue';
      kind = { category: 'consumable', id: 'smoke_bomb', label: 'Smoke Bomb' };
    }

    items.push({ uid: `loot_${i}`, x, y, z, rarity, kind, taken: false });
  }

  return items;
}

/**
 * Analytical 3D spring-arm camera occlusion check against all BR/Campaign buildings, walls,
 * rocks, pillars, wells, and terrain ridges. Pulls the camera smoothly in front of any
 * obstructing object so the player character is NEVER hidden behind props!
 */
export function clipBrCameraPosition(
  tx: number,
  ty: number,
  tz: number,
  cx: number,
  cy: number,
  cz: number,
  brokenCrateIds?: Set<string>
): { x: number; y: number; z: number; clipped: boolean } {
  const dx = cx - tx;
  const dy = cy - ty;
  const dz = cz - tz;
  const totalDist = Math.hypot(dx, dy, dz);
  if (totalDist < 0.25) return { x: cx, y: cy, z: cz, clipped: false };

  let bestT = 1.0;
  const margin = 0.36;
  const minT = Math.min(0.95, 0.95 / totalDist); // keep at least ~0.95 m from character

  const testBox = (minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number) => {
    let tmin = 0.0;
    let tmax = bestT;
    const axes: Array<[number, number, number, number]> = [
      [tx, dx, minX, maxX],
      [ty, dy, minY, maxY],
      [tz, dz, minZ, maxZ],
    ];
    for (const [o, d, bmin, bmax] of axes) {
      if (Math.abs(d) < 1e-6) {
        if (o < bmin || o > bmax) return;
      } else {
        let t1 = (bmin - o) / d;
        let t2 = (bmax - o) / d;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return;
      }
    }
    if (tmin >= 0.02 && tmin < bestT) {
      bestT = Math.max(minT, tmin - 0.03);
    }
  };

  // 1. Slab-method 3D segment vs AABB against every solid BR_COVER_BOXES prop
  for (const box of BR_COVER_BOXES) {
    if (box.destructible && brokenCrateIds?.has(box.id)) continue;
    const baseY = getBrTerrainHeight(box.x, box.z) + (box.yOffset ?? 0);
    testBox(
      box.x - box.w * 0.5 - margin,
      box.x + box.w * 0.5 + margin,
      baseY - 0.2,
      baseY + box.h + margin,
      box.z - box.d * 0.5 - margin,
      box.z + box.d * 0.5 + margin
    );
  }

  // 1B. Also test against all dynamic rock/cliff/building colliders from loaded zone-*.glb chunks
  for (const d of flatDynamicColliders) {
    testBox(
      d.minX - margin,
      d.maxX + margin,
      d.minY - 0.1,
      d.maxY + margin,
      d.minZ - margin,
      d.maxZ + margin
    );
  }

  // 2. Check intermediate terrain hilltops AND solid mesh cells along the ray so cliffs/rocks never block the character
  for (const sampleT of [0.20, 0.35, 0.50, 0.65, 0.80, 0.92]) {
    if (sampleT >= bestT) break;
    const sx = tx + dx * sampleT;
    const sy = ty + dy * sampleT;
    const sz = tz + dz * sampleT;
    const gY = getBrTerrainHeight(sx, sz) + 0.32;
    const cell = mergedMeshCells.get(meshCellKey(Math.floor(sx), Math.floor(sz)));
    const blockedByMesh = cell && sy <= cell.maxY + 0.25 && sy >= cell.minY - 0.25;
    if (sy < gY || blockedByMesh) {
      bestT = Math.max(minT, sampleT - 0.05);
      break;
    }
  }

  const rx = tx + dx * bestT;
  const rz = tz + dz * bestT;
  const ry = Math.max(ty + dy * bestT, getBrTerrainHeight(rx, rz) + 0.35);
  return { x: rx, y: ry, z: rz, clipped: bestT < 0.995 };
}
