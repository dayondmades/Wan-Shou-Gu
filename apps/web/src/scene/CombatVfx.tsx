import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const TRAIL_SEGMENTS = 14;
const PARTICLE_POOL = 48;

export interface CombatVfxHandle {
  /** Record a live world-space staff segment (inner -> tip) while swinging */
  pushTrailSample: (inner: THREE.Vector3, tip: THREE.Vector3) => void;
  /** Spawn golden hit sparks at world position */
  spawnSparks: (origin: THREE.Vector3, count?: number, heavy?: boolean) => void;
  /** Spawn warm tan ground dust burst at world position */
  spawnDust: (origin: THREE.Vector3, count?: number, spread?: number) => void;
  /** Trigger expanding golden ring shockwave at world ground position (strike_3 finisher) */
  triggerShockwave: (origin: THREE.Vector3) => void;
}

interface TrailSample {
  inner: THREE.Vector3;
  tip: THREE.Vector3;
  age: number;
  maxAge: number;
  active: boolean;
}

interface PooledParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  r: number;
  g: number;
  b: number;
  gravity: number;
  active: boolean;
}

function createSoftCircleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.85)');
    grad.addColorStop(0.75, 'rgba(255, 255, 255, 0.20)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Pooled, budget-friendly combat VFX:
 * - 1 additive golden arc ribbon mesh (visible only while swinging/fading)
 * - 1 pooled Points set (48 soft round particles reused for sparks & dust; visible only when > 0 active)
 * - 1 additive ground ring shockwave mesh for strike_3 (visible only during burst)
 * Idle draw-call cost: 0.
 */
export const CombatVfx = forwardRef<CombatVfxHandle>(function CombatVfx(_, ref) {
  const ribbonMeshRef = useRef<THREE.Mesh>(null);
  const particlesRef = useRef<THREE.Points>(null);
  const shockwaveRef = useRef<THREE.Mesh>(null);
  const shockwaveMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const spriteTex = useMemo(() => createSoftCircleTexture(), []);

  useEffect(() => {
    return () => {
      spriteTex.dispose();
    };
  }, [spriteTex]);

  // --- 1. Golden Staff Arc Ribbon ---
  const trailSamplesRef = useRef<TrailSample[]>(
    Array.from({ length: TRAIL_SEGMENTS }, () => ({
      inner: new THREE.Vector3(),
      tip: new THREE.Vector3(),
      age: 1,
      maxAge: 0.19,
      active: false,
    }))
  );

  const ribbonGeom = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    const vertCount = TRAIL_SEGMENTS * 2;
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const indices: number[] = [];
    for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.setIndex(indices);
    return geom;
  }, []);

  // --- 2. Pooled Hit Sparks & Ground Dust (1 Points draw call) ---
  const poolRef = useRef<PooledParticle[]>(
    Array.from({ length: PARTICLE_POOL }, () => ({
      pos: new THREE.Vector3(0, -100, 0),
      vel: new THREE.Vector3(),
      age: 1,
      maxAge: 0.4,
      r: 1,
      g: 0.85,
      b: 0.4,
      gravity: 9.0,
      active: false,
    }))
  );

  const particleGeom = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    const positions = new Float32Array(PARTICLE_POOL * 3);
    const colors = new Float32Array(PARTICLE_POOL * 3);
    for (let i = 0; i < PARTICLE_POOL; i++) {
      positions[i * 3 + 1] = -100;
    }
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geom;
  }, []);

  // --- 3. Strike_3 Ring Shockwave ---
  const shockRef = useRef({
    active: false,
    age: 0,
    duration: 0.42,
    origin: new THREE.Vector3(),
  });

  useImperativeHandle(ref, () => ({
    pushTrailSample(inner: THREE.Vector3, tip: THREE.Vector3) {
      const samples = trailSamplesRef.current;
      // Shift older samples back
      for (let i = TRAIL_SEGMENTS - 1; i > 0; i--) {
        samples[i].inner.copy(samples[i - 1].inner);
        samples[i].tip.copy(samples[i - 1].tip);
        samples[i].age = samples[i - 1].age;
        samples[i].maxAge = samples[i - 1].maxAge;
        samples[i].active = samples[i - 1].active;
      }
      samples[0].inner.copy(inner);
      samples[0].tip.copy(tip);
      samples[0].age = 0;
      samples[0].maxAge = 0.19;
      samples[0].active = true;
    },

    spawnSparks(origin: THREE.Vector3, count = 14, heavy = false) {
      const pool = poolRef.current;
      let spawned = 0;
      for (let i = 0; i < PARTICLE_POOL && spawned < count; i++) {
        const p = pool[i];
        if (p.active) continue;
        p.active = true;
        p.age = 0;
        p.maxAge = heavy ? 0.34 + Math.random() * 0.20 : 0.22 + Math.random() * 0.14;
        p.pos.copy(origin);
        const theta = Math.random() * Math.PI * 2;
        const speed = (heavy ? 3.2 : 2.1) + Math.random() * (heavy ? 3.8 : 2.6);
        p.vel.set(
          Math.cos(theta) * speed,
          1.2 + Math.random() * (heavy ? 3.4 : 2.4),
          Math.sin(theta) * speed
        );
        // Bright gold-white to amber spark colors
        const hot = Math.random();
        p.r = 1.0;
        p.g = 0.72 + hot * 0.25;
        p.b = 0.22 + hot * 0.55;
        p.gravity = 9.5;
        spawned++;
      }
    },

    spawnDust(origin: THREE.Vector3, count = 16, spread = 2.6) {
      const pool = poolRef.current;
      let spawned = 0;
      for (let i = 0; i < PARTICLE_POOL && spawned < count; i++) {
        const p = pool[i];
        if (p.active) continue;
        p.active = true;
        p.age = 0;
        p.maxAge = 0.38 + Math.random() * 0.24;
        const angle = Math.random() * Math.PI * 2;
        const rad = 0.15 + Math.random() * 0.45;
        p.pos.set(
          origin.x + Math.cos(angle) * rad,
          origin.y + 0.08 + Math.random() * 0.12,
          origin.z + Math.sin(angle) * rad
        );
        const speed = 0.8 + Math.random() * spread;
        p.vel.set(
          Math.cos(angle) * speed,
          0.55 + Math.random() * 1.15,
          Math.sin(angle) * speed
        );
        // Warm valley tan dust
        p.r = 0.82;
        p.g = 0.70;
        p.b = 0.52;
        p.gravity = 1.8;
        spawned++;
      }
    },

    triggerShockwave(origin: THREE.Vector3) {
      shockRef.current.active = true;
      shockRef.current.age = 0;
      shockRef.current.origin.copy(origin);
    },
  }));

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);

    // 1. Update golden arc trail ribbon
    const samples = trailSamplesRef.current;
    let activeTrailCount = 0;
    const rPos = ribbonGeom.attributes.position as THREE.BufferAttribute;
    const rCol = ribbonGeom.attributes.color as THREE.BufferAttribute;

    let lastValidIdx = -1;
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const s = samples[i];
      if (s.active) {
        s.age += dt;
        if (s.age >= s.maxAge) {
          s.active = false;
        } else {
          activeTrailCount++;
          lastValidIdx = i;
        }
      }
    }

    if (ribbonMeshRef.current) {
      if (activeTrailCount < 2) {
        ribbonMeshRef.current.visible = false;
      } else {
        ribbonMeshRef.current.visible = true;
        for (let i = 0; i < TRAIL_SEGMENTS; i++) {
          const src = samples[i].active ? samples[i] : samples[Math.min(i, lastValidIdx)];
          const life = samples[i].active ? Math.max(0, 1 - src.age / src.maxAge) : 0;
          const tailFade = 1 - i / (TRAIL_SEGMENTS - 1);
          const intensity = life * tailFade;

          const vInner = i * 2;
          const vTip = vInner + 1;
          rPos.setXYZ(vInner, src.inner.x, src.inner.y, src.inner.z);
          rPos.setXYZ(vTip, src.tip.x, src.tip.y, src.tip.z);

          // Inner edge softer amber, outer tip bright golden-white
          rCol.setXYZ(vInner, 1.0 * intensity * 0.55, 0.62 * intensity * 0.55, 0.14 * intensity * 0.55);
          rCol.setXYZ(vTip, 1.0 * intensity, 0.88 * intensity, 0.45 * intensity);
        }
        rPos.needsUpdate = true;
        rCol.needsUpdate = true;
      }
    }

    // 2. Update pooled sparks & dust
    const pool = poolRef.current;
    let activeParticles = 0;
    const pPos = particleGeom.attributes.position as THREE.BufferAttribute;
    const pCol = particleGeom.attributes.color as THREE.BufferAttribute;

    for (let i = 0; i < PARTICLE_POOL; i++) {
      const p = pool[i];
      if (!p.active) {
        pPos.setXYZ(i, 0, -100, 0);
        pCol.setXYZ(i, 0, 0, 0);
        continue;
      }
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        pPos.setXYZ(i, 0, -100, 0);
        pCol.setXYZ(i, 0, 0, 0);
        continue;
      }
      activeParticles++;
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      const fade = 1 - p.age / p.maxAge;
      pPos.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
      pCol.setXYZ(i, p.r * fade, p.g * fade, p.b * fade);
    }

    if (particlesRef.current) {
      particlesRef.current.visible = activeParticles > 0;
      if (activeParticles > 0) {
        pPos.needsUpdate = true;
        pCol.needsUpdate = true;
      }
    }

    // 3. Update strike_3 ring shockwave
    const shock = shockRef.current;
    if (shockwaveRef.current && shockwaveMatRef.current) {
      if (!shock.active) {
        shockwaveRef.current.visible = false;
      } else {
        shock.age += dt;
        const t = shock.age / shock.duration;
        if (t >= 1) {
          shock.active = false;
          shockwaveRef.current.visible = false;
        } else {
          shockwaveRef.current.visible = true;
          shockwaveRef.current.position.set(shock.origin.x, shock.origin.y + 0.09, shock.origin.z);
          const easeOut = 1 - Math.pow(1 - t, 3);
          const scale = 0.35 + easeOut * 2.55;
          shockwaveRef.current.scale.set(scale, scale, 1);
          shockwaveMatRef.current.opacity = (1 - t) * 0.92;
        }
      }
    }
  });

  return (
    <group>
      {/* 1. Golden staff arc trail ribbon */}
      <mesh ref={ribbonMeshRef} geometry={ribbonGeom} visible={false} frustumCulled={false}>
        <meshBasicMaterial
          vertexColors
          transparent
          opacity={0.95}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* 2. Pooled hit sparks & ground dust */}
      <points ref={particlesRef} geometry={particleGeom} visible={false} frustumCulled={false}>
        <pointsMaterial
          vertexColors
          map={spriteTex}
          alphaTest={0.01}
          size={0.28}
          transparent
          opacity={0.95}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          sizeAttenuation
        />
      </points>

      {/* 3. Strike_3 expanding golden ring shockwave */}
      <mesh ref={shockwaveRef} rotation={[-Math.PI / 2, 0, 0]} visible={false} frustumCulled={false}>
        <ringGeometry args={[0.62, 0.96, 32]} />
        <meshBasicMaterial
          ref={shockwaveMatRef}
          color="#ffe078"
          transparent
          opacity={0.9}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
});
