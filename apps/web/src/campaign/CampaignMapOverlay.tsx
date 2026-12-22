import { useState } from 'react';
import { ALL_CHAPTERS, getCampaignMission, getChapterData, useCampaignStore } from './campaignStore';
import { BR_CHARACTERS, getCharacterDef, type CharacterId } from '../br/characters';
import { useGameStore } from '../store';
import { ALLOW_DEBUG_MODE, CHAPTER_2_LOCKED } from '../config/release';

const MAP_ZONES: Array<{ id: string; label: string; x: number; y: number; chapter: number }> = [
  { id: 'highpass', label: 'High Pass', x: 48, y: 14, chapter: 2 },
  { id: 'waterfall', label: 'Waterfall Cliffs', x: 20, y: 28, chapter: 2 },
  { id: 'mill', label: 'Mill Ruins', x: 84, y: 34, chapter: 2 },
  { id: 'bridge', label: 'The Bridge', x: 64, y: 60, chapter: 1 },
  { id: 'village', label: 'Village', x: 50, y: 52, chapter: 1 },
  { id: 'bamboo', label: 'Bamboo Grove', x: 24, y: 66, chapter: 1 },
  { id: 'spring', label: 'Spring Path', x: 50, y: 78, chapter: 1 },
];

const OBJECTIVE_LABELS: Record<string, string> = {
  defend: 'Defend',
  collect: 'Collect',
  stealth: 'Stealth',
  boss: 'Boss Duel',
  timed_climb: 'Timed Climb',
  escort: 'Escort',
};

function getCampaignUnlockHint(id: CharacterId): string {
  if (id === 'pengu') return 'Finish M3: The Quiet Grove to unlock';
  if (id === 'popcat') return 'Finish M8: The Iron Abbot (Chapter 2) to unlock';
  return 'Unlocked';
}

export function CampaignMapOverlay() {
  const phase = useCampaignStore((s) => s.phase);
  const save = useCampaignStore((s) => s.save);
  const selectedChapter = useCampaignStore((s) => s.selectedChapter);
  const setSelectedChapter = useCampaignStore((s) => s.setSelectedChapter);
  const selectedId = useCampaignStore((s) => s.selectedMapMissionId);
  const selectMapMission = useCampaignStore((s) => s.selectMapMission);
  const setSelectedFighter = useCampaignStore((s) => s.setSelectedFighter);
  const isFighterUnlockedInCampaign = useCampaignStore((s) => s.isFighterUnlockedInCampaign);
  const startMission = useCampaignStore((s) => s.startMission);
  const closeCampaign = useCampaignStore((s) => s.closeCampaign);
  const isMissionUnlocked = useCampaignStore((s) => s.isMissionUnlocked);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [chapterSheetOpen, setChapterSheetOpen] = useState(false);
  const [pickerId, setPickerId] = useState<CharacterId>(save.selectedFighterId);
  const [ch2LockMsg, setCh2LockMsg] = useState(false);
  const showDebug = useGameStore((s) => s.showDebug);
  const ch2Unlocked = !CHAPTER_2_LOCKED && ((ALLOW_DEBUG_MODE && showDebug) || Boolean(save.completedMissions['m4']));

  if (phase !== 'map') return null;

  const trySelectChapter = (chNum: number) => {
    if (chNum === 2 && !ch2Unlocked) {
      setCh2LockMsg(true);
      return;
    }
    setCh2LockMsg(false);
    setSelectedChapter(chNum);
    setChapterSheetOpen(false);
  };

  const chapterData = getChapterData(selectedChapter);
  const selectedMission = getCampaignMission(selectedId);
  const totalStars = chapterData.missions.reduce(
    (sum, m) => sum + (save.completedMissions[m.id]?.stars ?? 0),
    0
  );
  const maxStars = chapterData.missions.length * 3;
  const activeFighter = getCharacterDef(save.selectedFighterId);
  const pickerFighter = getCharacterDef(pickerId);
  const pickerUnlocked = isFighterUnlockedInCampaign(pickerId);

  const selectedUnlocked = selectedMission ? isMissionUnlocked(selectedMission) : false;
  const selectedCompleted = selectedMission ? save.completedMissions[selectedMission.id] : undefined;

  return (
    <div className="campaign-map-screen">
      {/* Compact Header (<= 130px total height on 390x844 phone) */}
      <div className="camp-hdr-wrap">
        <header className="camp-top-bar">
          <button
            type="button"
            className="camp-back-arrow"
            onClick={closeCampaign}
            aria-label="Back to Title"
          >
            ←
          </button>
          <div className="camp-chapter-switcher">
            <button
              type="button"
              className="camp-ch-nav-btn"
              disabled={selectedChapter <= 1}
              onClick={() => trySelectChapter(selectedChapter - 1)}
              aria-label="Previous Chapter"
            >
              ‹
            </button>
            <button
              type="button"
              className="camp-ch-picker-btn"
              onClick={() => setChapterSheetOpen(true)}
              aria-label="Open Chapter Select"
            >
              <span className="camp-ch-small">
                CHAPTER {selectedChapter === 1 ? 'I' : 'II'} ▾
              </span>
              <span className="camp-ch-main">
                {selectedChapter === 1 ? 'SOLD' : 'THE RUG PULLS'}
              </span>
            </button>
            <button
              type="button"
              className={`camp-ch-nav-btn ${selectedChapter === 1 && !ch2Unlocked ? 'locked' : ''}`}
              disabled={selectedChapter >= ALL_CHAPTERS.length}
              onClick={() => trySelectChapter(selectedChapter + 1)}
              aria-label="Next Chapter"
            >
              {selectedChapter === 1 && !ch2Unlocked ? '🔒' : '›'}
            </button>
          </div>
          <div className="camp-star-chip" title="Chapter Stars">
            <span className="star-gold">★</span> {totalStars}/{maxStars}
          </div>
        </header>
        {ch2LockMsg && !ch2Unlocked && (
          <div className="camp-ch-lock-toast">
            {CHAPTER_2_LOCKED
              ? 'Chapter II: The Rug Pulls — Coming Soon'
              : 'Finish M4: Lady Mint to unlock Chapter II'}
          </div>
        )}

        {/* Single compact row: Fighter Card (left) + 4 Icon/Number Flag Chips (right) */}
        <div className="camp-sub-row">
          <button
            type="button"
            className="camp-fighter-card-btn"
            onClick={() => {
              setPickerId(save.selectedFighterId);
              setSheetOpen(true);
            }}
            aria-label={`Change fighter (${activeFighter.name})`}
          >
            <img
              src={activeFighter.portraitUrl}
              alt={activeFighter.name}
              className="camp-fighter-thumb"
            />
            <div className="camp-fighter-meta">
              <span className="camp-fighter-name">{activeFighter.name}</span>
              <span className="camp-fighter-change">Change ▾</span>
            </div>
          </button>

          <div className="camp-flags-grid" aria-label="Moral Flags">
            <span className="camp-flag-mini" title="Trust">
              <span className="flag-ico">☥</span>
              <span>{save.flags.trust}</span>
            </span>
            <span className="camp-flag-mini" title="Greed">
              <span className="flag-ico">◈</span>
              <span>{save.flags.greed}</span>
            </span>
            <span className="camp-flag-mini" title="Mercy">
              <span className="flag-ico">✦</span>
              <span>{save.flags.mercy}</span>
            </span>
            <span className="camp-flag-mini" title="Honor">
              <span className="flag-ico">⚔</span>
              <span>{save.flags.honor}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Main Layout: Dark Ink Valley Map + Tagline + Mission Detail Card */}
      <div className="campaign-map-body">
        <div className="camp-map-col">
          <div className="valley-ink-map" role="region" aria-label="Valley Campaign Map">
            <svg viewBox="0 0 100 100" className="valley-map-svg" preserveAspectRatio="xMidYMid meet">
              <defs>
                <radialGradient id="inkMapBg" cx="50%" cy="55%" r="60%">
                  <stop offset="0%" stopColor="#1b1c1f" />
                  <stop offset="70%" stopColor="#111216" />
                  <stop offset="100%" stopColor="#090a0d" />
                </radialGradient>
                <radialGradient id="fogBlob" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(18,20,25,0.92)" />
                  <stop offset="65%" stopColor="rgba(14,16,20,0.68)" />
                  <stop offset="100%" stopColor="rgba(10,12,16,0)" />
                </radialGradient>
              </defs>

              <rect x="0" y="0" width="100" height="100" fill="url(#inkMapBg)" />
              <ellipse cx="50" cy="54" rx="44" ry="42" fill="none" stroke="rgba(201,164,92,0.12)" strokeWidth="0.4" />
              <ellipse cx="50" cy="54" rx="34" ry="31" fill="none" stroke="rgba(201,164,92,0.10)" strokeWidth="0.35" strokeDasharray="1.5 1.5" />

              <path
                d="M 62 6 Q 66 28 63 50 Q 61 72 52 88"
                fill="none"
                stroke="rgba(52, 138, 146, 0.38)"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <circle cx="50" cy="80" r="5.5" fill="rgba(42, 168, 160, 0.28)" stroke="rgba(120,214,206,0.38)" strokeWidth="0.4" />

              <path
                d={
                  selectedChapter === 1
                    ? 'M 50 52 L 50 78 L 24 66 L 70 48'
                    : 'M 20 28 L 84 34 L 64 60 L 48 14'
                }
                fill="none"
                stroke="rgba(201, 164, 92, 0.48)"
                strokeWidth="0.75"
                strokeDasharray="1.8 1.6"
              />

              {selectedChapter === 1 && (
                <>
                  <circle cx="50" cy="14" r="18" fill="url(#fogBlob)" />
                  <circle cx="22" cy="26" r="16" fill="url(#fogBlob)" />
                  <circle cx="84" cy="46" r="15" fill="url(#fogBlob)" />
                </>
              )}

              {MAP_ZONES.map((z) => {
                const isCur = z.chapter === selectedChapter || (selectedChapter === 2 && z.id === 'bridge');
                return (
                  <text
                    key={z.id}
                    x={z.x}
                    y={z.y + (isCur ? 7.2 : 0)}
                    textAnchor="middle"
                    fill={isCur ? 'rgba(224, 212, 188, 0.78)' : 'rgba(140, 144, 152, 0.38)'}
                    fontSize={isCur ? '2.7' : '2.4'}
                    letterSpacing="0.3"
                  >
                    {z.label}
                  </text>
                );
              })}

              {chapterData.missions.map((m) => {
                const unlocked = isMissionUnlocked(m) && m.playable;
                if (unlocked) return null;
                return (
                  <circle
                    key={`fog-${m.id}`}
                    cx={m.mapPos.x}
                    cy={m.mapPos.y}
                    r="11.5"
                    fill="url(#fogBlob)"
                  />
                );
              })}
            </svg>

            {chapterData.missions.map((m) => {
              const unlocked = isMissionUnlocked(m);
              const comp = save.completedMissions[m.id];
              const stars = comp?.stars ?? 0;
              const isSelected = selectedId === m.id;
              const isLocked = !unlocked || !m.playable;

              return (
                <button
                  key={m.id}
                  type="button"
                  className={`map-mission-node ${isSelected ? 'selected' : ''} ${isLocked ? 'locked' : 'unlocked'} ${comp ? 'completed' : ''}`}
                  style={{ left: `${m.mapPos.x}%`, top: `${m.mapPos.y}%` }}
                  onClick={() => selectMapMission(m.id)}
                  aria-label={`${m.code} ${m.title}`}
                >
                  <span className="node-code">{isLocked ? '·' : m.code}</span>
                  {!isLocked && (
                    <span className="node-stars">
                      {[1, 2, 3].map((idx) => (
                        <span key={idx} className={idx <= stars ? 'star-on' : 'star-off'}>
                          ★
                        </span>
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {/* One-line italic tagline moved below the map */}
          <p className="camp-map-tagline">{chapterData.subtitle}</p>
        </div>

        {/* Mission Detail Card */}
        {selectedMission && (
          <aside className="campaign-mission-card">
            <div className="mission-card-top">
              <span className="mission-code-badge">{selectedMission.code}</span>
              <span className="mission-zone-tag">{selectedMission.zoneLabel}</span>
              <span className="mission-type-tag">
                {OBJECTIVE_LABELS[selectedMission.objectiveType] ?? selectedMission.objectiveType}
              </span>
            </div>

            <h2 className="mission-card-title">{selectedMission.title}</h2>
            <p className="mission-card-story">{selectedMission.storyOneLiner}</p>

            <div className="mission-card-block">
              <div className="mission-block-lbl">OBJECTIVE</div>
              <div className="mission-block-val">{selectedMission.objectiveLabel}</div>
            </div>

            <div className="mission-card-block">
              <div className="mission-block-lbl">BONUS GOALS (2★ & 3★)</div>
              <ul className="mission-bonus-list">
                {selectedMission.bonusGoals.map((g) => (
                  <li key={g.id}>★ {g.text}</li>
                ))}
              </ul>
            </div>

            <div className="mission-card-reward">
              Reward: <strong>{selectedMission.rewards.summary}</strong>
            </div>

            {selectedCompleted && (
              <div className="mission-best-row">
                Best: {'★'.repeat(selectedCompleted.stars)}
                {'☆'.repeat(3 - selectedCompleted.stars)} · {Math.round(selectedCompleted.bestTimeSec)}s
              </div>
            )}

            {!selectedMission.playable ? (
              <div className="mission-locked-note">Shrouded in fog — coming soon.</div>
            ) : !selectedUnlocked ? (
              <div className="mission-locked-note">Complete the previous mission to lift the fog.</div>
            ) : (
              <button
                type="button"
                className="title-primary-btn battle-hero-btn campaign-start-btn"
                onClick={() => startMission(selectedMission.id)}
              >
                <img
                  src={activeFighter.portraitUrl}
                  alt=""
                  className="start-btn-portrait"
                />
                <span>
                  {selectedCompleted
                    ? `Replay as ${activeFighter.name}`
                    : `Start as ${activeFighter.name}`}
                </span>
              </button>
            )}
          </aside>
        )}
      </div>

      {/* CHAPTER SELECTION BOTTOM SHEET */}
      {chapterSheetOpen && (
        <div className="camp-sheet-backdrop" onClick={() => setChapterSheetOpen(false)}>
          <div className="camp-fighter-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="camp-sheet-handle" />
            <div className="camp-sheet-head">
              <span className="camp-sheet-title">SELECT CHAPTER</span>
              <button
                type="button"
                className="camp-sheet-close"
                onClick={() => setChapterSheetOpen(false)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <div className="camp-chapter-list">
              {ALL_CHAPTERS.map((ch) => {
                const isCh2LockedSoon = ch.chapter === 2 && CHAPTER_2_LOCKED;
                const unlocked = ch.chapter === 1 || ch2Unlocked;
                const active = selectedChapter === ch.chapter;
                const chStars = ch.missions.reduce(
                  (sum, m) => sum + (save.completedMissions[m.id]?.stars ?? 0),
                  0
                );
                const chMax = ch.missions.length * 3;
                return (
                  <button
                    key={ch.chapter}
                    type="button"
                    className={`camp-chapter-card ${active ? 'active' : ''} ${!unlocked ? 'locked' : ''} ${isCh2LockedSoon ? 'coming-soon' : ''}`}
                    onClick={() => trySelectChapter(ch.chapter)}
                  >
                    <div className="camp-ch-card-top">
                      <span className="camp-ch-card-name">
                        {!unlocked ? '🔒 ' : ''}
                        {ch.name}
                      </span>
                      {isCh2LockedSoon ? (
                        <span className="camp-ch-soon-tag">COMING SOON</span>
                      ) : (
                        <span className="camp-ch-card-stars">
                          <span className="star-gold">★</span> {chStars}/{chMax}
                        </span>
                      )}
                    </div>
                    <div className="camp-ch-card-sub">
                      {unlocked
                        ? ch.subtitle
                        : isCh2LockedSoon
                          ? 'Coming soon — four new missions across Waterfall Cliffs, Mill Ruins & High Pass.'
                          : 'Finish M4: Lady Mint to unlock Chapter II'}
                    </div>
                  </button>
                );
              })}

              <div className="camp-chapter-card coming-soon">
                <div className="camp-ch-card-top">
                  <span className="camp-ch-card-name">CHAPTER III: THE LEDGER</span>
                  <span className="camp-ch-soon-tag">COMING SOON</span>
                </div>
                <div className="camp-ch-card-sub">
                  Climb the High Pass to confront Rugo and rewrite the Valley’s debts.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FIGHTER SELECTION BOTTOM SHEET */}
      {sheetOpen && (
        <div className="camp-sheet-backdrop" onClick={() => setSheetOpen(false)}>
          <div className="camp-fighter-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="camp-sheet-handle" />
            <div className="camp-sheet-head">
              <span className="camp-sheet-title">SELECT FIGHTER</span>
              <button
                type="button"
                className="camp-sheet-close"
                onClick={() => setSheetOpen(false)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            {/* Horizontal Fighter Carousel */}
            <div className="camp-carousel">
              {BR_CHARACTERS.map((ch) => {
                const unlocked = isFighterUnlockedInCampaign(ch.id);
                const active = pickerId === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    className={`camp-car-tile ${active ? 'active' : ''} ${!unlocked ? 'locked' : ''}`}
                    onClick={() => setPickerId(ch.id)}
                  >
                    <div className="camp-car-img-wrap">
                      <img src={ch.portraitUrl} alt={ch.name} className="camp-car-img" />
                      {!unlocked && <span className="camp-car-lock">🔒</span>}
                    </div>
                    <span className="camp-car-name">{ch.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Focused Fighter Details & 5 Stat Bars */}
            <div className="camp-picker-detail">
              <div className="camp-picker-info">
                <div className="camp-picker-name">{pickerFighter.name}</div>
                <div className="camp-picker-title">{pickerFighter.title}</div>
              </div>
              <div className="camp-stat-grid">
                {(
                  [
                    ['HP', pickerFighter.stats.health],
                    ['SPD', pickerFighter.stats.speed],
                    ['PWR', pickerFighter.stats.power],
                    ['DEF', pickerFighter.stats.defence],
                    ['STL', pickerFighter.stats.stealth],
                  ] as const
                ).map(([lbl, val]) => (
                  <div key={lbl} className="camp-stat-row">
                    <span className="camp-stat-lbl">{lbl}</span>
                    <div className="camp-stat-track">
                      <div className="camp-stat-fill" style={{ width: `${val * 10}%` }} />
                    </div>
                    <span className="camp-stat-num">{val}</span>
                  </div>
                ))}
              </div>
            </div>

            {pickerUnlocked ? (
              <button
                type="button"
                className="title-primary-btn battle-hero-btn camp-sheet-confirm"
                onClick={() => {
                  setSelectedFighter(pickerId);
                  setSheetOpen(false);
                }}
              >
                Select {pickerFighter.name}
              </button>
            ) : (
              <div className="camp-sheet-lock-hint">
                🔒 {getCampaignUnlockHint(pickerId)}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
