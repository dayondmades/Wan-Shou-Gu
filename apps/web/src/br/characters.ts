export type CharacterId = 'ronin' | 'pepe' | 'bonk' | 'pengu' | 'popcat';

/** Flip to true to unlock all 5 characters immediately for testing. */
export const UNLOCK_ALL = false;

export type SkillIconId =
  | 'staff'
  | 'parry'
  | 'focus'
  | 'stars'
  | 'smoke'
  | 'swim'
  | 'bonk'
  | 'homerun'
  | 'cry'
  | 'ice_slide'
  | 'stone'
  | 'frost'
  | 'pop_combo'
  | 'pounce'
  | 'screech';

export interface CharacterSkill {
  id: string;
  name: string;
  icon: SkillIconId;
  cooldownSec: number;
  isUltimate?: boolean;
  previewClip: 'strike_1' | 'strike_2' | 'strike_3' | 'duck_slide' | 'much_focus' | 'kick' | 'swim' | 'jump';
  description: string;
}

export interface CharacterStatsDisplay {
  health: number; // 1-10
  speed: number; // 1-10
  power: number; // 1-10
  defence: number; // 1-10
  stealth: number; // 1-10
}

export interface CharacterModifiers {
  maxHp: number;
  moveSpeedMult: number;
  damageMult: number;
  damageTakenMult: number;
  parryWindowSec: number;
  swimSpeedMult: number;
  stealthNoiseMult: number;
  guardBreakBonus: number;
  dodgeCooldownMult: number;
}

export interface CharacterDef {
  id: CharacterId;
  name: string;
  title: string;
  tip: string;
  passiveName: string;
  passiveDesc: string;
  modelUrl: string;
  modelReady: boolean;
  portraitUrl: string;
  accentColor: string;
  stats: CharacterStatsDisplay;
  mods: CharacterModifiers;
  skills: [CharacterSkill, CharacterSkill, CharacterSkill];
  unlockRule: {
    type: 'default' | 'matches' | 'kills';
    target: number;
    hint: string;
  };
}

export const BR_CHARACTERS: CharacterDef[] = [
  {
    id: 'ronin',
    name: 'Doge',
    title: 'The Wandering Blade',
    tip: 'Balanced fighter — punish aggressive foes with timed parries and crisp 3-hit staff chains.',
    passiveName: 'Steady Footing',
    passiveDesc: 'Balanced health, speed, and generous parry timing.',
    modelUrl: '/models/char-ronin.glb',
    modelReady: true,
    portraitUrl: '/art/characters/ronin.webp',
    accentColor: '#c9a45c',
    stats: { health: 6, speed: 6, power: 6, defence: 6, stealth: 5 },
    mods: {
      maxHp: 100,
      moveSpeedMult: 1.0,
      damageMult: 1.0,
      damageTakenMult: 1.0,
      parryWindowSec: 0.24,
      swimSpeedMult: 1.0,
      stealthNoiseMult: 1.0,
      guardBreakBonus: 1.0,
      dodgeCooldownMult: 1.0,
    },
    skills: [
      {
        id: 'staff_combo',
        name: 'Staff Combo',
        icon: 'staff',
        cooldownSec: 7,
        previewClip: 'strike_2',
        description: 'Rapid double staff sweep that lunges forward and builds posture damage.',
      },
      {
        id: 'counter_parry',
        name: 'Counter Parry',
        icon: 'parry',
        cooldownSec: 10,
        previewClip: 'much_focus',
        description: 'Brief golden guard stance that auto-parries the next blow and staggers.',
      },
      {
        id: 'focus_surge',
        name: 'Focus Surge',
        icon: 'focus',
        cooldownSec: 0,
        isUltimate: true,
        previewClip: 'strike_3',
        description: 'Ultimate: unleash a shockwave slam that knocks back and breaks nearby guards.',
      },
    ],
    unlockRule: { type: 'default', target: 0, hint: 'Unlocked by default' },
  },
  {
    id: 'pepe',
    name: 'Pepe',
    title: 'The Ghost Frog',
    tip: 'Fastest swimmer and silent stalker — strike from mist and disappear into water or grass.',
    passiveName: 'Swamp Step',
    passiveDesc: 'Swims 45% faster and stays quiet in tall grass and water.',
    modelUrl: '/models/char-pepe.glb',
    modelReady: true,
    portraitUrl: '/art/characters/pepe.webp',
    accentColor: '#66a85a',
    stats: { health: 4, speed: 9, power: 5, defence: 3, stealth: 9 },
    mods: {
      maxHp: 85,
      moveSpeedMult: 1.14,
      damageMult: 0.92,
      damageTakenMult: 1.12,
      parryWindowSec: 0.20,
      swimSpeedMult: 1.45,
      stealthNoiseMult: 0.55,
      guardBreakBonus: 0.9,
      dodgeCooldownMult: 0.85,
    },
    skills: [
      {
        id: 'paper_stars',
        name: 'Paper Stars',
        icon: 'stars',
        cooldownSec: 6,
        previewClip: 'strike_1',
        description: 'Fling a fan of razor-folded paper stars straight ahead.',
      },
      {
        id: 'lantern_smoke',
        name: 'Lantern Smoke',
        icon: 'smoke',
        cooldownSec: 12,
        previewClip: 'duck_slide',
        description: 'Drop a dense smoke cloud at your feet to break enemy line of sight.',
      },
      {
        id: 'swamp_step',
        name: 'Swamp Surge',
        icon: 'swim',
        cooldownSec: 0,
        isUltimate: true,
        previewClip: 'swim',
        description: 'Ultimate: vanish in mist with a burst of speed and silent footsteps for 5 s.',
      },
    ],
    unlockRule: { type: 'default', target: 0, hint: 'Unlocked by default' },
  },
  {
    id: 'bonk',
    name: 'Bonk',
    title: 'The Bat of Doom',
    tip: 'Crushes blocking enemies — commit to heavy overhead swings and send rivals flying.',
    passiveName: 'Heavy Hand',
    passiveDesc: 'Strikes deal 40% extra posture damage and shatter blocks.',
    modelUrl: '/models/char-bonk.glb',
    modelReady: true,
    portraitUrl: '/art/characters/bonk.webp',
    accentColor: '#c7483b',
    stats: { health: 7, speed: 5, power: 9, defence: 4, stealth: 3 },
    mods: {
      maxHp: 112,
      moveSpeedMult: 0.95,
      damageMult: 1.24,
      damageTakenMult: 1.04,
      parryWindowSec: 0.19,
      swimSpeedMult: 0.92,
      stealthNoiseMult: 1.25,
      guardBreakBonus: 1.45,
      dodgeCooldownMult: 1.1,
    },
    skills: [
      {
        id: 'overhead_bonk',
        name: 'Overhead Bonk',
        icon: 'bonk',
        cooldownSec: 8,
        previewClip: 'strike_3',
        description: 'Heavy crushing slam that breaks guard and staggers targets.',
      },
      {
        id: 'home_run',
        name: 'Home Run',
        icon: 'homerun',
        cooldownSec: 11,
        previewClip: 'kick',
        description: 'Wide bat swing with huge knockback that sends foes tumbling.',
      },
      {
        id: 'battle_cry',
        name: 'Battle Cry',
        icon: 'cry',
        cooldownSec: 0,
        isUltimate: true,
        previewClip: 'much_focus',
        description: 'Ultimate: fierce roar granting +35% attack damage for 6 seconds.',
      },
    ],
    unlockRule: { type: 'default', target: 0, hint: 'Unlocked by default' },
  },
  {
    id: 'pengu',
    name: 'Pengu',
    title: 'The Cold Monk',
    tip: 'Immovable glacier — glide across battlefields on ice and outlast foes with Stone Stance.',
    passiveName: 'Snow Stride',
    passiveDesc: 'Moves at full speed on snow/ice and takes 15% less incoming damage.',
    modelUrl: '/models/char-pengu.glb',
    modelReady: true,
    portraitUrl: '/art/characters/pengu.webp',
    accentColor: '#6bb4cf',
    stats: { health: 8, speed: 4, power: 6, defence: 8, stealth: 5 },
    mods: {
      maxHp: 122,
      moveSpeedMult: 0.92,
      damageMult: 0.98,
      damageTakenMult: 0.85,
      parryWindowSec: 0.25,
      swimSpeedMult: 1.2,
      stealthNoiseMult: 0.95,
      guardBreakBonus: 1.1,
      dodgeCooldownMult: 1.0,
    },
    skills: [
      {
        id: 'ice_slide',
        name: 'Ice Slide',
        icon: 'ice_slide',
        cooldownSec: 7,
        previewClip: 'duck_slide',
        description: 'Long frost dash across any ground with brief invulnerability.',
      },
      {
        id: 'stone_stance',
        name: 'Stone Stance',
        icon: 'stone',
        cooldownSec: 12,
        previewClip: 'much_focus',
        description: 'Brace for 4 seconds, cutting all incoming damage in half.',
      },
      {
        id: 'frost_staff',
        name: 'Frost Staff',
        icon: 'frost',
        cooldownSec: 0,
        isUltimate: true,
        previewClip: 'strike_3',
        description: 'Ultimate: chill shockwave that damages and slows nearby Paper Hands.',
      },
    ],
    unlockRule: { type: 'matches', target: 3, hint: 'Play 3 matches to unlock' },
  },
  {
    id: 'popcat',
    name: 'Popcat',
    title: 'The Pop Menace',
    tip: 'Blistering speed and relentless chain strikes — never stand still.',
    passiveName: 'Nine Lives',
    passiveDesc: 'Fastest sprint and cheap, rapid dodges.',
    modelUrl: '/models/char-popcat.glb',
    modelReady: true,
    portraitUrl: '/art/characters/popcat.webp',
    accentColor: '#d99e5b',
    stats: { health: 3, speed: 10, power: 6, defence: 2, stealth: 6 },
    mods: {
      maxHp: 78,
      moveSpeedMult: 1.20,
      damageMult: 0.96,
      damageTakenMult: 1.18,
      parryWindowSec: 0.20,
      swimSpeedMult: 0.88,
      stealthNoiseMult: 0.82,
      guardBreakBonus: 0.85,
      dodgeCooldownMult: 0.72,
    },
    skills: [
      {
        id: 'pop_combo',
        name: 'Pop Combo',
        icon: 'pop_combo',
        cooldownSec: 6,
        previewClip: 'strike_2',
        description: 'Blistering multi-hit paw flurry.',
      },
      {
        id: 'pounce',
        name: 'Pounce',
        icon: 'pounce',
        cooldownSec: 9,
        previewClip: 'jump',
        description: 'Explosive forward leap attack.',
      },
      {
        id: 'screech',
        name: 'Screech',
        icon: 'screech',
        cooldownSec: 0,
        isUltimate: true,
        previewClip: 'much_focus',
        description: 'Ultimate: ear-splitting shout that stuns nearby enemies.',
      },
    ],
    unlockRule: { type: 'kills', target: 10, hint: 'Reach 10 total kills to unlock' },
  },
];

export function getCharacterDef(id: CharacterId): CharacterDef {
  return BR_CHARACTERS.find((c) => c.id === id) ?? BR_CHARACTERS[0];
}

export function isCharacterUnlocked(
  char: CharacterDef,
  stats: { matchesPlayed: number; totalKills: number }
): boolean {
  if (!char.modelReady) return false;
  if (UNLOCK_ALL) return true;
  if (char.unlockRule.type === 'default') return true;
  try {
    const raw = localStorage.getItem('wan_shou_gu_campaign_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as { unlockedFighters?: string[] };
      if (parsed.unlockedFighters?.includes(char.id)) return true;
    }
  } catch {
    // ignore storage errors
  }
  if (char.unlockRule.type === 'matches') return stats.matchesPlayed >= char.unlockRule.target;
  if (char.unlockRule.type === 'kills') return stats.totalKills >= char.unlockRule.target;
  return false;
}
