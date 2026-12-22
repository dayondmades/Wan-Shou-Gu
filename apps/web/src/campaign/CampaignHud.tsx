import { useState } from 'react';
import { ALL_CHAPTERS, getCampaignMission, useCampaignStore } from './campaignStore';
import { getCharacterDef } from '../br/characters';
import { useGameStore } from '../store';
import { CampaignMapOverlay } from './CampaignMapOverlay';
import { ALLOW_DEBUG_MODE } from '../config/release';

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function CampaignMinimap() {
  const mission = getCampaignMission(useCampaignStore((s) => s.activeMissionId));
  const enemies = useCampaignStore((s) => s.enemySummaries);
  const found = useCampaignStore((s) => s.collectiblesFound);
  const playerX = useGameStore((s) => s.playerX);
  const playerZ = useGameStore((s) => s.playerZ);
  const playerYaw = useGameStore((s) => s.playerYaw);

  if (!mission) return null;
  // Local player-centered radar (36 m radius) so crane vision cones & nearby stones read clearly!
  const radarRange = 36;
  const toMap = (wx: number, wz: number) => ({
    x: 50 + ((wx - playerX) / radarRange) * 42,
    y: 50 + ((wz - playerZ) / radarRange) * 42,
  });

  const deg = (-playerYaw * 180) / Math.PI + 180;

  return (
    <div className="campaign-radar" aria-label="Mission Radar">
      <svg viewBox="0 0 100 100" className="campaign-radar-svg">
        <defs>
          <clipPath id="radarClip">
            <circle cx="50" cy="50" r="46" />
          </clipPath>
        </defs>
        <circle cx="50" cy="50" r="47" fill="rgba(11, 13, 16, 0.88)" stroke="rgba(201, 164, 92, 0.65)" strokeWidth="1.8" />
        <g clipPath="url(#radarClip)">
          {/* Faint Crane Vision Cones when close */}
          {enemies
            .filter((e) => e.alive && e.isCrane && Math.hypot(e.x - playerX, e.z - playerZ) < radarRange)
            .map((e) => {
              const pt = toMap(e.x, e.z);
              const eDeg = (-e.yaw * 180) / Math.PI + 180;
              return (
                <g key={`cone-${e.id}`} transform={`translate(${pt.x}, ${pt.y}) rotate(${eDeg})`}>
                  <path
                    d="M 0 0 L -8 -14 A 16 16 0 0 1 8 -14 Z"
                    fill={e.alerted ? 'rgba(226, 82, 76, 0.34)' : 'rgba(232, 189, 90, 0.22)'}
                  />
                </g>
              );
            })}

          {/* Uncollected IOU Stones (M2) */}
          {mission.collectibles?.map((c) => {
            if (found.includes(c.id)) return null;
            const pt = toMap(c.x, c.z);
            // Clamp marker to radar rim if farther than 36 m so player always knows direction!
            const dx = pt.x - 50;
            const dy = pt.y - 50;
            const d = Math.hypot(dx, dy);
            const rx = d > 41 ? 50 + (dx / d) * 41 : pt.x;
            const ry = d > 41 ? 50 + (dy / d) * 41 : pt.y;
            return (
              <rect
                key={c.id}
                x={rx - 2.6}
                y={ry - 2.6}
                width="5.2"
                height="5.2"
                transform={`rotate(45 ${rx} ${ry})`}
                fill="#5adbc7"
                stroke="#0b0d10"
                strokeWidth="0.7"
              />
            );
          })}

          {/* Pepe's Temple Beacon (clamped to rim if far!) */}
          {mission.shrineTarget && (() => {
            const pt = toMap(mission.shrineTarget.x, mission.shrineTarget.z);
            const dx = pt.x - 50;
            const dy = pt.y - 50;
            const d = Math.hypot(dx, dy);
            const rx = d > 41 ? 50 + (dx / d) * 41 : pt.x;
            const ry = d > 41 ? 50 + (dy / d) * 41 : pt.y;
            return (
              <polygon
                points={`${rx},${ry - 4.4} ${rx + 3.8},${ry} ${rx},${ry + 4.4} ${rx - 3.8},${ry}`}
                fill="#e8bd5a"
                stroke="#0b0d10"
                strokeWidth="0.8"
              />
            );
          })()}

          {/* Alive Enemies */}
          {enemies
            .filter((e) => e.alive)
            .map((e) => {
              const pt = toMap(e.x, e.z);
              return (
                <circle
                  key={e.id}
                  cx={pt.x}
                  cy={pt.y}
                  r={e.isBoss ? 4.0 : 2.6}
                  fill={e.alerted || e.isBoss ? '#e2524c' : '#d6a45c'}
                  stroke="#0b0d10"
                  strokeWidth="0.6"
                />
              );
            })}
        </g>

        {/* Player Arrow (centered) */}
        <g transform={`translate(50, 50) rotate(${deg})`}>
          <polygon points="0,-5.5 3.6,4 0,2 -3.6,4" fill="#ece6d8" stroke="#0b0d10" strokeWidth="0.9" />
        </g>
        <text x="50" y="11" textAnchor="middle" fill="#c9a45c" fontSize="7" fontWeight="700">N</text>
      </svg>
    </div>
  );
}

export function CampaignHud() {
  const phase = useCampaignStore((s) => s.phase);
  const activeMissionId = useCampaignStore((s) => s.activeMissionId);
  const selectedFighterId = useCampaignStore((s) => s.save.selectedFighterId);
  const introIndex = useCampaignStore((s) => s.introIndex);
  const sectionIndex = useCampaignStore((s) => s.sectionIndex);
  const elapsedSec = useCampaignStore((s) => s.elapsedSec);
  const damageTaken = useCampaignStore((s) => s.damageTaken);
  const defeatedCount = useCampaignStore((s) => s.defeatedCount);
  const playerHp = useCampaignStore((s) => s.playerHp);
  const playerMaxHp = useCampaignStore((s) => s.playerMaxHp);
  const playerPosture = useCampaignStore((s) => s.playerPosture);
  const playerMaxPosture = useCampaignStore((s) => s.playerMaxPosture);
  const collectiblesFound = useCampaignStore((s) => s.collectiblesFound);
  const tutorialSteps = useCampaignStore((s) => s.tutorialSteps);
  const groveAlerted = useCampaignStore((s) => s.groveAlerted);
  const alertedCraneCount = useCampaignStore((s) => s.alertedCraneCount);
  const hiddenInBamboo = useCampaignStore((s) => s.hiddenInBamboo);
  const bossPhase = useCampaignStore((s) => s.bossPhase);
  const bossBuyoutAccepted = useCampaignStore((s) => s.bossBuyoutAccepted);
  const activeBanner = useCampaignStore((s) => s.activeBanner);
  const cinematic = useCampaignStore((s) => s.cinematic);
  const pendingChoice = useCampaignStore((s) => s.pendingChoice);
  const enemySummaries = useCampaignStore((s) => s.enemySummaries);
  const lastResult = useCampaignStore((s) => s.lastResult);

  const playerX = useGameStore((s) => s.playerX);
  const playerZ = useGameStore((s) => s.playerZ);
  const showDebug = useGameStore((s) => s.showDebug);
  const setPaused = useGameStore((s) => s.setPaused);

  const advanceIntro = useCampaignStore((s) => s.advanceIntro);
  const skipIntro = useCampaignStore((s) => s.skipIntro);
  const advanceCinematic = useCampaignStore((s) => s.advanceCinematic);
  const skipCinematic = useCampaignStore((s) => s.skipCinematic);
  const resolveChoice = useCampaignStore((s) => s.resolveChoice);
  const teleportPlayerTo = useCampaignStore((s) => s.teleportPlayerTo);
  const openMap = useCampaignStore((s) => s.openMap);
  const startMission = useCampaignStore((s) => s.startMission);
  const [tpOpen, setTpOpen] = useState(false);

  if (phase === 'none') return null;
  if (phase === 'map') return <CampaignMapOverlay />;

  const mission = getCampaignMission(activeMissionId);
  if (!mission) return null;

  const activeFighter = getCharacterDef(selectedFighterId);
  const fighterReaction = mission.fighterLines?.[selectedFighterId];
  const introLine =
    introIndex === mission.introLines.length - 1 && fighterReaction?.intro
      ? { speaker: activeFighter.name.toUpperCase(), text: fighterReaction.intro }
      : mission.introLines[introIndex];

  const aliveEnemies = enemySummaries.filter((e) => e.alive).length;
  const totalCollectibles = mission.collectibles?.length ?? 0;
  const currentSection = mission.sections?.[sectionIndex] ?? null;

  const evalLiveBonus = (idx: 0 | 1): boolean => {
    const g = mission.bonusGoals[idx];
    if (g.kind === 'time_under') return elapsedSec <= g.target;
    if (g.kind === 'damage_under') return damageTaken < g.target;
    if (g.kind === 'no_damage') return damageTaken === 0;
    if (g.kind === 'no_kill') return defeatedCount === 0;
    if (g.kind === 'defeat_count') return defeatedCount >= g.target;
    if (g.kind === 'stealth_clean') return !groveAlerted;
    if (g.kind === 'no_buyout') return !bossBuyoutAccepted;
    return false;
  };
  const liveB1 = evalLiveBonus(0);
  const liveB2 = evalLiveBonus(1);
  const bossEnemy = enemySummaries.find((e) => e.isBoss);
  const shrineDist = mission.shrineTarget
    ? Math.max(0, Math.round(Math.hypot(playerX - mission.shrineTarget.x, playerZ - mission.shrineTarget.z)))
    : null;

  const allMissions = ALL_CHAPTERS.flatMap((c) => c.missions);
  const currentIdx = allMissions.findIndex((m) => m.id === mission.id);
  const nextMission = currentIdx >= 0 ? allMissions[currentIdx + 1] : null;
  const escortDist = mission.escortGoal
    ? Math.max(0, Math.round(Math.hypot(playerX - mission.escortGoal.x, playerZ - mission.escortGoal.z)))
    : null;
  const timeRemaining = mission.timeLimitSec ? Math.max(0, mission.timeLimitSec - elapsedSec) : null;

  return (
    <>
      {/* INTRO TEXT CARDS OVER LIVE 3D SCENE */}
      {phase === 'intro' && (
        <div className="campaign-intro-overlay" onClick={advanceIntro} role="button" tabIndex={0}>
          <div className="campaign-intro-card" key={introIndex}>
            <div className="campaign-intro-meta">
              {mission.code} · {mission.title} · {mission.zoneLabel}
            </div>
            <div className="campaign-intro-speaker">
              {introLine?.speaker}
            </div>
            <p className="campaign-intro-text">
              “{introLine?.text}”
            </p>
            <div className="campaign-intro-hint">
              Tap to continue ({introIndex + 1}/{mission.introLines.length})
            </div>
          </div>
          <button
            type="button"
            className="ink-text-btn skip-btn"
            onClick={(e) => {
              e.stopPropagation();
              skipIntro();
            }}
          >
            Skip
          </button>
        </div>
      )}

      {/* IN-ENGINE CINEMATIC OVERLAY (Pepe Shrine / Lady Mint Boss Approach) */}
      {phase === 'cinematic' && cinematic && (
        <div className="campaign-cinematic-overlay" onClick={advanceCinematic} role="button" tabIndex={0}>
          <div className="campaign-cin-box" key={cinematic.index}>
            <div className="campaign-intro-speaker">
              {cinematic.lines[cinematic.index]?.speaker}
            </div>
            <p className="campaign-cin-text">
              “{cinematic.lines[cinematic.index]?.text}”
            </p>
            <div className="campaign-intro-hint">
              Tap to continue ({cinematic.index + 1}/{cinematic.lines.length})
            </div>
          </div>
          <button
            type="button"
            className="ink-text-btn skip-btn"
            onClick={(e) => {
              e.stopPropagation();
              skipCinematic();
            }}
          >
            Skip
          </button>
        </div>
      )}

      {/* LIVE MISSION HUD */}
      {phase === 'playing' && (
        <>
          <CampaignMinimap />

          {/* Top-center Objective, Section & Star Tracker */}
          <div className="campaign-hud-top">
            <div className="campaign-hud-title-row">
              <span className="campaign-hud-code">{mission.code}</span>
              <span className="campaign-hud-name">{currentSection ? currentSection.title : mission.title}</span>
              <span className="campaign-hud-clock">{formatClock(elapsedSec)}</span>
              <span className="campaign-hud-stars" aria-label="Projected Stars">
                <span className="star-on">★</span>
                <span className={liveB1 ? 'star-on' : 'star-off'}>★</span>
                <span className={liveB2 ? 'star-on' : 'star-off'}>★</span>
              </span>
            </div>

            <div className="campaign-hud-obj">
              {mission.objectiveType === 'collect'
                ? `IOU Stones: ${collectiblesFound.length} / ${totalCollectibles}`
                : mission.objectiveType === 'timed_climb'
                  ? `Floodgates: ${collectiblesFound.length} / ${totalCollectibles} · Left ${formatClock(timeRemaining ?? 0)}`
                  : mission.objectiveType === 'escort'
                    ? `Escort Soggy: ${escortDist ?? 0} m · Kills: ${defeatedCount}`
                    : mission.objectiveType === 'stealth'
                      ? `Pepe's Temple: ${shrineDist ?? 0} m · ${
                          hiddenInBamboo
                            ? 'HIDDEN IN BAMBOO'
                            : groveAlerted
                              ? 'GROVE ALERTED!'
                              : alertedCraneCount > 0
                                ? `Alerted: ${alertedCraneCount}/3`
                                : 'Mist Stealth'
                        }`
                      : mission.objectiveType === 'boss'
                        ? bossEnemy && sectionIndex >= 1
                          ? `${bossEnemy.name} · Phase ${bossPhase === 2 ? 'II' : 'I'}`
                          : currentSection?.objectiveLabel ?? 'Approach Boss'
                        : `Raiders Remaining: ${aliveEnemies}`}
            </div>

            {currentSection && mission.objectiveType === 'stealth' && (
              <div className="campaign-sec-sub">{currentSection.objectiveLabel}</div>
            )}

            {/* M1 Tutorial Checklist: compact single row directly inside objective card */}
            {mission.id === 'm1' && (!tutorialSteps.moved || !tutorialSteps.struck || !tutorialSteps.dodged) && (
              <div className="campaign-tut-inline">
                <span className={tutorialSteps.moved ? 'tut-done' : ''}>{tutorialSteps.moved ? '✓' : '○'} Move</span>
                <span className={tutorialSteps.struck ? 'tut-done' : ''}>{tutorialSteps.struck ? '✓' : '○'} Strike</span>
                <span className={tutorialSteps.dodged ? 'tut-done' : ''}>{tutorialSteps.dodged ? '✓' : '○'} Duck-Slide</span>
              </div>
            )}

            {/* M4 Boss HP Bar */}
            {mission.objectiveType === 'boss' && bossEnemy && sectionIndex >= 1 && (
              <div className="campaign-boss-bar">
                <div
                  className="campaign-boss-fill"
                  style={{ width: `${Math.max(0, (bossEnemy.hp / bossEnemy.maxHp) * 100)}%` }}
                />
              </div>
            )}

            <div className="campaign-hud-bonuses">
              <span className={`bonus-pill ${liveB1 ? 'ok' : 'missed'}`}>
                {liveB1 ? '✓' : '·'} {mission.bonusGoals[0].text}
              </span>
              <span className={`bonus-pill ${liveB2 ? 'ok' : 'missed'}`}>
                {liveB2 ? '✓' : '·'} {mission.bonusGoals[1].text}
              </span>
            </div>
          </div>

          {/* Top-right Pause Button */}
          <button
            type="button"
            className="campaign-exit-btn"
            onClick={() => setPaused(true)}
            aria-label="Pause Mission"
            title="Pause (Esc)"
          >
            ❚❚
          </button>

          {/* Collapsible ?debug Teleport-to-Section Bar (dev builds only — stripped in production!) */}
          {ALLOW_DEBUG_MODE && showDebug && mission.sections && mission.sections.length > 0 && (
            <div className="campaign-debug-tp">
              <button
                type="button"
                className="tp-btn tp-toggle"
                onClick={() => setTpOpen((v) => !v)}
              >
                {tpOpen ? 'TP ✕' : 'TP ▾'}
              </button>
              {tpOpen && (
                <>
                  {mission.sections.map((sec, idx) => (
                    <button
                      key={sec.id}
                      type="button"
                      className="tp-btn"
                      onClick={() => {
                        teleportPlayerTo(sec.checkpoint.x, sec.checkpoint.z, sec.checkpoint.yaw, idx);
                        setTpOpen(false);
                      }}
                    >
                      S{idx + 1}
                    </button>
                  ))}
                  {mission.pepeShrine && (
                    <button
                      type="button"
                      className="tp-btn"
                      onClick={() => {
                        teleportPlayerTo(
                          mission.pepeShrine!.x + 4,
                          mission.pepeShrine!.z + 6,
                          -2.6,
                          (mission.sections?.length ?? 1) - 1
                        );
                        setTpOpen(false);
                      }}
                    >
                      TEMPLE
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {/* Twist / Secret Line Banner */}
          {activeBanner && (
            <div className="campaign-banner">
              <div className="campaign-banner-speaker">{activeBanner.speaker}</div>
              <div className="campaign-banner-text">{activeBanner.text}</div>
            </div>
          )}

          {/* Bottom-center Status Bar */}
          <div className="campaign-status-bar">
            <div className="camp-bar-row">
              <span className="camp-bar-lbl hp">HP</span>
              <div className="camp-bar-track">
                <div
                  className="camp-bar-fill hp"
                  style={{ width: `${Math.max(0, (playerHp / playerMaxHp) * 100)}%` }}
                />
              </div>
              <span className="camp-bar-val">{Math.ceil(playerHp)}</span>
            </div>
            <div className="camp-bar-row">
              <span className="camp-bar-lbl pos">POS</span>
              <div className="camp-bar-track">
                <div
                  className="camp-bar-fill pos"
                  style={{ width: `${Math.min(100, (playerPosture / playerMaxPosture) * 100)}%` }}
                />
              </div>
              <span className="camp-bar-val">{Math.round((playerPosture / playerMaxPosture) * 100)}%</span>
            </div>
          </div>
        </>
      )}

      {/* MID-MISSION / END CHOICE MODAL */}
      {phase === 'choice' && pendingChoice && (
        <div className="campaign-modal-backdrop">
          <div className="campaign-choice-modal">
            <div className="campaign-intro-speaker">{pendingChoice.speaker}</div>
            <p className="campaign-choice-text">“{pendingChoice.text}”</p>
            <div className="campaign-choice-options">
              {pendingChoice.options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="campaign-choice-btn"
                  onClick={() => resolveChoice(opt.id)}
                >
                  <span className="choice-btn-label">{opt.label}</span>
                  <span className="choice-btn-sub">{opt.subtext}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MISSION OUTRO / RESULT SCREEN */}
      {phase === 'outro' && lastResult && (
        <div className="campaign-modal-backdrop">
          <div className="campaign-outro-modal">
            <div className={`outro-status ${lastResult.victory ? 'win' : 'lose'}`}>
              {lastResult.victory ? 'MISSION COMPLETE' : 'DEFEATED'}
            </div>
            <h2 className="outro-title">
              {mission.code} · {mission.title}
            </h2>

            <div className="outro-stars">
              {[1, 2, 3].map((idx) => (
                <span key={idx} className={idx <= lastResult.stars ? 'star-on' : 'star-off'}>
                  ★
                </span>
              ))}
            </div>

            <div className="outro-goals">
              <div className={lastResult.victory ? 'goal-ok' : 'goal-no'}>
                {lastResult.victory ? '✓' : '✕'} Complete Objective (1★)
              </div>
              <div className={lastResult.bonus1Met ? 'goal-ok' : 'goal-no'}>
                {lastResult.bonus1Met ? '✓' : '✕'} {mission.bonusGoals[0].text} (+1★)
              </div>
              <div className={lastResult.bonus2Met ? 'goal-ok' : 'goal-no'}>
                {lastResult.bonus2Met ? '✓' : '✕'} {mission.bonusGoals[1].text} (+1★)
              </div>
            </div>

            <p className="outro-quote">
              {lastResult.victory && fighterReaction?.outro ? fighterReaction.outro : lastResult.outroLine}
            </p>
            <div className="outro-reward">{lastResult.rewardSummary}</div>

            <div className="outro-actions">
              {lastResult.victory && nextMission?.playable && (
                <button
                  type="button"
                  className="title-primary-btn battle-hero-btn"
                  onClick={() => startMission(nextMission.id)}
                >
                  Next: {nextMission.code} {nextMission.title}
                </button>
              )}
              <button
                type="button"
                className="ink-text-btn active"
                onClick={() => startMission(mission.id)}
              >
                Replay
              </button>
              <button type="button" className="ink-text-btn" onClick={openMap}>
                Valley Map
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
