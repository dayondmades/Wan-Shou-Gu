import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BRIDGE_CONFIG,
  CLIMB_LEDGE,
  CLIMBABLES,
  FENCE_PLACEMENTS,
  getGroundHeight,
  getPathCenterX,
  getPathFactor,
  LANTERN_PLACEMENTS,
  ROCK_PLACEMENTS,
  SHRINE_POS,
  SPRING_POS,
} from './terrain';
import { useGameStore } from '../store';
import { useStoryStore } from '../story/flags';

const ENV_KIT_URL = '/models/env-kit.glb';
const DRACO_URL = 'https://www.gstatic.com/draco/v1/decoders/';

// --- Golden-hour Sky Dome Gradient Shader (with warm valley height-mist band) ---
const skyVertexShader = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const skyFragmentShader = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec3 dir = normalize(vWorldPos);
    float h = clamp(dir.y, 0.0, 1.0);
    // Crisp bright morning daylight: airy pale mist -> clear sky blue -> warm daylight sun
    vec3 mistBand = vec3(0.84, 0.87, 0.88);
    vec3 horizon  = vec3(0.95, 0.90, 0.80);
    vec3 midSky   = vec3(0.60, 0.74, 0.86);
    vec3 zenith   = vec3(0.32, 0.52, 0.76);
    vec3 col = mix(mistBand, horizon, smoothstep(0.0, 0.10, h));
    col = mix(col, midSky, smoothstep(0.08, 0.34, h));
    col = mix(col, zenith, smoothstep(0.30, 0.84, h));

    vec3 sunDir = normalize(vec3(-0.62, 0.36, -0.68));
    float sunAmt = max(dot(dir, sunDir), 0.0);
    col += vec3(1.0, 0.92, 0.74) * pow(sunAmt, 10.0) * 0.52;
    col += vec3(1.0, 0.98, 0.90) * pow(sunAmt, 140.0) * 1.05;

    gl_FragColor = vec4(col, 1.0);
  }
`;

// --- Animated Glowing Turquoise-Gold Spring Water Shader ---
const waterVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const waterFragmentShader = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float ripple1 = sin(r * 18.0 - uTime * 1.9 + sin(atan(p.y, p.x) * 4.0 + uTime * 0.6) * 0.6);
    float ripple2 = cos((p.x * 6.0 + p.y * 5.0) + uTime * 1.1) * sin((p.x * 4.0 - p.y * 7.0) - uTime * 0.9);
    float shimmer = smoothstep(0.35, 0.95, ripple1 * 0.55 + ripple2 * 0.45);

    vec3 deepTeal   = vec3(0.07, 0.52, 0.56);
    vec3 brightTurq = vec3(0.18, 0.93, 0.87);
    vec3 spiritGold = vec3(1.00, 0.86, 0.42);

    float centerGlow = 1.0 - smoothstep(0.0, 0.86, r);
    vec3 col = mix(deepTeal, brightTurq, 0.40 + centerGlow * 0.60);
    col = mix(col, spiritGold, shimmer * (0.48 + 0.42 * centerGlow));

    float rimFoam = smoothstep(0.76, 0.98, r);
    col = mix(col, vec3(0.92, 0.99, 0.95), rimFoam * 0.52);

    float alpha = 1.0 - smoothstep(0.86, 1.0, r);
    gl_FragColor = vec4(col * 1.25, alpha * 0.94);
  }
`;

// --- Bright White-Turquoise Scrolling Waterfall Shader ---
const waterfallVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const waterfallFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 uv1 = vec2(vUv.x, fract(vUv.y + uTime * 0.72));
    vec2 uv2 = vec2(vUv.x * 1.18 + 0.12, fract(vUv.y * 1.35 + uTime * 1.05));
    vec4 s1 = texture2D(uMap, uv1);
    vec4 s2 = texture2D(uMap, uv2);
    // Crisp bright white cascade with subtle turquoise depth
    vec3 col = mix(s1.rgb, s2.rgb, 0.45) * 1.42 + vec3(0.12, 0.14, 0.15);

    float sideFade = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.82, 1.0, vUv.x));
    float topFade  = 1.0 - smoothstep(0.88, 1.0, vUv.y);
    float botFade  = smoothstep(0.0, 0.16, vUv.y);
    float alpha = clamp((s1.a * 0.78 + s2.a * 0.55) * sideFade * topFade * botFade, 0.0, 0.96);
    if (alpha < 0.02) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

// --- Soft Additive Sun Shaft Shader ---
const shaftVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const shaftFragmentShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    float edgeFade = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.6);
    float vertFade = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
    float alpha = edgeFade * vertFade * 0.14;
    gl_FragColor = vec4(vec3(1.0, 0.88, 0.60), alpha);
  }
`;

function seededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface TransformItem {
  x: number;
  y: number;
  z: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

interface PrimitiveDef {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

function getKitPrimitives(root: THREE.Object3D, name: string): PrimitiveDef[] {
  const node = root.getObjectByName(name);
  if (!node) return [];
  const prims: PrimitiveDef[] = [];
  if ((node as THREE.Mesh).isMesh) {
    const m = node as THREE.Mesh;
    prims.push({ geometry: m.geometry, material: m.material as THREE.Material });
  } else {
    node.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        prims.push({ geometry: m.geometry, material: m.material as THREE.Material });
      }
    });
  }
  return prims;
}

/** Merge multiple transformed copies of geometries sharing one material into 1 draw call! */
function buildMergedGeometry(
  batches: Array<{ geom: THREE.BufferGeometry | undefined; items: TransformItem[] }>
): THREE.BufferGeometry | null {
  const clones: THREE.BufferGeometry[] = [];
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3();

  for (const b of batches) {
    if (!b.geom || b.items.length === 0) continue;
    // Normalize to non-indexed with identical attributes (position, normal, uv)
    const base = b.geom.index ? b.geom.toNonIndexed() : b.geom.clone();
    // Strip any mismatched extra attributes so mergeGeometries never fails
    for (const key of Object.keys(base.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        base.deleteAttribute(key);
      }
    }
    if (!base.attributes.normal) base.computeVertexNormals();

    for (const it of b.items) {
      const g = base.clone();
      pos.set(it.x, it.y, it.z);
      euler.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0);
      quat.setFromEuler(euler);
      scale.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
      mat4.compose(pos, quat, scale);
      g.applyMatrix4(mat4);
      clones.push(g);
    }
    base.dispose();
  }

  if (clones.length === 0) return null;
  const merged = mergeGeometries(clones, false);
  clones.forEach((g) => g.dispose());
  return merged;
}

function InstancedKitPiece({
  primitives,
  items,
  castShadow = true,
  receiveShadow = true,
}: {
  primitives: PrimitiveDef[];
  items: TransformItem[];
  castShadow?: boolean;
  receiveShadow?: boolean;
}) {
  const refs = useRef<Array<THREE.InstancedMesh | null>>([]);

  useEffect(() => {
    if (items.length === 0) return;
    const dummy = new THREE.Object3D();
    for (let p = 0; p < primitives.length; p++) {
      const im = refs.current[p];
      if (!im) continue;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0);
        dummy.scale.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
    }
  }, [primitives, items]);

  if (primitives.length === 0 || items.length === 0) return null;

  return (
    <>
      {primitives.map((prim, idx) => (
        <instancedMesh
          key={idx}
          ref={(el) => {
            refs.current[idx] = el;
          }}
          args={[prim.geometry, prim.material, items.length]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
          frustumCulled={false}
        />
      ))}
    </>
  );
}

function createSoftGlowTexture(r: number, g: number, b: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1.0)`);
    grad.addColorStop(0.32, `rgba(${r}, ${g}, ${b}, 0.72)`);
    grad.addColorStop(0.7, `rgba(${r}, ${g}, ${b}, 0.18)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

const SHAFT_PLACEMENTS = [
  { x: -7.5, y: 5.8, z: -6.0, rx: 0.32, ry: 0.2, rz: -0.52, sx: 2.6, sy: 14.5, sz: 2.6 },
  { x: -2.0, y: 6.0, z: -11.5, rx: 0.34, ry: 0.1, rz: -0.50, sx: 3.1, sy: 15.0, sz: 3.1 },
  { x: 4.2, y: 5.6, z: -4.5, rx: 0.30, ry: -0.1, rz: -0.54, sx: 2.4, sy: 14.0, sz: 2.4 },
  { x: -5.2, y: 5.5, z: 2.2, rx: 0.32, ry: 0.15, rz: -0.52, sx: 2.5, sy: 13.5, sz: 2.5 },
];

const POLLEN_COUNT = 150;
const MIST_COUNT = 46;

export function ValleyScene() {
  const kitGltf = useGLTF(ENV_KIT_URL, DRACO_URL);
  const xpPickupCollected = useGameStore((s) => s.xpPickupCollected);
  const screenMode = useStoryStore((s) => s.screenMode);
  const lowQuality = useStoryStore((s) => s.lowQuality);

  const [waterfallTex, karst1, karst2, karst3] = useLoader(THREE.TextureLoader, [
    '/textures/env/env_waterfall_albedo.png',
    '/textures/env/karst_layer_1.png',
    '/textures/env/karst_layer_2.png',
    '/textures/env/karst_layer_3.png',
  ]);

  const waterMatRef = useRef<THREE.ShaderMaterial>(null);
  const waterfallMatRef = useRef<THREE.ShaderMaterial>(null);
  const shaftsRef = useRef<THREE.InstancedMesh>(null);
  const pollenRef = useRef<THREE.Points>(null);
  const mistRef = useRef<THREE.Points>(null);
  const lanternGlowRef = useRef<THREE.Points>(null);
  const xpOrbRef = useRef<THREE.Mesh>(null);
  const windUniformRef = useRef({ value: 0 });

  useEffect(() => {
    waterfallTex.wrapS = THREE.RepeatWrapping;
    waterfallTex.wrapT = THREE.RepeatWrapping;
    [karst1, karst2, karst3].forEach((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
    });
  }, [waterfallTex, karst1, karst2, karst3]);

  // Patch Mat_Foliage for gentle wind sway & boost Mat_EmissiveLantern glow
  useEffect(() => {
    const patched = new Set<THREE.Material>();
    kitGltf.scene.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if (!mat || patched.has(mat)) return;
      if (mat.name === 'Mat_Foliage') {
        patched.add(mat);
        mat.side = THREE.DoubleSide;
        mat.alphaTest = 0.45;
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uWindTime = windUniformRef.current;
          shader.vertexShader =
            'uniform float uWindTime;\n' +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
               float hMask = clamp(position.y / 6.0, 0.0, 1.0);
               float swayPhase = uWindTime * 1.45;
               #ifdef USE_INSTANCING
                 swayPhase += instanceMatrix[3][0] * 0.45 + instanceMatrix[3][2] * 0.35;
               #endif
               float swayAmt = sin(swayPhase) * 0.16 * hMask * hMask;
               transformed.x += swayAmt;
               transformed.z += cos(swayPhase * 0.8) * 0.08 * hMask * hMask;`
            );
        };
        mat.needsUpdate = true;
      } else if (mat.name === 'Mat_EmissiveLantern') {
        patched.add(mat);
        mat.emissive = new THREE.Color('#ffaa38');
        mat.emissiveIntensity = 2.6;
      }
    });
  }, [kitGltf.scene]);

  const kit = useMemo(() => {
    const s = kitGltf.scene;
    return {
      stepStraight: getKitPrimitives(s, 'Env_Step_Straight'),
      stepCurved: getKitPrimitives(s, 'Env_Step_Curved'),
      stepLanding: getKitPrimitives(s, 'Env_Step_Landing'),
      rock1: getKitPrimitives(s, 'Env_Rock_01'),
      rock2: getKitPrimitives(s, 'Env_Rock_02'),
      rock3: getKitPrimitives(s, 'Env_Rock_03'),
      rock4: getKitPrimitives(s, 'Env_Rock_04'),
      rock5: getKitPrimitives(s, 'Env_Rock_05'),
      springRim: getKitPrimitives(s, 'Env_Spring_RimStone'),
      bamboo1: getKitPrimitives(s, 'Env_Bamboo_01'),
      bamboo2: getKitPrimitives(s, 'Env_Bamboo_02'),
      bamboo3: getKitPrimitives(s, 'Env_Bamboo_03'),
      bambooThick: getKitPrimitives(s, 'Env_Bamboo_Thick'),
      bambooLod2: getKitPrimitives(s, 'Env_Bamboo_LOD2'),
      shrine: getKitPrimitives(s, 'Env_Shrine'),
      bridge: getKitPrimitives(s, 'Env_Bridge'),
      fence: getKitPrimitives(s, 'Env_Fence'),
      ladder: getKitPrimitives(s, 'Env_Ladder'),
      lanternStone: getKitPrimitives(s, 'Env_Lantern_Stone'),
      banner: getKitPrimitives(s, 'Env_Banner_Pole'),
      waterfall: getKitPrimitives(s, 'Env_Waterfall'),
      fern: getKitPrimitives(s, 'Env_Fern_Tuft'),
      grass: getKitPrimitives(s, 'Env_Grass_Tuft'),
      flowers: getKitPrimitives(s, 'Env_Flower_Patch'),
    };
  }, [kitGltf.scene]);

  // 1. Subdivided valley terrain covering the full 190m x 190m Battle Royale arena (zero black void!)
  const groundGeom = useMemo(() => {
    const geom = new THREE.PlaneGeometry(190, 190, 112, 112);
    geom.rotateX(-Math.PI / 2);
    const pos = geom.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    // Bright natural morning daylight palette: sunlit sage-olive grass + warm light-tan path + rocky patches
    const grassRich = new THREE.Color('#5a7a4d');
    const grassSunlit = new THREE.Color('#7fa062');
    const dirtTan = new THREE.Color('#c8b494');
    const shoreStone = new THREE.Color('#9ca09c');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getGroundHeight(x, z);
      pos.setY(i, y);

      const n = (Math.sin(x * 0.22) * Math.cos(z * 0.22) + 1) * 0.5;
      tmp.copy(grassRich).lerp(grassSunlit, n);

      // Subtle warm stone/rocky hillside tint in outer zones (Mill Ruins, High Pass, Cliffs)
      const rockPatch = Math.max(0, Math.sin(x * 0.09 + 1.2) * Math.cos(z * 0.08 - 0.7) - 0.45) * 1.4;
      if (rockPatch > 0) {
        tmp.lerp(shoreStone, Math.min(0.65, rockPatch));
      }

      const pathW = getPathFactor(x, z);
      if (pathW > 0) {
        tmp.lerp(dirtTan, pathW * 0.88);
      }

      const dSpring = Math.hypot(x - SPRING_POS.x, z - SPRING_POS.z);
      if (dSpring < SPRING_POS.radius + 1.8) {
        const shoreW = Math.max(0, 1 - Math.abs(dSpring - SPRING_POS.radius) / 2.2);
        tmp.lerp(shoreStone, shoreW * 0.62);
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();
    return geom;
  }, []);

  // 2. Layout & Static Prop Merging (drops draw calls from 65 -> ~46!)
  const layout = useMemo(() => {
    const rand = seededRandom(2026);

    // A) Winding warm-grey stone-step path
    const stepsStraight: TransformItem[] = [];
    const stepsCurved: TransformItem[] = [];
    const stepsLanding: TransformItem[] = [];

    for (let z = 8.0; z >= -4.8; z -= 1.6) {
      const cx = getPathCenterX(z);
      const nextCx = getPathCenterX(z - 1.6);
      const yaw = Math.atan2(nextCx - cx, -1.6) + Math.PI;
      const y = getGroundHeight(cx, z) - 0.12;
      const item: TransformItem = { x: cx, y, z, ry: yaw, sx: 1.05, sy: 0.72, sz: 1.05 };
      if (Math.abs(nextCx - cx) > 0.22) stepsCurved.push(item);
      else stepsStraight.push(item);
    }
    stepsLanding.push(
      { x: 2.3, y: getGroundHeight(2.3, -6.5) - 0.10, z: -6.5, ry: 0.28, sx: 1.15, sy: 0.8, sz: 1.15 },
      { x: 0.2, y: getGroundHeight(0.2, -5.8) - 0.12, z: -5.8, ry: -0.1, sx: 1.05, sy: 0.75, sz: 1.05 },
      // Flat mossy stone landing slab forming the walkable top of the Climb Ledge test spot!
      { x: CLIMB_LEDGE.x, y: CLIMB_LEDGE.topY - 0.22, z: CLIMB_LEDGE.z, ry: 0, sx: 1.38, sy: 1.1, sz: 1.48 }
    );

    // B) Rocks, waterfall cliff wall & climb-ledge rocky base
    const rocks1: TransformItem[] = [];
    const rocks2: TransformItem[] = [];
    const rocks3: TransformItem[] = [];
    const rocks4: TransformItem[] = [];
    const rocks5: TransformItem[] = [];

    ROCK_PLACEMENTS.forEach((rk, i) => {
      const y = getGroundHeight(rk.x, rk.z) - 0.22;
      const it: TransformItem = {
        x: rk.x,
        y,
        z: rk.z,
        ry: rk.ry,
        sx: rk.sx * 0.75,
        sy: rk.sy * 0.85,
        sz: rk.sz * 0.75,
      };
      const bucket = i % 5;
      if (bucket === 0) rocks1.push(it);
      else if (bucket === 1) rocks2.push(it);
      else if (bucket === 2) rocks3.push(it);
      else if (bucket === 3) rocks4.push(it);
      else rocks5.push(it);
    });

    // Waterfall cliff wall (rough grey rock with moss streaks)
    const cliffRocks: Array<{ type: 1 | 2 | 3; x: number; z: number; sx: number; sy: number; sz: number; ry: number }> = [
      { type: 2, x: -2.6, z: -15.4, sx: 1.9, sy: 3.1, sz: 1.7, ry: 0.4 },
      { type: 2, x: 2.7, z: -15.3, sx: 2.0, sy: 3.2, sz: 1.8, ry: 1.9 },
      { type: 2, x: 0.0, z: -16.6, sx: 3.0, sy: 3.4, sz: 2.0, ry: 0.9 },
      { type: 1, x: -2.0, z: -14.2, sx: 1.25, sy: 1.15, sz: 1.1, ry: 0.8 },
      { type: 1, x: 2.1, z: -14.1, sx: 1.30, sy: 1.10, sz: 1.15, ry: 2.2 },
      { type: 3, x: -5.0, z: -16.2, sx: 2.2, sy: 2.6, sz: 1.9, ry: 1.2 },
      { type: 3, x: 5.4, z: -15.8, sx: 2.3, sy: 2.4, sz: 1.8, ry: 2.7 },
      // Climbable rocky ledge supporting pedestal (Spring Path test spot!)
      { type: 2, x: CLIMB_LEDGE.x - 0.5, z: CLIMB_LEDGE.z - 0.5, sx: 1.55, sy: 1.65, sz: 1.55, ry: 0.3 },
      { type: 2, x: CLIMB_LEDGE.x + 0.6, z: CLIMB_LEDGE.z + 0.5, sx: 1.55, sy: 1.62, sz: 1.55, ry: 1.8 },
      { type: 2, x: CLIMB_LEDGE.x + 0.5, z: CLIMB_LEDGE.z - 0.6, sx: 1.45, sy: 1.60, sz: 1.45, ry: 2.4 },
      { type: 2, x: CLIMB_LEDGE.x - 0.6, z: CLIMB_LEDGE.z + 0.6, sx: 1.45, sy: 1.60, sz: 1.45, ry: 0.9 },
    ];
    for (const c of cliffRocks) {
      const it: TransformItem = {
        x: c.x,
        y: getGroundHeight(c.x, c.z) - 0.35,
        z: c.z,
        ry: c.ry,
        sx: c.sx,
        sy: c.sy,
        sz: c.sz,
      };
      if (c.type === 1) rocks1.push(it);
      else if (c.type === 2) rocks2.push(it);
      else rocks3.push(it);
    }

    const springRim: TransformItem[] = [];
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + 0.25;
      // Leave western outlet gap clear for stream & bridge
      if (Math.abs(ang - Math.PI) < 0.55) continue;
      const rx = SPRING_POS.x + Math.cos(ang) * (SPRING_POS.radius + 0.15);
      const rz = SPRING_POS.z + Math.sin(ang) * (SPRING_POS.radius + 0.15);
      springRim.push({
        x: rx,
        y: getGroundHeight(rx, rz) - 0.12,
        z: rz,
        ry: -ang + Math.PI * 0.5,
        sx: 1.05,
        sy: 0.95,
        sz: 1.05,
      });
    }

    // C) Dense Instanced Bamboo Groves + LOD2 Ring
    const bamboo1: TransformItem[] = [];
    const bamboo2: TransformItem[] = [];
    const bamboo3: TransformItem[] = [];
    const bambooThick: TransformItem[] = [];
    const bambooLod2: TransformItem[] = [];

    const groveCenters = [
      { x: -5.2, z: 4.5, count: 16, rad: 3.3 },
      { x: -6.5, z: -0.5, count: 20, rad: 3.6 },
      { x: -8.8, z: -6.0, count: 16, rad: 3.2 },
      { x: -11.0, z: 2.0, count: 18, rad: 4.2 },
      { x: -12.0, z: -12.0, count: 16, rad: 4.0 },
      { x: 11.2, z: 3.5, count: 14, rad: 3.4 },
      { x: 11.4, z: -4.8, count: 14, rad: 3.5 },
      { x: 10.5, z: -13.0, count: 14, rad: 3.8 },
    ];

    for (const g of groveCenters) {
      for (let i = 0; i < g.count; i++) {
        const a = rand() * Math.PI * 2;
        const d = Math.sqrt(rand()) * g.rad;
        const x = g.x + Math.cos(a) * d;
        const z = g.z + Math.sin(a) * d;
        if (getPathFactor(x, z) > 0.12) continue;
        if (Math.hypot(x - SPRING_POS.x, z - SPRING_POS.z) < 5.6) continue;
        if (Math.hypot(x - SHRINE_POS.x, z - SHRINE_POS.z) < 3.6) continue;
        if (Math.hypot(x - BRIDGE_CONFIG.x, z - BRIDGE_CONFIG.z) < 3.8) continue;
        if (Math.hypot(x - CLIMB_LEDGE.x, z - CLIMB_LEDGE.z) < 3.4) continue;
        if (Math.hypot(x, z - 6.5) < 3.4) continue;

        const y = getGroundHeight(x, z) - 0.15;
        const sc = 0.85 + rand() * 0.35;
        const it: TransformItem = {
          x,
          y,
          z,
          rx: (rand() - 0.5) * 0.08,
          ry: rand() * Math.PI * 2,
          rz: (rand() - 0.5) * 0.08,
          sx: sc,
          sy: 0.88 + rand() * 0.32,
          sz: sc,
        };
        const rPick = rand();
        if (rPick < 0.35) bambooThick.push(it);
        else if (rPick < 0.68) bamboo1.push(it);
        else bamboo2.push(it);
      }
    }

    for (let i = 0; i < 85; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 16.5 + rand() * 11.0;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist - 3.0;
      if (z > 10 && Math.abs(x) < 4.5) continue;
      const y = getGroundHeight(x, z) - 0.2;
      const sc = 0.95 + rand() * 0.45;
      bambooLod2.push({
        x,
        y,
        z,
        ry: rand() * Math.PI * 2,
        sx: sc,
        sy: 0.9 + rand() * 0.4,
        sz: sc,
      });
    }

    // D) Rustic Wooden Fences, Walkable Bridge over Stream, Ladder & Banner (exact match with BOX_BARRIERS!)
    const fences: TransformItem[] = FENCE_PLACEMENTS.map((f) => ({
      x: f.x,
      y: getGroundHeight(f.x, f.z) - 0.06,
      z: f.z,
      ry: f.ry,
    }));

    const ladderClimb = CLIMBABLES[0];
    const ladders: TransformItem[] = [
      {
        x: ladderClimb.x,
        y: getGroundHeight(ladderClimb.x, ladderClimb.z) - 0.15,
        z: ladderClimb.z,
        ry: Math.PI * 0.5, // rungs face west (-X) toward the Spring Path
        sx: 1.0,
        sy: 0.92,
        sz: 1.0,
      },
    ];

    const bridges: TransformItem[] = [
      {
        x: BRIDGE_CONFIG.x,
        y: BRIDGE_CONFIG.baseY,
        z: BRIDGE_CONFIG.z,
        ry: 0,
        sx: 1.0,
        sy: 1.0,
        sz: 1.0,
      },
    ];

    const banners: TransformItem[] = [
      { x: 3.6, y: getGroundHeight(3.6, -4.4) - 0.05, z: -4.4, ry: -0.45, sx: 1.0, sy: 1.0, sz: 1.0 },
    ];

    // E) Stone Lanterns (exact match with COLLIDERS!)
    const lanterns: TransformItem[] = LANTERN_PLACEMENTS.map((l) => ({
      x: l.x,
      y: l.y !== null ? l.y : getGroundHeight(l.x, l.z) - 0.05,
      z: l.z,
      ry: l.ry,
    }));

    const glowPositions: THREE.Vector3[] = lanterns.map(
      (l) => new THREE.Vector3(l.x, l.y + 1.38, l.z)
    );
    const shrineY = getGroundHeight(SHRINE_POS.x, SHRINE_POS.z) - 0.08;
    const shrineRotY = -0.58;
    const cosS = Math.cos(shrineRotY);
    const sinS = Math.sin(shrineRotY);
    for (const lx of [-1.75, 1.75]) {
      const lz = 1.78;
      glowPositions.push(
        new THREE.Vector3(
          SHRINE_POS.x + lx * cosS + lz * sinS,
          shrineY + 2.75,
          SHRINE_POS.z - lx * sinS + lz * cosS
        )
      );
    }

    // F) Ground Foliage (merged into 1 static foliage draw call!)
    const ferns: TransformItem[] = [];
    const grasses: TransformItem[] = [];
    const flowers: TransformItem[] = [];
    for (let i = 0; i < 95; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 2.6 + rand() * 14.0;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist - 2.0;
      if (getPathFactor(x, z) > 0.48) continue;
      if (Math.hypot(x - SPRING_POS.x, z - SPRING_POS.z) < SPRING_POS.radius + 0.6) continue;
      if (Math.hypot(x - SHRINE_POS.x, z - SHRINE_POS.z) < 2.6) continue;
      if (Math.hypot(x - BRIDGE_CONFIG.x, z - BRIDGE_CONFIG.z) < 3.2) continue;
      if (Math.hypot(x - CLIMB_LEDGE.x, z - CLIMB_LEDGE.z) < 2.8) continue;
      const y = getGroundHeight(x, z) - 0.04;
      const sc = 0.75 + rand() * 0.55;
      const it: TransformItem = { x, y, z, ry: rand() * Math.PI * 2, sx: sc, sy: sc, sz: sc };
      const p = rand();
      if (p < 0.40) ferns.push(it);
      else if (p < 0.76) grasses.push(it);
      else flowers.push(it);
    }

    // Merge static stone, wood, and ground foliage into 3 single draw calls!
    const mergedStone = buildMergedGeometry([
      { geom: kit.stepStraight[0]?.geometry, items: stepsStraight },
      { geom: kit.stepCurved[0]?.geometry, items: stepsCurved },
      { geom: kit.stepLanding[0]?.geometry, items: stepsLanding },
      { geom: kit.rock1[0]?.geometry, items: rocks1 },
      { geom: kit.rock2[0]?.geometry, items: rocks2 },
      { geom: kit.rock3[0]?.geometry, items: rocks3 },
      { geom: kit.rock4[0]?.geometry, items: rocks4 },
      { geom: kit.rock5[0]?.geometry, items: rocks5 },
      { geom: kit.springRim[0]?.geometry, items: springRim },
    ]);

    const mergedWood = buildMergedGeometry([
      { geom: kit.bridge[0]?.geometry, items: bridges },
      { geom: kit.fence[0]?.geometry, items: fences },
      { geom: kit.ladder[0]?.geometry, items: ladders },
      { geom: kit.banner[0]?.geometry, items: banners },
    ]);

    const mergedFoliage = buildMergedGeometry([
      { geom: kit.fern[0]?.geometry, items: ferns },
      { geom: kit.grass[0]?.geometry, items: grasses },
      { geom: kit.flowers[0]?.geometry, items: flowers },
      { geom: kit.bambooLod2[0]?.geometry, items: bambooLod2 },
    ]);

    return {
      mergedStone,
      mergedWood,
      mergedFoliage,
      stoneMat: kit.rock1[0]?.material,
      woodMat: kit.bridge[0]?.material,
      foliageMat: kit.fern[0]?.material,
      bamboo1,
      bamboo2,
      bamboo3,
      bambooThick,
      bambooLod2,
      lanterns,
      glowPositions,
      shrineTransform: [
        { x: SHRINE_POS.x, y: shrineY, z: SHRINE_POS.z, ry: shrineRotY, sx: 1.05, sy: 1.05, sz: 1.05 },
      ],
    };
  }, [kit]);

  useEffect(() => {
    return () => {
      layout.mergedStone?.dispose();
      layout.mergedWood?.dispose();
      layout.mergedFoliage?.dispose();
    };
  }, [layout.mergedStone, layout.mergedWood, layout.mergedFoliage]);

  const { pollenTex, mistTex, lanternGlowTex } = useMemo(() => {
    return {
      pollenTex: createSoftGlowTexture(255, 242, 184),
      mistTex: createSoftGlowTexture(242, 252, 250),
      lanternGlowTex: createSoftGlowTexture(255, 186, 82),
    };
  }, []);

  useEffect(() => {
    return () => {
      pollenTex.dispose();
      mistTex.dispose();
      lanternGlowTex.dispose();
    };
  }, [pollenTex, mistTex, lanternGlowTex]);

  const { pollenGeom, pollenSeeds } = useMemo(() => {
    const rand = seededRandom(4242);
    const positions = new Float32Array(POLLEN_COUNT * 3);
    const seeds = new Float32Array(POLLEN_COUNT * 3);
    for (let i = 0; i < POLLEN_COUNT; i++) {
      const px = (rand() - 0.5) * 32;
      const pz = (rand() - 0.5) * 32 - 3;
      const py = getGroundHeight(px, pz) + 0.4 + rand() * 5.2;
      positions[i * 3] = px;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = pz;
      seeds[i * 3] = rand() * Math.PI * 2;
      seeds[i * 3 + 1] = 0.4 + rand() * 0.6;
      seeds[i * 3 + 2] = py;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { pollenGeom: geom, pollenSeeds: seeds };
  }, []);

  // Stronger billowing mist at the waterfall base + steaming spring surface
  const { mistGeom, mistSeeds } = useMemo(() => {
    const rand = seededRandom(9911);
    const positions = new Float32Array(MIST_COUNT * 3);
    const seeds = new Float32Array(MIST_COUNT * 4);
    for (let i = 0; i < MIST_COUNT; i++) {
      const isBase = i < 32;
      const mx = isBase ? (rand() - 0.5) * 4.6 : SPRING_POS.x + (rand() - 0.5) * 7.0;
      const mz = isBase ? -14.1 + (rand() - 0.5) * 1.8 : SPRING_POS.z + (rand() - 0.5) * 5.6;
      const my = isBase ? -0.15 + rand() * 1.35 : -0.05 + rand() * 0.7;
      positions[i * 3] = mx;
      positions[i * 3 + 1] = my;
      positions[i * 3 + 2] = mz;
      seeds[i * 4] = mx;
      seeds[i * 4 + 1] = my;
      seeds[i * 4 + 2] = mz;
      seeds[i * 4 + 3] = rand() * Math.PI * 2;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { mistGeom: geom, mistSeeds: seeds };
  }, []);

  const lanternGlowGeom = useMemo(() => {
    const positions = new Float32Array(layout.glowPositions.length * 3);
    layout.glowPositions.forEach((p, i) => {
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;
    });
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geom;
  }, [layout.glowPositions]);

  useEffect(() => {
    if (!shaftsRef.current) return;
    const dummy = new THREE.Object3D();
    SHAFT_PLACEMENTS.forEach((sh, i) => {
      dummy.position.set(sh.x, sh.y, sh.z);
      dummy.rotation.set(sh.rx, sh.ry, sh.rz);
      dummy.scale.set(sh.sx, sh.sy, sh.sz);
      dummy.updateMatrix();
      shaftsRef.current!.setMatrixAt(i, dummy.matrix);
    });
    shaftsRef.current.instanceMatrix.needsUpdate = true;
  }, []);

  const waterUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);
  const waterfallUniforms = useMemo(
    () => ({
      uMap: { value: waterfallTex },
      uTime: { value: 0 },
    }),
    [waterfallTex]
  );

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    windUniformRef.current.value = t;

    if (waterMatRef.current) waterMatRef.current.uniforms.uTime.value += dt;
    if (waterfallMatRef.current) waterfallMatRef.current.uniforms.uTime.value += dt;

    if (xpOrbRef.current && !xpPickupCollected) {
      xpOrbRef.current.rotation.y = t * 2.2;
      xpOrbRef.current.position.y = CLIMB_LEDGE.xpPos.y + Math.sin(t * 3.0) * 0.14;
    }

    if (pollenRef.current) {
      const posAttr = pollenRef.current.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < POLLEN_COUNT; i++) {
        const phase = pollenSeeds[i * 3];
        const speed = pollenSeeds[i * 3 + 1];
        const baseY = pollenSeeds[i * 3 + 2];
        let x = posAttr.getX(i) + Math.sin(t * 0.35 * speed + phase) * dt * 0.22;
        let z = posAttr.getZ(i) + Math.cos(t * 0.28 * speed + phase) * dt * 0.18;
        const y = baseY + Math.sin(t * 0.65 * speed + phase) * 0.35;
        if (x > 16) x = -16;
        if (x < -16) x = 16;
        if (z > 13) z = -19;
        if (z < -19) z = 13;
        posAttr.setXYZ(i, x, y, z);
      }
      posAttr.needsUpdate = true;
    }

    if (mistRef.current) {
      const posAttr = mistRef.current.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < MIST_COUNT; i++) {
        const bx = mistSeeds[i * 4];
        const by = mistSeeds[i * 4 + 1];
        const bz = mistSeeds[i * 4 + 2];
        const ph = mistSeeds[i * 4 + 3];
        const cycle = (t * 0.42 + ph) % 1.0;
        const mx = bx + Math.sin(t * 0.8 + ph) * 0.52;
        const my = by + cycle * 1.15;
        const mz = bz + Math.cos(t * 0.65 + ph) * 0.40;
        posAttr.setXYZ(i, mx, my, mz);
      }
      posAttr.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* Airy daylight valley mist */}
      <fogExp2 attach="fog" args={['#ced8dc', 0.0112]} />

      {/* Golden-hour sky dome (expanded for 190m Battle Royale arena) */}
      <mesh scale={[185, 185, 185]} frustumCulled={false}>
        <sphereGeometry args={[1, 24, 16]} />
        <shaderMaterial
          vertexShader={skyVertexShader}
          fragmentShader={skyFragmentShader}
          side={THREE.BackSide}
          depthWrite={false}
        />
      </mesh>

      {/* 3 Layered Misty Karst Peak Backdrop Planes */}
      <mesh position={[0, 12.5, -46]} frustumCulled={false}>
        <planeGeometry args={[92, 42]} />
        <meshBasicMaterial map={karst1} transparent depthWrite={false} fog={false} opacity={0.94} />
      </mesh>
      <mesh position={[-6, 17.0, -64]} rotation={[0, 0.08, 0]} frustumCulled={false}>
        <planeGeometry args={[124, 56]} />
        <meshBasicMaterial map={karst2} transparent depthWrite={false} fog={false} opacity={0.86} />
      </mesh>
      <mesh position={[8, 22.0, -82]} rotation={[0, -0.06, 0]} frustumCulled={false}>
        <planeGeometry args={[156, 70]} />
        <meshBasicMaterial map={karst3} transparent depthWrite={false} fog={false} opacity={0.76} />
      </mesh>

      {/* Bright daylight hemisphere fill + warm morning sun */}
      <hemisphereLight args={['#e8f3fb', '#788c68', 1.65]} />
      <directionalLight
        position={[-26, 16.5, -24]}
        intensity={3.6}
        color="#ffebc8"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={2}
        shadow-camera-far={75}
        shadow-camera-left={-24}
        shadow-camera-right={24}
        shadow-camera-top={24}
        shadow-camera-bottom={-24}
        shadow-bias={-0.0005}
      />

      {/* Valley Ground */}
      <mesh geometry={groundGeom} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.92} metalness={0.0} />
      </mesh>

      {/* Glowing Turquoise-Gold Spring Pool + Western Outlet Stream under the Walkable Bridge */}
      <mesh position={[SPRING_POS.x, -0.18, SPRING_POS.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[SPRING_POS.radius, 36]} />
        <shaderMaterial
          ref={waterMatRef}
          vertexShader={waterVertexShader}
          fragmentShader={waterFragmentShader}
          uniforms={waterUniforms}
          transparent
          depthWrite={false}
        />
      </mesh>
      <mesh position={[-7.2, -0.22, BRIDGE_CONFIG.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[7.8, 3.2]} />
        <shaderMaterial
          vertexShader={waterVertexShader}
          fragmentShader={`
            uniform float uTime;
            varying vec2 vUv;
            void main() {
              vec2 p = (vUv - 0.5) * 2.0;
              float edgeY = 1.0 - smoothstep(0.45, 1.0, abs(p.y));
              float edgeX = 1.0 - smoothstep(0.65, 1.0, abs(p.x));
              float flow = sin(vUv.x * 16.0 + uTime * 2.2 + sin(vUv.y * 8.0) * 0.7) * 0.5 + 0.5;
              vec3 col = mix(vec3(0.08, 0.56, 0.60), vec3(0.24, 0.92, 0.88), 0.45 + flow * 0.45);
              col = mix(col, vec3(0.95, 0.98, 0.92), smoothstep(0.55, 0.95, abs(p.y)) * 0.4);
              float alpha = edgeY * edgeX * 0.88;
              if (alpha < 0.02) discard;
              gl_FragColor = vec4(col * 1.15, alpha);
            }
          `}
          uniforms={waterUniforms}
          transparent
          depthWrite={false}
        />
      </mesh>
      <pointLight
        position={[SPRING_POS.x, 1.4, SPRING_POS.z]}
        color="#4cf0dc"
        intensity={6.8}
        distance={15}
        decay={2}
      />

      {/* Bright, Wide White Cascading Waterfall */}
      {kit.waterfall[0] && (
        <mesh
          geometry={kit.waterfall[0].geometry}
          position={[0.0, -0.15, -14.5]}
          scale={[1.85, 1.32, 1.0]}
        >
          <shaderMaterial
            ref={waterfallMatRef}
            vertexShader={waterfallVertexShader}
            fragmentShader={waterfallFragmentShader}
            uniforms={waterfallUniforms}
            transparent
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* --- Merged Static Environment Props (3 draw calls total instead of 16!) --- */}
      {layout.mergedStone && layout.stoneMat && (
        <mesh geometry={layout.mergedStone} material={layout.stoneMat} castShadow receiveShadow />
      )}
      {layout.mergedWood && layout.woodMat && (
        <mesh geometry={layout.mergedWood} material={layout.woodMat} castShadow receiveShadow />
      )}
      {layout.mergedFoliage && layout.foliageMat && (
        <mesh geometry={layout.mergedFoliage} material={layout.foliageMat} />
      )}

      {/* --- Instanced Bamboo Groves (3 draw calls; LOD2 ring merged into mergedFoliage!) --- */}
      <InstancedKitPiece primitives={kit.bambooThick} items={layout.bambooThick} />
      <InstancedKitPiece primitives={kit.bamboo1} items={layout.bamboo1} />
      <InstancedKitPiece primitives={kit.bamboo2} items={layout.bamboo2} />

      {/* --- Elder's Spring Shrine & Stone Lanterns --- */}
      <InstancedKitPiece primitives={kit.shrine} items={layout.shrineTransform} />
      <InstancedKitPiece primitives={kit.lanternStone} items={layout.lanterns} />

      {/* Floating Golden XP Pickup atop the Climbable Ledge Shrine */}
      {!xpPickupCollected && (
        <mesh
          ref={xpOrbRef}
          position={[CLIMB_LEDGE.xpPos.x, CLIMB_LEDGE.xpPos.y, CLIMB_LEDGE.xpPos.z]}
        >
          <octahedronGeometry args={[0.32, 0]} />
          <meshStandardMaterial
            color="#ffe57f"
            emissive="#ffae2b"
            emissiveIntensity={1.8}
            roughness={0.2}
          />
        </mesh>
      )}

      {/* Soft Additive Sun Shafts */}
      <instancedMesh
        ref={shaftsRef}
        args={[undefined, undefined, SHAFT_PLACEMENTS.length]}
        frustumCulled={false}
      >
        <coneGeometry args={[1.0, 1.0, 14, 1, true]} />
        <shaderMaterial
          vertexShader={shaftVertexShader}
          fragmentShader={shaftFragmentShader}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </instancedMesh>

      {/* Toned-down drifting pollen (subtle on title/story screens) */}
      <points ref={pollenRef} geometry={pollenGeom} visible={!lowQuality}>
        <pointsMaterial
          color="#e8d8b0"
          map={pollenTex}
          alphaTest={0.01}
          size={screenMode === 'playing' ? 0.14 : 0.09}
          transparent
          opacity={screenMode === 'playing' ? 0.45 : 0.22}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          sizeAttenuation
        />
      </points>

      {/* Stronger Billowing Waterfall Base & Spring Mist */}
      <points ref={mistRef} geometry={mistGeom}>
        <pointsMaterial
          color="#dce6ea"
          map={mistTex}
          alphaTest={0.01}
          size={3.8}
          transparent
          opacity={0.56}
          depthWrite={false}
          sizeAttenuation
        />
      </points>

      {/* Lantern Glow Bloom Halos (disabled in Low quality mode) */}
      <points ref={lanternGlowRef} geometry={lanternGlowGeom} visible={!lowQuality}>
        <pointsMaterial
          color="#d9a452"
          map={lanternGlowTex}
          alphaTest={0.01}
          size={1.55}
          transparent
          opacity={0.48}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          sizeAttenuation
        />
      </points>
    </group>
  );
}

useGLTF.preload(ENV_KIT_URL, DRACO_URL);
