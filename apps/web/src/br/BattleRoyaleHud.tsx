import { useState } from 'react';
import { useBrStore } from './brStore';
import { ALLOW_DEBUG_MODE } from '../config/release';
import { useGameStore } from '../store';
import { useStoryStore } from '../story/flags';
import { BR_ARENA_RADIUS, BR_ZONES } from './brMap';
import { ARMOUR_MAX, type BrDifficulty, type ConsumableId, RARITY_COLOR } from './brTypes';
import { getCharacterDef } from './characters';
import { CharacterSelectOverlay } from './CharacterSelectOverlay';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function consumableShortLabel(id: ConsumableId | null): string {
  if (!id) return '';
  switch (id) {
    case 'bandage':
      return 'Bandage';
    case 'tea':
      return 'Tea';
    case 'rice_ball':
      return 'Rice';
    case 'shield_scroll':
      return 'Shield';
    case 'smoke_bomb':
      return 'Smoke';
    case 'focus_scroll':
      return 'Focus';
  }
}

function SlotIcon({ kind }: { kind: string }) {
  switch (kind) {
    case 'staff':
      return (
        <svg viewBox="0 0 24 24" className="slot-svg">
          <line x1="5" y1="19" x2="19" y2="5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="15" y1="9" x2="19" y2="5" stroke="#c9a45c" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      );
    case 'blade':
      return (
        <svg viewBox="0 0 24 24" className="slot-svg">
          <path d="M18 4L8 14l2 2L20 6l-2-2zM6 16l2 2-3 2 1-4z" fill="currentColor" />
        </svg>
      );
    case 'bow':
      return (
        <svg viewBox="0 0 24 24" className="slot-svg">
          <path d="M6 18C12 18 18 12 18 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="6" y1="18" x2="18" y2="6" stroke="currentColor" strokeWidth="1.2" opacity="0.7" />
          <line x1="7" y1="7" x2="17" y2="17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'paper_stars':
      return (
        <svg viewBox="0 0 24 24" className="slot-svg">
          <polygon points="12,3 14.5,9.5 21,12 14.5,14.5 12,21 9.5,14.5 3,12 9.5,9.5" fill="currentColor" />
        </svg>
      );
    case 'bandage':
      return (
        <svg viewBox="0 0 24 24" className="slot-svg">
          <rect x="4" y="9" width="16" height="6" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M12 10v4M10 12h4" stroke="#e06c6c" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'rice_ball':
      return (
        <svg viewBox="0 0 24 24" className="slot-svg">
          <path d="M12 5L5 17h14L12 5z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          <rect x="9" y="13" width="6" height="4" fill="currentColor" />
        </svg>
      );
    case 'tea':
      return (
        <svg viewBox="0 0 24 24" className="slot-svg">
          <path d="M5 10h11v4a5 5 0 01-11 0v-4z" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M16 11h2a2 2 0 010 4h-2" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case 'smoke_bomb':
      return (
        <svg viewBox="0 0 24 24" className="slot-svg">
          <circle cx="10" cy="14" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="15" cy="12" r="3.5" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case 'shield_scroll':
      return (
        <svg viewBox="0 0 24 24" className="slot-svg">
          <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    default:
      return <span className="slot-dash">—</span>;
  }
}

function BrMapSvg({ detailed, zoom = 1 }: { detailed: boolean; zoom?: number }) {
  const playerX = useGameStore((s) => s.playerX);
  const playerZ = useGameStore((s) => s.playerZ);
  const playerYaw = useGameStore((s) => s.playerYaw);
  const zoneCenterX = useBrStore((s) => s.zoneCenterX);
  const zoneCenterZ = useBrStore((s) => s.zoneCenterZ);
  const zoneRadius = useBrStore((s) => s.zoneRadius);
  const nextZoneCenterX = useBrStore((s) => s.nextZoneCenterX);
  const nextZoneCenterZ = useBrStore((s) => s.nextZoneCenterZ);
  const nextZoneRadius = useBrStore((s) => s.nextZoneRadius);
  const threats = useBrStore((s) => s.threats);
  const threatIndicatorMode = useBrStore((s) => s.threatIndicatorMode);

  const scale = 44 / BR_ARENA_RADIUS;
  const toMap = (wx: number, wz: number) => ({
    x: 50 + wx * scale,
    y: 50 + wz * scale,
  });

  const p = toMap(playerX, playerZ);
  const zc = toMap(zoneCenterX, zoneCenterZ);
  const nzc = toMap(nextZoneCenterX, nextZoneCenterZ);
  const deg = (-playerYaw * 180) / Math.PI + 180;

  // When zoomed in on the expanded map, center viewBox around player!
  const vbSize = 100 / zoom;
  const cx = detailed && zoom > 1 ? Math.max(vbSize / 2, Math.min(100 - vbSize / 2, p.x)) : 50;
  const cy = detailed && zoom > 1 ? Math.max(vbSize / 2, Math.min(100 - vbSize / 2, p.y)) : 50;
  const vb = `${cx - vbSize / 2} ${cy - vbSize / 2} ${vbSize} ${vbSize}`;

  return (
    <svg viewBox={vb} className="minimap-svg">
      <defs>
        <mask id={detailed ? 'safeMaskBig' : 'safeMaskMini'}>
          <rect width="100" height="100" fill="white" />
          <circle cx={zc.x} cy={zc.y} r={Math.max(2, zoneRadius * scale)} fill="black" />
        </mask>
      </defs>
      <circle cx="50" cy="50" r="48" fill="rgba(14, 18, 22, 0.94)" stroke="rgba(201, 164, 92, 0.6)" strokeWidth="1.2" />
      {/* Gorge river */}
      <path d="M 62 18 Q 64 50 61 82" fill="none" stroke="rgba(72, 162, 172, 0.55)" strokeWidth="2.4" />
      {/* Crimson Pull outside safe zone */}
      <circle cx="50" cy="50" r="47" fill="rgba(165, 28, 38, 0.50)" mask={`url(#${detailed ? 'safeMaskBig' : 'safeMaskMini'})`} />
      {/* Next safe zone ring (gold dashed) */}
      <circle
        cx={nzc.x}
        cy={nzc.y}
        r={Math.max(2, nextZoneRadius * scale)}
        fill="none"
        stroke="#c9a45c"
        strokeWidth={detailed ? 0.9 / zoom + 0.3 : 1.1}
        strokeDasharray="3 2"
      />
      {/* Current safe zone ring (ivory) */}
      <circle
        cx={zc.x}
        cy={zc.y}
        r={Math.max(2, zoneRadius * scale)}
        fill="none"
        stroke="#ece6d8"
        strokeWidth={detailed ? 1.0 / zoom + 0.3 : 1.2}
      />
      {/* Show all 7 clear zone labels in expanded map (no crowding on tiny corner minimap!) */}
      {detailed &&
        BR_ZONES.map((zf) => {
          const pt = toMap(zf.x, zf.z);
          return (
            <g key={zf.id}>
              <circle cx={pt.x} cy={pt.y} r={1.1 / Math.sqrt(zoom)} fill="#c9a45c" opacity="0.7" />
              <text
                x={pt.x}
                y={pt.y - 2.0 / Math.sqrt(zoom)}
                textAnchor="middle"
                fill="#ece6d8"
                fontSize={3.6 / Math.sqrt(zoom)}
                fontWeight="600"
              >
                {zf.name}
              </text>
            </g>
          );
        })}
      {/* Plausible heard/seen enemy dots + faint proximity ring on minimap (Part 4) */}
      {threatIndicatorMode !== 'off' && threats.length > 0 && (
        <g>
          {threats[0].dist < 18 && (
            <circle
              cx={p.x}
              cy={p.y}
              r={(threats[0].dist < 8 ? 11 : 7) / Math.sqrt(zoom)}
              fill="none"
              stroke={threats[0].dist < 8 ? 'rgba(214, 146, 86, 0.42)' : 'rgba(201, 164, 92, 0.25)'}
              strokeWidth={1.1 / Math.sqrt(zoom)}
            />
          )}
          {threats.map((th) => {
            const tp = toMap(th.worldX, th.worldZ);
            const op = threatIndicatorMode === 'clear' ? 0.85 : 0.55;
            return (
              <circle
                key={th.id}
                cx={tp.x}
                cy={tp.y}
                r={(th.tier === 'close' ? 2.1 : 1.6) / Math.sqrt(zoom)}
                fill={th.tier === 'close' ? '#d89b62' : '#c9b48a'}
                opacity={op}
              />
            );
          })}
        </g>
      )}
      {/* Player arrow */}
      <g transform={`translate(${p.x}, ${p.y}) rotate(${deg})`}>
        <polygon
          points="0,-4.4 2.9,3.1 0,1.3 -2.9,3.1"
          fill="#f2c96b"
          stroke="#0b0d10"
          strokeWidth="0.8"
          transform={detailed ? `scale(${1 / Math.sqrt(zoom)})` : undefined}
        />
      </g>
      {!detailed && (
        <text x="50" y="10.5" textAnchor="middle" fill="#c9a45c" fontSize="6.5" fontWeight="700">
          N
        </text>
      )}
    </svg>
  );
}

function BrMinimap({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      className="br-minimap-btn"
      title="Tap to open & zoom map"
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
    >
      <BrMapSvg detailed={false} />
      <span className="br-map-badge">MAP</span>
    </button>
  );
}

export function BattleRoyaleHud() {
  const phase = useBrStore((s) => s.phase);
  const profile = useBrStore((s) => s.profile);
  const rosterNames = useBrStore((s) => s.rosterNames);
  const countdownSec = useBrStore((s) => s.countdownSec);
  const dropinSec = useBrStore((s) => s.dropinSec);
  const matchElapsedSec = useBrStore((s) => s.matchElapsedSec);

  const zonePhase = useBrStore((s) => s.zonePhase);
  const zoneStatus = useBrStore((s) => s.zoneStatus);
  const zoneTimerSec = useBrStore((s) => s.zoneTimerSec);
  const currentZoneName = useBrStore((s) => s.currentZoneName);

  const hp = useBrStore((s) => s.hp);
  const maxHp = useBrStore((s) => s.maxHp);
  const armour = useBrStore((s) => s.armour);
  const armourTier = useBrStore((s) => s.armourTier);
  const posture = useBrStore((s) => s.posture);
  const maxPosture = useBrStore((s) => s.maxPosture);
  const playerStaggerTimer = useBrStore((s) => s.playerStaggerTimer);
  const blocking = useBrStore((s) => s.blocking);
  const lockedTargetId = useBrStore((s) => s.lockedTargetId);
  const limp = useBrStore((s) => s.limp);
  const bleedTimer = useBrStore((s) => s.bleedTimer);
  const shieldCharges = useBrStore((s) => s.shieldCharges);
  const inTallGrass = useBrStore((s) => s.inTallGrass);
  const inWater = useBrStore((s) => s.inWater);
  const swimming = useBrStore((s) => s.swimming);
  const submerged = useBrStore((s) => s.submerged);
  const swimStamina = useBrStore((s) => s.swimStamina);
  const healChannel = useBrStore((s) => s.healChannel);

  const meleeWeapon = useBrStore((s) => s.meleeWeapon);
  const rangedWeapon = useBrStore((s) => s.rangedWeapon);
  const activeSlot = useBrStore((s) => s.activeSlot);
  const consumables = useBrStore((s) => s.consumables);
  const loot = useBrStore((s) => s.loot);
  const nearbyLootId = useBrStore((s) => s.nearbyLootId);

  const aliveCount = useBrStore((s) => s.aliveCount);
  const kills = useBrStore((s) => s.kills);
  const damageDealt = useBrStore((s) => s.damageDealt);
  const placement = useBrStore((s) => s.placement);
  const fighters = useBrStore((s) => s.fighters);
  const spectateTargetId = useBrStore((s) => s.spectateTargetId);
  const threats = useBrStore((s) => s.threats);
  const threatIndicatorMode = useBrStore((s) => s.threatIndicatorMode);

  const setPlayerName = useBrStore((s) => s.setPlayerName);
  const setDifficulty = useBrStore((s) => s.setDifficulty);
  const openCharacterSelect = useBrStore((s) => s.openCharacterSelect);
  const startCountdown = useBrStore((s) => s.startCountdown);
  const skipCountdown = useBrStore((s) => s.skipCountdown);
  const closeBrToTitle = useBrStore((s) => s.closeBrToTitle);
  const setActiveSlot = useBrStore((s) => s.setActiveSlot);
  const useConsumableSlot = useBrStore((s) => s.useConsumableSlot);
  const pickupNearbyLoot = useBrStore((s) => s.pickupNearbyLoot);
  const skipSpectateToResult = useBrStore((s) => s.skipSpectateToResult);

  const playerX = useGameStore((s) => s.playerX);
  const playerY = useGameStore((s) => s.playerY);
  const playerZ = useGameStore((s) => s.playerZ);
  const showDebug = useGameStore((s) => s.showDebug);
  const fps = useGameStore((s) => s.fps);
  const triangles = useGameStore((s) => s.triangles);
  const drawCalls = useGameStore((s) => s.drawCalls);
  const toggleDebug = useGameStore((s) => s.toggleDebug);
  const setSettingsOpen = useStoryStore((s) => s.setSettingsOpen);

  const [mapOpen, setMapOpen] = useState(false);
  const [mapZoom, setMapZoom] = useState(1);
  const [vitalsHelpOpen, setVitalsHelpOpen] = useState(false);

  if (phase === 'none') return null;

  // 0. CHARACTER SELECT SCREEN (between Battle Royale and Lobby)
  if (phase === 'select') {
    return <CharacterSelectOverlay />;
  }

  const activeChar = getCharacterDef(profile.selectedCharacterId);

  // 1. LOBBY SCREEN
  if (phase === 'lobby') {
    const diffs: BrDifficulty[] = ['easy', 'normal', 'hard'];
    return (
      <div className="br-screen-backdrop">
        <div className="br-lobby-panel">
          <div className="br-kicker">BATTLE ROYALE · 20 FIGHTERS</div>
          <h2 className="br-title">THE PULL</h2>

          <div className="br-selected-fighter-card" style={{ borderColor: activeChar.accentColor }}>
            <img src={activeChar.portraitUrl} alt={activeChar.name} className="br-selected-portrait" />
            <div className="br-selected-meta">
              <div className="br-selected-kicker" style={{ color: activeChar.accentColor }}>
                {activeChar.title.toUpperCase()}
              </div>
              <div className="br-selected-name">{activeChar.name}</div>
              <div className="br-selected-passive">{activeChar.passiveName}: {activeChar.passiveDesc}</div>
            </div>
            <button type="button" className="br-chip-btn" onClick={openCharacterSelect}>
              Change
            </button>
          </div>

          <div className="br-form-row">
            <label>Fighter Name</label>
            <input
              className="br-name-input"
              type="text"
              maxLength={18}
              value={profile.playerName}
              onChange={(e) => setPlayerName(e.target.value)}
            />
          </div>

          <div className="br-form-row">
            <label>Bot Skill</label>
            <div className="br-diff-group">
              {diffs.map((d) => (
                <button
                  key={d}
                  className={`br-chip-btn ${profile.difficulty === d ? 'active' : ''}`}
                  onClick={() => setDifficulty(d)}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="br-career-strip">
            <span>Best: {profile.bestPlacement ? `#${profile.bestPlacement}` : '—'}</span>
            <span>Wins: {profile.wins}</span>
            <span>Kills: {profile.totalKills}</span>
            {profile.trophyScarfUnlocked && <span className="br-gold">Trophy Scarf</span>}
          </div>

          <div className="br-lobby-actions">
            <button className="ink-text-btn" onClick={openCharacterSelect}>
              ← Fighters
            </button>
            <button className="br-start-btn" onClick={startCountdown}>
              Start Match
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. LOBBY COUNTDOWN (10 s, skippable, filling 20-fighter roster)
  if (phase === 'countdown') {
    const filledCount = Math.min(20, Math.max(1, Math.round(((10 - countdownSec) / 8.5) * 20)));
    return (
      <div className="br-screen-backdrop">
        <div className="br-lobby-panel">
          <div className="br-kicker">MATCHMAKING · {filledCount} / 20 READY</div>
          <h2 className="br-title">DROP-IN IN {Math.ceil(countdownSec)}s</h2>
          <div className="br-roster-grid">
            {rosterNames.slice(0, filledCount).map((n, idx) => (
              <div key={idx} className={`br-roster-item ${idx === 0 ? 'me' : ''}`}>
                {idx === 0 ? `★ ${n}` : n}
              </div>
            ))}
          </div>
          <div className="br-lobby-actions">
            <button className="ink-text-btn" onClick={closeBrToTitle}>
              Cancel
            </button>
            <button className="br-start-btn" onClick={skipCountdown}>
              Skip Countdown
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. RESULT SCREEN
  if (phase === 'result') {
    const won = placement === 1;
    return (
      <div className="br-screen-backdrop">
        <div className="br-lobby-panel br-result-panel">
          <div className="br-kicker">{won ? 'VICTORY · VALLEY GUARDIAN' : 'MATCH ENDED'}</div>
          <h2 className="br-title">#{placement} / 20</h2>
          <div className="br-result-fighter-chip">
            <img src={activeChar.portraitUrl} alt={activeChar.name} className="br-result-portrait" />
            <span>
              <strong>{profile.playerName}</strong> as <span style={{ color: activeChar.accentColor }}>{activeChar.name}</span>
            </span>
          </div>
          {won && <div className="br-trophy-banner">Unlocked: Valley Guardian Trophy Scarf</div>}
          <div className="br-stats-grid">
            <div className="br-stat-cell">
              <div className="br-stat-label">Defeated</div>
              <div className="br-stat-val">{kills}</div>
            </div>
            <div className="br-stat-cell">
              <div className="br-stat-label">Damage</div>
              <div className="br-stat-val">{damageDealt}</div>
            </div>
            <div className="br-stat-cell">
              <div className="br-stat-label">Survived</div>
              <div className="br-stat-val">{formatTime(matchElapsedSec)}</div>
            </div>
            <div className="br-stat-cell">
              <div className="br-stat-label">Placement</div>
              <div className="br-stat-val">#{placement}</div>
            </div>
          </div>
          <div className="br-lobby-actions">
            <button className="ink-text-btn" onClick={closeBrToTitle}>
              Back to Title
            </button>
            <button className="br-start-btn" onClick={startCountdown}>
              Play Again
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. DROP-IN / PLAYING / SPECTATING MINIMAL MATURE HUD (no score popups or killfeed spam)
  const nearbyLoot = nearbyLootId ? loot.find((l) => l.uid === nearbyLootId && !l.taken) : null;
  const specTarget = fighters.find((f) => f.id === spectateTargetId && f.alive) || fighters.find((f) => !f.isPlayer && f.alive);
  const lockedTarget = lockedTargetId ? fighters.find((f) => f.id === lockedTargetId && f.alive) ?? null : null;
  const armourMax = Math.max(1, ARMOUR_MAX[armourTier] || 60);

  const offScreenThreats =
    phase === 'playing' && threatIndicatorMode !== 'off' ? threats.filter((t) => !t.onScreen) : [];

  return (
    <>
      {/* Part 4: Subtle Screen-Edge Enemy Awareness Arcs (up to 3 off-screen threats, game palette, zero neon) */}
      {offScreenThreats.length > 0 && (
        <div className={`br-threat-ring mode-${threatIndicatorMode}`} aria-hidden="true">
          <svg viewBox="0 0 100 100" className="br-threat-svg">
            {offScreenThreats.map((th) => {
              const deg = (th.angleRad * 180) / Math.PI;
              const arcLen = th.tier === 'close' ? 28 : th.tier === 'near' ? 21 : 14;
              const strokeW = th.tier === 'close' ? 2.1 : th.tier === 'near' ? 1.5 : 1.1;
              return (
                <g key={th.id} transform={`rotate(${deg} 50 50)`}>
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    fill="none"
                    className={`br-threat-arc tier-${th.tier}`}
                    strokeWidth={strokeW}
                    strokeDasharray={`${arcLen} 300`}
                    strokeDashoffset={arcLen / 2}
                    transform="rotate(-90 50 50)"
                    strokeLinecap="round"
                  />
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {/* Clean 3-column Header Bar (zero overlap on phones!) */}
      <div className="br-header-bar">
        <div className="br-header-left">
          <BrMinimap onOpen={() => setMapOpen(true)} />
        </div>

        <div className="br-header-center">
          <div className={`br-zone-pill ${zoneStatus === 'shrinking' ? 'shrinking' : ''}`}>
            <span className="br-zone-name">{currentZoneName}</span>
            <span className="br-zone-timer">
              {zoneStatus === 'shrinking'
                ? `ZONE CLOSING ${formatTime(zoneTimerSec)}`
                : `SAFE ZONE ${formatTime(zoneTimerSec)}`}
            </span>
          </div>
          {lockedTarget && (
            <div className={`br-duel-bar ${lockedTarget.staggered ? 'staggered' : ''}`}>
              <div className="br-duel-head">
                <span>{lockedTarget.name}</span>
                <span className="br-duel-tier">
                  {lockedTarget.staggered ? 'STAGGERED — FINISH' : lockedTarget.tier.toUpperCase()}
                </span>
              </div>
              <div className="br-bar-wrap">
                <div
                  className="hp-fill"
                  style={{ width: `${Math.min(100, (lockedTarget.hp / lockedTarget.maxHp) * 100)}%` }}
                />
              </div>
              <div className="br-bar-wrap br-posture-track">
                <div
                  className="br-posture-fill"
                  style={{ width: `${Math.min(100, (lockedTarget.posture / lockedTarget.maxPosture) * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="br-header-right">
          <div className="br-alive-box" title="Fighters Alive">
            <span className="br-alive-label">ALIVE</span>
            <strong>{aliveCount}</strong>
          </div>
          <button
            type="button"
            className="br-icon-hdr-btn"
            aria-label="Pause Menu"
            title="Pause (Esc)"
            onClick={() => useGameStore.getState().setPaused(true)}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          </button>
          {ALLOW_DEBUG_MODE && showDebug && (
            <div className="debug-wrap">
              <button className="debug-toggle" onClick={toggleDebug}>
                {fps} FPS
              </button>
              <div className="debug-panel">
                <div>FPS: <strong>{fps}</strong></div>
                <div>Tris: <strong>{triangles.toLocaleString()}</strong></div>
                <div>Draws: <strong className={drawCalls <= 60 ? 'ok' : 'warn'}>{drawCalls}</strong></div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Expandable / Zoomable Tactical Map Overlay */}
      {mapOpen && (
        <div className="br-map-modal-backdrop" onClick={() => setMapOpen(false)}>
          <div className="br-map-modal" onClick={(e) => e.stopPropagation()}>
            <div className="br-map-modal-head">
              <div>
                <div className="br-kicker">TACTICAL MAP · {currentZoneName.toUpperCase()}</div>
              </div>
              <button type="button" className="br-map-close-btn" onClick={() => setMapOpen(false)}>
                ✕ Close
              </button>
            </div>
            <div className="br-map-modal-canvas">
              <BrMapSvg detailed={true} zoom={mapZoom} />
            </div>
            <div className="br-map-zoom-row">
              <button
                type="button"
                className="br-chip-btn"
                onClick={() => setMapZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
              >
                − Zoom Out
              </button>
              <span className="br-zoom-readout">{mapZoom.toFixed(1)}×</span>
              <button
                type="button"
                className="br-chip-btn"
                onClick={() => setMapZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
              >
                + Zoom In
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Drop-in 5s Freeze Banner */}
      {phase === 'dropin' && (
        <div className="br-dropin-banner">
          <div className="br-kicker">THE PULL</div>
          <div className="br-dropin-num">{dropinSec > 0.6 ? Math.ceil(dropinSec) : 'FIGHT!'}</div>
        </div>
      )}

      {/* Spectate Bar after death */}
      {phase === 'spectating' && (
        <div className="br-spectate-bar">
          <div>
            SPECTATING: <strong>{specTarget?.name ?? 'Last Fighter'}</strong> · Placed #{placement}
          </div>
          <button className="br-start-btn" onClick={skipSpectateToResult}>
            Results
          </button>
        </div>
      )}

      {/* Playing Bottom HUD: Health/Armour (bottom-left above joystick), 5-slot Inventory (bottom-centre) */}
      {phase === 'playing' && (
        <>
          {nearbyLoot && !swimming && (
            <div className="br-loot-prompt-wrap">
              <button
                type="button"
                className={`br-loot-card rarity-${nearbyLoot.rarity}`}
                style={{ borderColor: RARITY_COLOR[nearbyLoot.rarity] }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  pickupNearbyLoot();
                }}
              >
                <div className="br-loot-icon-box" style={{ borderColor: RARITY_COLOR[nearbyLoot.rarity] }}>
                  <SlotIcon
                    kind={
                      nearbyLoot.kind.category === 'armour'
                        ? 'shield_scroll'
                        : nearbyLoot.kind.id
                    }
                  />
                </div>
                <div className="br-loot-meta">
                  <div className="br-loot-kicker" style={{ color: RARITY_COLOR[nearbyLoot.rarity] }}>
                    {nearbyLoot.kind.category.toUpperCase()} · {nearbyLoot.rarity.toUpperCase()}
                  </div>
                  <div className="br-loot-name">{nearbyLoot.kind.label}</div>
                </div>
                <div className="br-loot-take-pill">TAKE</div>
              </button>
            </div>
          )}

          <button
            type="button"
            className="br-vitals-left"
            title="Tap to see what HP and POS mean"
            onClick={(e) => {
              e.stopPropagation();
              setVitalsHelpOpen(true);
            }}
          >
            <div className="br-vitals-head">
              <span>STATUS</span>
              <span className="br-help-dot">?</span>
            </div>
            {(bleedTimer > 0 || limp || shieldCharges > 0 || inTallGrass || inWater || swimming || submerged || healChannel || playerStaggerTimer > 0 || blocking) && (
              <div className="br-status-badges">
                {playerStaggerTimer > 0 && <span className="br-badge danger">STAGGERED</span>}
                {blocking && <span className="br-badge warn">GUARD</span>}
                {bleedTimer > 0 && <span className="br-badge danger">BLEEDING</span>}
                {limp && <span className="br-badge warn">INJURED</span>}
                {shieldCharges > 0 && <span className="br-badge info">SHIELD</span>}
                {inTallGrass && <span className="br-badge ok">HIDDEN</span>}
                {submerged && <span className="br-badge ok">SUBMERGED</span>}
                {swimming && !submerged && <span className="br-badge info">SWIMMING</span>}
                {inWater && !swimming && <span className="br-badge info">WADING</span>}
                {healChannel && <span className="br-badge ok">HEAL {healChannel.remaining.toFixed(1)}s</span>}
              </div>
            )}
            {swimming && (
              <div className="br-stat-row">
                <span className="br-stat-tag swim">SWM</span>
                <div className="br-bar-wrap">
                  <div className="br-swim-fill" style={{ width: `${Math.min(100, swimStamina)}%` }} />
                </div>
                <span className="br-stat-num">{Math.ceil(swimStamina)}</span>
              </div>
            )}
            {armour > 0 && (
              <div className="br-stat-row">
                <span className="br-stat-tag">ARM</span>
                <div className="br-bar-wrap">
                  <div
                    className={`br-armour-fill ${armourTier}`}
                    style={{ width: `${Math.min(100, (armour / armourMax) * 100)}%` }}
                  />
                </div>
                <span className="br-stat-num">{Math.ceil(armour)}</span>
              </div>
            )}
            <div className="br-stat-row">
              <span className="br-stat-tag hp">HP</span>
              <div className="br-bar-wrap">
                <div className="hp-fill" style={{ width: `${Math.min(100, (hp / maxHp) * 100)}%` }} />
              </div>
              <span className="br-stat-num">{Math.ceil(hp)}</span>
            </div>
            <div className="br-stat-row">
              <span className="br-stat-tag pos">POS</span>
              <div className="br-bar-wrap br-posture-track">
                <div className="br-posture-fill" style={{ width: `${Math.min(100, (posture / maxPosture) * 100)}%` }} />
              </div>
              <span className="br-stat-num">{Math.ceil(posture)}%</span>
            </div>
          </button>

          {/* Vitals Explanation Modal (opened when tapping HP / POS block) */}
          {vitalsHelpOpen && (
            <div className="br-map-modal-backdrop" onClick={() => setVitalsHelpOpen(false)}>
              <div className="br-map-modal br-help-modal" onClick={(e) => e.stopPropagation()}>
                <div className="br-map-modal-head">
                  <div className="br-kicker">COMBAT STATUS GUIDE</div>
                  <button type="button" className="br-map-close-btn" onClick={() => setVitalsHelpOpen(false)}>
                    ✕ Close
                  </button>
                </div>
                <div className="br-help-item">
                  <strong className="br-stat-tag hp">HP — HEALTH POINTS</strong>
                  <p>Your life bar. If HP reaches 0 you are defeated. Use Bandages, Rice, or Tea from your right-side bag to recover HP.</p>
                </div>
                <div className="br-help-item">
                  <strong className="br-stat-tag pos">POS — POSTURE</strong>
                  <p>Builds up when you Block enemy strikes. At 100%, your guard breaks and you stagger briefly. Tap Block right before impact to Parry instead and break the enemy&apos;s posture.</p>
                </div>
                <div className="br-help-item">
                  <strong className="br-stat-tag">ARM — ARMOUR SCARF</strong>
                  <p>Looted Green, Blue, or Silver scarves absorb incoming enemy damage before your HP takes a hit.</p>
                </div>
              </div>
            </div>
          )}

          <div className="br-inventory-bar" aria-label="Weapons and Items">
            <button
              type="button"
              className={`br-slot ${activeSlot === 'melee' ? 'active' : ''}`}
              title="Melee Weapon"
              onPointerDown={(e) => {
                e.stopPropagation();
                setActiveSlot('melee');
              }}
            >
              <SlotIcon kind={meleeWeapon} />
              <span className="br-slot-lbl">{meleeWeapon === 'blade' ? 'Blade' : 'Staff'}</span>
            </button>
            <button
              type="button"
              className={`br-slot ${activeSlot === 'ranged' ? 'active' : ''} ${rangedWeapon === 'none' ? 'empty' : ''}`}
              title="Ranged Weapon"
              onPointerDown={(e) => {
                e.stopPropagation();
                setActiveSlot('ranged');
              }}
            >
              <SlotIcon kind={rangedWeapon} />
              <span className="br-slot-lbl">
                {rangedWeapon === 'bow' ? 'Bow' : rangedWeapon === 'paper_stars' ? 'Stars' : 'Ranged'}
              </span>
            </button>
            <div className="br-slot-divider" />
            {([0, 1, 2] as const).map((idx) => (
              <button
                key={idx}
                type="button"
                className={`br-slot ${consumables[idx] ? '' : 'empty'}`}
                title={consumables[idx] ? `Use ${consumableShortLabel(consumables[idx])}` : 'Empty Item Slot'}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  useConsumableSlot(idx, playerX, playerY, playerZ);
                }}
              >
                <SlotIcon kind={consumables[idx] ?? 'empty'} />
                <span className="br-slot-lbl">{consumableShortLabel(consumables[idx]) || 'Item'}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
