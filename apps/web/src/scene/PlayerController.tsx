import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import {
  checkLedgeMantle,
  CLIMB_LEDGE,
  type ClimbableSurface,
  ELDER_POS,
  findNearestClimbable,
  getBridgeDeckY,
  getGroundHeight,
  getPathFactor,
  getSurfaceHeight,
  PLAYER_SPAWN,
  resolveCollisions,
  SPRING_POS,
} from './terrain';
import { CHEEMS_POS, PEPE_POS } from './StoryProps';
import { CombatVfx, type CombatVfxHandle } from './CombatVfx';
import { useGameStore } from '../store';
import { useStoryStore } from '../story/flags';
import { useBrStore } from '../br/brStore';
import { getCharacterDef } from '../br/characters';
import { getCampaignMission, useCampaignStore } from '../campaign/campaignStore';
import {
  BR_CLIMBABLES,
  checkBrLedgeMantle,
  clipBrCameraPosition,
  findBrShoreExit,
  getBrSurfaceHeight,
  getBrTerrainHeight,
  getBrWaterInfo,
  getZoneNameAt,
  isInTallGrass,
  isInWater,
  resolveBrCollisions,
} from '../br/brMap';
import { audioManager } from '../audio/AudioManager';

export const HERO_MODEL_URL = '/models/hero-ronin.glb';
const DRACO_URL = 'https://www.gstatic.com/draco/v1/decoders/';
const WALK_SPEED = 2.6;
const RUN_SPEED = 5.8;
const STEER_SPEED = 2.45; // rad/s for A/D keyboard steering
const CAM_KEY_ROT_SPEED = 2.1; // rad/s for Q/E and Left/Right arrows
const CLIMB_SPEED = 2.3;
const SLIDE_SPEED = 8.4;
const SLIDE_DURATION = 0.42;
const SLIDE_IFRAMES = 0.34;
const JUMP_VELOCITY = 6.6;
const GRAVITY = 18.0;
const TALK_DISTANCE = 3.4;
const BASE_FOV = 46;

type ClipName =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'much_focus'
  | 'strike_1'
  | 'strike_2'
  | 'strike_3'
  | 'duck_slide'
  | 'hurt'
  | 'climb_idle'
  | 'climb_up'
  | 'mantle'
  | 'kick'
  | 'swim';

interface StrikeConfig {
  clip: 'strike_1' | 'strike_2' | 'strike_3';
  duration: number;
  impactTime: number;
  trailStart: number;
  trailEnd: number;
  shake: number;
  fovBoost: number;
  sparkCount: number;
  heavy: boolean;
}

const STRIKE_CONFIGS: Record<1 | 2 | 3, StrikeConfig> = {
  1: {
    clip: 'strike_1',
    duration: 0.56,
    impactTime: 0.24,
    trailStart: 0.10,
    trailEnd: 0.38,
    shake: 0.08,
    fovBoost: 2.2,
    sparkCount: 12,
    heavy: false,
  },
  2: {
    clip: 'strike_2',
    duration: 0.58,
    impactTime: 0.25,
    trailStart: 0.10,
    trailEnd: 0.40,
    shake: 0.10,
    fovBoost: 2.6,
    sparkCount: 14,
    heavy: false,
  },
  3: {
    clip: 'strike_3',
    duration: 0.86,
    impactTime: 0.42,
    trailStart: 0.16,
    trailEnd: 0.58,
    shake: 0.18,
    fovBoost: 4.2,
    sparkCount: 20,
    heavy: true,
  },
};

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function PlayerController() {
  const brPhase = useBrStore((s) => s.phase);
  const campaignPhase = useCampaignStore((s) => s.phase);
  const brCharId = useBrStore((s) => s.profile.selectedCharacterId);
  const campaignCharId = useCampaignStore((s) => s.save.selectedFighterId);
  const activeModelUrl =
    campaignPhase !== 'none'
      ? getCharacterDef(campaignCharId).modelUrl
      : brPhase !== 'none'
        ? getCharacterDef(brCharId).modelUrl
        : HERO_MODEL_URL;
  const gltf = useGLTF(activeModelUrl, DRACO_URL);
  const { camera, gl } = useThree();

  const groupRef = useRef<THREE.Group>(null);
  const focusAuraRef = useRef<THREE.Mesh>(null);
  const vfxRef = useRef<CombatVfxHandle>(null);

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

  const staffObj = useMemo(() => {
    return (
      clonedScene.getObjectByName('HeroRonin_Staff') ||
      clonedScene.getObjectByName('Bonk_Club') ||
      clonedScene.getObjectByName('Pengu_Staff') ||
      clonedScene.getObjectByName('Popcat_Dagger_R') ||
      clonedScene.getObjectByName('Pepe_Star') ||
      clonedScene.getObjectByName('Staff') ||
      null
    );
  }, [clonedScene]);

  const shoutMeshes = useMemo(() => {
    const out: Array<{ mesh: THREE.Mesh; idx: number }> = [];
    clonedScene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.morphTargetDictionary && m.morphTargetInfluences) {
        const idx = m.morphTargetDictionary['shout'];
        if (typeof idx === 'number') out.push({ mesh: m, idx });
      }
    });
    return out;
  }, [clonedScene]);
  const shoutTimerRef = useRef(0);

  const mixer = useMemo(() => new THREE.AnimationMixer(clonedScene), [clonedScene]);
  const actionsRef = useRef<Partial<Record<ClipName, THREE.AnimationAction>>>({});
  const activeClipRef = useRef<ClipName | null>(null);

  const posRef = useRef(
    new THREE.Vector3(PLAYER_SPAWN.x, getGroundHeight(PLAYER_SPAWN.x, PLAYER_SPAWN.z), PLAYER_SPAWN.z)
  );
  const velYRef = useRef(0);
  const groundedRef = useRef(true);
  const yawRef = useRef(Math.PI); // facing -Z toward the Spring Path

  // Action timers, input buffers & 3-hit combo state
  const focusTimerRef = useRef(0);
  const strikeTimerRef = useRef(0);
  const strikeElapsedRef = useRef(0);
  const strikeImpactFiredRef = useRef(false);
  const strikeComboRef = useRef<1 | 2 | 3>(1);
  const comboWindowRef = useRef(0);
  const strikeBufferRef = useRef(0);
  const dodgeBufferRef = useRef(0);
  const jumpBufferRef = useRef(0);
  const sprintExhaustedRef = useRef(false);

  // Duck-slide + brief i-frames
  const slideTimerRef = useRef(0);
  const invulnTimerRef = useRef(0);
  const slideDirRef = useRef(new THREE.Vector2(0, -1));

  // Climbing & Mantling traversal state
  const activeClimbRef = useRef<ClimbableSurface | null>(null);
  const mantleRef = useRef<{
    active: boolean;
    t: number;
    duration: number;
    start: THREE.Vector3;
    end: THREE.Vector3;
  }>({
    active: false,
    t: 0,
    duration: 0.55,
    start: new THREE.Vector3(),
    end: new THREE.Vector3(),
  });

  // Combat hit-feel (~60 ms hit freeze, small directional camera nudge)
  const hitStopTimerRef = useRef(0);
  const shakeRef = useRef(0);
  const fovPunchRef = useRef(0);
  const camNudgeRef = useRef(new THREE.Vector3());
  const lastJuiceNonceRef = useRef(0);

  // Reusable scratch vectors
  const tmpInner = useMemo(() => new THREE.Vector3(), []);
  const tmpTip = useMemo(() => new THREE.Vector3(), []);
  const tmpImpactPos = useMemo(() => new THREE.Vector3(), []);
  const tmpCamDesired = useMemo(() => new THREE.Vector3(), []);
  const tmpTargetDesired = useMemo(() => new THREE.Vector3(), []);

  // Third-person auto-follow camera
  const camYawRef = useRef(0); // 0 = camera sits at +Z looking toward -Z (behind yaw=PI)
  const camPitchRef = useRef(0.32);
  const camPosSmooth = useRef(new THREE.Vector3(PLAYER_SPAWN.x, 2.6, PLAYER_SPAWN.z + 5.0));
  const camTargetSmooth = useRef(new THREE.Vector3(PLAYER_SPAWN.x, 0.95, PLAYER_SPAWN.z));
  const manualLookTimerRef = useRef(0); // pauses auto-follow after manual look
  const movingGraceRef = useRef(0); // 0.5 s ramp before auto-follow resumes from idle

  const keysRef = useRef<Record<string, boolean>>({});
  const lastJumpNonce = useRef(0);
  const lastFocusNonce = useRef(0);
  const lastStrikeNonce = useRef(0);
  const lastHeavyNonce = useRef(0);
  const lastKickNonce = useRef(0);
  const lastSkillNonce = useRef(0);
  const lastCampaignSkillNonce = useRef(0);
  const lastDodgeNonce = useRef(0);
  const plungeActiveRef = useRef(false);
  const strikeIsHeavyRef = useRef(false);
  const strikeIsKickRef = useRef(false);
  const lastInteractNonce = useRef(0);
  const lastRespawnNonce = useRef(0);

  const perfFrames = useRef(0);
  const perfTime = useRef(0);
  const hudSyncTime = useRef(0);
  const footstepTimerRef = useRef(0);
  const climbStepTimerRef = useRef(0);
  const wasInWaterRef = useRef(false);
  const rippleTimerRef = useRef(0);
  const submergeTimerRef = useRef(0);
  const wasFocusedRef = useRef(false);
  const beat1TimerRef = useRef(0);
  const lastBrPhaseRef = useRef<string>('none');
  const lastCampaignPhaseRef = useRef<string>('none');
  const lastCampaignTeleportRef = useRef(0);

  useEffect(() => {
    const map: Partial<Record<ClipName, THREE.AnimationAction>> = {};
    const onceClips = new Set<ClipName>([
      'jump',
      'much_focus',
      'strike_1',
      'strike_2',
      'strike_3',
      'duck_slide',
      'hurt',
      'mantle',
      'kick',
    ]);
    for (const clip of gltf.animations) {
      const name = clip.name as ClipName;
      const act = mixer.clipAction(clip);
      if (onceClips.has(name)) {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
      }
      map[name] = act;
    }
    actionsRef.current = map;
    if (map.idle) {
      map.idle.reset().play();
      activeClipRef.current = 'idle';
    }
    return () => {
      mixer.stopAllAction();
    };
  }, [gltf.animations, mixer]);

  const fadeTo = (next: ClipName, duration = 0.16, forceRestart = false) => {
    if (activeClipRef.current === next && !forceRestart) return;
    const prevAct = activeClipRef.current ? actionsRef.current[activeClipRef.current] : undefined;
    const nextAct = actionsRef.current[next];
    if (!nextAct) return;
    nextAct.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(duration).play();
    if (prevAct && prevAct !== nextAct) prevAct.fadeOut(duration);
    activeClipRef.current = next;
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      keysRef.current[code] = true;
      const store = useGameStore.getState();
      const story = useStoryStore.getState();
      const br = useBrStore.getState();

      // Battle Royale keyboard shortcuts (weapons, consumables, loot pickup, pause)
      if (br.phase !== 'none') {
        if (br.phase === 'countdown' && (code === 'Space' || code === 'Enter')) {
          e.preventDefault();
          br.skipCountdown();
          return;
        }
        if (br.phase === 'playing') {
          if (code === 'Space') { e.preventDefault(); store.triggerJump(); }
          else if (code === 'KeyF') store.triggerFocus();
          else if (code === 'KeyJ') store.triggerStrike();
          else if (code === 'KeyH') br.triggerHeavyStrike();
          else if (code === 'KeyV') br.triggerKick();
          else if (code === 'KeyK' || code === 'KeyC') br.setBlocking(true);
          else if (code === 'Tab' || code === 'KeyL') {
            e.preventDefault();
            br.toggleLockOn(posRef.current.x, posRef.current.z, yawRef.current);
          }
          else if (code === 'ShiftLeft' || code === 'ShiftRight') store.triggerDodge();
          else if (code === 'KeyG' || code === 'KeyE') {
            if (br.nearbyLootId) br.pickupNearbyLoot();
            else store.triggerInteract();
          } else if (code === 'Digit1') br.setActiveSlot('melee');
          else if (code === 'Digit2') br.setActiveSlot('ranged');
          else if (code === 'Digit3') br.useConsumableSlot(0, posRef.current.x, posRef.current.y, posRef.current.z);
          else if (code === 'Digit4') br.useConsumableSlot(1, posRef.current.x, posRef.current.y, posRef.current.z);
          else if (code === 'Digit5') br.useConsumableSlot(2, posRef.current.x, posRef.current.y, posRef.current.z);
          else if (code === 'Escape') story.setSettingsOpen(!story.settingsOpen);
        }
        return;
      }

      if (story.screenMode === 'story_showcase') {
        if (code === 'Space' || code === 'Enter') {
          e.preventDefault();
          story.advanceStoryCard();
        }
        return;
      }
      if (story.screenMode !== 'playing') return;
      if (story.beat1IntroActive) {
        if (code === 'Space' || code === 'Escape') story.finishBeat1Intro();
        return;
      }
      if (code === 'Escape') {
        story.setSettingsOpen(!story.settingsOpen);
        return;
      }
      if (store.dialogueOpen || story.activeNodeId || story.settingsOpen) return;
      if (code === 'Space') {
        e.preventDefault();
        store.triggerJump();
      } else if (code === 'KeyF') {
        store.triggerFocus();
      } else if (code === 'KeyJ') {
        store.triggerStrike();
      } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
        store.triggerDodge();
      } else if (code === 'KeyG') {
        // Check Elder Doge, Cheems, Pepe, or Climbable!
        const distElder = Math.hypot(posRef.current.x - ELDER_POS.x, posRef.current.z - ELDER_POS.z);
        const distCheems = Math.hypot(posRef.current.x - CHEEMS_POS.x, posRef.current.z - CHEEMS_POS.z);
        const distPepe = Math.hypot(posRef.current.x - PEPE_POS.x, posRef.current.z - PEPE_POS.z);
        if (distElder < TALK_DISTANCE && !store.isClimbing) {
          if (story.beat <= 1 || (story.beat === 2 && !story.flags.drillsActive)) {
            story.openNode('elder_intro');
          } else if (story.flags.drillsActive && story.flags.drillMove && story.flags.drillStrike && story.flags.drillDodge) {
            story.openNode('elder_blessing');
          } else if (story.beat === 4 && story.flags.carpetLooted) {
            story.openNode('elder_carpet');
          } else {
            story.openNode('elder_intro');
          }
        } else if (story.beat >= 5 && distCheems < TALK_DISTANCE && !store.isClimbing) {
          story.openNode(story.flags.breadQuestDone ? 'cheems_done' : 'cheems_intro');
        } else if (story.beat >= 5 && distPepe < TALK_DISTANCE && !store.isClimbing) {
          story.openNode(story.flags.lanternQuestDone ? 'pepe_done' : 'pepe_intro');
        } else {
          store.triggerInteract();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
      if (e.code === 'KeyK' || e.code === 'KeyC') {
        useBrStore.getState().setBlocking(false);
      }
    };

    let dragging = false;
    let movedDist = 0;
    let lastX = 0;
    let lastY = 0;
    const dom = gl.domElement;

    const onContextMenu = (e: MouseEvent) => {
      if (useBrStore.getState().phase === 'playing') e.preventDefault();
    };

    const onMouseDown = (e: MouseEvent) => {
      const br = useBrStore.getState();
      if (br.phase === 'playing' && e.button === 2) {
        br.setBlocking(true);
        return;
      }
      if (br.phase === 'playing' && e.button === 1) {
        e.preventDefault();
        br.toggleLockOn(posRef.current.x, posRef.current.z, yawRef.current);
        return;
      }
      if (e.button !== 0) return;
      if (br.phase !== 'none' && br.phase !== 'playing') return;
      if (document.pointerLockElement === dom) {
        if (!useGameStore.getState().dialogueOpen) {
          useGameStore.getState().triggerStrike();
        }
        return;
      }
      dragging = true;
      movedDist = 0;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === dom) {
        useGameStore.getState().addCamDrag(e.movementX, e.movementY);
        return;
      }
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      movedDist += Math.hypot(dx, dy);
      lastX = e.clientX;
      lastY = e.clientY;
      useGameStore.getState().addCamDrag(dx, dy);
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 2) {
        useBrStore.getState().setBlocking(false);
        return;
      }
      if (!dragging) return;
      dragging = false;
      const br = useBrStore.getState();
      if (br.phase !== 'none' && br.phase !== 'playing') return;
      // Quick left-click: strike + optional pointer-lock free look (Esc releases)
      if (e.button === 0 && movedDist < 6 && !useGameStore.getState().dialogueOpen) {
        useGameStore.getState().triggerStrike();
        if (document.pointerLockElement !== dom && dom.requestPointerLock) {
          try {
            dom.requestPointerLock();
          } catch {
            // Pointer lock may be unavailable on touch/embedded browsers
          }
        }
      }
    };

    const onBlurOrHide = () => {
      keysRef.current = {};
      useBrStore.getState().setBlocking(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlurOrHide);
    document.addEventListener('visibilitychange', onBlurOrHide);
    dom.addEventListener('mousedown', onMouseDown);
    dom.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlurOrHide);
      document.removeEventListener('visibilitychange', onBlurOrHide);
      dom.removeEventListener('mousedown', onMouseDown);
      dom.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [gl.domElement]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const store = useGameStore.getState();
    const story = useStoryStore.getState();
    const br = useBrStore.getState();
    const camp = useCampaignStore.getState();
    const k = keysRef.current;

    // Freeze gameplay cleanly while paused
    if (store.isPaused && (br.phase === 'playing' || camp.phase === 'playing')) {
      return;
    }

    // --- CAMPAIGN MODE PHASE TRANSITIONS & CAMERAS ---
    if (camp.phase !== lastCampaignPhaseRef.current) {
      if (camp.phase === 'intro') {
        const m = getCampaignMission(camp.activeMissionId);
        if (m) {
          const sy = getBrSurfaceHeight(m.spawn.x, m.spawn.z, 0, false);
          posRef.current.set(m.spawn.x, sy, m.spawn.z);
          yawRef.current = m.spawn.yaw;
          camYawRef.current = wrapAngle(m.spawn.yaw + Math.PI);
          camPitchRef.current = 0.28;
          velYRef.current = 0;
          groundedRef.current = true;
          strikeTimerRef.current = 0;
          focusTimerRef.current = 0;
          slideTimerRef.current = 0;
          activeClimbRef.current = null;
          mantleRef.current.active = false;
          const d = 5.0;
          const h = d * Math.cos(camPitchRef.current);
          const cx = posRef.current.x + Math.sin(camYawRef.current) * h;
          const cz = posRef.current.z + Math.cos(camYawRef.current) * h;
          const cy = Math.max(posRef.current.y + 1.0 + Math.sin(camPitchRef.current) * d, getBrTerrainHeight(cx, cz) + 0.55);
          camPosSmooth.current.set(cx, cy, cz);
          camTargetSmooth.current.set(posRef.current.x, posRef.current.y + 0.95, posRef.current.z);
        }
      } else if (camp.phase === 'playing') {
        if (store.dialogueOpen) useGameStore.setState({ dialogueOpen: false });
        if (story.activeNodeId) story.closeDialogue();
        manualLookTimerRef.current = 0;
      }
      lastCampaignPhaseRef.current = camp.phase;
    }

    if (camp.phase === 'map') {
      fadeTo('idle', 0.2);
      mixer.update(dt);
      const ph = (state.clock.elapsedTime / 65.0) * Math.PI * 2;
      camera.position.set(Math.sin(ph) * 52, 26, Math.cos(ph) * 52);
      camera.lookAt(0, 3.5, 20);
      return;
    }

    if (camp.phase === 'cinematic' && camp.cinematic) {
      fadeTo('idle', 0.16);
      if (groupRef.current) {
        groupRef.current.position.copy(posRef.current);
        groupRef.current.rotation.y = yawRef.current;
      }
      mixer.update(dt);
      const cin = camp.cinematic;
      const elapsedSec = (Date.now() - cin.startedAt) / 1000;

      if (cin.kind === 'pepe_shrine') {
        // Two-stage temple cinematic:
        // 0–5 s: Wide establishing shot from outside the red Torii gate looking up courtyard to the dais
        // 5–16 s: Smooth slow push-in through the Torii gate toward Pepe seated on the dais
        const pushT = elapsedSec <= 5.0 ? 0 : Math.min(1, (elapsedSec - 5.0) / 11.0);
        const ease = pushT * pushT * (3 - 2 * pushT);
        const dist = THREE.MathUtils.lerp(12.2, 3.05, ease);
        const heightOff = THREE.MathUtils.lerp(2.75, 1.05, ease);
        const sideSway = Math.sin(elapsedSec * 0.28) * THREE.MathUtils.lerp(0.55, 0.08, ease);
        const fwdX = Math.sin(cin.focusYaw);
        const fwdZ = Math.cos(cin.focusYaw);
        const rightX = Math.cos(cin.focusYaw);
        const rightZ = -Math.sin(cin.focusYaw);

        const cx = cin.focusX + fwdX * dist + rightX * sideSway;
        const cz = cin.focusZ + fwdZ * dist + rightZ * sideSway;
        const cy = Math.max(cin.focusY + heightOff, getBrTerrainHeight(cx, cz) + 0.85);
        // Snap immediately on first 0.15 s so camera never sweeps through the roof!
        if (elapsedSec < 0.15) {
          camera.position.set(cx, cy, cz);
        } else {
          camera.position.lerp(tmpCamDesired.set(cx, cy, cz), 1 - Math.exp(-3.6 * dt));
        }
        camera.lookAt(cin.focusX, cin.focusY + THREE.MathUtils.lerp(0.9, 0.72, ease), cin.focusZ);
      } else {
        // Lady Mint boss approach push-in
        const pushT = Math.min(1, elapsedSec / 9.0);
        const dist = THREE.MathUtils.lerp(7.0, 3.4, pushT);
        const ang = cin.focusYaw + Math.sin(pushT * 0.8) * 0.12;
        const cx = cin.focusX + Math.sin(ang) * dist;
        const cz = cin.focusZ + Math.cos(ang) * dist;
        const cy = Math.max(cin.focusY + THREE.MathUtils.lerp(2.3, 1.35, pushT), getBrTerrainHeight(cx, cz) + 0.65);
        camera.position.lerp(tmpCamDesired.set(cx, cy, cz), 1 - Math.exp(-3.4 * dt));
        camera.lookAt(cin.focusX, cin.focusY + 0.95, cin.focusZ);
      }
      return;
    }

    if (camp.phase === 'playing' && camp.teleportRequest.nonce !== lastCampaignTeleportRef.current) {
      lastCampaignTeleportRef.current = camp.teleportRequest.nonce;
      const tp = camp.teleportRequest;
      const sy = getBrSurfaceHeight(tp.x, tp.z, 0, false);
      posRef.current.set(tp.x, sy, tp.z);
      yawRef.current = tp.yaw;
      camYawRef.current = wrapAngle(tp.yaw + Math.PI);
      velYRef.current = 0;
      groundedRef.current = true;
      strikeTimerRef.current = 0;
      slideTimerRef.current = 0;
      focusTimerRef.current = 0;
    }

    if (camp.phase === 'intro' || camp.phase === 'choice' || camp.phase === 'outro') {
      fadeTo('idle', 0.16);
      if (groupRef.current) {
        groupRef.current.position.copy(posRef.current);
        groupRef.current.rotation.y = yawRef.current;
      }
      mixer.update(dt);
      const orbit = state.clock.elapsedTime * 0.18;
      const cx = posRef.current.x + Math.sin(camYawRef.current + orbit) * 4.8;
      const cz = posRef.current.z + Math.cos(camYawRef.current + orbit) * 4.8;
      const cy = Math.max(posRef.current.y + 2.3, getBrTerrainHeight(cx, cz) + 0.7);
      camera.position.lerp(tmpCamDesired.set(cx, cy, cz), 1 - Math.exp(-4 * dt));
      camera.lookAt(posRef.current.x, posRef.current.y + 1.0, posRef.current.z);
      return;
    }

    // --- BATTLE ROYALE NON-PLAYING PHASES (lobby / countdown / dropin / spectating / result) ---
    if (br.phase !== lastBrPhaseRef.current) {
      if (br.phase === 'dropin') {
        const sy = getBrSurfaceHeight(br.playerSpawn.x, br.playerSpawn.z, 0, false);
        posRef.current.set(br.playerSpawn.x, sy, br.playerSpawn.z);
        yawRef.current = Math.atan2(-br.playerSpawn.x, -4 - br.playerSpawn.z);
        camYawRef.current = wrapAngle(yawRef.current + Math.PI);
        camPitchRef.current = 0.26;
        velYRef.current = 0;
        groundedRef.current = true;
        strikeTimerRef.current = 0;
        focusTimerRef.current = 0;
        slideTimerRef.current = 0;
        activeClimbRef.current = null;
        mantleRef.current.active = false;
        // Snap third-person chase camera immediately behind player so FIGHT! transition is seamless
        const snapDist = 4.8;
        const snapH = snapDist * Math.cos(camPitchRef.current);
        const snapCamX = posRef.current.x + Math.sin(camYawRef.current) * snapH;
        const snapCamZ = posRef.current.z + Math.cos(camYawRef.current) * snapH;
        const snapCamY = Math.max(
          posRef.current.y + 1.0 + Math.sin(camPitchRef.current) * snapDist,
          getBrTerrainHeight(snapCamX, snapCamZ) + 0.55
        );
        camPosSmooth.current.set(snapCamX, snapCamY, snapCamZ);
        camTargetSmooth.current.set(posRef.current.x, posRef.current.y + 0.92, posRef.current.z);
      } else if (br.phase === 'playing') {
        // Sync nonces & clear any leftover Story dialogue/action locks so player moves immediately on FIGHT!
        if (store.dialogueOpen) useGameStore.setState({ dialogueOpen: false });
        if (story.activeNodeId) story.closeDialogue();
        if (story.settingsOpen) story.setSettingsOpen(false);
        manualLookTimerRef.current = 0;
      }
      lastBrPhaseRef.current = br.phase;
    }

    if (br.phase === 'lobby' || br.phase === 'countdown' || br.phase === 'result') {
      fadeTo('idle', 0.2);
      mixer.update(dt);
      const ph = (state.clock.elapsedTime / 75.0) * Math.PI * 2;
      camera.position.set(Math.sin(ph) * 48, 22, Math.cos(ph) * 48);
      camera.lookAt(0, 3.5, 0);
      return;
    }

    if (br.phase === 'dropin') {
      fadeTo('idle', 0.15);
      if (groupRef.current) {
        groupRef.current.position.copy(posRef.current);
        groupRef.current.rotation.y = yawRef.current;
      }
      mixer.update(dt);
      // Normal third-person chase camera behind the player during drop-in countdown
      const camDist = 4.8;
      const hDist = camDist * Math.cos(camPitchRef.current);
      const cx = posRef.current.x + Math.sin(camYawRef.current) * hDist;
      const cz = posRef.current.z + Math.cos(camYawRef.current) * hDist;
      const cy = Math.max(
        posRef.current.y + 1.0 + Math.sin(camPitchRef.current) * camDist,
        getBrTerrainHeight(cx, cz) + 0.55
      );
      camPosSmooth.current.set(cx, cy, cz);
      camTargetSmooth.current.set(posRef.current.x, posRef.current.y + 0.92, posRef.current.z);
      camera.position.copy(camPosSmooth.current);
      camera.lookAt(camTargetSmooth.current);
      return;
    }

    if (br.phase === 'spectating') {
      const target = br.fighters.find((f) => f.id === br.spectateTargetId && f.alive) || br.fighters.find((f) => !f.isPlayer && f.alive);
      if (target) {
        // Normal third-person chase camera behind the spectated fighter (not top-down)
        const specDist = 4.9;
        const specPitch = 0.26;
        const specH = specDist * Math.cos(specPitch);
        const orbitYaw = camYawRef.current;
        const sx = target.x + Math.sin(orbitYaw) * specH;
        const sz = target.z + Math.cos(orbitYaw) * specH;
        const sy = Math.max(
          target.y + 1.0 + Math.sin(specPitch) * specDist,
          getBrTerrainHeight(sx, sz) + 0.55
        );
        tmpCamDesired.set(sx, sy, sz);
        tmpTargetDesired.set(target.x, target.y + 0.95, target.z);
        camPosSmooth.current.lerp(tmpCamDesired, 1 - Math.exp(-6 * dt));
        camTargetSmooth.current.lerp(tmpTargetDesired, 1 - Math.exp(-7 * dt));
        camera.position.copy(camPosSmooth.current);
        camera.lookAt(camTargetSmooth.current);
      }
      return;
    }

    // --- TITLE & STORY SHOWCASE CINEMATIC CAMERAS (when not in BR or Campaign) ---
    if (br.phase === 'none' && camp.phase === 'none' && (story.screenMode === 'tap_to_start' || story.screenMode === 'title')) {
      fadeTo('idle', 0.2);
      if (groupRef.current) {
        groupRef.current.position.set(PLAYER_SPAWN.x, getSurfaceHeight(PLAYER_SPAWN.x, PLAYER_SPAWN.z, 0), PLAYER_SPAWN.z);
        groupRef.current.rotation.y = Math.PI;
      }
      mixer.update(dt);
      // Very slow wide dolly (75 s loop) across the misty dusk valley
      const phase = (state.clock.elapsedTime / 75.0) * Math.PI * 2;
      camera.position.set(
        Math.sin(phase) * 4.2 - 1.2,
        2.35 + Math.sin(phase * 0.5) * 0.25,
        10.8 + Math.cos(phase) * 1.4
      );
      camera.lookAt(0.5, 1.35, -6.5);
      return;
    }

    if (br.phase === 'none' && camp.phase === 'none' && story.screenMode === 'story_showcase') {
      fadeTo('idle', 0.2);
      if (groupRef.current) {
        groupRef.current.position.set(PLAYER_SPAWN.x, getSurfaceHeight(PLAYER_SPAWN.x, PLAYER_SPAWN.z, 0), PLAYER_SPAWN.z);
        groupRef.current.rotation.y = Math.PI;
      }
      mixer.update(dt);
      const tSlow = (state.clock.elapsedTime * 0.14) % 1.0;
      const shots: Array<{ from: [number, number, number]; to: [number, number, number]; look: [number, number, number] }> = [
        { from: [0, 8.5, 14], to: [0, 7.2, 8], look: [0, 6.5, -45] },         // 1. Beyond the mist
        { from: [-4, 3.6, -2], to: [-1.5, 3.1, -5], look: [2.5, 1.4, -10.5] }, // 2. Valley of Ten Thousand Beasts
        { from: [-10, 2.8, -8], to: [-8.2, 2.2, -11.5], look: [-6.5, 1.0, -16] }, // 3. Paper Hands
        { from: [6.2, 2.2, -3.5], to: [4.6, 1.8, -5.2], look: [2.8, 1.1, -7.0] }, // 4. Elder remembers
        { from: [1.6, 1.5, 9.8], to: [0.9, 1.3, 8.2], look: [0, 1.0, 6.5] },  // 5. Stranger with a staff
        { from: [-5, 5.2, 12], to: [3, 4.4, 9], look: [0, 1.5, -10] },        // 6. Your choices
      ];
      const sh = shots[Math.min(shots.length - 1, story.storyCardIndex)];
      camera.position.set(
        THREE.MathUtils.lerp(sh.from[0], sh.to[0], tSlow),
        THREE.MathUtils.lerp(sh.from[1], sh.to[1], tSlow),
        THREE.MathUtils.lerp(sh.from[2], sh.to[2], tSlow)
      );
      camera.lookAt(sh.look[0], sh.look[1], sh.look[2]);
      return;
    }

    // --- BEAT 1 ARRIVAL SHORT IN-ENGINE INTRO (skippable, 6s walk up the path) ---
    if (br.phase === 'none' && story.beat1IntroActive) {
      beat1TimerRef.current += dt;
      fadeTo('walk', 0.16);
      posRef.current.z = Math.max(2.6, PLAYER_SPAWN.z - beat1TimerRef.current * 0.72);
      posRef.current.x = THREE.MathUtils.lerp(posRef.current.x, Math.sin(posRef.current.z * 0.16) * 1.35, dt * 4);
      posRef.current.y = getSurfaceHeight(posRef.current.x, posRef.current.z, posRef.current.y);
      yawRef.current = Math.PI;
      if (groupRef.current) {
        groupRef.current.position.copy(posRef.current);
        groupRef.current.rotation.y = yawRef.current;
      }
      mixer.update(dt);
      camera.position.lerp(new THREE.Vector3(posRef.current.x + 1.4, posRef.current.y + 2.2, posRef.current.z + 5.2), 1 - Math.exp(-3 * dt));
      camera.lookAt(posRef.current.x, posRef.current.y + 1.1, posRef.current.z - 2.0);
      if (beat1TimerRef.current >= 5.5) {
        beat1TimerRef.current = 0;
        story.finishBeat1Intro();
      }
      return;
    }

    // Update positional spring water ambience volume
    const distToSpring = Math.hypot(posRef.current.x - SPRING_POS.x, posRef.current.z - SPRING_POS.z);
    audioManager.updateSpringProximity(distToSpring);

    // 0. Handle respawn at the Spring on player death
    if (store.respawnNonce !== lastRespawnNonce.current) {
      lastRespawnNonce.current = store.respawnNonce;
      audioManager.playSfx('respawn', 0.9);
      activeClimbRef.current = null;
      mantleRef.current.active = false;
      strikeTimerRef.current = 0;
      slideTimerRef.current = 0;
      focusTimerRef.current = 0;
      posRef.current.set(0.2, getSurfaceHeight(0.2, -5.6, 0), -5.6);
      yawRef.current = Math.PI;
      velYRef.current = 0;
      groundedRef.current = true;
      fadeTo('idle', 0.1, true);
    }

    // 1. Manual camera orbit: pointer-lock / mouse drag + Q/E + Left/Right arrows
    const { dx, dy } = store.consumeCamDrag();
    const camKeyTurn =
      (k.KeyQ || k.ArrowLeft ? 1 : 0) - (k.KeyE || k.ArrowRight ? 1 : 0);

    if (dx !== 0 || dy !== 0) {
      camYawRef.current -= dx * 0.0055;
      // Full vertical orbit: look all the way up to the sky (-68 deg) or steeply down from overhead (+85 deg)
      camPitchRef.current = Math.max(-1.18, Math.min(1.48, camPitchRef.current + dy * 0.005));
      manualLookTimerRef.current = 0.55;
    }
    if (camKeyTurn !== 0 && !store.dialogueOpen) {
      camYawRef.current += camKeyTurn * CAM_KEY_ROT_SPEED * dt;
      manualLookTimerRef.current = 0.55;
    }
    if (manualLookTimerRef.current > 0) {
      manualLookTimerRef.current = Math.max(0, manualLookTimerRef.current - dt);
    }

    // Process BR combat juice events (weapon-clash sparks, ~60 ms hit freeze, small camera nudge)
    if (br.phase === 'playing' && br.combatJuice.nonce !== lastJuiceNonceRef.current) {
      lastJuiceNonceRef.current = br.combatJuice.nonce;
      const cj = br.combatJuice;
      hitStopTimerRef.current = cj.kind === 'finisher' ? 0.075 : 0.06;
      const nudgeScale = cj.kind === 'finisher' ? 0.24 : cj.kind === 'parry' ? 0.18 : 0.11;
      camNudgeRef.current.set(cj.nudgeX * nudgeScale, 0.05, cj.nudgeZ * nudgeScale);
      shakeRef.current = Math.max(shakeRef.current, cj.kind === 'parry' ? 0.12 : 0.08);
      if (vfxRef.current) {
        tmpImpactPos.set(cj.x, cj.y, cj.z);
        vfxRef.current.spawnSparks(
          tmpImpactPos,
          cj.kind === 'finisher' ? 24 : cj.kind === 'parry' ? 18 : 14,
          cj.kind === 'finisher' || cj.kind === 'parry'
        );
      }
    }

    // Decrement ~60 ms hit freeze & action timers
    const inHitStop = hitStopTimerRef.current > 0;
    if (inHitStop) hitStopTimerRef.current = Math.max(0, hitStopTimerRef.current - dt);
    const simDt = inHitStop ? 0 : dt;

    if (focusTimerRef.current > 0) focusTimerRef.current = Math.max(0, focusTimerRef.current - simDt);
    if (strikeTimerRef.current > 0) {
      strikeTimerRef.current = Math.max(0, strikeTimerRef.current - simDt);
      strikeElapsedRef.current += simDt;
    }
    if (comboWindowRef.current > 0) comboWindowRef.current = Math.max(0, comboWindowRef.current - simDt);
    if (slideTimerRef.current > 0) slideTimerRef.current = Math.max(0, slideTimerRef.current - simDt);
    if (invulnTimerRef.current > 0) invulnTimerRef.current = Math.max(0, invulnTimerRef.current - dt);

    // 2. Handle Interact (G / mobile Interact) for attaching/detaching climbables
    const nearClimb =
      br.phase === 'playing'
        ? BR_CLIMBABLES.find(
            (c) =>
              Math.hypot(posRef.current.x - c.x, posRef.current.z - c.z) <= c.halfWidth + 1.2 &&
              posRef.current.y >= c.minY - 0.8 &&
              posRef.current.y <= c.maxY + 0.5
          ) ?? null
        : findNearestClimbable(posRef.current.x, posRef.current.y, posRef.current.z);
    if (store.interactNonce !== lastInteractNonce.current) {
      lastInteractNonce.current = store.interactNonce;
      if (!store.dialogueOpen && !mantleRef.current.active) {
        if (activeClimbRef.current) {
          // Detach from ladder
          activeClimbRef.current = null;
          groundedRef.current = false;
          velYRef.current = 1.2;
        } else if (nearClimb) {
          // Attach to climbable surface
          activeClimbRef.current = nearClimb;
          strikeTimerRef.current = 0;
          focusTimerRef.current = 0;
          slideTimerRef.current = 0;
          velYRef.current = 0;
          groundedRef.current = false;
          posRef.current.x = nearClimb.x + nearClimb.normalX * 0.42;
          posRef.current.z = nearClimb.z + nearClimb.normalZ * 0.42;
          posRef.current.y = Math.max(nearClimb.minY + 0.15, Math.min(nearClimb.maxY - 0.5, posRef.current.y));
          // Face into the ladder (-normal)
          yawRef.current = Math.atan2(-nearClimb.normalX, -nearClimb.normalZ);
          fadeTo('climb_idle', 0.10, true);
        }
      }
    }

    // 3. Mantling state (smooth automatic arc up onto ledge)
    if (mantleRef.current.active) {
      mantleRef.current.t += dt;
      const u = Math.min(1, mantleRef.current.t / mantleRef.current.duration);
      const ease = u * u * (3 - 2 * u);
      posRef.current.lerpVectors(mantleRef.current.start, mantleRef.current.end, ease);
      // Slight upward arc during mantle press
      posRef.current.y += Math.sin(u * Math.PI) * 0.25;
      fadeTo('mantle', 0.08);
      if (u >= 1) {
        mantleRef.current.active = false;
        posRef.current.copy(mantleRef.current.end);
        velYRef.current = 0;
        groundedRef.current = true;
      }
    } else if (activeClimbRef.current) {
      // 4. Climbing state (W/S or joystick Y climbs; G or Jump releases)
      const climb = activeClimbRef.current;
      const kbClimb = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
      const climbInput = Math.abs(kbClimb) > 0 ? kbClimb : store.joyY;

      if (store.jumpNonce !== lastJumpNonce.current) {
        lastJumpNonce.current = store.jumpNonce;
        activeClimbRef.current = null;
        groundedRef.current = false;
        velYRef.current = 2.8;
        posRef.current.x += climb.normalX * 0.35;
        posRef.current.z += climb.normalZ * 0.35;
        fadeTo('jump', 0.10, true);
      } else {
        if (Math.abs(climbInput) > 0.12) {
          posRef.current.y += climbInput * CLIMB_SPEED * dt;
          fadeTo('climb_up', 0.10);
          climbStepTimerRef.current += dt;
          if (climbStepTimerRef.current >= 0.36) {
            climbStepTimerRef.current = 0;
            audioManager.playSfx('climb', 0.65);
          }
        } else {
          fadeTo('climb_idle', 0.12);
        }

        // Reached top of ladder -> automatic mantle onto ledge!
        if (posRef.current.y >= climb.maxY - 0.38) {
          activeClimbRef.current = null;
          audioManager.playSfx('mantle', 0.75);
          mantleRef.current = {
            active: true,
            t: 0,
            duration: 0.55,
            start: posRef.current.clone(),
            end: new THREE.Vector3(climb.topX, climb.maxY, climb.topZ),
          };
          fadeTo('mantle', 0.08, true);
        } else if (posRef.current.y <= climb.minY + 0.02 && climbInput < -0.1) {
          // Reached bottom of ladder -> dismount cleanly
          activeClimbRef.current = null;
          posRef.current.y = getSurfaceHeight(posRef.current.x, posRef.current.z, posRef.current.y);
          groundedRef.current = true;
        }
      }
    } else {
      // 5. Normal Ground / Air / Combat state
      // Keyboard: W/S forward/back, A/D steer character + camera together (no strafing!)
      const kbFwd = !store.dialogueOpen ? (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) : 0;
      const kbSteer = !store.dialogueOpen ? (k.KeyA ? 1 : 0) - (k.KeyD ? 1 : 0) : 0;
      const joyMag = !store.dialogueOpen ? Math.min(1, Math.hypot(store.joyX, store.joyY)) : 0;

      // Action triggers with 0.24 s input buffers so taps during recovery never drop!
      const isBrMode = br.phase === 'playing';
      const isCampaignMode = camp.phase === 'playing';
      const usesBrWorld = isBrMode || isCampaignMode;
      const waterInfo = usesBrWorld
        ? getBrWaterInfo(posRef.current.x, posRef.current.z, posRef.current.y, isBrMode ? br.bridgeCut : false)
        : { inWater: false, shallow: false, swimmable: false, surfaceY: -99, depth: 0 };
      const isSwimming = usesBrWorld && waterInfo.swimmable;

      // Splash on water entry
      if (usesBrWorld && !wasInWaterRef.current && waterInfo.inWater) {
        audioManager.playWaterSplash(waterInfo.swimmable ? 0.72 : 0.45, waterInfo.swimmable);
        tmpImpactPos.set(posRef.current.x, waterInfo.surfaceY + 0.04, posRef.current.z);
        vfxRef.current?.spawnDust(tmpImpactPos, waterInfo.swimmable ? 16 : 9, waterInfo.swimmable ? 2.4 : 1.5);
      }
      wasInWaterRef.current = waterInfo.inWater;

      // Submerged hide (hold Duck / Shift in deep water for up to 5 s)
      const wantsSubmerge =
        isSwimming && (Boolean(k.ShiftLeft || k.ShiftRight) || br.submergeHeld) && br.swimStamina > 5;
      if (wantsSubmerge) {
        submergeTimerRef.current += dt;
      } else {
        submergeTimerRef.current = 0;
      }
      const isSubmerged = wantsSubmerge && submergeTimerRef.current < 5.0;
      if (isBrMode) {
        br.setSwimState(isSwimming, isSubmerged);
        audioManager.setUnderwaterMuffle(isSubmerged ? 1.0 : isSwimming ? 0.35 : 0);
      } else if (isCampaignMode) {
        camp.setPlayerSwimming(isSwimming);
        audioManager.setUnderwaterMuffle(isSwimming ? 0.35 : 0);
      }

      const playerStaggered = (isBrMode && br.playerStaggerTimer > 0) || (isCampaignMode && camp.playerStaggerTimer > 0);
      const isBlocking = ((isBrMode && br.blocking) || (isCampaignMode && camp.blocking)) && !isSwimming;
      const dialogueBlocked = !usesBrWorld && (store.dialogueOpen || Boolean(story.activeNodeId));

      if (store.strikeNonce !== lastStrikeNonce.current) {
        lastStrikeNonce.current = store.strikeNonce;
        strikeBufferRef.current = 0.28;
      } else if (strikeBufferRef.current > 0) {
        strikeBufferRef.current = Math.max(0, strikeBufferRef.current - dt);
      }

      if (store.dodgeNonce !== lastDodgeNonce.current) {
        lastDodgeNonce.current = store.dodgeNonce;
        dodgeBufferRef.current = 0.28;
      } else if (dodgeBufferRef.current > 0) {
        dodgeBufferRef.current = Math.max(0, dodgeBufferRef.current - dt);
      }

      if (store.jumpNonce !== lastJumpNonce.current) {
        lastJumpNonce.current = store.jumpNonce;
        jumpBufferRef.current = 0.26;
      } else if (jumpBufferRef.current > 0) {
        jumpBufferRef.current = Math.max(0, jumpBufferRef.current - dt);
      }

      // Heavy attack (hold HIT or H) — disabled while swimming in deep water
      if (usesBrWorld && br.lastHeavyNonce !== lastHeavyNonce.current) {
        lastHeavyNonce.current = br.lastHeavyNonce;
        if (!isSwimming && !playerStaggered && !dialogueBlocked && slideTimerRef.current <= 0.08 && strikeTimerRef.current <= 0.24) {
          if (isBlocking) {
            if (isBrMode) br.setBlocking(false);
            else camp.setPlayerBlocking(false);
          }
          const cfg = STRIKE_CONFIGS[3];
          strikeComboRef.current = 3;
          strikeIsHeavyRef.current = true;
          strikeIsKickRef.current = false;
          strikeTimerRef.current = cfg.duration;
          strikeElapsedRef.current = 0;
          strikeImpactFiredRef.current = false;
          comboWindowRef.current = 0;
          focusTimerRef.current = 0;
          audioManager.playSfx('staff_swing', 0.85, -0.1);
          fadeTo('strike_3', 0.08, true);
        }
      }

      // Character Skills (2 active + 1 Ultimate from characters.ts) — works in BOTH Battle Royale & Campaign!
      const activeCharDef = getCharacterDef(
        isCampaignMode ? camp.save.selectedFighterId : br.profile.selectedCharacterId
      );
      let triggeredSkillId: string | null = null;
      if (isBrMode && br.lastSkillEvent.nonce !== lastSkillNonce.current) {
        lastSkillNonce.current = br.lastSkillEvent.nonce;
        triggeredSkillId = br.lastSkillEvent.skillId;
      } else if (isCampaignMode && camp.lastSkillEvent.nonce !== lastCampaignSkillNonce.current) {
        lastCampaignSkillNonce.current = camp.lastSkillEvent.nonce;
        triggeredSkillId = camp.lastSkillEvent.skillId;
      }
      if (triggeredSkillId) {
        const skId = triggeredSkillId;
        if (skId === 'ice_slide') {
          slideTimerRef.current = 0.60;
          invulnTimerRef.current = 0.48;
          slideDirRef.current.set(Math.sin(yawRef.current), Math.cos(yawRef.current)).normalize();
          vfxRef.current?.spawnDust(posRef.current, 16, 2.6);
          fadeTo('duck_slide', 0.05, true);
        } else if (skId === 'overhead_bonk' || skId === 'focus_surge' || skId === 'frost_staff') {
          const cfg = STRIKE_CONFIGS[3];
          strikeComboRef.current = 3;
          strikeIsHeavyRef.current = true;
          strikeIsKickRef.current = false;
          strikeTimerRef.current = cfg.duration;
          strikeElapsedRef.current = 0;
          strikeImpactFiredRef.current = false;
          fadeTo('strike_3', 0.06, true);
        } else if (skId === 'staff_combo' || skId === 'home_run' || skId === 'pop_combo') {
          strikeComboRef.current = 2;
          strikeIsHeavyRef.current = skId === 'home_run';
          strikeIsKickRef.current = skId === 'home_run';
          strikeTimerRef.current = skId === 'pop_combo' ? 0.36 : 0.48;
          strikeElapsedRef.current = 0;
          strikeImpactFiredRef.current = false;
          if (skId === 'pop_combo') {
            shoutTimerRef.current = 0.42;
            vfxRef.current?.spawnDust(posRef.current, 10, 2.0);
          }
          fadeTo(skId === 'home_run' ? 'kick' : 'strike_2', 0.05, true);
        } else if (skId === 'pounce') {
          groundedRef.current = false;
          velYRef.current = 5.4;
          plungeActiveRef.current = true;
          shoutTimerRef.current = 0.55;
          posRef.current.x += Math.sin(yawRef.current) * 1.1;
          posRef.current.z += Math.cos(yawRef.current) * 1.1;
          vfxRef.current?.spawnDust(posRef.current, 14, 2.4);
          fadeTo('jump', 0.05, true);
        } else if (skId === 'screech') {
          focusTimerRef.current = 0.52;
          shoutTimerRef.current = 0.90;
          shakeRef.current = Math.max(shakeRef.current, 0.22);
          tmpImpactPos.set(posRef.current.x, posRef.current.y + 0.85, posRef.current.z);
          vfxRef.current?.triggerShockwave(tmpImpactPos);
          vfxRef.current?.spawnSparks(tmpImpactPos, 22, true);
          store.emitStrikeHit(posRef.current.x, posRef.current.y, posRef.current.z, yawRef.current, 36, true);
          fadeTo('much_focus', 0.06, true);
        } else if (skId === 'paper_stars') {
          strikeTimerRef.current = 0.34;
          strikeElapsedRef.current = 0;
          strikeImpactFiredRef.current = true;
          fadeTo('strike_1', 0.06, true);
        } else {
          // Buff / Smoke / Counter Parry
          focusTimerRef.current = 0.45;
          vfxRef.current?.spawnSparks(
            tmpImpactPos.set(posRef.current.x, posRef.current.y + 0.9, posRef.current.z),
            16,
            true
          );
          fadeTo('much_focus', 0.08, true);
        }
      }

      // Kick / Shove (breaks blocking enemy's guard; also works as weak shove in deep water!)
      if (usesBrWorld && br.lastKickNonce !== lastKickNonce.current) {
        lastKickNonce.current = br.lastKickNonce;
        if (!playerStaggered && !dialogueBlocked && slideTimerRef.current <= 0.08 && strikeTimerRef.current <= 0.22) {
          if (isBlocking) {
            if (isBrMode) br.setBlocking(false);
            else camp.setPlayerBlocking(false);
          }
          strikeComboRef.current = 1;
          strikeIsHeavyRef.current = !isSwimming;
          strikeIsKickRef.current = true;
          strikeTimerRef.current = 0.34;
          strikeElapsedRef.current = 0;
          strikeImpactFiredRef.current = false;
          focusTimerRef.current = 0;
          if (isSwimming) {
            audioManager.playWaterSplash(0.5, false);
          } else {
            audioManager.playSfx('duck_slide', 0.72, 0.12);
          }
          fadeTo('kick', 0.05, true);
        }
      }

      if (strikeBufferRef.current > 0 && !playerStaggered && !dialogueBlocked && slideTimerRef.current <= 0.08) {
        if (isSwimming) {
          // Deep water: only a weak shove is allowed (no full staff combo)
          if (strikeTimerRef.current <= 0.22) {
            strikeBufferRef.current = 0;
            strikeComboRef.current = 1;
            strikeIsHeavyRef.current = false;
            strikeIsKickRef.current = true;
            strikeTimerRef.current = 0.32;
            strikeElapsedRef.current = 0;
            strikeImpactFiredRef.current = false;
            audioManager.playWaterSplash(0.5, false);
            fadeTo('kick', 0.06, true);
          }
        } else if (!groundedRef.current && usesBrWorld) {
          // Jump Plunge Attack!
          strikeBufferRef.current = 0;
          plungeActiveRef.current = true;
          velYRef.current = Math.min(velYRef.current, -11.5);
          strikeIsHeavyRef.current = true;
          strikeIsKickRef.current = false;
          fadeTo('strike_3', 0.06, true);
        } else if (isBrMode && br.activeSlot === 'ranged' && br.rangedWeapon !== 'none') {
          if (strikeTimerRef.current <= 0.22) {
            if (isBlocking) br.setBlocking(false);
            strikeBufferRef.current = 0;
            strikeTimerRef.current = 0.40;
            focusTimerRef.current = 0;
            br.fireRangedShot(posRef.current.x, posRef.current.y, posRef.current.z, yawRef.current);
            fadeTo('strike_1', 0.06, true);
          }
        } else if (strikeTimerRef.current <= 0.24) {
          if (isBlocking) br.setBlocking(false);
          strikeBufferRef.current = 0;
          strikeIsHeavyRef.current = false;
          strikeIsKickRef.current = false;
          let nextHit: 1 | 2 | 3 = 1;
          if (comboWindowRef.current > 0) {
            if (strikeComboRef.current === 1) nextHit = 2;
            else if (strikeComboRef.current === 2) nextHit = 3;
            else nextHit = 1;
          }
          const cfg = STRIKE_CONFIGS[nextHit];
          strikeComboRef.current = nextHit;
          strikeTimerRef.current = cfg.duration;
          strikeElapsedRef.current = 0;
          strikeImpactFiredRef.current = false;
          comboWindowRef.current = cfg.duration + 0.65;
          focusTimerRef.current = 0;
          // Sprint attack lunge boost when striking at full run!
          if (joyMag > 0.65 || kbFwd > 0) {
            const lx = Math.sin(yawRef.current) * 0.55;
            const lz = Math.cos(yawRef.current) * 0.55;
            const res = usesBrWorld
              ? resolveBrCollisions(posRef.current.x + lx, posRef.current.z + lz, posRef.current.y, isBrMode ? new Set(br.brokenCrates) : new Set<string>())
              : resolveCollisions(posRef.current.x + lx, posRef.current.z + lz, posRef.current.y);
            posRef.current.x = res.x;
            posRef.current.z = res.z;
          }
          audioManager.playSfx('staff_swing', 0.75);
          story.markDrill('strike');
          fadeTo(cfg.clip, 0.06, true);
        }
      }

      if (dodgeBufferRef.current > 0 && !isSwimming && !playerStaggered && !dialogueBlocked && slideTimerRef.current <= 0) {
        dodgeBufferRef.current = 0;
        if (isBrMode && br.blocking) br.setBlocking(false);
        // Cancel window: dodge can cancel strike recovery immediately!
        slideTimerRef.current = SLIDE_DURATION;
        invulnTimerRef.current = SLIDE_IFRAMES;
        strikeTimerRef.current = 0;
        focusTimerRef.current = 0;
        audioManager.playSfx('duck_slide', 0.8);
        story.markDrill('dodge');
        if (joyMag > 0.1) {
          const sinC = Math.sin(camYawRef.current);
          const cosC = Math.cos(camYawRef.current);
          slideDirRef.current
            .set(store.joyX * cosC - store.joyY * sinC, -store.joyX * sinC - store.joyY * cosC)
            .normalize();
          yawRef.current = Math.atan2(slideDirRef.current.x, slideDirRef.current.y);
        } else if (kbFwd !== 0 || kbSteer !== 0) {
          slideDirRef.current.set(Math.sin(yawRef.current), Math.cos(yawRef.current)).normalize();
        } else {
          // Neutral Dodge tap -> quick Back-step for short duel spacing!
          slideTimerRef.current = 0.28;
          invulnTimerRef.current = 0.24;
          slideDirRef.current.set(-Math.sin(yawRef.current), -Math.cos(yawRef.current)).normalize();
        }
        vfxRef.current?.spawnDust(posRef.current, 10, 1.8);
        fadeTo('duck_slide', 0.06, true);
      }

      if (jumpBufferRef.current > 0 && !playerStaggered && !dialogueBlocked && slideTimerRef.current <= 0) {
        if (isSwimming) {
          // Ledge exit: press Jump at shore edge to climb out onto dry bank!
          jumpBufferRef.current = 0;
          const shore = findBrShoreExit(posRef.current.x, posRef.current.z, yawRef.current, waterInfo.surfaceY);
          if (shore) {
            audioManager.playWaterSplash(0.6, false);
            audioManager.playSfx('mantle', 0.75);
            mantleRef.current = {
              active: true,
              t: 0,
              duration: 0.45,
              start: posRef.current.clone(),
              end: new THREE.Vector3(shore.topX, shore.topY, shore.topZ),
            };
            velYRef.current = 0;
            fadeTo('mantle', 0.08, true);
          }
        } else if (groundedRef.current) {
          jumpBufferRef.current = 0;
          if (isBrMode && br.blocking) br.setBlocking(false);
          focusTimerRef.current = 0;
          velYRef.current = JUMP_VELOCITY;
          groundedRef.current = false;
          strikeTimerRef.current = 0;
          audioManager.playSfx('jump', 0.72);
          fadeTo('jump', 0.10, true);
        }
      }

      if (store.focusNonce !== lastFocusNonce.current) {
        lastFocusNonce.current = store.focusNonce;
        if (!store.dialogueOpen && !story.activeNodeId && groundedRef.current && slideTimerRef.current <= 0) {
          focusTimerRef.current = 1.80;
          strikeTimerRef.current = 0;
          audioManager.playSfx('focus_activate', 0.8);
          fadeTo('much_focus', 0.14, true);
        }
      }

      // Focus end cue
      const nowFocused = focusTimerRef.current > 0;
      if (wasFocusedRef.current && !nowFocused) {
        audioManager.playSfx('focus_end', 0.65);
      }
      wasFocusedRef.current = nowFocused;

      // Resolve active lock-on target (auto-release if dead or > 24 m away)
      let lockedTarget =
        isBrMode && br.lockedTargetId
          ? br.fighters.find((f) => f.id === br.lockedTargetId && f.alive) ?? null
          : null;
      if (lockedTarget && Math.hypot(lockedTarget.x - posRef.current.x, lockedTarget.z - posRef.current.z) > 24.0) {
        br.clearLockOn();
        lockedTarget = null;
      }

      // Movement & Steering (player can keep moving while striking!)
      const isBrPlaying = br.phase === 'playing';
      const busy =
        focusTimerRef.current > 0 ||
        playerStaggered ||
        (!isBrPlaying && (store.dialogueOpen || Boolean(story.activeNodeId))) ||
        story.settingsOpen;
      let moveMag = 0;
      let isSprinting = false;

      if (slideTimerRef.current > 0) {
        const progress = 1 - slideTimerRef.current / SLIDE_DURATION;
        const slideScale = Math.pow(1 - progress, 0.75);
        const nextSlideX = posRef.current.x + slideDirRef.current.x * SLIDE_SPEED * slideScale * simDt;
        const nextSlideZ = posRef.current.z + slideDirRef.current.y * SLIDE_SPEED * slideScale * simDt;
        const res = usesBrWorld
          ? resolveBrCollisions(nextSlideX, nextSlideZ, posRef.current.y, isBrPlaying ? new Set(br.brokenCrates) : new Set<string>())
          : resolveCollisions(nextSlideX, nextSlideZ, posRef.current.y);
        posRef.current.x = res.x;
        posRef.current.z = res.z;
        moveMag = 1;
      } else if (!busy) {
        let wx = 0;
        let wz = 0;

        if (lockedTarget) {
          const toX = lockedTarget.x - posRef.current.x;
          const toZ = lockedTarget.z - posRef.current.z;
          const lockYaw = Math.atan2(toX, toZ);
          yawRef.current = wrapAngle(yawRef.current + wrapAngle(lockYaw - yawRef.current) * Math.min(1, simDt * 14));
          const fwdX = Math.sin(lockYaw);
          const fwdZ = Math.cos(lockYaw);
          const rightX = -fwdZ;
          const rightZ = fwdX;
          if (kbFwd !== 0 || kbSteer !== 0) {
            wx = fwdX * kbFwd + rightX * kbSteer;
            wz = fwdZ * kbFwd + rightZ * kbSteer;
            const l = Math.hypot(wx, wz) || 1;
            wx /= l;
            wz /= l;
            moveMag = 0.85;
          } else if (joyMag > 0.08) {
            const sinC = Math.sin(camYawRef.current);
            const cosC = Math.cos(camYawRef.current);
            wx = store.joyX * cosC - store.joyY * sinC;
            wz = -store.joyX * sinC - store.joyY * cosC;
            const len = Math.hypot(wx, wz) || 1;
            wx /= len;
            wz /= len;
            moveMag = joyMag;
          }
        } else {
          if (kbSteer !== 0) {
            const turnDelta = kbSteer * STEER_SPEED * simDt;
            yawRef.current = wrapAngle(yawRef.current + turnDelta);
            if (manualLookTimerRef.current <= 0 && strikeTimerRef.current <= 0) {
              camYawRef.current = wrapAngle(camYawRef.current + turnDelta);
            }
          }

          if (kbFwd !== 0) {
            wx = Math.sin(yawRef.current) * kbFwd;
            wz = Math.cos(yawRef.current) * kbFwd;
            moveMag = kbFwd > 0 ? 1.0 : 0.48;
          } else if (joyMag > 0.08) {
            const sinC = Math.sin(camYawRef.current);
            const cosC = Math.cos(camYawRef.current);
            wx = store.joyX * cosC - store.joyY * sinC;
            wz = -store.joyX * sinC - store.joyY * cosC;
            const len = Math.hypot(wx, wz);
            if (len > 1e-4) {
              wx /= len;
              wz /= len;
            }
            moveMag = joyMag;
            const targetYaw = Math.atan2(wx, wz);
            yawRef.current = wrapAngle(yawRef.current + wrapAngle(targetYaw - yawRef.current) * Math.min(1, simDt * 18.0));
          }
        }

        if (moveMag > 0.08) {
          const isBr = br.phase === 'playing' || camp.phase === 'playing';
          const speedBuff =
            (br.phase === 'playing' && br.speedBuffTimer > 0) ||
            (camp.phase === 'playing' && camp.speedBuffTimer > 0);
          const charSpeedMult = isBr ? activeCharDef.mods.moveSpeedMult * (speedBuff ? 1.25 : 1.0) : 1.0;
          const charSwimMult = isBr ? activeCharDef.mods.swimSpeedMult : 1.0;
          // Swimming: 60% of walking speed * character swim passive, no sprint. Shallow wading: 30% slower.
          const wantsSprint = !isSwimming && moveMag > 0.52 && !isBlocking;
          isSprinting = wantsSprint;
          const cappedMag = isBr && isBlocking ? Math.min(0.52, moveMag) : moveMag;
          const baseSpeed = isSwimming
            ? WALK_SPEED * 0.60 * charSwimMult * Math.min(1, moveMag)
            : (cappedMag < 0.52 ? WALK_SPEED * (cappedMag / 0.52) : RUN_SPEED * cappedMag) * charSpeedMult;
          const strikeMoveScale =
            strikeTimerRef.current > 0 ? (strikeComboRef.current === 3 ? 0.65 : 0.85) : 1.0;
          const blockMult = isBlocking ? 0.48 : 1.0;
          const waterMult = isSwimming ? 1.0 : waterInfo.shallow ? 0.70 : 1.0;

          const probeDist = 0.45;
          const curSurfY = isBr
            ? getBrSurfaceHeight(posRef.current.x, posRef.current.z, posRef.current.y, br.phase === 'playing' ? br.bridgeCut : false)
            : getSurfaceHeight(posRef.current.x, posRef.current.z, posRef.current.y);
          const aheadSurfY = isBr
            ? getBrSurfaceHeight(posRef.current.x + wx * probeDist, posRef.current.z + wz * probeDist, posRef.current.y, br.phase === 'playing' ? br.bridgeCut : false)
            : getSurfaceHeight(posRef.current.x + wx * probeDist, posRef.current.z + wz * probeDist, posRef.current.y);
          const slope = (aheadSurfY - curSurfY) / probeDist;
          const slopeMult = Math.max(0.78, Math.min(1.16, 1.0 - slope * 0.35));

          const speed = baseSpeed * strikeMoveScale * blockMult * slopeMult * waterMult;
          const resolved = isBr
            ? resolveBrCollisions(
                posRef.current.x + wx * speed * simDt,
                posRef.current.z + wz * speed * simDt,
                posRef.current.y,
                br.phase === 'playing' ? new Set(br.brokenCrates) : new Set<string>()
              )
            : resolveCollisions(
                posRef.current.x + wx * speed * simDt,
                posRef.current.z + wz * speed * simDt,
                posRef.current.y
              );
          posRef.current.x = resolved.x;
          posRef.current.z = resolved.z;

          // Keep player inside active Campaign mission zone circle
          if (camp.phase === 'playing') {
            camp.markTutorialStep('moved');
            const m = getCampaignMission(camp.activeMissionId);
            if (m) {
              const dxZ = posRef.current.x - m.zoneCircle.x;
              const dzZ = posRef.current.z - m.zoneCircle.z;
              const distZ = Math.hypot(dxZ, dzZ);
              const maxR = m.zoneCircle.radius - 0.8;
              if (distZ > maxR && distZ > 0.01) {
                posRef.current.x = m.zoneCircle.x + (dxZ / distZ) * maxR;
                posRef.current.z = m.zoneCircle.z + (dzZ / distZ) * maxR;
              }
            }
          }
          story.markDrill('move');

          if (isSwimming || waterInfo.shallow) {
            rippleTimerRef.current += simDt;
            if (rippleTimerRef.current >= (isSwimming ? 0.48 : 0.38)) {
              rippleTimerRef.current = 0;
              audioManager.playWaterSplash(isSwimming ? 0.22 : 0.28, false);
              tmpImpactPos.set(posRef.current.x, waterInfo.surfaceY + 0.03, posRef.current.z);
              vfxRef.current?.spawnDust(tmpImpactPos, 4, 1.1);
            }
          } else if (groundedRef.current) {
            footstepTimerRef.current += simDt;
            const strideInterval = isSprinting ? 0.30 : 0.46;
            if (footstepTimerRef.current >= strideInterval) {
              footstepTimerRef.current = 0;
              const onBridge = getBridgeDeckY(posRef.current.x, posRef.current.z) !== null;
              const onStone = getPathFactor(posRef.current.x, posRef.current.z) > 0.25;
              const stepSfx = onBridge ? 'footstep_wood' : onStone ? 'footstep_stone' : 'footstep_grass';
              audioManager.playSfx(stepSfx, 0.45);
            }
          }
        }
      }

      if (isBrPlaying) {
        br.tickCombatResources(dt, isSprinting);
        // Report player noise radius to AI hearing scaled by character stealth passive
        const rawNoise = isSprinting ? 18 : moveMag > 0.08 ? 7 : 2;
        const stealthMult = activeCharDef.mods.stealthNoiseMult * (br.speedBuffTimer > 0 ? 0.4 : 1.0);
        br.setPlayerNoiseRadius((br.inTallGrass || br.submerged ? rawNoise * 0.45 : rawNoise) * stealthMult);
      }

      // Auto-follow camera (DESKTOP KEYBOARD ONLY): swings smoothly behind facing (~0.4 s soft lag)
      // 0.5 s after moving again; on mobile virtual joystick, ONLY dragging the screen rotates the camera!
      if (kbFwd > 0) {
        movingGraceRef.current += dt;
        if (
          movingGraceRef.current >= 0.5 &&
          manualLookTimerRef.current <= 0 &&
          strikeTimerRef.current <= 0
        ) {
          const desiredCamYaw = wrapAngle(yawRef.current + Math.PI);
          const diff = wrapAngle(desiredCamYaw - camYawRef.current);
          camYawRef.current = wrapAngle(camYawRef.current + diff * (1 - Math.exp(-2.6 * dt)));
        }
      } else {
        movingGraceRef.current = 0;
      }

      // Vertical physics, swimming buoyancy, or walkable bridge/stairs/ledge height
      const surfY =
        br.phase === 'playing' || camp.phase === 'playing'
          ? getBrSurfaceHeight(posRef.current.x, posRef.current.z, posRef.current.y, br.phase === 'playing' ? br.bridgeCut : false)
          : getSurfaceHeight(posRef.current.x, posRef.current.z, posRef.current.y);
      if (isSwimming) {
        const bob = Math.sin(state.clock.elapsedTime * 2.6) * 0.045;
        const sinkDrop = (isSubmerged ? 0.38 : 0) + (br.swimStamina <= 0 ? 0.28 : 0);
        const targetSwimY = Math.max(surfY, waterInfo.surfaceY - 0.56 - sinkDrop + bob);
        posRef.current.y = THREE.MathUtils.lerp(posRef.current.y, targetSwimY, Math.min(1, dt * 8));
        velYRef.current = 0;
        groundedRef.current = true;
        plungeActiveRef.current = false;
      } else if (!groundedRef.current) {
        velYRef.current -= GRAVITY * simDt;
        posRef.current.y += velYRef.current * simDt;

        // Auto ledge grab & mantle when jumping toward a rock/cliff/ledge (works in Story, BR & Campaign!)
        const mantleTarget = usesBrWorld
          ? checkBrLedgeMantle(posRef.current.x, posRef.current.y, posRef.current.z, yawRef.current)
          : checkLedgeMantle(posRef.current.x, posRef.current.y, posRef.current.z, yawRef.current);
        if (mantleTarget && velYRef.current > -3.5) {
          mantleRef.current = {
            active: true,
            t: 0,
            duration: 0.50,
            start: posRef.current.clone(),
            end: new THREE.Vector3(mantleTarget.topX, mantleTarget.topY, mantleTarget.topZ),
          };
          velYRef.current = 0;
          fadeTo('mantle', 0.08, true);
        } else if (posRef.current.y <= surfY) {
          posRef.current.y = surfY;
          velYRef.current = 0;
          groundedRef.current = true;
          if (plungeActiveRef.current) {
            plungeActiveRef.current = false;
            audioManager.playSfx('staff_slam', 0.9);
            shakeRef.current = Math.max(shakeRef.current, 0.20);
            tmpImpactPos.set(posRef.current.x, surfY, posRef.current.z);
            vfxRef.current?.triggerShockwave(tmpImpactPos);
            vfxRef.current?.spawnDust(tmpImpactPos, 18, 3.0);
            store.emitStrikeHit(posRef.current.x, surfY, posRef.current.z, yawRef.current, 42, true);
          } else {
            audioManager.playSfx('land', 0.65);
          }
        }
      } else {
        // Walk off a high ledge -> enter air fall; otherwise smoothly follow steps/bridge/slopes
        if (posRef.current.y - surfY > 0.55) {
          groundedRef.current = false;
        } else {
          posRef.current.y = THREE.MathUtils.lerp(posRef.current.y, surfY, Math.min(1, dt * 20));
        }
      }

      // Update shout morph target (Popcat's O-mouth on skills/shouts, subtle on other fighters)
      if (shoutMeshes.length > 0) {
        if (shoutTimerRef.current > 0) {
          shoutTimerRef.current = Math.max(0, shoutTimerRef.current - dt);
        }
        const targetShout = shoutTimerRef.current > 0 ? Math.min(1, shoutTimerRef.current * 3.5) : 0;
        for (const sm of shoutMeshes) {
          if (sm.mesh.morphTargetInfluences) {
            sm.mesh.morphTargetInfluences[sm.idx] = THREE.MathUtils.lerp(
              sm.mesh.morphTargetInfluences[sm.idx] ?? 0,
              targetShout,
              Math.min(1, dt * 18)
            );
          }
        }
      }

      // Locomotion animation state machine
      if (playerStaggered) {
        fadeTo('hurt', 0.08);
      } else if (isSwimming) {
        fadeTo(strikeTimerRef.current > 0 ? 'kick' : 'swim', 0.12);
      } else if (slideTimerRef.current > 0) {
        fadeTo('duck_slide', 0.06);
      } else if (strikeTimerRef.current > 0) {
        fadeTo(strikeIsKickRef.current ? 'kick' : STRIKE_CONFIGS[strikeComboRef.current].clip, 0.07);
      } else if (isBlocking) {
        fadeTo(moveMag > 0.08 ? 'walk' : 'much_focus', 0.10);
      } else if (focusTimerRef.current > 0) {
        fadeTo('much_focus', 0.14);
      } else if (!groundedRef.current) {
        fadeTo('jump', 0.10);
      } else if (isSprinting && !busy) {
        fadeTo('run', 0.16);
      } else if (moveMag > 0.08 && !busy) {
        fadeTo('walk', 0.16);
      } else {
        fadeTo('idle', 0.20);
      }
    }

    if (groupRef.current) {
      groupRef.current.position.copy(posRef.current);
      groupRef.current.rotation.y = yawRef.current;
    }

    if (focusAuraRef.current) {
      const active = focusTimerRef.current > 0;
      focusAuraRef.current.visible = active;
      if (active) {
        const s = 1.0 + Math.sin(focusTimerRef.current * 8.0) * 0.12;
        focusAuraRef.current.scale.set(s, 1, s);
      }
    }

    if (simDt > 0) {
      mixer.update(simDt);
    }

    // 6. Strike VFX: staff tip ribbon trail + impact hit-stop, sparks, shockwave, shake, FOV punch
    if (strikeTimerRef.current > 0 && vfxRef.current) {
      const cfg = STRIKE_CONFIGS[strikeComboRef.current];
      const elapsed = strikeElapsedRef.current;
      if (groupRef.current) groupRef.current.updateMatrixWorld(true);

      if (staffObj) {
        tmpInner.set(0, 0, 0.16);
        tmpTip.set(0, 0, 0.68);
        staffObj.localToWorld(tmpInner);
        staffObj.localToWorld(tmpTip);
      } else {
        const fwdX = Math.sin(yawRef.current);
        const fwdZ = Math.cos(yawRef.current);
        tmpInner.set(posRef.current.x + fwdX * 0.45, posRef.current.y + 0.85, posRef.current.z + fwdZ * 0.45);
        tmpTip.set(posRef.current.x + fwdX * 1.15, posRef.current.y + 0.95, posRef.current.z + fwdZ * 1.15);
      }

      if (!strikeIsKickRef.current && elapsed >= cfg.trailStart && elapsed <= cfg.trailEnd && !inHitStop) {
        vfxRef.current.pushTrailSample(tmpInner, tmpTip);
      }

      if (!strikeImpactFiredRef.current && elapsed >= (strikeIsKickRef.current ? 0.14 : cfg.impactTime)) {
        strikeImpactFiredRef.current = true;
        hitStopTimerRef.current = Math.max(hitStopTimerRef.current, 0.06);
        shakeRef.current = Math.max(shakeRef.current, cfg.shake);
        fovPunchRef.current = Math.max(fovPunchRef.current, cfg.fovBoost);
        vfxRef.current.spawnSparks(tmpTip, cfg.sparkCount, cfg.heavy || strikeIsHeavyRef.current);

        // Broadcast weapon sweep hit scaled by character power & Battle Cry buff (BR + Campaign!)
        const isHeavy = cfg.heavy || strikeIsHeavyRef.current;
        const charDefHit =
          camp.phase === 'playing'
            ? getCharacterDef(camp.save.selectedFighterId)
            : br.phase === 'playing'
              ? getCharacterDef(br.profile.selectedCharacterId)
              : null;
        const dmgBuffActive =
          (br.phase === 'playing' && br.damageBuffTimer > 0) ||
          (camp.phase === 'playing' && camp.damageBuffTimer > 0);
        const dmgScale = charDefHit ? charDefHit.mods.damageMult * (dmgBuffActive ? 1.35 : 1.0) : 1.0;
        const baseHitDmg = strikeIsKickRef.current
          ? 10
          : strikeIsHeavyRef.current
            ? 48
            : strikeComboRef.current === 3
              ? 42
              : strikeComboRef.current === 2
                ? 28
                : 24;
        const hitDmg = Math.round(baseHitDmg * dmgScale);
        store.emitStrikeHit(
          posRef.current.x,
          posRef.current.y,
          posRef.current.z,
          yawRef.current,
          hitDmg,
          isHeavy
        );

        if (cfg.heavy) {
          const fwdX = Math.sin(yawRef.current);
          const fwdZ = Math.cos(yawRef.current);
          const impactX = posRef.current.x + fwdX * 1.15;
          const impactZ = posRef.current.z + fwdZ * 1.15;
          tmpImpactPos.set(impactX, getSurfaceHeight(impactX, impactZ, posRef.current.y), impactZ);
          vfxRef.current.triggerShockwave(tmpImpactPos);
          vfxRef.current.spawnDust(tmpImpactPos, 18, 3.2);
        }
      }
    }

    // 7. XP pickup collection atop the Spring Path climbing shrine ledge
    if (!store.xpPickupCollected) {
      const dXp = Math.hypot(
        posRef.current.x - CLIMB_LEDGE.xpPos.x,
        posRef.current.y + 0.8 - CLIMB_LEDGE.xpPos.y,
        posRef.current.z - CLIMB_LEDGE.xpPos.z
      );
      if (dXp < 1.35) {
        store.collectXpPickup(40);
        audioManager.playSfx('pickup', 0.85);
        vfxRef.current?.spawnSparks(
          new THREE.Vector3(CLIMB_LEDGE.xpPos.x, CLIMB_LEDGE.xpPos.y, CLIMB_LEDGE.xpPos.z),
          18,
          true
        );
      }
    }

    // 8. Third-person chase camera OR Lock-on duel camera (frames both Ronin & locked opponent!)
    const lockCamTarget =
      br.phase === 'playing' && br.lockedTargetId
        ? br.fighters.find((f) => f.id === br.lockedTargetId && f.alive) ?? null
        : null;

    if (lockCamTarget) {
      const toX = lockCamTarget.x - posRef.current.x;
      const toZ = lockCamTarget.z - posRef.current.z;
      const duelYaw = Math.atan2(toX, toZ);
      camYawRef.current = wrapAngle(duelYaw + Math.PI);
      const backX = -Math.sin(duelYaw);
      const backZ = -Math.cos(duelYaw);
      const rightX = Math.cos(duelYaw);
      const rightZ = -Math.sin(duelYaw);
      const cx = posRef.current.x + backX * 4.4 + rightX * 0.85;
      const cz = posRef.current.z + backZ * 4.4 + rightZ * 0.85;
      const groundAtCam = br.phase === 'playing' ? getBrTerrainHeight(cx, cz) : getGroundHeight(cx, cz);
      const cy = Math.max(posRef.current.y + 2.05, groundAtCam + 0.55);
      tmpCamDesired.set(cx, cy, cz);
      tmpTargetDesired.set(
        THREE.MathUtils.lerp(posRef.current.x, lockCamTarget.x, 0.58),
        THREE.MathUtils.lerp(posRef.current.y + 1.0, lockCamTarget.y + 1.05, 0.58),
        THREE.MathUtils.lerp(posRef.current.z, lockCamTarget.z, 0.58)
      );
    } else {
      const isClimbingNow = activeClimbRef.current !== null || mantleRef.current.active;
      const isSwimmingCam = br.phase === 'playing' && br.swimming;
      const camDist = isClimbingNow ? 5.6 : isSwimmingCam ? 4.3 : 4.8;
      const targetPitch = isClimbingNow
        ? Math.max(-0.85, Math.min(1.42, camPitchRef.current))
        : camPitchRef.current;
      const swimBob = isSwimmingCam ? Math.sin(state.clock.elapsedTime * 2.1) * 0.06 : 0;
      const horizDist = camDist * Math.cos(targetPitch);
      const desiredCamX = posRef.current.x + Math.sin(camYawRef.current) * horizDist;
      const desiredCamZ = posRef.current.z + Math.cos(camYawRef.current) * horizDist;
      const desiredCamY = posRef.current.y + (isSwimmingCam ? 0.68 : 1.0) + swimBob + Math.sin(targetPitch) * camDist;
      const groundAtCam =
        br.phase === 'playing' || camp.phase === 'playing'
          ? getBrTerrainHeight(desiredCamX, desiredCamZ)
          : getGroundHeight(desiredCamX, desiredCamZ);
      const clampedCamY = Math.max(desiredCamY, groundAtCam + 0.35);
      // When looking up at the sky and the camera rests above terrain, lift the look target smoothly into the sky!
      const skyLookLift = targetPitch < 0 ? Math.max(0, clampedCamY - desiredCamY) * 1.45 : 0;
      const targetY = posRef.current.y + (isSwimmingCam ? 0.66 : 0.92) + swimBob * 0.5 + skyLookLift;
      tmpTargetDesired.set(posRef.current.x, targetY, posRef.current.z);

      // Spring-arm camera occlusion: pull camera in front of any house/wall/rock/pillar/ridge blocking the character!
      if (br.phase === 'playing' || camp.phase === 'playing') {
        const clipped = clipBrCameraPosition(
          posRef.current.x,
          posRef.current.y + 1.0,
          posRef.current.z,
          desiredCamX,
          clampedCamY,
          desiredCamZ,
          br.phase === 'playing' ? new Set(br.brokenCrates) : undefined
        );
        tmpCamDesired.set(clipped.x, clipped.y, clipped.z);
        // Pull IN fast when blocked so the player never disappears behind a wall, ease OUT smoothly when clear!
        const camRate = clipped.clipped ? 22.0 : 9.5;
        camPosSmooth.current.lerp(tmpCamDesired, 1 - Math.exp(-camRate * dt));
        camTargetSmooth.current.lerp(tmpTargetDesired, 1 - Math.exp(-10.5 * dt));
      } else {
        tmpCamDesired.set(desiredCamX, clampedCamY, desiredCamZ);
        camPosSmooth.current.lerp(tmpCamDesired, 1 - Math.exp(-9.5 * dt));
        camTargetSmooth.current.lerp(tmpTargetDesired, 1 - Math.exp(-9.5 * dt));
      }
    }

    if (lockCamTarget) {
      const smoothFactor = 1 - Math.exp(-9.5 * dt);
      camPosSmooth.current.lerp(tmpCamDesired, smoothFactor);
      camTargetSmooth.current.lerp(tmpTargetDesired, smoothFactor);
    }

    camera.position.copy(camPosSmooth.current).add(camNudgeRef.current);
    camNudgeRef.current.multiplyScalar(Math.exp(-16 * dt));
    if (shakeRef.current > 0.002) {
      camera.position.x += (Math.random() - 0.5) * shakeRef.current;
      camera.position.y += (Math.random() - 0.5) * shakeRef.current * 0.7;
      shakeRef.current *= Math.exp(-22 * dt);
    } else {
      shakeRef.current = 0;
    }

    if (camera instanceof THREE.PerspectiveCamera) {
      if (fovPunchRef.current > 0.02) {
        fovPunchRef.current *= Math.exp(-13 * dt);
      } else {
        fovPunchRef.current = 0;
      }
      const targetFov = BASE_FOV + fovPunchRef.current;
      if (Math.abs(camera.fov - targetFov) > 0.01) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }
    }

    camera.lookAt(camTargetSmooth.current);

    // 9. HUD, combat flags & perf sync
    if (camp.phase === 'playing') {
      if (strikeTimerRef.current > 0) camp.markTutorialStep('struck');
      if (slideTimerRef.current > 0) camp.markTutorialStep('dodged');
    }
    store.setCombatFlags(invulnTimerRef.current > 0, !groundedRef.current, focusTimerRef.current > 0);
    hudSyncTime.current += dt;
    if (hudSyncTime.current >= 0.1) {
      hudSyncTime.current = 0;
      const distElder = Math.hypot(posRef.current.x - ELDER_POS.x, posRef.current.z - ELDER_POS.z);
      store.setPlayerTransform(
        posRef.current.x,
        posRef.current.y,
        posRef.current.z,
        yawRef.current,
        br.phase === 'none' && distElder < TALK_DISTANCE,
        nearClimb !== null,
        activeClimbRef.current !== null
      );
      if (br.phase === 'playing') {
        br.setEnvStatus(
          isInTallGrass(posRef.current.x, posRef.current.z),
          isInWater(posRef.current.x, posRef.current.z, posRef.current.y, br.bridgeCut),
          getZoneNameAt(posRef.current.x, posRef.current.z)
        );
      }
    }

    // Perf stats (FPS, Tris, Draw calls) are now reported globally by <PerfMonitor /> in App.tsx.
  });

  return (
    <>
      <group ref={groupRef} position={[PLAYER_SPAWN.x, 0, PLAYER_SPAWN.z]}>
        <primitive object={clonedScene} />
        <mesh ref={focusAuraRef} position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
          <ringGeometry args={[0.68, 0.98, 32]} />
          <meshBasicMaterial color="#ffd86b" transparent opacity={0.72} side={THREE.DoubleSide} />
        </mesh>
      </group>
      <CombatVfx ref={vfxRef} />
    </>
  );
}

useGLTF.preload(HERO_MODEL_URL, DRACO_URL);
