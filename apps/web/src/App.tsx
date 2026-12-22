import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useProgress } from '@react-three/drei';
import * as THREE from 'three';
import { ValleyScene } from './scene/ValleyScene';
import { ElderNpc } from './scene/ElderNpc';
import { PlayerController } from './scene/PlayerController';
import { PaperHandsEncounter } from './scene/PaperHandsEncounter';
import { StoryProps } from './scene/StoryProps';
import { useBrStore } from './br/brStore';
import { useCampaignStore } from './campaign/campaignStore';
import { useStoryStore } from './story/flags';
import { useGameStore } from './store';
import { ALLOW_DEBUG_MODE } from './config/release';
import { initAnalytics } from './analytics/analytics';
import { Hud } from './ui/Hud';

// Lazy-load heavy 3D mode bundles so initial Title load stays lightweight (< 25 MB)
const BrWorldScene = lazy(() => import('./br/BrWorldScene').then((m) => ({ default: m.BrWorldScene })));
const BattleRoyaleScene = lazy(() =>
  import('./br/BattleRoyaleScene').then((m) => ({ default: m.BattleRoyaleScene }))
);
const CharacterSelectStage = lazy(() =>
  import('./br/CharacterSelectStage').then((m) => ({ default: m.CharacterSelectStage }))
);
const CampaignScene = lazy(() => import('./campaign/CampaignScene').then((m) => ({ default: m.CampaignScene })));

/** Dev-only perf monitor so ?debug reports live FPS, Tris & Draw calls (omitted in production). */
function PerfMonitor() {
  const { gl } = useThree();
  const framesRef = useRef(0);
  const timeRef = useRef(0);

  useEffect(() => {
    gl.info.autoReset = false;
    return () => {
      gl.info.autoReset = true;
    };
  }, [gl]);

  useFrame((_, rawDelta) => {
    framesRef.current += 1;
    timeRef.current += rawDelta;
    if (timeRef.current >= 0.4) {
      const fps = Math.round(framesRef.current / timeRef.current);
      useGameStore.getState().setPerfStats(fps, gl.info.render.triangles, gl.info.render.calls);
      framesRef.current = 0;
      timeRef.current = 0;
    }
    gl.info.reset();
  });

  return null;
}

/** Ink-and-gold loading bar shown while 3D models or zones stream in (never covers key-art splash). */
function LoadingProgressOverlay() {
  const { active, progress, loaded, total } = useProgress();
  const screenMode = useStoryStore((s) => s.screenMode);
  const brPhase = useBrStore((s) => s.phase);
  const campaignPhase = useCampaignStore((s) => s.phase);

  // Don't cover the opening key-art splash; show cleanly when entering scenes/matches/missions
  const inActive3DTransition =
    screenMode !== 'tap_to_start' && (brPhase !== 'none' || campaignPhase !== 'none' || screenMode === 'title');

  if (!active || !inActive3DTransition) return null;

  const pct = Math.max(4, Math.min(100, Math.round(progress)));
  return (
    <div className="wsg-loading-overlay" role="status" aria-live="polite">
      <div className="wsg-loading-card">
        <div className="wsg-loading-title">WÀN SHÒU GǓ</div>
        <div className="wsg-loading-sub">
          {brPhase !== 'none'
            ? 'Entering the Valley Arena…'
            : campaignPhase !== 'none'
              ? 'Loading Chapter I…'
              : 'Awakening the Valley…'}
        </div>
        <div className="wsg-loading-bar-track">
          <div className="wsg-loading-bar-fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="wsg-loading-meta">
          <span>{pct}%</span>
          {total > 0 && (
            <span>
              {loaded}/{total} assets
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Mobile portrait-first hint when a phone is rotated into short landscape (< 500 px height). */
function MobileLandscapeHint() {
  const [isShortLandscape, setIsShortLandscape] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const check = () => {
      const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      const landscape = window.innerWidth > window.innerHeight && window.innerHeight <= 500;
      setIsShortLandscape(coarse && landscape);
      if (!landscape) setDismissed(false);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  if (!isShortLandscape || dismissed) return null;
  return (
    <div className="wsg-rotate-banner" role="status">
      <span>Best played in Portrait on phones — rotate upright for full controls.</span>
      <button type="button" className="wsg-rotate-dismiss" onClick={() => setDismissed(true)}>
        Play Landscape
      </button>
    </div>
  );
}

export function App() {
  const brPhase = useBrStore((s) => s.phase);
  const campaignPhase = useCampaignStore((s) => s.phase);
  const brActive = brPhase !== 'none';
  const campaignActive = campaignPhase !== 'none';
  const brSelect = brPhase === 'select';
  const useBrWorld = brActive || campaignActive;

  useEffect(() => {
    initAnalytics();
  }, []);

  // Prevent all pinch-zoom, Safari gesture zoom, and double-tap zoom on mobile
  useEffect(() => {
    let lastTouchEnd = 0;
    const preventGesture = (e: Event) => e.preventDefault();
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };
    const onTouchEnd = (e: TouchEvent) => {
      const now = Date.now();
      if (now - lastTouchEnd <= 320) {
        e.preventDefault();
      }
      lastTouchEnd = now;
    };

    const preventSelect = (e: Event) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
        e.preventDefault();
      }
    };
    const preventContextMenu = (e: Event) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
        e.preventDefault();
      }
    };

    document.addEventListener('gesturestart', preventGesture, { passive: false });
    document.addEventListener('gesturechange', preventGesture, { passive: false });
    document.addEventListener('gestureend', preventGesture, { passive: false });
    document.addEventListener('touchstart', onTouchStart, { passive: false });
    document.addEventListener('touchend', onTouchEnd, { passive: false });
    document.addEventListener('selectstart', preventSelect);
    document.addEventListener('contextmenu', preventContextMenu);
    return () => {
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
      document.removeEventListener('gestureend', preventGesture);
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('selectstart', preventSelect);
      document.removeEventListener('contextmenu', preventContextMenu);
    };
  }, []);

  return (
    <>
      <div className="canvas-wrap">
        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{ fov: 46, near: 0.1, far: 480, position: [0, 3.0, 12] }}
          gl={{
            antialias: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.18,
          }}
        >
          <Suspense fallback={null}>
            {brSelect ? <CharacterSelectStage /> : !useBrWorld ? <ValleyScene /> : <BrWorldScene />}
          </Suspense>
          {ALLOW_DEBUG_MODE && <PerfMonitor />}
          <Suspense fallback={null}>
            {!useBrWorld && <ElderNpc />}
            {!brSelect && <PlayerController />}
            {!useBrWorld && <PaperHandsEncounter />}
            {!useBrWorld && <StoryProps />}
            {brActive && !brSelect && <BattleRoyaleScene />}
            {campaignActive && <CampaignScene />}
          </Suspense>
        </Canvas>
      </div>
      <LoadingProgressOverlay />
      <MobileLandscapeHint />
      <Hud />
    </>
  );
}
