import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * Enemy attack telegraph color language (Wàn Shòu Gǔ combat):
 * - red    (duck)  -> high sweep; counter with duck_slide (Shift / Dodge)
 * - yellow (jump)  -> low sweep / ground wave; counter with jump (Space / Jump)
 * - purple (focus) -> spirit burst / unblockable; counter with much_focus (F / Focus)
 */
export type TelegraphKind = 'duck' | 'jump' | 'focus';

export interface TelegraphSpec {
  kind: TelegraphKind;
  color: string;
  hex: number;
  label: string;
  counterAction: 'duck_slide' | 'jump' | 'much_focus';
}

export const TELEGRAPH_SPECS: Record<TelegraphKind, TelegraphSpec> = {
  duck: {
    kind: 'duck',
    color: '#ff3b3b',
    hex: 0xff3b3b,
    label: 'Duck',
    counterAction: 'duck_slide',
  },
  jump: {
    kind: 'jump',
    color: '#ffd43b',
    hex: 0xffd43b,
    label: 'Jump',
    counterAction: 'jump',
  },
  focus: {
    kind: 'focus',
    color: '#b84dff',
    hex: 0xb84dff,
    label: 'Focus',
    counterAction: 'much_focus',
  },
};

interface TelegraphRingProps {
  kind: TelegraphKind;
  active: boolean;
  position?: [number, number, number];
  radius?: number;
}

/**
 * Lightweight 1-draw-call additive warning ring for future enemy telegraphs.
 * Automatically hidden (0 draw calls) when `active` is false.
 */
export function TelegraphRing({
  kind,
  active,
  position = [0, 0.08, 0],
  radius = 1.25,
}: TelegraphRingProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const spec = TELEGRAPH_SPECS[kind];

  useFrame((state) => {
    if (!meshRef.current) return;
    meshRef.current.visible = active;
    if (!active) return;
    const pulse = 1.0 + Math.sin(state.clock.elapsedTime * 16.0) * 0.08;
    meshRef.current.scale.set(pulse, pulse, 1);
  });

  return (
    <mesh
      ref={meshRef}
      position={position}
      rotation={[-Math.PI / 2, 0, 0]}
      visible={false}
    >
      <ringGeometry args={[radius * 0.72, radius, 32]} />
      <meshBasicMaterial
        color={spec.color}
        transparent
        opacity={0.85}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}
