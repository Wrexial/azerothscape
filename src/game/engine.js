// Pure game engine for Azerothscape. No DOM, no React, no localStorage access.
// The renderer reads `state` every frame; React reads it for HUD/menus at ~10Hz.

import {
  ABILITIES,
  ABILITY_LIST,
  CLASSES,
  RACES,
  RESOURCES,
  TALENTS,
  TALENT_BY_ID,
  getSpec,
} from './classes.js';
import { EQUIP_SLOTS, ITEMS, MINING_GEMS, gearStats, itemSellValue, rollGear } from './items.js';
import { defaultKeybinds, normalizeBarPosition, normalizeKeybinds } from './keybinds.js';
import { RECIPE_BY_ID } from './recipes.js';
import {
  MAX_CHAR_LEVEL,
  MAX_SKILL_LEVEL,
  SKILLS,
  SKILL_IDS,
  charLevelFromXp,
  mobXp,
  skillLevelFromXp,
  xpBetweenSkillLevels,
  xpForSkillLevel,
  xpToNextCharLevel,
} from './skills.js';
import {
  HUB_OFFSETS,
  MOB_TYPES,
  NODE_TYPES,
  QUESTS,
  QUEST_BY_ID,
  STARTING_GOLD,
  VENDOR_STOCK,
  WILD_ZONE_IDS,
  ZONES,
  ZONE_IDS,
  ZONE_MOB_TYPES,
} from './worldData.js';
import {
  BOSS_SPAWNS,
  HUB_PADS,
  LAKES,
  MOB_SPAWNS,
  MOB_SPAWN_BY_ID,
  NODES,
  NODE_BY_ID,
  NPC_BY_ID,
  NPCS,
  STATIONS,
  heightAt,
  hubForZone,
  hubPosition,
  nearestHubZone,
  zoneAt,
} from './world.js';

export const SAVE_KEY = 'azerothscape-save-v1';
export const INV_SIZE = 28;
export const BANK_SIZE = 120;
export const STACK_MAX = 999;
export const GATHER_INTERVAL = 2.2;
export const PLAYER_SPEED = 8.6;
export const MOUNT_MULT = 1.9;
export const MOB_SPEED = 5.7;
export const MOB_ATTACK_INTERVAL = 2.2;
export const MOB_LEASH = 36;
export const MAX_LEVEL_FOR_MOUNT = 20;
export const HEARTH_COOLDOWN = 120;
export const MOB_RESPAWN = 30;
export const BOSS_RESPAWN = 75;
export const RECIPE_LIST = [];

export const SCHOOL_COLORS = {
  physical: '#f8fafc',
  fire: '#fb923c',
  frost: '#93c5fd',
  arcane: '#c084fc',
  nature: '#86efac',
  shadow: '#a78bfa',
  holy: '#fde68a',
  bleed: '#f87171',
  poison: '#a3e635',
  disease: '#a3e635',
  fel: '#a3e635',
};

const GATHER_SKILLS = new Set(['mining', 'woodcutting', 'fishing', 'herbalism', 'skinning', 'archaeology']);

const RELIC_TABLE = [
  { id: 'ancientCoin', weight: 50 },
  { id: 'trollTablet', weight: 30 },
  { id: 'titanDisc', weight: 15 },
  { id: 'sandstoneUrn', weight: 5 },
];

const PET_ICONS = {
  wolf: '🐺',
  imp: '👿',
  ghoul: '🧟',
  spiritwolf: '🐺',
  treant: '🌳',
  direbeast: '🦁',
  ox: '🐂',
};

const PET_SCHOOLS = {
  wolf: 'physical',
  imp: 'fire',
  ghoul: 'shadow',
  spiritwolf: 'nature',
  treant: 'nature',
  direbeast: 'physical',
  ox: 'physical',
};

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round1 = (v) => Math.round(v * 10) / 10;

export function rand(state) {
  return state._rng ? state._rng() : Math.random();
}

export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function log(state, text, kind = 'info') {
  state.log.push({ t: state.time, text, kind });
  if (state.log.length > 120) state.log.splice(0, state.log.length - 120);
}

function toast(state, t) {
  state.seq = (state.seq || 0) + 1;
  state.toasts.push({ id: `t${state.seq}`, ...t });
  if (state.toasts.length > 12) state.toasts.splice(0, state.toasts.length - 12);
}

function fx(state, evt) {
  state.fx.push(evt);
  if (state.fx.length > 260) state.fx.splice(0, state.fx.length - 260);
}

function dist2d(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}

function distToPlayer(state, x, z) {
  return dist2d(state.position.x, state.position.z, x, z);
}

function emptySlots(arr) {
  let n = 0;
  for (const s of arr) if (!s) n += 1;
  return n;
}

function freeSlot(arr) {
  for (let i = 0; i < arr.length; i += 1) if (!arr[i]) return i;
  return -1;
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---------------------------------------------------------------------------
// Derived data
// ---------------------------------------------------------------------------

export function getClass(state) {
  return CLASSES[state.className] || CLASSES.warrior;
}

export function getResourceDef(state) {
  return RESOURCES[getClass(state).resource] || RESOURCES.rage;
}

export function getSkillLevel(state, skillId) {
  return skillLevelFromXp(state.skills[skillId] || 0);
}

export function getSkillInfo(state, skillId) {
  const xp = state.skills[skillId] || 0;
  const level = skillLevelFromXp(xp);
  const base = xpForSkillLevel(level);
  const nextXp = level >= MAX_SKILL_LEVEL ? base : xpForSkillLevel(level + 1);
  const needed = Math.max(1, nextXp - base);
  return {
    level,
    xp,
    current: Math.max(0, xp - base),
    needed,
    percent: level >= MAX_SKILL_LEVEL ? 100 : clamp(((xp - base) / needed) * 100, 0, 100),
  };
}

/** Aggregate modifiers from race, spec, talents and active buffs. */
export function getMods(state) {
  const mods = {
    dmgPct: 0,
    crit: 0,
    dmgTakenPct: 0,
    autoSpeedPct: 0,
    speedPct: 0,
    dodge: 0,
    healPct: 0,
    resourceRegenPct: 0,
    goldPct: 0,
    armorPct: 0,
    hpPct: 0,
    gatherXpPct: 0,
    xpPct: 0,
    hpFlat: 0,
  };
  const addRaw = (source) => {
    if (!source) return;
    for (const k of Object.keys(mods)) {
      if (typeof source[k] === 'number') mods[k] += source[k];
    }
  };
  addRaw(RACES[state.race]?.passive);
  if (state.spec) addRaw(getSpec(state.className, state.spec)?.passive);
  for (const [talentId, rank] of Object.entries(state.talents || {})) {
    const t = TALENT_BY_ID[talentId];
    if (t && rank > 0) {
      const scaled = {};
      for (const [k, v] of Object.entries(t.perRank)) scaled[k] = v * rank;
      addRaw(scaled);
    }
  }
  for (const b of state.buffs) {
    if (b.mods) addRaw(b.mods);
  }
  return mods;
}

/** Full derived player stats. */
export function getStats(state) {
  const cls = getClass(state);
  const mods = getMods(state);
  let gearPower = 0;
  let gearArmor = 0;
  let gearStam = 0;
  let gearCrit = 0;
  for (const slot of EQUIP_SLOTS) {
    const eq = state.equipment[slot];
    if (!eq) continue;
    const it = ITEMS[eq.id];
    if (it?.stats) {
      gearPower += it.stats.power || 0;
      gearArmor += it.stats.armor || 0;
      gearStam += it.stats.stam || 0;
      gearCrit += it.stats.crit || 0;
    }
  }
  const primarySkillLevel = getSkillLevel(state, cls.primarySkill);
  const defenseLevel = getSkillLevel(state, 'defense');
  const faithLevel = getSkillLevel(state, 'faith');

  const power = gearPower + state.level * 1.2 + (primarySkillLevel - 1) * 0.7 + (state.permanent?.power || 0);
  const armor = (gearArmor + (defenseLevel - 1) * 2.2) * (1 + mods.armorPct);
  const armorReduction = clamp(armor / (armor + 250), 0, 0.75);
  const maxHp = Math.round(
    (100 +
      state.level * 18 +
      (gearStam + (state.permanent?.stam || 0) + (defenseLevel - 1) * 2.2) * 5 +
      mods.hpFlat) *
      (1 + mods.hpPct),
  );
  const resDef = RESOURCES[cls.resource];
  const maxResource = resDef.perLevel ? 100 + state.level * resDef.perLevel : resDef.max;
  const crit = clamp(0.05 + gearCrit * 0.01 + (state.permanent?.crit || 0) + mods.crit, 0.05, 0.85);
  const autoSpeed = 2.0 / (1 + mods.autoSpeedPct);
  const speed = PLAYER_SPEED * (1 + mods.speedPct);
  const healMult = 1 + mods.healPct + (faithLevel - 1) * 0.005;
  return {
    power,
    gearPower,
    armor,
    armorReduction,
    maxHp,
    maxResource,
    crit,
    autoSpeed,
    speed,
    healMult,
    dmgMult: 1 + mods.dmgPct,
    mods,
    primarySkillLevel,
    defenseLevel,
    faithLevel,
  };
}

export function getCharInfo(state) {
  const level = state.level;
  let spent = 0;
  for (let l = 1; l < level; l += 1) spent += xpToNextCharLevel(l);
  const needed = xpToNextCharLevel(level);
  const current = clamp(state.xp - spent, 0, needed);
  return {
    level,
    xp: state.xp,
    current,
    needed,
    percent: level >= MAX_CHAR_LEVEL ? 100 : clamp((current / needed) * 100, 0, 100),
    next: level >= MAX_CHAR_LEVEL ? null : level + 1,
  };
}

export function getAbility(abilityId) {
  return ABILITIES[abilityId] || null;
}

export function isAbilityUnlocked(state, abilityId) {
  const a = ABILITIES[abilityId];
  if (!a) return false;
  if (a.class !== state.className) return false;
  if (a.spec && state.spec !== a.spec) return false;
  return state.level >= a.unlock;
}

/** Ordered hotbar abilities: base kit by unlock level, then spec abilities. */
export function getHotbar(state) {
  const cls = getClass(state);
  const base = ABILITY_LIST.filter((a) => a.class === cls.id && !a.spec && a.unlock <= state.level).sort((a, b) => a.unlock - b.unlock);
  let specAbs = [];
  if (state.spec) {
    const spec = getSpec(cls.id, state.spec);
    specAbs = (spec?.abilities || [])
      .map((id) => ABILITIES[id])
      .filter((a) => a && a.unlock <= state.level)
      .sort((a, b) => a.unlock - b.unlock);
  }
  return [...base, ...specAbs];
}

export function getTalentPoints(state) {
  const earned = Math.floor(state.level / 5);
  const spent = Object.values(state.talents || {}).reduce((a, b) => a + b, 0);
  return Math.max(0, earned - spent);
}

export function getPlayerZone(state) {
  return zoneAt(state.position.x, state.position.z);
}

export function getMobDef(mob) {
  return MOB_TYPES[mob.type] || MOB_TYPES.boar;
}

// ---------------------------------------------------------------------------
// State creation
// ---------------------------------------------------------------------------

function freshInventory() {
  return new Array(INV_SIZE).fill(null);
}

function makeNodeState(node) {
  const def = NODE_TYPES[node.type];
  return { charges: def.charges || 0, respawnAt: 0 };
}

function makeMobState(spawn) {
  const def = MOB_TYPES[spawn.type];
  const maxHp = mobMaxHp(def);
  return {
    hp: maxHp,
    maxHp,
    alive: true,
    x: spawn.x,
    z: spawn.z,
    facing: spawn.rot || 0,
    aggro: false,
    dots: [],
    debuffs: [],
    respawnAt: 0,
    attackTimer: 0,
    enraged: false,
    specialTimer: 4,
    frenzyTimer: 0,
    shield: 0,
  };
}

export function mobMaxHp(def) {
  const base = 28 + def.level * 14 + Math.pow(def.level, 1.75) * 1.5;
  return Math.round(base * (def.elite ? 3.1 : 1));
}

export function mobHitDamage(def) {
  return (4 + def.level * 1.5) * (def.elite ? 1.35 : 1);
}

export function createGame({ name = 'Adventurer', race = 'human', className = 'warrior', seed, rng } = {}) {
  const raceDef = RACES[race] || RACES.human;
  const cls = CLASSES[className] || CLASSES.warrior;
  const hub = hubForZone('crossroads');

  const worldMobs = {};
  for (const spawn of MOB_SPAWNS) worldMobs[spawn.id] = makeMobState(spawn);
  const worldNodes = {};
  for (const node of NODES) worldNodes[node.id] = makeNodeState(node);

  const state = {
    version: 1,
    name: (name || 'Adventurer').trim().slice(0, 18) || 'Adventurer',
    race: raceDef.id,
    className: cls.id,
    spec: null,
    seed: seed ?? 1,
    uidCounter: 1,
    seq: 0,
    time: 0,
    level: 1,
    xp: 0,
    hp: 1,
    resource: 0,
    combo: 0,
    gold: STARTING_GOLD,
    position: { x: hub.x + 1.5, y: hub.y, z: hub.z + 4 },
    facing: Math.PI,
    mounted: false,
    dead: false,
    respawnTimer: 0,
    inCombat: false,
    targetId: null,
    cooldowns: {},
    gcd: 0,
    autoTimer: 0,
    action: null,
    pending: null,
    moveTarget: null,
    input: { x: 0, z: 0 },
    skills: Object.fromEntries(SKILL_IDS.map((id) => [id, 0])),
    inventory: freshInventory(),
    bank: new Array(BANK_SIZE).fill(null),
    equipment: Object.fromEntries(EQUIP_SLOTS.map((s) => [s, null])),
    permanent: { power: 0, crit: 0, stam: 0 },
    talents: {},
    buffs: [],
    pet: null,
    tempPet: null,
    quests: { active: {}, completed: [], cooldowns: {} },
    npcMarkers: {},
    world: { nodes: worldNodes, mobs: worldMobs },
    log: [],
    toasts: [],
    fx: [],
    visited: ['crossroads'],
    itemCooldown: 0,
    hearthCd: 0,
    markerTimer: 0,
    stats: {
      kills: 0,
      deaths: 0,
      bosses: 0,
      nodesGathered: 0,
      itemsCrafted: 0,
      questsCompleted: 0,
      goldEarned: 0,
      playTime: 0,
      damageDealt: 0,
      skinned: 0,
      dug: 0,
      chestsOpened: 0,
    },
    settings: { sound: true, showNames: true, quality: 'high', keybinds: defaultKeybinds(), barPosition: null },
  };

  state._rng = rng || makeRng(seed ?? Date.now() >>> 0);

  // Starter kit
  const starterWeapon = { warrior: 'copperSword', paladin: 'copperSword', deathknight: 'copperSword', rogue: 'copperDagger', demonhunter: 'copperDagger', hunter: 'oakBow', mage: 'oakStaff', priest: 'oakStaff', warlock: 'oakStaff', shaman: 'oakStaff', druid: 'oakStaff', monk: 'oakStaff', evoker: 'oakStaff' }[cls.id] || 'copperSword';
  addItem(state, starterWeapon, 1);
  const startSlot = state.inventory.findIndex((s) => s && s.id === starterWeapon);
  if (startSlot >= 0) equipItem(state, startSlot);
  addItem(state, 'minorHealingPotion', 3);
  addItem(state, 'cookedMinnow', 2);
  addItem(state, 'emptyVial', 2);

  refreshMarkers(state);
  const st = getStats(state);
  state.hp = st.maxHp;
  const resStart = getResourceDef(state);
  state.resource = resStart.pctStart != null ? Math.round(st.maxResource * resStart.pctStart) : resStart.start ?? 0;
  log(state, `${state.name} the ${raceDef.name} ${cls.name} arrives in the Crossroads.`, 'system');
  log(state, 'Tip: click a glowing resource to gather, or a monster to fight. Press Help (?) for controls.', 'system');
  return state;
}

// ---------------------------------------------------------------------------
// Inventory helpers
// ---------------------------------------------------------------------------

function makeGearEntry(state, itemId) {
  return { uid: state.uidCounter++, id: itemId, qty: 1 };
}

/** Add an item to inventory. Returns the quantity actually added. */
export function addItem(state, itemId, qty = 1, opts = {}) {
  const def = ITEMS[itemId];
  if (!def || qty <= 0) return 0;
  let remaining = qty;
  let added = 0;
  if (def.stackable === false) {
    while (remaining > 0) {
      const slot = freeSlot(state.inventory);
      if (slot === -1) break;
      state.inventory[slot] = makeGearEntry(state, itemId);
      remaining -= 1;
      added += 1;
    }
  } else {
    for (let i = 0; i < state.inventory.length && remaining > 0; i += 1) {
      const s = state.inventory[i];
      if (s && s.id === itemId && s.qty < STACK_MAX) {
        const can = Math.min(remaining, STACK_MAX - s.qty);
        s.qty += can;
        remaining -= can;
        added += can;
      }
    }
    while (remaining > 0) {
      const slot = freeSlot(state.inventory);
      if (slot === -1) break;
      const can = Math.min(remaining, STACK_MAX);
      state.inventory[slot] = { id: itemId, qty: can };
      remaining -= can;
      added += can;
    }
  }
  if (remaining > 0 && opts.sellOverflow) {
    const gold = itemSellValue({ id: itemId }) * remaining;
    state.gold += gold;
    state.stats.goldEarned += gold;
    log(state, `Inventory full — ${remaining}× ${def.name} auto-sold for ${gold} gold.`, 'warn');
  }
  return added;
}

export function countItem(state, itemId) {
  let n = 0;
  for (const s of state.inventory) if (s && s.id === itemId) n += s.qty;
  return n;
}

/** Remove a stackable item across slots. Returns quantity removed. */
export function removeItem(state, itemId, qty = 1) {
  let remaining = qty;
  for (let i = 0; i < state.inventory.length && remaining > 0; i += 1) {
    const s = state.inventory[i];
    if (s && s.id === itemId) {
      const take = Math.min(remaining, s.qty);
      s.qty -= take;
      remaining -= take;
      if (s.qty <= 0) state.inventory[i] = null;
    }
  }
  return qty - remaining;
}

export function canAddItem(state, itemId, qty = 1) {
  const def = ITEMS[itemId];
  if (!def) return false;
  if (def.stackable === false) return emptySlots(state.inventory) >= qty;
  let space = 0;
  for (const s of state.inventory) {
    if (!s) space += STACK_MAX;
    else if (s.id === itemId) space += STACK_MAX - s.qty;
  }
  return space >= qty;
}

export function equipItem(state, invIndex) {
  const entry = state.inventory[invIndex];
  if (!entry) return false;
  const def = ITEMS[entry.id];
  if (!def || def.type !== 'gear') return false;
  if (def.levelReq > state.level) {
    log(state, `You need to be level ${def.levelReq} to equip ${def.name}.`, 'warn');
    return false;
  }
  const slot = def.slot;
  if (!EQUIP_SLOTS.includes(slot)) return false;
  const old = state.equipment[slot];
  state.equipment[slot] = { ...entry };
  if (old) state.inventory[invIndex] = old;
  else state.inventory[invIndex] = null;
  cancelAction(state);
  state.pending = null;
  const st = getStats(state);
  state.hp = Math.min(state.hp, st.maxHp);
  state.resource = Math.min(state.resource, st.maxResource);
  log(state, `Equipped ${def.name}.`, 'loot');
  return true;
}

export function unequipItem(state, slot) {
  if (!EQUIP_SLOTS.includes(slot)) return false;
  const eq = state.equipment[slot];
  if (!eq) return false;
  const idx = freeSlot(state.inventory);
  if (idx === -1) {
    log(state, 'Your inventory is full.', 'warn');
    return false;
  }
  state.inventory[idx] = eq;
  state.equipment[slot] = null;
  const st = getStats(state);
  state.hp = Math.min(state.hp, st.maxHp);
  state.resource = Math.min(state.resource, st.maxResource);
  return true;
}

export function useItem(state, invIndex) {
  const entry = state.inventory[invIndex];
  if (!entry) return false;
  const def = ITEMS[entry.id];
  if (!def) return false;
  if (def.type === 'gear') return equipItem(state, invIndex);
  if (!def.use) {
    log(state, `You can't use ${def.name} directly.`, 'info');
    return false;
  }
  if (state.itemCooldown > 0) return false;
  if (state.dead) return false;

  const st = getStats(state);
  const use = def.use;

  if (def.type === 'relic') {
    log(state, `A ${def.name} — a collector would pay well for this.`, 'info');
    return false;
  }

  let consumed = false;
  if (use.permanent) {
    for (const [k, v] of Object.entries(use.permanent)) {
      state.permanent[k] = (state.permanent[k] || 0) + v;
    }
    log(state, `The scroll's magic fades into you. ${def.name} applied permanently.`, 'system');
    fx(state, { type: 'levelup' });
    consumed = true;
  }
  if (use.buff) {
    const b = use.buff;
    applyPlayerBuff(state, { ...b });
    fx(state, { type: 'heal', targetKind: 'player', school: 'arcane' });
    log(state, `You feel the effects of ${b.name}.`, 'info');
  }
  if (use.healPct) {
    const amount = Math.round(st.maxHp * use.healPct);
    healPlayer(state, amount, { fx: true });
  }
  if (use.resourcePct) {
    const before = state.resource;
    state.resource = clamp(state.resource + Math.round(st.maxResource * use.resourcePct), 0, st.maxResource);
    const gained = Math.round(state.resource - before);
    if (gained > 0) {
      fx(state, { type: 'float', targetKind: 'player', text: `+${gained}`, color: getResourceDef(state).color });
      fx(state, { type: 'heal', targetKind: 'player', school: 'arcane' });
    }
  }
  if (use.permanent || use.healPct || use.resourcePct || use.buff) consumed = true;
  if (consumed) {
    state.itemCooldown = 1.3;
    entry.qty -= 1;
    if (entry.qty <= 0) state.inventory[invIndex] = null;
    return true;
  }
  return false;
}

/** Quick-use helpers bound to keys F and G. */
export function quickUseFood(state) {
  let best = -1;
  let bestPct = 0;
  for (let i = 0; i < state.inventory.length; i += 1) {
    const s = state.inventory[i];
    if (!s) continue;
    const def = ITEMS[s.id];
    if (!def?.use?.healPct) continue;
    const isFood =
      s.id.startsWith('cooked') ||
      s.id.toLowerCase().includes('bandage') ||
      s.id === 'roastedBoar' ||
      s.id === 'grilledWolfSteak' ||
      s.id === 'heartyStew';
    if (isFood && def.use.healPct > bestPct) {
      bestPct = def.use.healPct;
      best = i;
    }
  }
  if (best === -1) {
    log(state, 'You have no food to eat.', 'warn');
    return false;
  }
  return useItem(state, best);
}

export function quickUsePotion(state) {
  let best = -1;
  let bestScore = 0;
  for (let i = 0; i < state.inventory.length; i += 1) {
    const s = state.inventory[i];
    if (!s) continue;
    const def = ITEMS[s.id];
    if (!def?.use) continue;
    const isPotion = /Potion|Elixir|Flask/.test(s.id);
    if (!isPotion) continue;
    const score = (def.use.healPct || 0) + (def.use.resourcePct || 0) * 0.6 + (def.use.buff ? 0.05 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  if (best === -1) {
    log(state, 'You have no potions to drink.', 'warn');
    return false;
  }
  return useItem(state, best);
}

// ---------------------------------------------------------------------------
// Bank / vendor
// ---------------------------------------------------------------------------

export function depositItem(state, invIndex) {
  const entry = state.inventory[invIndex];
  if (!entry) return false;
  const def = ITEMS[entry.id];
  if (!def) return false;
  if (def.stackable === false) {
    const slot = freeSlot(state.bank);
    if (slot === -1) {
      log(state, 'Your bank is full.', 'warn');
      return false;
    }
    state.bank[slot] = { ...entry };
    state.inventory[invIndex] = null;
    return true;
  }
  let remaining = entry.qty;
  for (let i = 0; i < state.bank.length && remaining > 0; i += 1) {
    const b = state.bank[i];
    if (b && b.id === entry.id && b.qty < STACK_MAX) {
      const add = Math.min(remaining, STACK_MAX - b.qty);
      b.qty += add;
      remaining -= add;
    }
  }
  while (remaining > 0) {
    const slot = freeSlot(state.bank);
    if (slot === -1) break;
    const add = Math.min(remaining, STACK_MAX);
    state.bank[slot] = { id: entry.id, qty: add };
    remaining -= add;
  }
  if (remaining === entry.qty) {
    log(state, 'Your bank is full.', 'warn');
    return false;
  }
  entry.qty = remaining;
  if (entry.qty <= 0) state.inventory[invIndex] = null;
  return true;
}

export function depositAllMaterials(state) {
  let moved = 0;
  for (let i = 0; i < state.inventory.length; i += 1) {
    const entry = state.inventory[i];
    if (!entry) continue;
    const def = ITEMS[entry.id];
    if (!def || def.stackable === false) continue;
    if (depositItem(state, i)) moved += 1;
  }
  if (moved > 0) log(state, 'Deposited all materials into your bank.', 'loot');
  else log(state, 'Nothing to deposit.', 'info');
  return moved;
}

export function withdrawItem(state, bankIndex) {
  const entry = state.bank[bankIndex];
  if (!entry) return false;
  const def = ITEMS[entry.id];
  if (!def) return false;
  if (def.stackable === false) {
    const slot = freeSlot(state.inventory);
    if (slot === -1) {
      log(state, 'Your inventory is full.', 'warn');
      return false;
    }
    state.inventory[slot] = { ...entry };
    state.bank[bankIndex] = null;
    return true;
  }
  const add = addItem(state, entry.id, entry.qty);
  if (add <= 0) {
    log(state, 'Your inventory is full.', 'warn');
    return false;
  }
  entry.qty -= add;
  if (entry.qty <= 0) state.bank[bankIndex] = null;
  return true;
}

export function vendorStockPrice(itemId) {
  const stock = VENDOR_STOCK.find((s) => s.id === itemId);
  return stock ? stock.price : ITEMS[itemId]?.value || 1;
}

export function buyItem(state, itemId, qty = 1) {
  const def = ITEMS[itemId];
  if (!def) return false;
  const price = vendorStockPrice(itemId);
  const total = price * qty;
  if (state.gold < total) {
    log(state, 'You cannot afford that.', 'warn');
    return false;
  }
  if (!canAddItem(state, itemId, qty)) {
    log(state, 'Your inventory is full.', 'warn');
    return false;
  }
  const added = addItem(state, itemId, qty);
  if (added <= 0) return false;
  state.gold -= price * added;
  log(state, `Bought ${added}× ${def.name} for ${price * added} gold.`, 'loot');
  return true;
}

export function sellItem(state, invIndex, qty = 1) {
  const entry = state.inventory[invIndex];
  if (!entry) return false;
  const def = ITEMS[entry.id];
  if (!def) return false;
  const sellQty = Math.min(qty, entry.qty);
  const value = itemSellValue(entry) * sellQty;
  state.gold += value;
  state.stats.goldEarned += value;
  entry.qty -= sellQty;
  if (entry.qty <= 0) state.inventory[invIndex] = null;
  log(state, `Sold ${sellQty}× ${def.name} for ${value} gold.`, 'loot');
  return true;
}

export function sellRelics(state) {
  let total = 0;
  let count = 0;
  for (let i = 0; i < state.inventory.length; i += 1) {
    const entry = state.inventory[i];
    if (!entry) continue;
    const def = ITEMS[entry.id];
    if (def?.type === 'relic') {
      total += itemSellValue(entry) * entry.qty;
      count += entry.qty;
      state.inventory[i] = null;
    }
  }
  if (count === 0) {
    log(state, 'You have no relics to sell.', 'info');
    return 0;
  }
  state.gold += total;
  state.stats.goldEarned += total;
  log(state, `Sold ${count} relic${count > 1 ? 's' : ''} for ${total} gold.`, 'loot');
  return total;
}

// ---------------------------------------------------------------------------
// Items / crafting
// ---------------------------------------------------------------------------

export function canCraft(state, recipe, count = 1) {
  const skill = getSkillLevel(state, recipe.profession);
  if (skill < recipe.levelReq) return false;
  for (const inp of recipe.inputs) {
    if (countItem(state, inp.item) < inp.qty * count) return false;
  }
  return true;
}

export function craft(state, recipeId, count = 1) {
  const recipe = RECIPE_BY_ID[recipeId];
  if (!recipe) return false;
  let crafted = 0;
  for (let n = 0; n < count; n += 1) {
    if (!canCraft(state, recipe, 1)) break;
    const outDef = ITEMS[recipe.output.item];
    if (!outDef) break;
    if (outDef.stackable === false && freeSlot(state.inventory) === -1) {
      log(state, 'Your inventory is full.', 'warn');
      break;
    }
    for (const inp of recipe.inputs) removeItem(state, inp.item, inp.qty);
    addItem(state, recipe.output.item, recipe.output.qty, { sellOverflow: false });
    addSkillXp(state, recipe.profession, recipe.xp, { showText: true });
    state.stats.itemsCrafted += 1;
    crafted += 1;
    questEvent(state, { type: 'craft', item: recipe.output.item, qty: recipe.output.qty });
  }
  if (crafted > 0) {
    const outDef = ITEMS[recipe.output.item];
    log(state, `You craft ${crafted}× ${outDef.name}.`, 'loot');
    fx(state, { type: 'ring', x: state.position.x, z: state.position.z, radius: 2, school: 'arcane' });
  } else {
    const skill = getSkillLevel(state, recipe.profession);
    if (skill < recipe.levelReq) {
      log(state, `You need ${SKILLS[recipe.profession].name} level ${recipe.levelReq} to craft that.`, 'warn');
    } else {
      log(state, 'You lack the materials.', 'warn');
    }
  }
  return crafted > 0;
}

export function disenchantYield(itemId, rng = Math.random) {
  const def = ITEMS[itemId];
  if (!def?.stats) return 1;
  return Math.max(1, Math.round(def.ilvl / 6) + (rng() < 0.3 ? 1 : 0));
}

export function disenchant(state, invIndex) {
  const entry = state.inventory[invIndex];
  if (!entry) return false;
  const def = ITEMS[entry.id];
  if (!def || def.type !== 'gear' || !def.stats) {
    log(state, 'Only gear can be disenchanted.', 'warn');
    return false;
  }
  const dust = disenchantYield(entry.id, () => rand(state));
  state.inventory[invIndex] = null;
  addItem(state, 'arcaneDust', dust, { sellOverflow: true });
  addSkillXp(state, 'enchanting', 10 + Math.round((def.ilvl || 1) * 1.5), { showText: true });
  log(state, `Disenchanted ${def.name} into ${dust} Arcane Dust.`, 'loot');
  fx(state, { type: 'ring', x: state.position.x, z: state.position.z, radius: 2.2, school: 'arcane' });
  return true;
}

// ---------------------------------------------------------------------------
// Skills, XP & levelling
// ---------------------------------------------------------------------------

export function addSkillXp(state, skillId, amount, opts = {}) {
  if (!SKILLS[skillId] || amount <= 0) return;
  const mods = getMods(state);
  let gained = amount;
  if (GATHER_SKILLS.has(skillId)) gained *= 1 + mods.gatherXpPct;
  gained = Math.max(1, Math.round(gained));
  const beforeXp = state.skills[skillId] || 0;
  const beforeLevel = skillLevelFromXp(beforeXp);
  state.skills[skillId] = beforeXp + gained;
  const afterLevel = skillLevelFromXp(state.skills[skillId]);
  if (opts.showText !== false) {
    fx(state, {
      type: 'float',
      targetKind: 'player',
      text: `+${gained} ${SKILLS[skillId].name}`,
      color: SKILLS[skillId].color,
      size: 'small',
    });
  }
  if (afterLevel > beforeLevel) {
    log(state, `Your ${SKILLS[skillId].name} level is now ${afterLevel}!`, 'levelup');
    toast(state, {
      title: `${SKILLS[skillId].name} ${afterLevel}`,
      text: `${SKILLS[skillId].icon} Skill level up!`,
      icon: SKILLS[skillId].icon,
      kind: 'skill',
    });
    fx(state, { type: 'skillup', skill: skillId });
  }
}

export function addCharXp(state, amount, opts = {}) {
  if (state.level >= MAX_CHAR_LEVEL || amount <= 0) return;
  state.xp += Math.round(amount);
  const info = charLevelFromXp(state.xp);
  let target = Math.min(MAX_CHAR_LEVEL, info.level);
  while (state.level < target) {
    state.level += 1;
    onLevelUp(state);
  }
  if (opts.showText !== false) {
    fx(state, { type: 'float', targetKind: 'player', text: `+${Math.round(amount)} XP`, color: '#c4b5fd', size: 'xp' });
  }
}

function onLevelUp(state) {
  const newLevel = state.level;
  const cls = getClass(state);
  const st = getStats(state);
  state.hp = Math.min(st.maxHp, state.hp + Math.round(st.maxHp * 0.25));
  state.resource = Math.min(st.maxResource, state.resource + Math.round(st.maxResource * 0.3));
  log(state, `LEVEL UP! You are now level ${newLevel}.`, 'levelup');
  toast(state, { title: 'Level Up!', text: `${state.name} reached level ${newLevel}`, icon: '⭐', kind: 'levelup' });
  fx(state, { type: 'levelup' });
  const newly = ABILITY_LIST.filter((a) => {
    if (a.class !== cls.id || a.unlock !== newLevel) return false;
    if (a.spec && state.spec !== a.spec) return false;
    return true;
  });
  for (const a of newly) {
    toast(state, { title: 'New Ability', text: `${a.icon} ${a.name} — press its hotbar slot`, icon: a.icon, kind: 'ability' });
    log(state, `You have learned a new ability: ${a.name}!`, 'levelup');
  }
  if (newLevel === 10 && !state.spec) {
    toast(state, { title: 'Specialization Unlocked', text: 'Open Talents (N) to choose your path.', icon: '🌟', kind: 'ability' });
    log(state, 'You may now choose a specialization. Open the Talents panel (N).', 'system');
  }
  if (newLevel % 5 === 0) {
    toast(state, { title: 'Talent Point', text: 'You earned a talent point! Open Talents (N).', icon: '✨', kind: 'ability' });
  }
  if (newLevel === MAX_LEVEL_FOR_MOUNT) {
    toast(state, { title: 'Mount Unlocked', text: 'Press Z to summon your steed out of combat.', icon: '🐎', kind: 'ability' });
    log(state, 'You have learned to ride! Press Z to mount up.', 'system');
  }
}

// ---------------------------------------------------------------------------
// Quests
// ---------------------------------------------------------------------------

export function getAvailableQuests(state, npcId) {
  const cooldowns = state.quests.cooldowns || {};
  return QUESTS.filter((q) => {
    if (q.giver !== npcId) return false;
    if (state.quests.active[q.id]) return false;
    if (state.quests.completed.includes(q.id) && !q.repeatable) return false;
    if (q.repeatable && (cooldowns[q.id] || 0) > state.time) return false;
    if (q.requires && !q.requires.every((rid) => state.quests.completed.includes(rid))) return false;
    return true;
  });
}

export function getNpcCooldownQuests(state, npcId) {
  const cooldowns = state.quests.cooldowns || {};
  return QUESTS.filter((q) => q.giver === npcId && q.repeatable && (cooldowns[q.id] || 0) > state.time).map((q) => ({
    quest: q,
    remaining: Math.ceil(cooldowns[q.id] - state.time),
  }));
}

export function getNpcActiveQuests(state, npcId) {
  return QUESTS.filter((q) => q.giver === npcId && state.quests.active[q.id]);
}

export function refreshMarkers(state) {
  const markers = {};
  for (const npc of NPCS) {
    if (npc.role !== 'quest' && npc.role !== 'board') continue;
    const avail = getAvailableQuests(state, npc.id);
    const active = getNpcActiveQuests(state, npc.id);
    if (avail.length > 0) markers[npc.id] = '!';
    else if (active.length > 0) markers[npc.id] = '·';
    else markers[npc.id] = null;
  }
  state.npcMarkers = markers;
}

export function acceptQuest(state, questId) {
  const quest = QUEST_BY_ID[questId];
  if (!quest) return false;
  const cooldowns = state.quests.cooldowns || {};
  if (state.quests.active[questId]) return false;
  if (state.quests.completed.includes(questId) && !quest.repeatable) return false;
  if (quest.repeatable && (cooldowns[questId] || 0) > state.time) return false;
  if (quest.requires && !quest.requires.every((rid) => state.quests.completed.includes(rid))) return false;
  const giver = NPC_BY_ID[quest.giver];
  if (giver && distToPlayer(state, giver.x, giver.z) > 12) {
    log(state, 'You need to speak with the quest giver first.', 'warn');
    return false;
  }
  state.quests.active[questId] = { progress: quest.objectives.map(() => 0) };
  log(state, `Quest accepted: ${quest.name}`, 'quest');
  toast(state, { title: 'Quest Accepted', text: quest.name, icon: '📜', kind: 'quest' });
  refreshMarkers(state);
  return true;
}

export function questEvent(state, evt) {
  const activeIds = Object.keys(state.quests.active);
  for (const questId of activeIds) {
    const quest = QUEST_BY_ID[questId];
    const prog = state.quests.active[questId];
    if (!quest || !prog) continue;
    let changed = false;
    quest.objectives.forEach((obj, idx) => {
      let inc = 0;
      if (obj.type === 'kill' && evt.type === 'kill' && obj.target === evt.target) inc = evt.count || 1;
      else if (obj.type === 'gather' && evt.type === 'gather' && obj.item === evt.item) inc = evt.qty || 1;
      else if (obj.type === 'craft' && evt.type === 'craft' && obj.item === evt.item) inc = evt.qty || 1;
      else if (obj.type === 'dig' && evt.type === 'dig') inc = evt.count || 1;
      else if (obj.type === 'chest' && evt.type === 'chest') inc = evt.count || 1;
      if (inc > 0 && prog.progress[idx] < obj.count) {
        prog.progress[idx] = Math.min(obj.count, prog.progress[idx] + inc);
        changed = true;
      }
    });
    if (changed) {
      const done = quest.objectives.every((obj, idx) => prog.progress[idx] >= obj.count);
      if (done) completeQuest(state, questId);
    }
  }
}

function completeQuest(state, questId) {
  const quest = QUEST_BY_ID[questId];
  if (!quest) return;
  delete state.quests.active[questId];
  if (quest.repeatable) {
    if (!state.quests.cooldowns) state.quests.cooldowns = {};
    state.quests.cooldowns[questId] = state.time + (quest.cooldown || 180);
  } else if (!state.quests.completed.includes(questId)) {
    state.quests.completed.push(questId);
  }
  state.stats.questsCompleted += 1;
  const mods = getMods(state);
  const gold = Math.round(quest.rewards.gold * (1 + mods.goldPct));
  state.gold += gold;
  state.stats.goldEarned += gold;
  for (const item of quest.rewards.items || []) {
    addItem(state, item.id, item.qty, { sellOverflow: true });
  }
  log(state, `Quest complete: ${quest.name}! (+${quest.rewards.xp} XP, +${gold} gold)`, 'quest');
  const rewardNames = (quest.rewards.items || []).map((i) => `${ITEMS[i.id]?.icon || ''} ${ITEMS[i.id]?.name || i.id}`).join(', ');
  toast(state, {
    title: 'Quest Complete!',
    text: `${quest.name} — +${quest.rewards.xp} XP, +${gold}g${rewardNames ? `, ${rewardNames}` : ''}`,
    icon: '🏆',
    kind: 'quest',
  });
  addCharXp(state, quest.rewards.xp, { showText: true });
  fx(state, { type: 'ring', x: state.position.x, z: state.position.z, radius: 4, school: 'holy' });
  refreshMarkers(state);
}

// ---------------------------------------------------------------------------
// Talents, specialization, travel
// ---------------------------------------------------------------------------

export function spendTalent(state, talentId) {
  const talent = TALENT_BY_ID[talentId];
  if (!talent) return false;
  const rank = state.talents[talentId] || 0;
  if (rank >= talent.maxRank) {
    log(state, 'That talent is already at maximum rank.', 'info');
    return false;
  }
  if (getTalentPoints(state) <= 0) {
    log(state, 'You have no talent points available.', 'warn');
    return false;
  }
  state.talents[talentId] = rank + 1;
  log(state, `Talent improved: ${talent.name} (rank ${rank + 1}/${talent.maxRank}).`, 'levelup');
  fx(state, { type: 'ring', x: state.position.x, z: state.position.z, radius: 2.5, school: 'holy' });
  return true;
}

export function chooseSpec(state, specId) {
  const spec = getSpec(state.className, specId);
  if (!spec) return false;
  if (state.level < 10) {
    log(state, 'You must reach level 10 to choose a specialization.', 'warn');
    return false;
  }
  if (state.spec) {
    log(state, 'You have already chosen a specialization.', 'warn');
    return false;
  }
  state.spec = specId;
  log(state, `Specialization chosen: ${spec.name}.`, 'levelup');
  toast(state, { title: 'Specialization', text: `${spec.icon} ${spec.name} — ${spec.passiveText}`, icon: spec.icon, kind: 'ability' });
  for (const id of spec.abilities) {
    const a = ABILITIES[id];
    if (a && a.unlock <= state.level) {
      toast(state, { title: 'New Ability', text: `${a.icon} ${a.name} unlocked`, icon: a.icon, kind: 'ability' });
    }
  }
  fx(state, { type: 'levelup' });
  return true;
}

export function toggleMount(state) {
  if (state.dead) return;
  if (state.level < MAX_LEVEL_FOR_MOUNT) {
    log(state, `You learn to ride at level ${MAX_LEVEL_FOR_MOUNT}.`, 'info');
    return;
  }
  if (state.inCombat) {
    log(state, 'You cannot mount while in combat.', 'warn');
    return;
  }
  state.mounted = !state.mounted;
  cancelAction(state);
  fx(state, { type: 'ring', x: state.position.x, z: state.position.z, radius: 2.4, school: 'holy' });
  log(state, state.mounted ? 'You summon your steed.' : 'You dismount.', 'system');
}

export function travelCost(state, zoneId) {
  const hub = hubForZone(zoneId);
  const d = distToPlayer(state, hub.x, hub.z);
  return Math.max(3, Math.round(d / 24));
}

export function fastTravel(state, zoneId, opts = {}) {
  const zone = ZONES[zoneId];
  if (!zone) return false;
  if (state.dead) return false;
  if (state.inCombat) {
    log(state, 'You cannot travel while in combat.', 'warn');
    return false;
  }
  const hub = hubForZone(zoneId);
  const cost = opts.free ? 0 : travelCost(state, zoneId);
  if (state.gold < cost) {
    log(state, 'You cannot afford the flight.', 'warn');
    return false;
  }
  const current = getPlayerZone(state);
  state.gold -= cost;
  clearCombat(state);
  state.position.x = hub.x + 2.5;
  state.position.z = hub.z + 4.5;
  state.position.y = heightAt(state.position.x, state.position.z);
  state.moveTarget = null;
  state.pending = null;
  state.action = null;
  state.targetId = null;
  state.mounted = false;
  if (!state.visited.includes(zoneId)) state.visited.push(zoneId);
  log(state, `You fly to ${zone.hubName}${cost ? ` for ${cost} gold` : ''}.`, 'system');
  fx(state, { type: 'ring', x: state.position.x, z: state.position.z, radius: 4, school: 'holy' });
  toast(state, { title: zone.name, text: zone.desc, icon: '🦅', kind: 'travel' });
  void current;
  return true;
}

export function hearthstone(state) {
  if (state.dead) return false;
  if (state.inCombat) {
    log(state, 'You cannot use your Hearthstone in combat.', 'warn');
    return false;
  }
  if (state.hearthCd > 0) {
    log(state, `Hearthstone is not ready (${Math.ceil(state.hearthCd)}s).`, 'info');
    return false;
  }
  state.hearthCd = HEARTH_COOLDOWN;
  clearCombat(state);
  const hub = hubForZone('crossroads');
  state.position.x = hub.x + 1.5;
  state.position.z = hub.z + 4;
  state.position.y = heightAt(state.position.x, state.position.z);
  state.moveTarget = null;
  state.pending = null;
  state.action = null;
  state.targetId = null;
  state.mounted = false;
  log(state, 'You return home to the Crossroads.', 'system');
  fx(state, { type: 'ring', x: state.position.x, z: state.position.z, radius: 4, school: 'holy' });
  return true;
}

// ---------------------------------------------------------------------------
// Movement & gathering
// ---------------------------------------------------------------------------

export function cancelAction(state) {
  state.action = null;
}

export function moveTo(state, x, z) {
  if (state.dead) return;
  state.action = null;
  state.pending = null;
  state.moveTarget = { x, z };
}

function setDestination(state, x, z) {
  state.moveTarget = { x, z };
}

export function setInput(state, dx, dz) {
  const len = Math.hypot(dx, dz);
  if (len > 0.001) {
    state.input.x = dx / len;
    state.input.z = dz / len;
  } else {
    state.input.x = 0;
    state.input.z = 0;
  }
}

export function interactNode(state, nodeId) {
  if (state.dead) return false;
  const node = NODE_BY_ID[nodeId];
  if (!node) return false;
  const def = NODE_TYPES[node.type];
  if (!def) return false;
  if (isNodeDepleted(state, node)) {
    log(state, `The ${def.name} is depleted. It will respawn soon.`, 'info');
    return false;
  }
  const level = getSkillLevel(state, def.skill);
  if (level < def.levelReq) {
    log(state, `You need ${SKILLS[def.skill].name} level ${def.levelReq} to gather that.`, 'warn');
    toast(state, {
      title: `${SKILLS[def.skill].name} ${def.levelReq} required`,
      text: `Your ${SKILLS[def.skill].name} is level ${level}.`,
      icon: SKILLS[def.skill].icon,
      kind: 'warn',
    });
    return false;
  }
  if (state.inCombat) {
    log(state, 'You cannot gather while in combat.', 'warn');
    return false;
  }
  if (def.item && !canAddItem(state, def.item, def.qty)) {
    log(state, 'Your inventory is full.', 'warn');
    return false;
  }
  if (!def.item && emptySlots(state.inventory) === 0) {
    log(state, 'Your inventory is full.', 'warn');
    return false;
  }
  cancelAction(state);
  state.pending = { type: 'gather', nodeId };
  let sx;
  let sz;
  if (def.kind === 'fish' && node.lakeId) {
    const lake = LAKES.find((l) => l.id === node.lakeId);
    const dx = node.x - lake.x;
    const dz = node.z - lake.z;
    const len = Math.hypot(dx, dz) || 1;
    sx = lake.x + (dx / len) * lake.radius * 1.38;
    sz = lake.z + (dz / len) * lake.radius * 1.38;
  } else {
    let dx = state.position.x - node.x;
    let dz = state.position.z - node.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) {
      dx = 1;
      dz = 0;
    } else {
      dx /= len;
      dz /= len;
    }
    sx = node.x + dx * 2.4;
    sz = node.z + dz * 2.4;
  }
  if (dist2d(state.position.x, state.position.z, sx, sz) > 0.4) {
    setDestination(state, sx, sz);
  } else {
    state.moveTarget = null;
  }
  return true;
}

function isNodeDepleted(state, node) {
  const def = NODE_TYPES[node.type];
  if (!def.charges) return false; // infinite (fishing)
  const ns = state.world.nodes[node.id];
  return !ns || ns.charges <= 0;
}

function gatherReach(def) {
  return def.kind === 'fish' ? 5.7 : 3.9;
}

function startGather(state, node) {
  state.action = { kind: 'gather', nodeId: node.id, timer: GATHER_INTERVAL * 0.55, duration: GATHER_INTERVAL };
  state.pending = null;
  state.moveTarget = null;
  state.autoTimer = Math.max(state.autoTimer, 0.4);
}

function rollRelic(state) {
  const total = RELIC_TABLE.reduce((a, r) => a + r.weight, 0);
  let roll = rand(state) * total;
  for (const r of RELIC_TABLE) {
    roll -= r.weight;
    if (roll <= 0) return r.id;
  }
  return RELIC_TABLE[0].id;
}

function openChest(state, node, def) {
  const ns = state.world.nodes[node.id];
  const zoneDef = ZONES[node.zoneId] || ZONES.crossroads;
  const tier = def.tier || 'low';
  const avgLevel = zoneDef.id === 'crossroads' ? 3 : Math.round((zoneDef.levelRange[0] + zoneDef.levelRange[1]) / 2);
  const gained = [];
  const give = (id, qty = 1) => {
    const added = addItem(state, id, qty, { sellOverflow: true });
    if (added > 0) gained.push({ id, qty: added });
    return added;
  };

  const goldGain = Math.max(2, Math.round(avgLevel * (1.2 + rand(state) * 1.1) + 5));
  state.gold += goldGain;
  state.stats.goldEarned += goldGain;
  fx(state, { type: 'float', targetKind: 'player', text: `+${goldGain}g`, color: '#fbbf24', size: 'small' });

  if (tier === 'low') {
    give('minorHealingPotion', 1);
    if (rand(state) < 0.7) give('linenCloth', 2);
    if (rand(state) < 0.4) give('roastedBoar', 1);
  } else if (tier === 'mid') {
    give(rand(state) < 0.5 ? 'healingPotion' : 'minorHealingPotion', 1);
    if (rand(state) < 0.7) give('silkCloth', 2);
    if (rand(state) < 0.4) give('grilledWolfSteak', 1);
  } else {
    give(rand(state) < 0.6 ? 'greaterHealingPotion' : 'healingPotion', 1);
    if (rand(state) < 0.7) give('mageweaveCloth', 2);
    if (rand(state) < 0.5) give('heartyStew', 1);
  }
  if (rand(state) < 0.3) give('emptyVial', 2);
  if (rand(state) < 0.6) {
    const gearId = rollGear(avgLevel + 2, () => rand(state), state.className);
    const added = give(gearId, 1);
    if (added > 0) log(state, `The chest contains: ${ITEMS[gearId].name}!`, 'loot');
  }

  state.stats.chestsOpened = (state.stats.chestsOpened || 0) + 1;
  for (const g of gained) {
    fx(state, { type: 'float', targetKind: 'player', text: `+${g.qty} ${ITEMS[g.id].name}`, color: '#fde68a', size: 'small' });
  }
  const contents = gained.map((g) => ITEMS[g.id]?.name).filter(Boolean).join(', ');
  fx(state, { type: 'ring', x: node.x, z: node.z, radius: 2.4, school: 'holy' });
  fx(state, { type: 'nodeHit', nodeId: node.id, color: def.accent, kind: 'chest' });
  log(state, `You open the Treasure Chest: ${goldGain} gold${contents ? `, ${contents}` : ''}.`, 'loot');
  questEvent(state, { type: 'chest', count: 1 });

  if (def.charges > 0 && ns) {
    ns.charges -= 1;
    if (ns.charges <= 0) {
      ns.respawnAt = state.time + def.respawn;
      cancelAction(state);
    }
  }
}

function finishGather(state, node) {
  const def = NODE_TYPES[node.type];
  const ns = state.world.nodes[node.id];
  if (def.kind === 'chest') {
    openChest(state, node, def);
    return;
  }
  const skillLevel = getSkillLevel(state, def.skill);
  let gainedItems = [];
  let questItem = null;
  let questQty = 1;
  let didDig = false;

  if (def.kind === 'dig') {
    const relic = rollRelic(state);
    const added = addItem(state, relic, 1, { sellOverflow: true });
    if (added === 0) {
      log(state, 'Your inventory is full.', 'warn');
      cancelAction(state);
      return;
    }
    gainedItems.push({ id: relic, qty: 1 });
    didDig = true;
    state.stats.dug += 1;
  } else if (def.kind === 'fish') {
    if (!canAddItem(state, def.item, def.qty)) {
      log(state, 'Your inventory is full.', 'warn');
      cancelAction(state);
      return;
    }
    addItem(state, def.item, def.qty);
    gainedItems.push({ id: def.item, qty: def.qty });
    questItem = def.item;
    questQty = def.qty;
  } else if (def.kind === 'ore') {
    if (!canAddItem(state, def.item, def.qty)) {
      log(state, 'Your inventory is full.', 'warn');
      cancelAction(state);
      return;
    }
    addItem(state, def.item, def.qty);
    gainedItems.push({ id: def.item, qty: def.qty });
    questItem = def.item;
    questQty = def.qty;
    const gem = MINING_GEMS[def.item];
    const gemChance = 0.12 + Math.min(0.18, skillLevel * 0.002);
    if (gem && rand(state) < gemChance) {
      addItem(state, gem, 1, { sellOverflow: true });
      gainedItems.push({ id: gem, qty: 1 });
      log(state, `A ${ITEMS[gem].name} pops out of the vein!`, 'loot');
    }
  } else {
    if (!canAddItem(state, def.item, def.qty)) {
      log(state, 'Your inventory is full.', 'warn');
      cancelAction(state);
      return;
    }
    addItem(state, def.item, def.qty);
    gainedItems.push({ id: def.item, qty: def.qty });
    questItem = def.item;
    questQty = def.qty;
  }

  addSkillXp(state, def.skill, def.xp, { showText: true });
  state.stats.nodesGathered += 1;
  for (const g of gainedItems) {
    fx(state, { type: 'float', targetKind: 'player', text: `+${g.qty} ${ITEMS[g.id].name}`, color: '#fde68a', size: 'small' });
  }
  fx(state, { type: 'nodeHit', nodeId: node.id, color: def.accent, kind: def.kind });
  log(state, `You gather: ${gainedItems.map((g) => ITEMS[g.id].name).join(', ')}.`, 'gather');

  if (questItem) questEvent(state, { type: 'gather', item: questItem, qty: questQty });
  if (didDig) questEvent(state, { type: 'dig', count: 1 });

  if (def.charges > 0 && ns) {
    ns.charges -= 1;
    if (ns.charges <= 0) {
      ns.respawnAt = state.time + def.respawn;
      cancelAction(state);
      log(state, `The ${def.name} is depleted.`, 'info');
    }
  }
}

// ---------------------------------------------------------------------------
// Buffs, healing, pets
// ---------------------------------------------------------------------------

export function applyPlayerBuff(state, def) {
  const duration = def.duration || 10;
  const existing = state.buffs.find((b) => b.id === def.id);
  if (existing) {
    existing.remaining = duration;
    existing.duration = duration;
    if (def.mods) existing.mods = def.mods;
    if (def.shield) existing.shield = def.shield;
    if (def.hotHps) existing.hotHps = def.hotHps;
  } else {
    state.buffs.push({
      id: def.id,
      name: def.name || def.id,
      icon: def.icon || '✨',
      remaining: duration,
      duration,
      mods: def.mods || null,
      shield: def.shield || 0,
      hotHps: def.hotHps || 0,
      tickAcc: 0,
    });
  }
}

export function healPlayer(state, amount, opts = {}) {
  if (state.dead) return 0;
  const st = getStats(state);
  const before = state.hp;
  state.hp = Math.min(st.maxHp, state.hp + Math.max(0, Math.round(amount)));
  const healed = state.hp - before;
  if (healed > 0) {
    fx(state, { type: 'float', targetKind: 'player', text: `+${healed}`, color: '#4ade80', size: opts.small ? 'small' : 'normal' });
    if (opts.fx) fx(state, { type: 'heal', targetKind: 'player', school: opts.school || 'nature' });
  }
  return healed;
}

function applyDebuff(state, mob, def) {
  if (!mob.alive) return;
  let duration = def.duration;
  if (mob.elite) duration = Math.max(0.5, duration * 0.5);
  const existing = mob.debuffs.find((d) => d.id === def.id);
  if (existing) {
    existing.remaining = Math.max(existing.remaining, duration);
    existing.duration = duration;
    if (def.slowPct != null) existing.slowPct = def.slowPct;
    if (def.stun) existing.stun = true;
    if (def.root) existing.root = true;
  } else {
    mob.debuffs.push({
      id: def.id,
      name: def.name,
      icon: def.icon || '💫',
      remaining: duration,
      duration,
      slowPct: def.slowPct || 0,
      stun: !!def.stun,
      root: !!def.root,
    });
  }
  void state;
}

function addDot(state, mob, dot) {
  if (!mob.alive) return;
  const existing = mob.dots.find((d) => d.id === dot.id);
  if (existing) {
    existing.remaining = dot.duration;
    existing.duration = dot.duration;
    existing.dps = Math.max(existing.dps, dot.dps);
    existing.school = dot.school;
  } else {
    mob.dots.push({ ...dot, remaining: dot.duration, duration: dot.duration, tickAcc: 0 });
  }
  void state;
}

function mobStunned(mob) {
  return mob.debuffs.some((d) => d.stun);
}
function mobRooted(mob) {
  return mob.debuffs.some((d) => d.root);
}
function mobSlow(mob) {
  let s = 0;
  for (const d of mob.debuffs) s = Math.max(s, d.slowPct || 0);
  return clamp(s, 0, 0.9);
}
function mobHasBleed(mob) {
  return mob.dots.some((d) => d.school === 'bleed');
}

// ---------------------------------------------------------------------------
// Combat: player actions
// ---------------------------------------------------------------------------

export function getMob(state, mobId) {
  if (!mobId) return null;
  return state.world.mobs[mobId] || null;
}

export function getTargetMob(state) {
  const mob = getMob(state, state.targetId);
  if (!mob || !mob.alive) return null;
  return mob;
}

function ensureTarget(state) {
  const cur = getTargetMob(state);
  if (cur) return cur;
  let best = null;
  let bestD = 34;
  for (const id of Object.keys(state.world.mobs)) {
    const mob = state.world.mobs[id];
    if (!mob.alive || !mob.aggro) continue;
    const d = distToPlayer(state, mob.x, mob.z);
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  state.targetId = best;
  return best ? state.world.mobs[best] : null;
}

export function interactMob(state, mobId) {
  if (state.dead) return false;
  const mob = getMob(state, mobId);
  if (!mob) return false;
  const spawn = MOB_SPAWN_BY_ID[mobId];
  const def = spawn ? MOB_TYPES[spawn.type] : null;
  if (!mob.alive) {
    log(state, `${def?.name || 'That creature'} is dead. It will return soon.`, 'info');
    return false;
  }
  cancelAction(state);
  state.targetId = mobId;
  state.pending = { type: 'mob', mobId };
  const cls = getClass(state);
  const range = cls.auto.range;
  const d = distToPlayer(state, mob.x, mob.z);
  if (d <= range + 0.8) {
    state.pending = null;
    state.moveTarget = null;
    return true;
  }
  let dx = state.position.x - mob.x;
  let dz = state.position.z - mob.z;
  const len = Math.hypot(dx, dz) || 1;
  dx /= len;
  dz /= len;
  const standDist = Math.max(1.6, Math.min(range * 0.8, 8));
  setDestination(state, mob.x + dx * standDist, mob.z + dz * standDist);
  return true;
}

export function selectNearestMob(state) {
  let best = null;
  let bestD = 40;
  for (const id of Object.keys(state.world.mobs)) {
    const mob = state.world.mobs[id];
    if (!mob.alive) continue;
    const d = distToPlayer(state, mob.x, mob.z);
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  if (!best) {
    log(state, 'No enemies nearby.', 'info');
    return false;
  }
  return interactMob(state, best);
}

export function castAbility(state, abilityId) {
  if (state.dead) return false;
  const ability = ABILITIES[abilityId];
  if (!ability) return false;
  if (!isAbilityUnlocked(state, abilityId)) {
    log(state, `${ability.name} is not unlocked yet.`, 'warn');
    return false;
  }
  if ((state.cooldowns[abilityId] || 0) > 0) return false;
  if (state.gcd > 0) return false;

  const resDef = getResourceDef(state);
  const cost = ability.cost || 0;
  if (state.resource + 0.001 < cost) {
    log(state, `Not enough ${resDef.name}.`, 'warn');
    return false;
  }

  const st = getStats(state);
  const cls = getClass(state);
  const target = getTargetMob(state);

  if (ability.target === 'enemy') {
    if (!target) {
      log(state, 'You have no target.', 'warn');
      return false;
    }
    const d = distToPlayer(state, target.x, target.z);
    if (d > ability.range + 1.6) {
      log(state, 'Out of range.', 'warn');
      return false;
    }
  }

  const comboMax = cls.combo ? cls.comboMax || 5 : 0;
  if (ability.finisher && state.combo < 1) {
    log(state, `You need ${cls.comboName || 'Combo Points'} first.`, 'warn');
    return false;
  }

  // Self-target AoE abilities need at least one enemy in range.
  const aoeEff = ability.effects.find((e) => e.aoe && ['damage', 'dot', 'slow', 'root', 'stun'].includes(e.type));
  if (ability.target === 'self' && aoeEff) {
    const hasAny = Object.values(state.world.mobs).some(
      (m) => m.alive && distToPlayer(state, m.x, m.z) <= aoeEff.aoe + 0.5,
    );
    if (!hasAny) {
      log(state, 'No enemies nearby.', 'warn');
      return false;
    }
  }

  cancelAction(state);
  state.pending = null;
  state.moveTarget = null;

  const comboAtStart = state.combo;
  if (cost > 0) state.resource = Math.max(0, state.resource - cost);
  if (ability.cooldown > 0) state.cooldowns[abilityId] = ability.cooldown;
  state.gcd = ability.gcd ?? cls.gcd;
  if (ability.finisher) state.combo = 0;

  const ctx = {
    ability,
    combo: comboAtStart,
    power: st.power,
    dmgMult: st.dmgMult,
    healMult: st.healMult,
    crit: st.crit,
    ranged: ability.range > 6,
    cls,
  };

  for (const eff of ability.effects) {
    applyEffect(state, ctx, eff);
  }
  applyAbilityProcs(state, ability, ctx);

  if (ability.skill) addSkillXp(state, ability.skill, 1 + state.level * 0.12, { showText: false });
  if (ability.target === 'enemy' && ctx.ranged && !['charge', 'grip'].includes(ability.effects[0]?.type)) {
    // projectile visuals are emitted by damage effects; for pure utility casts emit a bolt
    const hasDamage = ability.effects.some((e) => ['damage', 'dot'].includes(e.type));
    if (!hasDamage && target) {
      fx(state, { type: 'projectile', toKind: 'mob', toId: state.targetId, school: ability.school, from: 'player' });
    }
  }
  state.autoTimer = Math.min(state.autoTimer, 0.35);
  return true;
}

function applyAbilityProcs(state, ability, ctx) {
  // Currently no hidden procs — keeps behavior deterministic and testable.
  void state;
  void ability;
  void ctx;
}

function comboMult(eff, combo) {
  return (eff.mult ?? 1) + (eff.perCombo ?? 0) * combo;
}

function effectDuration(eff, combo) {
  return (eff.duration ?? 0) + (eff.perComboDuration ?? 0) * combo;
}

function targetList(state, eff, ctx, target) {
  const mobs = Object.values(state.world.mobs);
  if (eff.aoe) {
    return mobs.filter((m) => m.alive && distToPlayer(state, m.x, m.z) <= eff.aoe);
  }
  if (eff.aroundTarget) {
    if (!target || !target.alive) return [];
    const list = mobs.filter((m) => m.alive && dist2d(m.x, m.z, target.x, target.z) <= eff.aroundTarget);
    if (!list.includes(target) && target.alive) list.push(target);
    return list;
  }
  return target && target.alive ? [target] : [];
}

function applyEffect(state, ctx, eff) {
  const ability = ctx.ability;
  const target = getTargetMob(state);
  const st = ctx;

  switch (eff.type) {
    case 'damage': {
      const targets = targetList(state, eff, ctx, target);
      let drainTotal = 0;
      for (const mob of targets) {
        const hits = eff.hits || 1;
        for (let h = 0; h < hits; h += 1) {
          if (!mob.alive) break;
          let raw = st.power * comboMult(eff, ctx.combo) * st.dmgMult + (eff.flat || 0);
          if (eff.execute && mob.hp / mob.maxHp < 0.3) raw *= 2.2;
          if (eff.bonusVsBleed && mobHasBleed(mob)) raw *= 1 + eff.bonusVsBleed;
          raw *= 0.92 + rand(state) * 0.16;
          const crit = rand(state) < st.crit;
          if (crit) raw *= 2;
          const amount = Math.max(1, Math.round(raw));
          const dealt = dealDamageToMob(state, mob, amount, {
            school: ability.school,
            crit,
            ranged: st.ranged,
            from: 'player',
          });
          if (eff.drainPct) drainTotal += dealt * eff.drainPct;
        }
      }
      if (drainTotal > 0) healPlayer(state, Math.round(drainTotal * st.healMult), { fx: true, school: 'shadow' });
      break;
    }
    case 'dot': {
      const targets = targetList(state, eff, ctx, target);
      const duration = effectDuration(eff, ctx.combo);
      for (const mob of targets) {
        if (!mob.alive) continue;
        const dps = st.power * comboMult(eff, ctx.combo) * st.dmgMult;
        addDot(state, mob, {
          id: `${ability.id}_dot`,
          name: ability.name,
          icon: ability.icon,
          dps,
          duration,
          school: eff.school || ability.school,
        });
      }
      break;
    }
    case 'heal': {
      const raw = st.power * comboMult(eff, ctx.combo) * st.healMult + (eff.flat || 0) + (eff.pct || 0) * (getStats(state).maxHp);
      healPlayer(state, Math.round(raw), { fx: true, school: ability.school });
      break;
    }
    case 'hot': {
      const duration = effectDuration(eff, ctx.combo);
      const hps = st.power * comboMult(eff, ctx.combo) * st.healMult;
      applyPlayerBuff(state, {
        id: `${ability.id}_hot`,
        name: ability.name,
        icon: ability.icon,
        duration,
        hotHps: hps,
      });
      fx(state, { type: 'heal', targetKind: 'player', school: ability.school });
      break;
    }
    case 'shield': {
      const amount = Math.round((eff.pct || 0) * getStats(state).maxHp + st.power * (eff.mult || 0));
      applyPlayerBuff(state, {
        id: `${ability.id}_shield`,
        name: ability.name,
        icon: ability.icon,
        duration: eff.duration || 10,
        shield: amount,
      });
      fx(state, { type: 'float', targetKind: 'player', text: `Shield ${amount}`, color: '#7dd3fc' });
      fx(state, { type: 'heal', targetKind: 'player', school: 'frost' });
      break;
    }
    case 'buff': {
      const duration = effectDuration(eff, ctx.combo);
      applyPlayerBuff(state, {
        id: eff.id || ability.id,
        name: eff.name || ability.name,
        icon: eff.icon || ability.icon,
        duration,
        mods: eff.mods || {},
      });
      fx(state, { type: 'buff', targetKind: 'player', school: ability.school });
      break;
    }
    case 'stun': {
      const targets = targetList(state, eff, ctx, target);
      const duration = effectDuration(eff, ctx.combo);
      for (const mob of targets) {
        applyDebuff(state, mob, {
          id: `stun_${ability.id}`,
          name: 'Stunned',
          icon: '💫',
          duration,
          stun: true,
        });
        const stunMobId = findMobId(state, mob);
        fx(state, { type: 'float', targetKind: 'mob', targetId: stunMobId, text: 'Stunned', color: '#fde68a', size: 'small' });
        fx(state, { type: 'impact', targetKind: 'mob', targetId: stunMobId, school: 'arcane' });
      }
      break;
    }
    case 'root': {
      const targets = targetList(state, eff, ctx, target);
      const duration = effectDuration(eff, ctx.combo);
      for (const mob of targets) {
        applyDebuff(state, mob, {
          id: `root_${ability.id}`,
          name: 'Rooted',
          icon: '🌿',
          duration,
          root: true,
        });
        fx(state, { type: 'float', targetKind: 'mob', targetId: findMobId(state, mob), text: 'Rooted', color: '#86efac', size: 'small' });
      }
      break;
    }
    case 'slow': {
      const targets = targetList(state, eff, ctx, target);
      const duration = effectDuration(eff, ctx.combo);
      for (const mob of targets) {
        applyDebuff(state, mob, {
          id: `slow_${ability.id}`,
          name: 'Slowed',
          icon: '🐌',
          duration,
          slowPct: eff.pct || 0.3,
        });
      }
      break;
    }
    case 'combo': {
      const cls = ctx.cls;
      if (cls.combo) {
        const cap = cls.comboMax || 5;
        state.combo = Math.min(cap, state.combo + (eff.amount || 1));
        fx(state, { type: 'float', targetKind: 'player', text: `${cls.comboIcon || '🎯'} ${state.combo}`, color: '#fde047', size: 'small' });
      }
      break;
    }
    case 'resource': {
      const st2 = getStats(state);
      const gain = (eff.flat || 0) + (eff.pct || 0) * st2.maxResource;
      const before = state.resource;
      state.resource = clamp(state.resource + gain, 0, st2.maxResource);
      const gained = Math.round(state.resource - before);
      if (gained > 0) {
        fx(state, { type: 'float', targetKind: 'player', text: `+${gained}`, color: getResourceDef(state).color, size: 'small' });
      }
      break;
    }
    case 'charge': {
      if (!target) break;
      let dx = state.position.x - target.x;
      let dz = state.position.z - target.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) {
        dx = 0;
        dz = 1;
      } else {
        dx /= len;
        dz /= len;
      }
      state.position.x = target.x + dx * 2.0;
      state.position.z = target.z + dz * 2.0;
      state.position.y = heightAt(state.position.x, state.position.z);
      state.facing = Math.atan2(target.x - state.position.x, target.z - state.position.z);
      state.moveTarget = null;
      state.pending = null;
      fx(state, { type: 'ring', x: state.position.x, z: state.position.z, radius: 2.4, school: 'physical' });
      fx(state, { type: 'swing', targetKind: 'mob', targetId: state.targetId, school: 'physical' });
      break;
    }
    case 'grip': {
      if (!target) break;
      let dx = target.x - state.position.x;
      let dz = target.z - state.position.z;
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;
      target.x = state.position.x + dx * 2.2;
      target.z = state.position.z + dz * 2.2;
      fx(state, { type: 'projectile', toKind: 'mob', toId: state.targetId, school: 'shadow', from: 'player' });
      fx(state, { type: 'impact', targetKind: 'mob', targetId: state.targetId, school: 'shadow' });
      break;
    }
    case 'summon': {
      const pet = {
        kind: eff.kind,
        name: eff.name || cap(eff.kind),
        icon: PET_ICONS[eff.kind] || '🐾',
        remaining: eff.duration || 0,
        duration: eff.duration || 0,
        attackTimer: 0.5,
        petMult: eff.petMult || 0.5,
      };
      if (eff.temp) {
        state.tempPet = pet;
      } else {
        state.pet = pet;
      }
      log(state, `You summon ${pet.name}.`, 'combat');
      fx(state, { type: 'ring', x: state.position.x, z: state.position.z, radius: 2.6, school: ability.school });
      fx(state, { type: 'float', targetKind: 'player', text: pet.name, color: '#c4b5fd' });
      break;
    }
    default:
      break;
  }
}

function findMobId(state, mob) {
  for (const [id, m] of Object.entries(state.world.mobs)) if (m === mob) return id;
  return null;
}

export function dealDamageToMob(state, mob, amount, opts = {}) {
  if (!mob.alive) return 0;
  const prevHp = mob.hp;
  const mobId = opts.mobId || findMobId(state, mob);
  if (!mob.aggro) {
    mob.aggro = true;
    if (!getTargetMob(state)) state.targetId = mobId;
  }
  let incoming = amount;
  if (mob.shield > 0) {
    const absorbed = Math.min(mob.shield, incoming);
    mob.shield -= absorbed;
    incoming -= absorbed;
    fx(state, {
      type: 'float',
      targetKind: 'mob',
      targetId: mobId,
      text: `-${Math.round(absorbed)} shield`,
      color: '#7dd3fc',
      size: 'small',
    });
    if (mob.shield <= 0.001) mob.shield = 0;
    if (incoming <= 0) {
      if (!opts.dot) fx(state, { type: 'impact', targetKind: 'mob', targetId: mobId, school: opts.school || 'physical' });
      return 0;
    }
  }
  mob.hp = Math.max(0, mob.hp - incoming);
  state.stats.damageDealt += incoming;
  const school = opts.school || 'physical';
  const color = opts.crit ? '#ffd166' : opts.from === 'pet' || opts.from === 'tempPet' ? '#c4b5fd' : SCHOOL_COLORS[school] || '#fff';
  fx(state, {
    type: 'float',
    targetKind: 'mob',
    targetId: mobId,
    text: String(Math.round(incoming)),
    color,
    size: opts.crit ? 'crit' : 'normal',
  });
  if (opts.ranged) {
    fx(state, { type: 'projectile', toKind: 'mob', toId: mobId, school, from: opts.from || 'player' });
  }
  if (!opts.dot) {
    fx(state, { type: 'impact', targetKind: 'mob', targetId: mobId, school });
    if (opts.from === 'player' || !opts.from) {
      // swing animation for melee basics
    }
  } else if (rand(state) < 0.5) {
    fx(state, { type: 'impact', targetKind: 'mob', targetId: mobId, school });
  }
  if (opts.crit && opts.from === 'player') fx(state, { type: 'crit', targetKind: 'mob', targetId: mobId });

  const spawn = MOB_SPAWN_BY_ID[mobId];
  const def = spawn ? MOB_TYPES[spawn.type] : null;
  if (def?.elite && !mob.enraged && mob.hp > 0 && mob.hp <= mob.maxHp * 0.5) {
    mob.enraged = true;
    log(state, `${def.name} becomes enraged!`, 'combat');
    toast(state, { title: 'Enrage!', text: `${def.name} is enraged — damage increased!`, icon: '💢', kind: 'warn' });
    fx(state, { type: 'ring', x: mob.x, z: mob.z, radius: 7, school: 'fire' });
  }

  if (mob.hp <= 0) {
    killMob(state, mob, mobId, def, opts);
  }
  return Math.min(prevHp, Math.round(incoming));
}

function killMob(state, mob, mobId, def, opts) {
  mob.alive = false;
  mob.hp = 0;
  mob.aggro = false;
  mob.dots = [];
  mob.debuffs = [];
  mob.enraged = false;
  mob.shield = 0;
  mob.frenzyTimer = 0;
  mob.specialTimer = 4;
  const spawn = MB_SPAWN(mobId);
  const boss = !!spawn?.boss;
  const elite = !!def?.elite;
  mob.respawnAt = state.time + (boss ? BOSS_RESPAWN : elite ? 55 : MOB_RESPAWN) + rand(state) * 6;

  state.stats.kills += 1;
  if (boss) state.stats.bosses += 1;
  const mods = getMods(state);

  // XP
  const xp = def ? mobXp(def.level, elite) : 10;
  addCharXp(state, Math.round(xp * (1 + (mods.xpPct || 0))), { showText: true });

  // Gold
  const baseGold = def ? 1 + def.level * 0.9 * rand(state) + def.level * 0.5 : 1;
  const gold = Math.max(1, Math.round(baseGold * (elite ? 3 : 1) * (1 + mods.goldPct)));
  state.gold += gold;
  state.stats.goldEarned += gold;
  fx(state, { type: 'float', targetKind: 'player', text: `+${gold}g`, color: '#fbbf24', size: 'small' });

  // Hide / cloth
  const skin = def?.hide || null;
  const cloth = def?.cloth || null;
  if (skin && rand(state) < (elite ? 1 : 0.8)) {
    const qty = elite ? 2 : 1;
    const added = addItem(state, skin, qty, { sellOverflow: true });
    if (added > 0) {
      state.stats.skinned += 1;
      addSkillXp(state, 'skinning', 3 + Math.round(def.level * 0.35), { showText: true });
      fx(state, { type: 'float', targetKind: 'player', text: `+${qty} ${ITEMS[skin].name}`, color: '#fde68a', size: 'small' });
    }
  }
  if (cloth && rand(state) < (elite ? 1 : 0.7)) {
    const qty = elite ? 3 : 1;
    addItem(state, cloth, qty, { sellOverflow: true });
    fx(state, { type: 'float', targetKind: 'player', text: `+${qty} ${ITEMS[cloth].name}`, color: '#fde68a', size: 'small' });
  }
  const meat = def?.meat || null;
  if (meat && rand(state) < (elite ? 1 : 0.72)) {
    const qty = elite ? 2 : 1;
    const added = addItem(state, meat, qty, { sellOverflow: true });
    if (added > 0) fx(state, { type: 'float', targetKind: 'player', text: `+${qty} ${ITEMS[meat].name}`, color: '#fde68a', size: 'small' });
  }

  // Gear drops
  if (def) {
    const gearRolls = boss ? 2 : elite ? 1 : rand(state) < 0.16 ? 1 : 0;
    for (let i = 0; i < gearRolls; i += 1) {
      const dropLevel = boss ? def.level + 2 : def.level;
      const gearId = rollGear(dropLevel, () => rand(state), state.className);
      const added = addItem(state, gearId, 1, { sellOverflow: true });
      if (added > 0) {
        log(state, `${def.name} drops: ${ITEMS[gearId].name}!`, 'loot');
        fx(state, { type: 'float', targetKind: 'player', text: `${ITEMS[gearId].icon} ${ITEMS[gearId].name}`, color: '#fbbf24' });
      }
    }
    if (rand(state) < 0.12) {
      addItem(state, 'minorHealingPotion', 1, { sellOverflow: true });
    }
  }

  log(state, `Defeated ${def?.name || 'enemy'} (+${xp} XP, +${gold} gold).`, 'combat');
  if (boss && def) {
    toast(state, { title: 'Boss Defeated!', text: `${def.name} has fallen.`, icon: '💀', kind: 'quest' });
  }
  fx(state, { type: 'death', targetKind: 'mob', targetId: mobId, color: def?.color ?? 0xffffff, x: mob.x, z: mob.z });

  if (def) questEvent(state, { type: 'kill', target: def.id, count: 1 });

  // Retarget or clear.
  if (state.targetId === mobId) {
    state.targetId = null;
    ensureTarget(state);
  }
  if (state.pending?.type === 'mob' && state.pending.mobId === mobId) state.pending = null;
  void opts;
}

function MB_SPAWN(mobId) {
  return MOB_SPAWN_BY_ID[mobId];
}

// ---------------------------------------------------------------------------
// Auto attack & enemy AI
// ---------------------------------------------------------------------------

function performAutoAttack(state, stats) {
  const cls = getClass(state);
  const target = getTargetMob(state);
  if (!target) return;
  const d = distToPlayer(state, target.x, target.z);
  if (d > cls.auto.range + 1.5) return;
  const mobId = state.targetId;
  const ranged = cls.auto.range > 6;
  let raw = stats.power * cls.auto.mult * stats.dmgMult * (0.92 + rand(state) * 0.16);
  const crit = rand(state) < stats.crit;
  if (crit) raw *= 2;
  const amount = Math.max(1, Math.round(raw));
  if (!ranged) fx(state, { type: 'swing', targetKind: 'mob', targetId: mobId, school: 'physical' });
  dealDamageToMob(state, target, amount, {
    school: ranged ? (cls.id === 'hunter' ? 'physical' : cls.primarySkill === 'sorcery' ? 'arcane' : 'physical') : 'physical',
    crit,
    ranged,
    from: 'player',
    mobId,
  });
  const defResource = getResourceDef(state);
  if (defResource.autoGain && target) {
    // resource gain applies even if the hit killed the mob
  }
  if (defResource.autoGain) {
    state.resource = clamp(state.resource + defResource.autoGain, 0, stats.maxResource);
  }
  const autoSkill = cls.primarySkill;
  addSkillXp(state, autoSkill, 1 + state.level * 0.12, { showText: false });
}

function updateMobDebuffs(state, mob, dt) {
  // dots
  if (mob.dots.length > 0) {
    for (let i = mob.dots.length - 1; i >= 0; i -= 1) {
      const dot = mob.dots[i];
      if (!dot) continue;
      dot.remaining -= dt;
      dot.tickAcc = (dot.tickAcc || 0) + dt;
      while (dot.tickAcc >= 1 && mob.alive) {
        dot.tickAcc -= 1;
        const dmg = Math.max(1, Math.round(dot.dps));
        const mobId = findMobId(state, mob);
        dealDamageToMob(state, mob, dmg, { school: dot.school, dot: true, mobId });
      }
      if (!mob.alive) return;
      if (mob.dots[i] && mob.dots[i].remaining <= 0) mob.dots.splice(i, 1);
    }
  }
  if (mob.debuffs.length > 0) {
    for (let i = mob.debuffs.length - 1; i >= 0; i -= 1) {
      mob.debuffs[i].remaining -= dt;
      if (mob.debuffs[i].remaining <= 0) mob.debuffs.splice(i, 1);
    }
  }
}

function updateMobs(state, dt, stats) {
  const now = state.time;
  for (const id of Object.keys(state.world.mobs)) {
    const mob = state.world.mobs[id];
    const spawn = MOB_SPAWN_BY_ID[id];
    const def = spawn ? MOB_TYPES[spawn.type] : null;
    if (!mob || !spawn || !def) continue;

    if (!mob.alive) {
      if (now >= mob.respawnAt) {
        mob.alive = true;
        mob.hp = mob.maxHp;
        mob.x = spawn.x;
        mob.z = spawn.z;
        mob.facing = spawn.rot || 0;
        mob.aggro = false;
        mob.dots = [];
        mob.debuffs = [];
        mob.enraged = false;
        mob.attackTimer = 0;
        mob.shield = 0;
        mob.frenzyTimer = 0;
        mob.specialTimer = 4;
        fx(state, { type: 'respawn', mobId: id, x: spawn.x, z: spawn.z, color: def.color });
      }
      continue;
    }

    updateMobDebuffs(state, mob, dt);
    if (!mob.alive) continue;

    if (!mob.aggro) continue;

    if (mob.frenzyTimer > 0) mob.frenzyTimer = Math.max(0, mob.frenzyTimer - dt);
    if ((mob.specialTimer ?? 0) > 0) mob.specialTimer = Math.max(0, mob.specialTimer - dt);

    if (state.dead) {
      resetMob(state, mob, spawn);
      continue;
    }

    const dPlayer = distToPlayer(state, mob.x, mob.z);
    const dSpawn = dist2d(mob.x, mob.z, spawn.x, spawn.z);

    if (dSpawn > MOB_LEASH || dPlayer > MOB_LEASH + 12) {
      resetMob(state, mob, spawn);
      log(state, `${def.name} evades you.`, 'info');
      if (state.targetId === id) {
        state.targetId = null;
        ensureTarget(state);
      }
      continue;
    }

    // Chase
    if (dPlayer > 2.5 && !mobStunned(mob) && !mobRooted(mob)) {
      const slow = mobSlow(mob);
      const speed = MOB_SPEED * (1 - slow) * (mob.enraged ? 1.12 : 1);
      const dx = (state.position.x - mob.x) / (dPlayer || 1);
      const dz = (state.position.z - mob.z) / (dPlayer || 1);
      const step = Math.min(dPlayer - 2.4, speed * dt);
      if (step > 0) {
        mob.x += dx * step;
        mob.z += dz * step;
        mob.facing = Math.atan2(dx, dz);
      }
    } else {
      mob.facing = Math.atan2(state.position.x - mob.x, state.position.z - mob.z);
    }

    // Attack
    if (mobStunned(mob)) {
      mob.attackTimer = Math.max(mob.attackTimer, 0.6);
      continue;
    }
    if (dPlayer <= 3.6) {
      mob.attackTimer = (mob.attackTimer || 0) - dt;
      if (mob.attackTimer <= 0) {
        mobAttack(state, mob, def, stats, id);
        mob.attackTimer = MOB_ATTACK_INTERVAL;
        if (state.dead) continue;
      }
    } else {
      mob.attackTimer = Math.max(0, (mob.attackTimer || 0) - dt);
    }
  }
}

function resetMob(state, mob, spawn) {
  mob.aggro = false;
  mob.hp = mob.maxHp;
  mob.dots = [];
  mob.debuffs = [];
  mob.enraged = false;
  mob.attackTimer = 0;
  mob.shield = 0;
  mob.frenzyTimer = 0;
  mob.specialTimer = 4;
  mob.x = spawn.x;
  mob.z = spawn.z;
  mob.facing = spawn.rot || 0;
}

function hitPlayer(state, raw, stats, def, opts = {}) {
  if (state.dead) return null;
  if (rand(state) < stats.mods.dodge) {
    fx(state, { type: 'float', targetKind: 'player', text: 'Dodge', color: '#7dd3fc', size: 'small' });
    return null;
  }
  const crit = opts.crit ?? rand(state) < 0.05;
  let dmg = raw * (crit ? 1.5 : 1);
  const reduction = stats.armorReduction * (opts.armorFactor ?? 1);
  let finalDmg = dmg * (1 - reduction) * (1 + (stats.mods.dmgTakenPct || 0));
  finalDmg = Math.max(1, Math.round(finalDmg));

  // Player shields absorb first.
  let depletedShield = false;
  for (const buff of state.buffs) {
    if (buff.shield > 0 && finalDmg > 0) {
      const absorbed = Math.min(buff.shield, finalDmg);
      buff.shield -= absorbed;
      finalDmg -= absorbed;
      fx(state, { type: 'float', targetKind: 'player', text: `-${absorbed} shield`, color: '#7dd3fc', size: 'small' });
      if (buff.shield <= 0 && buff.id.includes('shield')) depletedShield = true;
    }
  }
  if (depletedShield) state.buffs = state.buffs.filter((b) => !(b.id.includes('shield') && !(b.shield > 0)));

  if (finalDmg > 0) {
    state.hp = Math.max(0, state.hp - finalDmg);
    fx(state, {
      type: 'float',
      targetKind: 'player',
      text: `-${finalDmg}`,
      color: crit ? '#fca5a5' : '#f87171',
      size: crit ? 'crit' : 'normal',
    });
  }
  addSkillXp(state, 'defense', 1 + (def?.level || 1) * 0.12, { showText: false });
  if (state.hp <= 0) die(state);
  return finalDmg;
}

function mobAttack(state, mob, def, stats, mobId) {
  if (state.dead) return;
  const special = def.special;
  if (special && (mob.specialTimer ?? 0) <= 0) {
    mob.specialTimer = special.cooldown || 12;
    performMobSpecial(state, mob, def, stats, mobId, special);
    return;
  }
  const raw = mobHitDamage(def) * (mob.enraged ? 1.3 : 1) * (mob.frenzyTimer > 0 ? 1.35 : 1) * (0.9 + rand(state) * 0.2);
  const crit = rand(state) < 0.05;
  const result = hitPlayer(state, raw, stats, def, { crit, armorFactor: 1 });
  if (result !== null) {
    fx(state, { type: 'mobAttack', mobId, ranged: false, crit });
    fx(state, { type: 'hurt' });
  }
}

function performMobSpecial(state, mob, def, stats, mobId, special) {
  if (state.dead || !mob.alive) return;
  const kind = special.type;
  if (kind === 'frenzy') {
    mob.frenzyTimer = special.duration || 6;
    fx(state, { type: 'ring', x: mob.x, z: mob.z, radius: 2.8, school: 'fire' });
    fx(state, { type: 'float', targetKind: 'mob', targetId: mobId, text: 'Frenzy!', color: '#fbbf24', size: 'small' });
    log(state, `${def.name} flies into a frenzy!`, 'combat');
    return;
  }
  if (kind === 'heal') {
    const amount = Math.round(mob.maxHp * (special.pct || 0.12));
    const before = mob.hp;
    mob.hp = Math.min(mob.maxHp, mob.hp + amount);
    const healed = Math.round(mob.hp - before);
    fx(state, { type: 'heal', targetKind: 'mob', targetId: mobId, school: 'nature' });
    if (healed > 0) {
      fx(state, { type: 'float', targetKind: 'mob', targetId: mobId, text: `+${healed}`, color: '#4ade80', size: 'small' });
      log(state, `${def.name} heals itself for ${healed}.`, 'combat');
    }
    return;
  }
  if (kind === 'shield') {
    const shield = Math.round(mob.maxHp * (special.pct || 0.15));
    mob.shield = Math.max(mob.shield || 0, shield);
    fx(state, { type: 'ring', x: mob.x, z: mob.z, radius: 2.6, school: 'arcane' });
    fx(state, { type: 'float', targetKind: 'mob', targetId: mobId, text: 'Shield!', color: '#7dd3fc', size: 'small' });
    log(state, `${def.name} shields itself!`, 'combat');
    return;
  }
  if (kind === 'bolt') {
    const raw = mobHitDamage(def) * (special.power || 1.35) * (mob.enraged ? 1.3 : 1) * (0.9 + rand(state) * 0.2);
    const school = special.school || 'shadow';
    fx(state, { type: 'projectile', from: 'mob', fromId: mobId, toKind: 'player', school });
    fx(state, { type: 'float', targetKind: 'mob', targetId: mobId, text: special.name || 'Spell!', color: SCHOOL_COLORS[school] || '#c084fc', size: 'small' });
    const crit = rand(state) < 0.05;
    const result = hitPlayer(state, raw, stats, def, { crit, armorFactor: 0.35 });
    if (result !== null) fx(state, { type: 'hurt' });
    log(state, `${def.name} casts ${special.name || 'a spell'}!`, 'combat');
    return;
  }
  if (kind === 'slam') {
    const raw =
      mobHitDamage(def) * (special.power || 1.7) * (mob.enraged ? 1.3 : 1) * (mob.frenzyTimer > 0 ? 1.35 : 1) * (0.9 + rand(state) * 0.2);
    fx(state, { type: 'ring', x: mob.x, z: mob.z, radius: 4, school: 'physical' });
    fx(state, { type: 'float', targetKind: 'mob', targetId: mobId, text: special.name || 'Slam!', color: '#fca5a5', size: 'small' });
    const crit = rand(state) < 0.08;
    const result = hitPlayer(state, raw, stats, def, { crit, armorFactor: 1 });
    if (result !== null) fx(state, { type: 'hurt' });
    log(state, `${def.name} slams you for a heavy blow!`, 'combat');
    return;
  }
}

function die(state) {
  if (state.dead) return;
  state.dead = true;
  state.hp = 0;
  state.respawnTimer = 3.2;
  state.stats.deaths += 1;
  state.inCombat = false;
  state.mounted = false;
  state.action = null;
  state.pending = null;
  state.moveTarget = null;
  state.pet = null;
  state.tempPet = null;
  state.buffs = [];
  state.targetId = null;
  for (const id of Object.keys(state.world.mobs)) {
    const mob = state.world.mobs[id];
    const spawn = MOB_SPAWN_BY_ID[id];
    if (mob.aggro && spawn) resetMob(state, mob, spawn);
  }
  log(state, 'You have died. Your spirit returns to the nearest graveyard...', 'death');
  toast(state, { title: 'You Died', text: 'Releasing your spirit in a moment...', icon: '💀', kind: 'death' });
  fx(state, { type: 'death', targetKind: 'player', x: state.position.x, z: state.position.z });
}

export function releaseSpirit(state) {
  if (!state.dead) return;
  const zoneId = nearestHubZone(state.position.x, state.position.z);
  const hub = hubForZone(zoneId);
  state.dead = false;
  state.respawnTimer = 0;
  state.position.x = hub.x + 3;
  state.position.z = hub.z + 5;
  state.position.y = heightAt(state.position.x, state.position.z);
  const st = getStats(state);
  state.hp = Math.round(st.maxHp * 0.65);
  const resDef = getResourceDef(state);
  state.resource = resDef.pctStart != null ? Math.round(st.maxResource * 0.4) : resDef.start ?? 0;
  state.facing = Math.PI;
  log(state, `You return to life at ${ZONES[zoneId].hubName}.`, 'system');
  fx(state, { type: 'ring', x: state.position.x, z: state.position.z, radius: 3.5, school: 'holy' });
  fx(state, { type: 'heal', targetKind: 'player', school: 'holy' });
}

function clearCombat(state) {
  state.inCombat = false;
  state.targetId = null;
  for (const id of Object.keys(state.world.mobs)) {
    const mob = state.world.mobs[id];
    const spawn = MOB_SPAWN_BY_ID[id];
    if (mob.aggro && spawn) resetMob(state, mob, spawn);
  }
}

// ---------------------------------------------------------------------------
// Pet updates
// ---------------------------------------------------------------------------

function updatePetSlot(state, slotName, dt, stats) {
  const pet = state[slotName];
  if (!pet) return;
  if (pet.duration > 0) {
    pet.remaining -= dt;
    if (pet.remaining <= 0) {
      log(state, `${pet.name} departs.`, 'combat');
      state[slotName] = null;
      return;
    }
  }
  const target = getTargetMob(state);
  if (!target) return;
  if (distToPlayer(state, target.x, target.z) > 34) return;
  pet.attackTimer = (pet.attackTimer || 0) - dt;
  if (pet.attackTimer > 0) return;
  pet.attackTimer = pet.kind === 'imp' ? 1.6 : 2.0;
  const ranged = pet.kind === 'imp' || pet.kind === 'treant';
  const raw = stats.power * pet.petMult * stats.dmgMult * (0.9 + rand(state) * 0.2);
  const crit = rand(state) < stats.crit;
  const amount = Math.max(1, Math.round(raw * (crit ? 2 : 1)));
  dealDamageToMob(state, target, amount, {
    school: PET_SCHOOLS[pet.kind] || 'physical',
    crit,
    ranged,
    from: slotName === 'tempPet' ? 'tempPet' : 'pet',
    mobId: state.targetId,
  });
}

// ---------------------------------------------------------------------------
// Main update loop
// ---------------------------------------------------------------------------

export function update(state, dtRaw) {
  const dt = clamp(dtRaw || 0, 0, 0.1);
  state.time += dt;
  state.stats.playTime += dt;

  if (state.gcd > 0) state.gcd = Math.max(0, state.gcd - dt);
  if (state.itemCooldown > 0) state.itemCooldown = Math.max(0, state.itemCooldown - dt);
  if (state.hearthCd > 0) state.hearthCd = Math.max(0, state.hearthCd - dt);
  for (const id of Object.keys(state.cooldowns)) {
    state.cooldowns[id] -= dt;
    if (state.cooldowns[id] <= 0) delete state.cooldowns[id];
  }

  if (state.dead) {
    state.respawnTimer -= dt;
    if (state.respawnTimer <= 0) releaseSpirit(state);
    return;
  }

  const stats = getStats(state);

  // Buffs tick (HoT, expiry)
  if (state.buffs.length > 0) {
    const keep = [];
    for (const buff of state.buffs) {
      buff.remaining -= dt;
      if (buff.hotHps > 0) {
        buff.tickAcc = (buff.tickAcc || 0) + dt;
        while (buff.tickAcc >= 1) {
          buff.tickAcc -= 1;
          const healed = healPlayer(state, buff.hotHps, { small: true });
          if (healed > 0) fx(state, { type: 'heal', targetKind: 'player', school: 'nature' });
        }
      }
      if (buff.remaining > 0) keep.push(buff);
    }
    state.buffs = keep;
  }

  // Resource regeneration
  const resDef = getResourceDef(state);
  const regenFactor = 1 + (stats.mods.resourceRegenPct || 0);
  if (resDef.regenPct) {
    const pct = resDef.regenPct * (state.inCombat ? 1 : 2);
    state.resource = clamp(state.resource + stats.maxResource * pct * regenFactor * dt, 0, stats.maxResource);
  } else if (resDef.regen) {
    state.resource = clamp(state.resource + resDef.regen * regenFactor * dt, 0, stats.maxResource);
  }
  if (!state.inCombat) {
    if (resDef.outCombat) state.resource = clamp(state.resource + resDef.outCombat * dt, 0, stats.maxResource);
    if (resDef.outCombatPct) state.resource = clamp(state.resource + stats.maxResource * resDef.outCombatPct * dt, 0, stats.maxResource);
  }

  const pos = state.position;
  const stNow = stats;

  // Input movement cancels gathering/pending.
  const hasInput = Math.abs(state.input.x) + Math.abs(state.input.z) > 0.01;
  if (hasInput) {
    state.action = null;
    state.pending = null;
    state.moveTarget = null;
  }

  // Movement
  let vx = 0;
  let vz = 0;
  if (hasInput) {
    vx = state.input.x;
    vz = state.input.z;
  } else if (state.moveTarget) {
    const dx = state.moveTarget.x - pos.x;
    const dz = state.moveTarget.z - pos.z;
    const d = Math.hypot(dx, dz);
    if (d <= 0.22) {
      state.moveTarget = null;
    } else {
      vx = dx / d;
      vz = dz / d;
    }
  }
  if (vx || vz) {
    const speed = stNow.speed * (state.mounted ? MOUNT_MULT : 1);
    const step = Math.min(speed * dt, Math.hypot((state.moveTarget?.x ?? pos.x) - pos.x, (state.moveTarget?.z ?? pos.z) - pos.z) || speed * dt);
    let nx = pos.x + vx * step;
    let nz = pos.z + vz * step;
    const r = Math.hypot(nx, nz);
    if (r > 270) {
      nx = (nx / r) * 270;
      nz = (nz / r) * 270;
      if (state.moveTarget) state.moveTarget = null;
    }
    // Don't walk into deep water
    if (heightAt(nx, nz) < -1.4) {
      state.moveTarget = null;
    } else {
      pos.x = nx;
      pos.z = nz;
      pos.y = heightAt(nx, nz);
      state.facing = Math.atan2(vx, vz);
    }
    if (state.action) cancelAction(state);
    if (state.mounted && state.inCombat) state.mounted = false;
  }

  // Pending gather/mob approach
  if (state.pending) {
    if (state.pending.type === 'gather') {
      const node = NODE_BY_ID[state.pending.nodeId];
      if (!node) state.pending = null;
      else {
        const def = NODE_TYPES[node.type];
        const d = dist2d(pos.x, pos.z, node.x, node.z);
        if (!state.moveTarget && d > gatherReach(def)) {
          // Re-path if pathing got interrupted.
          state.pending = null;
        } else if (d <= gatherReach(def)) {
          if (isNodeDepleted(state, node)) state.pending = null;
          else startGather(state, node);
        }
      }
    } else if (state.pending.type === 'mob') {
      const mob = getMob(state, state.pending.mobId);
      if (!mob || !mob.alive) state.pending = null;
      else {
        const cls = getClass(state);
        const d = distToPlayer(state, mob.x, mob.z);
        if (d <= cls.auto.range + 0.7) {
          state.pending = null;
          state.moveTarget = null;
        } else if (!state.moveTarget && d > cls.auto.range + 4) {
          state.pending = null;
        }
      }
    }
  }

  // Gathering action
  if (state.action && state.action.kind === 'gather') {
    const node = NODE_BY_ID[state.action.nodeId];
    if (!node) {
      state.action = null;
    } else {
      const def = NODE_TYPES[node.type];
      if (isNodeDepleted(state, node)) {
        state.action = null;
      } else {
        state.action.timer -= dt;
        if (state.action.timer <= 0) {
          finishGather(state, node);
          if (state.action) state.action.timer = state.action.duration;
        }
      }
    }
  }

  // Auto-attack
  const cls = getClass(state);
  const autoTarget = getTargetMob(state);
  if (state.autoTimer > 0) state.autoTimer = Math.max(0, state.autoTimer - dt);
  if (autoTarget && !state.action) {
    const d = distToPlayer(state, autoTarget.x, autoTarget.z);
    if (d <= cls.auto.range + 1.5 && state.autoTimer <= 0) {
      performAutoAttack(state, stNow);
      const after = getStats(state);
      state.autoTimer = after.autoSpeed;
    }
  } else if (!autoTarget && !state.inCombat) {
    state.autoTimer = Math.min(state.autoTimer, 0.1);
  }

  // Player stats may have changed (gear/buffs); clamp
  const stAfter = getStats(state);
  state.hp = Math.min(state.hp, stAfter.maxHp);
  state.resource = Math.min(state.resource, stAfter.maxResource);

  // Enemy AI
  updateMobs(state, dt, stAfter);

  // Pets
  if (!state.dead) {
    updatePetSlot(state, 'pet', dt, stAfter);
    updatePetSlot(state, 'tempPet', dt, stAfter);
  }

  // Combat state
  let anyAggro = false;
  for (const id of Object.keys(state.world.mobs)) {
    if (state.world.mobs[id].alive && state.world.mobs[id].aggro) {
      anyAggro = true;
      break;
    }
  }
  state.inCombat = anyAggro && !state.dead;
  if (state.inCombat && state.mounted) {
    state.mounted = false;
  }
  if (!getTargetMob(state)) {
    if (!ensureTarget(state) && state.targetId) state.targetId = null;
  }

  // Node respawns
  for (const node of NODES) {
    const def = NODE_TYPES[node.type];
    if (!def.charges) continue;
    const ns = state.world.nodes[node.id];
    if (!ns) continue;
    if (ns.charges <= 0 && ns.respawnAt > 0 && state.time >= ns.respawnAt) {
      ns.charges = def.charges;
      ns.respawnAt = 0;
    }
  }

  // NPC quest markers refresh periodically
  state.markerTimer -= dt;
  if (state.markerTimer <= 0) {
    state.markerTimer = 0.7;
    refreshMarkers(state);
  }
}

// ---------------------------------------------------------------------------
// Save / load
// ---------------------------------------------------------------------------

export function serializeGame(state) {
  const clean = { ...state };
  delete clean._rng;
  delete clean.fx;
  delete clean.toasts;
  delete clean.input;
  clean.fx = [];
  clean.toasts = [];
  clean.input = { x: 0, z: 0 };
  clean.log = (state.log || []).slice(-40);
  clean.moveTarget = state.moveTarget || null;
  clean.pending = state.pending || null;
  clean.action = state.action || null;
  return clean;
}

export function deserializeGame(input) {
  let data = input;
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== 'object') return null;
  if (!data.className || !CLASSES[data.className]) return null;
  if (!data.race || !RACES[data.race]) return null;

  const state = { ...data };
  state._rng = makeRng((data.seed || Date.now()) ^ 0x9e3779b9);
  state.version = 1;
  state.fx = [];
  state.toasts = [];
  state.log = Array.isArray(data.log) ? data.log.slice(-60) : [];
  state.input = { x: 0, z: 0 };
  state.moveTarget = null;
  state.pending = null;
  state.action = null;
  state.buffs = Array.isArray(data.buffs) ? data.buffs : [];
  state.talents = data.talents || {};
  state.permanent = { power: 0, crit: 0, stam: 0, ...(data.permanent || {}) };
  state.visited = Array.isArray(data.visited) && data.visited.length ? data.visited : ['crossroads'];
  state.stats = {
    kills: 0,
    deaths: 0,
    bosses: 0,
    nodesGathered: 0,
    itemsCrafted: 0,
    questsCompleted: 0,
    goldEarned: 0,
    playTime: 0,
    damageDealt: 0,
    skinned: 0,
    dug: 0,
    chestsOpened: 0,
    ...(data.stats || {}),
  };
  const savedSettings = data.settings || {};
  state.settings = {
    sound: true,
    showNames: true,
    quality: 'high',
    ...savedSettings,
    keybinds: normalizeKeybinds(savedSettings.keybinds),
    barPosition: normalizeBarPosition(savedSettings.barPosition),
  };
  state.quests = { active: {}, completed: [], cooldowns: {}, ...(data.quests || {}) };
  state.skills = { ...Object.fromEntries(SKILL_IDS.map((id) => [id, 0])), ...(data.skills || {}) };
  state.equipment = { ...Object.fromEntries(EQUIP_SLOTS.map((s) => [s, null])), ...(data.equipment || {}) };
  state.uidCounter = data.uidCounter || 1;
  state.itemCooldown = 0;
  state.gcd = 0;
  state.autoTimer = 0;
  state.targetId = data.targetId || null;

  // Inventory & bank fixed-size arrays
  const inv = freshInventory();
  if (Array.isArray(data.inventory)) {
    for (let i = 0; i < Math.min(INV_SIZE, data.inventory.length); i += 1) inv[i] = data.inventory[i] || null;
  }
  state.inventory = inv;
  const bank = new Array(BANK_SIZE).fill(null);
  if (Array.isArray(data.bank)) {
    for (let i = 0; i < Math.min(BANK_SIZE, data.bank.length); i += 1) bank[i] = data.bank[i] || null;
  }
  state.bank = bank;

  // World: rebuild missing entities against the static layout so saves survive
  // content updates.
  const nodes = {};
  for (const node of NODES) {
    nodes[node.id] = data.world?.nodes?.[node.id] || makeNodeState(node);
  }
  const mobs = {};
  for (const spawn of MOB_SPAWNS) {
    const saved = data.world?.mobs?.[spawn.id];
    const base = makeMobState(spawn);
    if (saved) {
      mobs[spawn.id] = {
        ...base,
        ...saved,
        maxHp: base.maxHp,
        x: Number.isFinite(saved.x) ? saved.x : base.x,
        z: Number.isFinite(saved.z) ? saved.z : base.z,
        dots: Array.isArray(saved.dots) ? saved.dots : [],
        debuffs: Array.isArray(saved.debuffs) ? saved.debuffs : [],
      };
    } else {
      mobs[spawn.id] = base;
    }
  }
  // Mobs left aggroed while offline reset.
  for (const spawn of MOB_SPAWNS) {
    const m = mobs[spawn.id];
    if (m.aggro) resetMob(state, m, spawn);
  }
  state.world = { nodes, mobs };
  if (!state.world.mobs || !state.world.nodes) return null;

  state.position = {
    x: Number.isFinite(data.position?.x) ? data.position.x : 0,
    z: Number.isFinite(data.position?.z) ? data.position.z : 16,
    y: 0,
  };
  state.position.y = heightAt(state.position.x, state.position.z);
  state.dead = false;
  state.respawnTimer = 0;
  state.inCombat = false;
  state.pet = data.pet || null;
  state.tempPet = null;
  state.hearthCd = data.hearthCd || 0;
  state.mounted = false;

  refreshMarkers(state);
  const st = getStats(state);
  if (!Number.isFinite(state.hp) || state.hp <= 0) state.hp = st.maxHp;
  state.hp = Math.min(state.hp, st.maxHp);
  state.resource = clamp(Number.isFinite(state.resource) ? state.resource : 0, 0, st.maxResource);
  return state;
}

export function getWorldSummary() {
  return {
    nodes: NODES.length,
    mobs: MOB_SPAWNS.length,
    npcs: NPCS.length,
    stations: STATIONS.length,
    bosses: BOSS_SPAWNS.length,
    zones: ZONE_IDS.length,
    wildZones: WILD_ZONE_IDS.length,
    quests: QUESTS.length,
    talents: TALENTS.length,
    abilities: ABILITY_LIST.length,
  };
}

// silence unused-import checks for helpers used by UI/tests
export { HUB_PADS, HUB_OFFSETS, ZONE_MOB_TYPES, gearStats, xpBetweenSkillLevels, cap };
