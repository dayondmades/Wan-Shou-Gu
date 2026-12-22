import { create } from 'zustand';
import ch1Raw from './ch1.json';
import ch2Raw from './ch2.json';
import type {
  CampaignChapterData,
  CampaignChoice,
  CampaignFlagKey,
  CampaignLine,
  CampaignMissionDef,
} from './types';
import { audioManager } from '../audio/AudioManager';
import { getCharacterDef, type CharacterId } from '../br/characters';
import { ALLOW_DEBUG_MODE, CHAPTER_2_LOCKED, SAVE_SCHEMA_VERSION } from '../config/release';
import { trackEvent } from '../analytics/analytics';

const STORAGE_KEY = 'wan_shou_gu_campaign_v1';

export const CH1_DATA = ch1Raw as unknown as CampaignChapterData;
export const CH2_DATA = ch2Raw as unknown as CampaignChapterData;
export const ALL_CHAPTERS: CampaignChapterData[] = [CH1_DATA, CH2_DATA];

export function getChapterData(chapter: number): CampaignChapterData {
  return ALL_CHAPTERS.find((c) => c.chapter === chapter) ?? CH1_DATA;
}

export function getCampaignMission(id: string | null): CampaignMissionDef | null {
  if (!id) return null;
  for (const ch of ALL_CHAPTERS) {
    const found = ch.missions.find((m) => m.id === id);
    if (found) return found;
  }
  return null;
}

export type CampaignPhase = 'none' | 'map' | 'intro' | 'playing' | 'cinematic' | 'choice' | 'outro';

export interface CampaignEnemySummary {
  id: string;
  name: string;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  isBoss?: boolean;
  isCrane?: boolean;
  alerted?: boolean;
  alertCooldown?: number;
}

export interface CampaignCinematicState {
  kind: 'pepe_shrine' | 'lady_mint';
  lines: CampaignLine[];
  index: number;
  focusX: number;
  focusY: number;
  focusZ: number;
  focusYaw: number;
  startedAt: number;
}

export interface CampaignSaveData {
  completedMissions: Record<string, { stars: number; bestTimeSec: number }>;
  flags: Record<CampaignFlagKey, number>;
  unlockedFighters: string[];
  selectedFighterId: CharacterId;
  titles: string[];
}

export interface CampaignMissionResult {
  victory: boolean;
  stars: number;
  bonus1Met: boolean;
  bonus2Met: boolean;
  timeSec: number;
  damageTaken: number;
  outroLine: string;
  rewardSummary: string;
}

function getDefaultCampaignSave(): CampaignSaveData {
  return {
    completedMissions: {},
    flags: { mercy: 0, trust: 0, greed: 0, honor: 0 },
    unlockedFighters: ['ronin', 'pepe', 'bonk'],
    selectedFighterId: 'ronin',
    titles: [],
  };
}

function loadSave(): CampaignSaveData {
  const fallback = getDefaultCampaignSave();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<CampaignSaveData> & { schemaVersion?: number };
    // Safe reset if save schema version changed (preserves v1 saves that predate the field)
    if (typeof parsed.schemaVersion === 'number' && parsed.schemaVersion !== SAVE_SCHEMA_VERSION) {
      localStorage.removeItem(STORAGE_KEY);
      return fallback;
    }
    const unlocked = Array.from(
      new Set(['ronin', 'pepe', 'bonk', ...(parsed.unlockedFighters ?? [])])
    );
    const sel = (parsed.selectedFighterId ?? 'ronin') as CharacterId;
    return {
      completedMissions: parsed.completedMissions ?? {},
      flags: {
        mercy: parsed.flags?.mercy ?? 0,
        trust: parsed.flags?.trust ?? 0,
        greed: parsed.flags?.greed ?? 0,
        honor: parsed.flags?.honor ?? 0,
      },
      unlockedFighters: unlocked,
      selectedFighterId: unlocked.includes(sel) ? sel : 'ronin',
      titles: parsed.titles ?? [],
    };
  } catch {
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
    return fallback;
  }
}

function persistSave(save: CampaignSaveData): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, ...save })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export interface CampaignState {
  phase: CampaignPhase;
  save: CampaignSaveData;
  selectedChapter: number;
  selectedMapMissionId: string | null;
  activeMissionId: string | null;

  // Live mission state
  introIndex: number;
  sectionIndex: number;
  activeCheckpoint: { x: number; z: number; yaw: number };
  teleportRequest: { nonce: number; x: number; z: number; yaw: number };
  spawnGraceTimer: number;
  elapsedSec: number;
  damageTaken: number;
  defeatedCount: number;
  playerHp: number;
  playerMaxHp: number;
  playerPosture: number;
  playerMaxPosture: number;
  playerStaggerTimer: number;
  blocking: boolean;
  parryWindowTimer: number;
  isSwimming: boolean;

  // Fighter active skills (S1, S2, ULT) in Campaign
  skill1Cd: number;
  skill2Cd: number;
  ultCharge: number;
  damageBuffTimer: number;
  stoneStanceTimer: number;
  speedBuffTimer: number;
  lastSkillEvent: { nonce: number; skillId: string; x: number; y: number; z: number; yaw: number };

  collectiblesFound: string[];
  loreStoneFound: boolean;
  tutorialSteps: { moved: boolean; struck: boolean; dodged: boolean };
  groveAlerted: boolean;
  alertedCraneCount: number;
  hiddenInBamboo: boolean;
  roostCleared: boolean;
  bossPhase: 1 | 2;
  bossBuyoutAccepted: boolean;
  twistTriggered: boolean;
  activeBanner: { speaker: string; text: string; until: number } | null;
  cinematic: CampaignCinematicState | null;
  pendingChoice: CampaignChoice | null;
  chosenOutroOverride: string | null;
  enemySummaries: CampaignEnemySummary[];
  lastResult: CampaignMissionResult | null;

  // Actions
  openMap: () => void;
  closeCampaign: () => void;
  setSelectedChapter: (chapter: number) => void;
  resetProgress: () => void;
  selectMapMission: (id: string | null) => void;
  setSelectedFighter: (id: CharacterId) => void;
  isFighterUnlockedInCampaign: (id: CharacterId) => boolean;
  triggerCampaignSkill: (slot: 1 | 2 | 3, px: number, py: number, pz: number, yaw: number) => void;
  startMission: (id: string) => void;
  advanceIntro: () => void;
  skipIntro: () => void;

  setSectionIndex: (idx: number, checkpoint?: { x: number; z: number; yaw: number }, title?: string) => void;
  teleportPlayerTo: (x: number, z: number, yaw: number, sectionIdx?: number) => void;
  setPlayerBlocking: (blocking: boolean) => void;
  setPlayerSwimming: (swimming: boolean) => void;
  setStealthStatus: (alertedCount: number, hiddenInBamboo: boolean) => void;
  setRoostCleared: () => void;
  collectLoreStone: (label: string, text: string) => void;
  startCinematic: (cin: Omit<CampaignCinematicState, 'index' | 'startedAt'>) => void;
  advanceCinematic: () => void;
  skipCinematic: () => void;

  tickMission: (dt: number) => void;
  damagePlayer: (amount: number, postureDmg?: number) => void;
  markTutorialStep: (step: 'moved' | 'struck' | 'dodged') => void;
  collectItem: (id: string, secretLine: string) => void;
  recordEnemyDefeated: () => void;
  triggerTwist: (speaker: string, text: string) => void;
  showBanner: (speaker: string, text: string, durationMs?: number) => void;
  openChoice: (choice: CampaignChoice) => void;
  resolveChoice: (optionId: string) => void;
  syncEnemies: (summaries: CampaignEnemySummary[]) => void;
  completeMission: (victory: boolean, customOutro?: string) => void;
  isMissionUnlocked: (mission: CampaignMissionDef) => boolean;
}

const initialSave = loadSave();

export const useCampaignStore = create<CampaignState>((set, get) => ({
  phase: 'none',
  save: initialSave,
  selectedChapter: 1,
  selectedMapMissionId: 'm1',
  activeMissionId: null,

  introIndex: 0,
  sectionIndex: 0,
  activeCheckpoint: { x: 0, z: 0, yaw: 0 },
  teleportRequest: { nonce: 0, x: 0, z: 0, yaw: 0 },
  spawnGraceTimer: 3.5,
  elapsedSec: 0,
  damageTaken: 0,
  defeatedCount: 0,
  playerHp: 110,
  playerMaxHp: 110,
  playerPosture: 0,
  playerMaxPosture: 100,
  playerStaggerTimer: 0,
  blocking: false,
  parryWindowTimer: 0,
  isSwimming: false,

  skill1Cd: 0,
  skill2Cd: 0,
  ultCharge: 35,
  damageBuffTimer: 0,
  stoneStanceTimer: 0,
  speedBuffTimer: 0,
  lastSkillEvent: { nonce: 0, skillId: '', x: 0, y: 0, z: 0, yaw: 0 },

  collectiblesFound: [],
  loreStoneFound: false,
  tutorialSteps: { moved: false, struck: false, dodged: false },
  groveAlerted: false,
  alertedCraneCount: 0,
  hiddenInBamboo: false,
  roostCleared: false,
  bossPhase: 1,
  bossBuyoutAccepted: false,
  twistTriggered: false,
  activeBanner: null,
  cinematic: null,
  pendingChoice: null,
  chosenOutroOverride: null,
  enemySummaries: [],
  lastResult: null,

  isMissionUnlocked: (mission) => {
    if (CHAPTER_2_LOCKED && mission.chapter >= 2) return false;
    if (!mission.requiresMissionId) return true;
    // Allow instant access under ?debug ONLY in dev builds
    if (ALLOW_DEBUG_MODE && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('debug')) {
      return true;
    }
    return Boolean(get().save.completedMissions[mission.requiresMissionId]);
  },

  setSelectedChapter: (chapter) => {
    if (CHAPTER_2_LOCKED && chapter >= 2) return;
    audioManager.playSfx('ui_click', 0.55);
    const chData = getChapterData(chapter);
    set({
      selectedChapter: chapter,
      selectedMapMissionId: chData.missions[0]?.id ?? 'm1',
    });
  },

  resetProgress: () => {
    const fresh = getDefaultCampaignSave();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    persistSave(fresh);
    set({
      save: fresh,
      selectedChapter: 1,
      selectedMapMissionId: 'm1',
      activeMissionId: null,
      phase: 'none',
      lastResult: null,
      pendingChoice: null,
      cinematic: null,
      activeBanner: null,
    });
  },

  openMap: () => {
    audioManager.unlock();
    audioManager.playSfx('ui_click', 0.7);
    void audioManager.setMusicState('title', 0.8);
    const s = get();
    const nextMission =
      CH1_DATA.missions.find(
        (m) => m.playable && s.isMissionUnlocked(m) && !s.save.completedMissions[m.id]
      ) ?? CH1_DATA.missions[0];
    set({
      phase: 'map',
      selectedMapMissionId: nextMission?.id ?? 'm1',
      activeMissionId: null,
      lastResult: null,
      pendingChoice: null,
      cinematic: null,
      activeBanner: null,
    });
  },

  closeCampaign: () => {
    audioManager.playSfx('ui_click', 0.6);
    void audioManager.setMusicState('title', 0.8);
    set({
      phase: 'none',
      activeMissionId: null,
      lastResult: null,
      pendingChoice: null,
      cinematic: null,
      activeBanner: null,
      blocking: false,
    });
  },

  selectMapMission: (id) => {
    audioManager.playSfx('ui_hover', 0.45, 0.02);
    set({ selectedMapMissionId: id });
  },

  isFighterUnlockedInCampaign: (id) => {
    return get().save.unlockedFighters.includes(id);
  },

  setSelectedFighter: (id) => {
    const s = get();
    if (!s.save.unlockedFighters.includes(id)) return;
    audioManager.playSfx('ui_click', 0.75);
    const nextSave: CampaignSaveData = { ...s.save, selectedFighterId: id };
    persistSave(nextSave);
    set({ save: nextSave });
  },

  triggerCampaignSkill: (slot, px, py, pz, yaw) => {
    const s = get();
    if (s.phase !== 'playing' || s.playerStaggerTimer > 0) return;
    const charDef = getCharacterDef(s.save.selectedFighterId);
    const skill = charDef.skills[slot - 1];
    if (!skill) return;
    if (slot === 1 && s.skill1Cd > 0) return;
    if (slot === 2 && s.skill2Cd > 0) return;
    if (slot === 3 && s.ultCharge < 100) return;

    const patch: Partial<CampaignState> = {
      lastSkillEvent: { nonce: s.lastSkillEvent.nonce + 1, skillId: skill.id, x: px, y: py, z: pz, yaw },
    };
    if (slot === 1) patch.skill1Cd = skill.cooldownSec;
    if (slot === 2) patch.skill2Cd = skill.cooldownSec;
    if (slot === 3) patch.ultCharge = 0;

    if (skill.id === 'lantern_smoke' || skill.id === 'swamp_step') {
      audioManager.playSfx('enemy_defeat_paper', 0.85);
      if (skill.id === 'swamp_step') patch.speedBuffTimer = 5.0;
    } else if (skill.id === 'paper_stars') {
      audioManager.playSfx('paper_throw', 0.9);
    } else if (skill.id === 'counter_parry') {
      audioManager.playSfx('focus_activate', 0.85);
      patch.blocking = true;
      patch.parryWindowTimer = 0.95;
    } else if (skill.id === 'battle_cry') {
      audioManager.playSfx('focus_activate', 0.95);
      patch.damageBuffTimer = 6.0;
    } else if (skill.id === 'stone_stance') {
      audioManager.playSfx('focus_activate', 0.85);
      patch.stoneStanceTimer = 4.0;
    } else if (skill.id === 'pounce') {
      audioManager.playSfx('jump', 0.9);
    } else if (skill.id === 'screech') {
      audioManager.playSfx('focus_activate', 0.95);
      patch.speedBuffTimer = 3.0;
    } else {
      audioManager.playSfx('staff_swing', 0.9, -0.08);
    }
    set(patch);
  },

  startMission: (id) => {
    const mission = getCampaignMission(id);
    if (!mission || !mission.playable) return;
    if (CHAPTER_2_LOCKED && mission.chapter >= 2) return;
    const charDef = getCharacterDef(get().save.selectedFighterId);
    trackEvent('campaign_mission_start', {
      mission_id: id,
      fighter: charDef.id,
    });
    const maxHp = Math.round(charDef.mods.maxHp);
    audioManager.unlock();
    audioManager.playSfx('ui_click', 0.85);
    void audioManager.setMusicState('none', 0.6);
    set({
      phase: 'intro',
      activeMissionId: id,
      introIndex: 0,
      sectionIndex: 0,
      activeCheckpoint: { ...mission.spawn },
      spawnGraceTimer: 3.5,
      elapsedSec: 0,
      damageTaken: 0,
      defeatedCount: 0,
      playerHp: maxHp,
      playerMaxHp: maxHp,
      playerPosture: 0,
      playerMaxPosture: 100,
      playerStaggerTimer: 0,
      blocking: false,
      parryWindowTimer: 0,
      isSwimming: false,
      skill1Cd: 0,
      skill2Cd: 0,
      ultCharge: 35,
      damageBuffTimer: 0,
      stoneStanceTimer: 0,
      speedBuffTimer: 0,
      collectiblesFound: [],
      loreStoneFound: false,
      tutorialSteps: { moved: false, struck: false, dodged: false },
      groveAlerted: false,
      alertedCraneCount: 0,
      hiddenInBamboo: false,
      roostCleared: false,
      bossPhase: 1,
      bossBuyoutAccepted: false,
      twistTriggered: false,
      activeBanner: null,
      cinematic: null,
      pendingChoice: null,
      chosenOutroOverride: null,
      enemySummaries: [],
      lastResult: null,
    });
  },

  advanceIntro: () => {
    const s = get();
    const mission = getCampaignMission(s.activeMissionId);
    if (!mission || s.phase !== 'intro') return;
    audioManager.playSfx('ui_click', 0.55);
    if (s.introIndex + 1 < mission.introLines.length) {
      set({ introIndex: s.introIndex + 1 });
    } else {
      audioManager.playSectionCue(0);
      set({ phase: 'playing' });
    }
  },

  skipIntro: () => {
    if (get().phase !== 'intro') return;
    audioManager.playSfx('ui_click', 0.55);
    audioManager.playSectionCue(0);
    set({ phase: 'playing' });
  },

  setSectionIndex: (idx, checkpoint, title) => {
    const s = get();
    if (idx <= s.sectionIndex) return;
    audioManager.playSectionCue(idx);
    set({
      sectionIndex: idx,
      activeCheckpoint: checkpoint ?? s.activeCheckpoint,
      activeBanner: title
        ? { speaker: 'CHECKPOINT', text: title, until: Date.now() + 3600 }
        : s.activeBanner,
    });
  },

  teleportPlayerTo: (x, z, yaw, sectionIdx) => {
    set((s) => ({
      sectionIndex: sectionIdx !== undefined ? Math.max(s.sectionIndex, sectionIdx) : s.sectionIndex,
      activeCheckpoint: { x, z, yaw },
      teleportRequest: { nonce: s.teleportRequest.nonce + 1, x, z, yaw },
      spawnGraceTimer: 3.5,
      playerHp: s.playerMaxHp,
      playerPosture: 0,
      playerStaggerTimer: 0,
    }));
  },

  setPlayerBlocking: (blocking) => {
    const s = get();
    if (s.phase !== 'playing') return;
    if (blocking && !s.blocking) {
      set({ blocking: true, parryWindowTimer: 0.24 });
    } else if (!blocking && s.blocking) {
      set({ blocking: false, parryWindowTimer: 0 });
    }
  },

  setPlayerSwimming: (isSwimming) => {
    if (get().isSwimming !== isSwimming) set({ isSwimming });
  },

  setStealthStatus: (alertedCraneCount, hiddenInBamboo) => {
    const s = get();
    const groveNow = s.groveAlerted || alertedCraneCount >= 3;
    if (groveNow && !s.groveAlerted) {
      audioManager.playSfx('telegraph_red', 0.9);
      set({
        alertedCraneCount,
        hiddenInBamboo,
        groveAlerted: true,
        activeBanner: {
          speaker: 'GROVE ALERTED',
          text: '3+ Night Cranes spotted you! Hide in tall bamboo or break sight for 20s.',
          until: Date.now() + 4500,
        },
      });
    } else if (
      alertedCraneCount !== s.alertedCraneCount ||
      hiddenInBamboo !== s.hiddenInBamboo
    ) {
      set({ alertedCraneCount, hiddenInBamboo });
    }
  },

  setRoostCleared: () => {
    if (get().roostCleared) return;
    audioManager.playSfx('quest_complete', 0.75);
    set({
      roostCleared: true,
      activeBanner: {
        speaker: 'CRANE ROOST CLEARED',
        text: 'The mist parts. Ascend the Stone Steps to Pepe’s Temple.',
        until: Date.now() + 4200,
      },
    });
  },

  collectLoreStone: (label, text) => {
    if (get().loreStoneFound) return;
    audioManager.playSfx('pickup', 0.85);
    set({
      loreStoneFound: true,
      activeBanner: { speaker: label.toUpperCase(), text, until: Date.now() + 5200 },
    });
  },

  startCinematic: (cin) => {
    if (cin.kind === 'pepe_shrine') {
      audioManager.playTempleBell(0.45);
    } else {
      audioManager.playSfx('telegraph_purple', 0.75);
    }
    set({
      phase: 'cinematic',
      blocking: false,
      cinematic: { ...cin, index: 0, startedAt: Date.now() },
    });
  },

  advanceCinematic: () => {
    const s = get();
    if (s.phase !== 'cinematic' || !s.cinematic) return;
    audioManager.playSfx('ui_click', 0.55);
    if (s.cinematic.index + 1 < s.cinematic.lines.length) {
      set({ cinematic: { ...s.cinematic, index: s.cinematic.index + 1 } });
    } else {
      const kind = s.cinematic.kind;
      set({ cinematic: null });
      if (kind === 'pepe_shrine') {
        get().completeMission(true);
      } else {
        set({ phase: 'playing' });
      }
    }
  },

  skipCinematic: () => {
    const s = get();
    if (s.phase !== 'cinematic' || !s.cinematic) return;
    audioManager.playSfx('ui_click', 0.55);
    const kind = s.cinematic.kind;
    set({ cinematic: null });
    if (kind === 'pepe_shrine') {
      get().completeMission(true);
    } else {
      set({ phase: 'playing' });
    }
  },

  tickMission: (dt) => {
    const s = get();
    if (s.phase !== 'playing') return;
    const now = Date.now();
    const nextBanner = s.activeBanner && now > s.activeBanner.until ? null : s.activeBanner;
    const parryWindowTimer = Math.max(0, s.parryWindowTimer - dt);
    const playerStaggerTimer = Math.max(0, s.playerStaggerTimer - dt);
    const playerPosture = s.blocking
      ? s.playerPosture
      : Math.max(0, s.playerPosture - dt * 16);

    set({
      elapsedSec: s.elapsedSec + dt,
      spawnGraceTimer: Math.max(0, s.spawnGraceTimer - dt),
      parryWindowTimer,
      playerStaggerTimer,
      playerPosture,
      skill1Cd: Math.max(0, s.skill1Cd - dt),
      skill2Cd: Math.max(0, s.skill2Cd - dt),
      ultCharge: Math.min(100, s.ultCharge + dt * 3.8),
      damageBuffTimer: Math.max(0, s.damageBuffTimer - dt),
      stoneStanceTimer: Math.max(0, s.stoneStanceTimer - dt),
      speedBuffTimer: Math.max(0, s.speedBuffTimer - dt),
      activeBanner: nextBanner,
    });
  },

  damagePlayer: (amount, postureDmg = 18) => {
    const s = get();
    if (s.phase !== 'playing') return;
    if (s.blocking && s.parryWindowTimer > 0) {
      audioManager.playSfx('staff_hit', 0.9, 0.22);
      set({
        activeBanner: { speaker: 'PARRY', text: 'Clean parry!', until: Date.now() + 1400 },
      });
      return;
    }
    const charDef = getCharacterDef(s.save.selectedFighterId);
    const stanceMult = s.stoneStanceTimer > 0 ? 0.45 : 1.0;
    const rawDmg = amount * charDef.mods.damageTakenMult * stanceMult;
    const finalDmg = s.blocking ? Math.round(rawDmg * 0.25) : Math.round(rawDmg);
    const nextPosture = s.blocking ? Math.min(s.playerMaxPosture, s.playerPosture + postureDmg) : s.playerPosture;
    const staggered = nextPosture >= s.playerMaxPosture;
    const nextHp = Math.max(0, s.playerHp - finalDmg);

    audioManager.playSfx('player_hurt', s.blocking ? 0.45 : 0.85);
    set({
      playerHp: nextHp,
      damageTaken: s.damageTaken + finalDmg,
      playerPosture: staggered ? 0 : nextPosture,
      playerStaggerTimer: staggered ? 0.55 : s.playerStaggerTimer,
      blocking: staggered ? false : s.blocking,
    });

    if (nextHp <= 0) {
      const mission = getCampaignMission(s.activeMissionId);
      // Missions with sections/checkpoints respawn you at your latest checkpoint!
      if (mission?.sections && mission.sections.length > 0) {
        const cp = s.activeCheckpoint;
        audioManager.playSfx('respawn', 0.85);
        set((prev) => ({
          playerHp: prev.playerMaxHp,
          playerPosture: 0,
          playerStaggerTimer: 0,
          blocking: false,
          teleportRequest: { nonce: prev.teleportRequest.nonce + 1, x: cp.x, z: cp.z, yaw: cp.yaw },
          activeBanner: {
            speaker: 'CHECKPOINT RESPAWN',
            text: 'You fell in the mist — rising at your last checkpoint.',
            until: Date.now() + 3400,
          },
        }));
      } else {
        get().completeMission(false, 'The red mark burns cold. Rise and try again.');
      }
    }
  },

  markTutorialStep: (step) => {
    const s = get();
    if (s.tutorialSteps[step]) return;
    set({
      tutorialSteps: { ...s.tutorialSteps, [step]: true },
    });
  },

  collectItem: (id, secretLine) => {
    const s = get();
    if (s.collectiblesFound.includes(id)) return;
    audioManager.playSfx('pickup', 0.85);
    const next = [...s.collectiblesFound, id];
    set({
      collectiblesFound: next,
      activeBanner: { speaker: 'IOU STONE', text: secretLine, until: Date.now() + 4200 },
    });
  },

  recordEnemyDefeated: () => {
    set((s) => ({
      defeatedCount: s.defeatedCount + 1,
      ultCharge: Math.min(100, s.ultCharge + 22),
    }));
  },

  triggerTwist: (speaker, text) => {
    if (get().twistTriggered) return;
    audioManager.playSfx('telegraph_purple', 0.8);
    set({
      twistTriggered: true,
      activeBanner: { speaker, text, until: Date.now() + 6200 },
    });
  },

  showBanner: (speaker, text, durationMs = 4200) => {
    set({ activeBanner: { speaker, text, until: Date.now() + durationMs } });
  },

  openChoice: (choice) => {
    audioManager.playSfx('focus_activate', 0.75);
    set({
      phase: 'choice',
      pendingChoice: choice,
      blocking: false,
    });
  },

  resolveChoice: (optionId) => {
    const s = get();
    const choice = s.pendingChoice;
    if (!choice) return;
    const opt = choice.options.find((o) => o.id === optionId);
    if (!opt) return;
    audioManager.playSfx('ui_click', 0.85);

    const nextFlags = {
      ...s.save.flags,
      [opt.setFlag]: (s.save.flags[opt.setFlag] ?? 0) + opt.delta,
    };
    const nextSave: CampaignSaveData = {
      ...s.save,
      flags: nextFlags,
    };
    persistSave(nextSave);

    set({
      save: nextSave,
      pendingChoice: null,
      chosenOutroOverride: opt.outroOverride ?? null,
    });

    if (choice.trigger === 'on_complete' || opt.id === 'accept_buyout') {
      if (opt.id === 'accept_buyout') {
        set({ bossBuyoutAccepted: true });
      }
      get().completeMission(true, opt.outroOverride);
    } else {
      if (opt.id === 'refuse_buyout') {
        audioManager.playSfx('telegraph_purple', 0.9);
        set({
          bossPhase: 2,
          phase: 'playing',
          activeBanner: {
            speaker: 'LADY MINT',
            text: 'Phase II: Then let the Coin Dance decide your debt!',
            until: Date.now() + 4000,
          },
        });
      } else {
        set({ phase: 'playing' });
      }
    }
  },

  syncEnemies: (enemySummaries) => {
    set({ enemySummaries });
  },

  completeMission: (victory, customOutro) => {
    const s = get();
    const mission = getCampaignMission(s.activeMissionId);
    if (!mission || s.phase === 'outro') return;

    const evalBonus = (goal: CampaignMissionDef['bonusGoals'][number]): boolean => {
      if (!victory) return false;
      if (goal.kind === 'time_under') return s.elapsedSec <= goal.target;
      if (goal.kind === 'damage_under') return s.damageTaken < goal.target;
      if (goal.kind === 'no_damage') return s.damageTaken === 0;
      if (goal.kind === 'no_kill') return s.defeatedCount === 0;
      if (goal.kind === 'defeat_count') return s.defeatedCount >= goal.target;
      if (goal.kind === 'stealth_clean') return !s.groveAlerted;
      if (goal.kind === 'no_buyout') return !s.bossBuyoutAccepted;
      return false;
    };

    const bonus1Met = evalBonus(mission.bonusGoals[0]);
    const bonus2Met = evalBonus(mission.bonusGoals[1]);
    const stars = victory ? 1 + (bonus1Met ? 1 : 0) + (bonus2Met ? 1 : 0) : 0;
    trackEvent('campaign_mission_complete', {
      mission_id: mission.id,
      victory,
      stars,
      fighter: s.save.selectedFighterId,
      duration_sec: Math.round(s.elapsedSec),
    });

    let nextSave = s.save;
    if (victory) {
      audioManager.playSfx('quest_complete', 0.85);
      const prev = s.save.completedMissions[mission.id];
      const bestStars = Math.max(prev?.stars ?? 0, stars);
      const bestTimeSec = prev ? Math.min(prev.bestTimeSec, s.elapsedSec) : s.elapsedSec;
      const titles =
        mission.rewards.title && !s.save.titles.includes(mission.rewards.title)
          ? [...s.save.titles, mission.rewards.title]
          : s.save.titles;
      const unlockedFighters =
        mission.rewards.unlockCharacterId &&
        !s.save.unlockedFighters.includes(mission.rewards.unlockCharacterId)
          ? [...s.save.unlockedFighters, mission.rewards.unlockCharacterId]
          : s.save.unlockedFighters;

      nextSave = {
        ...s.save,
        completedMissions: {
          ...s.save.completedMissions,
          [mission.id]: { stars: bestStars, bestTimeSec },
        },
        titles,
        unlockedFighters,
      };
      persistSave(nextSave);
    } else {
      audioManager.playSfx('player_hurt', 0.9);
    }

    const defaultOutro = mission.outroLines[0]
      ? `${mission.outroLines[0].speaker}: "${mission.outroLines[0].text}"`
      : '';

    set({
      phase: 'outro',
      save: nextSave,
      blocking: false,
      cinematic: null,
      lastResult: {
        victory,
        stars,
        bonus1Met,
        bonus2Met,
        timeSec: Math.round(s.elapsedSec),
        damageTaken: Math.round(s.damageTaken),
        outroLine: customOutro ?? s.chosenOutroOverride ?? defaultOutro,
        rewardSummary: victory ? mission.rewards.summary : 'No stars earned',
      },
    });
  },
}));
