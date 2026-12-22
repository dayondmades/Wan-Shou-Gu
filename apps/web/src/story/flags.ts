import { create } from 'zustand';
import ch1Data from './ch1.json';
import { audioManager } from '../audio/AudioManager';
import { SAVE_SCHEMA_VERSION } from '../config/release';

/** Flip this single constant to false when Story Mode is ready to unlock. */
export const STORY_MODE_LOCKED = true;

export type ScreenMode = 'tap_to_start' | 'title' | 'story_showcase' | 'playing';

export interface StoryFlags {
  mercy: boolean;
  truth: boolean;
  defiance: boolean;
  trust: number;
  ruthless: number;
  // Beat 2 drills
  drillsActive: boolean;
  drillMove: boolean;
  drillStrike: boolean;
  drillDodge: boolean;
  blessingGranted: boolean;
  // Beat 4 & 5 progression
  carpetLooted: boolean;
  breadQuestAccepted: boolean;
  stolenBreadCount: number;
  breadQuestDone: boolean;
  lanternQuestAccepted: boolean;
  lanternFound: boolean;
  lanternQuestDone: boolean;
}

export interface DialogueChoice {
  text: string;
  setFlag?: string;
  goto: string | null;
}

export interface DialogueNode {
  id: string;
  speaker: string;
  text: string;
  onEnter?: string;
  choices?: DialogueChoice[];
}

const SAVE_KEY = 'wsg_story_save_v1';

const DEFAULT_FLAGS: StoryFlags = {
  mercy: false,
  truth: false,
  defiance: false,
  trust: 0,
  ruthless: 0,
  drillsActive: false,
  drillMove: false,
  drillStrike: false,
  drillDodge: false,
  blessingGranted: false,
  carpetLooted: false,
  breadQuestAccepted: false,
  stolenBreadCount: 0,
  breadQuestDone: false,
  lanternQuestAccepted: false,
  lanternFound: false,
  lanternQuestDone: false,
};

interface SavedPayload {
  hasSeenIntro: boolean;
  beat: number;
  flags: StoryFlags;
  lowQuality: boolean;
}

function loadSave(): SavedPayload | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (typeof p.schemaVersion === 'number' && p.schemaVersion !== SAVE_SCHEMA_VERSION) {
      localStorage.removeItem(SAVE_KEY);
      return null;
    }
    return {
      hasSeenIntro: Boolean(p.hasSeenIntro),
      beat: typeof p.beat === 'number' ? p.beat : 1,
      flags: { ...DEFAULT_FLAGS, ...(p.flags || {}) },
      lowQuality: Boolean(p.lowQuality),
    };
  } catch {
    try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
    return null;
  }
}

function persistSave(data: SavedPayload) {
  try {
    localStorage.setItem(
      SAVE_KEY,
      JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, ...data })
    );
  } catch {
    // ignore storage errors
  }
}

interface StoryState {
  screenMode: ScreenMode;
  hasSave: boolean;
  hasSeenIntro: boolean;
  storyCardIndex: number;
  beat: number; // 1..5
  beat1IntroActive: boolean;
  flags: StoryFlags;
  activeNodeId: string | null;
  settingsOpen: boolean;
  creditsOpen: boolean;
  lowQuality: boolean;
  toastText: string | null;

  // Actions
  completeTapToStart: () => void;
  startPlay: () => void;
  openStoryShowcase: () => void;
  advanceStoryCard: () => void;
  skipStoryShowcase: () => void;
  finishBeat1Intro: () => void;
  returnToTitle: () => void;
  setSettingsOpen: (v: boolean) => void;
  setCreditsOpen: (v: boolean) => void;
  setLowQuality: (v: boolean) => void;
  resetStoryProgress: () => void;
  showToast: (msg: string) => void;

  // Dialogue & Quest Engine
  openNode: (nodeId: string) => void;
  chooseDialogueOption: (choice: DialogueChoice) => void;
  closeDialogue: () => void;
  markDrill: (kind: 'move' | 'strike' | 'dodge') => void;
  onPaperHandsCleared: () => void;
  lootCarpetScrap: () => void;
  collectBreadSack: () => void;
  collectLostLantern: () => void;
  getObjectiveText: () => string;
}

const existing = typeof window !== 'undefined' ? loadSave() : null;

export const useStoryStore = create<StoryState>((set, get) => {
  const saveNow = () => {
    const s = get();
    persistSave({
      hasSeenIntro: s.hasSeenIntro,
      beat: s.beat,
      flags: s.flags,
      lowQuality: s.lowQuality,
    });
  };

  const triggerToast = (msg: string) => {
    set({ toastText: msg });
    setTimeout(() => {
      if (get().toastText === msg) set({ toastText: null });
    }, 3200);
  };

  return {
    screenMode: 'tap_to_start',
    hasSave: existing !== null && existing.beat > 1,
    hasSeenIntro: existing?.hasSeenIntro ?? false,
    storyCardIndex: 0,
    beat: existing?.beat ?? 1,
    beat1IntroActive: false,
    flags: existing?.flags ?? { ...DEFAULT_FLAGS },
    activeNodeId: null,
    settingsOpen: false,
    creditsOpen: false,
    lowQuality: existing?.lowQuality ?? false,
    toastText: null,

    completeTapToStart: () => {
      audioManager.unlock();
      // Keep title music playing uninterrupted (no-op if already playing 'title')
      void audioManager.setMusicState('title', 1.5);
      set({ screenMode: 'title' });
    },

    startPlay: () => {
      if (STORY_MODE_LOCKED) return;
      audioManager.playSfx('ui_click', 0.8);
      const s = get();
      if (!s.hasSeenIntro) {
        set({ screenMode: 'story_showcase', storyCardIndex: 0 });
        // Use combat.mp3 for the dramatic intro story showcase!
        void audioManager.setMusicState('combat', 1.5);
      } else {
        const playIntro = s.beat === 1;
        set({ screenMode: 'playing', beat1IntroActive: playIntro });
        void audioManager.startAmbience();
        void audioManager.setMusicState(playIntro ? 'combat' : 'none', 1.8);
      }
    },

    openStoryShowcase: () => {
      if (STORY_MODE_LOCKED) return;
      audioManager.playSfx('ui_click', 0.7);
      set({ screenMode: 'story_showcase', storyCardIndex: 0 });
      void audioManager.setMusicState('combat', 1.5);
    },

    advanceStoryCard: () => {
      if (STORY_MODE_LOCKED) return;
      audioManager.playSfx('ui_click', 0.55);
      const s = get();
      if (s.storyCardIndex + 1 < ch1Data.storyCards.length) {
        set({ storyCardIndex: s.storyCardIndex + 1 });
      } else {
        const playIntro = s.beat === 1;
        set({ hasSeenIntro: true, screenMode: 'playing', beat1IntroActive: playIntro });
        saveNow();
        void audioManager.startAmbience();
        // Keep intro track during Beat 1 Arrival walk, else fade smoothly to quiet ambience
        if (!playIntro) void audioManager.setMusicState('none', 2.0);
      }
    },

    skipStoryShowcase: () => {
      if (STORY_MODE_LOCKED) return;
      audioManager.playSfx('ui_back', 0.6);
      const s = get();
      const playIntro = s.beat === 1;
      set({ hasSeenIntro: true, screenMode: 'playing', beat1IntroActive: playIntro });
      saveNow();
      void audioManager.startAmbience();
      void audioManager.setMusicState(playIntro ? 'combat' : 'none', 1.8);
    },

    finishBeat1Intro: () => {
      set({ beat1IntroActive: false });
      audioManager.playSfx('quest_accept', 0.75);
      // Fade intro music out into quiet valley ambience + SFX for gameplay
      void audioManager.setMusicState('none', 2.2);
      triggerToast('Chapter I — The Arrival');
    },

    returnToTitle: () => {
      audioManager.playSfx('ui_back', 0.7);
      set({ screenMode: 'title', settingsOpen: false, creditsOpen: false, activeNodeId: null });
      void audioManager.setMusicState('title', 1.5);
    },

    setSettingsOpen: (settingsOpen) => {
      audioManager.playSfx(settingsOpen ? 'ui_click' : 'ui_back', 0.65);
      set({ settingsOpen });
    },

    setCreditsOpen: (creditsOpen) => {
      audioManager.playSfx(creditsOpen ? 'ui_click' : 'ui_back', 0.65);
      set({ creditsOpen });
    },

    resetStoryProgress: () => {
      try {
        localStorage.removeItem(SAVE_KEY);
      } catch {
        // ignore
      }
      set({
        hasSave: false,
        hasSeenIntro: false,
        beat: 1,
        flags: { ...DEFAULT_FLAGS },
        activeNodeId: null,
        screenMode: 'title',
        settingsOpen: false,
      });
    },

    setLowQuality: (lowQuality) => {
      audioManager.playSfx('ui_click', 0.6);
      set({ lowQuality });
      saveNow();
    },

    showToast: triggerToast,

    openNode: (nodeId) => {
      const node = (ch1Data.nodes as Record<string, DialogueNode>)[nodeId];
      if (!node) return;
      audioManager.playSfx('ui_click', 0.65);
      set({ activeNodeId: nodeId });
      if (node.speaker === 'Elder Doge') {
        void audioManager.setMusicState('emotional', 1.5);
      }

      // Run node onEnter hook
      if (node.onEnter === 'start_drills') {
        set((s) => ({
          beat: Math.max(s.beat, 2),
          hasSave: true,
          flags: { ...s.flags, drillsActive: true },
        }));
        audioManager.playSfx('quest_accept', 0.8);
        saveNow();
      } else if (node.onEnter === 'grant_blessing_start_raid') {
        set((s) => ({
          beat: Math.max(s.beat, 3),
          hasSave: true,
          flags: { ...s.flags, blessingGranted: true, drillsActive: false },
        }));
        audioManager.playSfx('quest_accept', 0.85);
        triggerToast('Staff Blessed (+20 Max HP) · Raid at the Bridge!');
        saveNow();
      } else if (node.onEnter === 'start_village_beat') {
        set((s) => ({ beat: Math.max(s.beat, 5), hasSave: true }));
        audioManager.playSfx('quest_accept', 0.8);
        triggerToast('Meet Cheems & Pepe by the Path');
        saveNow();
      } else if (node.onEnter === 'accept_bread_quest') {
        set((s) => ({
          flags: { ...s.flags, breadQuestAccepted: true },
        }));
        audioManager.playSfx('quest_accept', 0.8);
        saveNow();
      } else if (node.onEnter === 'accept_lantern_quest') {
        set((s) => ({
          flags: { ...s.flags, lanternQuestAccepted: true },
        }));
        audioManager.playSfx('quest_accept', 0.8);
        saveNow();
      }
    },

    chooseDialogueOption: (choice) => {
      audioManager.playSfx('ui_click', 0.7);
      if (choice.goto) {
        get().openNode(choice.goto);
      } else {
        set({ activeNodeId: null });
        void audioManager.setMusicState('none', 2.0);
      }
    },

    closeDialogue: () => {
      audioManager.playSfx('ui_back', 0.6);
      set({ activeNodeId: null });
      void audioManager.setMusicState('none', 2.0);
    },

    markDrill: (kind) => {
      const s = get();
      if (!s.flags.drillsActive || s.flags.blessingGranted) return;
      const key = kind === 'move' ? 'drillMove' : kind === 'strike' ? 'drillStrike' : 'drillDodge';
      if (s.flags[key]) return;
      const nextFlags = { ...s.flags, [key]: true };
      const allDone = nextFlags.drillMove && nextFlags.drillStrike && nextFlags.drillDodge;
      set({ flags: nextFlags });
      audioManager.playSfx('xp_gain', 0.7);
      if (allDone) {
        audioManager.playSfx('quest_complete', 0.85);
        triggerToast('Drills Complete — Return to Elder Doge');
      }
      saveNow();
    },

    onPaperHandsCleared: () => {
      const s = get();
      if (s.beat < 4) {
        set({ beat: 4, hasSave: true });
        void audioManager.playStinger('victory');
        audioManager.playSfx('quest_complete', 0.9);
        triggerToast('Paper Hands Driven Off — Loot the Crimson Scrap');
        saveNow();
      }
    },

    lootCarpetScrap: () => {
      const s = get();
      if (s.flags.carpetLooted) return;
      set({
        flags: { ...s.flags, carpetLooted: true },
        beat: Math.max(s.beat, 4),
        hasSave: true,
      });
      audioManager.playSfx('pickup', 0.9);
      triggerToast('Looted: Crimson Carpet Scrap — Speak with Elder Doge');
      saveNow();
    },

    collectBreadSack: () => {
      const s = get();
      const nextCount = Math.min(5, s.flags.stolenBreadCount + 1);
      const done = nextCount >= 5;
      set({
        flags: {
          ...s.flags,
          stolenBreadCount: nextCount,
          breadQuestDone: done,
          trust: done && !s.flags.breadQuestDone ? s.flags.trust + 1 : s.flags.trust,
        },
      });
      audioManager.playSfx(done ? 'quest_complete' : 'pickup', 0.85);
      triggerToast(done ? 'Stolen Bread Complete (+1 Trust)' : `Bread Sack Found (${nextCount}/5)`);
      saveNow();
    },

    collectLostLantern: () => {
      const s = get();
      if (s.flags.lanternFound) return;
      set({
        flags: {
          ...s.flags,
          lanternFound: true,
          lanternQuestDone: true,
          trust: s.flags.trust + 1,
        },
      });
      audioManager.playSfx('quest_complete', 0.9);
      triggerToast('The Last Lantern Restored (+1 Trust)');
      saveNow();
    },

    getObjectiveText: () => {
      const { beat, flags } = get();
      if (beat <= 1) return 'Reach the Spring';
      if (beat === 2) {
        if (flags.drillsActive) {
          const done = [flags.drillMove, flags.drillStrike, flags.drillDodge].filter(Boolean).length;
          return done < 3 ? `Elder's Drills (${done}/3): Move, Strike, Duck` : 'Return to Elder Doge';
        }
        return 'Speak with Elder Doge at the Spring';
      }
      if (beat === 3) return 'Drive off the Paper Hands at the Bridge';
      if (beat === 4) {
        return flags.carpetLooted ? 'Show the Crimson Scrap to Elder Doge' : 'Inspect the Crimson Carpet Scrap';
      }
      // Beat 5
      const parts: string[] = [];
      if (!flags.breadQuestDone) {
        parts.push(
          flags.breadQuestAccepted
            ? `Stolen Bread (${flags.stolenBreadCount}/5)`
            : 'Talk to Cheems'
        );
      }
      if (!flags.lanternQuestDone) {
        parts.push(flags.lanternQuestAccepted ? 'Find The Last Lantern' : 'Talk to Pepe');
      }
      if (parts.length === 0) return 'Chapter I Beats 1–5 Complete';
      return parts.join(' · ');
    },
  };
});

export function getDialogueNode(id: string | null): DialogueNode | null {
  if (!id) return null;
  return (ch1Data.nodes as Record<string, DialogueNode>)[id] ?? null;
}

export const STORY_CARDS = ch1Data.storyCards;
