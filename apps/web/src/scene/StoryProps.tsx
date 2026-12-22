import { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CLIMB_LEDGE, getSurfaceHeight } from './terrain';
import { useGameStore } from '../store';
import { useStoryStore } from '../story/flags';

export const CHEEMS_POS = { x: 4.1, z: -2.2 };
export const PEPE_POS = { x: -3.2, z: -4.8 };
export const CARPET_SCRAP_POS = { x: -6.4, z: -13.6 };

// 5 Stolen Bread sacks hidden around the Spring Path & Climb Ledge (Beat 5)
const BREAD_SACK_COORDS: Array<[number, number, number]> = [
  [CLIMB_LEDGE.x - 0.6, CLIMB_LEDGE.topY + 0.25, CLIMB_LEDGE.z + 0.5], // atop climb ledge!
  [-3.8, 0.35, 3.6],
  [3.4, 0.35, 4.8],
  [-4.6, 0.35, -1.8],
  [-8.2, 0.35, -9.8],
];

// Pepe's Last Lantern near the bridge / climb ledge edge (Beat 5)
const LOST_LANTERN_POS = { x: CLIMB_LEDGE.x + 0.6, y: CLIMB_LEDGE.topY + 0.32, z: CLIMB_LEDGE.z + 0.85 };

export function StoryProps() {
  const beat = useStoryStore((s) => s.beat);
  const flags = useStoryStore((s) => s.flags);
  const screenMode = useStoryStore((s) => s.screenMode);

  const [collectedSacks, setCollectedSacks] = useState<boolean[]>(() => BREAD_SACK_COORDS.map(() => false));
  const carpetRef = useRef<THREE.Mesh>(null);
  const lanternRef = useRef<THREE.Mesh>(null);

  const cheemsY = getSurfaceHeight(CHEEMS_POS.x, CHEEMS_POS.z, 0);
  const pepeY = getSurfaceHeight(PEPE_POS.x, PEPE_POS.z, 0);
  const carpetY = getSurfaceHeight(CARPET_SCRAP_POS.x, CARPET_SCRAP_POS.z, 0) + 0.32;

  useFrame((state) => {
    if (screenMode !== 'playing') return;
    const t = state.clock.elapsedTime;
    const ps = useGameStore.getState();
    const st = useStoryStore.getState();

    // 1. Beat 4 Crimson Carpet Scrap loot pickup
    if (st.beat === 4 && !st.flags.carpetLooted) {
      if (carpetRef.current) {
        carpetRef.current.rotation.y = t * 1.8;
        carpetRef.current.position.y = carpetY + Math.sin(t * 2.8) * 0.1;
      }
      const d = Math.hypot(ps.playerX - CARPET_SCRAP_POS.x, ps.playerZ - CARPET_SCRAP_POS.z);
      if (d < 1.5) {
        st.lootCarpetScrap();
        ps.awardXp(25);
      }
    }

    // 2. Beat 5 Stolen Bread sacks (5 pickups)
    if (st.beat >= 5 && st.flags.breadQuestAccepted && !st.flags.breadQuestDone) {
      for (let i = 0; i < BREAD_SACK_COORDS.length; i++) {
        if (collectedSacks[i]) continue;
        const [bx, by, bz] = BREAD_SACK_COORDS[i];
        const wy = i === 0 ? by : getSurfaceHeight(bx, bz, 0) + 0.35;
        const d = Math.hypot(ps.playerX - bx, ps.playerY + 0.6 - wy, ps.playerZ - bz);
        if (d < 1.45) {
          setCollectedSacks((prev) => {
            const copy = [...prev];
            copy[i] = true;
            return copy;
          });
          st.collectBreadSack();
          ps.awardXp(15);
          break;
        }
      }
    }

    // 3. Beat 5 Pepe's Last Lantern pickup
    if (st.beat >= 5 && st.flags.lanternQuestAccepted && !st.flags.lanternFound) {
      if (lanternRef.current) {
        lanternRef.current.rotation.y = t * 2.1;
      }
      const d = Math.hypot(
        ps.playerX - LOST_LANTERN_POS.x,
        ps.playerY + 0.6 - LOST_LANTERN_POS.y,
        ps.playerZ - LOST_LANTERN_POS.z
      );
      if (d < 1.5) {
        st.collectLostLantern();
        ps.awardXp(30);
      }
    }
  });

  const showCarpet = beat === 4 && !flags.carpetLooted;
  const showVillagers = beat >= 5;
  const showBread = beat >= 5 && flags.breadQuestAccepted && !flags.breadQuestDone;
  const showLantern = beat >= 5 && flags.lanternQuestAccepted && !flags.lanternFound;

  return (
    <group>
      {/* Beat 4: Glowing Crimson Carpet Scrap with Gold Thread */}
      {showCarpet && (
        <mesh ref={carpetRef} position={[CARPET_SCRAP_POS.x, carpetY, CARPET_SCRAP_POS.z]}>
          <boxGeometry args={[0.55, 0.08, 0.38]} />
          <meshStandardMaterial color="#8f1e26" emissive="#c9a45c" emissiveIntensity={0.85} roughness={0.5} />
        </mesh>
      )}

      {/* Beat 5: Villagers Cheems (Baker) & Pepe (Herbalist) */}
      {showVillagers && (
        <>
          {/* Cheems: warm cream-tan baker figure */}
          <group position={[CHEEMS_POS.x, cheemsY, CHEEMS_POS.z]} rotation={[0, -0.7, 0]}>
            <mesh position={[0, 0.55, 0]} castShadow>
              <capsuleGeometry args={[0.26, 0.55, 6, 10]} />
              <meshStandardMaterial color="#c89e64" roughness={0.82} />
            </mesh>
            <mesh position={[0, 1.15, 0]} castShadow>
              <sphereGeometry args={[0.24, 10, 8]} />
              <meshStandardMaterial color="#dfb476" roughness={0.78} />
            </mesh>
            {/* Baker apron */}
            <mesh position={[0, 0.52, 0.21]}>
              <boxGeometry args={[0.36, 0.48, 0.06]} />
              <meshStandardMaterial color="#e6dfd1" roughness={0.9} />
            </mesh>
          </group>

          {/* Pepe: muted sage-green herbalist figure */}
          <group position={[PEPE_POS.x, pepeY, PEPE_POS.z]} rotation={[0, 0.6, 0]}>
            <mesh position={[0, 0.54, 0]} castShadow>
              <capsuleGeometry args={[0.25, 0.52, 6, 10]} />
              <meshStandardMaterial color="#48594c" roughness={0.85} />
            </mesh>
            <mesh position={[0, 1.12, 0]} castShadow>
              <sphereGeometry args={[0.23, 10, 8]} />
              <meshStandardMaterial color="#5c7d4e" roughness={0.78} />
            </mesh>
            {/* Wide herbalist bamboo hat */}
            <mesh position={[0, 1.34, 0]}>
              <coneGeometry args={[0.44, 0.18, 12]} />
              <meshStandardMaterial color="#8c7a56" roughness={0.88} />
            </mesh>
          </group>
        </>
      )}

      {/* Beat 5: Stolen Bread Sacks */}
      {showBread &&
        BREAD_SACK_COORDS.map(([bx, by, bz], idx) => {
          if (collectedSacks[idx]) return null;
          const wy = idx === 0 ? by : getSurfaceHeight(bx, bz, 0) + 0.28;
          return (
            <mesh key={idx} position={[bx, wy, bz]}>
              <dodecahedronGeometry args={[0.28, 0]} />
              <meshStandardMaterial color="#c9a874" emissive="#c9a45c" emissiveIntensity={0.45} roughness={0.85} />
            </mesh>
          );
        })}

      {/* Beat 5: Pepe's Fallen Lantern */}
      {showLantern && (
        <mesh ref={lanternRef} position={[LOST_LANTERN_POS.x, LOST_LANTERN_POS.y, LOST_LANTERN_POS.z]}>
          <octahedronGeometry args={[0.26, 0]} />
          <meshStandardMaterial color="#ffe2a0" emissive="#e8a642" emissiveIntensity={1.6} roughness={0.3} />
        </mesh>
      )}
    </group>
  );
}
