import React, { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../store';
import { ELDER_POS, SPRING_POS } from '../scene/terrain';
import { CHEEMS_POS, PEPE_POS } from '../scene/StoryProps';
import { getDialogueNode, STORY_CARDS, STORY_MODE_LOCKED, useStoryStore } from '../story/flags';
import { useBrStore } from '../br/brStore';
import { getCharacterDef } from '../br/characters';
import { BattleRoyaleHud } from '../br/BattleRoyaleHud';
import { getCampaignMission, useCampaignStore } from '../campaign/campaignStore';
import { CampaignHud } from '../campaign/CampaignHud';
import { audioManager } from '../audio/AudioManager';
import { ALLOW_DEBUG_MODE } from '../config/release';

function VirtualJoystick() {
  const setJoystick = useGameStore((s) => s.setJoystick);
  const baseRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const maxR = 44;

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const ux = dist > 1e-4 ? dx / dist : 0;
    const uy = dist > 1e-4 ? -dy / dist : 0;
    const clampedDist = Math.min(dist, maxR);
    setKnob({ x: ux * clampedDist, y: -uy * clampedDist });

    // Responsive curve: reaches full 1.0 run speed at ~60% deflection and STAYS 1.0 no matter how far past the rim your thumb slides!
    const normDist = clampedDist / maxR;
    if (normDist < 0.05) {
      setJoystick(0, 0);
    } else {
      const boosted = Math.min(1, normDist / 0.6);
      setJoystick(ux * boosted, uy * boosted);
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    pointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClient(e.clientX, e.clientY);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateFromClient(e.clientX, e.clientY);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0 });
    setJoystick(0, 0);
  };

  return (
    <div
      ref={baseRef}
      className="joystick-base"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div className="joystick-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  );
}

function RightCamTouchZone() {
  const addCamDrag = useGameStore((s) => s.addCamDrag);
  const activeId = useRef<number | null>(null);
  const lastPos = useRef({ x: 0, y: 0 });

  const onTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (activeId.current !== null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    activeId.current = t.identifier;
    lastPos.current = { x: t.clientX, y: t.clientY };
  };

  const onTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (activeId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === activeId.current) {
        const dx = t.clientX - lastPos.current.x;
        const dy = t.clientY - lastPos.current.y;
        lastPos.current = { x: t.clientX, y: t.clientY };
        addCamDrag(dx * 1.3, dy * 1.3);
        break;
      }
    }
  };

  const onTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === activeId.current) {
        activeId.current = null;
        break;
      }
    }
  };

  return (
    <div
      className="cam-touch-zone"
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    />
  );
}

function Minimap() {
  const playerX = useGameStore((s) => s.playerX);
  const playerY = useGameStore((s) => s.playerY);
  const playerZ = useGameStore((s) => s.playerZ);
  const playerYaw = useGameStore((s) => s.playerYaw);
  const beat = useStoryStore((s) => s.beat);

  const mapCoord = (wx: number, wz: number) => ({
    x: 50 + (wx / 26) * 44,
    y: 50 + ((wz + 2) / 26) * 44,
  });

  const p = mapCoord(playerX, playerZ);
  const sp = mapCoord(SPRING_POS.x, SPRING_POS.z);
  const el = mapCoord(ELDER_POS.x, ELDER_POS.z);
  const deg = (-playerYaw * 180) / Math.PI + 180;

  return (
    <div className="minimap" title="Valley Minimap">
      <svg viewBox="0 0 100 100" className="minimap-svg">
        <circle cx="50" cy="50" r="48" fill="rgba(11, 13, 16, 0.85)" stroke="rgba(201, 164, 92, 0.55)" strokeWidth="1.5" />
        <path d="M 50 72 Q 55 56 50 38" fill="none" stroke="rgba(160,148,128,0.35)" strokeWidth="4.5" strokeLinecap="round" />
        <circle cx={sp.x} cy={sp.y} r="7" fill="#2aa8a0" opacity="0.75" />
        <circle cx={el.x} cy={el.y} r="3" fill={beat >= 3 ? '#7ea88a' : '#c9a45c'} stroke="#0b0d10" strokeWidth="1" />
        <g transform={`translate(${p.x}, ${p.y}) rotate(${deg})`}>
          <polygon points="0,-5.5 3.6,4 0,2 -3.6,4" fill="#ece6d8" stroke="#0b0d10" strokeWidth="0.9" />
        </g>
        <text x="50" y="12" textAnchor="middle" fill="#c9a45c" fontSize="7.5" fontWeight="600">N</text>
      </svg>
    </div>
  );
}

function SettingsModal() {
  const settingsOpen = useStoryStore((s) => s.settingsOpen);
  const setSettingsOpen = useStoryStore((s) => s.setSettingsOpen);
  const lowQuality = useStoryStore((s) => s.lowQuality);
  const setLowQuality = useStoryStore((s) => s.setLowQuality);
  const screenMode = useStoryStore((s) => s.screenMode);
  const returnToTitle = useStoryStore((s) => s.returnToTitle);
  const threatMode = useBrStore((s) => s.threatIndicatorMode);
  const setThreatMode = useBrStore((s) => s.setThreatIndicatorMode);
  const resetBrProfile = useBrStore((s) => s.resetProfile);
  const resetCampaignProgress = useCampaignStore((s) => s.resetProgress);
  const resetStoryProgress = useStoryStore((s) => s.resetStoryProgress);
  const showToast = useStoryStore((s) => s.showToast);

  const [confirmReset, setConfirmReset] = useState(false);
  const [audio, setAudio] = useState(() => audioManager.getSettings());
  useEffect(() => audioManager.subscribe(() => setAudio(audioManager.getSettings())), []);

  if (!settingsOpen) return null;

  const handleResetProgress = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    resetCampaignProgress();
    resetBrProfile();
    resetStoryProgress();
    setConfirmReset(false);
    setSettingsOpen(false);
    showToast('All local progress has been reset.');
  };

  return (
    <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}>
      <div className="ink-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-heading">SETTINGS</div>

        <div className="setting-row">
          <label>Master Volume</label>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={audio.master}
            onChange={(e) => audioManager.updateSettings({ master: parseFloat(e.target.value) })}
          />
          <span>{Math.round(audio.master * 100)}%</span>
        </div>

        <div className="setting-row">
          <label>Music & Ambience</label>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={audio.music}
            onChange={(e) => audioManager.updateSettings({ music: parseFloat(e.target.value) })}
          />
          <span>{Math.round(audio.music * 100)}%</span>
        </div>

        <div className="setting-row">
          <label>Sound Effects</label>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={audio.sfx}
            onChange={(e) => audioManager.updateSettings({ sfx: parseFloat(e.target.value) })}
          />
          <span>{Math.round(audio.sfx * 100)}%</span>
        </div>

        <div className="setting-toggles">
          <button
            className={`ink-text-btn ${audio.muted ? 'active' : ''}`}
            onClick={() => audioManager.updateSettings({ muted: !audio.muted })}
          >
            {audio.muted ? 'Audio: Muted' : 'Audio: On'}
          </button>
          <button
            className={`ink-text-btn ${lowQuality ? 'active' : ''}`}
            onClick={() => setLowQuality(!lowQuality)}
          >
            {lowQuality ? 'Quality: Low (Grain/Bloom Off)' : 'Quality: Standard'}
          </button>
          <button
            className="ink-text-btn"
            onClick={() => {
              const order = ['off', 'subtle', 'clear'] as const;
              const next = order[(order.indexOf(threatMode) + 1) % order.length];
              setThreatMode(next);
            }}
          >
            Enemy Indicator: {threatMode.toUpperCase()}
          </button>
          <button
            type="button"
            className={`ink-text-btn reset-danger-btn ${confirmReset ? 'confirming' : ''}`}
            onClick={handleResetProgress}
          >
            {confirmReset ? 'Tap Again to Confirm Reset' : 'Reset Progress'}
          </button>
        </div>

        <p className="privacy-note">
          No accounts — anonymous play stats only; saves are stored locally on your device.
        </p>

        <div className="modal-actions">
          {screenMode === 'playing' && (
            <button className="ink-text-btn" onClick={returnToTitle}>
              Title Screen
            </button>
          )}
          <button
            className="ink-text-btn active"
            onClick={() => {
              setConfirmReset(false);
              setSettingsOpen(false);
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function CreditsModal() {
  const creditsOpen = useStoryStore((s) => s.creditsOpen);
  const setCreditsOpen = useStoryStore((s) => s.setCreditsOpen);
  if (!creditsOpen) return null;
  return (
    <div className="modal-backdrop" onClick={() => setCreditsOpen(false)}>
      <div className="ink-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-heading">CREDITS</div>
        <p className="credits-copy">
          <strong>Wàn Shòu Gǔ (万兽谷) — Valley of Ten Thousand Beasts</strong>
          <br />
          <em>Public Release · Battle Royale &amp; Campaign Chapter I: SOLD</em>
          <br />
          <br />
          3D Characters, Valley World &amp; Combat: Built with Three.js, React Three Fiber, Blender 5.3 &amp; Draco compression.
          <br />
          Audio: Web Audio API adaptive engine; music &amp; SFX attributions listed in <code>CREDITS.md</code>.
          <br />
          <br />
          <span className="privacy-note">
            Privacy: No accounts or login. Anonymous gameplay analytics only; all progress is saved locally in your browser.
          </span>
        </p>
        <div className="modal-actions">
          <button className="ink-text-btn active" onClick={() => setCreditsOpen(false)}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function TypewriterDialogue() {
  const activeNodeId = useStoryStore((s) => s.activeNodeId);
  const chooseDialogueOption = useStoryStore((s) => s.chooseDialogueOption);
  const node = getDialogueNode(activeNodeId);

  const [shownChars, setShownChars] = useState(0);

  useEffect(() => {
    setShownChars(0);
    if (!node) return;
    const iv = setInterval(() => {
      setShownChars((c) => {
        if (c >= node.text.length) {
          clearInterval(iv);
          return c;
        }
        return c + 2;
      });
    }, 24);
    return () => clearInterval(iv);
  }, [node]);

  if (!node) return null;
  const fullText = node.text;
  const doneTyping = shownChars >= fullText.length;

  return (
    <div
      className="dialogue-backdrop"
      onClick={() => {
        if (!doneTyping) setShownChars(fullText.length);
      }}
    >
      <div className="dialogue-box" onClick={(e) => e.stopPropagation()}>
        <div className="dialogue-speaker">{node.speaker}</div>
        <p
          className="dialogue-text"
          onClick={() => {
            if (!doneTyping) setShownChars(fullText.length);
          }}
        >
          {fullText.slice(0, shownChars)}
        </p>
        {doneTyping && node.choices && (
          <div className="dialogue-choices">
            {node.choices.map((ch, idx) => (
              <button
                key={idx}
                className="choice-btn"
                onClick={() => chooseDialogueOption(ch)}
              >
                {ch.text}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function Hud() {
  const screenMode = useStoryStore((s) => s.screenMode);
  const hasSave = useStoryStore((s) => s.hasSave);
  const storyCardIndex = useStoryStore((s) => s.storyCardIndex);
  const beat = useStoryStore((s) => s.beat);
  const beat1IntroActive = useStoryStore((s) => s.beat1IntroActive);
  const flags = useStoryStore((s) => s.flags);
  const activeNodeId = useStoryStore((s) => s.activeNodeId);
  const lowQuality = useStoryStore((s) => s.lowQuality);
  const toastText = useStoryStore((s) => s.toastText);
  const getObjectiveText = useStoryStore((s) => s.getObjectiveText);

  const completeTapToStart = useStoryStore((s) => s.completeTapToStart);
  const startPlay = useStoryStore((s) => s.startPlay);
  const advanceStoryCard = useStoryStore((s) => s.advanceStoryCard);
  const skipStoryShowcase = useStoryStore((s) => s.skipStoryShowcase);
  const finishBeat1Intro = useStoryStore((s) => s.finishBeat1Intro);
  const setSettingsOpen = useStoryStore((s) => s.setSettingsOpen);
  const setCreditsOpen = useStoryStore((s) => s.setCreditsOpen);
  const openNode = useStoryStore((s) => s.openNode);
  const brPhase = useBrStore((s) => s.phase);
  const startBrCountdown = useBrStore((s) => s.startCountdown);
  const closeBrToTitle = useBrStore((s) => s.closeBrToTitle);
  const isPaused = useGameStore((s) => s.isPaused);
  const setPaused = useGameStore((s) => s.setPaused);
  const togglePaused = useGameStore((s) => s.togglePaused);
  const campaignPhase = useCampaignStore((s) => s.phase);
  const activeCampaignMissionId = useCampaignStore((s) => s.activeMissionId);
  const campaignFighterId = useCampaignStore((s) => s.save.selectedFighterId);
  const campaignSkill1Cd = useCampaignStore((s) => s.skill1Cd);
  const campaignSkill2Cd = useCampaignStore((s) => s.skill2Cd);
  const campaignUltCharge = useCampaignStore((s) => s.ultCharge);
  const triggerCampaignSkill = useCampaignStore((s) => s.triggerCampaignSkill);
  const startCampaignMission = useCampaignStore((s) => s.startMission);
  const openCampaignMap = useCampaignStore((s) => s.openMap);
  const campaignBlocking = useCampaignStore((s) => s.blocking);
  const setCampaignBlocking = useCampaignStore((s) => s.setPlayerBlocking);
  const campaignSwimming = useCampaignStore((s) => s.isSwimming);

  // Escape key toggles Pause while in active Battle Royale or Campaign gameplay
  useEffect(() => {
    const isPlaying = brPhase === 'playing' || campaignPhase === 'playing';
    if (!isPlaying) {
      if (useGameStore.getState().isPaused) setPaused(false);
      return;
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (useStoryStore.getState().settingsOpen) {
          useStoryStore.getState().setSettingsOpen(false);
        } else {
          togglePaused();
        }
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [brPhase, campaignPhase, setPaused, togglePaused]);
  const brProfile = useBrStore((s) => s.profile);
  const brBlocking = useBrStore((s) => s.blocking);
  const brSwimming = useBrStore((s) => s.swimming);
  const brSubmerged = useBrStore((s) => s.submerged);
  const brSkill1Cd = useBrStore((s) => s.skill1Cd);
  const brSkill2Cd = useBrStore((s) => s.skill2Cd);
  const brUltCharge = useBrStore((s) => s.ultCharge);
  const brLockedTargetId = useBrStore((s) => s.lockedTargetId);
  const openBrLobby = useBrStore((s) => s.openLobby);
  const setBrBlocking = useBrStore((s) => s.setBlocking);
  const setBrSubmergeHeld = useBrStore((s) => s.setSubmergeHeld);
  const triggerBrHeavy = useBrStore((s) => s.triggerHeavyStrike);
  const triggerBrKick = useBrStore((s) => s.triggerKick);
  const triggerBrSkill = useBrStore((s) => s.triggerCharacterSkill);
  const toggleBrLockOn = useBrStore((s) => s.toggleLockOn);
  const activeBrChar = getCharacterDef(brProfile.selectedCharacterId);
  const hitHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hitHeldHeavyRef = useRef(false);

  const playerX = useGameStore((s) => s.playerX);
  const playerY = useGameStore((s) => s.playerY);
  const playerZ = useGameStore((s) => s.playerZ);
  const playerYaw = useGameStore((s) => s.playerYaw);
  const hp = useGameStore((s) => s.hp);
  const maxHp = useGameStore((s) => s.maxHp);
  const xp = useGameStore((s) => s.xp);
  const maxXp = useGameStore((s) => s.maxXp);
  const level = useGameStore((s) => s.level);
  const nearElder = useGameStore((s) => s.nearElder);
  const nearClimbable = useGameStore((s) => s.nearClimbable);
  const isClimbing = useGameStore((s) => s.isClimbing);
  const respawnBanner = useGameStore((s) => s.respawnBanner);
  const respawnFade = useGameStore((s) => s.respawnFade);
  const showDebug = useGameStore((s) => s.showDebug);
  const fps = useGameStore((s) => s.fps);
  const triangles = useGameStore((s) => s.triangles);
  const drawCalls = useGameStore((s) => s.drawCalls);

  const toggleDebug = useGameStore((s) => s.toggleDebug);
  const triggerJump = useGameStore((s) => s.triggerJump);
  const triggerFocus = useGameStore((s) => s.triggerFocus);
  const triggerStrike = useGameStore((s) => s.triggerStrike);
  const triggerDodge = useGameStore((s) => s.triggerDodge);
  const triggerInteract = useGameStore((s) => s.triggerInteract);

  const [keyArtFadingOut, setKeyArtFadingOut] = useState(false);
  const [keyArtEntering, setKeyArtEntering] = useState(false);
  const [keyArtError, setKeyArtError] = useState(false);
  const [keyArtSrc] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth <= 1080
      ? '/art/key_art_square_1080.webp'
      : '/art/key_art_square_1600.webp'
  );

  // Immediately attempt title music autoplay on page load (with first-gesture fallback for mobile)
  useEffect(() => {
    audioManager.initTitleAutoplay();
  }, []);

  const handleKeyArtTap = () => {
    if (keyArtFadingOut || keyArtEntering) return;
    setKeyArtEntering(true);
    audioManager.unlock();
    void audioManager.setMusicState('title', 1.5);

    // Keep key art visible for at least 2.5 s after title music starts so the player hears it swell in
    const startedAt = audioManager.getTitleMusicStartedAt() ?? Date.now();
    const elapsed = Date.now() - startedAt;
    const holdMs = Math.max(0, 2500 - elapsed);

    setTimeout(() => {
      setKeyArtFadingOut(true);
      completeTapToStart();
      setTimeout(() => {
        setKeyArtFadingOut(false);
        setKeyArtEntering(false);
      }, 850);
    }, holdMs);
  };

  useEffect(() => {
    if (screenMode !== 'tap_to_start') return;
    const onKey = () => handleKeyArtTap();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screenMode, keyArtFadingOut, keyArtEntering]);

  const effectiveMaxHp = flags.blessingGranted ? maxHp + 20 : maxHp;
  const nearCheems = beat >= 5 && Math.hypot(playerX - CHEEMS_POS.x, playerZ - CHEEMS_POS.z) < 3.4;
  const nearPepe = beat >= 5 && Math.hypot(playerX - PEPE_POS.x, playerZ - PEPE_POS.z) < 3.4;

  const showLetterbox =
    brPhase === 'none' &&
    campaignPhase === 'none' &&
    (screenMode === 'tap_to_start' ||
      screenMode === 'title' ||
      screenMode === 'story_showcase' ||
      beat1IntroActive);

  const handleElderTalkClick = () => {
    if (beat <= 1 || (beat === 2 && !flags.drillsActive)) {
      openNode('elder_intro');
    } else if (flags.drillsActive && flags.drillMove && flags.drillStrike && flags.drillDodge) {
      openNode('elder_blessing');
    } else if (beat === 4 && flags.carpetLooted) {
      openNode('elder_carpet');
    } else {
      openNode('elder_intro');
    }
  };

  return (
    <div className="hud-root">
      {/* Cheap cinematic post overlays: vignette, optional film grain, 2.39:1 letterbox */}
      <div className="post-vignette" />
      {!lowQuality && <div className="post-grain" />}
      <div className={`letterbox-bar top ${showLetterbox ? 'active' : ''}`} />
      <div className={`letterbox-bar bottom ${showLetterbox ? 'active' : ''}`} />

      {/* 1. UNIFIED 1:1 SQUARE KEY ART OPENING SCREEN (blurred darkened backdrop + centered square art) */}
      {(screenMode === 'tap_to_start' || keyArtFadingOut) && (
        <div
          className={`key-art-screen ${keyArtFadingOut ? 'fade-out' : ''}`}
          onClick={handleKeyArtTap}
          role="button"
          tabIndex={0}
        >
          {!keyArtError && (
            <div
              className="key-art-backdrop"
              style={{ backgroundImage: `url(${keyArtSrc})` }}
            />
          )}
          <div className="key-art-vignette" />
          <div className="key-art-stage">
            {!keyArtError && (
              <img
                className="key-art-img"
                src={keyArtSrc}
                alt="Wàn Shòu Gǔ Key Art"
                onError={() => setKeyArtError(true)}
              />
            )}
          </div>
          <div className={`key-art-prompt ${keyArtEntering ? 'entering' : ''}`}>
            Tap to enter the valley
          </div>
        </div>
      )}

      {/* 2. MATURE TITLE SCREEN */}
      {screenMode === 'title' && brPhase === 'none' && campaignPhase === 'none' && (
        <div className="title-screen">
          <div className="title-block">
            <div className="brush-glyph">万兽谷</div>
            <h1 className="main-title">Wàn Shòu Gǔ</h1>
            <div className="main-subtitle">Valley of Ten Thousand Beasts</div>
          </div>
          <nav className="title-menu">
            <div className="title-primary-row">
              <button
                className="title-primary-btn battle-hero-btn"
                onMouseEnter={() => audioManager.playSfx('ui_hover', 0.35, 0.02)}
                onClick={openCampaignMap}
              >
                Campaign
              </button>
              <button
                className="title-primary-btn campaign-hero-btn"
                onMouseEnter={() => audioManager.playSfx('ui_hover', 0.35, 0.02)}
                onClick={openBrLobby}
              >
                Battle Royale
              </button>
            </div>

            {STORY_MODE_LOCKED ? (
              <div
                className="title-story-locked"
                aria-disabled="true"
                tabIndex={-1}
              >
                <span className="title-story-label">Play Story</span>
                <span className="title-almost-tag">ALMOST DONE</span>
              </div>
            ) : (
              <button
                className="title-primary-btn"
                onMouseEnter={() => audioManager.playSfx('ui_hover', 0.35, 0.02)}
                onClick={startPlay}
              >
                {hasSave ? 'Continue Story' : 'Play Story'}
              </button>
            )}

            <div className="title-secondary-row">
              <button
                className="ink-text-btn"
                onMouseEnter={() => audioManager.playSfx('ui_hover', 0.35, 0.02)}
                onClick={() => setSettingsOpen(true)}
              >
                Settings
              </button>
              <button
                className="ink-text-btn"
                onMouseEnter={() => audioManager.playSfx('ui_hover', 0.35, 0.02)}
                onClick={() => setCreditsOpen(true)}
              >
                Credits
              </button>
            </div>
          </nav>
        </div>
      )}

      {/* 3. SIX-CARD STORY SHOWCASE (no video files, live 3D Ken Burns camera!) */}
      {screenMode === 'story_showcase' && (
        <div className="story-overlay" onClick={advanceStoryCard}>
          <div className="story-card-wrap" key={storyCardIndex}>
            <div className="story-card-num">
              {String(storyCardIndex + 1).padStart(2, '0')} / 06
            </div>
            <p className="story-card-text">{STORY_CARDS[storyCardIndex]}</p>
            <div className="story-advance-hint">Tap or press Space to continue</div>
          </div>
          <button
            className="ink-text-btn skip-btn"
            onClick={(e) => {
              e.stopPropagation();
              skipStoryShowcase();
            }}
          >
            Skip
          </button>
        </div>
      )}

      {/* 4. BEAT 1 IN-ENGINE INTRO TITLE CARD */}
      {screenMode === 'playing' && beat1IntroActive && (
        <div className="story-overlay">
          <div className="story-card-wrap">
            <div className="story-card-num">CHAPTER I</div>
            <p className="story-card-text">The Arrival</p>
          </div>
          <button className="ink-text-btn skip-btn" onClick={finishBeat1Intro}>
            Skip
          </button>
        </div>
      )}

      {/* 4B. BATTLE ROYALE & CAMPAIGN HUD + SHARED TOUCH COMBAT PAD */}
      <BattleRoyaleHud />
      <CampaignHud />
      {(brPhase === 'playing' || campaignPhase === 'playing') && !isPaused && (
        <>
          <RightCamTouchZone />
          <div className="hud-bottom-left">
            <VirtualJoystick />
          </div>
          <div className="hud-bottom-right">
            <div className="br-game-pad">
              {/* Primary large circular Attack icon: Tap = Light Combo, Hold >= 0.26s = Heavy Guard-Break */}
              <button
                type="button"
                className="game-icon-btn primary-attack"
                aria-label="Attack (Tap Light, Hold Heavy)"
                title="Tap: Light · Hold: Heavy (J / H)"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  hitHeldHeavyRef.current = false;
                  if (hitHoldTimerRef.current) clearTimeout(hitHoldTimerRef.current);
                  hitHoldTimerRef.current = setTimeout(() => {
                    hitHeldHeavyRef.current = true;
                    triggerBrHeavy();
                  }, 260);
                }}
                onPointerUp={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (hitHoldTimerRef.current) {
                    clearTimeout(hitHoldTimerRef.current);
                    hitHoldTimerRef.current = null;
                  }
                  if (!hitHeldHeavyRef.current) triggerStrike();
                }}
                onPointerCancel={() => {
                  if (hitHoldTimerRef.current) {
                    clearTimeout(hitHoldTimerRef.current);
                    hitHoldTimerRef.current = null;
                  }
                }}
              >
                <svg viewBox="0 0 24 24" className="pad-svg">
                  <path d="M5 19L19 5M14 5h5v5" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M8 10l6 6" stroke="#e8bd5a" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
                <span className="pad-lbl">{(brPhase === 'playing' ? brSwimming : campaignSwimming) ? 'SHOVE' : 'HIT'}</span>
              </button>

              {/* Hold Block / Parry shield icon (disabled while swimming) */}
              <button
                type="button"
                className={`game-icon-btn pad-block ${(brPhase === 'playing' ? brBlocking : campaignBlocking) ? 'active' : ''} ${(brPhase === 'playing' ? brSwimming : campaignSwimming) ? 'disabled' : ''}`}
                aria-label="Block"
                aria-disabled={brPhase === 'playing' ? brSwimming : campaignSwimming}
                title={(brPhase === 'playing' ? brSwimming : campaignSwimming) ? 'Cannot block while swimming' : 'Hold Block / Timed Parry (RMB)'}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const swim = brPhase === 'playing' ? brSwimming : campaignSwimming;
                  if (swim) return;
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  if (brPhase === 'playing') setBrBlocking(true);
                  else setCampaignBlocking(true);
                }}
                onPointerUp={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (brPhase === 'playing') setBrBlocking(false);
                  else setCampaignBlocking(false);
                }}
                onPointerCancel={() => {
                  if (brPhase === 'playing') setBrBlocking(false);
                  else setCampaignBlocking(false);
                }}
              >
                <svg viewBox="0 0 24 24" className="pad-svg">
                  <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z" fill="rgba(236,230,216,0.14)" stroke="currentColor" strokeWidth="2" />
                </svg>
                <span className="pad-lbl">BLOCK</span>
              </button>

              {/* Duck / Dodge low slide (or Hold to Submerge & Hide in deep water!) */}
              <button
                type="button"
                className={`game-icon-btn pad-dodge ${brSubmerged ? 'active' : ''}`}
                aria-label={brSwimming ? 'Hold to Submerge' : 'Duck Slide'}
                title={brSwimming ? 'Hold to Submerge & Hide (Shift)' : 'Duck-Slide (Shift)'}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (brSwimming) {
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                    setBrSubmergeHeld(true);
                  } else {
                    triggerDodge();
                  }
                }}
                onPointerUp={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setBrSubmergeHeld(false);
                }}
                onPointerCancel={() => setBrSubmergeHeld(false)}
              >
                <svg viewBox="0 0 24 24" className="pad-svg">
                  <circle cx="15" cy="7" r="2.2" fill="currentColor" />
                  <path d="M5 17h14M8 14l4-4 4 2 2 3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="pad-lbl">{brSwimming ? 'DIVE' : 'DUCK'}</span>
              </button>

              {/* Jump upward leap (or Climb Out at shore edge while swimming!) */}
              <button
                type="button"
                className="game-icon-btn pad-jump"
                aria-label={brSwimming ? 'Climb Out at Shore' : 'Jump'}
                title={brSwimming ? 'Climb Out at Shore (Space)' : 'Jump (Space)'}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  triggerJump();
                }}
              >
                <svg viewBox="0 0 24 24" className="pad-svg">
                  <path d="M12 16V5M7 10l5-5 5 5M6 19h12" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="pad-lbl">{brSwimming ? 'CLIMB' : 'JUMP'}</span>
              </button>

              {/* Compact Guard-Break Kick / Shove icon */}
              <button
                type="button"
                className="game-icon-btn pad-kick"
                aria-label="Kick / Guard Break"
                title="Kick / Shove (V)"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  triggerBrKick();
                }}
              >
                <svg viewBox="0 0 24 24" className="pad-svg">
                  <path d="M6 18l5-6 7 2M11 12L9 6" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="pad-lbl">KICK</span>
              </button>

              {/* Character Skills Row (Battle Royale & Campaign!) */}
              {(() => {
                const isCamp = campaignPhase === 'playing';
                const charDef = isCamp ? getCharacterDef(campaignFighterId) : activeBrChar;
                const cd1 = isCamp ? campaignSkill1Cd : brSkill1Cd;
                const cd2 = isCamp ? campaignSkill2Cd : brSkill2Cd;
                const ult = isCamp ? campaignUltCharge : brUltCharge;
                const fireSkill = (slot: 1 | 2 | 3) => {
                  if (isCamp) triggerCampaignSkill(slot, playerX, playerY, playerZ, playerYaw);
                  else triggerBrSkill(slot, playerX, playerY, playerZ, playerYaw);
                };
                return (
                  <div className="br-skill-row">
                    <button
                      type="button"
                      className={`br-skill-btn ${cd1 > 0 ? 'on-cd' : ''}`}
                      title={charDef.skills[0].name}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        fireSkill(1);
                      }}
                    >
                      <span className="br-skill-lbl">{cd1 > 0 ? `${Math.ceil(cd1)}s` : 'S1'}</span>
                      <span className="br-skill-sub">{charDef.skills[0].name.split(' ')[0]}</span>
                    </button>
                    <button
                      type="button"
                      className={`br-skill-btn ${cd2 > 0 ? 'on-cd' : ''}`}
                      title={charDef.skills[1].name}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        fireSkill(2);
                      }}
                    >
                      <span className="br-skill-lbl">{cd2 > 0 ? `${Math.ceil(cd2)}s` : 'S2'}</span>
                      <span className="br-skill-sub">{charDef.skills[1].name.split(' ')[0]}</span>
                    </button>
                    <button
                      type="button"
                      className={`br-skill-btn ult ${ult >= 100 ? 'ready' : 'on-cd'}`}
                      title={charDef.skills[2].name}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        fireSkill(3);
                      }}
                    >
                      <span className="br-skill-lbl">{ult >= 100 ? 'ULT' : `${Math.floor(ult)}%`}</span>
                      <span className="br-skill-sub">{charDef.skills[2].name.split(' ')[0]}</span>
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Unobtrusive Lock-On Duel Toggle Pill (Battle Royale only) */}
          {brPhase === 'playing' && (
          <button
            type="button"
            className={`br-lock-pill ${brLockedTargetId ? 'active' : ''}`}
            aria-label="Toggle Duel Lock-On"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleBrLockOn(playerX, playerZ, playerYaw);
            }}
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="5.5" />
              <path d="M12 3v3M12 18v3M3 12h3M18 12h3" strokeLinecap="round" />
            </svg>
            <span>{brLockedTargetId ? 'LOCKED' : 'LOCK'}</span>
          </button>
          )}
        </>
      )}

      {/* 5. IN-GAME STORY HUD */}
      {brPhase === 'none' && screenMode === 'playing' && !beat1IntroActive && (
        <>
          <RightCamTouchZone />

          {/* Top-left: Minimal Player Card + Quest Tracker */}
          <div className="hud-top-left">
            <div className="player-card">
              <div className="player-avatar">柴</div>
              <div className="player-meta">
                <div className="player-row">
                  <span className="player-name">Ronin</span>
                  <span className="player-lvl">Lv {level}</span>
                </div>
                <div className="hp-bar">
                  <div className="hp-fill" style={{ width: `${Math.min(100, (hp / effectiveMaxHp) * 100)}%` }} />
                </div>
                <div className="xp-bar">
                  <div className="xp-fill" style={{ width: `${(xp / maxXp) * 100}%` }} />
                </div>
                <div className="xp-text">
                  HP {hp}/{effectiveMaxHp} · XP {xp}/{maxXp}
                </div>
              </div>
            </div>

            <div className="quest-card">
              <div className="quest-title">CHAPTER I — OBJECTIVE</div>
              <div className="quest-item">
                <span className="quest-dot">—</span>
                <span>{getObjectiveText()}</span>
              </div>
            </div>
          </div>

          {/* Top-right: Minimap + Settings + Optional ?debug */}
          <div className="hud-top-right">
            <Minimap />
            <button className="hud-menu-btn" onClick={() => setSettingsOpen(true)}>
              Menu
            </button>
            {ALLOW_DEBUG_MODE && showDebug && (
              <div className="debug-wrap">
                <button className="debug-toggle" onClick={toggleDebug}>
                  FPS {fps}
                </button>
                <div className="debug-panel">
                  <div>FPS: <strong>{fps}</strong></div>
                  <div>Tris: <strong>{triangles.toLocaleString()}</strong></div>
                  <div>Draw calls: <strong className={drawCalls <= 60 ? 'ok' : 'warn'}>{drawCalls}</strong></div>
                  <a className="viewer-link" href="/viewer.html">Model Viewer</a>
                </div>
              </div>
            )}
          </div>

          {/* Toast notification */}
          {toastText && <div className="story-toast">{toastText}</div>}

          {/* Proximity Prompts */}
          {!activeNodeId && !isClimbing && nearElder && (
            <div className="talk-prompt-wrap">
              <button className="talk-btn" onClick={handleElderTalkClick}>
                Speak with Elder Doge <span className="key-hint">[G]</span>
              </button>
            </div>
          )}
          {!activeNodeId && !isClimbing && !nearElder && nearCheems && (
            <div className="talk-prompt-wrap">
              <button
                className="talk-btn"
                onClick={() => openNode(flags.breadQuestDone ? 'cheems_done' : 'cheems_intro')}
              >
                Speak with Cheems <span className="key-hint">[G]</span>
              </button>
            </div>
          )}
          {!activeNodeId && !isClimbing && !nearElder && !nearCheems && nearPepe && (
            <div className="talk-prompt-wrap">
              <button
                className="talk-btn"
                onClick={() => openNode(flags.lanternQuestDone ? 'pepe_done' : 'pepe_intro')}
              >
                Speak with Pepe <span className="key-hint">[G]</span>
              </button>
            </div>
          )}
          {!activeNodeId && !nearElder && !nearCheems && !nearPepe && (nearClimbable || isClimbing) && (
            <div className="talk-prompt-wrap">
              <button className="talk-btn" onClick={triggerInteract}>
                {isClimbing ? 'Release Ladder' : 'Climb Ladder'} <span className="key-hint">[G]</span>
              </button>
            </div>
          )}

          {/* Data-Driven Typewriter Dialogue Box */}
          <TypewriterDialogue />

          {/* Bottom Controls */}
          {!activeNodeId && (
            <>
              <div className="hud-bottom-left">
                <VirtualJoystick />
              </div>
              <div className="hud-bottom-right">
                <div className="action-grid">
                  <button
                    className="action-btn strike-btn"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      triggerStrike();
                    }}
                  >
                    Strike
                    <span className="btn-sub">J</span>
                  </button>
                  <button
                    className="action-btn dodge-btn"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      triggerDodge();
                    }}
                  >
                    Duck
                    <span className="btn-sub">Shift</span>
                  </button>
                  <button
                    className="action-btn focus-btn"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      triggerFocus();
                    }}
                  >
                    Focus
                    <span className="btn-sub">F</span>
                  </button>
                  {(nearClimbable || isClimbing) && (
                    <button
                      className="action-btn interact-btn"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        triggerInteract();
                      }}
                    >
                      {isClimbing ? 'Drop' : 'Climb'}
                      <span className="btn-sub">G</span>
                    </button>
                  )}
                  <button
                    className="action-btn jump-btn"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      triggerJump();
                    }}
                  >
                    Jump
                    <span className="btn-sub">Space</span>
                  </button>
                </div>
              </div>
              <div className="desktop-hint">
                W/S move · A/D steer · Q/E camera · Space jump · Shift duck-slide · J/Click strike · F focus · G interact/climb · Esc menu
              </div>
            </>
          )}
        </>
      )}

      {/* Unified Pause Modal (Campaign & Battle Royale) */}
      {isPaused && (brPhase === 'playing' || campaignPhase === 'playing') && (
        <div className="modal-backdrop" onClick={() => setPaused(false)}>
          <div className="ink-modal pause-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-heading">PAUSED</div>
            <div className="pause-subtitle">
              {campaignPhase === 'playing'
                ? (() => {
                    const m = getCampaignMission(activeCampaignMissionId);
                    return m ? `${m.code} · ${m.title}` : 'Campaign';
                  })()
                : 'Battle Royale · The Pull'}
            </div>
            <div className="pause-actions">
              <button
                type="button"
                className="title-primary-btn battle-hero-btn"
                onClick={() => {
                  audioManager.playSfx('ui_click', 0.7);
                  setPaused(false);
                }}
              >
                Resume
              </button>
              <button
                type="button"
                className="ink-text-btn active"
                onClick={() => {
                  audioManager.playSfx('ui_click', 0.75);
                  setPaused(false);
                  if (campaignPhase === 'playing' && activeCampaignMissionId) {
                    startCampaignMission(activeCampaignMissionId);
                  } else if (brPhase === 'playing') {
                    startBrCountdown();
                  }
                }}
              >
                Restart
              </button>
              <button
                type="button"
                className="ink-text-btn"
                onClick={() => {
                  audioManager.playSfx('ui_click', 0.6);
                  setSettingsOpen(true);
                }}
              >
                Settings
              </button>
              <button
                type="button"
                className="ink-text-btn pause-quit-btn"
                onClick={() => {
                  audioManager.playSfx('ui_click', 0.7);
                  setPaused(false);
                  if (campaignPhase === 'playing') {
                    openCampaignMap();
                  } else {
                    closeBrToTitle();
                  }
                }}
              >
                {campaignPhase === 'playing' ? 'Quit to Valley Map' : 'Quit to Title'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals & Spring Respawn Overlay */}
      <SettingsModal />
      <CreditsModal />

      {(respawnFade > 0 || respawnBanner) && (
        <div className={`respawn-overlay ${respawnFade > 0 ? 'visible' : ''}`}>
          {respawnBanner && <div className="respawn-text">{respawnBanner}</div>}
        </div>
      )}
    </div>
  );
}
