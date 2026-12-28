// Skill catalogue and XP curves. Pure JS — no DOM, no React.

export const MAX_SKILL_LEVEL = 99;
export const MAX_CHAR_LEVEL = 60;

export const SKILLS = {
  // Combat skills
  attack: {
    id: 'attack',
    name: 'Attack',
    icon: '⚔️',
    group: 'Combat',
    color: '#f59e0b',
    desc: 'Melee precision. Trained by melee auto-attacks and weapon strikes. Each level adds a little damage.',
  },
  strength: {
    id: 'strength',
    name: 'Strength',
    icon: '💪',
    group: 'Combat',
    color: '#ef4444',
    desc: 'Raw power. Trained by heavy warrior and rogue abilities.',
  },
  defense: {
    id: 'defense',
    name: 'Defense',
    icon: '🛡️',
    group: 'Combat',
    color: '#94a3b8',
    desc: 'Trained whenever you take a hit. Every level grants +3 armor and +2 max health.',
  },
  ranged: {
    id: 'ranged',
    name: 'Ranged',
    icon: '🏹',
    group: 'Combat',
    color: '#84cc16',
    desc: 'Marksmanship. Trained by hunter shots and ranged auto-attacks.',
  },
  sorcery: {
    id: 'sorcery',
    name: 'Sorcery',
    icon: '🔮',
    group: 'Combat',
    color: '#a855f7',
    desc: 'Arcane mastery. Trained by spells and caster auto-attacks.',
  },
  faith: {
    id: 'faith',
    name: 'Faith',
    icon: '✨',
    group: 'Combat',
    color: '#fde68a',
    desc: 'Devotion. Trained by healing and shielding abilities. Boosts healing done.',
  },

  // Gathering skills
  mining: {
    id: 'mining',
    name: 'Mining',
    icon: '⛏️',
    group: 'Gathering',
    color: '#fb923c',
    desc: 'Mine ore veins across Azeroth. Higher rocks need higher Mining.',
  },
  woodcutting: {
    id: 'woodcutting',
    name: 'Woodcutting',
    icon: '🪓',
    group: 'Gathering',
    color: '#4ade80',
    desc: 'Chop trees for logs used by Fletching — and for a tidy profit.',
  },
  fishing: {
    id: 'fishing',
    name: 'Fishing',
    icon: '🎣',
    group: 'Gathering',
    color: '#38bdf8',
    desc: 'Fish the lakes of each zone. Raw fish can be cooked into powerful food.',
  },
  herbalism: {
    id: 'herbalism',
    name: 'Herbalism',
    icon: '🌿',
    group: 'Gathering',
    color: '#22c55e',
    desc: 'Gather herbs for Alchemy potions and elixirs.',
  },
  skinning: {
    id: 'skinning',
    name: 'Skinning',
    icon: '🔪',
    group: 'Gathering',
    color: '#a16207',
    desc: 'Automatically skin beasts you slay for hides used in Leatherworking.',
  },
  archaeology: {
    id: 'archaeology',
    name: 'Archaeology',
    icon: '🏺',
    group: 'Gathering',
    color: '#d97706',
    desc: 'Excavate dig sites for relics and treasure. Dig sites are found in Tanaris.',
  },

  // Artisan skills
  smithing: {
    id: 'smithing',
    name: 'Smithing',
    icon: '🔨',
    group: 'Artisan',
    color: '#cbd5e1',
    desc: 'Smelt ore into bars and forge weapons and plate armor at a furnace or anvil.',
  },
  cooking: {
    id: 'cooking',
    name: 'Cooking',
    icon: '🍳',
    group: 'Artisan',
    color: '#f97316',
    desc: 'Cook raw fish into food that restores health in and out of combat.',
  },
  alchemy: {
    id: 'alchemy',
    name: 'Alchemy',
    icon: '⚗️',
    group: 'Artisan',
    color: '#c084fc',
    desc: 'Brew healing/mana potions and powerful elixirs from herbs and vials.',
  },
  firstaid: {
    id: 'firstaid',
    name: 'First Aid',
    icon: '🩹',
    group: 'Artisan',
    color: '#f87171',
    desc: 'Weave cloth into bandages that heal a large chunk of health.',
  },
  enchanting: {
    id: 'enchanting',
    name: 'Enchanting',
    icon: '📜',
    group: 'Artisan',
    color: '#e879f9',
    desc: 'Disenchant gear into Arcane Dust and inscribe permanent enchant scrolls.',
  },
  jewelcrafting: {
    id: 'jewelcrafting',
    name: 'Jewelcrafting',
    icon: '💎',
    group: 'Artisan',
    color: '#22d3ee',
    desc: 'Cut gems and set them into rings and trinkets with bars.',
  },
  leatherworking: {
    id: 'leatherworking',
    name: 'Leatherworking',
    icon: '🥾',
    group: 'Artisan',
    color: '#b45309',
    desc: 'Stitch hides into leather armor suited to agile adventurers.',
  },
  tailoring: {
    id: 'tailoring',
    name: 'Tailoring',
    icon: '🧵',
    group: 'Artisan',
    color: '#93c5fd',
    desc: 'Weave cloth into hoods, robes and leggings for spellcasters.',
  },
  fletching: {
    id: 'fletching',
    name: 'Fletching',
    icon: '🪶',
    group: 'Artisan',
    color: '#bef264',
    desc: 'Carve bows and staves from logs. Requires only logs — no bars needed.',
  },
};

export const SKILL_IDS = Object.keys(SKILLS);
export const SKILL_GROUPS = ['Combat', 'Gathering', 'Artisan'];

/** Cumulative XP needed to reach `level` (level 1 = 0 xp, level 2 = 66 xp...). */
export function xpForSkillLevel(level) {
  const l = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(level)));
  const n = l - 1;
  return 60 * n + n * l * (2 * l - 1);
}

/** XP needed to advance from `level` to `level + 1`. */
export function xpBetweenSkillLevels(level) {
  if (level >= MAX_SKILL_LEVEL) return Infinity;
  return xpForSkillLevel(level + 1) - xpForSkillLevel(level);
}

export function skillLevelFromXp(xp) {
  let level = 1;
  while (level < MAX_SKILL_LEVEL && xp >= xpForSkillLevel(level + 1)) level += 1;
  return level;
}

export function skillProgress(xp) {
  const level = skillLevelFromXp(xp);
  if (level >= MAX_SKILL_LEVEL) {
    return { level, current: 0, needed: 0, percent: 100, next: null };
  }
  const base = xpForSkillLevel(level);
  const needed = xpForSkillLevel(level + 1) - base;
  const current = xp - base;
  return { level, current, needed, percent: Math.max(0, Math.min(100, (current / needed) * 100)), next: level + 1 };
}

/** XP required to advance from character level L to L+1. */
export function xpToNextCharLevel(level) {
  if (level >= MAX_CHAR_LEVEL) return Infinity;
  return Math.floor(60 * Math.pow(level, 1.25) + 60 * level);
}

export function charLevelFromXp(xp) {
  let level = 1;
  let spent = 0;
  while (level < MAX_CHAR_LEVEL) {
    const need = xpToNextCharLevel(level);
    if (xp < spent + need) break;
    spent += need;
    level += 1;
  }
  return { level, xpIntoLevel: xp - spent, xpForNext: xpToNextCharLevel(level) };
}

/** XP granted for slaying a monster. */
export function mobXp(level, elite = false) {
  const base = Math.round(12 + level * 8 + Math.pow(level, 1.4));
  return elite ? Math.round(base * 3.2) : base;
}
