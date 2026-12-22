import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import { getCampaignMission, useCampaignStore } from './campaignStore';
import { useGameStore } from '../store';
import {
  getBrSurfaceHeight,
  getBrTerrainHeight,
  meshCellKey,
  registerZoneColliders,
  registerZoneMeshCells,
  resolveBrCollisions,
  type DynamicZoneCollider,
  type SolidMeshCell,
} from '../br/brMap';
import { audioManager } from '../audio/AudioManager';
import { TELEGRAPH_SPECS, type TelegraphKind } from '../scene/telegraphs';
import type { CampaignEnemySpawn } from './types';

const PAPER_HANDS_URL = '/models/paper-hands.glb';
const NIGHT_CRANE_URL = '/models/night-crane.glb';
const LADY_MINT_URL = '/models/lady-mint.glb';
const PEPE_URL = '/models/char-pepe.glb';
const DRACO_URL = 'https://www.gstatic.com/draco/v1/decoders/';
const EMPTY_BROKEN = new Set<string>();

type EnemyState =
  | 'hidden'
  | 'patrol'
  | 'idle'
  | 'chase'
  | 'telegraph'
  | 'attack'
  | 'recover'
  | 'hurt'
  | 'defeated';

interface RuntimeEnemy {
  def: CampaignEnemySpawn;
  state: EnemyState;
  homeX: number;
  homeZ: number;
  patrolPhase: number;
  alerted: boolean;
  alertCooldown: number;
  droppedFromRoof: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  timer: number;
  telegraphKind: TelegraphKind;
  hitFired: boolean;
  scene: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  activeClip: string;
}

/** Create a soft radial-gradient circular glow sprite texture (no hard white squares!). */
function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(255, 252, 240, 1.0)');
    grad.addColorStop(0.32, 'rgba(255, 232, 175, 0.72)');
    grad.addColorStop(0.7, 'rgba(255, 210, 130, 0.18)');
    grad.addColorStop(1.0, 'rgba(255, 200, 120, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** Create a dark weathered stone texture with radial edge shading and organic moss patches. */
function createMossyStoneTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Dark weathered slate base
    ctx.fillStyle = '#383c40';
    ctx.fillRect(0, 0, size, size);

    // Subtle stone grain & mottled variation
    for (let i = 0; i < 650; i++) {
      const x = (i * 73) % size;
      const y = (i * 137) % size;
      const r = 2 + (i % 7);
      const shade = 44 + ((i * 29) % 26);
      ctx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 4}, 0.28)`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle slab seam lines
    ctx.strokeStyle = 'rgba(18, 20, 24, 0.45)';
    ctx.lineWidth = 2;
    for (let y = 42; y < size; y += 52) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y + ((y % 3) - 1) * 4);
      ctx.stroke();
    }

    // Organic dark moss patches near edges and seams
    for (let i = 0; i < 28; i++) {
      const ang = (i / 28) * Math.PI * 2;
      const rad = 76 + ((i * 31) % 44);
      const mx = size / 2 + Math.cos(ang) * rad;
      const my = size / 2 + Math.sin(ang) * rad;
      const mr = 8 + (i % 14);
      const grad = ctx.createRadialGradient(mx, my, 1, mx, my, mr);
      grad.addColorStop(0, 'rgba(46, 72, 42, 0.72)');
      grad.addColorStop(0.65, 'rgba(38, 58, 36, 0.40)');
      grad.addColorStop(1, 'rgba(38, 58, 36, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Radial edge shading (darkens outer rim for crisp stone depth)
    const edge = ctx.createRadialGradient(size / 2, size / 2, size * 0.24, size / 2, size / 2, size * 0.52);
    edge.addColorStop(0, 'rgba(0, 0, 0, 0)');
    edge.addColorStop(0.75, 'rgba(10, 12, 15, 0.25)');
    edge.addColorStop(1, 'rgba(8, 10, 13, 0.65)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Instanced bamboo groves + open-rafter temple + paper lanterns + soft fireflies/incense for M3. */
function M3TempleAndGrove({
  shrinePos,
  playerIsPepe,
}: {
  shrinePos: { x: number; z: number; yaw: number };
  playerIsPepe: boolean;
}) {
  const pepeGltf = useGLTF(PEPE_URL, DRACO_URL);
  const bambooRef = useRef<THREE.InstancedMesh>(null);
  const lanternBodyRef = useRef<THREE.InstancedMesh>(null);
  const lanternCapRef = useRef<THREE.InstancedMesh>(null);
  const lanternPoleRef = useRef<THREE.InstancedMesh>(null);
  const roofRef = useRef<THREE.Group>(null);
  const fireflyRef = useRef<THREE.Points>(null);
  const incenseRef = useRef<THREE.Points>(null);

  const sy = getBrSurfaceHeight(shrinePos.x, shrinePos.z, 0, false);
  const softGlowTex = useMemo(() => createSoftGlowTexture(), []);
  const mossyStoneTex = useMemo(() => createMossyStoneTexture(), []);

  // Clone Pepe model with meditate_sit + select_pose/idle animations + blink morph target
  // If the player is playing as Pepe, tint the shrine keeper's cloak midnight-indigo so the twin reads clearly!
  const pepeBuild = useMemo(() => {
    const clone = SkeletonUtils.clone(pepeGltf.scene);
    clone.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
        if (playerIsPepe && m.name.toLowerCase().includes('outfit') && m.material && !Array.isArray(m.material)) {
          const mat = (m.material as THREE.MeshStandardMaterial).clone();
          mat.color.multiply(new THREE.Color('#5a6fa8'));
          m.material = mat;
        }
      }
    });
    const mixer = new THREE.AnimationMixer(clone);
    const sitClip =
      pepeGltf.animations.find((c) => c.name === 'meditate_sit') ??
      pepeGltf.animations.find((c) => c.name === 'idle');
    const standClip =
      pepeGltf.animations.find((c) => c.name === 'select_pose') ??
      pepeGltf.animations.find((c) => c.name === 'idle');
    const sitAct = sitClip ? mixer.clipAction(sitClip) : null;
    const standAct = standClip ? mixer.clipAction(standClip) : null;
    if (sitAct) {
      sitAct.setLoop(THREE.LoopRepeat, Infinity);
      sitAct.reset().play();
    }
    const blinkMeshes: Array<{ mesh: THREE.Mesh; idx: number }> = [];
    clone.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.morphTargetDictionary && m.morphTargetInfluences) {
        const idx = m.morphTargetDictionary['blink'];
        if (typeof idx === 'number') blinkMeshes.push({ mesh: m, idx });
      }
    });
    return { clone, mixer, sitAct, standAct, blinkMeshes };
  }, [pepeGltf.scene, pepeGltf.animations, playerIsPepe]);

  const pepeStoodRef = useRef(false);

  // Instanced bamboo stalks along the 350m route + dense temple backdrop + 3 tall bamboo hiding clusters
  const bambooTransforms = useMemo(() => {
    const list: Array<{ x: number; y: number; z: number; h: number; r: number }> = [];
    const hideCenters = [
      [-88, 24],
      [-110, 18],
      [-96, 6],
    ];
    hideCenters.forEach(([cx, cz], ci) => {
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2 + ci;
        const rad = 1.2 + ((i * 37) % 10) * 0.36;
        const x = cx + Math.cos(ang) * rad;
        const z = cz + Math.sin(ang) * rad;
        list.push({ x, y: getBrSurfaceHeight(x, z, 0, false), z, h: 6.5 + (i % 4), r: 0.14 });
      }
    });
    // Two dense staggered rings of dark bamboo framing behind and beside the hidden temple
    for (let i = 0; i < 60; i++) {
      const ring = i < 30 ? 0 : 1;
      const idxInRing = i % 30;
      const ang = -Math.PI * 0.88 + (idxInRing / 29) * Math.PI * 1.76 + shrinePos.yaw + ring * 0.06;
      const rad = (ring === 0 ? 8.8 : 12.2) + (i % 4) * 1.3;
      const x = shrinePos.x - Math.sin(ang) * rad;
      const z = shrinePos.z - Math.cos(ang) * rad;
      list.push({ x, y: getBrSurfaceHeight(x, z, 0, false), z, h: (ring === 0 ? 9.5 : 12.5) + (i % 4) * 1.5, r: 0.19 });
    }
    const corridorPts = [
      [-42, 118], [-58, 108], [-74, 96], [-96, 82], [-78, 72],
      [-104, 58], [-82, 48], [-112, 34], [-86, 12], [-110, -4],
      [-92, -18], [-112, -30], [-102, -44],
    ];
    corridorPts.forEach(([cx, cz], pi) => {
      for (let j = 0; j < 6; j++) {
        const x = cx + Math.cos(j * 1.1 + pi) * (2.8 + (j % 3) * 1.4);
        const z = cz + Math.sin(j * 1.3 + pi) * (2.8 + (j % 2) * 1.5);
        list.push({ x, y: getBrSurfaceHeight(x, z, 0, false), z, h: 7.5 + (j % 4) * 1.2, r: 0.16 });
      }
    });
    return list;
  }, [shrinePos.x, shrinePos.z, shrinePos.yaw]);

  // Instanced hanging paper lanterns along Section 4 Stone Steps & Courtyard edges (3 draw calls total)
  const lanternSpecs = useMemo(() => {
    const pts: Array<{ x: number; groundY: number; z: number; hangY: number }> = [];
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const lx = THREE.MathUtils.lerp(-102, shrinePos.x + 5, t);
      const lz = THREE.MathUtils.lerp(-12, shrinePos.z + 9, t);
      const side = i % 2 === 0 ? 3.4 : -3.4;
      const gx = lx + side;
      const gy = getBrSurfaceHeight(gx, lz, 0, false);
      pts.push({ x: gx, groundY: gy, z: lz, hangY: gy + 2.15 });
    }
    // 4 courtyard flanking lanterns (rotated with shrinePos.yaw)
    const cosY = Math.cos(shrinePos.yaw);
    const sinY = Math.sin(shrinePos.yaw);
    const localPts: Array<[number, number]> = [[-3.6, 3.6], [3.6, 3.6], [-3.8, -0.4], [3.8, -0.4]];
    localPts.forEach(([lx, lz]) => {
      const wx = shrinePos.x + lx * cosY + lz * sinY;
      const wz = shrinePos.z - lx * sinY + lz * cosY;
      pts.push({ x: wx, groundY: sy, z: wz, hangY: sy + 2.25 });
    });
    return pts;
  }, [shrinePos.x, shrinePos.z, shrinePos.yaw, sy]);

  // Soft fireflies kept around outer courtyard & bamboo (radius 3.8..8.5 m — never in camera near plane!)
  const fireflyGeo = useMemo(() => {
    const count = 42;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 * 2.5;
      const rad = 3.8 + ((i * 29) % 10) * 0.48;
      pos[i * 3] = shrinePos.x + Math.cos(ang) * rad;
      pos[i * 3 + 1] = sy + 0.9 + ((i * 23) % 10) * 0.28;
      pos[i * 3 + 2] = shrinePos.z + Math.sin(ang) * rad;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, [shrinePos.x, shrinePos.z, sy]);

  // Rising incense smoke wisps right in front of Pepe on the dais
  const incenseGeo = useMemo(() => {
    const count = 18;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const frac = i / count;
      pos[i * 3] = Math.sin(frac * 6.2) * 0.16;
      pos[i * 3 + 1] = frac * 2.1;
      pos[i * 3 + 2] = Math.cos(frac * 5.1) * 0.14;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (bambooRef.current) {
      bambooTransforms.forEach((b, i) => {
        dummy.position.set(b.x, b.y + b.h * 0.5, b.z);
        dummy.scale.set(b.r, b.h, b.r);
        dummy.rotation.set(0, (i * 0.7) % Math.PI, 0);
        dummy.updateMatrix();
        bambooRef.current!.setMatrixAt(i, dummy.matrix);
      });
      bambooRef.current.instanceMatrix.needsUpdate = true;
    }
    if (lanternPoleRef.current && lanternBodyRef.current && lanternCapRef.current) {
      lanternSpecs.forEach((l, i) => {
        // Wooden pole
        dummy.position.set(l.x, l.groundY + 1.25, l.z);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        lanternPoleRef.current!.setMatrixAt(i, dummy.matrix);
        // Hexagonal glowing paper lantern body
        dummy.position.set(l.x, l.hangY, l.z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lanternBodyRef.current!.setMatrixAt(i, dummy.matrix);
        // Dark wood top cap
        dummy.position.set(l.x, l.hangY + 0.30, l.z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lanternCapRef.current!.setMatrixAt(i, dummy.matrix);
      });
      lanternPoleRef.current.instanceMatrix.needsUpdate = true;
      lanternBodyRef.current.instanceMatrix.needsUpdate = true;
      lanternCapRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [bambooTransforms, lanternSpecs]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    pepeBuild.mixer.update(dt);

    const camp = useCampaignStore.getState();
    const inPepeCin = camp.phase === 'cinematic' && camp.cinematic?.kind === 'pepe_shrine';
    const cinLineIdx = camp.cinematic?.index ?? 0;
    const cinElapsed = camp.cinematic ? (Date.now() - camp.cinematic.startedAt) / 1000 : 0;

    // Hide the open-rafter canopy if the camera moves close inside the dais so nothing ever blocks the frame
    if (roofRef.current) {
      const camD = Math.hypot(
        state.camera.position.x - shrinePos.x,
        state.camera.position.z - shrinePos.z
      );
      roofRef.current.visible = camD > 4.2;
    }

    // Eyes closed while meditating, open smoothly on his first line (after 2.5 s or tap)!
    const eyesOpen = (inPepeCin && (cinElapsed > 2.5 || cinLineIdx >= 1)) || camp.phase === 'outro';
    const targetBlink = eyesOpen ? 0.0 : 1.0;
    for (const bm of pepeBuild.blinkMeshes) {
      if (bm.mesh.morphTargetInfluences) {
        bm.mesh.morphTargetInfluences[bm.idx] = THREE.MathUtils.lerp(
          bm.mesh.morphTargetInfluences[bm.idx] ?? 0,
          targetBlink,
          Math.min(1, dt * 3.5)
        );
      }
    }

    // Seated in meditate_sit until his FINAL line (index >= 2), when he stands to join as an ally!
    if ((inPepeCin && cinLineIdx >= 2) || camp.phase === 'outro') {
      if (!pepeStoodRef.current && pepeBuild.standAct) {
        pepeStoodRef.current = true;
        pepeBuild.standAct.reset().fadeIn(0.45).play();
        pepeBuild.sitAct?.fadeOut(0.45);
      }
    } else if (pepeStoodRef.current && pepeBuild.sitAct) {
      pepeStoodRef.current = false;
      pepeBuild.sitAct.reset().fadeIn(0.3).play();
      pepeBuild.standAct?.fadeOut(0.3);
    }

    const t = state.clock.elapsedTime;
    if (fireflyRef.current) {
      fireflyRef.current.position.y = Math.sin(t * 1.1) * 0.22;
    }
    if (incenseRef.current) {
      const posAttr = incenseRef.current.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        let y = posAttr.getY(i) + dt * 0.32;
        if (y > 2.2) y -= 2.2;
        posAttr.setXYZ(i, Math.sin(t * 1.4 + i) * (0.08 + y * 0.12), y, Math.cos(t * 1.1 + i) * (0.06 + y * 0.1));
      }
      posAttr.needsUpdate = true;
    }
  });

  // Broken rope bridge in Section 2 at (-88, 63)
  const bridgeY = getBrSurfaceHeight(-88, 63, 0, false) + 0.55;

  return (
    <group name="M3SacredTempleAndGrove">
      {/* Instanced Bamboo Groves & Dark Temple Backdrop (1 draw call) */}
      <instancedMesh ref={bambooRef} args={[undefined, undefined, bambooTransforms.length]} castShadow>
        <cylinderGeometry args={[0.85, 1.0, 1.0, 6]} />
        <meshStandardMaterial color="#243e27" roughness={0.88} />
      </instancedMesh>

      {/* Instanced Hanging Paper Lanterns: poles + hexagonal glowing bodies + dark wood caps (3 draw calls) */}
      <instancedMesh ref={lanternPoleRef} args={[undefined, undefined, lanternSpecs.length]}>
        <cylinderGeometry args={[0.045, 0.055, 2.5, 6]} />
        <meshStandardMaterial color="#3c2b1e" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={lanternBodyRef} args={[undefined, undefined, lanternSpecs.length]}>
        <cylinderGeometry args={[0.24, 0.22, 0.52, 6]} />
        <meshStandardMaterial color="#ffe09e" emissive="#e89a32" emissiveIntensity={1.35} roughness={0.55} />
      </instancedMesh>
      <instancedMesh ref={lanternCapRef} args={[undefined, undefined, lanternSpecs.length]}>
        <cylinderGeometry args={[0.14, 0.26, 0.10, 6]} />
        <meshStandardMaterial color="#2a1d14" roughness={0.85} />
      </instancedMesh>

      {/* Section 2 Broken Rope Bridge deck prop */}
      <group position={[-88, bridgeY, 63]} rotation={[0, 0.18, 0]}>
        <mesh receiveShadow>
          <boxGeometry args={[3.4, 0.22, 13.5]} />
          <meshStandardMaterial color="#5c422c" roughness={0.92} />
        </mesh>
      </group>

      {/* Section 4 Stone Steps leading up to Pepe's Temple */}
      {[0, 1, 2, 3, 4, 5, 6].map((idx) => {
        const t = idx / 6;
        const sx = THREE.MathUtils.lerp(-102, shrinePos.x + 3, t);
        const sz = THREE.MathUtils.lerp(-14, shrinePos.z + 10, t);
        const stepY = getBrSurfaceHeight(sx, sz, 0, false) + 0.08;
        return (
          <mesh key={idx} position={[sx, stepY, sz]} rotation={[0, -0.32, 0]} receiveShadow>
            <boxGeometry args={[4.4, 0.26, 2.2]} />
            <meshStandardMaterial color="#727578" roughness={0.92} />
          </mesh>
        );
      })}

      {/* SACRED BAMBOO TEMPLE SET PIECE at Pepe's Shrine */}
      <group position={[shrinePos.x, sy, shrinePos.z]} rotation={[0, shrinePos.yaw, 0]}>
        {/* Dark Weathered Stone Courtyard with Moss Patches & Edge Shading */}
        <mesh position={[0, 0.08, 0.6]} receiveShadow>
          <cylinderGeometry args={[8.4, 8.8, 0.22, 20]} />
          <meshStandardMaterial map={mossyStoneTex} color="#767c7a" roughness={0.94} />
        </mesh>
        {[4.8, 3.2, 1.6].map((zOff, i) => (
          <mesh key={i} position={[0, 0.20, zOff]} receiveShadow>
            <boxGeometry args={[2.8, 0.08, 1.1]} />
            <meshStandardMaterial map={mossyStoneTex} color="#868c8a" roughness={0.92} />
          </mesh>
        ))}

        {/* Raised Stone Dais (two tiers, darker mossy stone with edge bevels) */}
        <mesh position={[0, 0.34, -1.2]} receiveShadow>
          <cylinderGeometry args={[3.1, 3.4, 0.38, 12]} />
          <meshStandardMaterial map={mossyStoneTex} color="#6c7270" roughness={0.93} />
        </mesh>
        <mesh position={[0, 0.58, -1.2]} receiveShadow>
          <cylinderGeometry args={[2.2, 2.5, 0.24, 12]} />
          <meshStandardMaterial map={mossyStoneTex} color="#7c8280" roughness={0.91} />
        </mesh>

        {/* Curved Fog Wall & Mountain Silhouette behind the hidden temple (eliminates flat grey sky void!) */}
        <mesh position={[0, 5.2, -3.0]} rotation={[0, Math.PI, 0]}>
          <cylinderGeometry args={[15.5, 15.5, 12.0, 20, 1, true, -Math.PI * 0.42, Math.PI * 0.84]} />
          <meshBasicMaterial color="#4e5d64" transparent opacity={0.34} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
        <group position={[0, -0.8, -21]}>
          <mesh position={[-11, 7.5, 1]} rotation={[0, 0.4, 0]}>
            <coneGeometry args={[12.5, 17, 5]} />
            <meshBasicMaterial color="#1a222a" />
          </mesh>
          <mesh position={[0.5, 9.8, -2]} rotation={[0, 0.15, 0]}>
            <coneGeometry args={[15.0, 21, 5]} />
            <meshBasicMaterial color="#151c24" />
          </mesh>
          <mesh position={[12.5, 6.8, 1.5]} rotation={[0, -0.35, 0]}>
            <coneGeometry args={[11.8, 15.5, 5]} />
            <meshBasicMaterial color="#1c252d" />
          </mesh>
        </group>

        {/* Vermilion Red Torii Gate at Courtyard Entrance */}
        <group position={[0, 0, 6.2]}>
          <mesh position={[-2.2, 2.3, 0]} castShadow>
            <cylinderGeometry args={[0.19, 0.23, 4.6, 8]} />
            <meshStandardMaterial color="#b22822" roughness={0.76} />
          </mesh>
          <mesh position={[2.2, 2.3, 0]} castShadow>
            <cylinderGeometry args={[0.19, 0.23, 4.6, 8]} />
            <meshStandardMaterial color="#b22822" roughness={0.76} />
          </mesh>
          <mesh position={[0, 4.55, 0]} castShadow>
            <boxGeometry args={[6.0, 0.34, 0.44]} />
            <meshStandardMaterial color="#9e1f1a" roughness={0.74} />
          </mesh>
          <mesh position={[0, 3.72, 0]}>
            <boxGeometry args={[4.8, 0.22, 0.28]} />
            <meshStandardMaterial color="#b22822" roughness={0.76} />
          </mesh>
        </group>

        {/* Open Timber Rafter Canopy (lighter, open rafters — NEVER a solid black slab!) */}
        <group ref={roofRef} position={[0, 0, -1.4]}>
          {[[-2.8, -2.0], [2.8, -2.0], [-2.8, 1.8], [2.8, 1.8]].map(([px, pz], idx) => (
            <mesh key={idx} position={[px, 2.35, pz]} castShadow>
              <cylinderGeometry args={[0.11, 0.13, 4.7, 6]} />
              <meshStandardMaterial color="#4a3424" roughness={0.88} />
            </mesh>
          ))}
          {/* Open crossbeams & wooden rafters */}
          <mesh position={[0, 4.65, -2.0]}>
            <boxGeometry args={[6.2, 0.18, 0.22]} />
            <meshStandardMaterial color="#5c402c" roughness={0.86} />
          </mesh>
          <mesh position={[0, 4.65, 1.8]}>
            <boxGeometry args={[6.2, 0.18, 0.22]} />
            <meshStandardMaterial color="#5c402c" roughness={0.86} />
          </mesh>
          {[-2.2, -1.1, 0, 1.1, 2.2].map((rx, idx) => (
            <mesh key={idx} position={[rx, 4.82, -0.1]}>
              <boxGeometry args={[0.14, 0.14, 4.4]} />
              <meshStandardMaterial color="#6b4b34" roughness={0.85} />
            </mesh>
          ))}
        </group>

        {/* Hanging Hexagonal Paper Lantern on a Pole beside Pepe on the Dais */}
        <group position={[1.38, 0.70, -0.85]}>
          <mesh position={[0.22, 0.85, 0]}>
            <cylinderGeometry args={[0.04, 0.045, 1.75, 6]} />
            <meshStandardMaterial color="#3c2b1e" roughness={0.9} />
          </mesh>
          <mesh position={[0.06, 1.68, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.03, 0.03, 0.42, 6]} />
            <meshStandardMaterial color="#3c2b1e" roughness={0.9} />
          </mesh>
          {/* Hexagonal Paper Lantern Body + Dark Wood Caps + Crimson Tassel */}
          <mesh position={[-0.10, 1.30, 0]}>
            <cylinderGeometry args={[0.20, 0.18, 0.46, 6]} />
            <meshStandardMaterial color="#ffe4a4" emissive="#f0a034" emissiveIntensity={1.6} roughness={0.5} />
          </mesh>
          <mesh position={[-0.10, 1.56, 0]}>
            <cylinderGeometry args={[0.11, 0.21, 0.09, 6]} />
            <meshStandardMaterial color="#2a1d14" roughness={0.85} />
          </mesh>
          <mesh position={[-0.10, 1.04, 0]}>
            <cylinderGeometry args={[0.19, 0.10, 0.08, 6]} />
            <meshStandardMaterial color="#2a1d14" roughness={0.85} />
          </mesh>
          <mesh position={[-0.10, 0.88, 0]}>
            <cylinderGeometry args={[0.03, 0.015, 0.22, 5]} />
            <meshStandardMaterial color="#a82420" roughness={0.85} />
          </mesh>
          <pointLight position={[-0.10, 1.30, 0]} color="#ffd282" intensity={7} distance={11} />
        </group>

        {/* Smaller Bronze Incense Burner placed to the LEFT side of the dais so Pepe's crossed legs are 100% visible */}
        <group position={[-1.25, 0.70, -0.78]}>
          <mesh position={[0, 0.07, 0]}>
            <cylinderGeometry args={[0.11, 0.085, 0.14, 8]} />
            <meshStandardMaterial color="#4a3f32" metalness={0.5} roughness={0.55} />
          </mesh>
          <points ref={incenseRef} geometry={incenseGeo} position={[0, 0.18, 0]}>
            <pointsMaterial
              map={softGlowTex}
              color="#d8e0e6"
              size={0.30}
              transparent
              opacity={0.36}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              sizeAttenuation
            />
          </points>
        </group>

        {/* Soft Golden Light Shafts descending through the bamboo onto the dais */}
        {[-1.8, 0.2, 2.0].map((lx, i) => (
          <mesh key={i} position={[lx, 3.2, -1.0 + i * 0.4]} rotation={[0.16, 0, -0.22]}>
            <coneGeometry args={[1.65, 6.4, 12, 1, true]} />
            <meshBasicMaterial
              color="#ffe2a8"
              transparent
              opacity={0.075}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}

        {/* Low Courtyard Mist Disc */}
        <mesh position={[0, 0.24, 1.2]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[7.6, 20]} />
          <meshBasicMaterial color="#cdd6dc" transparent opacity={0.14} depthWrite={false} />
        </mesh>

        {/* PEPE IN PERSON (real char-pepe.glb) centered on the dais, seated in meditate_sit */}
        <group position={[0, 0.70, -1.2]} scale={[1.22, 1.22, 1.22]}>
          <primitive object={pepeBuild.clone} />
        </group>
      </group>

      {/* Soft Round Additive Fireflies around Courtyard & Bamboo (no hard white squares!) */}
      <points ref={fireflyRef} geometry={fireflyGeo}>
        <pointsMaterial
          map={softGlowTex}
          color="#ffe296"
          size={0.26}
          transparent
          opacity={0.88}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          sizeAttenuation
        />
      </points>
    </group>
  );
}

/** M5 Waterfall Dam & Cliff Switchback Set Piece:
 *  - Towering flanking dark cliff walls visible immediately from spawn (-56, -38)
 *  - Above-ground stepped wet-stone waterfall channel surging with water as gates open
 *  - Massive Dam Wall with stone parapets, dawn fill light, braziers & rope bridges at Section 3
 *  - 3 real 3D spoked iron valve wheels (rim, 6 spokes, hub) on mossy stone pedestals lit by lanterns
 */
function M5WaterfallDamSetPiece({
  gates,
  openedIds,
}: {
  gates: Array<{ id: string; x: number; z: number }>;
  openedIds: string[];
}) {
  const wheelRefs = useRef<Array<THREE.Group | null>>([]);
  const waterRefs = useRef<Array<THREE.Mesh | null>>([]);
  const mistRef = useRef<THREE.Points>(null);
  const softGlowTex = useMemo(() => createSoftGlowTexture(), []);
  const cliffTex = useMemo(() => createMossyStoneTexture(), []);

  const openCount = openedIds.length;

  const mistGeo = useMemo(() => {
    const count = 36;
    const pos = new Float32Array(count * 3);
    const poolY = getBrSurfaceHeight(-68, -52, 0, false);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 * 2;
      const r = 1.6 + ((i * 23) % 10) * 0.72;
      pos[i * 3] = -68 + Math.cos(a) * r;
      pos[i * 3 + 1] = poolY + 0.9 + ((i * 17) % 10) * 0.35;
      pos[i * 3 + 2] = -52 + Math.sin(a) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    gates.forEach((g, idx) => {
      const w = wheelRefs.current[idx];
      if (!w) return;
      const isOpen = openedIds.includes(g.id);
      w.rotation.z += dt * (isOpen ? 3.2 : 0.45);
    });
    waterRefs.current.forEach((wm) => {
      if (!wm) return;
      const mat = wm.material as THREE.MeshStandardMaterial;
      mat.opacity = openCount === 0 ? 0.20 : 0.44 + openCount * 0.16;
      mat.emissiveIntensity = openCount === 0 ? 0.12 : 0.42 + openCount * 0.24;
    });
    if (mistRef.current) {
      mistRef.current.position.y = Math.sin(state.clock.elapsedTime * 1.2) * 0.32;
    }
  });

  const damY = getBrTerrainHeight(-106, -94);

  // Flanking canyon cliff walls starting right in front of spawn (-56, -38) all the way up to the Dam Crest!
  const cliffWalls = useMemo<Array<[number, number, number, number, number]>>(
    () => [
      [-58, -55, 8, 12, 8],
      [-70, -42, 8, 12, 8],
      [-68, -68, 10, 16, 10],
      [-84, -54, 10, 16, 10],
      [-82, -84, 12, 21, 12],
      [-100, -68, 12, 20, 12],
      [-96, -104, 13, 25, 13],
      [-116, -86, 13, 24, 13],
    ],
    []
  );

  // Stepped wet-stone waterfall cascade segments hugging the cliff slope (solid & walkable on top!)
  const cascadeSteps = useMemo<Array<[number, number, number, number]>>(
    () => [
      [-67, -51, 8.0, 12.0],
      [-77, -62, 7.6, 13.5],
      [-88, -74, 7.4, 14.5],
      [-98, -86, 7.2, 13.5],
    ],
    []
  );

  // Wooden climbing switchback scaffolds & hanging rope bridges up the cliff
  const scaffolds = useMemo<Array<[number, number, number]>>(
    () => [
      [-62, -45, 0.76],
      [-71, -56, 0.84],
      [-80, -67, 0.68],
      [-89, -78, 0.80],
      [-98, -87, 0.78],
    ],
    []
  );

  // Register solid colliders & climbable spherical dome cells for M5 cliff boulders, dam wall, scaffolds, and gate pedestals
  useEffect(() => {
    const boxes: DynamicZoneCollider[] = [];
    const domeCells = new Map<number, SolidMeshCell>();
    for (const [cx, cz, w, h] of cliffWalls) {
      const gy = getBrTerrainHeight(cx, cz);
      const radius = w * 0.68;
      const centerY = gy + h * 0.44;
      const rInt = Math.ceil(radius);
      for (let ox = -rInt; ox <= rInt; ox++) {
        for (let oz = -rInt; oz <= rInt; oz++) {
          const gx = Math.floor(cx + ox);
          const gz = Math.floor(cz + oz);
          const dSq = (gx + 0.5 - cx) ** 2 + (gz + 0.5 - cz) ** 2;
          if (dSq > radius * radius) continue;
          const domeH = Math.sqrt(Math.max(0, radius * radius - dSq));
          const maxY = centerY + domeH;
          const minY = gy - 1.0;
          const k = meshCellKey(gx, gz);
          const prev = domeCells.get(k);
          if (!prev) domeCells.set(k, { minY, maxY });
          else {
            if (minY < prev.minY) prev.minY = minY;
            if (maxY > prev.maxY) prev.maxY = maxY;
          }
        }
      }
    }
    // Rasterize the 4 tilted waterfall cascade stone slabs so you walk ON TOP of them and NEVER clip into their sides!
    const cCos = Math.cos(0.78);
    const cSin = Math.sin(0.78);
    const tiltSin = Math.sin(0.10);
    for (const [sx, sz, w, len] of cascadeSteps) {
      const gy = getBrTerrainHeight(sx, sz);
      const halfW = w * 0.5;
      const halfL = len * 0.5;
      const boundR = Math.ceil(Math.hypot(halfW, halfL)) + 1;
      for (let ox = -boundR; ox <= boundR; ox++) {
        for (let oz = -boundR; oz <= boundR; oz++) {
          const gx = Math.floor(sx + ox);
          const gz = Math.floor(sz + oz);
          const dx = gx + 0.5 - sx;
          const dz = gz + 0.5 - sz;
          // Inverse Y-rotation by 0.78 rad into local slab space
          const lx = dx * cCos - dz * cSin;
          const lz = dx * cSin + dz * cCos;
          if (Math.abs(lx) > halfW + 0.35 || Math.abs(lz) > halfL + 0.35) continue;
          const terrY = getBrTerrainHeight(gx + 0.5, gz + 0.5);
          // Slab top surface (box height 0.9 -> top +0.45, plus water sheet +0.08, tilted by 0.10 rad)
          const topY = gy + 0.25 + 0.52 - lz * tiltSin;
          if (topY <= terrY + 0.08) continue;
          const k = meshCellKey(gx, gz);
          const prev = domeCells.get(k);
          if (!prev) domeCells.set(k, { minY: terrY - 1.0, maxY: topY });
          else {
            if (terrY - 1.0 < prev.minY) prev.minY = terrY - 1.0;
            if (topY > prev.maxY) prev.maxY = topY;
          }
        }
      }
    }
    // Rotated Dam Wall at (-106, -94), yaw 0.78 rad, length 28 m -> 6 overlapping AABB segments
    const cosY = Math.cos(0.78);
    const sinY = Math.sin(0.78);
    for (let s = -11.5; s <= 11.5; s += 4.6) {
      const wx = -106 + s * cosY;
      const wz = -94 - s * sinY;
      boxes.push({
        minX: wx - 2.6,
        maxX: wx + 2.6,
        minY: damY - 2.0,
        maxY: damY + 13.5,
        minZ: wz - 2.6,
        maxZ: wz + 2.6,
      });
    }
    // Walkable wooden climbing scaffolds
    for (const [sx, sz] of scaffolds) {
      const sy = getBrTerrainHeight(sx, sz);
      boxes.push({
        minX: sx - 2.4,
        maxX: sx + 2.4,
        minY: sy - 1.0,
        maxY: sy + 0.36,
        minZ: sz - 2.4,
        maxZ: sz + 2.4,
      });
    }
    // Solid mossy stone pedestals under the 3 floodgate wheels
    for (const g of gates) {
      const gy = getBrTerrainHeight(g.x, g.z);
      boxes.push({
        minX: g.x - 1.15,
        maxX: g.x + 1.15,
        minY: gy - 0.5,
        maxY: gy + 1.85,
        minZ: g.z - 1.15,
        maxZ: g.z + 1.15,
      });
    }
    registerZoneColliders('campaign_setpiece', boxes);
    registerZoneMeshCells('campaign_m5_cliffs', domeCells);
    return () => {
      registerZoneColliders('campaign_setpiece', []);
      registerZoneMeshCells('campaign_m5_cliffs', new Map());
    };
  }, [cascadeSteps, cliffWalls, damY, gates, scaffolds]);

  return (
    <group name="M5WaterfallDamSetPiece">
      {/* Dawn Atmospheric Fill Lights along the Waterfall Gorge & Dam Crest (Section 3 is bright & readable!) */}
      <pointLight position={[-76, getBrSurfaceHeight(-76, -62, 0, false) + 9, -62]} color="#ffdcb4" intensity={18} distance={42} />
      <pointLight position={[-100, damY + 10, -88]} color="#ffe4c4" intensity={26} distance={48} />

      {/* Towering Flanking Dark Wet Slate Cliff Walls (clearly visible from spawn!) */}
      {cliffWalls.map(([cx, cz, w, h], i) => {
        const gy = getBrTerrainHeight(cx, cz);
        return (
          <mesh key={i} position={[cx, gy + h * 0.44, cz]} rotation={[0, i * 0.52, 0]} receiveShadow>
            <dodecahedronGeometry args={[w * 0.68, 1]} />
            <meshStandardMaterial map={cliffTex} color="#454d54" roughness={0.92} />
          </mesh>
        );
      })}

      {/* Stepped Dried Waterfall Channel + Surging Water Sheets (hugs cliff slope, walkable on top!) */}
      {cascadeSteps.map(([sx, sz, w, len], i) => {
        const gy = getBrTerrainHeight(sx, sz);
        return (
          <group key={i} position={[sx, gy + 0.25, sz]} rotation={[0.10, 0.78, 0]}>
            <mesh receiveShadow>
              <boxGeometry args={[w, 0.9, len]} />
              <meshStandardMaterial map={cliffTex} color="#2b353c" roughness={0.58} />
            </mesh>
            <mesh
              ref={(el) => {
                waterRefs.current[i] = el;
              }}
              position={[0, 0.54, 0]}
            >
              <boxGeometry args={[w * 0.76, 0.14, len * 0.96]} />
              <meshStandardMaterial
                color="#a2eaf2"
                emissive="#4ec2d4"
                emissiveIntensity={0.28}
                transparent
                opacity={0.26}
                roughness={0.22}
              />
            </mesh>
          </group>
        );
      })}

      {/* HUGE DAM WALL WITH STONE PARAPETS, ROPE BRIDGE & DAWN BRAZIERS AT THE CREST (-106, -94) */}
      <group position={[-106, damY, -94]} rotation={[0, 0.78, 0]}>
        {/* Main weathered stone dam wall rising +15 m above the crest so it towers in view from spawn */}
        <mesh position={[0, 6.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[28, 14.5, 4.6]} />
          <meshStandardMaterial map={cliffTex} color="#5e656b" roughness={0.90} />
        </mesh>
        {/* Stone Parapets / Crenellations along the Dam Crest */}
        {[-11, -7, -3, 1, 5, 9, 12].map((px, i) => (
          <mesh key={i} position={[px, 14.1, 1.8]}>
            <boxGeometry args={[2.2, 1.4, 1.0]} />
            <meshStandardMaterial map={cliffTex} color="#747b82" roughness={0.88} />
          </mesh>
        ))}
        {/* Heavy Iron Dam Buttresses */}
        {[-9, 0, 9].map((bx, i) => (
          <mesh key={i} position={[bx, 6.5, 2.5]}>
            <boxGeometry args={[1.5, 14.0, 0.9]} />
            <meshStandardMaterial color="#3c424a" metalness={0.5} roughness={0.62} />
          </mesh>
        ))}
        {/* Warm Dawn Braziers lighting up Section 3 Dam Crest */}
        {[-8, 0, 8].map((bx, i) => (
          <group key={i} position={[bx, 13.8, 2.2]}>
            <mesh>
              <cylinderGeometry args={[0.45, 0.35, 0.65, 8]} />
              <meshStandardMaterial color="#36383e" metalness={0.5} roughness={0.6} />
            </mesh>
            <mesh position={[0, 0.65, 0]}>
              <coneGeometry args={[0.38, 0.85, 7]} />
              <meshStandardMaterial color="#ffca64" emissive="#f47c20" emissiveIntensity={1.9} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Wooden Rope Bridge spanning the upper sluice channel at Section 3 */}
      <group position={[-98, getBrSurfaceHeight(-98, -87, 0, false) + 0.45, -87]} rotation={[0, -0.78, 0]}>
        <mesh receiveShadow>
          <boxGeometry args={[3.4, 0.22, 11.5]} />
          <meshStandardMaterial color="#6e4e32" roughness={0.9} />
        </mesh>
        {[-1.55, 1.55].map((rx, i) => (
          <mesh key={i} position={[rx, 0.95, 0]}>
            <boxGeometry args={[0.10, 0.10, 11.5]} />
            <meshStandardMaterial color="#9c825c" roughness={0.92} />
          </mesh>
        ))}
      </group>

      {/* Wooden Climbing Scaffolds & Lantern Guide Posts along the Switchbacks */}
      {scaffolds.map(([sx, sz, rotY], i) => {
        const sy = getBrTerrainHeight(sx, sz);
        return (
          <group key={i} position={[sx, sy, sz]} rotation={[0, rotY, 0]}>
            <mesh position={[0, 0.22, 0]} receiveShadow>
              <boxGeometry args={[3.8, 0.24, 6.2]} />
              <meshStandardMaterial color="#684a30" roughness={0.92} />
            </mesh>
            <mesh position={[1.75, 1.5, 0]}>
              <cylinderGeometry args={[0.07, 0.08, 3.0, 6]} />
              <meshStandardMaterial color="#483220" roughness={0.9} />
            </mesh>
            <mesh position={[1.75, 2.7, 0]}>
              <cylinderGeometry args={[0.20, 0.18, 0.42, 6]} />
              <meshStandardMaterial color="#ffe096" emissive="#f0a236" emissiveIntensity={1.45} />
            </mesh>
          </group>
        );
      })}

      {/* 3 REAL IRON VALVE WHEELS (RIM, 6 SPOKES, HUB) ON MOSSY STONE PEDESTALS LIT BY LANTERNS */}
      {gates.map((g, idx) => {
        const gy = getBrTerrainHeight(g.x, g.z);
        const isOpen = openedIds.includes(g.id);
        return (
          <group key={g.id} position={[g.x, gy, g.z]} rotation={[0, 0.78, 0]}>
            {/* Two-tier weathered mossy stone sluice pedestal */}
            <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
              <boxGeometry args={[2.6, 0.7, 1.3]} />
              <meshStandardMaterial map={cliffTex} color="#686e74" roughness={0.9} />
            </mesh>
            <mesh position={[0, 1.25, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.9, 1.2, 0.95]} />
              <meshStandardMaterial map={cliffTex} color="#767c82" roughness={0.88} />
            </mesh>
            {/* Iron axle housing connecting wheel to pedestal */}
            <mesh position={[0, 1.38, 0.52]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.18, 0.22, 0.36, 10]} />
              <meshStandardMaterial color="#484e56" metalness={0.65} roughness={0.45} />
            </mesh>

            {/* Real 3D Spoked Iron Valve Wheel (rim + 6 spokes + bolted hub) */}
            <group
              ref={(el) => {
                wheelRefs.current[idx] = el;
              }}
              position={[0, 1.38, 0.72]}
            >
              <mesh>
                <torusGeometry args={[0.72, 0.085, 10, 20]} />
                <meshStandardMaterial
                  color={isOpen ? '#5adbc7' : '#8e98a4'}
                  emissive={isOpen ? '#2ca898' : '#7a2c1e'}
                  emissiveIntensity={isOpen ? 0.75 : 0.25}
                  metalness={0.72}
                  roughness={0.38}
                />
              </mesh>
              {[0, 1, 2].map((s) => (
                <mesh key={s} rotation={[0, 0, (s * Math.PI) / 3]}>
                  <cylinderGeometry args={[0.042, 0.042, 1.38, 6]} />
                  <meshStandardMaterial color="#6e7680" metalness={0.72} roughness={0.42} />
                </mesh>
              ))}
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.16, 0.16, 0.14, 10]} />
                <meshStandardMaterial color="#b48a46" metalness={0.7} roughness={0.35} />
              </mesh>
            </group>

            {/* Attached Warm Lantern Post lighting up the valve wheel clearly */}
            <mesh position={[1.25, 1.35, 0.25]}>
              <cylinderGeometry args={[0.045, 0.055, 2.7, 6]} />
              <meshStandardMaterial color="#3c2a1c" roughness={0.9} />
            </mesh>
            <mesh position={[1.25, 2.55, 0.25]}>
              <cylinderGeometry args={[0.20, 0.18, 0.42, 6]} />
              <meshStandardMaterial
                color={isOpen ? '#8ef5e4' : '#ffe29c'}
                emissive={isOpen ? '#38c8b4' : '#f2a434'}
                emissiveIntensity={1.6}
              />
            </mesh>
            <pointLight
              position={[1.1, 2.4, 0.8]}
              color={isOpen ? '#7ef0dc' : '#ffd284'}
              intensity={10}
              distance={14}
            />
          </group>
        );
      })}

      {/* Plunge Pool Mist Sprites */}
      <points ref={mistRef} geometry={mistGeo}>
        <pointsMaterial
          map={softGlowTex}
          color="#d8eef2"
          size={1.25}
          transparent
          opacity={openCount === 0 ? 0.24 : 0.44}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          sizeAttenuation
        />
      </points>
    </group>
  );
}

/** M6 Mill Ruins Set Piece: timber mill with rotating waterwheel, stacked flour sacks, and burning torches! */
function M6MillRuinsSetPiece() {
  const wheelRef = useRef<THREE.Group>(null);
  const my = getBrTerrainHeight(96, -8);

  useEffect(() => {
    registerZoneColliders('campaign_setpiece', [
      {
        minX: 96 - 3.3,
        maxX: 96 + 3.3,
        minY: my - 1.0,
        maxY: my + 5.2,
        minZ: -10 - 2.7,
        maxZ: -10 + 2.7,
      },
    ]);
    return () => registerZoneColliders('campaign_setpiece', []);
  }, [my]);

  useFrame((_, rawDelta) => {
    if (wheelRef.current) {
      wheelRef.current.rotation.z -= Math.min(rawDelta, 0.05) * 0.75;
    }
  });

  const torches: Array<[number, number]> = [
    [86, -2], [90, -16], [104, -18], [106, 2], [92, 6], [98, -2],
  ];
  const sackClusters: Array<[number, number]> = [
    [91, -7], [93, -12], [101, -5], [99, -14],
  ];

  return (
    <group name="M6MillRuinsSetPiece">
      {/* Main Timber Mill Wheelhouse & Spinning Wooden Waterwheel */}
      <group position={[96, my, -10]}>
        <mesh position={[0, 2.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[6.4, 4.4, 5.2]} />
          <meshStandardMaterial color="#4a3828" roughness={0.92} />
        </mesh>
        <mesh position={[0, 5.2, 0]}>
          <coneGeometry args={[5.2, 2.2, 4]} />
          <meshStandardMaterial color="#2c241e" roughness={0.94} />
        </mesh>
        {/* Rotating Wooden Waterwheel mounted on the mill wall */}
        <group ref={wheelRef} position={[-3.45, 1.9, 0]} rotation={[0, Math.PI / 2, 0]}>
          <mesh>
            <torusGeometry args={[1.85, 0.16, 8, 18]} />
            <meshStandardMaterial color="#6a492e" roughness={0.88} />
          </mesh>
          {[0, 1, 2, 3].map((i) => (
            <mesh key={i} rotation={[0, 0, (i * Math.PI) / 4]}>
              <boxGeometry args={[3.6, 0.14, 0.24]} />
              <meshStandardMaterial color="#583c24" roughness={0.9} />
            </mesh>
          ))}
        </group>
      </group>

      {/* Stacked Cream-Canvas Flour Sacks & Grain Bales */}
      {sackClusters.map(([sx, sz], i) => {
        const sy = getBrSurfaceHeight(sx, sz, 0, false);
        return (
          <group key={i} position={[sx, sy, sz]}>
            <mesh position={[0, 0.36, 0]} scale={[1.0, 0.72, 0.82]} castShadow>
              <sphereGeometry args={[0.52, 8, 6]} />
              <meshStandardMaterial color="#cbbda0" roughness={0.95} />
            </mesh>
            <mesh position={[0.68, 0.34, 0.2]} scale={[0.92, 0.68, 0.80]} castShadow>
              <sphereGeometry args={[0.48, 8, 6]} />
              <meshStandardMaterial color="#bfb092" roughness={0.95} />
            </mesh>
            <mesh position={[0.32, 0.82, 0.08]} scale={[0.88, 0.62, 0.78]} castShadow>
              <sphereGeometry args={[0.44, 8, 6]} />
              <meshStandardMaterial color="#d4c6aa" roughness={0.95} />
            </mesh>
          </group>
        );
      })}

      {/* 6 Burning Mill Yard Torches */}
      {torches.map(([tx, tz], i) => {
        const ty = getBrSurfaceHeight(tx, tz, 0, false);
        return (
          <group key={i} position={[tx, ty, tz]}>
            <mesh position={[0, 1.15, 0]}>
              <cylinderGeometry args={[0.06, 0.08, 2.3, 6]} />
              <meshStandardMaterial color="#3c2a1c" roughness={0.9} />
            </mesh>
            <mesh position={[0, 2.45, 0]}>
              <coneGeometry args={[0.20, 0.52, 7]} />
              <meshStandardMaterial color="#ffbe55" emissive="#f06818" emissiveIntensity={1.8} />
            </mesh>
            {i < 2 && <pointLight position={[0, 2.7, 0]} color="#ff9d42" intensity={8} distance={14} />}
          </group>
        );
      })}
    </group>
  );
}

/** M7 Bridge & Auditor Set Piece: cold mist along the long bridge, lantern posts, and Mr. Soggy escort companion! */
function M7BridgeAuditorSetPiece() {
  const soggyRef = useRef<THREE.Group>(null);
  const soggyPos = useRef(new THREE.Vector3(78, getBrSurfaceHeight(78, -6, 12, false), -6));

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const gs = useGameStore.getState();
    // Follow cleanly 2.4 m behind the player across The Bridge
    const targetX = gs.playerX - Math.sin(gs.playerYaw) * 2.4;
    const targetZ = gs.playerZ - Math.cos(gs.playerYaw) * 2.4;
    soggyPos.current.x = THREE.MathUtils.lerp(soggyPos.current.x, targetX, Math.min(1, dt * 3.5));
    soggyPos.current.z = THREE.MathUtils.lerp(soggyPos.current.z, targetZ, Math.min(1, dt * 3.5));
    soggyPos.current.y = getBrSurfaceHeight(soggyPos.current.x, soggyPos.current.z, soggyPos.current.y + 1.0, false);
    if (soggyRef.current) {
      soggyRef.current.position.copy(soggyPos.current);
      soggyRef.current.rotation.y = gs.playerYaw;
    }
  });

  return (
    <group name="M7BridgeAuditorSetPiece">
      {/* Cold Bridge Lantern Posts framing the long Auditor span */}
      {[36, 44, 52, 60].map((bx, i) => {
        const by = getBrSurfaceHeight(bx, -8.2, 12, false);
        return (
          <group key={i} position={[bx, by, i % 2 === 0 ? -8.4 : -3.6]}>
            <mesh position={[0, 1.3, 0]}>
              <cylinderGeometry args={[0.05, 0.06, 2.6, 6]} />
              <meshStandardMaterial color="#2a2d34" roughness={0.9} />
            </mesh>
            <mesh position={[0, 2.65, 0]}>
              <cylinderGeometry args={[0.18, 0.16, 0.36, 6]} />
              <meshStandardMaterial color="#a8d8f0" emissive="#4a9ac8" emissiveIntensity={1.4} />
            </mesh>
          </group>
        );
      })}
      {/* Cold ethereal light hovering over the bridge center */}
      <pointLight position={[46, 7.5, -6]} color="#8ab8e8" intensity={12} distance={26} />

      {/* Mr. Soggy Escort Companion */}
      <group ref={soggyRef}>
        <mesh position={[0, 0.58, 0]} castShadow>
          <capsuleGeometry args={[0.24, 0.56, 6, 10]} />
          <meshStandardMaterial color="#4e6258" roughness={0.92} />
        </mesh>
        <mesh position={[0, 1.15, 0]}>
          <sphereGeometry args={[0.20, 10, 8]} />
          <meshStandardMaterial color="#c8bca4" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.52, 0.68, 18]} />
          <meshBasicMaterial color="#5adbc7" transparent opacity={0.75} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  );
}

export function CampaignScene() {
  const phase = useCampaignStore((s) => s.phase);
  const activeMissionId = useCampaignStore((s) => s.activeMissionId);
  const selectedFighterId = useCampaignStore((s) => s.save.selectedFighterId);
  const collectiblesFound = useCampaignStore((s) => s.collectiblesFound);
  const loreStoneFound = useCampaignStore((s) => s.loreStoneFound);
  const mission = getCampaignMission(activeMissionId);

  const gltf = useGLTF(PAPER_HANDS_URL, DRACO_URL);
  const nightCraneGltf = useGLTF(NIGHT_CRANE_URL, DRACO_URL);
  const ladyMintGltf = useGLTF(LADY_MINT_URL, DRACO_URL);

  const enemiesRef = useRef<RuntimeEnemy[]>([]);
  const enemyGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const telegraphMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const fanSlashRefs = useRef<Array<THREE.Mesh | null>>([]);
  const stoneRefs = useRef<Array<THREE.Group | null>>([]);
  const loreStoneRef = useRef<THREE.Group | null>(null);
  const lastStrikeNonceRef = useRef(0);
  const syncTimerRef = useRef(0);
  const wave2SpawnedRef = useRef(false);
  const wave3SpawnedRef = useRef(false);
  const completedFiredRef = useRef(false);
  const bossHalfChoiceFiredRef = useRef(false);
  const bossCinFiredRef = useRef(false);
  const pepeCinFiredRef = useRef(false);

  // Build cloned enemy instances for the active mission (real night-crane.glb & lady-mint.glb!)
  const enemyBuilds = useMemo(() => {
    if (!mission) return [];
    return mission.enemies.map((def) => {
      const isNightCrane = def.kind === 'night_crane';
      const isLadyMint = def.kind === 'lady_mint';
      const isJadeWolf = def.kind === 'jade_wolf';
      const isIronMonk = def.kind === 'iron_monk' || def.kind === 'iron_abbot';
      const isAuditor = def.kind === 'auditor';

      const srcGltf = isLadyMint ? ladyMintGltf : isNightCrane ? nightCraneGltf : gltf;
      const clone = SkeletonUtils.clone(srcGltf.scene);

      const tint = isLadyMint || isNightCrane
        ? '#ffffff'
        : isJadeWolf
          ? '#4f7a62'
          : isIronMonk
            ? '#6c685e'
            : isAuditor
              ? '#24222a'
              : def.tier === 'veteran'
                ? '#9fa5b0'
                : def.tier === 'elite'
                  ? '#b86862'
                  : '#cfd2d8';
      const scale = isLadyMint
        ? 1.05
        : def.kind === 'iron_abbot'
          ? 1.28
          : isAuditor
            ? 1.24
            : isIronMonk
              ? 1.16
              : isNightCrane
                ? 1.04
                : def.tier === 'veteran'
                  ? 1.04
                  : 0.98;
      clone.scale.setScalar(scale);

      clone.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          if (!isNightCrane && !isLadyMint && m.material && !Array.isArray(m.material)) {
            const mat = (m.material as THREE.MeshStandardMaterial).clone();
            const isMask = m.name.toLowerCase().includes('mask');
            if (isAuditor && isMask) {
              mat.color.set('#141418');
              mat.emissive = new THREE.Color('#661414');
              mat.emissiveIntensity = 0.55;
            } else if (mat.color && !isMask) {
              mat.color.multiply(new THREE.Color(tint));
            }
            m.material = mat;
          }
        }
      });

      const mixer = new THREE.AnimationMixer(clone);
      const actions: Record<string, THREE.AnimationAction> = {};
      for (const clip of srcGltf.animations) {
        const act = mixer.clipAction(clip);
        if (
          [
            'hurt',
            'stagger',
            'defeated',
            'swing_high',
            'sweep_low',
            'throw',
            'strike_1',
            'strike_2',
            'strike_3',
            'fan_slash_high',
            'fan_sweep_low',
            'fan_coin_storm',
          ].includes(clip.name)
        ) {
          act.setLoop(THREE.LoopOnce, 1);
          act.clampWhenFinished = true;
        }
        actions[clip.name] = act;
      }
      (isNightCrane
        ? actions['stealth_crouch'] ?? actions['idle']
        : isLadyMint
          ? actions['select_pose'] ?? actions['idle']
          : actions['idle'])?.play();
      return { def, clone, mixer, actions };
    });
  }, [
    gltf.scene,
    gltf.animations,
    nightCraneGltf.scene,
    nightCraneGltf.animations,
    ladyMintGltf.scene,
    ladyMintGltf.animations,
    mission?.id,
  ]);

  // Reset runtime enemy state whenever mission starts/restarts
  useEffect(() => {
    if (!mission) return;
    wave2SpawnedRef.current = false;
    wave3SpawnedRef.current = false;
    completedFiredRef.current = false;
    bossHalfChoiceFiredRef.current = false;
    bossCinFiredRef.current = false;
    pepeCinFiredRef.current = false;
    lastStrikeNonceRef.current = useGameStore.getState().lastStrikeHit.nonce;

    enemiesRef.current = enemyBuilds.map(({ def, clone, mixer, actions }, idx) => {
      // Probe from high Y (12) so bridge spawns like Lady Mint land ON TOP of the bridge deck, never in the creek below!
      const sy = getBrSurfaceHeight(def.x, def.z, 12, false);
      const isCrane = def.kind === 'night_crane';
      const initialState: EnemyState =
        def.wave && def.wave >= 2
          ? 'hidden'
          : isCrane || def.sectionIndex !== undefined
            ? 'patrol'
            : 'chase';
      return {
        def,
        state: initialState,
        homeX: def.x,
        homeZ: def.z,
        patrolPhase: idx * 1.7,
        alerted: false,
        alertCooldown: 0,
        droppedFromRoof: !def.rooftop,
        x: def.x,
        y: def.rooftop ? sy + 3.2 : sy,
        z: def.z,
        yaw: def.kind === 'lady_mint' ? -Math.PI / 2 : 0,
        hp: def.hp,
        maxHp: def.hp,
        timer: 0.4 + Math.random() * 0.5,
        telegraphKind: 'duck' as TelegraphKind,
        hitFired: false,
        scene: clone,
        mixer,
        actions,
        activeClip: 'idle',
      };
    });

    useCampaignStore.getState().syncEnemies(
      enemiesRef.current.map((e) => ({
        id: e.def.id,
        name: e.def.name,
        x: e.x,
        z: e.z,
        yaw: e.yaw,
        hp: e.hp,
        maxHp: e.maxHp,
        alive: e.state !== 'defeated',
        isBoss: e.def.tier === 'boss',
        isCrane: e.def.kind === 'night_crane',
        alerted: e.alerted,
      }))
    );
  }, [enemyBuilds, mission?.id, phase === 'intro']);

  const fadeEnemyClip = (e: RuntimeEnemy, clip: string) => {
    if (e.activeClip === clip) return;
    const next = e.actions[clip] ?? e.actions['idle'];
    const prev = e.actions[e.activeClip];
    if (next) {
      next.reset().fadeIn(0.12).play();
      prev?.fadeOut(0.12);
      e.activeClip = clip;
    }
  };

  useFrame((state, rawDelta) => {
    if (!mission) return;
    const dt = Math.min(rawDelta, 0.05);
    const camp = useCampaignStore.getState();
    const gs = useGameStore.getState();
    const t = state.clock.elapsedTime;

    // Bob M2 IOU Stones
    if (mission.collectibles) {
      mission.collectibles.forEach((c, idx) => {
        const g = stoneRefs.current[idx];
        if (!g) return;
        const picked = camp.collectiblesFound.includes(c.id);
        g.visible = !picked;
        if (!picked) {
          const sy = getBrSurfaceHeight(c.x, c.z, 0, false);
          g.position.set(c.x, sy + 0.65 + Math.sin(t * 2.6 + idx) * 0.14, c.z);
          g.rotation.y = t * 1.1 + idx;
        }
      });
    }

    // Bob M3 Optional Hidden Lore Stone
    if (mission.hiddenLoreStone && loreStoneRef.current) {
      loreStoneRef.current.visible = !camp.loreStoneFound;
      if (!camp.loreStoneFound) {
        const ls = mission.hiddenLoreStone;
        const sy = getBrSurfaceHeight(ls.x, ls.z, 0, false);
        loreStoneRef.current.position.set(ls.x, sy + 0.65 + Math.sin(t * 2.4) * 0.12, ls.z);
        loreStoneRef.current.rotation.y = t * 1.3;
      }
    }

    if (camp.phase !== 'playing') {
      for (const e of enemiesRef.current) {
        e.mixer.update(dt);
      }
      return;
    }
    if (gs.isPaused) return;

    camp.tickMission(dt);

    const px = gs.playerX;
    const py = gs.playerY;
    const pz = gs.playerZ;

    // 0. Section Checkpoints & Progression
    if (mission.sections) {
      mission.sections.forEach((sec, idx) => {
        if (idx > camp.sectionIndex) {
          const dCp = Math.hypot(px - sec.checkpoint.x, pz - sec.checkpoint.z);
          if (dCp <= sec.triggerRadius) {
            camp.setSectionIndex(idx, sec.checkpoint, sec.title);
          }
        }
      });
    }

    // Check if hidden inside Tall Bamboo Patch (M3 Crane Roost aggro reset!)
    const inTallBamboo = Boolean(
      mission.tallBambooZones?.some(
        (z) => Math.hypot(px - z.x, pz - z.z) <= z.radius
      )
    );

    // 1A. M2 Collectible IOU Stones + 2 Collector Ambushes (Wave 2 at Stone 2, Wave 3 at Stone 4)
    if (mission.collectibles) {
      for (const c of mission.collectibles) {
        if (!camp.collectiblesFound.includes(c.id)) {
          if (Math.hypot(px - c.x, pz - c.z) < 2.4) {
            camp.collectItem(c.id, c.secretLine);
          }
        }
      }
      const foundCount = useCampaignStore.getState().collectiblesFound.length;
      if (foundCount >= 2 && !wave2SpawnedRef.current) {
        wave2SpawnedRef.current = true;
        camp.showBanner('AMBUSH', 'Debt Collectors emerge from the Spring rocks!', 3600);
        for (const e of enemiesRef.current) {
          if (e.def.wave === 2 && e.state === 'hidden') e.state = 'chase';
        }
      }
      if (mission.twist.trigger === 'collect_3' && foundCount >= 3 && !camp.twistTriggered) {
        camp.triggerTwist(mission.twist.speaker, mission.twist.event);
      }
      if (foundCount >= 4 && !wave3SpawnedRef.current) {
        wave3SpawnedRef.current = true;
        camp.showBanner('AMBUSH', 'Second ambush! Rugo’s veteran collectors close in from the south meadow!', 3800);
        for (const e of enemiesRef.current) {
          if (e.def.wave === 3 && e.state === 'hidden') e.state = 'chase';
        }
      }
      // M5 Floodgate timed-climb limit
      if (mission.timeLimitSec && camp.elapsedSec >= mission.timeLimitSec && !completedFiredRef.current) {
        completedFiredRef.current = true;
        camp.completeMission(false, 'The dam locks froze shut before all three floodgates opened.');
        return;
      }
      if (mission.twist.trigger === 'gate_2' && foundCount >= 2 && !camp.twistTriggered) {
        camp.triggerTwist(mission.twist.speaker, mission.twist.event);
      }
      if (foundCount >= mission.collectibles.length && !completedFiredRef.current) {
        completedFiredRef.current = true;
        if (mission.choice && mission.choice.trigger === 'on_complete') {
          camp.openChoice(mission.choice);
        } else {
          camp.completeMission(true);
        }
        return;
      }
    }

    // 1E. M7 Escort Safe Gate Goal (trust flag from M2 decides Soggy's loyalty!)
    if (mission.escortGoal && !completedFiredRef.current) {
      const eg = mission.escortGoal;
      const dGoal = Math.hypot(px - eg.x, pz - eg.z);
      if (mission.twist.trigger === 'escort_mid' && dGoal < 32 && !camp.twistTriggered) {
        camp.triggerTwist(mission.twist.speaker, mission.twist.event);
      }
      if (dGoal < 3.6) {
        completedFiredRef.current = true;
        const loyal = camp.save.flags.trust >= 1;
        const outro = loyal
          ? "MR. SOGGY: 'Made it! Because you returned those stones at the Spring, I owe you one. Take this High Pass seal — no betrayal today.'"
          : "MR. SOGGY: 'Made it! Oh, and I already wired the Iron Abbot your arrival time. Business is business!'";
        camp.completeMission(true, outro);
        return;
      }
    }

    // 1B. M3 Hidden Lore Stone pickup
    if (mission.hiddenLoreStone && !camp.loreStoneFound) {
      const ls = mission.hiddenLoreStone;
      if (Math.hypot(px - ls.x, pz - ls.z) < 2.4) {
        camp.collectLoreStone(ls.label, ls.text);
      }
    }

    // 1C. M3 Pepe Sacred Temple Cinematic trigger (exact world-space dais center!)
    if (mission.pepeShrine && !pepeCinFiredRef.current) {
      const ps = mission.pepeShrine;
      const dShrine = Math.hypot(px - ps.x, pz - ps.z);
      if (dShrine < 7.8) {
        pepeCinFiredRef.current = true;
        const sy = getBrSurfaceHeight(ps.x, ps.z, 0, false);
        const pepeWx = ps.x - Math.sin(ps.yaw) * 1.2;
        const pepeWz = ps.z - Math.cos(ps.yaw) * 1.2;
        const twinLine = mission.fighterLines?.[camp.save.selectedFighterId]?.shrineTwinLine;
        const cinLines = twinLine
          ? [{ speaker: 'SHRINE PEPE', text: twinLine }, ...ps.lines]
          : ps.lines;
        camp.startCinematic({
          kind: 'pepe_shrine',
          lines: cinLines,
          focusX: pepeWx,
          focusY: sy + 0.70,
          focusZ: pepeWz,
          focusYaw: ps.yaw,
        });
        return;
      }
    }

    // 1D. M4 Lady Mint & M8 Iron Abbot Boss Approach Cinematic trigger
    if (mission.bossCinematic && !bossCinFiredRef.current) {
      const bc = mission.bossCinematic;
      if (Math.hypot(px - bc.triggerX, pz - bc.triggerZ) <= bc.triggerRadius) {
        bossCinFiredRef.current = true;
        const boss = enemiesRef.current.find((e) => e.def.kind === 'lady_mint' || e.def.kind === 'iron_abbot');
        if (boss) {
          boss.state = 'chase';
          camp.startCinematic({
            kind: 'lady_mint',
            lines: bc.lines,
            focusX: boss.x,
            focusY: boss.y,
            focusZ: boss.z,
            focusYaw: boss.def.kind === 'iron_abbot' ? 0 : -Math.PI / 2,
          });
          return;
        }
      }
    }

    // 2. Process Player Strike hits against campaign enemies
    if (gs.lastStrikeHit.nonce !== lastStrikeNonceRef.current) {
      lastStrikeNonceRef.current = gs.lastStrikeHit.nonce;
      const hit = gs.lastStrikeHit;
      const fwdX = Math.sin(hit.yaw);
      const fwdZ = Math.cos(hit.yaw);
      const reach = hit.heavy ? 3.5 : 2.9;

      // Local loud-combat noise (16 m radius): alerts nearby cranes/guards, NOT distant sections!
      for (const e of enemiesRef.current) {
        if (e.state === 'patrol' && Math.hypot(e.x - hit.x, e.z - hit.z) < 16.0) {
          e.alerted = true;
          e.alertCooldown = 20.0;
          e.state = 'chase';
        }
      }

      for (const e of enemiesRef.current) {
        if (e.state === 'hidden' || e.state === 'defeated') continue;
        const dx = e.x - hit.x;
        const dz = e.z - hit.z;
        const dist = Math.hypot(dx, dz);
        const dy = Math.abs(e.y - hit.y);
        if (dist <= reach && dy < 2.6) {
          const dot = dist > 0.01 ? (dx * fwdX + dz * fwdZ) / dist : 1;
          if (dot > -0.25 || dist < 1.3) {
            if (e.def.kind === 'auditor') {
              audioManager.playSfx('telegraph_purple', 0.8);
              camp.showBanner('THE AUDITOR', 'Unkillable! Evade past his audit zone!', 2000);
              continue;
            }
            const abbotArmor = e.def.kind === 'iron_abbot' && !hit.heavy ? 0.45 : 1.0;
            e.hp = Math.max(0, e.hp - Math.round(hit.damage * abbotArmor));
            e.alerted = true;
            e.alertCooldown = 20.0;
            audioManager.playSfx('staff_hit', hit.heavy ? 0.95 : 0.78);
            if (dist > 0.01) {
              const kb =
                e.def.kind === 'lady_mint' || e.def.kind === 'iron_abbot'
                  ? 0.30
                  : hit.heavy
                    ? 1.15
                    : 0.55;
              const nextPos = resolveBrCollisions(e.x + (dx / dist) * kb, e.z + (dz / dist) * kb, e.y, EMPTY_BROKEN);
              e.x = nextPos.x;
              e.z = nextPos.z;
            }
            if (e.hp <= 0) {
              e.state = 'defeated';
              e.alerted = false;
              e.timer = 0;
              fadeEnemyClip(e, 'defeated');
              audioManager.playSfx('enemy_defeat_paper', 0.85);
              camp.recordEnemyDefeated();
              if (mission.objectiveType === 'escort') {
                camp.showBanner('HUNGER METER', 'Violence billed! The Auditor accelerates!', 2600);
              }
            } else {
              e.state = 'hurt';
              e.timer = e.def.tier === 'boss' ? 0.16 : 0.28;
              fadeEnemyClip(e, 'hurt');
            }

            // Boss 50% HP Twist (Lady Mint Phase 2 Buy-Out Choice OR Iron Abbot Elder Doge Contract Reveal!)
            if (
              (e.def.kind === 'lady_mint' || e.def.kind === 'iron_abbot') &&
              !bossHalfChoiceFiredRef.current &&
              e.hp > 0 &&
              e.hp <= e.maxHp * 0.5
            ) {
              bossHalfChoiceFiredRef.current = true;
              camp.triggerTwist(mission.twist.speaker, mission.twist.event);
              if (mission.choice && mission.choice.trigger === 'boss_half_hp') {
                camp.openChoice(mission.choice);
              }
            }
          }
        }
      }
    }

    // 3. Update Enemy AI, Local Alert Cooldowns (20 s), Rooftop Drops & Telegraphs
    let aliveCount = 0;
    let defeatedCount = 0;
    let alertedCranesNow = 0;
    let roostAlive = 0;
    const zc = mission.zoneCircle;

    enemiesRef.current.forEach((e, idx) => {
      const grp = enemyGroupRefs.current[idx];
      const teleMesh = telegraphMeshRefs.current[idx];

      if (e.state === 'hidden') {
        if (grp) grp.visible = false;
        if (teleMesh) teleMesh.visible = false;
        aliveCount++;
        return;
      }

      if (grp) grp.visible = true;
      e.mixer.update(dt);

      if (e.state === 'defeated') {
        defeatedCount++;
        if (teleMesh) teleMesh.visible = false;
        if (grp) grp.position.set(e.x, e.y, e.z);
        return;
      }

      aliveCount++;
      if (mission.id === 'm3' && e.def.sectionIndex === 2) roostAlive++;

      const dx = px - e.x;
      const dz = pz - e.z;
      const dist = Math.hypot(dx, dz);
      const targetYaw = Math.atan2(dx, dz);
      const isBoss = e.def.kind === 'lady_mint' || e.def.kind === 'iron_abbot' || e.def.kind === 'auditor';
      const isLadyMint = e.def.kind === 'lady_mint';
      const isIronAbbot = e.def.kind === 'iron_abbot';
      const isIronMonk = e.def.kind === 'iron_monk';
      const isJadeWolf = e.def.kind === 'jade_wolf';
      const isCrane = e.def.kind === 'night_crane';

      // Local alert cooldown (20 s out of sight or hiding in tall bamboo cools alert!)
      if (e.alerted && !isBoss) {
        const canSee = !inTallBamboo && dist < (gs.isDucking ? 8.5 : 14.5);
        if (canSee) {
          e.alertCooldown = 20.0;
        } else {
          e.alertCooldown -= dt * (inTallBamboo ? 4.0 : 1.0);
          if (e.alertCooldown <= 0) {
            e.alerted = false;
            e.alertCooldown = 0;
            e.state = 'patrol';
          }
        }
      }
      if (isCrane && e.alerted) alertedCranesNow++;

      if (e.state === 'patrol') {
        if (teleMesh) teleMesh.visible = false;
        if (!isBoss) {
          const pRad = e.def.patrolRadius ?? 4.0;
          e.patrolPhase += dt * 0.52;
          const tx = e.homeX + Math.sin(e.patrolPhase) * pRad;
          const tz = e.homeZ + Math.cos(e.patrolPhase * 0.85) * (pRad * 0.8);
          const pdx = tx - e.x;
          const pdz = tz - e.z;
          const pdist = Math.hypot(pdx, pdz);
          if (pdist > 0.25 && e.droppedFromRoof) {
            const nextPatrol = resolveBrCollisions(
              e.x + (pdx / pdist) * 1.6 * dt,
              e.z + (pdz / pdist) * 1.6 * dt,
              e.y,
              EMPTY_BROKEN
            );
            e.x = nextPatrol.x;
            e.z = nextPatrol.z;
            e.yaw = Math.atan2(pdx, pdz);
            fadeEnemyClip(e, isCrane ? 'stealth_crouch' : 'walk');
          } else {
            const settled = resolveBrCollisions(e.x, e.z, e.y, EMPTY_BROKEN);
            e.x = settled.x;
            e.z = settled.z;
            fadeEnemyClip(e, isCrane ? 'stealth_crouch' : 'idle');
          }

          // Directional vision cone check (forward ~65 deg cone) + proximity hearing
          const fwdX = Math.sin(e.yaw);
          const fwdZ = Math.cos(e.yaw);
          const dot = dist > 0.01 ? (dx * fwdX + dz * fwdZ) / dist : 1;
          const inCone = dot > 0.42 && dist < (gs.isDucking ? 6.2 : 11.5);
          const tooClose = dist < (gs.isDucking ? 2.6 : 5.0);
          // Section 3 Crane Roost is a forced ambush clearing when you enter it!
          const roostAmbush = mission.id === 'm3' && e.def.sectionIndex === 2 && dist < 13.5 && !inTallBamboo;

          // 3.5 s grace period on mission start AND after every section teleport/checkpoint respawn!
          if (camp.spawnGraceTimer <= 0 && !inTallBamboo && (inCone || tooClose || roostAmbush)) {
            e.alerted = true;
            e.alertCooldown = 20.0;
            e.droppedFromRoof = true;
            e.state = 'chase';
            // Local call: only nearby allies within 14 m join!
            for (const other of enemiesRef.current) {
              if (other !== e && other.state === 'patrol' && Math.hypot(other.x - e.x, other.z - e.z) < 14.0) {
                other.alerted = true;
                other.alertCooldown = 20.0;
                other.droppedFromRoof = true;
                other.state = 'chase';
              }
            }
          }
        }
      } else if (e.state === 'hurt') {
        e.timer -= dt;
        if (teleMesh) teleMesh.visible = false;
        if (e.timer <= 0) e.state = 'chase';
      } else if (e.state === 'chase') {
        if (teleMesh) teleMesh.visible = false;
        if (inTallBamboo && isCrane) {
          // Lost target in tall bamboo!
          fadeEnemyClip(e, 'idle');
        } else {
          e.yaw = targetYaw;
          const stopDist = e.def.kind === 'paper_thrower' ? 5.2 : isBoss ? 2.5 : 2.15;
          if (dist > stopDist) {
            const spd = isBoss
              ? camp.bossPhase === 2
                ? 4.4
                : 3.7
              : isCrane
                ? 4.05
                : e.def.tier === 'veteran'
                  ? 3.5
                  : 3.0;
            const nx = e.x + (dx / dist) * spd * dt;
            const nz = e.z + (dz / dist) * spd * dt;
            const cd = Math.hypot(nx - zc.x, nz - zc.z);
            if (cd < zc.radius - 1.5) {
              const resolved = resolveBrCollisions(nx, nz, e.y, EMPTY_BROKEN);
              e.x = resolved.x;
              // Keep Lady Mint on the bridge deck width when fighting on The Bridge so she never steps off into the creek
              e.z = isBoss && e.x >= 34 && e.x <= 58 ? Math.max(-8.0, Math.min(-4.0, resolved.z)) : resolved.z;
            }
            fadeEnemyClip(e, 'run');
          } else {
            e.state = 'telegraph';
            e.timer = isBoss && camp.bossPhase === 2 ? 0.52 : 0.62;
            e.hitFired = false;
            if (isIronAbbot || isIronMonk) {
              e.telegraphKind = Math.random() < 0.72 ? 'focus' : 'duck';
            } else if (isBoss) {
              const roll = Math.random();
              e.telegraphKind = roll < 0.34 ? 'focus' : roll < 0.67 ? 'jump' : 'duck';
            } else {
              e.telegraphKind =
                (e.def.tier === 'veteran' || isCrane || isJadeWolf) && Math.random() < 0.45 ? 'jump' : 'duck';
            }
            audioManager.playSfx(
              e.telegraphKind === 'focus'
                ? 'telegraph_purple'
                : e.telegraphKind === 'jump'
                  ? 'telegraph_yellow'
                  : 'telegraph_red',
              0.78
            );
            fadeEnemyClip(
              e,
              e.telegraphKind === 'jump' ? 'telegraph_low' : 'telegraph_high'
            );
          }
        }
      } else if (e.state === 'telegraph') {
        e.yaw = targetYaw;
        e.timer -= dt;
        if (teleMesh) {
          teleMesh.visible = true;
          const spec = TELEGRAPH_SPECS[e.telegraphKind];
          (teleMesh.material as THREE.MeshBasicMaterial).color.set(spec.hex);
          teleMesh.position.set(e.x, e.y + 0.08, e.z);
        }
        if (e.timer <= 0) {
          e.state = 'attack';
          e.timer = 0.36;
          if (teleMesh) teleMesh.visible = false;
          fadeEnemyClip(
            e,
            isLadyMint
              ? e.telegraphKind === 'focus'
                ? 'fan_coin_storm'
                : e.telegraphKind === 'jump'
                  ? 'fan_sweep_low'
                  : 'fan_slash_high'
              : isCrane
                ? e.telegraphKind === 'jump'
                  ? 'strike_2'
                  : 'strike_1'
                : e.def.kind === 'paper_thrower'
                  ? 'throw'
                  : e.telegraphKind === 'jump'
                    ? 'sweep_low'
                    : 'swing_high'
          );
        }
      } else if (e.state === 'attack') {
        e.timer -= dt;
        if (!e.hitFired && e.timer < 0.22) {
          e.hitFired = true;
          const attackRange =
            e.def.kind === 'paper_thrower' ? 6.2 : isBoss ? 3.2 : 2.65;
          if (dist <= attackRange && Math.abs(py - e.y) < 1.9) {
            const dodged =
              (e.telegraphKind === 'duck' && gs.isDucking) ||
              (e.telegraphKind === 'jump' && gs.isAirborne) ||
              (e.telegraphKind === 'focus' && gs.isFocusing);
            if (!dodged) {
              const dmg = isBoss
                ? e.telegraphKind === 'focus'
                  ? 22
                  : 16
                : isCrane || e.def.tier === 'veteran'
                  ? 14
                  : 10;
              camp.damagePlayer(dmg, isBoss ? 26 : 20);
            } else {
              camp.showBanner('EVADE', 'Clean counter-dodge!', 1200);
            }
          }
        }
        if (e.timer <= 0) {
          e.state = 'recover';
          e.timer = isBoss && camp.bossPhase === 2 ? 0.56 : 0.78;
          fadeEnemyClip(e, 'idle');
        }
      } else if (e.state === 'recover') {
        e.timer -= dt;
        if (e.timer <= 0) e.state = 'chase';
      }

      const targetGroundY = getBrSurfaceHeight(e.x, e.z, e.y, false);
      e.y = e.droppedFromRoof
        ? THREE.MathUtils.lerp(e.y, targetGroundY, Math.min(1, dt * 10))
        : targetGroundY + 3.2;

      if (grp) {
        grp.position.set(e.x, e.y, e.z);
        grp.rotation.y = e.yaw;
      }
      // Lady Mint golden coin-fan slash arc trail during her fan attacks!
      const fanSlash = fanSlashRefs.current[idx];
      if (fanSlash) {
        const showSlash = isLadyMint && e.state === 'attack';
        fanSlash.visible = showSlash;
        if (showSlash) {
          const p = 1 - Math.max(0, e.timer) / 0.36;
          fanSlash.rotation.z = -1.2 + p * 2.4;
          (fanSlash.material as THREE.MeshBasicMaterial).color.set(
            e.telegraphKind === 'focus' ? '#b86ef0' : e.telegraphKind === 'jump' ? '#f0c858' : '#f2a444'
          );
          (fanSlash.material as THREE.MeshBasicMaterial).opacity = Math.sin(p * Math.PI) * 0.85;
        }
      }
    });

    // Update M3 Stealth & Crane Roost status
    if (mission.objectiveType === 'stealth') {
      camp.setStealthStatus(alertedCranesNow, inTallBamboo);
      if (mission.id === 'm3' && camp.sectionIndex >= 2 && roostAlive === 0 && !camp.roostCleared) {
        camp.setRoostCleared();
      }
    }

    // 4. M1 Twist (half enemies down) & Wave 2 spawn
    if (
      mission.twist.trigger === 'half_enemies' &&
      !camp.twistTriggered &&
      defeatedCount >= 2
    ) {
      camp.triggerTwist(mission.twist.speaker, mission.twist.event);
      if (!wave2SpawnedRef.current) {
        wave2SpawnedRef.current = true;
        for (const e of enemiesRef.current) {
          if (e.state === 'hidden') e.state = 'chase';
        }
      }
    }

    // 5. M1/M6 (Defend) & M4/M8 (Boss) Completion
    if (mission.objectiveType === 'defend' && aliveCount === 0 && !completedFiredRef.current) {
      completedFiredRef.current = true;
      if (mission.choice && mission.choice.trigger === 'on_complete') {
        camp.openChoice(mission.choice);
      } else {
        camp.completeMission(true);
      }
    }
    if (mission.objectiveType === 'boss' && !completedFiredRef.current) {
      const bossAlive = enemiesRef.current.some(
        (e) => (e.def.kind === 'lady_mint' || e.def.kind === 'iron_abbot') && e.state !== 'defeated'
      );
      if (!bossAlive) {
        completedFiredRef.current = true;
        camp.completeMission(true);
      }
    }

    // Periodic HUD / minimap enemy sync (4 Hz)
    syncTimerRef.current += dt;
    if (syncTimerRef.current >= 0.25) {
      syncTimerRef.current = 0;
      camp.syncEnemies(
        enemiesRef.current
          .filter((e) => e.state !== 'hidden')
          .map((e) => ({
            id: e.def.id,
            name: e.def.name,
            x: e.x,
            z: e.z,
            yaw: e.yaw,
            hp: e.hp,
            maxHp: e.maxHp,
            alive: e.state !== 'defeated',
            isBoss: e.def.tier === 'boss',
            isCrane: e.def.kind === 'night_crane',
            alerted: e.alerted,
            alertCooldown: e.alertCooldown,
          }))
      );
    }
  });

  if (!mission || phase === 'none' || phase === 'map') return null;

  const zoneY = getBrSurfaceHeight(mission.zoneCircle.x, mission.zoneCircle.z, 0, false) + 0.14;

  return (
    <group name="CampaignSceneRoot">
      {/* Subtle Crimson-Gold Mission Boundary Ring */}
      <mesh
        position={[mission.zoneCircle.x, zoneY, mission.zoneCircle.z]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[mission.zoneCircle.radius - 0.55, mission.zoneCircle.radius, 48]} />
        <meshBasicMaterial color="#c94a3c" transparent opacity={0.42} side={THREE.DoubleSide} />
      </mesh>

      {/* M1 Burning Rug Prop in front of Cheems's Bakery */}
      {mission.id === 'm1' && (
        <group position={[7, getBrSurfaceHeight(7, 7, 0, false) + 0.06, 7]}>
          <mesh rotation={[-Math.PI / 2, 0, 0.2]}>
            <planeGeometry args={[3.4, 2.2]} />
            <meshStandardMaterial
              color="#7a1818"
              emissive="#c44214"
              emissiveIntensity={0.65}
              roughness={0.9}
            />
          </mesh>
        </group>
      )}

      {/* M2 Glowing Jade IOU Stones (M5 uses real iron-wheel floodgates instead!) */}
      {mission.id !== 'm5' &&
        mission.collectibles?.map((c, idx) => (
          <group
            key={c.id}
            ref={(el) => {
              stoneRefs.current[idx] = el;
            }}
            visible={!collectiblesFound.includes(c.id)}
          >
            <mesh castShadow>
              <octahedronGeometry args={[0.42, 0]} />
              <meshStandardMaterial
                color="#38b8a4"
                emissive="#2aa896"
                emissiveIntensity={0.9}
                roughness={0.32}
              />
            </mesh>
          </group>
        ))}

      {/* M5 Waterfall Dam, Cliffs, Scaffolds & 3 Iron-Wheel Floodgates */}
      {mission.id === 'm5' && mission.collectibles && (
        <M5WaterfallDamSetPiece gates={mission.collectibles} openedIds={collectiblesFound} />
      )}

      {/* M6 Mill Ruins Waterwheel, Flour Sacks & Burning Torches */}
      {mission.id === 'm6' && <M6MillRuinsSetPiece />}

      {/* M7 Bridge Cold Lights & Mr. Soggy Escort Companion */}
      {mission.id === 'm7' && <M7BridgeAuditorSetPiece />}

      {/* M3 Optional Hidden Lore Stone */}
      {mission.hiddenLoreStone && (
        <group ref={loreStoneRef} visible={!loreStoneFound}>
          <mesh castShadow>
            <octahedronGeometry args={[0.36, 0]} />
            <meshStandardMaterial
              color="#e8bd5a"
              emissive="#c98426"
              emissiveIntensity={0.95}
              roughness={0.3}
            />
          </mesh>
        </group>
      )}

      {/* M3 Sacred Bamboo Temple + Pepe In Person + Instanced Groves */}
      {mission.pepeShrine && (
        <M3TempleAndGrove shrinePos={mission.pepeShrine} playerIsPepe={selectedFighterId === 'pepe'} />
      )}

      {/* M4 Floating Golden Coins along the Approach & ON TOP of The Bridge deck */}
      {mission.id === 'm4' &&
        [18, 24, 30, 38, 43, 48, 53].map((cx, i) => {
          const cz = -6 + (i % 2 === 0 ? 1.5 : -1.5);
          const cy = getBrSurfaceHeight(cx, cz, 12, false) + 0.08;
          return (
            <mesh key={cx} position={[cx, cy, cz]}>
              <cylinderGeometry args={[0.55, 0.55, 0.06, 14]} />
              <meshStandardMaterial
                color="#e8bd5a"
                emissive="#8f6818"
                emissiveIntensity={0.45}
                metalness={0.6}
                roughness={0.35}
              />
            </mesh>
          );
        })}

      {/* M7 Escort Safe Gate Beacon */}
      {mission.escortGoal && (
        <group position={[mission.escortGoal.x, getBrSurfaceHeight(mission.escortGoal.x, mission.escortGoal.z, 12, false) + 0.12, mission.escortGoal.z]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.0, 2.6, 28]} />
            <meshBasicMaterial color="#5adbc7" transparent opacity={0.8} side={THREE.DoubleSide} />
          </mesh>
        </group>
      )}

      {/* Mission Enemies + Ground Telegraph Rings (Lady Mint now uses real lady-mint.glb with built-in Coin Fan!) */}
      {enemyBuilds.map(({ def, clone }, idx) => (
        <group key={def.id}>
          <group
            ref={(el) => {
              enemyGroupRefs.current[idx] = el;
            }}
          >
            <primitive object={clone} />
            {def.kind === 'jade_wolf' && (
              <>
                {/* Glowing emerald-gold wolf eyes + faint howl aura so wolves are unmistakable on cliffs */}
                <mesh position={[-0.08, 1.32, 0.24]}>
                  <sphereGeometry args={[0.045, 6, 6]} />
                  <meshBasicMaterial color="#7aff9e" />
                </mesh>
                <mesh position={[0.08, 1.32, 0.24]}>
                  <sphereGeometry args={[0.045, 6, 6]} />
                  <meshBasicMaterial color="#7aff9e" />
                </mesh>
                <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[0.72, 0.92, 16]} />
                  <meshBasicMaterial color="#58d684" transparent opacity={0.32} side={THREE.DoubleSide} />
                </mesh>
              </>
            )}
            {def.kind === 'auditor' && (
              <>
                <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[1.4, 2.8, 24]} />
                  <meshBasicMaterial
                    color="#78b4ff"
                    transparent
                    opacity={0.36}
                    blending={THREE.AdditiveBlending}
                    depthWrite={false}
                    side={THREE.DoubleSide}
                  />
                </mesh>
                <pointLight position={[0, 2.1, 0]} color="#90c4ff" intensity={9} distance={14} />
              </>
            )}
            {def.kind === 'lady_mint' && (
              <mesh
                ref={(el) => {
                  fanSlashRefs.current[idx] = el;
                }}
                position={[0, 1.05, 0.55]}
                rotation={[-Math.PI / 2, 0, 0]}
                visible={false}
              >
                <ringGeometry args={[0.95, 1.85, 18, 1, -0.9, 1.8]} />
                <meshBasicMaterial
                  color="#f2c45a"
                  transparent
                  opacity={0.75}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                  side={THREE.DoubleSide}
                />
              </mesh>
            )}
          </group>
          <mesh
            ref={(el) => {
              telegraphMeshRefs.current[idx] = el;
            }}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
          >
            <ringGeometry args={[1.15, 1.55, 24]} />
            <meshBasicMaterial color="#e04038" transparent opacity={0.78} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
