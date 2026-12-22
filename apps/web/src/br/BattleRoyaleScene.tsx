import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import { useBrStore } from './brStore';
import { useGameStore } from '../store';
import { audioManager } from '../audio/AudioManager';
import { TELEGRAPH_SPECS, type TelegraphKind } from '../scene/telegraphs';
import {
  BR_ARENA_RADIUS,
  BR_COVER_BOXES,
  BR_WORLD_SIZE,
  BRIDGE_ROPE_POSTS,
  getBrSurfaceHeight,
  getBrTerrainHeight,
  getBrWaterInfo,
  isInTallGrass,
  raycastBarrier,
  resolveBrCollisions,
  SPAWN_SHRINES,
  TALL_GRASS_PATCHES,
} from './brMap';
import {
  BOT_NAMES,
  type BotPersonality,
  type BrFighterSummary,
  type PaperHandsTier,
  type ThreatIndicator,
} from './brTypes';

const PAPER_HANDS_URL = '/models/paper-hands.glb';
const DRACO_URL = 'https://www.gstatic.com/draco/v1/decoders/';

type EnemyClip =
  | 'idle'
  | 'walk'
  | 'run'
  | 'telegraph_high'
  | 'swing_high'
  | 'telegraph_low'
  | 'sweep_low'
  | 'throw'
  | 'hurt'
  | 'stagger'
  | 'defeated'
  | 'flee';

type BotAiState =
  | 'loot'
  | 'rotate'
  | 'circle'
  | 'telegraph'
  | 'attack'
  | 'recover'
  | 'block'
  | 'dodge'
  | 'hurt'
  | 'stagger'
  | 'flee'
  | 'defeated';

// --- The Pull: Rug Lord's Crimson Carpet Zone Shader (1 draw call) ---
const pullZoneVert = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const pullZoneFrag = /* glsl */ `
  uniform float uTime;
  uniform vec2 uCenter;
  uniform float uRadius;
  varying vec3 vWorld;

  void main() {
    float d = length(vWorld.xz - uCenter);
    float edgeDist = d - uRadius;
    if (edgeDist < -0.45) discard;

    float goldBorder = 1.0 - smoothstep(0.0, 0.55, abs(edgeDist));
    float wave = sin(d * 1.4 - uTime * 2.4 + sin(vWorld.x * 0.5) * 0.8) * 0.5 + 0.5;
    float weave = sin(vWorld.x * 4.5) * sin(vWorld.z * 4.5) * 0.14;
    float tileFlicker = step(0.35, fract(sin(dot(floor(vWorld.xz * 0.8), vec2(12.9898, 78.233))) * 43758.5453 + uTime * 0.35));
    float rimFade = smoothstep(-0.3, 1.4, edgeDist);

    vec3 crimson = vec3(0.42, 0.06, 0.09) + vec3(0.14, 0.03, 0.02) * wave + weave;
    vec3 gold = vec3(0.84, 0.66, 0.32);
    vec3 col = mix(crimson, gold, goldBorder * 0.88);
    float alpha = clamp(rimFade * (0.60 + 0.14 * tileFlicker) + goldBorder * 0.82, 0.0, 0.84);
    gl_FragColor = vec4(col, alpha);
  }
`;

// Subtle cohesive Paper Hands faction tints & scales
const TIER_SPEC: Record<
  PaperHandsTier,
  {
    tint: string;
    scale: number;
    maxHp: number;
    maxPosture: number;
    speed: number;
    telegraphDur: number;
    recoverDur: number;
    fewerFlaps: boolean;
  }
> = {
  grunt: {
    tint: '#c8cacf', // cool grey paper
    scale: 0.97,
    maxHp: 78,
    maxPosture: 75,
    speed: 3.15,
    telegraphDur: 0.72,
    recoverDur: 0.85,
    fewerFlaps: false,
  },
  veteran: {
    tint: '#a4a8b0', // weathered slate-ash, fewer flaps
    scale: 1.01,
    maxHp: 102,
    maxPosture: 100,
    speed: 3.75,
    telegraphDur: 0.62,
    recoverDur: 0.68,
    fewerFlaps: true,
  },
  elite: {
    tint: '#b87678', // subtle muted crimson paper cloak
    scale: 1.06,
    maxHp: 126,
    maxPosture: 120,
    speed: 4.25,
    telegraphDur: 0.56,
    recoverDur: 0.58,
    fewerFlaps: false,
  },
};

interface BotRuntime {
  id: string;
  name: string;
  tier: PaperHandsTier;
  personality: BotPersonality;
  isThrower: boolean;
  alive: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  armour: number;
  posture: number;
  maxPosture: number;
  fatigue: number; // 0..100: tired bots breathe heavy, move slower, miss more
  kills: number;
  bleedTimer: number;
  state: BotAiState;
  stateTimer: number;
  reactionTimer: number; // 0.15..0.45 s human reaction delay
  attackCd: number;
  attackKind: TelegraphKind;
  isQuickJab: boolean;
  attackHitDone: boolean;
  feintReady: boolean;
  alertTimer: number;
  lastKnownX: number;
  lastKnownZ: number;
  hasLastKnown: boolean;
  healTimer: number;
  droppedSurrenderLoot: boolean;
  strafeSign: 1 | -1;
  dodgeDirX: number;
  dodgeDirZ: number;
  targetX: number;
  targetZ: number;
  targetId: string | null;
  hitFlash: number;
  desiredClip: EnemyClip;
  clipNonce: number;
}

interface RiggedSlot {
  scene: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<EnemyClip, THREE.AnimationAction>>;
  activeClip: EnemyClip | null;
  lastClipNonce: number;
  assignedBotId: string | null;
  cloakMat: THREE.MeshStandardMaterial | null;
  slasherMeshes: THREE.Object3D[];
  throwerMeshes: THREE.Object3D[];
  clothCards: THREE.Object3D[];
  groupRef: THREE.Group | null;
  telegraphRef: THREE.Mesh | null;
  telegraphMatRef: THREE.MeshBasicMaterial | null;
}

interface ProjectileRuntime {
  active: boolean;
  ownerId: string;
  ownerName: string;
  ownerIsPlayer: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  causesBleed: boolean;
  age: number;
}

const MAX_BOTS = 19;
const RIGGED_POOL_SIZE = 3; // Closest 3 Paper Hands use full rigged paper-hands.glb; distant 16 use low-poly LOD Paper Hands!
const MAX_LOOT_VISUALS = 56;
const MAX_PROJ = 24;
const PERSONALITIES: BotPersonality[] = ['aggressive', 'cautious', 'cowardly', 'opportunist'];

function tierForBotIndex(i: number): PaperHandsTier {
  if (i < 10) return 'grunt';
  if (i < 16) return 'veteran';
  return 'elite';
}

function fadeSlotClip(slot: RiggedSlot, next: EnemyClip, dur = 0.12, force = false) {
  if (slot.activeClip === next && !force) return;
  const prev = slot.activeClip ? slot.actions[slot.activeClip] : undefined;
  const act = slot.actions[next];
  if (!act) return;
  act.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(dur).play();
  if (prev && prev !== act) prev.fadeOut(dur);
  slot.activeClip = next;
}

function setBotClip(b: BotRuntime, clip: EnemyClip, restart = false) {
  if (b.desiredClip !== clip || restart) {
    b.desiredClip = clip;
    b.clipNonce += 1;
  }
}

export function BattleRoyaleScene() {
  const gltf = useGLTF(PAPER_HANDS_URL, DRACO_URL);
  const phase = useBrStore((s) => s.phase);
  const bridgeCut = useBrStore((s) => s.bridgeCut);
  const brokenCrates = useBrStore((s) => s.brokenCrates);
  const smokeClouds = useBrStore((s) => s.smokeClouds);

  const distBodyRef = useRef<THREE.InstancedMesh>(null);
  const distMaskRef = useRef<THREE.InstancedMesh>(null);
  const lootMeshRef = useRef<THREE.InstancedMesh>(null);
  const shrineMeshRef = useRef<THREE.InstancedMesh>(null);
  const coverMeshRef = useRef<THREE.InstancedMesh>(null);
  const grassMeshRef = useRef<THREE.InstancedMesh>(null);
  const projMeshRef = useRef<THREE.InstancedMesh>(null);
  const zoneMatRef = useRef<THREE.ShaderMaterial>(null);

  const botsRef = useRef<BotRuntime[]>([]);
  const projRef = useRef<ProjectileRuntime[]>(
    Array.from({ length: MAX_PROJ }, () => ({
      active: false,
      ownerId: '',
      ownerName: '',
      ownerIsPlayer: false,
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      damage: 16,
      causesBleed: false,
      age: 0,
    }))
  );

  const lastStrikeNonceRef = useRef(0);
  const lastShotNonceRef = useRef(0);
  const crateHitsRef = useRef<Record<string, number>>({});
  const syncTimerRef = useRef(0);
  const zoneDmgAccumRef = useRef(0);
  const playerStrikeHistoryRef = useRef<number[]>([]);
  const knownNearThreatIdsRef = useRef<Set<string>>(new Set());

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  // Low-poly Paper Hands LOD silhouette for distant bots (>26 m) — cuts ~103k tris & 2 shadow passes!
  const distantPaperAssets = useMemo(() => {
    const bodyGeo = new THREE.CylinderGeometry(0.14, 0.42, 1.48, 6);
    bodyGeo.translate(0, 0.74, 0);
    const maskGeo = new THREE.OctahedronGeometry(0.18, 0);
    maskGeo.translate(0, 1.44, 0.14);
    return {
      bodyGeo,
      bodyMat: new THREE.MeshStandardMaterial({ color: '#9c9ea3', roughness: 0.88 }),
      maskGeo,
      maskMat: new THREE.MeshStandardMaterial({
        color: '#f3f0e8',
        emissive: '#e8e4d8',
        emissiveIntensity: 0.28,
        roughness: 0.55,
      }),
    };
  }, []);

  // 4-slot full rigged Paper Hands pool (SkeletonUtils.clone + AnimationMixer)
  const riggedSlots = useMemo<RiggedSlot[]>(() => {
    const onceClips = new Set<EnemyClip>([
      'telegraph_high',
      'swing_high',
      'telegraph_low',
      'sweep_low',
      'throw',
      'hurt',
      'stagger',
      'defeated',
    ]);

    return Array.from({ length: RIGGED_POOL_SIZE }, () => {
      const clone = SkeletonUtils.clone(gltf.scene);
      let cloakMat: THREE.MeshStandardMaterial | null = null;
      const slasherMeshes: THREE.Object3D[] = [];
      const throwerMeshes: THREE.Object3D[] = [];
      const clothCards: THREE.Object3D[] = [];

      clone.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;

        if (mesh.name.includes('Slasher')) slasherMeshes.push(mesh);
        if (mesh.name.includes('Thrower')) throwerMeshes.push(mesh);
        if (mesh.name.includes('ClothCards') || mesh.name.includes('Talismans')) clothCards.push(mesh);

        const origMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        if (origMat && origMat.name === 'Mat_PaperCloak') {
          if (!cloakMat) cloakMat = (origMat as THREE.MeshStandardMaterial).clone();
          mesh.material = cloakMat;
        }
      });

      const mixer = new THREE.AnimationMixer(clone);
      const actions: Partial<Record<EnemyClip, THREE.AnimationAction>> = {};
      for (const clip of gltf.animations) {
        const name = clip.name as EnemyClip;
        const act = mixer.clipAction(clip);
        if (onceClips.has(name)) {
          act.setLoop(THREE.LoopOnce, 1);
          act.clampWhenFinished = true;
        }
        actions[name] = act;
      }
      if (actions.idle) actions.idle.reset().play();

      return {
        scene: clone,
        mixer,
        actions,
        activeClip: 'idle',
        lastClipNonce: -1,
        assignedBotId: null,
        cloakMat,
        slasherMeshes,
        throwerMeshes,
        clothCards,
        groupRef: null,
        telegraphRef: null,
        telegraphMatRef: null,
      };
    });
  }, [gltf.scene, gltf.animations]);

  useEffect(() => {
    return () => {
      riggedSlots.forEach((s) => s.mixer.stopAllAction());
    };
  }, [riggedSlots]);

  const zoneUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector2(0, 0) },
      uRadius: { value: BR_ARENA_RADIUS },
    }),
    []
  );

  // Terrain-hugging Crimson Carpet mesh across the full 380 m world map (48x48 = 4.6k tris!)
  const zoneGeom = useMemo(() => {
    const g = new THREE.PlaneGeometry(BR_WORLD_SIZE, BR_WORLD_SIZE, 48, 48);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      pos.setY(i, getBrTerrainHeight(wx, wz) + 0.22);
    }
    pos.needsUpdate = true;
    return g;
  }, []);

  // Initialize 19 Paper Hands bots (10 Grunts, 6 Veterans, 3 Elites) across spawn shrines
  useEffect(() => {
    if (phase !== 'countdown' && phase !== 'dropin') return;
    const br = useBrStore.getState();
    const pSpawn = br.playerSpawn;
    const botShrines = SPAWN_SHRINES.filter((sh) => Math.hypot(sh.x - pSpawn.x, sh.z - pSpawn.z) > 1.0).slice(0, MAX_BOTS);

    botsRef.current = BOT_NAMES.slice(0, MAX_BOTS).map((name, i) => {
      const sh = botShrines[i % botShrines.length];
      const y = getBrSurfaceHeight(sh.x, sh.z, 0, false);
      const tier = tierForBotIndex(i);
      const spec = TIER_SPEC[tier];
      return {
        id: `bot_${i}`,
        name,
        tier,
        personality: PERSONALITIES[(i * 3 + Math.floor(Math.random() * 4)) % PERSONALITIES.length],
        isThrower: i % 4 === 2,
        alive: true,
        x: sh.x,
        y,
        z: sh.z,
        yaw: Math.atan2(-sh.x, -4 - sh.z),
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        armour: tier === 'elite' ? 20 : 0,
        posture: 0,
        maxPosture: spec.maxPosture,
        fatigue: 0,
        kills: 0,
        bleedTimer: 0,
        state: 'loot',
        stateTimer: 0,
        reactionTimer: 0.16 + Math.random() * 0.26,
        attackCd: 0.8 + Math.random() * 1.1,
        attackKind: 'duck',
        isQuickJab: false,
        attackHitDone: false,
        feintReady: tier === 'veteran',
        alertTimer: 0,
        lastKnownX: sh.x,
        lastKnownZ: sh.z,
        hasLastKnown: false,
        healTimer: 0,
        droppedSurrenderLoot: false,
        strafeSign: i % 2 === 0 ? 1 : -1,
        dodgeDirX: 0,
        dodgeDirZ: 0,
        targetX: sh.x,
        targetZ: sh.z,
        targetId: null,
        hitFlash: 0,
        desiredClip: 'idle',
        clipNonce: 0,
      };
    });
    riggedSlots.forEach((sl) => {
      sl.assignedBotId = null;
      sl.lastClipNonce = -1;
    });
    crateHitsRef.current = {};
    playerStrikeHistoryRef.current = [];
  }, [phase, riggedSlots]);

  // Populate static Spawn Shrines & Tall Grass InstancedMeshes once when BR is active
  useEffect(() => {
    if (phase === 'none') return;
    if (shrineMeshRef.current) {
      SPAWN_SHRINES.forEach((sh, i) => {
        const y = getBrSurfaceHeight(sh.x, sh.z, 0, false);
        dummy.position.set(sh.x, y + 0.14, sh.z);
        dummy.rotation.set(0, i * 0.4, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        shrineMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      shrineMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    if (grassMeshRef.current) {
      TALL_GRASS_PATCHES.forEach((g, i) => {
        const y = getBrSurfaceHeight(g.x, g.z, 0, false);
        dummy.position.set(g.x, y + 0.45, g.z);
        dummy.rotation.set(0, i * 0.8, 0);
        dummy.scale.set(g.r * 0.9, 1.0, g.r * 0.9);
        dummy.updateMatrix();
        grassMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      grassMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [phase, dummy]);

  // Update destructible Crates / Paper Bales / Fences InstancedMesh (static landmarks are now rendered by Stage B Blender zone GLBs!)
  useEffect(() => {
    if (phase === 'none' || !coverMeshRef.current) return;
    const brokenSet = new Set(brokenCrates);
    BR_COVER_BOXES.forEach((b, i) => {
      if (!b.destructible || brokenSet.has(b.id)) {
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0.01, 0.01, 0.01);
      } else {
        const y = getBrTerrainHeight(b.x, b.z) + (b.yOffset ?? 0);
        dummy.position.set(b.x, y + b.h * 0.5 - 0.12, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(b.w, b.h, b.d);
      }
      dummy.updateMatrix();
      coverMeshRef.current!.setMatrixAt(i, dummy.matrix);
      coverMeshRef.current!.setColorAt(i, tmpColor.set('#6c563f'));
    });
    coverMeshRef.current.instanceMatrix.needsUpdate = true;
    if (coverMeshRef.current.instanceColor) coverMeshRef.current.instanceColor.needsUpdate = true;
  }, [phase, brokenCrates, dummy, tmpColor]);

  const spawnProjectile = (
    ownerId: string,
    ownerName: string,
    ownerIsPlayer: boolean,
    x: number,
    y: number,
    z: number,
    yaw: number,
    weapon: 'bow' | 'paper_stars'
  ) => {
    const spreads = weapon === 'paper_stars' ? [-0.14, 0, 0.14] : [0];
    const speed = weapon === 'bow' ? 24.0 : 16.0;
    const vy = weapon === 'bow' ? 2.4 : 0.35;
    const dmg = weapon === 'bow' ? 28 : 12;

    for (const sp of spreads) {
      const slot = projRef.current.find((p) => !p.active);
      if (!slot) break;
      const a = yaw + sp;
      slot.active = true;
      slot.ownerId = ownerId;
      slot.ownerName = ownerName;
      slot.ownerIsPlayer = ownerIsPlayer;
      slot.x = x + Math.sin(a) * 0.7;
      slot.y = y + 1.12;
      slot.z = z + Math.cos(a) * 0.7;
      slot.vx = Math.sin(a) * speed;
      slot.vy = vy;
      slot.vz = Math.cos(a) * speed;
      slot.damage = dmg;
      slot.causesBleed = weapon === 'bow';
      slot.age = 0;
    }
  };

  useFrame((state, rawDelta) => {
    const br = useBrStore.getState();
    if (br.phase === 'none') return;
    const dt = Math.min(rawDelta, 0.05);
    const gs = useGameStore.getState();
    if (gs.isPaused && br.phase === 'playing') return;
    const brokenSet = new Set(br.brokenCrates);

    // 1. Tick countdown / drop-in / zone shrink / combat music decay
    br.tickLobbyAndZone(dt);

    if (zoneMatRef.current) {
      zoneMatRef.current.uniforms.uTime.value = state.clock.elapsedTime;
      zoneMatRef.current.uniforms.uCenter.value.set(br.zoneCenterX, br.zoneCenterZ);
      zoneMatRef.current.uniforms.uRadius.value = br.zoneRadius;
    }

    // 2. Player zone DPS check
    if (br.phase === 'playing') {
      const dZone = Math.hypot(gs.playerX - br.zoneCenterX, gs.playerZ - br.zoneCenterZ);
      if (dZone > br.zoneRadius) {
        zoneDmgAccumRef.current += br.zoneDps * dt;
        if (zoneDmgAccumRef.current >= 1.0) {
          const tick = Math.floor(zoneDmgAccumRef.current);
          zoneDmgAccumRef.current -= tick;
          br.damagePlayerBr(tick, { attackerName: 'The Pull' });
        }
      }
    }

    // Helper: count nearby alive allies for a bot (used by Grunt flee-when-alone & ally callouts)
    const countNearbyAllies = (self: BotRuntime, radius: number) => {
      let c = 0;
      for (const o of botsRef.current) {
        if (!o.alive || o.id === self.id) continue;
        if (Math.hypot(o.x - self.x, o.z - self.z) <= radius) c += 1;
      }
      return c;
    };

    const callNearbyAllies = (caller: BotRuntime) => {
      for (const o of botsRef.current) {
        if (!o.alive || o.id === caller.id) continue;
        if (Math.hypot(o.x - caller.x, o.z - caller.z) <= 18.0) {
          o.alertTimer = Math.max(o.alertTimer, 8.0);
          o.targetId = 'player';
        }
      }
    };

    // Helper: distance-attenuated SFX so distant bot-vs-bot fights across the 360 m map are silent!
    const playNearBotSfx = (
      botX: number,
      botZ: number,
      sfx: Parameters<typeof audioManager.playSfx>[0],
      baseVol: number,
      pitch?: number
    ) => {
      const dist = Math.hypot(botX - gs.playerX, botZ - gs.playerZ);
      if (dist > 20.0) return;
      const atten = Math.max(0, 1 - dist / 20.0);
      audioManager.playSfx(sfx, baseVol * atten * atten, pitch);
    };

    const damageBot = (
      b: BotRuntime,
      dmg: number,
      postureDmg: number,
      opts: {
        fromPlayer: boolean;
        killerName: string;
        heavy?: boolean;
        causesBleed?: boolean;
        attackerX: number;
        attackerZ: number;
      }
    ) => {
      if (!b.alive) return;

      // Finisher on a staggered enemy!
      if (b.state === 'stagger' && opts.fromPlayer) {
        const finDmg = Math.max(dmg * 2.4, 85);
        b.hp = Math.max(0, b.hp - finDmg);
        b.posture = 0;
        b.hitFlash = 0.25;
        br.addDamageDealt(finDmg);
        br.notifyCombatActivity(7.0);
        audioManager.playSfx('staff_slam', 0.95);
        const nx = b.x - opts.attackerX;
        const nz = b.z - opts.attackerZ;
        const nl = Math.hypot(nx, nz) || 1;
        br.emitCombatJuice('finisher', b.x, b.y + 1.0, b.z, nx / nl, nz / nl);
      } else if (b.state === 'block') {
        // Blocked strike -> weapon clash sparks + posture build-up!
        b.posture = Math.min(b.maxPosture, b.posture + postureDmg * 1.35);
        b.hp = Math.max(1, b.hp - Math.round(dmg * 0.15));
        b.hitFlash = 0.12;
        if (opts.fromPlayer) {
          br.addDamageDealt(Math.round(dmg * 0.15));
          br.notifyCombatActivity(7.0);
          const nx = b.x - opts.attackerX;
          const nz = b.z - opts.attackerZ;
          const nl = Math.hypot(nx, nz) || 1;
          br.emitCombatJuice('clash', b.x, b.y + 1.05, b.z, nx / nl, nz / nl);
        }
        if (opts.fromPlayer) {
          audioManager.playSfx('staff_hit', 0.85, 0.14);
        } else {
          playNearBotSfx(b.x, b.z, 'staff_hit', 0.6, 0.14);
        }
        if (b.posture >= b.maxPosture) {
          b.state = 'stagger';
          b.stateTimer = 2.3;
          b.posture = b.maxPosture;
          setBotClip(b, 'stagger', true);
        }
        return;
      } else {
        // Direct hit
        let rem = dmg;
        if (b.armour > 0) {
          const abs = Math.min(b.armour, rem);
          b.armour -= abs;
          rem -= abs;
        }
        b.hp = Math.max(0, b.hp - rem);
        b.posture = Math.min(b.maxPosture, b.posture + postureDmg);
        b.hitFlash = 0.18;
        if (opts.causesBleed) b.bleedTimer = 5.0;
        if (opts.fromPlayer) {
          br.addDamageDealt(dmg);
          br.notifyCombatActivity(7.0);
          const nx = b.x - opts.attackerX;
          const nz = b.z - opts.attackerZ;
          const nl = Math.hypot(nx, nz) || 1;
          br.emitCombatJuice('hit', b.x, b.y + 1.0, b.z, nx / nl, nz / nl);
        }
        if (opts.fromPlayer) {
          audioManager.playSfx('enemy_hit', 0.8);
        } else {
          playNearBotSfx(b.x, b.z, 'enemy_hit', 0.55);
        }

        if (b.hp > 0) {
          if (b.posture >= b.maxPosture) {
            b.state = 'stagger';
            b.stateTimer = 2.3;
            b.posture = b.maxPosture;
            setBotClip(b, 'stagger', true);
          } else if (b.state !== 'attack') {
            b.state = 'hurt';
            b.stateTimer = 0.28;
            setBotClip(b, 'hurt', true);
          }
          // Alert allies if hit by player
          if (opts.fromPlayer) {
            b.alertTimer = 10.0;
            b.targetId = 'player';
            callNearbyAllies(b);
          }
        }
      }

      if (b.hp <= 0) {
        b.alive = false;
        b.state = 'defeated';
        b.stateTimer = 2.0;
        setBotClip(b, 'defeated', true);
        if (opts.fromPlayer) {
          audioManager.playSfx('enemy_defeat_paper', 0.85);
        } else {
          playNearBotSfx(b.x, b.z, 'enemy_defeat_paper', 0.6);
        }
        br.dropLootAt(b.x, b.y, b.z);
        br.recordKill(opts.killerName, b.name, opts.fromPlayer);
        if (br.lockedTargetId === b.id) br.clearLockOn();
      }
    };

    // 3. Handle player melee strikes (with Veteran/Elite reactive blocking & reading!)
    if (br.phase === 'playing' && gs.lastStrikeHit.nonce !== lastStrikeNonceRef.current) {
      lastStrikeNonceRef.current = gs.lastStrikeHit.nonce;
      const nowSec = state.clock.elapsedTime;
      playerStrikeHistoryRef.current = [...playerStrikeHistoryRef.current.filter((t) => nowSec - t < 2.2), nowSec];
      const playerSpamming = playerStrikeHistoryRef.current.length >= 3;

      const hit = gs.lastStrikeHit;
      const reach = br.meleeWeapon === 'blade' ? 2.4 : 3.1;
      const dmgMult = br.meleeWeapon === 'blade' ? 0.92 : 1.0;

      if (!br.bridgeCut) {
        for (const post of BRIDGE_ROPE_POSTS) {
          if (Math.hypot(post.x - hit.x, post.z - hit.z) < reach + 0.6) {
            br.hitBridgeRope(post.index);
          }
        }
      }

      for (const box of BR_COVER_BOXES) {
        if (!box.destructible || brokenSet.has(box.id)) continue;
        if (Math.hypot(box.x - hit.x, box.z - hit.z) < reach + 0.9) {
          const next = (crateHitsRef.current[box.id] || 0) + 1;
          crateHitsRef.current[box.id] = next;
          if (next >= 2) br.breakCrate(box.id);
        }
      }

      const fwdX = Math.sin(hit.yaw);
      const fwdZ = Math.cos(hit.yaw);
      for (const b of botsRef.current) {
        if (!b.alive) continue;
        const dx = b.x - hit.x;
        const dz = b.z - hit.z;
        const dist = Math.hypot(dx, dz);
        if (dist > reach) continue;
        const dot = dist > 0.01 ? (dx * fwdX + dz * fwdZ) / dist : 1;
        // Real weapon sweep arc: swings can miss if aimed away from the enemy!
        if (dist > 0.9 && dot < 0.38) continue;

        // Heavy strike / Kick-Shove breaks a blocking enemy's guard immediately!
        if (b.state === 'block' && hit.heavy) {
          b.posture = b.maxPosture;
          b.state = 'stagger';
          b.stateTimer = 2.3;
          setBotClip(b, 'stagger', true);
          audioManager.playSfx('staff_slam', 0.88);
          br.emitCombatJuice('parry', b.x, b.y + 1.05, b.z, dx / (dist || 1), dz / (dist || 1));
          continue;
        }

        // Human-like reactive defense (depends on tier, personality, fatigue, and random mistakes!)
        const tiredPenalty = b.fatigue > 65 ? 0.45 : 1.0;
        const skillMult = (br.profile.difficulty === 'easy' ? 0.55 : br.profile.difficulty === 'hard' ? 1.25 : 0.95) * tiredPenalty;
        if (
          b.tier === 'elite' &&
          b.state !== 'stagger' &&
          b.state !== 'recover' &&
          b.state !== 'hurt' &&
          Math.random() < (playerSpamming ? 0.62 : 0.36) * skillMult
        ) {
          if (Math.random() < 0.38) {
            b.state = 'dodge';
            b.stateTimer = 0.32;
            const perpX = -dz / (dist || 1);
            const perpZ = dx / (dist || 1);
            b.dodgeDirX = perpX * b.strafeSign;
            b.dodgeDirZ = perpZ * b.strafeSign;
            setBotClip(b, 'run', true);
            continue;
          } else {
            b.state = 'block';
            b.stateTimer = 0.55;
          }
        } else if (
          (b.tier === 'veteran' || b.personality === 'cautious') &&
          b.state !== 'stagger' &&
          b.state !== 'recover' &&
          b.state !== 'hurt' &&
          b.state !== 'attack' &&
          Math.random() < 0.34 * skillMult
        ) {
          b.state = 'block';
          b.stateTimer = 0.48;
        }

        const dmg = Math.round(hit.damage * dmgMult);
        const postureDmg = hit.heavy ? 52 : 24;
        damageBot(b, dmg, postureDmg, {
          fromPlayer: true,
          killerName: br.profile.playerName,
          heavy: hit.heavy,
          causesBleed: br.meleeWeapon === 'blade',
          attackerX: hit.x,
          attackerZ: hit.z,
        });
      }
    }

    // 4. Handle player ranged shots
    if (br.phase === 'playing' && br.lastRangedShot.nonce !== lastShotNonceRef.current) {
      lastShotNonceRef.current = br.lastRangedShot.nonce;
      const sh = br.lastRangedShot;
      spawnProjectile('player', br.profile.playerName, true, sh.x, sh.y, sh.z, sh.yaw, sh.weapon);
      // Elites react to incoming player shots by sidestepping!
      for (const b of botsRef.current) {
        if (!b.alive || b.tier !== 'elite' || b.state === 'stagger') continue;
        const d = Math.hypot(b.x - sh.x, b.z - sh.z);
        if (d < 16 && Math.random() < 0.55) {
          b.state = 'dodge';
          b.stateTimer = 0.34;
          b.dodgeDirX = Math.cos(sh.yaw) * b.strafeSign;
          b.dodgeDirZ = -Math.sin(sh.yaw) * b.strafeSign;
        }
      }
    }

    // 5. Update projectiles with barrier raycast
    for (let i = 0; i < MAX_PROJ; i++) {
      const p = projRef.current[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age > 2.4) {
        p.active = false;
        continue;
      }
      const nx = p.x + p.vx * dt;
      const ny = p.y + p.vy * dt;
      const nz = p.z + p.vz * dt;
      p.vy -= 9.5 * dt;

      if (ny < getBrSurfaceHeight(nx, nz, p.y, br.bridgeCut) + 0.05 || raycastBarrier(p.x, p.z, nx, nz, brokenSet)) {
        p.active = false;
        continue;
      }
      p.x = nx;
      p.y = ny;
      p.z = nz;

      if (!p.ownerIsPlayer && br.phase === 'playing') {
        const dp = Math.hypot(p.x - gs.playerX, p.z - gs.playerZ);
        if (dp < 0.72 && Math.abs(p.y - (gs.playerY + 0.9)) < 0.95) {
          p.active = false;
          br.notifyCombatActivity(6.5);
          if (br.blocking && br.parryWindowTimer > 0) {
            br.emitCombatJuice('parry', p.x, p.y, p.z);
            audioManager.playSfx('staff_hit', 0.85, 0.16);
          } else if (br.blocking) {
            br.addPlayerPosture(18);
            br.emitCombatJuice('clash', p.x, p.y, p.z);
            audioManager.playSfx('staff_hit', 0.75, 0.1);
          } else if (!gs.isDucking) {
            br.damagePlayerBr(p.damage, { causesBleed: p.causesBleed, attackerName: p.ownerName });
          }
          continue;
        }
      }

      for (const b of botsRef.current) {
        if (!b.alive || b.id === p.ownerId) continue;
        if (Math.hypot(p.x - b.x, p.z - b.z) < 0.72 && Math.abs(p.y - (b.y + 0.95)) < 1.0) {
          p.active = false;
          damageBot(b, p.damage, 20, {
            fromPlayer: p.ownerIsPlayer,
            killerName: p.ownerName,
            causesBleed: p.causesBleed,
            attackerX: p.x - p.vx * 0.1,
            attackerZ: p.z - p.vz * 0.1,
          });
          break;
        }
      }
    }

    // 6. Update 19 Paper Hands Bots AI (tiered behavior, tells, flanking, ally callouts, no standing in line)
    if (br.phase === 'playing' || br.phase === 'spectating') {
      const diffMult = br.profile.difficulty === 'easy' ? 0.72 : br.profile.difficulty === 'hard' ? 1.25 : 1.0;

      // Identify bots currently engaged with the player so we can assign flanking angles & cap simultaneous attackers
      const engagedWithPlayer: BotRuntime[] = [];
      let activeAttackers = 0;

      for (const b of botsRef.current) {
        if (!b.alive) continue;
        const dPlayer = br.phase === 'playing' ? Math.hypot(gs.playerX - b.x, gs.playerZ - b.z) : 999;
        if (dPlayer < 14.5 || (b.alertTimer > 0 && dPlayer < 22.0)) {
          engagedWithPlayer.push(b);
          if (b.state === 'telegraph' || b.state === 'attack') activeAttackers += 1;
        }
      }

      if (br.phase === 'playing' && engagedWithPlayer.length > 0) {
        br.notifyCombatActivity(5.5);
      }

      // Sort engaged bots by angle around player so flanking slots never cross
      engagedWithPlayer.sort(
        (a, c) =>
          Math.atan2(a.z - gs.playerZ, a.x - gs.playerX) - Math.atan2(c.z - gs.playerZ, c.x - gs.playerX)
      );

      for (const b of botsRef.current) {
        if (!b.alive) continue;
        const spec = TIER_SPEC[b.tier];

        if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
        if (b.attackCd > 0) b.attackCd = Math.max(0, b.attackCd - dt);
        if (b.alertTimer > 0) b.alertTimer = Math.max(0, b.alertTimer - dt);
        if (b.state !== 'stagger' && b.posture > 0) {
          b.posture = Math.max(0, b.posture - 10 * dt);
        }

        // Bleed & zone DPS
        if (b.bleedTimer > 0) {
          b.bleedTimer = Math.max(0, b.bleedTimer - dt);
          b.hp -= 2.0 * dt;
        }
        const dZone = Math.hypot(b.x - br.zoneCenterX, b.z - br.zoneCenterZ);
        if (dZone > br.zoneRadius) {
          b.hp -= br.zoneDps * dt;
        }
        if (b.hp <= 0) {
          b.alive = false;
          b.state = 'defeated';
          setBotClip(b, 'defeated', true);
          br.recordKill('The Pull', b.name, false);
          if (br.lockedTargetId === b.id) br.clearLockOn();
          continue;
        }

        // Handle timed states: stagger, hurt, recover, block, dodge, telegraph, attack
        if (b.state === 'stagger' || b.state === 'hurt' || b.state === 'recover' || b.state === 'block') {
          b.stateTimer -= dt;
          if (b.state === 'stagger') setBotClip(b, 'stagger');
          else if (b.state === 'hurt') setBotClip(b, 'hurt');
          else setBotClip(b, 'idle');

          if (b.stateTimer <= 0) {
            if (b.state === 'stagger') b.posture = 0;
            b.state = 'circle';
          }
          continue;
        }

        if (b.state === 'dodge') {
          b.stateTimer -= dt;
          const res = resolveBrCollisions(
            b.x + b.dodgeDirX * 6.5 * dt,
            b.z + b.dodgeDirZ * 6.5 * dt,
            b.y,
            brokenSet
          );
          b.x = res.x;
          b.z = res.z;
          b.y = getBrSurfaceHeight(b.x, b.z, b.y, br.bridgeCut);
          setBotClip(b, 'run');
          if (b.stateTimer <= 0) b.state = 'circle';
          continue;
        }

        const dPlayer = br.phase === 'playing' ? Math.hypot(gs.playerX - b.x, gs.playerZ - b.z) : 999;

        if (b.state === 'telegraph') {
          b.stateTimer -= dt;
          // Face target during wind-up
          if (b.targetId === 'player') {
            b.yaw = Math.atan2(gs.playerX - b.x, gs.playerZ - b.z);
          }

          // Veteran feint: cancel halfway and swap into a different tell!
          if (b.tier === 'veteran' && b.feintReady && b.stateTimer < spec.telegraphDur * 0.45) {
            b.feintReady = false;
            b.attackKind = b.attackKind === 'duck' ? 'jump' : 'duck';
            b.stateTimer = spec.telegraphDur * 0.72;
            setBotClip(b, b.attackKind === 'jump' ? 'telegraph_low' : 'telegraph_high', true);
            if (b.targetId === 'player') {
              audioManager.playSfx(b.attackKind === 'jump' ? 'telegraph_yellow' : 'telegraph_red', 0.65);
            }
            continue;
          }

          if (b.stateTimer <= 0) {
            b.state = 'attack';
            b.stateTimer = 0.34;
            b.attackHitDone = false;
            const clip: EnemyClip = b.isThrower && dPlayer > 4.2 ? 'throw' : b.attackKind === 'jump' ? 'sweep_low' : 'swing_high';
            setBotClip(b, clip, true);
            playNearBotSfx(b.x, b.z, clip === 'throw' ? 'paper_throw' : 'blade_swing', 0.72);
          }
          continue;
        }

        if (b.state === 'attack') {
          b.stateTimer -= dt;
          if (!b.attackHitDone && b.stateTimer <= 0.2) {
            b.attackHitDone = true;
            if (b.isThrower && dPlayer > 3.6 && b.targetId === 'player') {
              spawnProjectile(b.id, b.name, false, b.x, b.y, b.z, b.yaw, 'paper_stars');
            } else if (b.targetId === 'player' && br.phase === 'playing' && dPlayer < 3.15) {
              const isHeavy = b.attackKind === 'focus';
              const rawDmg = Math.round((isHeavy ? 26 : 16) * diffMult);
              br.notifyCombatActivity(7.0);

              // Check Player Parry -> Block -> Evade -> Hit
              if (br.blocking && br.parryWindowTimer > 0) {
                // TIMED PARRY! Zero HP dmg, massive posture damage to attacker!
                br.addPlayerPosture(8);
                b.posture = Math.min(b.maxPosture, b.posture + 54);
                audioManager.playSfx('staff_hit', 0.95, 0.22);
                const nx = b.x - gs.playerX;
                const nz = b.z - gs.playerZ;
                const nl = Math.hypot(nx, nz) || 1;
                br.emitCombatJuice('parry', (b.x + gs.playerX) * 0.5, b.y + 1.05, (b.z + gs.playerZ) * 0.5, nx / nl, nz / nl);
                if (b.posture >= b.maxPosture) {
                  b.state = 'stagger';
                  b.stateTimer = 2.4;
                  b.posture = b.maxPosture;
                  setBotClip(b, 'stagger', true);
                  continue;
                }
              } else if (br.blocking) {
                // Standard Block: absorbs strike, builds player posture, sparks clash
                br.addPlayerPosture(isHeavy ? 40 : 24);
                if (isHeavy) br.damagePlayerBr(6, { attackerName: b.name });
                audioManager.playSfx('staff_hit', 0.8, 0.12);
                br.emitCombatJuice('clash', (b.x + gs.playerX) * 0.5, b.y + 1.0, (b.z + gs.playerZ) * 0.5);
              } else {
                const dodged =
                  (b.attackKind === 'duck' && gs.isDucking) ||
                  (b.attackKind === 'jump' && gs.isAirborne) ||
                  (b.attackKind === 'focus' && gs.isFocusing);
                if (!dodged) {
                  br.damagePlayerBr(rawDmg, { heavy: isHeavy, causesBleed: b.tier === 'elite', attackerName: b.name });
                }
              }
            } else if (b.targetId && b.targetId !== 'player') {
              const victim = botsRef.current.find((o) => o.id === b.targetId && o.alive);
              if (victim && Math.hypot(victim.x - b.x, victim.z - b.z) < 3.2) {
                damageBot(victim, Math.round(14 * diffMult), 22, {
                  fromPlayer: false,
                  killerName: b.name,
                  attackerX: b.x,
                  attackerZ: b.z,
                });
              }
            }
          }

          if (b.stateTimer <= 0) {
            b.state = 'recover';
            b.stateTimer = spec.recoverDur;
            b.attackCd = (1.1 + Math.random() * 0.8) / diffMult;
            setBotClip(b, 'idle');
          }
          continue;
        }

        // --- Tactical Decision & Movement ---
        // 1. Zone rotation takes priority if outside safe zone
        if (dZone > br.zoneRadius - 3.5) {
          b.state = 'rotate';
          b.targetX = br.zoneCenterX + (Math.random() - 0.5) * 8;
          b.targetZ = br.zoneCenterZ + (Math.random() - 0.5) * 8;
        } else if (
          b.tier === 'grunt' &&
          dPlayer < 16 &&
          (b.hp < b.maxHp * 0.45 || countNearbyAllies(b, 12.0) === 0)
        ) {
          // Grunt flees when alone or hurt!
          b.state = 'flee';
          const awayX = b.x - gs.playerX;
          const awayZ = b.z - gs.playerZ;
          const al = Math.hypot(awayX, awayZ) || 1;
          b.targetX = b.x + (awayX / al) * 10;
          b.targetZ = b.z + (awayZ / al) * 10;
        } else {
          // Human senses: Sight (LOS + facing + not hidden in grass/smoke/submerged water) & Hearing
          const inSmoke = br.smokeClouds.some((sc) => Math.hypot(gs.playerX - sc.x, gs.playerZ - sc.z) < sc.radius);
          const hiddenPlayer =
            (br.inTallGrass && dPlayer > 4.2) ||
            (inSmoke && dPlayer > 3.5) ||
            (br.submerged && dPlayer > 4.0);
          const toPX = gs.playerX - b.x;
          const toPZ = gs.playerZ - b.z;
          const facingDot = dPlayer > 0.01 ? (toPX * Math.sin(b.yaw) + toPZ * Math.cos(b.yaw)) / dPlayer : 1;
          const canSee =
            br.phase === 'playing' &&
            !hiddenPlayer &&
            dPlayer < 24.0 &&
            facingDot > 0.12 &&
            !raycastBarrier(b.x, b.z, gs.playerX, gs.playerZ, brokenSet);
          const canHear = br.phase === 'playing' && dPlayer < br.playerNoiseRadius;

          if (canSee || canHear) {
            if (!b.hasLastKnown && dPlayer < 18.0) {
              // Short muffled paper-voice spot bark
              playNearBotSfx(b.x, b.z, 'telegraph_yellow', 0.32, -0.22);
            }
            b.lastKnownX = gs.playerX;
            b.lastKnownZ = gs.playerZ;
            b.hasLastKnown = true;
            if (b.alertTimer <= 0) {
              b.alertTimer = 7.5;
              callNearbyAllies(b);
            }
          }

          // Fear, morale, cowardice & low-HP heal/retreat
          const lowHp = b.hp < b.maxHp * 0.34;
          const alliesNear = countNearbyAllies(b, 14.0);
          const shouldFlee =
            br.phase === 'playing' &&
            dPlayer < 22 &&
            (lowHp ||
              (b.personality === 'cowardly' && alliesNear === 0 && dPlayer < 14) ||
              (b.tier === 'grunt' && alliesNear === 0 && b.hp < b.maxHp * 0.55));

          if (shouldFlee) {
            b.state = 'flee';
            // Surrender-drop a loot pouch once when panicked at critical HP
            if (b.hp < b.maxHp * 0.25 && !b.droppedSurrenderLoot) {
              b.droppedSurrenderLoot = true;
              br.dropLootAt(b.x, b.y, b.z);
            }
            // If fleeing across the Bridge, try to cut the rope post behind them!
            if (!br.bridgeCut && Math.hypot(b.x - 46, b.z + 6) < 15) {
              for (const post of BRIDGE_ROPE_POSTS) {
                if (Math.hypot(b.x - post.x, b.z - post.z) < 2.6) {
                  br.hitBridgeRope(post.index);
                }
              }
            }
            const awayX = b.x - gs.playerX;
            const awayZ = b.z - gs.playerZ;
            const al = Math.hypot(awayX, awayZ) || 1;
            b.targetX = b.x + (awayX / al) * 14;
            b.targetZ = b.z + (awayZ / al) * 14;
            // Heal quietly if safely away behind distance
            if (dPlayer > 14 && b.hp < b.maxHp * 0.65) {
              b.hp = Math.min(b.maxHp, b.hp + 6.5 * dt);
            }
          } else if (br.phase === 'playing' && (canSee || canHear || (b.hasLastKnown && b.alertTimer > 0))) {
            // Engaged or investigating last known position!
            b.targetId = 'player';
            b.state = 'circle';

            if (!canSee && !canHear && b.hasLastKnown) {
              // Lost sight -> search last known noise/spot, then give up when alertTimer hits 0
              b.targetX = b.lastKnownX;
              b.targetZ = b.lastKnownZ;
              if (Math.hypot(b.targetX - b.x, b.targetZ - b.z) < 1.8) {
                b.hasLastKnown = false;
                b.alertTimer = 0;
              }
            } else {
              // Fatigue builds during active close combat; tired bots back off & breathe heavy!
              b.fatigue = Math.min(100, b.fatigue + (dPlayer < 6 ? 12 : 4) * dt);
              const slotIdx = Math.max(0, engagedWithPlayer.indexOf(b));
              const count = Math.max(1, engagedWithPlayer.length);
              const baseAngle = Math.atan2(b.z - gs.playerZ, b.x - gs.playerX);
              const idealSlotAngle = (slotIdx / count) * Math.PI * 2 + state.clock.elapsedTime * 0.24 * b.strafeSign;
              const prefDist =
                b.fatigue > 72
                  ? 5.2
                  : b.personality === 'cautious'
                    ? 4.0
                    : b.personality === 'aggressive'
                      ? 2.2
                      : 2.9;
              const ringDist = b.isThrower ? 6.4 : prefDist + (slotIdx % 2) * 0.7;
              const desiredAngle = count > 1 ? idealSlotAngle : baseAngle + 0.38 * b.strafeSign;

              b.targetX = gs.playerX + Math.cos(desiredAngle) * ringDist;
              b.targetZ = gs.playerZ + Math.sin(desiredAngle) * ringDist;

              // Opportunists & Elites hunt wounded players!
              const attackRange = b.isThrower ? 9.5 : 3.0;
              const eager =
                b.personality === 'aggressive' ||
                (b.personality === 'opportunist' && br.hp < 60) ||
                (b.tier === 'elite' && br.hp < 55);
              // Human reaction delay before committing to a swing (never fixed-timer robotic!)
              if (dPlayer <= attackRange && b.attackCd <= 0 && b.fatigue < 82 && (activeAttackers < 2 || eager)) {
                b.reactionTimer -= dt;
                if (b.reactionTimer <= 0) {
                  activeAttackers += 1;
                  b.fatigue = Math.min(100, b.fatigue + 16);
                  b.reactionTimer = (0.16 + Math.random() * 0.28) / diffMult;
                  b.state = 'telegraph';
                  // Variation: some attacks are quick & faint jabs; heavies have bright visible tells!
                  b.isQuickJab = Math.random() < (b.tier === 'grunt' ? 0.22 : 0.38);
                  b.stateTimer = (b.isQuickJab ? spec.telegraphDur * 0.62 : spec.telegraphDur) / diffMult;
                  b.feintReady = (b.tier === 'veteran' || b.tier === 'elite') && Math.random() < 0.34;

                  const roll = Math.random();
                  b.attackKind =
                    b.tier === 'elite' && roll < 0.38
                      ? 'focus'
                      : roll < 0.48
                        ? 'duck'
                        : roll < 0.82
                          ? 'jump'
                          : 'focus';

                  const tellClip: EnemyClip = b.attackKind === 'jump' ? 'telegraph_low' : 'telegraph_high';
                  setBotClip(b, tellClip, true);
                  if (!b.isQuickJab && b.targetId === 'player') {
                    const tellSfx =
                      b.attackKind === 'duck'
                        ? 'telegraph_red'
                        : b.attackKind === 'jump'
                          ? 'telegraph_yellow'
                          : 'telegraph_purple';
                    audioManager.playSfx(tellSfx, 0.72);
                  }
                  continue;
                }
              }
            }
          } else {
            // Recover fatigue while roaming out of combat; bots can fight nearby rival bots
            b.fatigue = Math.max(0, b.fatigue - 14 * dt);
            let nearestBot: BotRuntime | null = null;
            let nearestD = 14.0;
            for (const o of botsRef.current) {
              if (!o.alive || o.id === b.id) continue;
              const d = Math.hypot(o.x - b.x, o.z - b.z);
              if (d < nearestD) {
                nearestD = d;
                nearestBot = o;
              }
            }
            if (nearestBot) {
              b.targetId = nearestBot.id;
              b.targetX = nearestBot.x;
              b.targetZ = nearestBot.z;
              if (nearestD < 2.8 && b.attackCd <= 0) {
                b.state = 'telegraph';
                b.stateTimer = spec.telegraphDur;
                b.attackKind = 'duck';
                b.isQuickJab = false;
                setBotClip(b, 'telegraph_high', true);
                continue;
              }
            } else {
              b.targetId = null;
              if (Math.hypot(b.targetX - b.x, b.targetZ - b.z) < 2.0) {
                b.targetX = br.zoneCenterX + (Math.random() - 0.5) * br.zoneRadius * 1.1;
                b.targetZ = br.zoneCenterZ + (Math.random() - 0.5) * br.zoneRadius * 1.1;
              }
            }
          }
        }

        // Steering + inter-bot separation (prevents bots standing in line!)
        let moveX = b.targetX - b.x;
        let moveZ = b.targetZ - b.z;
        const moveDist = Math.hypot(moveX, moveZ);
        if (moveDist > 0.25) {
          moveX /= moveDist;
          moveZ /= moveDist;
        } else {
          moveX = 0;
          moveZ = 0;
        }

        for (const o of botsRef.current) {
          if (!o.alive || o.id === b.id) continue;
          const sx = b.x - o.x;
          const sz = b.z - o.z;
          const sd = Math.hypot(sx, sz);
          if (sd > 0.01 && sd < 2.15) {
            const push = (2.15 - sd) / 2.15;
            moveX += (sx / sd) * push * 1.4;
            moveZ += (sz / sd) * push * 1.4;
          }
        }

        const finalLen = Math.hypot(moveX, moveZ);
        if (finalLen > 0.08) {
          let ux = moveX / finalLen;
          let uz = moveZ / finalLen;
          const bWater = getBrWaterInfo(b.x, b.z, b.y, br.bridgeCut);
          // Wounded bots avoid entering deep water unless fleeing zone
          if (b.hp < b.maxHp * 0.55 && b.state !== 'rotate' && !bWater.swimmable) {
            const aheadW = getBrWaterInfo(b.x + ux * 2.4, b.z + uz * 2.4, b.y, br.bridgeCut);
            if (aheadW.swimmable) {
              // Steer tangent along the bank
              const tx = -uz;
              const tz = ux;
              ux = tx;
              uz = tz;
            }
          }
          const waterMult = bWater.swimmable ? 0.55 : bWater.shallow ? 0.70 : 1.0;
          const fatigueMult = b.fatigue > 68 ? 0.74 : 1.0;
          const spd =
            (b.state === 'flee' ? spec.speed * 1.08 : b.state === 'circle' && dPlayer < 4.5 ? spec.speed * 0.72 : spec.speed) *
            waterMult *
            fatigueMult;
          const res = resolveBrCollisions(b.x + ux * spd * dt, b.z + uz * spd * dt, b.y, brokenSet);
          b.x = res.x;
          b.z = res.z;
          const groundY = getBrSurfaceHeight(b.x, b.z, b.y, br.bridgeCut);
          const nextWater = getBrWaterInfo(b.x, b.z, groundY, br.bridgeCut);
          if (nextWater.swimmable) {
            const bob = Math.sin(state.clock.elapsedTime * 2.5 + b.x) * 0.04;
            b.y = Math.max(groundY, nextWater.surfaceY - 0.52 + bob);
          } else {
            b.y = groundY;
          }
          b.yaw = b.state === 'circle' && b.targetId === 'player'
            ? Math.atan2(gs.playerX - b.x, gs.playerZ - b.z)
            : Math.atan2(ux, uz);
          setBotClip(b, b.state === 'flee' ? 'flee' : spd > 3.2 ? 'run' : 'walk');
        } else {
          setBotClip(b, 'idle');
        }
      }
    }

    // 7. Assign closest 4 alive Paper Hands to full rigged slots; remaining bots to distant instanced paper-hands.glb meshes
    const rankedBots = botsRef.current
      .filter((b) => b.alive || b.stateTimer > 0)
      .map((b) => ({
        bot: b,
        dist: Math.hypot(b.x - gs.playerX, b.z - gs.playerZ),
      }))
      .sort((a, c) => a.dist - c.dist);

    const activeRiggedIds = new Set<string>();
    const chosenRigged = rankedBots.filter((r) => r.dist < 36.0).slice(0, RIGGED_POOL_SIZE);
    for (const r of chosenRigged) activeRiggedIds.add(r.bot.id);

    // Keep sticky assignments where possible, fill freed slots with newly close bots
    for (const slot of riggedSlots) {
      if (slot.assignedBotId && !activeRiggedIds.has(slot.assignedBotId)) {
        slot.assignedBotId = null;
      }
    }
    for (const r of chosenRigged) {
      if (riggedSlots.some((sl) => sl.assignedBotId === r.bot.id)) continue;
      const freeSlot = riggedSlots.find((sl) => sl.assignedBotId === null);
      if (freeSlot) {
        freeSlot.assignedBotId = r.bot.id;
        freeSlot.lastClipNonce = -1;
      }
    }

    // Update rigged slots transforms, tier tints, fewer flaps for Veterans, animations & telegraph rings
    for (const slot of riggedSlots) {
      const bot = slot.assignedBotId ? botsRef.current.find((b) => b.id === slot.assignedBotId) : null;
      if (!bot || (!bot.alive && bot.stateTimer <= 0)) {
        if (slot.groupRef) slot.groupRef.visible = false;
        continue;
      }
      if (!bot.alive) bot.stateTimer = Math.max(0, bot.stateTimer - dt);

      const spec = TIER_SPEC[bot.tier];
      if (slot.groupRef) {
        slot.groupRef.visible = true;
        slot.groupRef.position.set(bot.x, bot.y, bot.z);
        slot.groupRef.rotation.y = bot.yaw;
        slot.groupRef.scale.setScalar(spec.scale);
      }

      // Toggle Slasher vs Thrower meshes & Veteran fewer flaps
      for (const m of slot.slasherMeshes) m.visible = !bot.isThrower;
      for (const m of slot.throwerMeshes) m.visible = bot.isThrower;
      if (spec.fewerFlaps) {
        for (const c of slot.clothCards) c.visible = false;
      }

      // Subtle faction cloak tint + hit flash
      if (slot.cloakMat) {
        slot.cloakMat.color.set(spec.tint);
        if (bot.hitFlash > 0) {
          slot.cloakMat.emissive.set('#9e4030');
          slot.cloakMat.emissiveIntensity = 0.55;
        } else if (bot.state === 'stagger') {
          slot.cloakMat.emissive.set('#c9a45c');
          slot.cloakMat.emissiveIntensity = 0.35;
        } else {
          slot.cloakMat.emissive.set('#000000');
          slot.cloakMat.emissiveIntensity = 0;
        }
      }

      // Animation clip
      if (slot.lastClipNonce !== bot.clipNonce) {
        slot.lastClipNonce = bot.clipNonce;
        fadeSlotClip(slot, bot.desiredClip, 0.1, true);
      }
      slot.mixer.update(dt);

      // Visible attack tell ring (ONLY visible during heavy/telegraphed attacks, faint/off on quick jabs!)
      if (slot.telegraphRef && slot.telegraphMatRef) {
        const showTell = bot.alive && bot.state === 'telegraph' && !bot.isQuickJab;
        slot.telegraphRef.visible = showTell;
        if (showTell) {
          const tSpec = TELEGRAPH_SPECS[bot.attackKind];
          slot.telegraphMatRef.color.set(tSpec.color);
          const pulse = 1.0 + Math.sin(state.clock.elapsedTime * 18) * 0.08;
          slot.telegraphRef.scale.set(pulse, pulse, 1);
        }
      }
    }

    // Update distant Paper Hands instanced meshes (every bot NOT in the 4 rigged slots!)
    if (distBodyRef.current && distMaskRef.current) {
      let idx = 0;
      for (const b of botsRef.current) {
        if (!b.alive || activeRiggedIds.has(b.id)) continue;
        const spec = TIER_SPEC[b.tier];
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, b.yaw, 0);
        dummy.scale.setScalar(spec.scale);
        dummy.updateMatrix();
        distBodyRef.current.setMatrixAt(idx, dummy.matrix);
        distMaskRef.current.setMatrixAt(idx, dummy.matrix);
        distBodyRef.current.setColorAt(idx, tmpColor.set(spec.tint));
        idx += 1;
      }
      for (let k = idx; k < MAX_BOTS; k++) {
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0.01, 0.01, 0.01);
        dummy.updateMatrix();
        distBodyRef.current.setMatrixAt(k, dummy.matrix);
        distMaskRef.current.setMatrixAt(k, dummy.matrix);
      }
      distBodyRef.current.instanceMatrix.needsUpdate = true;
      distMaskRef.current.instanceMatrix.needsUpdate = true;
      if (distBodyRef.current.instanceColor) distBodyRef.current.instanceColor.needsUpdate = true;
    }

    // 8. Ground Loot (matte resting pouches — NO loot beams!) & nearby loot prompt
    if (lootMeshRef.current) {
      let nearestLootId: string | null = null;
      let nearestLootDist = 2.45;
      const items = br.loot;

      for (let i = 0; i < MAX_LOOT_VISUALS; i++) {
        const it = items[i];
        if (!it || it.taken) {
          dummy.position.set(0, -100, 0);
          dummy.scale.set(0.01, 0.01, 0.01);
          dummy.updateMatrix();
          lootMeshRef.current.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const gy = getBrSurfaceHeight(it.x, it.z, 0, false);
        dummy.position.set(it.x, gy + 0.09, it.z);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lootMeshRef.current.setMatrixAt(i, dummy.matrix);
        // Subtle muted earth/cloth tints instead of glowing beams
        const mutedCol =
          it.kind.category === 'melee' || it.kind.category === 'ranged'
            ? '#8c7e6a'
            : it.kind.category === 'armour'
              ? '#5d6b73'
              : '#7a6a52';
        lootMeshRef.current.setColorAt(i, tmpColor.set(mutedCol));

        if (br.phase === 'playing') {
          const d = Math.hypot(it.x - gs.playerX, it.z - gs.playerZ);
          if (d < nearestLootDist) {
            nearestLootDist = d;
            nearestLootId = it.uid;
          }
        }
      }
      lootMeshRef.current.instanceMatrix.needsUpdate = true;
      if (lootMeshRef.current.instanceColor) lootMeshRef.current.instanceColor.needsUpdate = true;
      br.setNearbyLootId(nearestLootId);
    }

    // 9. Update projectile InstancedMesh
    if (projMeshRef.current) {
      for (let i = 0; i < MAX_PROJ; i++) {
        const p = projRef.current[i];
        if (!p.active) {
          dummy.position.set(0, -100, 0);
          dummy.scale.set(0.01, 0.01, 0.01);
        } else {
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, Math.atan2(p.vx, p.vz), p.age * 10);
          dummy.scale.set(1, 1, 1);
        }
        dummy.updateMatrix();
        projMeshRef.current.setMatrixAt(i, dummy.matrix);
      }
      projMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    // 10. Sync fighter summaries to Zustand (~5 Hz) for Lock-on HUD, Spectate, and Minimap
    syncTimerRef.current += dt;
    if (syncTimerRef.current >= 0.2) {
      syncTimerRef.current = 0;
      const list: BrFighterSummary[] = [
        {
          id: 'player',
          name: br.profile.playerName,
          tier: 'elite',
          isPlayer: true,
          alive: br.phase === 'playing',
          x: gs.playerX,
          y: gs.playerY,
          z: gs.playerZ,
          hp: br.hp,
          maxHp: br.maxHp,
          armour: br.armour,
          posture: br.posture,
          maxPosture: br.maxPosture,
          staggered: br.playerStaggerTimer > 0,
          blocking: br.blocking,
          kills: br.kills,
        },
        ...botsRef.current.map((b) => ({
          id: b.id,
          name: b.name,
          tier: b.tier,
          isPlayer: false,
          alive: b.alive,
          x: b.x,
          y: b.y,
          z: b.z,
          hp: b.hp,
          maxHp: b.maxHp,
          armour: b.armour,
          posture: b.posture,
          maxPosture: b.maxPosture,
          staggered: b.state === 'stagger',
          blocking: b.state === 'block',
          kills: b.kills,
        })),
      ];
      br.syncFighters(list);

      // Part 4: Plausible Enemy Nearby / Approaching Awareness (5 Hz, up to 3 threats within 35 m)
      if (br.phase === 'playing' && br.threatIndicatorMode !== 'off') {
        const inSmoke = br.smokeClouds.some((sc) => Math.hypot(gs.playerX - sc.x, gs.playerZ - sc.z) < sc.radius);
        const senseCap = br.submerged ? 14.0 : br.inTallGrass || inSmoke || br.swimming ? 18.0 : 35.0;
        // Camera forward vector projected on XZ
        const camDir = new THREE.Vector3();
        state.camera.getWorldDirection(camDir);
        const camFwdYaw = Math.atan2(camDir.x, camDir.z);

        const detected: ThreatIndicator[] = [];
        for (const b of botsRef.current) {
          if (!b.alive) continue;
          const dx = b.x - gs.playerX;
          const dz = b.z - gs.playerZ;
          const dist = Math.hypot(dx, dz);
          if (dist > senseCap || dist < 0.3) continue;

          // Plausible awareness: either line-of-sight OR bot is moving/attacking within hearing range (20 m)
          const hasLos = !raycastBarrier(gs.playerX, gs.playerZ, b.x, b.z, brokenSet);
          const audible = dist < 20.0 && b.state !== 'block';
          if (!hasLos && !audible) continue;

          const worldAngle = Math.atan2(dx, dz);
          let rel = worldAngle - camFwdYaw;
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          // Screen-right is -rel when camera looks along +Z; flip sign so +angle = right edge, -angle = left edge
          const screenAngle = -rel;
          const onScreen = Math.abs(screenAngle) < 0.54 && hasLos;
          const tier: ThreatIndicator['tier'] = dist < 8 ? 'close' : dist < 18 ? 'near' : 'far';

          detected.push({
            id: b.id,
            angleRad: screenAngle,
            dist,
            tier,
            worldX: b.x,
            worldZ: b.z,
            onScreen,
          });
        }

        detected.sort((a, c) => a.dist - c.dist);
        const top3 = detected.slice(0, 3);

        // Soft low sound cue when a NEW enemy enters 18 m (no beep!)
        const nextNearSet = new Set<string>();
        for (const th of top3) {
          if (th.dist < 18.0) {
            nextNearSet.add(th.id);
            if (!knownNearThreatIdsRef.current.has(th.id)) {
              audioManager.playSfx('focus_end', 0.26, -0.22);
            }
          }
        }
        knownNearThreatIdsRef.current = nextNearSet;
        br.setThreats(top3);
      } else if (br.threats.length > 0) {
        br.setThreats([]);
      }
    }
  });

  if (phase === 'none') return null;

  return (
    <group>
      {/* 1. The Pull: Terrain-hugging Crimson Carpet Zone Shader (1 draw call) */}
      <mesh geometry={zoneGeom} position={[0, 0, 0]} frustumCulled={false}>
        <shaderMaterial
          ref={zoneMatRef}
          vertexShader={pullZoneVert}
          fragmentShader={pullZoneFrag}
          uniforms={zoneUniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* 2. Closest 4 Paper Hands (Full Rigged paper-hands.glb + Pooled Telegraph Ring) */}
      {riggedSlots.map((slot, idx) => (
        <group
          key={idx}
          visible={false}
          ref={(el) => {
            slot.groupRef = el;
          }}
        >
          <primitive object={slot.scene} />
          <mesh
            position={[0, 0.12, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
            ref={(el) => {
              slot.telegraphRef = el;
            }}
          >
            <ringGeometry args={[0.75, 1.15, 24]} />
            <meshBasicMaterial
              ref={(el) => {
                slot.telegraphMatRef = el;
              }}
              color="#ff3b30"
              transparent
              opacity={0.78}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* 3. Distant Paper Hands LOD (low-poly hooded cloak + crisp white paper mask, no shadow pass!) */}
      <instancedMesh
        ref={distBodyRef}
        args={[distantPaperAssets.bodyGeo, distantPaperAssets.bodyMat, MAX_BOTS]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={distMaskRef}
        args={[distantPaperAssets.maskGeo, distantPaperAssets.maskMat, MAX_BOTS]}
        frustumCulled={false}
      />

      {/* 4. Matte Ground Loot Pouches (no glowing loot beams!) */}
      <instancedMesh ref={lootMeshRef} args={[undefined, undefined, MAX_LOOT_VISUALS]} frustumCulled={false}>
        <boxGeometry args={[0.36, 0.16, 0.26]} />
        <meshStandardMaterial roughness={0.92} metalness={0.05} />
      </instancedMesh>

      {/* 5. 20 Spawn Shrine Pads (1 draw call) */}
      <instancedMesh ref={shrineMeshRef} args={[undefined, undefined, SPAWN_SHRINES.length]} frustumCulled={false}>
        <cylinderGeometry args={[1.05, 1.25, 0.28, 8]} />
        <meshStandardMaterial color="#8c8a82" roughness={0.88} />
      </instancedMesh>

      {/* 6. Breakable Crates & Paper Bales Cover (1 draw call, no shadow pass) */}
      <instancedMesh ref={coverMeshRef} args={[undefined, undefined, BR_COVER_BOXES.length]} receiveShadow frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.86} />
      </instancedMesh>

      {/* 7. Tall Grass Stealth Patches (1 draw call) */}
      <instancedMesh ref={grassMeshRef} args={[undefined, undefined, TALL_GRASS_PATCHES.length]} frustumCulled={false}>
        <cylinderGeometry args={[0.85, 1.0, 1.05, 8, 1, true]} />
        <meshStandardMaterial color="#4a6d3e" transparent opacity={0.62} side={THREE.DoubleSide} roughness={0.9} />
      </instancedMesh>

      {/* 8. Pooled Arrows & Paper Stars Projectiles (1 draw call) */}
      <instancedMesh ref={projMeshRef} args={[undefined, undefined, MAX_PROJ]} frustumCulled={false}>
        <octahedronGeometry args={[0.14, 0]} />
        <meshStandardMaterial color="#ece6d8" roughness={0.45} />
      </instancedMesh>

      {/* 9. Two Cuttable Bridge Rope Posts */}
      {!bridgeCut &&
        BRIDGE_ROPE_POSTS.map((post) => {
          const py = getBrSurfaceHeight(post.x, post.z, 0, false);
          return (
            <mesh key={post.index} position={[post.x, py + 0.65, post.z]}>
              <cylinderGeometry args={[0.12, 0.14, 1.3, 6]} />
              <meshStandardMaterial color="#8c6c42" roughness={0.88} />
            </mesh>
          );
        })}

      {/* 10. Active Smoke Tea Bomb Clouds */}
      {smokeClouds.map((sc) => (
        <mesh key={sc.id} position={[sc.x, sc.y, sc.z]}>
          <sphereGeometry args={[sc.radius, 12, 10]} />
          <meshStandardMaterial color="#c8d2d0" transparent opacity={0.58} depthWrite={false} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

useGLTF.preload(PAPER_HANDS_URL, DRACO_URL);
