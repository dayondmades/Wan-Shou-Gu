// Battle Royale ("The Pull") shared types & constants

import type { CharacterId } from './characters';

export type BrDifficulty = 'easy' | 'normal' | 'hard';
export type BrMatchPhase = 'none' | 'select' | 'lobby' | 'countdown' | 'dropin' | 'playing' | 'spectating' | 'result';
export type PaperHandsTier = 'grunt' | 'veteran' | 'elite';
export type BotPersonality = 'aggressive' | 'cautious' | 'cowardly' | 'opportunist';
export type ThreatIndicatorMode = 'off' | 'subtle' | 'clear';

export interface ThreatIndicator {
  id: string;
  angleRad: number; // relative to player camera forward (0 = ahead, PI = behind, +right/-left)
  dist: number;
  tier: 'far' | 'near' | 'close';
  worldX: number;
  worldZ: number;
  onScreen: boolean;
}

export type MeleeWeaponId = 'staff' | 'blade';
export type RangedWeaponId = 'none' | 'bow' | 'paper_stars';
export type ConsumableId = 'bandage' | 'tea' | 'rice_ball' | 'shield_scroll' | 'smoke_bomb' | 'focus_scroll';
export type ArmourTier = 'none' | 'green' | 'blue' | 'silver';
export type LootRarity = 'white' | 'green' | 'blue' | 'gold';

export type LootKind =
  | { category: 'melee'; id: MeleeWeaponId; label: string }
  | { category: 'ranged'; id: Exclude<RangedWeaponId, 'none'>; label: string }
  | { category: 'armour'; tier: Exclude<ArmourTier, 'none'>; label: string }
  | { category: 'consumable'; id: ConsumableId; label: string };

export interface LootItem {
  uid: string;
  x: number;
  y: number;
  z: number;
  rarity: LootRarity;
  kind: LootKind;
  taken: boolean;
}

export interface KillFeedEntry {
  id: number;
  text: string;
  ts: number;
}

export interface SmokeCloud {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  expiresAt: number;
}

export interface BrFighterSummary {
  id: string;
  name: string;
  tier: PaperHandsTier;
  isPlayer: boolean;
  alive: boolean;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  armour: number;
  posture: number;
  maxPosture: number;
  staggered: boolean;
  blocking: boolean;
  kills: number;
}

export interface BrProfileSave {
  playerName: string;
  bestPlacement: number | null;
  wins: number;
  matchesPlayed: number;
  totalKills: number;
  difficulty: BrDifficulty;
  trophyScarfUnlocked: boolean;
  threatIndicatorMode?: ThreatIndicatorMode;
  selectedCharacterId: CharacterId;
}

export const ARMOUR_MAX: Record<ArmourTier, number> = {
  none: 0,
  green: 20,
  blue: 40,
  silver: 60,
};

export const RARITY_COLOR: Record<LootRarity, string> = {
  white: '#ece6d8',
  green: '#5cd68d',
  blue: '#5ba8ff',
  gold: '#e8bd5a',
};

export const BOT_NAMES: string[] = [
  'Paper Grunt I',
  'Paper Grunt II',
  'Paper Grunt III',
  'Paper Grunt IV',
  'Paper Grunt V',
  'Paper Grunt VI',
  'Paper Grunt VII',
  'Paper Grunt VIII',
  'Paper Grunt IX',
  'Paper Grunt X',
  'Ash Veteran I',
  'Ash Veteran II',
  'Ash Veteran III',
  'Ash Veteran IV',
  'Ash Veteran V',
  'Ash Veteran VI',
  'Crimson Elite I',
  'Crimson Elite II',
  'Crimson Elite III',
];
