// Crafting recipes generated from the tier tables in items.js.

import {
  CLOTH_TIERS,
  FISH_TIERS,
  GEM_TIERS,
  HERB_TIERS,
  HIDE_TIERS,
  ITEMS,
  METAL_TIERS,
  WOOD_TIERS,
} from './items.js';

export const RECIPES = [];
const seen = new Set();

function addRecipe(def) {
  if (seen.has(def.id)) throw new Error(`Duplicate recipe id: ${def.id}`);
  seen.add(def.id);
  RECIPES.push({
    icon: '🛠️',
    category: 'Misc',
    station: null,
    ...def,
  });
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Smelting + Smithing gear
for (const t of METAL_TIERS) {
  if (t.alloy) {
    addRecipe({
      id: `smelt_${t.key}`,
      profession: 'smithing',
      category: 'Smelting',
      station: 'furnace',
      name: `Smelt ${t.name} Bar`,
      icon: '🔥',
      levelReq: t.smeltReq,
      xp: Math.round(12 + t.ilvl * 1.6),
      inputs: t.alloy.map(([item, qty]) => ({ item, qty })),
      output: { item: `${t.key}Bar`, qty: 1 },
      desc: `Alloy ${t.alloy.map(([item, qty]) => `${qty}× ${ITEMS[item].name}`).join(' + ')} into a ${t.name} Bar.`,
    });
  } else {
    addRecipe({
      id: `smelt_${t.key}`,
      profession: 'smithing',
      category: 'Smelting',
      station: 'furnace',
      name: `Smelt ${t.name} Bar`,
      icon: '🔥',
      levelReq: t.smeltReq,
      xp: Math.round(12 + t.ilvl * 1.6),
      inputs: [{ item: `${t.key}Ore`, qty: 1 }],
      output: { item: `${t.key}Bar`, qty: 1 },
      desc: `Smelt ${ITEMS[`${t.key}Ore`].name} into a ${t.name} Bar.`,
    });
  }

  const bar = `${t.key}Bar`;
  const gearDefs = [
    [`${t.key}Sword`, 'Weapons', 3],
    [`${t.key}Axe`, 'Weapons', 3],
    [`${t.key}Dagger`, 'Weapons', 2],
    [`${t.key}Helm`, 'Armor', 3],
    [`${t.key}Chest`, 'Armor', 5],
    [`${t.key}Legs`, 'Armor', 4],
    [`${t.key}Boots`, 'Armor', 2],
  ];
  for (const [id, category, bars] of gearDefs) {
    const item = ITEMS[id];
    addRecipe({
      id: `forge_${id}`,
      profession: 'smithing',
      category,
      station: 'anvil',
      name: `Forge ${item.name}`,
      icon: item.icon,
      levelReq: t.tierReq,
      xp: Math.round(30 + t.ilvl * 2.2),
      inputs: [{ item: bar, qty: bars }],
      output: { item: id, qty: 1 },
      desc: `Forge a ${item.name} (item level ${item.ilvl}, requires character level ${item.levelReq}).`,
    });
  }
}

// Fletching
for (const t of WOOD_TIERS) {
  for (const suffix of ['Bow', 'Staff']) {
    const id = `${t.key}${suffix}`;
    const item = ITEMS[id];
    addRecipe({
      id: `fletch_${id}`,
      profession: 'fletching',
      category: 'Weapons',
      station: null,
      name: `Carve ${item.name}`,
      icon: item.icon,
      levelReq: t.req,
      xp: Math.round(25 + t.ilvl * 2),
      inputs: [{ item: `${t.key}Log`, qty: 3 }],
      output: { item: id, qty: 1 },
      desc: `Carve a ${item.name} from ${t.name} logs.`,
    });
  }
}

// Leatherworking
for (const t of HIDE_TIERS) {
  const defs = [
    [`${t.key}HideCap`, 'Armor', 2],
    [`${t.key}HideChest`, 'Armor', 4],
    [`${t.key}HideLegs`, 'Armor', 3],
    [`${t.key}HideBoots`, 'Armor', 2],
  ];
  for (const [id, category, qty] of defs) {
    const item = ITEMS[id];
    addRecipe({
      id: `craft_${id}`,
      profession: 'leatherworking',
      category,
      station: null,
      name: `Stitch ${item.name}`,
      icon: item.icon,
      levelReq: t.req,
      xp: Math.round(25 + t.ilvl * 2),
      inputs: [{ item: `${t.key}Hide`, qty }],
      output: { item: id, qty: 1 },
      desc: `Stitch ${qty}× ${ITEMS[`${t.key}Hide`].name} into ${item.name}.`,
    });
  }
}

// Tailoring
for (const t of CLOTH_TIERS) {
  const defs = [
    [`${t.key}ClothHood`, 2],
    [`${t.key}ClothRobes`, 4],
    [`${t.key}ClothLeggings`, 3],
  ];
  for (const [id, qty] of defs) {
    const item = ITEMS[id];
    addRecipe({
      id: `tailor_${id}`,
      profession: 'tailoring',
      category: 'Armor',
      station: null,
      name: `Weave ${item.name}`,
      icon: item.icon,
      levelReq: t.req,
      xp: Math.round(25 + t.ilvl * 2),
      inputs: [{ item: `${t.key}Cloth`, qty }],
      output: { item: id, qty: 1 },
      desc: `Weave ${qty}× ${ITEMS[`${t.key}Cloth`].name} into ${item.name}.`,
    });
  }
}

// Cooking
for (const t of FISH_TIERS) {
  const raw = `raw${cap(t.key)}`;
  const cooked = `cooked${cap(t.key)}`;
  addRecipe({
    id: `cook_${t.key}`,
    profession: 'cooking',
    category: 'Food',
    station: 'fire',
    name: `Cook ${t.name}`,
    icon: '🍳',
    levelReq: t.req,
    xp: Math.round(15 + t.ilvl * 1.7),
    inputs: [{ item: raw, qty: 1 }],
    output: { item: cooked, qty: 1 },
    desc: `Cook ${ITEMS[raw].name} into ${ITEMS[cooked].name} (restores ${Math.round(t.healPct * 100)}% health).`,
  });
}

// Meat cooking (low/mid level)
const MEAT_RECIPES = [
  {
    id: 'cook_roastedBoar',
    name: 'Roast Boar',
    icon: '🍖',
    levelReq: 1,
    xp: 18,
    inputs: [{ item: 'rawBoarMeat', qty: 1 }],
    output: { item: 'roastedBoar', qty: 1 },
    desc: 'Roasts Raw Boar Meat into Roasted Boar (restores 22% health).',
  },
  {
    id: 'cook_grilledWolfSteak',
    name: 'Grill Wolf Steak',
    icon: '🍖',
    levelReq: 10,
    xp: 28,
    inputs: [{ item: 'rawWolfMeat', qty: 1 }],
    output: { item: 'grilledWolfSteak', qty: 1 },
    desc: 'Grills Raw Wolf Meat into a Grilled Wolf Steak (restores 26% health).',
  },
  {
    id: 'cook_heartyStew',
    name: 'Brew Hearty Stew',
    icon: '🍲',
    levelReq: 15,
    xp: 40,
    inputs: [
      { item: 'rawBoarMeat', qty: 2 },
      { item: 'peacebloom', qty: 1 },
    ],
    output: { item: 'heartyStew', qty: 1 },
    desc: 'A warming stew: restores 30% health and grants +5% damage for 60 seconds.',
  },
];
for (const r of MEAT_RECIPES) {
  addRecipe({
    id: r.id,
    profession: 'cooking',
    category: 'Food',
    station: 'fire',
    name: r.name,
    icon: r.icon,
    levelReq: r.levelReq,
    xp: r.xp,
    inputs: r.inputs,
    output: r.output,
    desc: r.desc,
  });
}

// Alchemy
const ALCHEMY = [
  {
    id: 'minorHealingPotion',
    name: 'Minor Healing Potion',
    icon: '🧪',
    levelReq: 1,
    xp: 25,
    inputs: [
      { item: 'peacebloom', qty: 1 },
      { item: 'emptyVial', qty: 1 },
    ],
    desc: 'Restores 22% health.',
  },
  {
    id: 'minorManaPotion',
    name: 'Minor Mana Potion',
    icon: '🍶',
    levelReq: 10,
    xp: 40,
    inputs: [
      { item: 'silverleaf', qty: 1 },
      { item: 'emptyVial', qty: 1 },
    ],
    desc: 'Restores 30% of your class resource.',
  },
  {
    id: 'healingPotion',
    name: 'Healing Potion',
    icon: '🧴',
    levelReq: 25,
    xp: 70,
    inputs: [
      { item: 'mageroyal', qty: 2 },
      { item: 'emptyVial', qty: 1 },
    ],
    desc: 'Restores 38% health.',
  },
  {
    id: 'elixirOfMight',
    name: 'Elixir of Might',
    icon: '⚗️',
    levelReq: 35,
    xp: 100,
    inputs: [
      { item: 'mageroyal', qty: 1 },
      { item: 'sungrass', qty: 1 },
      { item: 'emptyVial', qty: 1 },
    ],
    desc: '+20% damage for 60 seconds.',
  },
  {
    id: 'greaterHealingPotion',
    name: 'Greater Healing Potion',
    icon: '🧴',
    levelReq: 40,
    xp: 110,
    inputs: [
      { item: 'sungrass', qty: 2 },
      { item: 'emptyVial', qty: 1 },
    ],
    desc: 'Restores 50% health.',
  },
  {
    id: 'manaPotion',
    name: 'Mana Potion',
    icon: '🍾',
    levelReq: 40,
    xp: 110,
    inputs: [
      { item: 'sungrass', qty: 1 },
      { item: 'emptyVial', qty: 1 },
    ],
    desc: 'Restores 50% of your class resource.',
  },
  {
    id: 'frostguardElixir',
    name: 'Frostguard Elixir',
    icon: '🧊',
    levelReq: 55,
    xp: 150,
    inputs: [
      { item: 'icecap', qty: 2 },
      { item: 'emptyVial', qty: 1 },
    ],
    desc: 'Restores 20% health and reduces damage taken by 20% for 60 seconds.',
  },
  {
    id: 'flaskOfTitans',
    name: 'Flask of the Titans',
    icon: '🏺',
    levelReq: 65,
    xp: 220,
    inputs: [
      { item: 'icecap', qty: 3 },
      { item: 'sungrass', qty: 2 },
      { item: 'emptyVial', qty: 1 },
    ],
    desc: '+30% damage for 120 seconds.',
  },
];
for (const r of ALCHEMY) {
  addRecipe({
    id: `alch_${r.id}`,
    profession: 'alchemy',
    category: 'Potions',
    station: null,
    name: `Brew ${r.name}`,
    icon: r.icon,
    levelReq: r.levelReq,
    xp: r.xp,
    inputs: r.inputs,
    output: { item: r.id, qty: 1 },
    desc: r.desc,
  });
}

// First Aid
const BANDAGES = [
  { key: 'linen', req: 1, xp: 15 },
  { key: 'silk', req: 20, xp: 40 },
  { key: 'mageweave', req: 35, xp: 65 },
  { key: 'runecloth', req: 50, xp: 100 },
];
for (const b of BANDAGES) {
  const id = `${b.key}Bandage`;
  const item = ITEMS[id];
  addRecipe({
    id: `aid_${b.key}`,
    profession: 'firstaid',
    category: 'Bandages',
    station: null,
    name: `Weave ${item.name}`,
    icon: '🩹',
    levelReq: b.req,
    xp: b.xp,
    inputs: [{ item: `${b.key}Cloth`, qty: 2 }],
    output: { item: id, qty: 1 },
    desc: item.desc,
  });
}

// Enchanting scrolls
const SCROLLS = [
  { id: 'scrollOfPower', req: 1, xp: 30, dust: 5 },
  { id: 'scrollOfGreaterPower', req: 20, xp: 80, dust: 15 },
  { id: 'scrollOfMastery', req: 40, xp: 180, dust: 40 },
  { id: 'scrollOfAscension', req: 60, xp: 400, dust: 100 },
];
for (const s of SCROLLS) {
  const item = ITEMS[s.id];
  addRecipe({
    id: `enchant_${s.id}`,
    profession: 'enchanting',
    category: 'Scrolls',
    station: null,
    name: `Inscribe ${item.name}`,
    icon: '📜',
    levelReq: s.req,
    xp: s.xp,
    inputs: [{ item: 'arcaneDust', qty: s.dust }],
    output: { item: s.id, qty: 1 },
    desc: item.desc,
  });
}

// Jewelcrafting
for (const t of GEM_TIERS) {
  const ringId = `${t.key}Ring`;
  const trinketId = `${t.key}Trinket`;
  addRecipe({
    id: `jc_${ringId}`,
    profession: 'jewelcrafting',
    category: 'Jewelry',
    station: null,
    name: `Set ${ITEMS[ringId].name}`,
    icon: '💍',
    levelReq: t.req,
    xp: Math.round(35 + t.ilvl * 2),
    inputs: [
      { item: t.bar, qty: 2 },
      { item: t.key, qty: 1 },
    ],
    output: { item: ringId, qty: 1 },
    desc: `Set a ${t.name} gem into a ${ITEMS[t.bar].name} band.`,
  });
  addRecipe({
    id: `jc_${trinketId}`,
    profession: 'jewelcrafting',
    category: 'Jewelry',
    station: null,
    name: `Craft ${ITEMS[trinketId].name}`,
    icon: '🔮',
    levelReq: t.req,
    xp: Math.round(45 + t.ilvl * 2.2),
    inputs: [
      { item: t.bar, qty: 2 },
      { item: t.key, qty: 2 },
    ],
    output: { item: trinketId, qty: 1 },
    desc: `Craft a ${ITEMS[trinketId].name} from bars and ${t.name} gems.`,
  });
}

// Sanity: ensure every recipe references existing items.
for (const r of RECIPES) {
  for (const inp of r.inputs) {
    if (!ITEMS[inp.item]) throw new Error(`Recipe ${r.id} references unknown input ${inp.item}`);
  }
  if (!ITEMS[r.output.item]) throw new Error(`Recipe ${r.id} references unknown output ${r.output.item}`);
}

export const RECIPE_BY_ID = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

export const PROFESSIONS = ['smithing', 'fletching', 'leatherworking', 'tailoring', 'cooking', 'alchemy', 'firstaid', 'enchanting', 'jewelcrafting'];
