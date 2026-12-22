export type CampaignZoneId =
  | 'village'
  | 'spring'
  | 'bamboo'
  | 'waterfall'
  | 'bridge'
  | 'mill'
  | 'highpass';

export type CampaignObjectiveType =
  | 'defend'
  | 'collect'
  | 'stealth'
  | 'boss'
  | 'timed_climb'
  | 'escort';

export type CampaignEnemyKind =
  | 'paper_slasher'
  | 'paper_thrower'
  | 'night_crane'
  | 'lady_mint'
  | 'jade_wolf'
  | 'iron_monk'
  | 'auditor'
  | 'iron_abbot';

export type CampaignFlagKey = 'mercy' | 'trust' | 'greed' | 'honor';

export interface CampaignEnemySpawn {
  id: string;
  name: string;
  kind: CampaignEnemyKind;
  tier: 'grunt' | 'veteran' | 'elite' | 'boss';
  x: number;
  z: number;
  hp: number;
  wave?: 1 | 2 | 3;
  sectionIndex?: number;
  patrolRadius?: number;
  rooftop?: boolean;
}

export interface CampaignCollectible {
  id: string;
  label: string;
  secretLine: string;
  x: number;
  z: number;
}

export interface CampaignSectionDef {
  id: string;
  title: string;
  objectiveLabel: string;
  checkpoint: { x: number; z: number; yaw: number };
  triggerRadius: number;
  requiresClearEnemies?: boolean;
}

export interface CampaignBambooHideZone {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface CampaignBonusGoal {
  id: string;
  text: string;
  kind: 'time_under' | 'damage_under' | 'stealth_clean' | 'no_buyout' | 'defeat_count' | 'no_damage' | 'no_kill';
  target: number;
}

export interface CampaignTwist {
  trigger: 'half_enemies' | 'collect_3' | 'shrine_near' | 'boss_half_hp' | 'gate_2' | 'wave_3' | 'escort_mid';
  speaker: string;
  event: string;
}

export interface CampaignChoiceOption {
  id: string;
  label: string;
  subtext: string;
  setFlag: CampaignFlagKey;
  delta: number;
  outroOverride?: string;
}

export interface CampaignChoice {
  trigger: 'on_complete' | 'boss_half_hp';
  speaker: string;
  text: string;
  options: CampaignChoiceOption[];
}

export interface CampaignLine {
  speaker: string;
  text: string;
}

export interface CampaignFighterReaction {
  intro?: string;
  outro?: string;
  shrineTwinLine?: string;
}

export interface CampaignReward {
  title?: string;
  unlockCharacterId?: string;
  summary: string;
}

export interface CampaignMissionDef {
  id: string;
  code: string;
  chapter: number;
  title: string;
  zone: CampaignZoneId;
  zoneLabel: string;
  mapPos: { x: number; y: number };
  playable: boolean;
  requiresMissionId: string | null;
  objectiveType: CampaignObjectiveType;
  objectiveLabel: string;
  storyOneLiner: string;
  spawn: { x: number; z: number; yaw: number };
  zoneCircle: { x: number; z: number; radius: number };
  sections?: CampaignSectionDef[];
  tallBambooZones?: CampaignBambooHideZone[];
  hiddenLoreStone?: { id: string; label: string; text: string; x: number; z: number };
  pepeShrine?: { x: number; z: number; yaw: number; lines: CampaignLine[] };
  bossCinematic?: { triggerX: number; triggerZ: number; triggerRadius: number; lines: CampaignLine[] };
  escortGoal?: { x: number; z: number; label: string };
  timeLimitSec?: number;
  enemies: CampaignEnemySpawn[];
  collectibles?: CampaignCollectible[];
  shrineTarget?: { x: number; z: number; label: string };
  bonusGoals: [CampaignBonusGoal, CampaignBonusGoal];
  twist: CampaignTwist;
  choice?: CampaignChoice;
  introLines: CampaignLine[];
  outroLines: CampaignLine[];
  fighterLines?: Record<string, CampaignFighterReaction>;
  rewards: CampaignReward;
}

export interface CampaignChapterData {
  chapter: number;
  name: string;
  subtitle: string;
  missions: CampaignMissionDef[];
}
