import { useEffect, useRef, useState } from 'react';
import { useBrStore } from './brStore';
import { BR_CHARACTERS, getCharacterDef, isCharacterUnlocked } from './characters';
import { selectDragState, selectLayout } from './CharacterSelectStage';

const STAT_ROWS: Array<{ key: 'health' | 'speed' | 'power' | 'defence' | 'stealth'; label: string }> = [
  { key: 'health', label: 'Health' },
  { key: 'speed', label: 'Speed' },
  { key: 'power', label: 'Power' },
  { key: 'defence', label: 'Defence' },
  { key: 'stealth', label: 'Stealth' },
];

export function CharacterSelectOverlay() {
  const phase = useBrStore((s) => s.phase);
  const profile = useBrStore((s) => s.profile);
  const previewId = useBrStore((s) => s.previewCharacterId);
  const previewClip = useBrStore((s) => s.previewSkillClip);
  const setPreviewCharacter = useBrStore((s) => s.setPreviewCharacter);
  const setPreviewSkillClip = useBrStore((s) => s.setPreviewSkillClip);
  const confirmCharacterToLobby = useBrStore((s) => s.confirmCharacterToLobby);
  const closeBrToTitle = useBrStore((s) => s.closeBrToTitle);

  const [activeSkillIdx, setActiveSkillIdx] = useState<number | null>(null);
  const [showPassive, setShowPassive] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Report header/panel heights so the 3D camera frames the whole fighter between them.
  useEffect(() => {
    if (phase !== 'select') return;
    const measure = () => {
      selectLayout.top = (topRef.current?.getBoundingClientRect().bottom ?? 0) + 6;
      selectLayout.bottom = (panelRef.current?.offsetHeight ?? 0) + 18;
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (topRef.current) ro.observe(topRef.current);
    if (panelRef.current) ro.observe(panelRef.current);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [phase]);

  if (phase !== 'select') return null;

  const charDef = getCharacterDef(previewId);
  const unlocked = isCharacterUnlocked(charDef, profile);
  const activeSkill = activeSkillIdx !== null ? charDef.skills[activeSkillIdx] : null;

  const unlockProgressText = (() => {
    if (!charDef.modelReady) return 'Coming next · 10 total kills';
    if (charDef.unlockRule.type === 'matches') {
      return `${charDef.unlockRule.hint} (${profile.matchesPlayed}/${charDef.unlockRule.target})`;
    }
    if (charDef.unlockRule.type === 'kills') {
      return `${charDef.unlockRule.hint} (${profile.totalKills}/${charDef.unlockRule.target})`;
    }
    return charDef.unlockRule.hint;
  })();

  return (
    <div className="char-select-root">
      {/* Transparent drag surface behind UI panels so player can spin the 3D fighter */}
      <div
        className="char-select-drag-zone"
        onPointerDown={(e) => {
          selectDragState.dragging = true;
          selectDragState.lastX = e.clientX;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }}
        onPointerMove={(e) => {
          if (!selectDragState.dragging) return;
          const dx = e.clientX - selectDragState.lastX;
          selectDragState.lastX = e.clientX;
          selectDragState.rotY += dx * 0.012;
          selectDragState.velocity = dx * 0.08;
        }}
        onPointerUp={() => {
          selectDragState.dragging = false;
        }}
        onPointerCancel={() => {
          selectDragState.dragging = false;
        }}
      />

      {/* Top header: Back button + Character Name, Title & Tip */}
      <div className="char-select-top" ref={topRef}>
        <button type="button" className="char-back-btn" onClick={closeBrToTitle}>
          ← Back
        </button>
        <div className="char-header-info">
          <div className="char-kicker" style={{ color: charDef.accentColor }}>
            {charDef.title.toUpperCase()}
          </div>
          <h1 className="char-name">{charDef.name}</h1>
          <p className="char-tip">{charDef.tip}</p>
        </div>
        <div className="char-drag-hint">DRAG TO ROTATE</div>
      </div>

      {/* Right / Bottom Details Panel */}
      <div className="char-details-panel" ref={panelRef}>
        {(activeSkill || showPassive) && (
          <div className="char-float-desc">
            {activeSkill ? (
              <>
                <strong>{activeSkill.name}:</strong> {activeSkill.description}
              </>
            ) : (
              <>
                <strong>{charDef.passiveName}:</strong> {charDef.passiveDesc}
              </>
            )}
          </div>
        )}
        {/* Stat Bars (1-10 animated fill) */}
        <div className="char-stats-grid">
          {STAT_ROWS.map((row) => {
            const val = charDef.stats[row.key];
            return (
              <div key={row.key} className="char-stat-row">
                <span className="char-stat-label">{row.label}</span>
                <div className="char-stat-track">
                  <div
                    className="char-stat-fill"
                    style={{
                      width: `${val * 10}%`,
                      background: `linear-gradient(90deg, ${charDef.accentColor}, #ece6d8)`,
                    }}
                  />
                </div>
                <span className="char-stat-val">{val}</span>
              </div>
            );
          })}
        </div>

        {/* Passive badge (tap to read) */}
        <div className="char-passive-line">
          <button
            type="button"
            className={`char-passive-tag ${showPassive ? 'on' : ''}`}
            onClick={() => {
              setShowPassive((v) => !v);
              setActiveSkillIdx(null);
              setPreviewSkillClip(null);
            }}
          >
            PASSIVE · {charDef.passiveName.toUpperCase()} ⓘ
          </button>
        </div>

        {/* 3 Skills Row (tap to preview animation & read description) */}
        <div className="char-skills-row">
          {charDef.skills.map((sk, idx) => {
            const selected = activeSkillIdx === idx && previewClip === sk.previewClip;
            return (
              <button
                key={sk.id}
                type="button"
                className={`char-skill-chip ${selected ? 'active' : ''} ${sk.isUltimate ? 'ult' : ''}`}
                onClick={() => {
                  setShowPassive(false);
                  if (selected) {
                    setActiveSkillIdx(null);
                    setPreviewSkillClip(null);
                  } else {
                    setActiveSkillIdx(idx);
                    setPreviewSkillClip(sk.previewClip);
                  }
                }}
              >
                <span className="char-skill-kind">{sk.isUltimate ? 'ULT' : `S${idx + 1}`}</span>
                <span className="char-skill-name">{sk.name}</span>
              </button>
            );
          })}
        </div>
        {/* 5-Tile Portrait Carousel */}
        <div className="char-carousel" role="listbox" aria-label="Playable Fighters">
          {BR_CHARACTERS.map((c) => {
            const isUnl = isCharacterUnlocked(c, profile);
            const isActive = c.id === previewId;
            return (
              <button
                key={c.id}
                type="button"
                role="option"
                aria-selected={isActive}
                className={`char-tile ${isActive ? 'active' : ''} ${!isUnl ? 'locked' : ''}`}
                style={isActive ? { borderColor: c.accentColor } : undefined}
                onClick={() => {
                  setActiveSkillIdx(null);
                  setShowPassive(false);
                  setPreviewCharacter(c.id);
                }}
              >
                <img src={c.portraitUrl} alt={c.name} className="char-tile-img" loading="eager" />
                {!isUnl && <span className="char-tile-lock">🔒</span>}
                <span className="char-tile-name">{c.name}</span>
              </button>
            );
          })}
        </div>

        {/* Primary CTA: Select or Locked */}
        <div className="char-cta-row">
          {unlocked ? (
            <button
              type="button"
              className="br-start-btn char-select-cta"
              onClick={() => confirmCharacterToLobby(charDef.id)}
            >
              Select {charDef.name}
            </button>
          ) : (
            <button type="button" className="char-locked-cta" disabled>
              Locked · {unlockProgressText}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
