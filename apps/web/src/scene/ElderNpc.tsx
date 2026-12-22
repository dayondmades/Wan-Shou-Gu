import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import { ELDER_POS, getGroundHeight } from './terrain';
import { useGameStore } from '../store';

export const MODEL_URL = '/models/elder-shiba.glb';
const DRACO_URL = 'https://www.gstatic.com/draco/v1/decoders/';

export function ElderNpc() {
  const gltf = useGLTF(MODEL_URL, DRACO_URL);
  const questDone = useGameStore((s) => s.questDone);
  const markerRef = useRef<THREE.Mesh>(null);

  const clonedScene = useMemo(() => {
    const clone = SkeletonUtils.clone(gltf.scene);
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    return clone;
  }, [gltf.scene]);

  const mixer = useMemo(() => new THREE.AnimationMixer(clonedScene), [clonedScene]);

  useEffect(() => {
    const idleClip = gltf.animations.find((c) => c.name === 'idle') || gltf.animations[0];
    if (idleClip) {
      const action = mixer.clipAction(idleClip);
      action.reset().play();
    }
    return () => {
      mixer.stopAllAction();
    };
  }, [gltf.animations, mixer]);

  useFrame((state, delta) => {
    mixer.update(Math.min(delta, 0.05));
    if (markerRef.current) {
      markerRef.current.position.y = 1.92 + Math.sin(state.clock.elapsedTime * 2.8) * 0.08;
      markerRef.current.rotation.y += delta * 1.5;
    }
  });

  const groundY = getGroundHeight(ELDER_POS.x, ELDER_POS.z);
  // Face toward the approaching dirt path (+Z, slightly -X)
  const facingYaw = -0.38;

  return (
    <group position={[ELDER_POS.x, groundY, ELDER_POS.z]} rotation={[0, facingYaw, 0]}>
      <primitive object={clonedScene} />
      {!questDone && (
        <mesh ref={markerRef} position={[0, 1.92, 0]}>
          <octahedronGeometry args={[0.13, 0]} />
          <meshStandardMaterial
            color="#ffd966"
            emissive="#ffae2b"
            emissiveIntensity={1.2}
            roughness={0.25}
          />
        </mesh>
      )}
    </group>
  );
}

useGLTF.preload(MODEL_URL, DRACO_URL);
