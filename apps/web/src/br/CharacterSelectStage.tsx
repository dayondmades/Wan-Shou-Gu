import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import { useBrStore } from './brStore';
import { getCharacterDef, isCharacterUnlocked } from './characters';

const DRACO_URL = 'https://www.gstatic.com/draco/v1/decoders/';

/** Pixel heights of the header and bottom panel (phone), so the camera can frame the fighter in the free area. */
export const selectLayout = { top: 0, bottom: 0 };

/** Shared drag rotation ref updated by pointer drags on the Character Select stage. */
export const selectDragState = {
  dragging: false,
  lastX: 0,
  rotY: 0.0, // Face camera directly by default!
  velocity: 0,
};

function CharacterModelPreview({
  modelUrl,
  locked,
  previewClip,
}: {
  modelUrl: string;
  locked: boolean;
  previewClip: string | null;
}) {
  const gltf = useGLTF(modelUrl, DRACO_URL);
  const groupRef = useRef<THREE.Group>(null);
  const activeActionRef = useRef<THREE.AnimationAction | null>(null);

  const clonedScene = useMemo(() => {
    const clone = SkeletonUtils.clone(gltf.scene);
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
        if (locked) {
          m.material = new THREE.MeshStandardMaterial({
            color: '#1f242e',
            emissive: '#10141c',
            emissiveIntensity: 0.45,
            roughness: 0.58,
            metalness: 0.22,
          });
        }
      }
    });
    return clone;
  }, [gltf.scene, locked]);

  const mixer = useMemo(() => new THREE.AnimationMixer(clonedScene), [clonedScene]);

  // Clean up mixer & cloned silhouette materials on character switch
  useEffect(() => {
    return () => {
      mixer.stopAllAction();
      if (locked) {
        clonedScene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mat = (obj as THREE.Mesh).material;
            if (Array.isArray(mat)) mat.forEach((mt) => mt.dispose());
            else mat?.dispose();
          }
        });
      }
    };
  }, [mixer, clonedScene, locked]);

  // Play select_pose by default, or previewClip when the player taps a skill card
  useEffect(() => {
    const targetName = previewClip || 'select_pose';
    const clip =
      gltf.animations.find((c) => c.name === targetName) ??
      gltf.animations.find((c) => c.name === 'select_pose') ??
      gltf.animations.find((c) => c.name === 'idle') ??
      gltf.animations[0];
    if (!clip) return;

    // Ensure idle / select_pose always starts with neutral face (e.g. Popcat closed grim mouth)
    clonedScene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.morphTargetInfluences) {
        for (let i = 0; i < m.morphTargetInfluences.length; i++) {
          m.morphTargetInfluences[i] = 0;
        }
      }
    });

    const next = mixer.clipAction(clip);
    next.reset();
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.play();
    if (activeActionRef.current && activeActionRef.current !== next) {
      activeActionRef.current.crossFadeTo(next, 0.22, false);
    }
    activeActionRef.current = next;
  }, [gltf.animations, mixer, previewClip, clonedScene]);

  // Reset to front-facing whenever player switches character so every fighter faces the camera!
  useEffect(() => {
    selectDragState.rotY = 0.0;
    selectDragState.velocity = 0;
  }, [modelUrl]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    mixer.update(dt);
    if (!selectDragState.dragging) {
      // Gentle slow turntable drift after facing the camera, or coast smoothly from user drag
      selectDragState.rotY += (0.14 + selectDragState.velocity) * dt;
      selectDragState.velocity *= Math.exp(-5 * dt);
    }
    if (groupRef.current) {
      groupRef.current.rotation.y = selectDragState.rotY;
    }
  });

  return (
    <group ref={groupRef} position={[0, 0.02, 0]} scale={[1.08, 1.08, 1.08]}>
      <primitive object={clonedScene} />
    </group>
  );
}

/** Placeholder dark silhouette statue for characters whose 3D model is coming next (e.g. Popcat). */
function SilhouettePlaceholder() {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (!selectDragState.dragging) {
      selectDragState.rotY += 0.32 * dt;
    }
    if (ref.current) ref.current.rotation.y = selectDragState.rotY;
  });
  return (
    <group ref={ref} position={[0, 0, 0]}>
      <mesh position={[0, 0.56, 0]} castShadow>
        <capsuleGeometry args={[0.21, 0.44, 8, 14]} />
        <meshStandardMaterial color="#16181e" roughness={0.85} metalness={0.08} />
      </mesh>
      <mesh position={[0, 1.06, 0]} castShadow>
        <sphereGeometry args={[0.21, 16, 12]} />
        <meshStandardMaterial color="#16181e" roughness={0.85} metalness={0.08} />
      </mesh>
      <mesh position={[-0.12, 1.24, 0]} rotation={[0, 0, 0.25]}>
        <coneGeometry args={[0.07, 0.16, 8]} />
        <meshStandardMaterial color="#16181e" roughness={0.85} />
      </mesh>
      <mesh position={[0.12, 1.24, 0]} rotation={[0, 0, -0.25]}>
        <coneGeometry args={[0.07, 0.16, 8]} />
        <meshStandardMaterial color="#16181e" roughness={0.85} />
      </mesh>
    </group>
  );
}

export function CharacterSelectStage() {
  const previewId = useBrStore((s) => s.previewCharacterId);
  const previewClip = useBrStore((s) => s.previewSkillClip);
  const profile = useBrStore((s) => s.profile);
  const { camera, size } = useThree();

  const charDef = getCharacterDef(previewId);
  const unlocked = isCharacterUnlocked(charDef, profile);
  const isDesktop = size.width >= 860;

  useEffect(() => {
    return () => {
      const cam = camera as THREE.PerspectiveCamera;
      if (cam.isPerspectiveCamera && cam.view?.enabled) cam.clearViewOffset();
    };
  }, [camera]);

  useFrame(() => {
    const cam = camera as THREE.PerspectiveCamera;
    if (isDesktop) {
      if (cam.isPerspectiveCamera && cam.view?.enabled) cam.clearViewOffset();
      camera.position.lerp(new THREE.Vector3(0.65, 1.18, 3.25), 0.12);
      camera.lookAt(0.62, 0.78, 0);
      return;
    }
    // Phone: fit the whole fighter inside the free area between the header and the bottom panel.
    const H = size.height;
    const W = size.width;
    const top = selectLayout.top || 110;
    const bottom = selectLayout.bottom || H * 0.34;
    const vis = Math.max(220, H - top - bottom);
    const fov = cam.isPerspectiveCamera ? cam.fov : 50;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const dist = Math.min(8, Math.max(3.0, (1.85 / (2 * tanHalf)) * (H / vis)));
    camera.position.lerp(new THREE.Vector3(0, 1.0, dist), 0.12);
    camera.lookAt(0, 0.74, 0);
    if (cam.isPerspectiveCamera) {
      // shift the rendered scene so the fighter sits centred in the free area
      cam.setViewOffset(W, H, 0, (bottom - top) / 2, W, H);
    }
  });

  return (
    <group>
      {/* Soft dusk mist backdrop */}
      <color attach="background" args={['#14151c']} />
      <fogExp2 attach="fog" args={['#14151c', 0.085]} />

      {/* Bright front key light + cool fill + soft neutral silver-ivory rim (never tints dark/green robes red!) */}
      <hemisphereLight args={['#b8c8dc', '#3a423c', 1.42]} />
      <directionalLight
        position={[1.4, 3.2, 4.4]}
        intensity={2.95}
        color="#fff0dc"
        castShadow
        shadow-mapSize-width={512}
        shadow-mapSize-height={512}
      />
      <directionalLight position={[-2.2, 1.8, 3.2]} intensity={1.30} color="#cce0f5" />
      <directionalLight position={[-2.4, 2.6, -2.6]} intensity={1.75} color="#cfe6ff" />
      <directionalLight position={[2.2, 2.2, -2.6]} intensity={1.10} color="#d4e6fa" />
      <pointLight position={[0, 0.75, 2.2]} intensity={1.15} distance={7} color="#eef4fa" />

      {/* Stone Shrine Pedestal */}
      <mesh position={[0, -0.14, 0]} receiveShadow>
        <cylinderGeometry args={[1.05, 1.24, 0.28, 24]} />
        <meshStandardMaterial color="#252428" roughness={0.86} metalness={0.12} />
      </mesh>
      <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.92, 1.02, 32]} />
        <meshBasicMaterial color={charDef.accentColor} transparent opacity={0.42} side={THREE.DoubleSide} />
      </mesh>
      {/* Subtle ground plane for dusk shadow */}
      <mesh position={[0, -0.28, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[28, 28]} />
        <meshStandardMaterial color="#15161d" roughness={0.95} />
      </mesh>

      {/* Single loaded 3D character at a time */}
      <Suspense fallback={null}>
        {charDef.modelReady ? (
          <CharacterModelPreview
            key={charDef.id}
            modelUrl={charDef.modelUrl}
            locked={!unlocked}
            previewClip={previewClip}
          />
        ) : (
          <SilhouettePlaceholder />
        )}
      </Suspense>
    </group>
  );
}
