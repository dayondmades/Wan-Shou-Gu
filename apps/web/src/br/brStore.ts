import { create } from 'zustand';
import { audioManager } from '../audio/AudioManager';
import {
  ARMOUR_MAX,
  BOT_NAMES,
  type ArmourTier,
  type BrDifficulty,
  type BrFighterSummary,
  type BrMatchPhase,
  type BrProfileSave,
  type ConsumableId,
  type KillFeedEntry,
  type LootItem,
  type MeleeWeaponId,
  type RangedWeaponId,
  type SmokeCloud,
  type ThreatIndicator,
  type ThreatIndicatorMode,
} from './brTypes';
import { getCharacterDef, isCharacterUnlocked, type CharacterId } from './characters';
import { BR_ARENA_RADIUS, generateInitialLoot, SPAWN_SHRINES } from './brMap';
import { SAVE_SCHEMA_VERSION } from '../config/release';
import { trackEvent } from '../analytics/analytics';

const PROFILE_KEY = 'wsg_br_profile_v1';

const DEFAULT_PROFILE: BrProfileSave = {
  playerName: 'Doge',
  bestPlacement: null,
  wins: 0,
  matchesPlayed: 0,
  totalKills: 0,
  difficulty: 'normal',
  trophyScarfUnlocked: false,
  selectedCharacterId: 'ronin',
};

function loadProfile(): BrProfileSave {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE };
    const p = JSON.parse(raw);
    if (typeof p.schemaVersion === 'number' && p.schemaVersion !== SAVE_SCHEMA_VERSION) {
      localStorage.removeItem(PROFILE_KEY);
      return { ...DEFAULT_PROFILE };
    }
    const validIds: CharacterId[] = ['ronin', 'pepe', 'bonk', 'pengu', 'popcat'];
    const selId: CharacterId = validIds.includes(p.selectedCharacterId) ? p.selectedCharacterId : 'ronin';
    const matchesPlayed = typeof p.matchesPlayed === 'number' ? p.matchesPlayed : (typeof p.wins === 'number' ? p.wins : 0);
    const totalKills = typeof p.totalKills === 'number' ? p.totalKills : 0;
    const chosenDef = getCharacterDef(selId);
    const safeSelId: CharacterId = isCharacterUnlocked(chosenDef, { matchesPlayed, totalKills }) ? selId : 'ronin';
    return {
      playerName: typeof p.playerName === 'string' && p.playerName.trim() && p.playerName !== 'Ronin' ? p.playerName.slice(0, 18) : 'Doge',
      bestPlacement: typeof p.bestPlacement === 'number' ? p.bestPlacement : null,
      wins: typeof p.wins === 'number' ? p.wins : 0,
      matchesPlayed,
      totalKills,
      difficulty: p.difficulty === 'easy' || p.difficulty === 'hard' ? p.difficulty : 'normal',
      trophyScarfUnlocked: Boolean(p.trophyScarfUnlocked),
      selectedCharacterId: safeSelId,
    };
  } catch {
    try { localStorage.removeItem(PROFILE_KEY); } catch { /* ignore */ }
    return { ...DEFAULT_PROFILE };
  }
}

function saveProfile(p: BrProfileSave) {
  try {
    localStorage.setItem(
      PROFILE_KEY,
      JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, ...p })
    );
  } catch {
    // ignore
  }
}

export interface BrRangedShotEvent {
  nonce: number;
  weapon: Exclude<RangedWeaponId, 'none'>;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface CombatJuiceEvent {
  nonce: number;
  kind: 'hit' | 'clash' | 'parry' | 'finisher';
  x: number;
  y: number;
  z: number;
  nudgeX: number;
  nudgeZ: number;
}

interface BrState {
  profile: BrProfileSave;
  phase: BrMatchPhase;
  rosterNames: string[];
  countdownSec: number;
  dropinSec: number;
  matchElapsedSec: number;
  playerSpawn: { x: number; z: number };

  // Zone: "The Pull" (3 phases: wait 60s, shrink 40s, final 12m radius)
  zonePhase: 1 | 2 | 3;
  zoneStatus: 'waiting' | 'shrinking';
  zoneTimerSec: number;
  zoneCenterX: number;
  zoneCenterZ: number;
  zoneRadius: number;
  nextZoneCenterX: number;
  nextZoneCenterZ: number;
  nextZoneRadius: number;
  zoneDps: number;

  // Player match state
  hp: number;
  maxHp: number;
  armour: number;
  armourTier: ArmourTier;
  stamina: number;
  maxStamina: number;
  staminaRegenDelay: number;
  posture: number;
  maxPosture: number;
  playerStaggerTimer: number;
  blocking: boolean;
  parryWindowTimer: number;
  lockedTargetId: string | null;
  combatJuice: CombatJuiceEvent;
  threatIndicatorMode: ThreatIndicatorMode;
  threats: ThreatIndicator[];
  lastKickNonce: number;
  lastHeavyNonce: number;
  skill1Cd: number;
  skill2Cd: number;
  ultCharge: number; // 0..100
  damageBuffTimer: number;
  stoneStanceTimer: number;
  speedBuffTimer: number;
  lastSkillEvent: { nonce: number; skillId: string; x: number; y: number; z: number; yaw: number };
  previewCharacterId: CharacterId;
  previewSkillClip: string | null;
  playerNoiseRadius: number;
  limp: boolean;
  bleedTimer: number;
  shieldCharges: number;
  inTallGrass: boolean;
  inWater: boolean;
  swimming: boolean;
  submerged: boolean;
  submergeHeld: boolean;
  swimStamina: number;
  healChannel: { id: 'bandage' | 'tea'; remaining: number; total: number } | null;

  // 5-slot inventory
  meleeWeapon: MeleeWeaponId;
  rangedWeapon: RangedWeaponId;
  activeSlot: 'melee' | 'ranged';
  consumables: [ConsumableId | null, ConsumableId | null, ConsumableId | null];
  lastRangedShot: BrRangedShotEvent;

  // World interactive state
  loot: LootItem[];
  nearbyLootId: string | null;
  bridgeRopeHp: [number, number];
  bridgeCut: boolean;
  brokenCrates: string[];
  smokeClouds: SmokeCloud[];

  // Match telemetry
  aliveCount: number;
  kills: number;
  damageDealt: number;
  placement: number;
  xpEarned: number;
  killFeed: KillFeedEntry[];
  fighters: BrFighterSummary[];
  spectateTargetId: string | null;
  currentZoneName: string;

  // Actions
  openCharacterSelect: () => void;
  setPreviewCharacter: (id: CharacterId) => void;
  setPreviewSkillClip: (clip: string | null) => void;
  confirmCharacterToLobby: (id: CharacterId) => void;
  openLobby: () => void;
  closeBrToTitle: () => void;
  triggerCharacterSkill: (slot: 1 | 2 | 3, px: number, py: number, pz: number, yaw: number) => void;
  setPlayerName: (name: string) => void;
  setDifficulty: (d: BrDifficulty) => void;
  startCountdown: () => void;
  skipCountdown: () => void;
  tickLobbyAndZone: (dt: number) => void;

  // Combat, inventory & world actions
  setBlocking: (active: boolean) => void;
  spendStamina: (amount: number, delay?: number) => boolean;
  tickCombatResources: (dt: number, sprinting: boolean) => void;
  addPlayerPosture: (amount: number) => void;
  toggleLockOn: (px: number, pz: number, yaw: number) => void;
  clearLockOn: () => void;
  emitCombatJuice: (kind: CombatJuiceEvent['kind'], x: number, y: number, z: number, nudgeX?: number, nudgeZ?: number) => void;
  notifyCombatActivity: (duration?: number) => void;
  setThreatIndicatorMode: (mode: ThreatIndicatorMode) => void;
  setThreats: (list: ThreatIndicator[]) => void;
  triggerKick: () => void;
  triggerHeavyStrike: () => void;
  setPlayerNoiseRadius: (r: number) => void;
  setActiveSlot: (slot: 'melee' | 'ranged') => void;
  fireRangedShot: (x: number, y: number, z: number, yaw: number) => void;
  useConsumableSlot: (idx: 0 | 1 | 2, px: number, py: number, pz: number) => void;
  pickupNearbyLoot: () => void;
  dropLootAt: (x: number, y: number, z: number) => void;
  setNearbyLootId: (id: string | null) => void;
  setEnvStatus: (inGrass: boolean, inWater: boolean, zoneName: string) => void;
  setSwimState: (swimming: boolean, submerged: boolean) => void;
  setSubmergeHeld: (held: boolean) => void;
  damagePlayerBr: (amount: number, opts?: { heavy?: boolean; causesBleed?: boolean; attackerName?: string }) => void;
  addDamageDealt: (amount: number) => void;
  recordKill: (killerName: string, victimName: string, killerIsPlayer: boolean) => void;
  hitBridgeRope: (postIdx: 0 | 1) => void;
  breakCrate: (crateId: string) => void;
  syncFighters: (list: BrFighterSummary[]) => void;
  skipSpectateToResult: () => void;
  resetProfile: () => void;
}

const initProfile = typeof window !== 'undefined' ? loadProfile() : { ...DEFAULT_PROFILE };
let killFeedSeq = 1;
let smokeSeq = 1;

export const useBrStore = create<BrState>((set, get) => {
  const finalizeResult = (placement: number) => {
    const s = get();
    const xp = (21 - placement) * 12 + s.kills * 25 + (placement === 1 ? 150 : 0);
    const won = placement === 1;
    const nextProfile: BrProfileSave = {
      ...s.profile,
      wins: s.profile.wins + (won ? 1 : 0),
      matchesPlayed: s.profile.matchesPlayed + 1,
      totalKills: s.profile.totalKills + s.kills,
      bestPlacement:
        s.profile.bestPlacement === null ? placement : Math.min(s.profile.bestPlacement, placement),
      trophyScarfUnlocked: s.profile.trophyScarfUnlocked || won,
    };
    saveProfile(nextProfile);
    trackEvent('br_match_end', {
      placement,
      kills: s.kills,
      character: s.profile.selectedCharacterId,
      difficulty: s.profile.difficulty,
      duration_sec: Math.round(s.matchElapsedSec),
    });
    if (won) {
      // Ensure all background music is silent before playing the victory stinger so it never collides!
      void audioManager.setMusicState('none', 0.15);
      void audioManager.playStinger('victory');
    }
    set({
      profile: nextProfile,
      placement,
      xpEarned: xp,
      phase: won ? 'result' : 'spectating',
    });
  };

  return {
    profile: initProfile,
    phase: 'none',
    rosterNames: [],
    countdownSec: 10,
    dropinSec: 5,
    matchElapsedSec: 0,
    playerSpawn: { x: SPAWN_SHRINES[0].x, z: SPAWN_SHRINES[0].z },

    zonePhase: 1,
    zoneStatus: 'waiting',
    zoneTimerSec: 60,
    zoneCenterX: 0,
    zoneCenterZ: 0,
    zoneRadius: BR_ARENA_RADIUS,
    nextZoneCenterX: 0,
    nextZoneCenterZ: 0,
    nextZoneRadius: 96,
    zoneDps: 1.0,

    hp: 100,
    maxHp: 100,
    armour: 0,
    armourTier: 'none',
    stamina: 100,
    maxStamina: 100,
    staminaRegenDelay: 0,
    posture: 0,
    maxPosture: 100,
    playerStaggerTimer: 0,
    blocking: false,
    parryWindowTimer: 0,
    lockedTargetId: null,
    combatJuice: { nonce: 0, kind: 'hit', x: 0, y: 0, z: 0, nudgeX: 0, nudgeZ: 0 },
    threatIndicatorMode: initProfile.threatIndicatorMode ?? 'subtle',
    threats: [],
    lastKickNonce: 0,
    lastHeavyNonce: 0,
    skill1Cd: 0,
    skill2Cd: 0,
    ultCharge: 0,
    damageBuffTimer: 0,
    stoneStanceTimer: 0,
    speedBuffTimer: 0,
    lastSkillEvent: { nonce: 0, skillId: '', x: 0, y: 0, z: 0, yaw: 0 },
    previewCharacterId: initProfile.selectedCharacterId,
    previewSkillClip: null,
    playerNoiseRadius: 4,
    limp: false,
    bleedTimer: 0,
    shieldCharges: 0,
    inTallGrass: false,
    inWater: false,
    swimming: false,
    submerged: false,
    submergeHeld: false,
    swimStamina: 100,
    healChannel: null,

    meleeWeapon: 'staff',
    rangedWeapon: 'none',
    activeSlot: 'melee',
    consumables: ['bandage', 'rice_ball', null],
    lastRangedShot: { nonce: 0, weapon: 'bow', x: 0, y: 0, z: 0, yaw: 0 },

    loot: [],
    nearbyLootId: null,
    bridgeRopeHp: [2, 2],
    bridgeCut: false,
    brokenCrates: [],
    smokeClouds: [],

    aliveCount: 20,
    kills: 0,
    damageDealt: 0,
    placement: 20,
    xpEarned: 0,
    killFeed: [],
    fighters: [],
    spectateTargetId: null,
    currentZoneName: 'Spring Path',

    openCharacterSelect: () => {
      audioManager.playSfx('ui_click', 0.75);
      const sel = get().profile.selectedCharacterId;
      set({ phase: 'select', previewCharacterId: sel, previewSkillClip: null });
    },

    setPreviewCharacter: (id) => {
      audioManager.playSfx('ui_hover', 0.45, 0.04);
      set({ previewCharacterId: id, previewSkillClip: null });
    },

    setPreviewSkillClip: (clip) => set({ previewSkillClip: clip }),

    confirmCharacterToLobby: (id) => {
      const s = get();
      const def = getCharacterDef(id);
      if (!isCharacterUnlocked(def, s.profile)) return;
      audioManager.playSfx('quest_accept', 0.8);
      const nextProfile: BrProfileSave = {
        ...s.profile,
        selectedCharacterId: id,
        playerName: s.profile.playerName === getCharacterDef(s.profile.selectedCharacterId).name ? def.name : s.profile.playerName,
      };
      saveProfile(nextProfile);
      set({ profile: nextProfile, previewCharacterId: id, phase: 'lobby' });
    },

    openLobby: () => {
      audioManager.playSfx('ui_click', 0.75);
      const sel = get().profile.selectedCharacterId;
      set({ phase: 'select', previewCharacterId: sel, previewSkillClip: null });
    },

    closeBrToTitle: () => {
      audioManager.playSfx('ui_back', 0.7);
      // Small delay so victory stinger finishes cleanly before title music fades in
      setTimeout(() => {
        if (get().phase === 'none') {
          void audioManager.setMusicState('title', 1.5);
        }
      }, 450);
      set({ phase: 'none' });
    },

    setPlayerName: (raw) => {
      const playerName = raw.slice(0, 18);
      const next = { ...get().profile, playerName };
      saveProfile(next);
      set({ profile: next });
    },

    setDifficulty: (difficulty) => {
      audioManager.playSfx('ui_click', 0.6);
      const next = { ...get().profile, difficulty };
      saveProfile(next);
      set({ profile: next });
    },

    startCountdown: () => {
      audioManager.playSfx('ui_click', 0.85);
      const name = get().profile.playerName.trim() || 'Doge';
      const spawnIdx = Math.floor(Math.random() * SPAWN_SHRINES.length);
      const sp = SPAWN_SHRINES[spawnIdx];
      // Finale randomly lands near the Village (0, 0) or the Spring (0, 92) so High Pass & Bamboo Grove go first!
      const finaleAtSpring = Math.random() < 0.5;
      const nextCx = finaleAtSpring ? (Math.random() - 0.5) * 14 : (Math.random() - 0.5) * 18;
      const nextCz = finaleAtSpring ? 84 + (Math.random() - 0.5) * 16 : (Math.random() - 0.5) * 18;

      const charDef = getCharacterDef(get().profile.selectedCharacterId);
      trackEvent('br_match_start', {
        character: charDef.id,
        difficulty: get().profile.difficulty,
      });
      set({
        phase: 'countdown',
        rosterNames: [name, ...BOT_NAMES],
        countdownSec: 10,
        dropinSec: 5,
        matchElapsedSec: 0,
        playerSpawn: { x: sp.x, z: sp.z },
        zonePhase: 1,
        zoneStatus: 'waiting',
        zoneTimerSec: 60,
        zoneCenterX: 0,
        zoneCenterZ: 0,
        zoneRadius: BR_ARENA_RADIUS,
        nextZoneCenterX: nextCx,
        nextZoneCenterZ: nextCz,
        nextZoneRadius: 96,
        zoneDps: 1.0,
        hp: charDef.mods.maxHp,
        maxHp: charDef.mods.maxHp,
        armour: get().profile.trophyScarfUnlocked ? 20 : 0,
        armourTier: get().profile.trophyScarfUnlocked ? 'green' : 'none',
        stamina: 100,
        staminaRegenDelay: 0,
        posture: 0,
        playerStaggerTimer: 0,
        blocking: false,
        parryWindowTimer: 0,
        lockedTargetId: null,
        threats: [],
        skill1Cd: 0,
        skill2Cd: 0,
        ultCharge: 35,
        damageBuffTimer: 0,
        stoneStanceTimer: 0,
        speedBuffTimer: 0,
        playerNoiseRadius: 4,
        limp: false,
        bleedTimer: 0,
        shieldCharges: 0,
        inWater: false,
        swimming: false,
        submerged: false,
        submergeHeld: false,
        swimStamina: 100,
        healChannel: null,
        meleeWeapon: 'staff',
        rangedWeapon: 'none',
        activeSlot: 'melee',
        consumables: ['bandage', 'rice_ball', null],
        loot: generateInitialLoot(),
        nearbyLootId: null,
        bridgeRopeHp: [2, 2],
        bridgeCut: false,
        brokenCrates: [],
        smokeClouds: [],
        aliveCount: 20,
        kills: 0,
        damageDealt: 0,
        placement: 20,
        xpEarned: 0,
        killFeed: [],
        spectateTargetId: null,
      });
    },

    skipCountdown: () => {
      if (get().phase !== 'countdown') return;
      audioManager.playSfx('quest_accept', 0.8);
      void audioManager.startAmbience();
      void audioManager.setMusicState('none', 0.8);
      set({ phase: 'dropin', dropinSec: 5 });
    },

    tickLobbyAndZone: (dt) => {
      const s = get();
      if (s.phase === 'countdown') {
        const next = s.countdownSec - dt;
        if (next <= 0) {
          get().skipCountdown();
        } else {
          set({ countdownSec: next });
        }
        return;
      }

      if (s.phase === 'dropin') {
        const next = s.dropinSec - dt;
        if (next <= 0) {
          audioManager.playSfx('focus_activate', 0.75);
          void audioManager.setMusicState('none', 0.5);
          set({ phase: 'playing', dropinSec: 0 });
        } else {
          set({ dropinSec: next });
        }
        return;
      }

      if (s.phase !== 'playing' && s.phase !== 'spectating') return;

      // Expire old smoke clouds
      const now = Date.now();
      const activeSmoke = s.smokeClouds.filter((c) => c.expiresAt > now);

      // Process player bleed & heal channels while alive
      let hp = s.hp;
      let bleedTimer = s.bleedTimer;
      let limp = s.limp;
      let healChannel = s.healChannel;

      if (s.phase === 'playing') {
        if (bleedTimer > 0) {
          bleedTimer = Math.max(0, bleedTimer - dt);
          hp = Math.max(0, hp - 2.0 * dt);
        }
        if (healChannel) {
          const rate = healChannel.id === 'bandage' ? 20 / 3 : 40 / 5;
          hp = Math.min(s.maxHp, hp + rate * dt);
          const rem = healChannel.remaining - dt;
          if (rem <= 0) {
            if (healChannel.id === 'bandage') bleedTimer = 0;
            limp = false;
            healChannel = null;
          } else {
            healChannel = { ...healChannel, remaining: rem };
          }
        }
      }

      // Advance "The Pull" 3-phase shrinking crimson carpet zone (wait 60s -> shrink 40s x3 -> final 12m)
      let zonePhase = s.zonePhase;
      let zoneStatus = s.zoneStatus;
      let zoneTimerSec = s.zoneTimerSec - dt;
      let zoneRadius = s.zoneRadius;
      let zoneCenterX = s.zoneCenterX;
      let zoneCenterZ = s.zoneCenterZ;
      let nextZoneRadius = s.nextZoneRadius;
      let nextZoneCenterX = s.nextZoneCenterX;
      let nextZoneCenterZ = s.nextZoneCenterZ;
      let zoneDps = s.zoneDps;

      if (zoneStatus === 'shrinking') {
        const progress = Math.min(1, dt / Math.max(0.1, s.zoneTimerSec));
        zoneRadius += (nextZoneRadius - zoneRadius) * progress;
        zoneCenterX += (nextZoneCenterX - zoneCenterX) * progress;
        zoneCenterZ += (nextZoneCenterZ - zoneCenterZ) * progress;
      }

      if (zoneTimerSec <= 0) {
        if (zoneStatus === 'waiting') {
          zoneStatus = 'shrinking';
          zoneTimerSec = 40;
        } else {
          zoneRadius = nextZoneRadius;
          zoneCenterX = nextZoneCenterX;
          zoneCenterZ = nextZoneCenterZ;
          if (zonePhase < 3) {
            zonePhase = (zonePhase + 1) as 1 | 2 | 3;
            zoneStatus = 'waiting';
            zoneTimerSec = 60;
            zoneDps = zonePhase === 2 ? 2.5 : 5.0;
            nextZoneRadius = zonePhase === 2 ? 44 : 12;
            nextZoneCenterX = zoneCenterX + (Math.random() - 0.5) * 10;
            nextZoneCenterZ = zoneCenterZ + (Math.random() - 0.5) * 10;
          } else {
            zoneStatus = 'waiting';
            zoneTimerSec = 999;
          }
        }
      }

      set({
        matchElapsedSec: s.matchElapsedSec + dt,
        hp,
        bleedTimer,
        limp,
        healChannel,
        zonePhase,
        zoneStatus,
        zoneTimerSec,
        zoneRadius,
        zoneCenterX,
        zoneCenterZ,
        nextZoneRadius,
        nextZoneCenterX,
        nextZoneCenterZ,
        zoneDps,
        smokeClouds: activeSmoke.length !== s.smokeClouds.length ? activeSmoke : s.smokeClouds,
      });

      if (s.phase === 'playing' && hp <= 0) {
        get().damagePlayerBr(1, { attackerName: 'The Pull' });
      }
    },

    setBlocking: (active) => {
      const s = get();
      if (s.phase !== 'playing') return;
      if (active && (s.playerStaggerTimer > 0 || s.swimming)) return;
      if (active && !s.blocking) {
        const charDef = getCharacterDef(s.profile.selectedCharacterId);
        // First parryWindowSec of raising guard is the timed Parry window!
        set({ blocking: true, parryWindowTimer: charDef.mods.parryWindowSec });
      } else if (!active && s.blocking) {
        set({ blocking: false, parryWindowTimer: 0 });
      }
    },

    spendStamina: () => true,

    tickCombatResources: (dt) => {
      const s = get();
      if (s.phase !== 'playing') return;
      const playerStaggerTimer = Math.max(0, s.playerStaggerTimer - dt);
      const parryWindowTimer = Math.max(0, s.parryWindowTimer - dt);
      const blocking = playerStaggerTimer > 0 || s.swimming ? false : s.blocking;

      // Swim stamina drains slowly while swimming; recovers quickly on dry land or shallow water.
      // At zero swim stamina: sink slowly & take gentle non-lethal damage (clamped to min 1 HP: no drowning kills in v1).
      let swimStamina = s.swimStamina;
      let hp = s.hp;
      if (s.swimming) {
        const drainRate = s.submerged ? 14.0 : 7.5;
        swimStamina = Math.max(0, swimStamina - drainRate * dt);
        if (swimStamina <= 0 && hp > 1) {
          hp = Math.max(1, hp - 3.5 * dt);
        }
      } else if (swimStamina < 100) {
        swimStamina = Math.min(100, swimStamina + 28.0 * dt);
      }

      const posture =
        playerStaggerTimer <= 0 && s.posture > 0
          ? Math.max(0, s.posture - (blocking ? 7 : 18) * dt)
          : s.posture;

      const skill1Cd = Math.max(0, s.skill1Cd - dt);
      const skill2Cd = Math.max(0, s.skill2Cd - dt);
      const ultCharge = Math.min(100, s.ultCharge + 1.8 * dt);
      const damageBuffTimer = Math.max(0, s.damageBuffTimer - dt);
      const stoneStanceTimer = Math.max(0, s.stoneStanceTimer - dt);
      const speedBuffTimer = Math.max(0, s.speedBuffTimer - dt);

      if (
        posture !== s.posture ||
        playerStaggerTimer !== s.playerStaggerTimer ||
        parryWindowTimer !== s.parryWindowTimer ||
        blocking !== s.blocking ||
        Math.abs(swimStamina - s.swimStamina) > 0.05 ||
        hp !== s.hp ||
        skill1Cd !== s.skill1Cd ||
        skill2Cd !== s.skill2Cd ||
        Math.floor(ultCharge) !== Math.floor(s.ultCharge) ||
        damageBuffTimer !== s.damageBuffTimer ||
        stoneStanceTimer !== s.stoneStanceTimer ||
        speedBuffTimer !== s.speedBuffTimer
      ) {
        set({
          posture,
          playerStaggerTimer,
          parryWindowTimer,
          blocking,
          swimStamina,
          hp,
          skill1Cd,
          skill2Cd,
          ultCharge,
          damageBuffTimer,
          stoneStanceTimer,
          speedBuffTimer,
        });
      }
    },

    triggerCharacterSkill: (slot, px, py, pz, yaw) => {
      const s = get();
      if (s.phase !== 'playing' || s.playerStaggerTimer > 0) return;
      const charDef = getCharacterDef(s.profile.selectedCharacterId);
      const skill = charDef.skills[slot - 1];
      if (!skill) return;

      if (slot === 1 && s.skill1Cd > 0) return;
      if (slot === 2 && s.skill2Cd > 0) return;
      if (slot === 3 && s.ultCharge < 100) return;

      const patch: Partial<BrState> = {
        lastSkillEvent: { nonce: s.lastSkillEvent.nonce + 1, skillId: skill.id, x: px, y: py, z: pz, yaw },
      };
      if (slot === 1) patch.skill1Cd = skill.cooldownSec;
      if (slot === 2) patch.skill2Cd = skill.cooldownSec;
      if (slot === 3) patch.ultCharge = 0;

      // Apply immediate store-level skill effects
      if (skill.id === 'lantern_smoke' || skill.id === 'swamp_step') {
        audioManager.playSfx('enemy_defeat_paper', 0.85);
        patch.smokeClouds = [
          ...s.smokeClouds,
          { id: smokeSeq++, x: px, y: py + 0.8, z: pz, radius: 5.2, expiresAt: Date.now() + 5500 },
        ];
        if (skill.id === 'swamp_step') patch.speedBuffTimer = 5.0;
      } else if (skill.id === 'paper_stars') {
        audioManager.playSfx('paper_throw', 0.9);
        patch.lastRangedShot = { nonce: s.lastRangedShot.nonce + 1, weapon: 'paper_stars', x: px, y: py, z: pz, yaw };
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

    addPlayerPosture: (amount) => {
      const s = get();
      if (s.phase !== 'playing') return;
      const next = Math.min(s.maxPosture, s.posture + amount);
      if (next >= s.maxPosture) {
        audioManager.playSfx('player_hurt', 0.9);
        set({ posture: 0, playerStaggerTimer: 0.55, blocking: false, parryWindowTimer: 0 });
      } else {
        set({ posture: next });
      }
    },

    toggleLockOn: (px, pz, yaw) => {
      const s = get();
      if (s.phase !== 'playing') return;
      if (s.lockedTargetId) {
        set({ lockedTargetId: null });
        return;
      }
      const fwdX = Math.sin(yaw);
      const fwdZ = Math.cos(yaw);
      let bestId: string | null = null;
      let bestScore = Infinity;
      for (const f of s.fighters) {
        if (f.isPlayer || !f.alive) continue;
        const dx = f.x - px;
        const dz = f.z - pz;
        const d = Math.hypot(dx, dz);
        if (d > 18.0 || d < 0.2) continue;
        const dot = (dx * fwdX + dz * fwdZ) / d;
        // Prefer targets roughly in front, weighted by distance
        const score = d * (1.35 - Math.max(-0.5, dot) * 0.65);
        if (score < bestScore) {
          bestScore = score;
          bestId = f.id;
        }
      }
      if (bestId) {
        audioManager.playSfx('ui_click', 0.45);
        set({ lockedTargetId: bestId });
      }
    },

    clearLockOn: () => {
      if (get().lockedTargetId !== null) set({ lockedTargetId: null });
    },

    emitCombatJuice: (kind, x, y, z, nudgeX = 0, nudgeZ = 0) => {
      set((s) => ({
        combatJuice: {
          nonce: s.combatJuice.nonce + 1,
          kind,
          x,
          y,
          z,
          nudgeX,
          nudgeZ,
        },
      }));
    },

    notifyCombatActivity: () => {
      // Gameplay remains music-free per user direction
    },

    setThreatIndicatorMode: (threatIndicatorMode) => {
      const next = { ...get().profile, threatIndicatorMode };
      saveProfile(next);
      set({ profile: next, threatIndicatorMode });
    },

    setThreats: (threats) => set({ threats }),

    triggerKick: () => set((s) => ({ lastKickNonce: s.lastKickNonce + 1 })),

    triggerHeavyStrike: () => set((s) => ({ lastHeavyNonce: s.lastHeavyNonce + 1 })),

    setPlayerNoiseRadius: (playerNoiseRadius) => {
      if (Math.abs(get().playerNoiseRadius - playerNoiseRadius) > 0.5) {
        set({ playerNoiseRadius });
      }
    },

    setActiveSlot: (activeSlot) => {
      if (activeSlot === 'ranged' && get().rangedWeapon === 'none') return;
      audioManager.playSfx('ui_click', 0.5);
      set({ activeSlot });
    },

    fireRangedShot: (x, y, z, yaw) => {
      const rw = get().rangedWeapon;
      if (rw === 'none') return;
      audioManager.playSfx(rw === 'bow' ? 'staff_swing' : 'paper_throw', 0.8);
      set((s) => ({
        lastRangedShot: { nonce: s.lastRangedShot.nonce + 1, weapon: rw, x, y, z, yaw },
      }));
    },

    useConsumableSlot: (idx, px, py, pz) => {
      const s = get();
      if (s.phase !== 'playing') return;
      const item = s.consumables[idx];
      if (!item) return;
      const nextCons: [ConsumableId | null, ConsumableId | null, ConsumableId | null] = [...s.consumables] as [
        ConsumableId | null,
        ConsumableId | null,
        ConsumableId | null,
      ];
      nextCons[idx] = null;

      if (item === 'rice_ball') {
        audioManager.playSfx('pickup', 0.8);
        set({ consumables: nextCons, hp: Math.min(s.maxHp, s.hp + 15), limp: false });
      } else if (item === 'bandage') {
        audioManager.playSfx('ui_click', 0.7);
        set({
          consumables: nextCons,
          bleedTimer: 0,
          healChannel: { id: 'bandage', remaining: 3.0, total: 3.0 },
        });
      } else if (item === 'tea') {
        audioManager.playSfx('ui_click', 0.7);
        set({
          consumables: nextCons,
          healChannel: { id: 'tea', remaining: 5.0, total: 5.0 },
        });
      } else if (item === 'shield_scroll') {
        audioManager.playSfx('focus_activate', 0.75);
        set({ consumables: nextCons, shieldCharges: s.shieldCharges + 1 });
      } else if (item === 'smoke_bomb') {
        audioManager.playSfx('enemy_defeat_paper', 0.8);
        set({
          consumables: nextCons,
          smokeClouds: [
            ...s.smokeClouds,
            { id: smokeSeq++, x: px, y: py + 0.8, z: pz, radius: 4.5, expiresAt: Date.now() + 5000 },
          ],
        });
      } else if (item === 'focus_scroll') {
        audioManager.playSfx('focus_activate', 0.85);
        set({ consumables: nextCons });
      }
    },

    pickupNearbyLoot: () => {
      const s = get();
      if (!s.nearbyLootId || s.swimming) return;
      const item = s.loot.find((l) => l.uid === s.nearbyLootId && !l.taken);
      if (!item) return;
      audioManager.playSfx('pickup', 0.85);

      const nextLoot = s.loot.map((l) => (l.uid === item.uid ? { ...l, taken: true } : l));
      const patch: Partial<BrState> = { loot: nextLoot, nearbyLootId: null };

      if (item.kind.category === 'melee') {
        patch.meleeWeapon = item.kind.id;
        patch.activeSlot = 'melee';
      } else if (item.kind.category === 'ranged') {
        patch.rangedWeapon = item.kind.id;
      } else if (item.kind.category === 'armour') {
        const tier = item.kind.tier;
        if (ARMOUR_MAX[tier] >= s.armour) {
          patch.armourTier = tier;
          patch.armour = ARMOUR_MAX[tier];
        }
      } else if (item.kind.category === 'consumable') {
        const nextC: [ConsumableId | null, ConsumableId | null, ConsumableId | null] = [...s.consumables] as [
          ConsumableId | null,
          ConsumableId | null,
          ConsumableId | null,
        ];
        const emptyIdx = nextC.findIndex((c) => c === null);
        nextC[emptyIdx >= 0 ? emptyIdx : 2] = item.kind.id;
        patch.consumables = nextC;
      }
      set(patch);
    },

    dropLootAt: (x, y, z) => {
      const uid = `drop_${Date.now()}_${Math.floor(Math.random() * 999)}`;
      const drop: LootItem = {
        uid,
        x,
        y: y + 0.35,
        z,
        rarity: 'blue',
        kind:
          Math.random() < 0.5
            ? { category: 'consumable', id: 'tea', label: 'Herbal Tea (+40)' }
            : { category: 'armour', tier: 'blue', label: 'Blue Scarf (+40)' },
        taken: false,
      };
      set((s) => ({ loot: [...s.loot, drop] }));
    },

    setNearbyLootId: (nearbyLootId) => {
      if (get().nearbyLootId !== nearbyLootId) set({ nearbyLootId });
    },

    setEnvStatus: (inTallGrass, inWater, currentZoneName) => {
      const s = get();
      if (s.inTallGrass !== inTallGrass || s.inWater !== inWater || s.currentZoneName !== currentZoneName) {
        set({ inTallGrass, inWater, currentZoneName });
      }
    },

    setSwimState: (swimming, submerged) => {
      const s = get();
      if (s.swimming !== swimming || s.submerged !== submerged) {
        const patch: Partial<BrState> = { swimming, submerged };
        if (swimming) {
          patch.blocking = false;
          patch.parryWindowTimer = 0;
          patch.nearbyLootId = null;
          // Deep water clears bleed / burn state
          if (s.bleedTimer > 0) patch.bleedTimer = 0;
        }
        set(patch);
      }
    },

    setSubmergeHeld: (submergeHeld) => {
      if (get().submergeHeld !== submergeHeld) set({ submergeHeld });
    },

    damagePlayerBr: (amount, opts) => {
      const s = get();
      if (s.phase !== 'playing') return;

      // Shield scroll absorbs one hit completely!
      if (s.shieldCharges > 0 && opts?.attackerName !== 'The Pull') {
        audioManager.playSfx('focus_end', 0.8);
        set({ shieldCharges: s.shieldCharges - 1 });
        return;
      }

      // Tea heal channel is interrupted by taking damage
      const healChannel = s.healChannel?.id === 'tea' ? null : s.healChannel;

      const charDef = getCharacterDef(s.profile.selectedCharacterId);
      const stoneMult = s.stoneStanceTimer > 0 ? 0.5 : 1.0;
      let remDmg =
        opts?.attackerName === 'The Pull'
          ? amount
          : Math.max(1, Math.round(amount * charDef.mods.damageTakenMult * stoneMult));
      let armour = s.armour;
      if (armour > 0 && opts?.attackerName !== 'The Pull') {
        const absorbed = Math.min(armour, remDmg);
        armour -= absorbed;
        remDmg -= absorbed;
      }
      const hp = Math.max(0, s.hp - remDmg);
      const limp = false;
      const bleedTimer = opts?.causesBleed ? 6.0 : s.bleedTimer;

      if (opts?.attackerName !== 'The Pull') {
        audioManager.playSfx('player_hurt', 0.85);
      }

      if (hp <= 0) {
        audioManager.playSfx('player_defeat', 0.9);
        const killer = opts?.attackerName || 'The Pull';
        const feed: KillFeedEntry = {
          id: killFeedSeq++,
          text: `${killer} defeated ${s.profile.playerName}`,
          ts: Date.now(),
        };
        const aliveBot = s.fighters.find((f) => !f.isPlayer && f.alive);
        set({
          hp: 0,
          armour,
          healChannel: null,
          killFeed: [feed, ...s.killFeed].slice(0, 4),
          spectateTargetId: aliveBot?.id ?? null,
        });
        finalizeResult(Math.max(2, s.aliveCount));
      } else {
        set({ hp, armour, limp, bleedTimer, healChannel });
      }
    },

    addDamageDealt: (amount) =>
      set((s) => ({
        damageDealt: s.damageDealt + Math.round(amount),
        ultCharge: Math.min(100, s.ultCharge + amount * 0.45),
      })),

    recordKill: (killerName, victimName, killerIsPlayer) => {
      const s = get();
      const nextAlive = Math.max(1, s.aliveCount - 1);
      const feed: KillFeedEntry = {
        id: killFeedSeq++,
        text: `${killerName} defeated ${victimName}`,
        ts: Date.now(),
      };
      set({
        aliveCount: nextAlive,
        kills: killerIsPlayer ? s.kills + 1 : s.kills,
        killFeed: [feed, ...s.killFeed].slice(0, 4),
      });
      if (nextAlive === 1 && s.phase === 'playing') {
        finalizeResult(1);
      }
    },

    hitBridgeRope: (postIdx) => {
      const s = get();
      if (s.bridgeCut) return;
      const nextHp: [number, number] = [s.bridgeRopeHp[0], s.bridgeRopeHp[1]];
      nextHp[postIdx] = Math.max(0, nextHp[postIdx] - 1);
      const cut = nextHp[0] === 0 && nextHp[1] === 0;
      audioManager.playSfx(cut ? 'staff_slam' : 'staff_hit', 0.9);
      const feed = cut
        ? [{ id: killFeedSeq++, text: 'The Bridge ropes snapped!', ts: Date.now() }, ...s.killFeed].slice(0, 4)
        : s.killFeed;
      set({ bridgeRopeHp: nextHp, bridgeCut: cut, killFeed: feed });
    },

    breakCrate: (crateId) => {
      const s = get();
      if (s.brokenCrates.includes(crateId)) return;
      audioManager.playSfx('staff_slam', 0.8);
      set({ brokenCrates: [...s.brokenCrates, crateId] });
    },

    syncFighters: (fighters) => set({ fighters }),

    skipSpectateToResult: () => {
      audioManager.playSfx('ui_click', 0.7);
      set({ phase: 'result' });
    },

    resetProfile: () => {
      const fresh = { ...DEFAULT_PROFILE };
      try {
        localStorage.removeItem(PROFILE_KEY);
      } catch {
        // ignore
      }
      saveProfile(fresh);
      set({
        profile: fresh,
        phase: 'none',
        lockedTargetId: null,
      });
    },
  };
});
