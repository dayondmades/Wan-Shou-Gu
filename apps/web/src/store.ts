import { create } from 'zustand';
import { ALLOW_DEBUG_MODE } from './config/release';

export interface StrikeHitEvent {
  nonce: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  damage: number;
  heavy: boolean;
}

interface GameState {
  // Player live telemetry (for minimap, proximity & enemy combat)
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  xp: number;
  maxXp: number;
  level: number;
  hp: number;
  maxHp: number;

  // Combat & defensive state flags (read by enemies)
  isDucking: boolean;
  isAirborne: boolean;
  isFocusing: boolean;
  timeScale: number;
  lastStrikeHit: StrikeHitEvent;

  // Respawn & death fade
  respawnBanner: string | null;
  respawnFade: number;
  respawnNonce: number;

  // Interaction, Traversal & Quests
  nearElder: boolean;
  nearClimbable: boolean;
  isClimbing: boolean;
  xpPickupCollected: boolean;
  dialogueOpen: boolean;
  questDone: boolean; // Meet the Elder: done
  paperHandsDefeated: number;
  paperHandsTotal: number;
  paperHandsQuestDone: boolean;
  chosenReply: string | null;

  // Controls (virtual joystick + action triggers)
  joyX: number;
  joyY: number;
  jumpNonce: number;
  focusNonce: number;
  strikeNonce: number;
  dodgeNonce: number;
  interactNonce: number;
  camDragX: number;
  camDragY: number;

  // Performance & Debug HUD + Pause
  isPaused: boolean;
  showDebug: boolean;
  fps: number;
  triangles: number;
  drawCalls: number;

  // Actions
  setPaused: (paused: boolean) => void;
  togglePaused: () => void;
  setPlayerTransform: (
    x: number,
    y: number,
    z: number,
    yaw: number,
    nearElder: boolean,
    nearClimbable: boolean,
    isClimbing: boolean
  ) => void;
  setCombatFlags: (isDucking: boolean, isAirborne: boolean, isFocusing: boolean) => void;
  setTimeScale: (scale: number) => void;
  emitStrikeHit: (x: number, y: number, z: number, yaw: number, damage: number, heavy: boolean) => void;
  damagePlayer: (amount: number) => void;
  clearRespawnOverlay: () => void;
  awardXp: (amount: number) => void;
  reportEnemyDefeated: () => void;
  setJoystick: (x: number, y: number) => void;
  triggerJump: () => void;
  triggerFocus: () => void;
  triggerStrike: () => void;
  triggerDodge: () => void;
  triggerInteract: () => void;
  addCamDrag: (dx: number, dy: number) => void;
  consumeCamDrag: () => { dx: number; dy: number };
  openDialogue: () => void;
  chooseDialogue: (choice: string) => void;
  collectXpPickup: (amount: number) => void;
  toggleDebug: () => void;
  setPerfStats: (fps: number, triangles: number, drawCalls: number) => void;
}

export const useGameStore = create<GameState>((set, get) => ({
  playerX: 0,
  playerY: 0,
  playerZ: 6.5,
  playerYaw: Math.PI,
  xp: 20,
  maxXp: 100,
  level: 1,
  hp: 100,
  maxHp: 100,

  isDucking: false,
  isAirborne: false,
  isFocusing: false,
  timeScale: 1.0,
  lastStrikeHit: { nonce: 0, x: 0, y: 0, z: 0, yaw: 0, damage: 0, heavy: false },

  respawnBanner: null,
  respawnFade: 0,
  respawnNonce: 0,

  nearElder: false,
  nearClimbable: false,
  isClimbing: false,
  xpPickupCollected: false,
  dialogueOpen: false,
  questDone: false,
  paperHandsDefeated: 0,
  paperHandsTotal: 3,
  paperHandsQuestDone: false,
  chosenReply: null,

  joyX: 0,
  joyY: 0,
  jumpNonce: 0,
  focusNonce: 0,
  strikeNonce: 0,
  dodgeNonce: 0,
  interactNonce: 0,
  camDragX: 0,
  camDragY: 0,

  isPaused: false,
  showDebug:
    ALLOW_DEBUG_MODE &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('debug'),
  fps: 60,
  triangles: 0,
  drawCalls: 0,

  setPlayerTransform: (playerX, playerY, playerZ, playerYaw, nearElder, nearClimbable, isClimbing) =>
    set({ playerX, playerY, playerZ, playerYaw, nearElder, nearClimbable, isClimbing }),

  setCombatFlags: (isDucking, isAirborne, isFocusing) =>
    set({ isDucking, isAirborne, isFocusing }),

  setTimeScale: (timeScale) => set({ timeScale }),

  emitStrikeHit: (x, y, z, yaw, damage, heavy) =>
    set((s) => ({
      lastStrikeHit: { nonce: s.lastStrikeHit.nonce + 1, x, y, z, yaw, damage, heavy },
    })),

  damagePlayer: (amount) => {
    const s = get();
    if (s.respawnFade > 0) return;
    const nextHp = Math.max(0, s.hp - amount);
    if (nextHp <= 0) {
      set({
        hp: 0,
        respawnFade: 1,
        respawnBanner: 'The Spring remembers...',
        respawnNonce: s.respawnNonce + 1,
      });
      setTimeout(() => {
        set((cur) => ({ hp: cur.maxHp, respawnFade: 0 }));
      }, 1500);
      setTimeout(() => {
        set({ respawnBanner: null });
      }, 2800);
    } else {
      set({ hp: nextHp });
    }
  },

  clearRespawnOverlay: () => set({ respawnFade: 0, respawnBanner: null }),

  awardXp: (amount) =>
    set((s) => {
      const total = s.xp + amount;
      const levelUp = total >= s.maxXp;
      return {
        level: levelUp ? s.level + 1 : s.level,
        xp: levelUp ? total - s.maxXp : total,
      };
    }),

  reportEnemyDefeated: () =>
    set((s) => {
      const next = Math.min(s.paperHandsTotal, s.paperHandsDefeated + 1);
      return {
        paperHandsDefeated: next,
        paperHandsQuestDone: next >= s.paperHandsTotal,
      };
    }),

  setJoystick: (joyX, joyY) => set({ joyX, joyY }),
  triggerJump: () => set((s) => ({ jumpNonce: s.jumpNonce + 1 })),
  triggerFocus: () => set((s) => ({ focusNonce: s.focusNonce + 1 })),
  triggerStrike: () => set((s) => ({ strikeNonce: s.strikeNonce + 1 })),
  triggerDodge: () => set((s) => ({ dodgeNonce: s.dodgeNonce + 1 })),
  triggerInteract: () => set((s) => ({ interactNonce: s.interactNonce + 1 })),
  addCamDrag: (dx, dy) => set((s) => ({ camDragX: s.camDragX + dx, camDragY: s.camDragY + dy })),
  consumeCamDrag: () => {
    const { camDragX, camDragY } = get();
    if (camDragX !== 0 || camDragY !== 0) {
      set({ camDragX: 0, camDragY: 0 });
    }
    return { dx: camDragX, dy: camDragY };
  },

  openDialogue: () => set({ dialogueOpen: true }),
  chooseDialogue: (choice) =>
    set((s) => ({
      dialogueOpen: false,
      questDone: true,
      chosenReply: choice,
      xp: s.questDone ? s.xp : Math.min(s.maxXp, s.xp + 35),
    })),

  collectXpPickup: (amount) =>
    set((s) => {
      if (s.xpPickupCollected) return s;
      const total = s.xp + amount;
      const levelUp = total >= s.maxXp;
      return {
        xpPickupCollected: true,
        level: levelUp ? s.level + 1 : s.level,
        xp: levelUp ? total - s.maxXp : total,
      };
    }),

  setPaused: (isPaused) => set({ isPaused }),
  togglePaused: () => set((s) => ({ isPaused: !s.isPaused })),
  toggleDebug: () => {
    if (!ALLOW_DEBUG_MODE) return;
    set((s) => ({ showDebug: !s.showDebug }));
  },
  setPerfStats: (fps, triangles, drawCalls) => set({ fps, triangles, drawCalls }),
}));
