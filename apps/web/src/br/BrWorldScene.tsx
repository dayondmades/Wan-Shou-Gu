import { Suspense, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import {
  BR_RAMPS,
  BR_WORLD_SIZE,
  BR_ZONES,
  type NamedZone,
  type SolidMeshCell,
  getBrTerrainColor,
  getBrTerrainHeight,
  meshCellKey,
  registerZoneMeshCells,
} from './brMap';
import { useBrStore } from './brStore';
import { useGameStore } from '../store';
import { audioManager } from '../audio/AudioManager';

const DRACO_URL = 'https://www.gstatic.com/draco/v1/decoders/';

const skyVert = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const skyFrag = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec3 d = normalize(vWorldPos);
    float h = d.y;
    vec3 horizon = vec3(0.84, 0.90, 0.94); // bright sunlit horizon mist
    vec3 mid = vec3(0.55, 0.75, 0.91);     // crisp daytime sky blue
    vec3 zenith = vec3(0.32, 0.56, 0.84);  // clear bright blue zenith
    float sunGlow = pow(max(0.0, dot(d, normalize(vec3(0.55, 0.62, -0.42)))), 10.0);
    vec3 col = mix(horizon, mid, smoothstep(-0.04, 0.25, h));
    col = mix(col, zenith, smoothstep(0.25, 0.72, h));
    col += vec3(1.0, 0.94, 0.76) * sunGlow * 0.45;
    gl_FragColor = vec4(col, 1.0);
  }
`;

function createTerrainDetailTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const cctx = colCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  // Neutral mid-grey base so vertex colours drive biome hue while texture adds crisp grit/blades/cracks
  cctx.fillStyle = '#c8c8c8';
  cctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  let seed = 4421;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Mottled earth/moss patches
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 6 + rand() * 24;
    const v = Math.floor(158 + (rand() - 0.5) * 68);
    cctx.fillStyle = `rgba(${v},${v},${v},0.16)`;
    cctx.beginPath();
    cctx.arc(x, y, r, 0, Math.PI * 2);
    cctx.fill();

    const bv = Math.floor(128 + (rand() - 0.5) * 76);
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
    bctx.beginPath();
    bctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
    bctx.fill();
  }

  // Fine pebbles, soil grain & grass blade strokes
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 3 + rand() * 8;
    const ang = rand() * Math.PI * 2;
    const dark = rand() < 0.55;
    cctx.strokeStyle = dark ? 'rgba(65,65,65,0.22)' : 'rgba(235,235,235,0.16)';
    cctx.lineWidth = 1 + rand() * 1.4;
    cctx.beginPath();
    cctx.moveTo(x, y);
    cctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    cctx.stroke();

    bctx.strokeStyle = dark ? 'rgba(55,55,55,0.32)' : 'rgba(215,215,215,0.28)';
    bctx.lineWidth = 1.2;
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bctx.stroke();
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(44, 44);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(44, 44);
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

type ZoneId = NamedZone['id'];

const ZONE_FILES: Record<ZoneId, string> = {
  village: '/models/zone-village.glb',
  bridge: '/models/zone-bridge.glb',
  waterfall: '/models/zone-waterfall.glb',
  mill: '/models/zone-mill.glb',
  bamboo: '/models/zone-bamboo.glb',
  highpass: '/models/zone-highpass.glb',
  spring: '/models/zone-spring.glb',
};

// Chunk loading adjacency graph: keep only player's active zone + direct neighbours visible!
const ZONE_NEIGHBORS: Record<ZoneId, ZoneId[]> = {
  village: ['village', 'spring', 'bamboo', 'waterfall', 'bridge', 'highpass'],
  spring: ['spring', 'village', 'bamboo', 'bridge'],
  bamboo: ['bamboo', 'village', 'spring', 'waterfall'],
  waterfall: ['waterfall', 'village', 'bamboo', 'highpass'],
  bridge: ['bridge', 'village', 'mill', 'spring'],
  mill: ['mill', 'bridge', 'village'],
  highpass: ['highpass', 'village', 'waterfall', 'mill'],
};

const ZONE_MOODS: Record<ZoneId, { fog: string; density: number; sun: string; sunInt: number }> = {
  village: { fog: '#c8dae6', density: 0.0036, sun: '#fff1d4', sunInt: 2.65 },
  spring: { fog: '#cee2eb', density: 0.0032, sun: '#fff4dc', sunInt: 2.75 },
  bamboo: { fog: '#b4cbc0', density: 0.0046, sun: '#e8f4df', sunInt: 2.35 },
  waterfall: { fog: '#c2d8e8', density: 0.0040, sun: '#f2f7fc', sunInt: 2.55 },
  bridge: { fog: '#c4d8e4', density: 0.0038, sun: '#fff0d6', sunInt: 2.60 },
  mill: { fog: '#cbd6dc', density: 0.0040, sun: '#fae8cc', sunInt: 2.50 },
  highpass: { fog: '#dce7f2', density: 0.0042, sun: '#f0f6ff', sunInt: 2.70 },
};

function ZoneChunk({
  zone,
  visible,
  bridgeCut,
}: {
  zone: NamedZone;
  visible: boolean;
  bridgeCut: boolean;
}) {
  const gltf = useGLTF(ZONE_FILES[zone.id], DRACO_URL);
  const wheelRef = useRef<THREE.Object3D | null>(null);
  const spanRef = useRef<THREE.Object3D | null>(null);

  const sceneObj = useMemo(() => {
    const clone = gltf.scene.clone(true);
    clone.updateMatrixWorld(true);
    const cells = new Map<number, SolidMeshCell>();
    const skipWords =
      /water|mist|foam|cascade|path|road|ground|grass|leaf|leaves|span|plank|deck|rope|lantern|glow|banner|rafter|groves|accents/i;

    const v0 = new THREE.Vector3();
    const v1 = new THREE.Vector3();
    const v2 = new THREE.Vector3();

    const addCell = (gx: number, gz: number, minY: number, maxY: number) => {
      const k = meshCellKey(gx, gz);
      const prev = cells.get(k);
      if (!prev) {
        cells.set(k, { minY, maxY });
      } else {
        if (minY < prev.minY) prev.minY = minY;
        if (maxY > prev.maxY) prev.maxY = maxY;
      }
    };

    clone.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = false;
        m.receiveShadow = true;
        if (!skipWords.test(m.name) && m.geometry) {
          const pos = m.geometry.getAttribute('position');
          if (pos) {
            const idx = m.geometry.getIndex();
            const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
            const mat = m.matrixWorld;
            for (let t = 0; t < triCount; t++) {
              const i0 = idx ? idx.getX(t * 3) : t * 3;
              const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
              const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
              v0.fromBufferAttribute(pos, i0).applyMatrix4(mat);
              v1.fromBufferAttribute(pos, i1).applyMatrix4(mat);
              v2.fromBufferAttribute(pos, i2).applyMatrix4(mat);
              v0.x += zone.x; v0.z += zone.z;
              v1.x += zone.x; v1.z += zone.z;
              v2.x += zone.x; v2.z += zone.z;

              const tMinX = Math.min(v0.x, v1.x, v2.x);
              const tMaxX = Math.max(v0.x, v1.x, v2.x);
              const tMinY = Math.min(v0.y, v1.y, v2.y);
              const tMaxY = Math.max(v0.y, v1.y, v2.y);
              const tMinZ = Math.min(v0.z, v1.z, v2.z);
              const tMaxZ = Math.max(v0.z, v1.z, v2.z);

              const gx0 = Math.floor(tMinX);
              const gx1 = Math.floor(tMaxX);
              const gz0 = Math.floor(tMinZ);
              const gz1 = Math.floor(tMaxZ);
              // Ignore giant flat terrain/floor sheets (> 18 m across)
              if (gx1 - gx0 > 18 || gz1 - gz0 > 18) continue;

              const denom = (v1.z - v2.z) * (v0.x - v2.x) + (v2.x - v1.x) * (v0.z - v2.z);
              const isFlat = Math.abs(denom) > 1e-4;

              for (let gx = gx0; gx <= gx1; gx++) {
                for (let gz = gz0; gz <= gz1; gz++) {
                  const cx = gx + 0.5;
                  const cz = gz + 0.5;
                  let sampleY = tMaxY;
                  if (isFlat) {
                    const w0 = ((v1.z - v2.z) * (cx - v2.x) + (v2.x - v1.x) * (cz - v2.z)) / denom;
                    const w1 = ((v2.z - v0.z) * (cx - v2.x) + (v0.x - v2.x) * (cz - v2.z)) / denom;
                    const w2 = 1 - w0 - w1;
                    // Only fill cells actually touched by this triangle (with 0.35 cell-edge tolerance)
                    if (w0 < -0.35 || w1 < -0.35 || w2 < -0.35) continue;
                    const baryY = w0 * v0.y + w1 * v1.y + w2 * v2.y;
                    sampleY = Math.max(tMinY, Math.min(tMaxY, baryY));
                  }
                  const terrY = getBrTerrainHeight(cx, cz);
                  if (sampleY <= terrY + 0.14) continue;
                  const isArch = /arch/i.test(m.name);
                  addCell(gx, gz, isArch ? tMinY : terrY - 1.0, sampleY);
                }
              }
            }
          }
        }
      }
      if (obj.name === 'Mill_Waterwheel') wheelRef.current = obj;
      if (obj.name === 'Bridge_Span') spanRef.current = obj;
    });
    registerZoneMeshCells(zone.id, cells);
    return clone;
  }, [gltf.scene, zone.id, zone.x, zone.z]);

  useFrame((_, rawDelta) => {
    if (!visible) return;
    if (wheelRef.current) {
      wheelRef.current.rotation.x += Math.min(rawDelta, 0.05) * 0.45;
    }
    if (spanRef.current) {
      spanRef.current.visible = !bridgeCut;
    }
  });

  return (
    <group position={[zone.x, 0, zone.z]} visible={visible}>
      <primitive object={sceneObj} />
    </group>
  );
}

/** Cheap wind/snow particle drift active ONLY in High Pass (0 idle draw calls elsewhere). */
function HighPassWindParticles({ active }: { active: boolean }) {
  const ptsRef = useRef<THREE.Points>(null);
  const count = 90;
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 70;
      pos[i * 3 + 1] = 12 + Math.random() * 14;
      pos[i * 3 + 2] = -112 + (Math.random() - 0.5) * 70;
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  useFrame((_, rawDelta) => {
    if (!active || !ptsRef.current) return;
    const dt = Math.min(rawDelta, 0.05);
    const pos = geom.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      let x = pos.getX(i) + 6.5 * dt;
      let y = pos.getY(i) - 1.2 * dt;
      if (x > 35) x = -35;
      if (y < 10) y = 26;
      pos.setXYZ(i, x, y, pos.getZ(i));
    }
    pos.needsUpdate = true;
  });

  return (
    <points ref={ptsRef} geometry={geom} visible={active} frustumCulled={false}>
      <pointsMaterial color="#e4ecf2" size={0.28} transparent opacity={0.62} depthWrite={false} />
    </points>
  );
}

/**
 * Stage B & C Battle Royale World Map (360 m across, 7 Blender Draco GLB zones with chunk loading & zone moods).
 */
export function BrWorldScene() {
  const { scene } = useThree();
  const bridgeCut = useBrStore((s) => s.bridgeCut);
  const currentZoneName = useBrStore((s) => s.currentZoneName);

  const sunRef = useRef<THREE.DirectionalLight>(null);
  const fogTargetCol = useMemo(() => new THREE.Color('#727c82'), []);
  const sunTargetCol = useMemo(() => new THREE.Color('#f2c496'), []);

  // Distance-based chunk culling: show only zones within 110 m of player (typically 2-3 chunks -> <= 9 draw calls, <= 28k tris!)
  const playerX = useGameStore((s) => s.playerX);
  const playerZ = useGameStore((s) => s.playerZ);

  const activeZoneId: ZoneId = useMemo(() => {
    const found = BR_ZONES.find((z) => z.name === currentZoneName);
    return found ? found.id : 'village';
  }, [currentZoneName]);

  const visibleChunks = useMemo(() => {
    const set = new Set<ZoneId>([activeZoneId]);
    const sorted = [...BR_ZONES]
      .filter((z) => z.id !== activeZoneId)
      .map((z) => ({ id: z.id, d: Math.hypot(z.x - playerX, z.z - playerZ) }))
      .sort((a, b) => a.d - b.d);
    for (const item of sorted) {
      if (item.d < 112 && set.size < 3) set.add(item.id);
    }
    return set;
  }, [activeZoneId, Math.round(playerX / 12), Math.round(playerZ / 12)]);

  // Smoothly blend fog colour, density, sun tint, and positional Spring water ambience per zone!
  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const mood = ZONE_MOODS[activeZoneId];
    const alpha = 1 - Math.exp(-1.8 * dt);

    fogTargetCol.set(mood.fog);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.lerp(fogTargetCol, alpha);
      scene.fog.density = THREE.MathUtils.lerp(scene.fog.density, mood.density, alpha);
    }
    if (scene.background instanceof THREE.Color) {
      scene.background.lerp(fogTargetCol, alpha);
    }
    if (sunRef.current) {
      sunTargetCol.set(mood.sun);
      sunRef.current.color.lerp(sunTargetCol, alpha);
      sunRef.current.intensity = THREE.MathUtils.lerp(sunRef.current.intensity, mood.sunInt, alpha);
    }

    // Positional spring water ambience near South Spring pool (0, 88)
    const gs = useGameStore.getState();
    audioManager.updateSpringProximity(Math.hypot(gs.playerX, gs.playerZ - 88));
  });

  const terrainTextures = useMemo(() => createTerrainDetailTextures(), []);

  // 1. Single 96x96 terrain mesh (~18.4k tris) with high-contrast vertex splat + detail albedo/bump
  const terrainGeom = useMemo(() => {
    const segs = 96;
    const g = new THREE.PlaneGeometry(BR_WORLD_SIZE, BR_WORLD_SIZE, segs, segs);
    g.rotateX(-Math.PI / 2);

    const pos = g.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const eps = 1.2;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getBrTerrainHeight(x, z);
      pos.setY(i, y);

      const hx = getBrTerrainHeight(x + eps, z) - getBrTerrainHeight(x - eps, z);
      const hz = getBrTerrainHeight(x, z + eps) - getBrTerrainHeight(x, z - eps);
      const slope = Math.hypot(hx, hz) / (2 * eps);

      const [r, gr, b] = getBrTerrainColor(x, z, y, slope);
      colors[i * 3] = r;
      colors[i * 3 + 1] = gr;
      colors[i * 3 + 2] = b;
    }

    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, []);

  return (
    <group>
      <color attach="background" args={['#c8dae6']} />
      <fogExp2 attach="fog" args={['#c8dae6', 0.0036]} />

      {/* Bright Daytime Sky Dome (360 m radius) */}
      <mesh frustumCulled={false}>
        <sphereGeometry args={[360, 24, 16]} />
        <shaderMaterial vertexShader={skyVert} fragmentShader={skyFrag} side={THREE.BackSide} depthWrite={false} />
      </mesh>

      {/* Bright Daytime Lighting: 1 warm overhead sun + bright sky/grass hemisphere fill */}
      <hemisphereLight args={['#e6f4ff', '#7a8f63', 1.38]} />
      <directionalLight
        ref={sunRef}
        position={[95, 128, -65]}
        intensity={2.65}
        color="#fff1d4"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-95}
        shadow-camera-right={95}
        shadow-camera-top={95}
        shadow-camera-bottom={-95}
        shadow-camera-near={10}
        shadow-camera-far={280}
        shadow-bias={-0.0005}
      />

      {/* 1. Authoritative Heightmap Terrain (1 draw call, 1 material, rich splat + detail bump) */}
      <mesh geometry={terrainGeom} receiveShadow>
        <meshStandardMaterial
          vertexColors
          map={terrainTextures.map}
          bumpMap={terrainTextures.bumpMap}
          bumpScale={0.28}
          roughness={0.92}
          metalness={0.03}
        />
      </mesh>

      {/* 2. Water Volumes (Gorge creek, Waterfall plunge pool, South Spring pool) */}
      <mesh position={[46, -1.65, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[30, 220]} />
        <meshStandardMaterial color="#23484d" roughness={0.22} metalness={0.18} transparent opacity={0.86} />
      </mesh>
      <mesh position={[-66, -0.45, -52]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[12.5, 24]} />
        <meshStandardMaterial color="#28585e" roughness={0.2} metalness={0.15} transparent opacity={0.85} />
      </mesh>
      <mesh position={[0, -0.25, 88]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[9.2, 24]} />
        <meshStandardMaterial color="#2e7e7a" emissive="#1c4f4c" emissiveIntensity={0.45} roughness={0.18} transparent opacity={0.88} />
      </mesh>

      {/* 3. Walkable Waterfall Carved Ramp */}
      {BR_RAMPS.map((rp) => {
        const cx = (rp.x0 + rp.x1) * 0.5;
        const cy = (rp.y0 + rp.y1) * 0.5 - 0.2;
        const cz = (rp.z0 + rp.z1) * 0.5;
        const horiz = Math.hypot(rp.x1 - rp.x0, rp.z1 - rp.z0);
        const dy = rp.y1 - rp.y0;
        const len = Math.hypot(horiz, dy);
        const pitch = Math.atan2(dy, horiz);
        const yaw = Math.atan2(rp.x1 - rp.x0, rp.z1 - rp.z0);
        return (
          <group key={rp.id} position={[cx, cy, cz]} rotation={[0, yaw, 0]}>
            <mesh rotation={[-pitch, 0, 0]} receiveShadow>
              <boxGeometry args={[rp.halfWidth * 2, 0.4, len + 0.6]} />
              <meshStandardMaterial color="#585b60" roughness={0.92} />
            </mesh>
          </group>
        );
      })}

      {/* 4. Stage B & C Chunk-Loaded Blender Draco GLB Zones (active zone + direct neighbours only!) */}
      <Suspense fallback={null}>
        {BR_ZONES.map((z) => (
          <ZoneChunk key={z.id} zone={z} visible={visibleChunks.has(z.id)} bridgeCut={bridgeCut} />
        ))}
      </Suspense>

      {/* 5. High Pass Wind Snow Drift (0 draw calls outside High Pass) */}
      <HighPassWindParticles active={activeZoneId === 'highpass'} />
    </group>
  );
}

Object.values(ZONE_FILES).forEach((url) => useGLTF.preload(url, DRACO_URL));
