// Item catalogue: materials, consumables, relics and procedurally generated gear.

export const ITEMS = {};

function addItem(id, def) {
  if (ITEMS[id]) throw new Error(`Duplicate item id: ${id}`);
  ITEMS[id] = {
    id,
    stackable: true,
    type: 'misc',
    icon: '📦',
    value: 1,
    ...def,
  };
  return ITEMS[id];
}

export const GEAR_IDS = [];

function addGear(def) {
  const { slot, ilvl, style = 'plate' } = def;
  const stats = gearStats(slot, ilvl, style);
  const item = addItem(def.id, {
    id: def.id,
    name: def.name,
    icon: def.icon,
    type: 'gear',
    slot,
    ilvl,
    levelReq: Math.max(1, Math.round(ilvl)),
    value: Math.round((def.value ?? 6 + ilvl * 2.4) * (slot === 'weapon' ? 1 : 0.9)),
    stackable: false,
    stats,
    source: def.source,
  });
  GEAR_IDS.push(item.id);
  return item;
}

export function gearStats(slot, ilvl, style = 'plate') {
  const baseArmor = 3 + ilvl * 1.05;
  const baseStam = 2 + ilvl * 0.42;
  const basePower = 5 + ilvl * 1.05;

  if (slot === 'weapon') {
    return {
      power: Math.round(basePower),
      armor: 0,
      stam: Math.round(baseStam * 0.2),
      crit: 0,
    };
  }
  if (slot === 'ring') {
    return {
      power: Math.round(basePower * 0.32),
      armor: 0,
      stam: Math.round(baseStam * 0.45),
      crit: 1 + Math.round(ilvl * 0.035),
    };
  }
  if (slot === 'trinket') {
    return {
      power: Math.round(basePower * 0.38),
      armor: 0,
      stam: Math.round(baseStam * 0.35),
      crit: 1 + Math.round(ilvl * 0.03),
    };
  }

  const armorMult = style === 'cloth' ? 0.55 : style === 'leather' ? 0.8 : 1;
  const stamMult = style === 'cloth' ? 0.8 : style === 'leather' ? 0.9 : 1;
  const powerMult = style === 'cloth' ? 1.32 : style === 'leather' ? 1.12 : 1;
  const critBonus = style === 'cloth' ? 1 + Math.round(ilvl * 0.015) : style === 'leather' ? Math.round(ilvl * 0.008) : 0;

  const slotArmor = { helm: 0.8, chest: 1.15, legs: 1.0, boots: 0.75 }[slot] ?? 1;
  const slotStam = { helm: 0.8, chest: 1.2, legs: 1.05, boots: 0.75 }[slot] ?? 1;
  const slotPower = { helm: 0.18, chest: 0.24, legs: 0.2, boots: 0.15 }[slot] ?? 0.2;

  return {
    power: Math.round(ilvl * slotPower * powerMult),
    armor: Math.round(baseArmor * slotArmor * armorMult),
    stam: Math.round(baseStam * slotStam * stamMult),
    crit: critBonus,
  };
}

// ---------------------------------------------------------------------------
// Tier tables
// ---------------------------------------------------------------------------

export const METAL_TIERS = [
  { key: 'copper', name: 'Copper', ilvl: 1, tierReq: 1, oreReq: 1, smeltReq: 1 },
  { key: 'tin', name: 'Tin', ilvl: 9, tierReq: 10, oreReq: 10, smeltReq: 10 },
  {
    key: 'bronze',
    name: 'Bronze',
    ilvl: 17,
    tierReq: 15,
    smeltReq: 15,
    alloy: [
      ['copperBar', 1],
      ['tinBar', 1],
    ],
  },
  { key: 'iron', name: 'Iron', ilvl: 25, tierReq: 20, oreReq: 20, smeltReq: 20 },
  { key: 'steel', name: 'Steel', ilvl: 33, tierReq: 30, smeltReq: 30, alloy: [['ironBar', 2]] },
  { key: 'mithril', name: 'Mithril', ilvl: 41, tierReq: 35, oreReq: 35, smeltReq: 35 },
  { key: 'adamantite', name: 'Adamantite', ilvl: 49, tierReq: 45, oreReq: 45, smeltReq: 45 },
  { key: 'runite', name: 'Runite', ilvl: 57, tierReq: 55, oreReq: 55, smeltReq: 55 },
];

export const WOOD_TIERS = [
  { key: 'oak', name: 'Oak', ilvl: 1, req: 1 },
  { key: 'willow', name: 'Willow', ilvl: 9, req: 10 },
  { key: 'maple', name: 'Maple', ilvl: 25, req: 25 },
  { key: 'yew', name: 'Yew', ilvl: 40, req: 40 },
  { key: 'magic', name: 'Magic', ilvl: 55, req: 55 },
  { key: 'frostbark', name: 'Frostbark', ilvl: 70, req: 70 },
];

export const HIDE_TIERS = [
  { key: 'light', name: 'Light', ilvl: 1, req: 1 },
  { key: 'medium', name: 'Medium', ilvl: 15, req: 10 },
  { key: 'thick', name: 'Thick', ilvl: 30, req: 25 },
  { key: 'heavy', name: 'Heavy', ilvl: 45, req: 40 },
  { key: 'frost', name: 'Frost', ilvl: 60, req: 55 },
];

export const CLOTH_TIERS = [
  { key: 'linen', name: 'Linen', ilvl: 1, req: 1 },
  { key: 'silk', name: 'Silk', ilvl: 25, req: 20 },
  { key: 'mageweave', name: 'Mageweave', ilvl: 40, req: 35 },
  { key: 'runecloth', name: 'Runecloth', ilvl: 55, req: 50 },
];

export const HERB_TIERS = [
  { key: 'peacebloom', name: 'Peacebloom', req: 1, ilvl: 1, icon: '🌼', color: '#fef08a' },
  { key: 'silverleaf', name: 'Silverleaf', req: 10, ilvl: 10, icon: '🍀', color: '#a7f3d0' },
  { key: 'mageroyal', name: 'Mageroyal', req: 25, ilvl: 25, icon: '🌺', color: '#f472b6' },
  { key: 'sungrass', name: 'Sungrass', req: 40, ilvl: 40, icon: '🌻', color: '#fbbf24' },
  { key: 'icecap', name: 'Icecap', req: 55, ilvl: 55, icon: '❄️', color: '#bae6fd' },
];

export const FISH_TIERS = [
  { key: 'minnow', name: 'Minnow', req: 1, ilvl: 1, healPct: 0.15 },
  { key: 'trout', name: 'Trout', req: 10, ilvl: 10, healPct: 0.25 },
  { key: 'salmon', name: 'Salmon', req: 25, ilvl: 25, healPct: 0.35 },
  { key: 'redgill', name: 'Redgill', req: 40, ilvl: 40, healPct: 0.45 },
  { key: 'frostfin', name: 'Frostfin', req: 55, ilvl: 55, healPct: 0.55 },
];

export const GEM_TIERS = [
  { key: 'malachite', name: 'Malachite', req: 1, ilvl: 1, bar: 'copperBar', icon: '🟢' },
  { key: 'jade', name: 'Jade', req: 20, ilvl: 20, bar: 'ironBar', icon: '🟩' },
  { key: 'citrine', name: 'Citrine', req: 35, ilvl: 35, bar: 'mithrilBar', icon: '🟨' },
  { key: 'aquamarine', name: 'Aquamarine', req: 50, ilvl: 50, bar: 'adamantiteBar', icon: '🟦' },
  { key: 'diamond', name: 'Diamond', req: 60, ilvl: 60, bar: 'runiteBar', icon: '💠' },
];

export const MINING_GEMS = {
  copperOre: 'malachite',
  tinOre: 'malachite',
  ironOre: 'jade',
  mithrilOre: 'citrine',
  adamantiteOre: 'aquamarine',
  runiteOre: 'diamond',
};

// ---------------------------------------------------------------------------
// Raw materials
// ---------------------------------------------------------------------------

export const ORE_XP = {
  copperOre: 18,
  tinOre: 30,
  ironOre: 45,
  mithrilOre: 65,
  adamantiteOre: 85,
  runiteOre: 110,
};

for (const t of METAL_TIERS) {
  if (t.oreReq) {
    addItem(`${t.key}Ore`, {
      name: `${t.name} Ore`,
      icon: '🪨',
      type: 'ore',
      value: Math.round(2 + t.ilvl * 0.45),
      desc: `Raw ${t.name.toLowerCase()} ore. Smelt it into a bar at a furnace.`,
    });
  }
  addItem(`${t.key}Bar`, {
    name: `${t.name} Bar`,
    icon: '🧱',
    type: 'bar',
    value: Math.round(5 + t.ilvl * 0.8),
    desc: `A refined ${t.name.toLowerCase()} bar used by Smiths.`,
  });
}

for (const t of WOOD_TIERS) {
  addItem(`${t.key}Log`, {
    name: `${t.name} Log`,
    icon: '🪵',
    type: 'log',
    value: Math.round(2 + t.ilvl * 0.4),
    desc: `A sturdy ${t.name.toLowerCase()} log. Fletchers carve bows and staves from it.`,
  });
}

for (const t of HIDE_TIERS) {
  addItem(`${t.key}Hide`, {
    name: `${t.name} Hide`,
    icon: '🟫',
    type: 'hide',
    value: Math.round(3 + t.ilvl * 0.5),
    desc: `A ${t.name.toLowerCase()} beast hide for Leatherworking.`,
  });
}

for (const t of CLOTH_TIERS) {
  addItem(`${t.key}Cloth`, {
    name: `${t.name} Cloth`,
    icon: '🧵',
    type: 'cloth',
    value: Math.round(2 + t.ilvl * 0.35),
    desc: `${t.name} cloth used by Tailors, First Aiders and Enchanters.`,
  });
}

for (const t of HERB_TIERS) {
  addItem(t.key, {
    name: t.name,
    icon: t.icon,
    type: 'herb',
    value: Math.round(3 + t.ilvl * 0.6),
    desc: `A ${t.name.toLowerCase()} herb used in Alchemy.`,
  });
}

for (const t of GEM_TIERS) {
  addItem(t.key, {
    name: t.name,
    icon: t.icon,
    type: 'gem',
    value: Math.round(6 + t.ilvl * 1.2),
    desc: `A cut ${t.name.toLowerCase()} gem. Jewelcrafters set these into rings and trinkets.`,
  });
}

for (const t of FISH_TIERS) {
  addItem(`raw${cap(t.key)}`, {
    name: `Raw ${t.name}`,
    icon: '🐟',
    type: 'fish',
    value: Math.round(3 + t.ilvl * 0.6),
    desc: `Raw ${t.name.toLowerCase()}. Cook it before eating.`,
  });
  addItem(`cooked${cap(t.key)}`, {
    name: `Cooked ${t.name}`,
    icon: '🍣',
    type: 'consumable',
    value: Math.round(7 + t.ilvl * 1.1),
    desc: `Restores ${Math.round(t.healPct * 100)}% health.`,
    use: { healPct: t.healPct },
  });
}

// Meats & cooked meals (drops from beasts)
addItem('rawBoarMeat', {
  name: 'Raw Boar Meat',
  icon: '🥩',
  type: 'meat',
  value: 3,
  desc: 'Fresh boar meat. Roast it at a cooking fire.',
});
addItem('roastedBoar', {
  name: 'Roasted Boar',
  icon: '🍖',
  type: 'consumable',
  value: 9,
  desc: 'Restores 22% health.',
  use: { healPct: 0.22 },
});
addItem('rawWolfMeat', {
  name: 'Raw Wolf Meat',
  icon: '🥩',
  type: 'meat',
  value: 4,
  desc: 'Lean wolf meat. Grill it into a hearty steak.',
});
addItem('grilledWolfSteak', {
  name: 'Grilled Wolf Steak',
  icon: '🍖',
  type: 'consumable',
  value: 11,
  desc: 'Restores 26% health.',
  use: { healPct: 0.26 },
});
addItem('heartyStew', {
  name: 'Hearty Stew',
  icon: '🍲',
  type: 'consumable',
  value: 18,
  desc: 'Restores 30% health and grants +5% damage for 60 seconds.',
  use: {
    healPct: 0.3,
    buff: { id: 'heartyStew', name: 'Hearty Stew', icon: '🍲', duration: 60, mods: { dmgPct: 0.05 } },
  },
});

addItem('arcaneDust', {
  name: 'Arcane Dust',
  icon: '✨',
  type: 'dust',
  value: 8,
  desc: 'Residue from disenchanted gear. Used to inscribe enchant scrolls.',
});
addItem('emptyVial', {
  name: 'Empty Vial',
  icon: '🫙',
  type: 'vial',
  value: 1,
  desc: 'Sold by vendors. Alchemists fill these with potions.',
});

// Relics (sell to vendors, or just admire)
addItem('ancientCoin', { name: 'Ancient Coin', icon: '🪙', type: 'relic', value: 18, desc: 'A coin from a forgotten empire.' });
addItem('trollTablet', { name: 'Troll Tablet', icon: '🗿', type: 'relic', value: 42, desc: 'A carved tablet covered in troll glyphs.' });
addItem('titanDisc', { name: 'Titan Disc', icon: '💿', type: 'relic', value: 85, desc: 'A humming disc of titan origin.' });
addItem('sandstoneUrn', { name: 'Sandstone Urn', icon: '🏺', type: 'relic', value: 120, desc: 'A pristine urn buried beneath the dunes.' });

// ---------------------------------------------------------------------------
// Consumables: potions, elixirs, scrolls, bandages
// ---------------------------------------------------------------------------

function addPotion(id, name, icon, use, value, desc) {
  return addItem(id, { name, icon, type: 'consumable', value, use, desc });
}

addPotion('minorHealingPotion', 'Minor Healing Potion', '🧪', { healPct: 0.22 }, 6, 'Restores 22% health.');
addPotion('minorManaPotion', 'Minor Mana Potion', '🍶', { resourcePct: 0.3 }, 7, 'Restores 30% of your class resource.');
addPotion('healingPotion', 'Healing Potion', '🧴', { healPct: 0.38 }, 14, 'Restores 38% health.');
addPotion('manaPotion', 'Mana Potion', '🍾', { resourcePct: 0.5 }, 16, 'Restores 50% of your class resource.');
addPotion('greaterHealingPotion', 'Greater Healing Potion', '🧴', { healPct: 0.5 }, 24, 'Restores 50% health.');
addPotion(
  'elixirOfMight',
  'Elixir of Might',
  '⚗️',
  { buff: { id: 'elixirOfMight', name: 'Elixir of Might', icon: '⚗️', duration: 60, mods: { dmgPct: 0.2 } } },
  30,
  '+20% damage for 60 seconds.',
);
addPotion(
  'frostguardElixir',
  'Frostguard Elixir',
  '🧊',
  {
    healPct: 0.2,
    buff: { id: 'frostguardElixir', name: 'Frostguard Elixir', icon: '🧊', duration: 60, mods: { dmgTakenPct: -0.2 } },
  },
  36,
  'Restores 20% health and reduces damage taken by 20% for 60 seconds.',
);
addPotion(
  'flaskOfTitans',
  'Flask of the Titans',
  '🏺',
  { buff: { id: 'flaskOfTitans', name: 'Flask of the Titans', icon: '🏺', duration: 120, mods: { dmgPct: 0.3 } } },
  60,
  '+30% damage for 120 seconds.',
);

addPotion('linenBandage', 'Linen Bandage', '🩹', { healPct: 0.18 }, 4, 'Restores 18% health.');
addPotion('silkBandage', 'Silk Bandage', '🩹', { healPct: 0.3 }, 10, 'Restores 30% health.');
addPotion('mageweaveBandage', 'Mageweave Bandage', '🩹', { healPct: 0.42 }, 18, 'Restores 42% health.');
addPotion('runeclothBandage', 'Runecloth Bandage', '🩹', { healPct: 0.55 }, 28, 'Restores 55% health.');

addPotion(
  'scrollOfPower',
  'Scroll of Power',
  '📜',
  { permanent: { power: 3 } },
  25,
  'Permanently increases your Power by 3.',
);
addPotion(
  'scrollOfGreaterPower',
  'Scroll of Greater Power',
  '📜',
  { permanent: { power: 8 } },
  70,
  'Permanently increases your Power by 8.',
);
addPotion(
  'scrollOfMastery',
  'Scroll of Mastery',
  '📜',
  { permanent: { power: 18, crit: 0.02, stam: 15 } },
  170,
  'Permanently grants +18 Power, +2% crit and +15 Stamina.',
);
addPotion(
  'scrollOfAscension',
  'Scroll of Ascension',
  '📜',
  { permanent: { power: 40, crit: 0.05, stam: 40 } },
  420,
  'Permanently grants +40 Power, +5% crit and +40 Stamina.',
);

// ---------------------------------------------------------------------------
// Generated gear: smithing, fletching, leatherworking, tailoring, jewelcrafting
// ---------------------------------------------------------------------------

for (const t of METAL_TIERS) {
  const N = t.name;
  addGear({ id: `${t.key}Sword`, name: `${N} Sword`, icon: '🗡️', slot: 'weapon', ilvl: t.ilvl, source: 'smithing' });
  addGear({ id: `${t.key}Axe`, name: `${N} Axe`, icon: '🪓', slot: 'weapon', ilvl: t.ilvl, source: 'smithing' });
  addGear({ id: `${t.key}Dagger`, name: `${N} Dagger`, icon: '🔪', slot: 'weapon', ilvl: t.ilvl, source: 'smithing' });
  addGear({ id: `${t.key}Helm`, name: `${N} Helm`, icon: '⛑️', slot: 'helm', ilvl: t.ilvl, source: 'smithing' });
  addGear({ id: `${t.key}Chest`, name: `${N} Chestplate`, icon: '🛡️', slot: 'chest', ilvl: t.ilvl, source: 'smithing' });
  addGear({ id: `${t.key}Legs`, name: `${N} Legplates`, icon: '👖', slot: 'legs', ilvl: t.ilvl, source: 'smithing' });
  addGear({ id: `${t.key}Boots`, name: `${N} Warboots`, icon: '👢', slot: 'boots', ilvl: t.ilvl, source: 'smithing' });
}

for (const t of WOOD_TIERS) {
  addGear({ id: `${t.key}Bow`, name: `${t.name} Bow`, icon: '🏹', slot: 'weapon', ilvl: t.ilvl, source: 'fletching' });
  addGear({ id: `${t.key}Staff`, name: `${t.name} Staff`, icon: '🪄', slot: 'weapon', ilvl: t.ilvl, source: 'fletching' });
}

for (const t of HIDE_TIERS) {
  const N = t.name;
  addGear({
    id: `${t.key}HideCap`,
    name: `${N} Leather Cap`,
    icon: '🧢',
    slot: 'helm',
    ilvl: t.ilvl,
    style: 'leather',
    source: 'leatherworking',
  });
  addGear({
    id: `${t.key}HideChest`,
    name: `${N} Leather Chestguard`,
    icon: '🦺',
    slot: 'chest',
    ilvl: t.ilvl,
    style: 'leather',
    source: 'leatherworking',
  });
  addGear({
    id: `${t.key}HideLegs`,
    name: `${N} Leather Leggings`,
    icon: '👖',
    slot: 'legs',
    ilvl: t.ilvl,
    style: 'leather',
    source: 'leatherworking',
  });
  addGear({
    id: `${t.key}HideBoots`,
    name: `${N} Leather Boots`,
    icon: '👢',
    slot: 'boots',
    ilvl: t.ilvl,
    style: 'leather',
    source: 'leatherworking',
  });
}

for (const t of CLOTH_TIERS) {
  const N = t.name;
  addGear({
    id: `${t.key}ClothHood`,
    name: `${N} Hood`,
    icon: '🧣',
    slot: 'helm',
    ilvl: t.ilvl,
    style: 'cloth',
    source: 'tailoring',
  });
  addGear({
    id: `${t.key}ClothRobes`,
    name: `${N} Robes`,
    icon: '🧥',
    slot: 'chest',
    ilvl: t.ilvl,
    style: 'cloth',
    source: 'tailoring',
  });
  addGear({
    id: `${t.key}ClothLeggings`,
    name: `${N} Leggings`,
    icon: '👖',
    slot: 'legs',
    ilvl: t.ilvl,
    style: 'cloth',
    source: 'tailoring',
  });
}

for (const t of GEM_TIERS) {
  addGear({
    id: `${t.key}Ring`,
    name: `${t.name} Ring`,
    icon: '💍',
    slot: 'ring',
    ilvl: t.ilvl,
    source: 'jewelcrafting',
    value: 10 + t.ilvl * 2.8,
  });
  addGear({
    id: `${t.key}Trinket`,
    name: `${t.name} Trinket`,
    icon: '🔮',
    slot: 'trinket',
    ilvl: t.ilvl,
    source: 'jewelcrafting',
    value: 10 + t.ilvl * 2.8,
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const EQUIP_SLOTS = ['weapon', 'helm', 'chest', 'legs', 'boots', 'ring', 'trinket'];

export const SLOT_LABELS = {
  weapon: 'Weapon',
  helm: 'Head',
  chest: 'Chest',
  legs: 'Legs',
  boots: 'Feet',
  ring: 'Ring',
  trinket: 'Trinket',
};

export function getItem(id) {
  return ITEMS[id] || null;
}

export function itemSellValue(item) {
  return Math.max(1, Math.floor((ITEMS[item.id]?.value ?? 1) * 0.3));
}

/**
 * Random gear appropriate for a monster/character level. Pick from items within
 * a level band, preferring class-appropriate weapon iconography where possible.
 */
export function rollGear(level, rng = Math.random, className = null) {
  const pool = GEAR_IDS.filter((id) => {
    const it = ITEMS[id];
    return it.levelReq <= level + 4;
  });
  if (!pool.length) return 'copperSword';
  let band = pool.filter((id) => ITEMS[id].levelReq >= level - 9);
  if (!band.length) band = pool;
  // Prefer weapons/armor loosely matched to the class archetype.
  const archetype = CLASS_GEAR_ARCHETYPE[className];
  let weighted = band;
  if (archetype) {
    const preferred = band.filter((id) => {
      const it = ITEMS[id];
      if (it.slot === 'weapon') {
        if (archetype === 'caster') return it.icon === '🪄';
        if (archetype === 'ranged') return it.icon === '🏹';
        return ['🗡️', '🪓', '🔪'].includes(it.icon);
      }
      return true;
    });
    if (preferred.length) weighted = preferred;
  }
  return weighted[Math.floor(rng() * weighted.length)];
}

const CLASS_GEAR_ARCHETYPE = {
  warrior: 'melee',
  rogue: 'melee',
  paladin: 'melee',
  deathknight: 'melee',
  hunter: 'ranged',
  mage: 'caster',
  priest: 'caster',
  warlock: 'caster',
  shaman: 'caster',
  druid: 'caster',
  demonhunter: 'melee',
  monk: 'melee',
  evoker: 'caster',
};

/** All items whose ids match a search, sorted by name. */
export function searchItems(query, limit = 12) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out = [];
  for (const it of Object.values(ITEMS)) {
    if (it.name.toLowerCase().includes(q) || it.id.toLowerCase().includes(q)) out.push(it);
    if (out.length >= limit) break;
  }
  return out;
}
