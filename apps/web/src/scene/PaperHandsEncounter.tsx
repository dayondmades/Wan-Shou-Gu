import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import { getSurfaceHeight, resolveCollisions } from './terrain';
import { TELEGRAPH_SPECS, type TelegraphKind } from './telegraphs';
import { useGameStore } from '../store';
import { useStoryStore } from '../story/flags';
import { audioManager } from '../audio/AudioManager';

export const PAPER_HANDS_URL = '/models/paper-hands.glb';
const DRACO_URL = 'https://www.gstatic.com/draco/v1/decoders/';

type EnemyVariant = 'slasher' | 'thrower';
type EnemyState = 'idle' | 'chase' | 'telegraph' | 'attack' | 'recover' | 'hurt' | 'stagger' | 'defeated';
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
  | 'defeated';

const ENCOUNTER_CENTER = { x: -6.8, z: -15.2 };
const ENCOUNTER_LEASH_RADIUS = 13.5;

/** Invisible encounter arena leash: keeps enemies inside the fight area instead of wandering off. */
function clampToEncounterLeash(x: number, z: number): { x: number; z: number } {
  const dx = x - ENCOUNTER_CENTER.x;
  const dz = z - ENCOUNTER_CENTER.z;
  const d = Math.hypot(dx, dz);
  if (d <= ENCOUNTER_LEASH_RADIUS) return { x, z };
  const s = ENCOUNTER_LEASH_RADIUS / d;
  return {
    x: ENCOUNTER_CENTER.x + dx * s,
    z: ENCOUNTER_CENTER.z + dz * s,
  };
}

interface EnemyRuntime {
  id: string;
  variant: EnemyVariant;
  scene: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<EnemyClip, THREE.AnimationAction>>;
  activeClip: EnemyClip | null;
  pos: THREE.Vector3;
  homePos: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  state: EnemyState;
  stateTimer: number;
  attackKind: TelegraphKind;
  attackHitDone: boolean;
  reportedDead: boolean;
  flashTimer: number;
  groupRef: THREE.Group | null;
  hpFillRef: THREE.Mesh | null;
  hpWrapRef: THREE.Group | null;
  telegraphMeshRef: THREE.Mesh | null;
  telegraphMatRef: THREE.MeshBasicMaterial | null;
}

const PAPER_POOL = 42;

interface PaperScrap {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  active: boolean;
}

interface ShurikenProj {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  active: boolean;
  kind: TelegraphKind;
}

const ENCOUNTER_SPAWNS: Array<{ id: string; variant: EnemyVariant; x: number; z: number; maxHp: number }> = [
  { id: 'ph_slasher_1', variant: 'slasher', x: -8.2, z: -14.8, maxHp: 90 },
  { id: 'ph_slasher_2', variant: 'slasher', x: -4.8, z: -15.6, maxHp: 90 },
  { id: 'ph_thrower_1', variant: 'thrower', x: -7.0, z: -18.2, maxHp: 75 },
];

function fadeEnemyTo(e: EnemyRuntime, next: EnemyClip, dur = 0.12, restart = false) {
  if (e.activeClip === next && !restart) return;
  const prev = e.activeClip ? e.actions[e.activeClip] : undefined;
  const act = e.actions[next];
  if (!act) return;
  act.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(dur).play();
  if (prev && prev !== act) prev.fadeOut(dur);
  e.activeClip = next;
}

export function PaperHandsEncounter() {
  const gltf = useGLTF(PAPER_HANDS_URL, DRACO_URL);
  const { camera } = useThree();

  const lastStrikeNonceRef = useRef(0);
  const paperPointsRef = useRef<THREE.Points>(null);
  const shurikenMeshRef = useRef<THREE.Mesh>(null);
  const shurikenRef = useRef<ShurikenProj>({
    pos: new THREE.Vector3(0, -100, 0),
    vel: new THREE.Vector3(),
    age: 0,
    active: false,
    kind: 'focus',
  });

  // Pooled crumpled paper burst particles (visible only when active -> 0 idle draw calls!)
  const paperPoolRef = useRef<PaperScrap[]>(
    Array.from({ length: PAPER_POOL }, () => ({
      pos: new THREE.Vector3(0, -100, 0),
      vel: new THREE.Vector3(),
      age: 1,
      maxAge: 0.9,
      active: false,
    }))
  );

  const paperGeom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(PAPER_POOL * 3);
    for (let i = 0; i < PAPER_POOL; i++) pos[i * 3 + 1] = -100;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  const spawnPaperBurst = (origin: THREE.Vector3, count = 18) => {
    let spawned = 0;
    for (const p of paperPoolRef.current) {
      if (p.active) continue;
      p.active = true;
      p.age = 0;
      p.maxAge = 0.75 + Math.random() * 0.55;
      p.pos.set(origin.x, origin.y + 0.9, origin.z);
      const a = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 3.0;
      p.vel.set(Math.cos(a) * spd, 1.8 + Math.random() * 2.6, Math.sin(a) * spd);
      if (++spawned >= count) break;
    }
  };

  // Clone 3 Paper Hands enemies (2 Slashers + 1 Thrower)
  const enemies = useMemo<EnemyRuntime[]>(() => {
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

    return ENCOUNTER_SPAWNS.map((sp) => {
      const clone = SkeletonUtils.clone(gltf.scene);
      clone.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (obj.name.startsWith('PaperHands_Slasher_')) {
            obj.visible = sp.variant === 'slasher';
          } else if (obj.name.startsWith('PaperHands_Thrower_')) {
            obj.visible = sp.variant === 'thrower';
          }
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

      const y = getSurfaceHeight(sp.x, sp.z, 0);
      return {
        id: sp.id,
        variant: sp.variant,
        scene: clone,
        mixer,
        actions,
        activeClip: 'idle',
        pos: new THREE.Vector3(sp.x, y, sp.z),
        homePos: new THREE.Vector3(sp.x, y, sp.z),
        yaw: 0.3,
        hp: sp.maxHp,
        maxHp: sp.maxHp,
        state: 'idle',
        stateTimer: 0.5,
        attackKind: sp.variant === 'thrower' ? 'focus' : 'duck',
        attackHitDone: false,
        reportedDead: false,
        flashTimer: 0,
        groupRef: null,
        hpFillRef: null,
        hpWrapRef: null,
        telegraphMeshRef: null,
        telegraphMatRef: null,
      };
    });
  }, [gltf.scene, gltf.animations]);

  useEffect(() => {
    return () => {
      enemies.forEach((e) => e.mixer.stopAllAction());
    };
  }, [enemies]);

  useFrame((_, rawDelta) => {
    const store = useGameStore.getState();
    const story = useStoryStore.getState();
    const dt = Math.min(rawDelta, 0.05) * store.timeScale;
    const isPlaying = story.screenMode === 'playing' && !story.activeNodeId;

    // 1. Check incoming player strike hits (works anywhere in the valley, including slopes/hills!)
    if (store.lastStrikeHit.nonce !== lastStrikeNonceRef.current) {
      lastStrikeNonceRef.current = store.lastStrikeHit.nonce;
      const hit = store.lastStrikeHit;
      const fwdX = Math.sin(hit.yaw);
      const fwdZ = Math.cos(hit.yaw);

      for (const e of enemies) {
        if (e.state === 'defeated') continue;
        const dx = e.pos.x - hit.x;
        const dy = e.pos.y - hit.y;
        const dz = e.pos.z - hit.z;
        const horizDist = Math.hypot(dx, dz);
        // Generous slope height tolerance (2.4 m) and 3.15 m staff reach; close-range 360° hits always connect
        if (horizDist > 3.15 || Math.abs(dy) > 2.4) continue;
        const dot = horizDist > 1e-4 ? (dx * fwdX + dz * fwdZ) / horizDist : 1;
        if (horizDist > 1.35 && dot < -0.15) continue;

        e.hp = Math.max(0, e.hp - hit.damage);
        e.flashTimer = 0.16;
        audioManager.playSfx(hit.heavy ? 'staff_slam' : 'enemy_hit', 0.85);
        // Knockback away from player (barrier-aware + kept inside encounter leash!)
        const kb = hit.heavy ? 1.1 : 0.45;
        const pushed = resolveCollisions(
          e.pos.x + (dx / Math.max(0.1, horizDist)) * kb,
          e.pos.z + (dz / Math.max(0.1, horizDist)) * kb,
          e.pos.y,
          0.42
        );
        const leashed = clampToEncounterLeash(pushed.x, pushed.z);
        e.pos.x = leashed.x;
        e.pos.z = leashed.z;
        e.pos.y = getSurfaceHeight(e.pos.x, e.pos.z, e.pos.y);

        if (e.hp <= 0) {
          e.state = 'defeated';
          e.stateTimer = 0;
          fadeEnemyTo(e, 'defeated', 0.08, true);
          spawnPaperBurst(e.pos, 20);
          audioManager.playSfx('enemy_defeat_paper', 0.9);
          if (!e.reportedDead) {
            e.reportedDead = true;
            store.awardXp(30);
            store.reportEnemyDefeated();
            if (useGameStore.getState().paperHandsQuestDone) {
              story.onPaperHandsCleared();
            }
          }
        } else if (hit.heavy) {
          e.state = 'stagger';
          e.stateTimer = 0.85;
          fadeEnemyTo(e, 'stagger', 0.08, true);
        } else {
          e.state = 'hurt';
          e.stateTimer = 0.36;
          fadeEnemyTo(e, 'hurt', 0.06, true);
        }
      }
    }

    let anyPurpleTelegraph = false;

    // 2. Update each Paper Hands state machine (NEVER flees — always chases, returns, or fights!)
    for (const e of enemies) {
      const dxP = store.playerX - e.pos.x;
      const dzP = store.playerZ - e.pos.z;
      const distP = Math.hypot(dxP, dzP);
      const angleToPlayer = Math.atan2(dxP, dzP);

      if (!isPlaying) {
        e.mixer.update(dt);
        continue;
      }

      if (e.state === 'idle') {
        fadeEnemyTo(e, 'idle', 0.18);
        if (distP < 12.5) {
          e.state = 'chase';
        }
      } else if (e.state === 'chase') {
        const preferredDist = e.variant === 'thrower' ? 6.2 : 1.95;
        const playerDistFromArena = Math.hypot(
          store.playerX - ENCOUNTER_CENTER.x,
          store.playerZ - ENCOUNTER_CENTER.z
        );

        // If player ran far out of the arena, return smoothly to home clearing rather than getting stuck at leash edge
        if (playerDistFromArena > ENCOUNTER_LEASH_RADIUS + 4.0) {
          const dxH = e.homePos.x - e.pos.x;
          const dzH = e.homePos.z - e.pos.z;
          const distH = Math.hypot(dxH, dzH);
          if (distH > 0.8) {
            e.yaw = Math.atan2(dxH, dzH);
            const step = resolveCollisions(
              e.pos.x + Math.sin(e.yaw) * 3.0 * dt,
              e.pos.z + Math.cos(e.yaw) * 3.0 * dt,
              e.pos.y,
              0.42
            );
            e.pos.x = step.x;
            e.pos.z = step.z;
            fadeEnemyTo(e, 'walk', 0.16);
          } else {
            fadeEnemyTo(e, 'idle', 0.18);
          }
        } else if (distP > preferredDist + 0.35) {
          e.yaw = angleToPlayer;
          const spd = e.variant === 'thrower' ? 3.2 : 3.7;
          const prevX = e.pos.x;
          const prevZ = e.pos.z;
          let step = resolveCollisions(
            e.pos.x + Math.sin(e.yaw) * spd * dt,
            e.pos.z + Math.cos(e.yaw) * spd * dt,
            e.pos.y,
            0.42
          );
          // Anti-stuck sidestep around rocks/barriers on hills
          if (Math.hypot(step.x - prevX, step.z - prevZ) < spd * dt * 0.25) {
            const sideYaw = e.yaw + 0.95;
            step = resolveCollisions(
              e.pos.x + Math.sin(sideYaw) * spd * dt,
              e.pos.z + Math.cos(sideYaw) * spd * dt,
              e.pos.y,
              0.42
            );
          }
          const leashed = clampToEncounterLeash(step.x, step.z);
          e.pos.x = leashed.x;
          e.pos.z = leashed.z;
          fadeEnemyTo(e, 'run', 0.14);
        } else {
          // Enter 0.6 s attack telegraph!
          e.state = 'telegraph';
          e.stateTimer = 0.60;
          e.attackHitDone = false;
          if (e.variant === 'thrower') {
            e.attackKind = Math.random() < 0.55 ? 'focus' : 'duck';
            fadeEnemyTo(e, 'telegraph_high', 0.08, true);
          } else {
            const roll = Math.random();
            if (roll < 0.42) {
              e.attackKind = 'duck'; // RED = high swing -> player DUCKS
              fadeEnemyTo(e, 'telegraph_high', 0.08, true);
            } else if (roll < 0.80) {
              e.attackKind = 'jump'; // YELLOW = low sweep -> player JUMPS
              fadeEnemyTo(e, 'telegraph_low', 0.08, true);
            } else {
              e.attackKind = 'focus'; // PURPLE = heavy -> player FOCUSES
              fadeEnemyTo(e, 'telegraph_high', 0.08, true);
            }
          }
          // Play distinct telegraph audio cue!
          if (e.attackKind === 'duck') audioManager.playSfx('telegraph_red', 0.85, 0.02);
          else if (e.attackKind === 'jump') audioManager.playSfx('telegraph_yellow', 0.85, 0.02);
          else audioManager.playSfx('telegraph_purple', 0.9, 0.02);
        }
      } else if (e.state === 'telegraph') {
        e.yaw = angleToPlayer;
        if (e.attackKind === 'focus') anyPurpleTelegraph = true;
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.state = 'attack';
          e.stateTimer = 0.52;
          if (e.variant === 'thrower') {
            fadeEnemyTo(e, 'throw', 0.06, true);
          } else if (e.attackKind === 'jump') {
            fadeEnemyTo(e, 'sweep_low', 0.06, true);
          } else {
            fadeEnemyTo(e, 'swing_high', 0.06, true);
          }
        }
      } else if (e.state === 'attack') {
        e.stateTimer -= dt;
        if (!e.attackHitDone && e.stateTimer <= 0.34) {
          e.attackHitDone = true;
          if (e.variant === 'thrower') {
            // Launch paper shuriken projectile toward player!
            audioManager.playSfx('paper_throw', 0.8);
            const sh = shurikenRef.current;
            sh.active = true;
            sh.age = 0;
            sh.kind = e.attackKind;
            sh.pos.set(e.pos.x, e.pos.y + 1.15, e.pos.z);
            const spd = 9.5;
            sh.vel.set(Math.sin(e.yaw) * spd, 0, Math.cos(e.yaw) * spd);
          } else {
            audioManager.playSfx('blade_swing', 0.75);
            if (distP < 2.55) {
              // Evaluate matching counter dodge!
              const dodged =
                (e.attackKind === 'duck' && store.isDucking) ||
                (e.attackKind === 'jump' && store.isAirborne) ||
                (e.attackKind === 'focus' && store.isFocusing);
              if (!dodged) {
                audioManager.playSfx('player_hurt', 0.85);
                store.damagePlayer(e.attackKind === 'focus' ? 28 : 16);
              }
            }
          }
        }
        if (e.stateTimer <= 0) {
          e.state = 'recover';
          e.stateTimer = 0.72;
          fadeEnemyTo(e, 'idle', 0.14);
        }
      } else if (e.state === 'recover' || e.state === 'hurt' || e.state === 'stagger') {
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.state = 'chase';
        }
      }

      // Snap enemy to walkable surface (enemies stay on valley floor, never climb ladders)
      e.pos.y = getSurfaceHeight(e.pos.x, e.pos.z, e.pos.y);

      if (e.groupRef) {
        e.groupRef.position.copy(e.pos);
        e.groupRef.rotation.y = e.yaw;
      }

      // Update tiny billboard health bar above enemy head
      if (e.hpWrapRef && e.hpFillRef) {
        const showBar = e.state !== 'defeated' && e.hp > 0;
        e.hpWrapRef.visible = showBar;
        if (showBar) {
          e.hpWrapRef.quaternion.copy(camera.quaternion);
          const frac = Math.max(0.01, e.hp / e.maxHp);
          e.hpFillRef.scale.x = frac;
          e.hpFillRef.position.x = -(1 - frac) * 0.44;
        }
      }

      // Update phone-readable 0.6s ground telegraph ring/flash (hidden when not telegraphing!)
      if (e.telegraphMeshRef && e.telegraphMatRef) {
        const isTele = e.state === 'telegraph';
        e.telegraphMeshRef.visible = isTele;
        if (isTele) {
          const spec = TELEGRAPH_SPECS[e.attackKind];
          e.telegraphMatRef.color.set(spec.color);
          const pulse = 1.0 + Math.sin(e.stateTimer * 32.0) * 0.14;
          e.telegraphMeshRef.scale.set(pulse, pulse, 1);
        }
      }

      e.mixer.update(dt);
    }

    // Focus slow-mo window & audio low-pass filter (no combat music — crisp mature SFX + ambience only)
    const targetScale = store.isFocusing && anyPurpleTelegraph ? 0.35 : 1.0;
    if (Math.abs(store.timeScale - targetScale) > 0.02) {
      store.setTimeScale(targetScale);
    }
    audioManager.setFocusSlowMo(store.isFocusing);

    // 3. Update Thrower's paper shuriken projectile
    const sh = shurikenRef.current;
    if (shurikenMeshRef.current) {
      shurikenMeshRef.current.visible = sh.active;
      if (sh.active) {
        sh.age += dt;
        sh.pos.addScaledVector(sh.vel, dt);
        shurikenMeshRef.current.position.copy(sh.pos);
        shurikenMeshRef.current.rotation.y += dt * 16.0;
        const dPlayer = Math.hypot(sh.pos.x - store.playerX, sh.pos.z - store.playerZ);
        if (dPlayer < 0.72) {
          const dodged =
            (sh.kind === 'duck' && store.isDucking) ||
            (sh.kind === 'focus' && store.isFocusing);
          if (!dodged) store.damagePlayer(18);
          sh.active = false;
        } else if (sh.age > 2.2) {
          sh.active = false;
        }
      }
    }

    // 4. Update pooled paper burst confetti
    let activePaper = 0;
    const pAttr = paperGeom.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < PAPER_POOL; i++) {
      const p = paperPoolRef.current[i];
      if (!p.active) {
        pAttr.setXYZ(i, 0, -100, 0);
        continue;
      }
      p.age += rawDelta;
      if (p.age >= p.maxAge) {
        p.active = false;
        pAttr.setXYZ(i, 0, -100, 0);
        continue;
      }
      activePaper++;
      p.vel.y -= 5.2 * rawDelta;
      p.vel.x *= 0.98;
      p.vel.z *= 0.98;
      p.pos.addScaledVector(p.vel, rawDelta);
      pAttr.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
    }
    if (paperPointsRef.current) {
      paperPointsRef.current.visible = activePaper > 0;
      if (activePaper > 0) pAttr.needsUpdate = true;
    }
  });

  return (
    <group>
      {enemies.map((e) => (
        <group
          key={e.id}
          ref={(el) => {
            e.groupRef = el;
          }}
          position={[e.pos.x, e.pos.y, e.pos.z]}
        >
          <primitive object={e.scene} />

          {/* Tiny floating enemy health bar (1 draw call per active enemy, hidden when defeated) */}
          <group
            ref={(el) => {
              e.hpWrapRef = el;
            }}
            position={[0, 2.05, 0]}
          >
            <mesh
              ref={(el) => {
                e.hpFillRef = el;
              }}
            >
              <planeGeometry args={[0.88, 0.085]} />
              <meshBasicMaterial color="#ff4b4b" side={THREE.DoubleSide} />
            </mesh>
          </group>

          {/* Phone-readable 0.6s Attack Telegraph Ring (RED=duck, YELLOW=jump, PURPLE=focus) */}
          <mesh
            ref={(el) => {
              e.telegraphMeshRef = el;
            }}
            position={[0, 0.12, 0.6]}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
          >
            <ringGeometry args={[0.85, 1.45, 28]} />
            <meshBasicMaterial
              ref={(el) => {
                e.telegraphMatRef = el;
              }}
              color="#ff3b3b"
              transparent
              opacity={0.92}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}

      {/* Flying paper shuriken projectile (visible only in flight -> 0 idle draw calls) */}
      <mesh ref={shurikenMeshRef} visible={false}>
        <octahedronGeometry args={[0.24, 0]} />
        <meshStandardMaterial color="#f5efe0" emissive="#b84dff" emissiveIntensity={1.6} />
      </mesh>

      {/* Pooled paper confetti burst on enemy defeat (0 idle draw calls) */}
      <points ref={paperPointsRef} geometry={paperGeom} visible={false} frustumCulled={false}>
        <pointsMaterial color="#f5efe2" size={0.22} transparent opacity={0.92} sizeAttenuation />
      </points>
    </group>
  );
}

useGLTF.preload(PAPER_HANDS_URL, DRACO_URL);
