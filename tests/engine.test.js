import test from 'node:test';
import assert from 'node:assert/strict';

import * as engine from '../src/game/engine.js';
import { ABILITIES, CLASSES, getSpec } from '../src/game/classes.js';
import { ITEMS, itemSellValue } from '../src/game/items.js';
import { RECIPE_BY_ID } from '../src/game/recipes.js';
import { SKILLS } from '../src/game/skills.js';
import { MOB_SPAWNS, MOB_SPAWN_BY_ID, NODE_BY_ID, NODES, NPC_BY_ID, heightAt, hubForZone, zoneAt } from '../src/game/world.js';
import { LAKES } from '../src/game/world.js';
import { firstSpawnOfType, fightMob, makeHero, run, runUntil, teleport, teleportToNpc } from './helpers.mjs';

const count = engine.countItem;

test('createGame produces a valid starter hero for every class', () => {
  for (const cls of Object.values(CLASSES)) {
    const s = engine.createGame({ name: ' Hero ' + cls.name, race: 'human', className: cls.id, seed: 1 });
    assert.equal(s.className, cls.id);
    assert.equal(s.level, 1);
    assert.ok(s.hp > 50);
    const st = engine.getStats(s);
    assert.equal(s.hp, st.maxHp);
    assert.ok(s.equipment.weapon, `${cls.id} has no starter weapon`);
    assert.ok(s.inventory.some((e) => e && e.id === 'minorHealingPotion'));
    assert.ok(engine.getHotbar(s).length >= 1);
    for (const a of engine.getHotbar(s)) assert.equal(a.class, cls.id);
    assert.equal(s.world.mobs && Object.keys(s.world.mobs).length, 145);
    assert.ok(s.world.nodes && Object.keys(s.world.nodes).length > 200);
    if (cls.resource === 'rage' || cls.resource === 'runic') assert.equal(s.resource, 0);
    if (cls.resource === 'mana') assert.ok(s.resource > 0);
    if (cls.resource === 'energy') assert.equal(s.resource, 100);
  }
  // Defaults are safe
  const fallback = engine.createGame({});
  assert.ok(fallback.name);
  assert.equal(fallback.className, 'warrior');
  assert.equal(fallback.race, 'human');
});

test('character leveling unlocks abilities, spec choice at 10, and talents', () => {
  const s = makeHero('warrior', 1);
  const baseXp = s.xp;
  engine.addCharXp(s, 200);
  assert.ok(s.xp > baseXp);
  assert.ok(s.level >= 2);
  assert.ok(engine.getHotbar(s).some((a) => a.id === 'charge'), 'charge should unlock at level 2');

  assert.equal(engine.chooseSpec(s, 'arms'), false, 'cannot choose spec before level 10');
  engine.addCharXp(s, 50000);
  assert.ok(s.level >= 10);
  assert.equal(engine.getTalentPoints(s), Math.floor(s.level / 5));
  assert.equal(engine.chooseSpec(s, 'arms'), true);
  assert.equal(s.spec, 'arms');
  assert.equal(engine.chooseSpec(s, 'fury'), false, 'cannot change spec');
  assert.equal(getSpec('warrior', 'arms').name, 'Arms');

  // Level to 15 for first spec ability
  while (s.level < 15) engine.addCharXp(s, 50000);
  const hotbar = engine.getHotbar(s);
  assert.ok(hotbar.some((a) => a.id === 'mortalStrike'), 'spec ability should appear at level 15');
  assert.ok(!hotbar.some((a) => a.id === 'bladestorm'), 'second spec ability locked until 35');

  const before = engine.getStats(s);
  const points = engine.getTalentPoints(s);
  assert.ok(points > 0);
  assert.equal(engine.spendTalent(s, 'might'), true);
  assert.equal(s.talents.might, 1);
  assert.equal(engine.getTalentPoints(s), points - 1);
  const after = engine.getStats(s);
  assert.ok(after.dmgMult > before.dmgMult + 0.03, 'might talent increases damage multiplier');
  for (let i = 0; i < 10; i += 1) engine.spendTalent(s, 'might');
  assert.ok((s.talents.might || 0) <= 5, 'talent rank respects max rank');
});

test('auto-attack combat kills a mob, grants XP and loot, and drives quest progress', () => {
  const s = makeHero('warrior', 4);
  teleportToNpc(s, 'npc_crossroads_quest');
  assert.equal(engine.acceptQuest(s, 'q_pest'), true);
  assert.ok(s.quests.active.q_pest);
  assert.equal(engine.acceptQuest(s, 'q_pest'), false, 'cannot accept quest twice');

  const boars = firstSpawnOfType('boar');
  const boarSpawn = boars[0];
  const boar = s.world.mobs[boarSpawn.id];
  const xpBefore = s.xp;
  const goldBefore = s.gold;
  const killsBefore = s.stats.kills;
  const time = fightMob(s, boarSpawn.id, ['heroicStrike', 'rend']);
  assert.equal(boar.alive, false, `boar should die (fought ${time.toFixed(1)}s)`);
  assert.equal(s.dead, false);
  assert.ok(s.stats.kills >= killsBefore + 1);
  assert.ok(s.xp > xpBefore);
  assert.ok(s.gold > goldBefore);
  assert.ok(boar.respawnAt > s.time);
  assert.equal(s.quests.active.q_pest.progress[0], 1);

  // Finish the quest via quest event bus and check rewards.
  const potionsBefore = count(s, 'minorHealingPotion');
  engine.questEvent(s, { type: 'kill', target: 'boar', count: 4 });
  assert.ok(s.quests.completed.includes('q_pest'), 'quest should auto-complete');
  assert.equal(s.quests.active.q_pest, undefined);
  assert.ok(count(s, 'minorHealingPotion') >= potionsBefore + 2);

  // Mobs respawn.
  boar.respawnAt = s.time;
  engine.update(s, 0.05);
  assert.equal(boar.alive, true);
  assert.equal(boar.hp, boar.maxHp);
});

test('ability casting respects GCD, cost, cooldown, range, damage and DoTs', () => {
  const s = makeHero('mage', 5);
  const spawn = firstSpawnOfType('boar')[1];
  const mob = s.world.mobs[spawn.id];
  mob.maxHp = 5000;
  mob.hp = 5000;
  teleport(s, spawn.x + 12, spawn.z);
  engine.interactMob(s, spawn.id);
  const manaBefore = s.resource;
  assert.equal(engine.castAbility(s, 'fireball'), true);
  assert.equal(s.resource, manaBefore - 12);
  assert.ok(s.gcd > 0);
  assert.equal(engine.castAbility(s, 'fireball'), false, 'blocked by GCD');
  assert.ok(s.stats.damageDealt > 0);
  assert.equal(mob.aggro, true);
  assert.ok(mob.dots.length >= 1, 'fireball applies a burn');
  run(s, 1.3);
  assert.equal(s.gcd, 0);
  const dealtBefore = s.stats.damageDealt;
  run(s, 3.2);
  assert.ok(s.stats.damageDealt > dealtBefore, 'burn ticks deal damage');
  assert.equal(mob.dots.length, 0, 'burn expired after 4s');

  // Out of range
  teleport(s, spawn.x + 90, spawn.z);
  s.gcd = 0;
  assert.equal(engine.castAbility(s, 'frostbolt'), false);
  assert.ok(s.log.some((l) => l.text.includes('Out of range')));

  // No target
  s.targetId = null;
  s.gcd = 0;
  assert.equal(engine.castAbility(s, 'fireball'), false);
  assert.ok(s.log.some((l) => l.text.includes('no target') || l.text.includes('No target')));

  // Not enough resource
  s.resource = 0;
  s.targetId = spawn.id;
  teleport(s, spawn.x + 8, spawn.z);
  s.gcd = 0;
  assert.equal(engine.castAbility(s, 'fireball'), false);
  assert.ok(s.log.some((l) => l.text.includes('Not enough')));

  // Locked ability
  assert.equal(engine.castAbility(s, 'combustion'), false);
  s.gcd = 0;
  assert.equal(engine.castAbility(s, 'blizzard'), false, 'unknown abilities fail gracefully');
});

test('self heals, shields and buffs apply to the player', () => {
  const s = makeHero('priest', 12);
  s.hp = 20;
  const st = engine.getStats(s);
  const shield = engine.castAbility(s, 'powerWordShield');
  assert.equal(shield, true);
  assert.ok(s.buffs.some((b) => b.id === 'powerWordShield_shield' && b.shield > 0));
  s.gcd = 0;
  assert.equal(engine.castAbility(s, 'heal'), true);
  assert.ok(s.hp > 20);
  s.gcd = 0;
  assert.equal(engine.castAbility(s, 'renew'), true);
  const hot = s.buffs.find((b) => b.id === 'renew_hot');
  assert.ok(hot && hot.hotHps > 0);
  const hpBefore = s.hp;
  run(s, 3.2);
  assert.ok(s.hp > hpBefore, 'HoT heals over time');

  // Shield absorbs an incoming hit.
  const spawn = firstSpawnOfType('boar')[0];
  teleport(s, spawn.x + 1, spawn.z);
  engine.interactMob(s, spawn.id);
  run(s, 3.5);
  assert.ok(s.dead === false && s.hp > 0);
});

test('rogue combo points build and are consumed by finishers', () => {
  const s = makeHero('rogue', 6);
  const spawn = firstSpawnOfType('forestWolf')[0];
  const mob = s.world.mobs[spawn.id];
  mob.maxHp = 10000;
  mob.hp = 10000;
  teleport(s, spawn.x + 2, spawn.z);
  engine.interactMob(s, spawn.id);
  assert.equal(engine.castAbility(s, 'sinisterStrike'), true);
  assert.equal(s.combo, 1);
  assert.equal(engine.castAbility(s, 'eviscerate'), false, 'blocked by GCD');
  s.gcd = 0;
  s.resource = 100;
  assert.equal(engine.castAbility(s, 'backstab'), true);
  assert.equal(s.combo, 2);
  s.gcd = 0;
  s.resource = 100;
  assert.equal(engine.castAbility(s, 'sinisterStrike'), true);
  assert.equal(s.combo, 3);
  s.gcd = 0;
  s.resource = 100;
  const dealtBefore = s.stats.damageDealt;
  assert.equal(engine.castAbility(s, 'eviscerate'), true);
  assert.equal(s.combo, 0, 'finisher consumes combo points');
  assert.ok(s.stats.damageDealt > dealtBefore);
  // Finisher with no combo fails.
  s.gcd = 0;
  s.resource = 100;
  assert.equal(engine.castAbility(s, 'eviscerate'), false);
});

test('AoE abilities damage multiple nearby enemies', () => {
  const s = makeHero('warrior', 30);
  const spawns = firstSpawnOfType('boar').slice(0, 3);
  const [a, b, c] = spawns.map((sp) => s.world.mobs[sp.id]);
  teleport(s, 20, 20);
  for (const m of [a, b, c]) {
    m.x = 20 + (m === b ? 2 : m === c ? 40 : 0);
    m.z = 21;
    m.maxHp = 10000;
    m.hp = 10000;
  }
  s.targetId = spawns[0].id;
  s.resource = 100;
  assert.equal(engine.castAbility(s, 'whirlwind'), true);
  assert.ok(a.hp < 10000 && b.hp < 10000, 'both adjacent mobs are hit');
  assert.equal(c.hp, 10000, 'distant mob unaffected');
  assert.equal(a.aggro, true);
});

test('gathering nodes grant items and XP, deplete, respawn, and complete quests', () => {
  const s = makeHero('warrior', 1);
  const copperNode = NODES.find((n) => n.type === 'ore_copper' && n.zoneId === 'elwynn');
  const n = NODE_BY_ID[copperNode.id];
  teleport(s, n.x + 8, n.z + 2);
  assert.equal(engine.interactNode(s, n.id), true);
  assert.ok(s.pending || s.moveTarget || s.action);
  const gathered = runUntil(s, () => s.world.nodes[n.id].charges === 0, 25);
  assert.equal(gathered, true, 'node should deplete after 3 gathers');
  assert.equal(count(s, 'copperOre'), 3);
  assert.equal(s.skills.mining, 54);
  assert.equal(engine.getSkillLevel(s, 'mining'), 1);
  assert.equal(engine.interactNode(s, n.id), false, 'depleted node cannot be gathered');
  run(s, 20);
  assert.equal(s.world.nodes[n.id].charges, 3, 'node respawns');

  // Quest for copper ore
  teleportToNpc(s, 'npc_crossroads_quest');
  assert.equal(engine.acceptQuest(s, 'q_copper'), true);
  const node2 = NODES.find((x) => x.type === 'ore_copper' && x.zoneId === 'elwynn' && x.id !== n.id);
  teleport(s, n.x + 8, n.z + 2);
  engine.interactNode(s, n.id);
  runUntil(s, () => s.world.nodes[n.id].charges === 0, 25);
  teleport(s, node2.x + 8, node2.z + 2);
  engine.interactNode(s, node2.id);
  runUntil(s, () => s.quests.completed.includes('q_copper'), 25);
  assert.ok(s.quests.completed.includes('q_copper'));
  assert.equal(count(s, 'copperOre'), 9, '3 pre-quest + 6 for quest');

  // Level-locked nodes refuse to gather.
  const runite = NODES.find((x) => x.type === 'ore_runite');
  teleport(s, runite.x + 3, runite.z);
  assert.equal(engine.interactNode(s, runite.id), false);
  assert.ok(s.log.some((l) => l.text.includes('Mining level')));
});

test('fishing, cooking, alchemy and consumable use work together', () => {
  const s = makeHero('warrior', 12);
  const fishNode = NODES.find((n) => n.type === 'fish_minnow');
  const lake = LAKES.find((l) => l.id === fishNode.lakeId);
  const dx = fishNode.x - lake.x;
  const dz = fishNode.z - lake.z;
  const len = Math.hypot(dx, dz);
  teleport(s, lake.x + (dx / len) * lake.radius * 1.38, lake.z + (dz / len) * lake.radius * 1.38);
  assert.equal(engine.interactNode(s, fishNode.id), true);
  const caught = runUntil(s, () => count(s, 'rawMinnow') >= 2, 15);
  assert.equal(caught, true, 'fishing should catch fish');
  assert.ok(s.skills.fishing > 0);

  engine.addItem(s, 'rawMinnow', 4);
  assert.equal(engine.craft(s, 'cook_minnow', 1), true);
  assert.ok(count(s, 'cookedMinnow') >= 3);
  assert.ok(s.skills.cooking > 0);

  engine.addItem(s, 'peacebloom', 2);
  engine.addItem(s, 'emptyVial', 2);
  assert.equal(engine.craft(s, 'alch_minorHealingPotion', 1), true);
  assert.ok(count(s, 'minorHealingPotion') >= 4);
  assert.ok(s.skills.alchemy > 0);

  // Drink potion at low health.
  const st = engine.getStats(s);
  s.hp = 10;
  const idx = s.inventory.findIndex((e) => e && e.id === 'minorHealingPotion');
  const before = count(s, 'minorHealingPotion');
  assert.equal(engine.useItem(s, idx), true);
  assert.ok(s.hp > 10 + Math.floor(st.maxHp * 0.15));
  assert.equal(count(s, 'minorHealingPotion'), before - 1);
  // Item cooldown blocks chaining
  const idx2 = s.inventory.findIndex((e) => e && e.id === 'minorHealingPotion');
  s.hp = 10;
  assert.equal(engine.useItem(s, idx2), false);
  run(s, 1.5);
  assert.equal(engine.useItem(s, idx2), true);

  // Quick-use helpers
  s.itemCooldown = 0;
  s.hp = 10;
  assert.equal(engine.quickUseFood(s), true);
  assert.ok(s.hp > 10);

  // Invalid use
  const oreIdx = s.inventory.findIndex((e) => e && e.id === 'copperOre');
  if (oreIdx >= 0) assert.equal(engine.useItem(s, oreIdx), false);
});

test('smithing, crafting gear, equipping, disenchanting and scrolls', () => {
  const s = makeHero('warrior', 20);
  const power0 = engine.getStats(s).power;
  assert.equal(engine.canCraft(s, RECIPE_BY_ID.smelt_copper, 1), false);
  assert.equal(engine.craft(s, 'smelt_copper'), false);
  engine.addItem(s, 'copperOre', 8);
  assert.equal(engine.craft(s, 'smelt_copper', 5), true);
  assert.equal(count(s, 'copperBar'), 5);
  assert.ok(s.skills.smithing > 0);
  assert.equal(engine.craft(s, 'forge_copperChest', 1), true);
  assert.ok(s.inventory.some((e) => e && e.id === 'copperChest'));
  const chestIdx = s.inventory.findIndex((e) => e && e.id === 'copperChest');
  const maxHpBefore = engine.getStats(s).maxHp;
  assert.equal(engine.equipItem(s, chestIdx), true);
  assert.ok(s.equipment.chest && s.equipment.chest.id === 'copperChest');
  assert.ok(engine.getStats(s).maxHp > maxHpBefore);
  assert.equal(engine.unequipItem(s, 'chest'), true);
  assert.equal(s.equipment.chest, null);

  // Level requirement gate
  engine.addItem(s, 'bronzeSword', 1);
  const bronzeIdx = s.inventory.findIndex((e) => e && e.id === 'bronzeSword');
  const low = makeHero('warrior', 3);
  engine.addItem(low, 'bronzeSword', 1);
  const lowIdx = low.inventory.findIndex((e) => e && e.id === 'bronzeSword');
  assert.equal(engine.equipItem(low, lowIdx), false);
  assert.equal(engine.equipItem(s, bronzeIdx), true);
  assert.ok(engine.getStats(s).power > power0);

  // Crafting a quest item fires craft quest events.
  teleportToNpc(s, 'npc_elwynn_quest');
  assert.equal(engine.acceptQuest(s, 'q_bars'), true);
  engine.addItem(s, 'tinOre', 2);
  // We already smelted copper bars before accepting; craft 4 more after accepting.
  engine.addItem(s, 'copperOre', 8);
  s.gcd = 0;
  assert.equal(engine.craft(s, 'smelt_copper', 4), true);
  assert.ok(s.quests.completed.includes('q_bars'), 'craft quest should complete');

  // Disenchant & scroll crafting
  engine.addItem(s, 'oakStaff', 1);
  const staffIdx = s.inventory.findIndex((e) => e && e.id === 'oakStaff');
  assert.equal(engine.disenchant(s, staffIdx), true);
  assert.ok(count(s, 'arcaneDust') >= 1);
  assert.ok(s.skills.enchanting > 0);
  engine.addItem(s, 'arcaneDust', 10);
  assert.equal(engine.craft(s, 'enchant_scrollOfPower', 1), true);
  const scrollIdx = s.inventory.findIndex((e) => e && e.id === 'scrollOfPower');
  const powerBefore = engine.getStats(s).power;
  assert.equal(engine.useItem(s, scrollIdx), true);
  assert.equal(s.permanent.power, 3);
  assert.ok(engine.getStats(s).power >= powerBefore + 3);
});

test('inventory overflow, banking and vendoring behave sensibly', () => {
  const s = makeHero('warrior', 5);
  // Fill every empty slot
  for (let i = 0; i < s.inventory.length; i += 1) {
    if (!s.inventory[i]) s.inventory[i] = { id: 'cookedMinnow', qty: 1 };
  }
  assert.equal(engine.canAddItem(s, 'copperOre', 1), false);
  const goldBefore = s.gold;
  const added = engine.addItem(s, 'copperOre', 5, { sellOverflow: true });
  assert.equal(added, 0);
  assert.ok(s.gold > goldBefore, 'overflow is auto-sold');
  const node = NODES.find((n) => n.type === 'ore_copper');
  teleport(s, node.x + 2, node.z);
  assert.equal(engine.interactNode(s, node.id), false, 'cannot gather with full bag');

  // Free some space & deposit
  s.inventory[2] = null;
  s.inventory[3] = null;
  engine.addItem(s, 'copperOre', 10);
  const oreIdx = s.inventory.findIndex((e) => e && e.id === 'copperOre');
  assert.equal(engine.depositItem(s, oreIdx), true);
  assert.equal(count(s, 'copperOre'), 0);
  assert.ok(s.bank.some((e) => e && e.id === 'copperOre' && e.qty === 10));
  const moved = engine.depositAllMaterials(s);
  assert.ok(moved > 0);
  const bankIdx = s.bank.findIndex((e) => e && e.id === 'copperOre');
  assert.ok(bankIdx >= 0);
  assert.equal(engine.withdrawItem(s, bankIdx), true);
  assert.ok(count(s, 'copperOre') > 0);

  // Vendor
  s.gold = 100;
  assert.equal(engine.buyItem(s, 'minorHealingPotion', 1), true);
  assert.equal(s.gold, 100 - engine.vendorStockPrice('minorHealingPotion'));
  const potIdx = s.inventory.findIndex((e) => e && e.id === 'minorHealingPotion');
  const qty = s.inventory[potIdx].qty;
  const goldBeforeSell = s.gold;
  assert.equal(engine.sellItem(s, potIdx, 1), true);
  assert.equal(s.gold, goldBeforeSell + itemSellValue({ id: 'minorHealingPotion' }));
  if (qty === 1) assert.equal(s.inventory[potIdx], null);
  else assert.equal(s.inventory[potIdx].qty, qty - 1);
  s.gold = 0;
  assert.equal(engine.buyItem(s, 'copperSword', 1), false);

  // Relic selling
  engine.addItem(s, 'ancientCoin', 2);
  const relicGold = s.gold;
  engine.sellRelics(s);
  assert.ok(s.gold > relicGold);
  assert.equal(count(s, 'ancientCoin'), 0);
});

test('specializations, talents, mount, hearthstone and fast travel', () => {
  const s = makeHero('warrior', 5);
  assert.equal(engine.toggleMount(s), undefined);
  assert.equal(s.mounted, false, 'mount locked before level 20');
  assert.equal(engine.chooseSpec(s, 'fury'), false);

  engine.addCharXp(s, 100000);
  assert.ok(s.level >= 20);
  assert.equal(engine.toggleMount(s), undefined);
  assert.equal(s.mounted, true);
  assert.equal(engine.toggleMount(s), undefined);
  assert.equal(s.mounted, false);

  s.gold = 200;
  const cost = engine.travelCost(s, 'elwynn');
  assert.ok(cost >= 3);
  assert.equal(engine.fastTravel(s, 'elwynn'), true);
  assert.ok(s.visited.includes('elwynn'));
  assert.ok(engine.fastTravel(s, 'elwynn', { free: true }), 'free travel bypasses cost');
  const hub = hubForZone('elwynn');
  assert.ok(Math.hypot(s.position.x - hub.x, s.position.z - hub.z) < 12);
  assert.equal(zoneAt(s.position.x, s.position.z), 'elwynn');

  // Hearthstone returns home & goes on cooldown
  assert.equal(engine.hearthstone(s), true);
  const cross = hubForZone('crossroads');
  assert.ok(Math.hypot(s.position.x - cross.x, s.position.z - cross.z) < 12);
  assert.ok(s.hearthCd > 100);
  assert.equal(engine.hearthstone(s), false);
  s.hearthCd = 0;

  // In-combat restrictions
  s.inCombat = true;
  assert.equal(engine.fastTravel(s, 'durotar'), false);
  assert.equal(engine.hearthstone(s), false);
  engine.toggleMount(s);
  assert.equal(s.mounted, false);
  s.inCombat = false;

  // Travelling without enough gold fails
  s.gold = 0;
  assert.equal(engine.fastTravel(s, 'tanaris'), false);
});

test('death releases the spirit at the nearest hub with restored health', () => {
  const s = makeHero('warrior', 1);
  const spawn = firstSpawnOfType('boar')[2];
  teleport(s, spawn.x + 1, spawn.z);
  engine.interactMob(s, spawn.id);
  s.hp = 1;
  const died = runUntil(s, () => s.dead, 12);
  assert.equal(died, true, 'player should die from boar attacks');
  assert.equal(s.stats.deaths, 1);
  assert.equal(s.inCombat, false);
  assert.ok(s.targetId === null);
  assert.ok(Object.values(s.world.mobs).every((m) => !m.aggro), 'mobs drop aggro on death');
  run(s, 4);
  assert.equal(s.dead, false, 'auto-release after timer');
  const expectedHub = hubForZone(zoneAt(spawn.x, spawn.z));
  assert.ok(Math.hypot(s.position.x - expectedHub.x, s.position.z - expectedHub.z) < 12);
  assert.ok(s.hp > 0);
});

test('pets attack targets and temporary summons expire', () => {
  const h = makeHero('hunter', 12);
  assert.equal(engine.isAbilityUnlocked(h, 'callPet'), true);
  const spawn = firstSpawnOfType('boar')[3];
  const mob = h.world.mobs[spawn.id];
  mob.maxHp = 5000;
  mob.hp = 5000;
  teleport(h, spawn.x + 30, spawn.z);
  h.targetId = spawn.id;
  assert.equal(engine.castAbility(h, 'callPet'), true);
  assert.ok(h.pet && h.pet.kind === 'wolf');
  const hpBefore = mob.hp;
  run(h, 6);
  assert.ok(mob.hp < hpBefore, 'pet damages the target');
  assert.equal(h.dead, false);

  // Temp pet expiry (beast mastery)
  while (h.level < 35) engine.addCharXp(h, 50000);
  assert.equal(engine.chooseSpec(h, 'beastMastery'), true);
  h.gcd = 0;
  assert.equal(engine.castAbility(h, 'direBeast'), true);
  assert.ok(h.tempPet && h.tempPet.duration === 20);
  run(h, 21);
  assert.equal(h.tempPet, null, 'temporary pet expires');

  // Warlock pet
  const w = makeHero('warlock', 5);
  w.gcd = 0;
  assert.equal(engine.castAbility(w, 'summonImp'), true);
  assert.ok(w.pet && w.pet.kind === 'imp');

  // Death removes pets
  w.hp = 1;
  w.dead = false;
  const sp2 = firstSpawnOfType('boar')[0];
  teleport(w, sp2.x + 1, sp2.z);
  engine.interactMob(w, sp2.id);
  w.hp = 1;
  w.pet = { kind: 'imp', name: 'Imp', remaining: 0, duration: 0, attackTimer: 0, petMult: 0.5 };
  // Directly kill via repeated enemy hits
  runUntil(w, () => w.dead, 12);
  if (w.dead) assert.equal(w.pet, null);
});

test('elite bosses enrage at half health and dead bosses respawn after a cooldown', () => {
  const s = makeHero('warrior', 20);
  const bossSpawn = MOB_SPAWNS.find((m) => m.boss && m.zoneId === 'elwynn');
  const mob = s.world.mobs[bossSpawn.id];
  assert.ok(mob.maxHp > 500);
  teleport(s, bossSpawn.x + 3, bossSpawn.z);
  engine.interactMob(s, bossSpawn.id);
  s.gcd = 0;
  engine.dealDamageToMob(s, mob, mob.maxHp * 0.55, { school: 'physical', crit: false, from: 'player', mobId: bossSpawn.id });
  assert.equal(mob.enraged, true, 'boss enrages under 50% health');
  assert.ok(s.toasts.some((t) => String(t.title).includes('Enrage')));
  engine.dealDamageToMob(s, mob, mob.hp + 10, { school: 'physical', crit: false, from: 'player', mobId: bossSpawn.id });
  assert.equal(mob.alive, false);
  assert.equal(s.stats.bosses, 1);
  assert.ok(mob.respawnAt - s.time >= 65, 'boss respawn timer is long');
});

test('save serialization roundtrips game state', () => {
  const s = makeHero('shaman', 18);
  engine.addCharXp(s, 100000);
  s.gold = 321;
  engine.addItem(s, 'copperOre', 12);
  engine.addItem(s, 'tinHelm', 1);
  const helmIdx = s.inventory.findIndex((e) => e && e.id === 'tinHelm');
  engine.equipItem(s, helmIdx);
  teleportToNpc(s, 'npc_crossroads_quest');
  engine.acceptQuest(s, 'q_pest');
  engine.questEvent(s, { type: 'kill', target: 'boar', count: 2 });
  s.skills.mining = 505;
  s.talents.might = 2;
  s.bank[0] = { id: 'ironBar', qty: 4 };
  engine.chooseSpec(s, 'elemental');

  const json = JSON.stringify(engine.serializeGame(s));
  const loaded = engine.deserializeGame(json);
  assert.ok(loaded);
  assert.equal(loaded.name, s.name);
  assert.equal(loaded.level, s.level);
  assert.equal(loaded.gold, 321);
  assert.equal(loaded.className, 'shaman');
  assert.equal(loaded.spec, 'elemental');
  assert.equal(loaded.skills.mining, 505);
  assert.equal(loaded.talents.might, 2);
  assert.equal(loaded.quests.active.q_pest.progress[0], 2);
  assert.equal(loaded.quests.completed.length, s.quests.completed.length);
  assert.equal(loaded.bank[0].id, 'ironBar');
  assert.equal(loaded.equipment.helm.id, 'tinHelm');
  assert.equal(loaded.inventory.length, engine.INV_SIZE);
  assert.equal(engine.countItem(loaded, 'copperOre'), 12);
  assert.equal(Object.keys(loaded.world.mobs).length, 145);
  assert.ok(Object.keys(loaded.world.nodes).length > 200);
  assert.ok(loaded.hp <= engine.getStats(loaded).maxHp);
  // New state runs cleanly.
  engine.update(loaded, 0.05);
  assert.equal(loaded.dead, false);
  assert.equal(engine.getHotbar(loaded).length > 0, true);
});


test('new classes: Demon Hunter, Monk and Evoker kits, resources, pets and specs', () => {
  // Every class/spec fits the 12-slot hotbar at level 60.
  for (const cls of Object.values(CLASSES)) {
    for (const specId of cls.specs) {
      const s = makeHero(cls.id, 60);
      assert.equal(engine.chooseSpec(s, specId), true, `${cls.id} ${specId} choose`);
      const hb = engine.getHotbar(s);
      assert.ok(hb.length <= 12, `${cls.id}/${specId} has ${hb.length} abilities (max 12)`);
      assert.ok(hb.length >= 10, `${cls.id}/${specId} only ${hb.length} abilities`);
    }
  }

  // --- Demon Hunter: Fury builder/spender, Immolation Aura, Metamorphosis, specs
  const dh = makeHero('demonhunter', 30);
  assert.equal(dh.resource, 0, 'fury starts empty');
  assert.equal(engine.getResourceDef(dh).name, 'Fury');
  assert.ok(dh.equipment.weapon, 'Demon Hunter starts with a weapon');
  const dhSpawn = firstSpawnOfType('boar')[0];
  const dhMob = dh.world.mobs[dhSpawn.id];
  dhMob.maxHp = 50000;
  dhMob.hp = 50000;
  teleport(dh, dhSpawn.x + 2, dhSpawn.z);
  dh.targetId = dhSpawn.id;
  dh.autoTimer = 5;
  assert.equal(engine.castAbility(dh, 'demonBite'), true);
  assert.equal(dh.resource, 10, "Demon's Bite generates 10 Fury");
  dh.gcd = 0;
  assert.equal(engine.castAbility(dh, 'chaosStrike'), false, 'Chaos Strike needs 30 Fury');
  dh.resource = 30;
  const beforeDmg = dh.stats.damageDealt;
  assert.equal(engine.castAbility(dh, 'chaosStrike'), true);
  assert.equal(dh.resource, 0);
  assert.ok(dh.stats.damageDealt > beforeDmg);
  dh.gcd = 0;
  dh.resource = 15;
  assert.equal(engine.castAbility(dh, 'immolationAura'), true);
  assert.ok(dhMob.dots.some((d) => d.school === 'fire'));
  dh.gcd = 0;
  dh.resource = 100;
  dh.hp = 10;
  assert.equal(engine.castAbility(dh, 'metamorphosis'), true);
  assert.ok(dh.buffs.some((b) => b.id === 'metamorphosis' && b.mods.autoSpeedPct > 0));
  assert.ok(dh.hp > 10);

  const dh60 = makeHero('demonhunter', 60);
  assert.equal(engine.chooseSpec(dh60, 'havoc'), true);
  assert.ok(engine.getHotbar(dh60).some((a) => a.id === 'theHunt'));
  assert.equal(engine.isAbilityUnlocked(dh60, 'essenceBreak'), true);
  assert.ok(engine.getStats(dh60).dmgMult > 1.09, 'Havoc passive adds damage');
  const huntSpawn = firstSpawnOfType('boar')[1];
  const huntMob = dh60.world.mobs[huntSpawn.id];
  huntMob.maxHp = 50000;
  huntMob.hp = 50000;
  teleport(dh60, huntSpawn.x + 20, huntSpawn.z);
  dh60.targetId = huntSpawn.id;
  dh60.autoTimer = 5;
  dh60.resource = 100;
  assert.equal(engine.castAbility(dh60, 'theHunt'), true);
  assert.ok(huntMob.dots.length >= 1, 'The Hunt leaves a fel wound');
  assert.ok(Math.hypot(dh60.position.x - huntMob.x, dh60.position.z - huntMob.z) < 4, 'The Hunt rushes the target');

  // --- Monk: Energy + Chi, finishers, heals, specs & ox pet
  const monk = makeHero('monk', 12);
  assert.equal(monk.resource, 100);
  assert.equal(engine.getResourceDef(monk).name, 'Energy');
  assert.equal(CLASSES.monk.comboName, 'Chi');
  const mSpawn = firstSpawnOfType('boar')[2];
  const mMob = monk.world.mobs[mSpawn.id];
  mMob.maxHp = 50000;
  mMob.hp = 50000;
  teleport(monk, mSpawn.x + 2, mSpawn.z);
  monk.targetId = mSpawn.id;
  monk.autoTimer = 5;
  assert.equal(engine.castAbility(monk, 'tigerPalm'), true);
  assert.equal(monk.combo, 1);
  assert.equal(monk.resource, 70);
  monk.gcd = 0;
  monk.resource = 100;
  assert.equal(engine.castAbility(monk, 'kegSmash'), true);
  assert.equal(monk.combo, 3, 'Keg Smash grants 2 Chi');
  const mDmg = monk.stats.damageDealt;
  monk.gcd = 0;
  assert.equal(engine.castAbility(monk, 'blackoutKick'), true);
  assert.equal(monk.combo, 0, 'Blackout Kick spends Chi');
  assert.ok(monk.stats.damageDealt > mDmg);
  monk.gcd = 0;
  monk.resource = 100;
  monk.hp = 10;
  assert.equal(engine.castAbility(monk, 'expelHarm'), true);
  assert.ok(monk.hp > 10);

  const ww = makeHero('monk', 60);
  assert.equal(engine.chooseSpec(ww, 'windwalker'), true);
  assert.ok(engine.getHotbar(ww).some((a) => a.id === 'fistsOfFury'));
  ww.gcd = 0;
  ww.resource = 100;
  assert.equal(engine.castAbility(ww, 'stormEarthAndFire'), true);
  assert.ok(ww.tempPet && ww.tempPet.duration === 18);
  assert.ok(ww.buffs.some((b) => b.id === 'stormEarthAndFire'));

  const brm = makeHero('monk', 60);
  assert.equal(engine.chooseSpec(brm, 'brewmaster'), true);
  brm.gcd = 0;
  assert.equal(engine.castAbility(brm, 'celestialBrew'), true);
  assert.ok(brm.buffs.some((b) => b.id === 'celestialBrew_shield' && b.shield > 0));
  brm.gcd = 0;
  assert.equal(engine.castAbility(brm, 'invokeNiuzao'), true);
  assert.ok(brm.tempPet && brm.tempPet.kind === 'ox');

  // --- Evoker: Essence resource, AoE breath, HoTs, specs
  const ev = makeHero('evoker', 19);
  assert.equal(engine.getResourceDef(ev).name, 'Essence');
  assert.equal(ev.resource, 100);
  const eSpawn = firstSpawnOfType('boar')[3];
  const eSpawn2 = firstSpawnOfType('boar')[4];
  const eMob = ev.world.mobs[eSpawn.id];
  const eMob2 = ev.world.mobs[eSpawn2.id];
  for (const m of [eMob, eMob2]) {
    m.alive = true;
    m.maxHp = 50000;
    m.hp = 50000;
    m.aggro = false;
  }
  eMob.x = eSpawn.x;
  eMob.z = eSpawn.z;
  eMob2.x = eSpawn.x + 3;
  eMob2.z = eSpawn.z;
  teleport(ev, eSpawn.x + 12, eSpawn.z);
  ev.targetId = eSpawn.id;
  ev.autoTimer = 5;
  assert.equal(engine.castAbility(ev, 'fireBreath'), true);
  assert.ok(eMob.hp < 50000 && eMob2.hp < 50000, 'Fire Breath cleaves around the target');
  assert.ok(eMob.dots.length >= 1 && eMob2.dots.length >= 1);
  assert.ok(ev.resource < 100, 'Essence was spent');
  ev.hp = 20;
  ev.gcd = 0;
  assert.equal(engine.castAbility(ev, 'emeraldBlossom'), true);
  assert.ok(ev.hp > 20);
  assert.ok(ev.buffs.some((b) => b.id === 'emeraldBlossom_hot'));
  // Move far away so mobs drop aggro, then let the HoT tick.
  teleport(ev, eSpawn.x + 120, eSpawn.z + 120);
  const hpAfterCast = ev.hp;
  run(ev, 2.3);
  assert.ok(ev.hp > hpAfterCast || ev.hp === engine.getStats(ev).maxHp, 'Emerald Blossom HoT heals');
  // Essence regenerates out of combat.
  ev.resource = 20;
  run(ev, 2);
  assert.ok(ev.resource > 20, 'Essence regenerates');

  const dev = makeHero('evoker', 60);
  assert.equal(engine.chooseSpec(dev, 'devastation'), true);
  dev.gcd = 0;
  assert.equal(engine.castAbility(dev, 'dragonrage'), true);
  assert.ok(dev.buffs.some((b) => b.id === 'dragonrage' && b.mods.crit > 0.2));
  assert.ok(engine.getHotbar(dev).some((a) => a.id === 'shatteringStar'));

  const pres = makeHero('evoker', 60);
  assert.equal(engine.chooseSpec(pres, 'preservation'), true);
  pres.hp = 10;
  pres.resource = 20;
  pres.gcd = 0;
  assert.equal(engine.castAbility(pres, 'rewind'), true);
  assert.ok(pres.hp > 10);
  assert.ok(pres.resource > 20, 'Rewind restores Essence');
  pres.gcd = 0;
  pres.hp = 10;
  assert.equal(engine.castAbility(pres, 'dreamBreath'), true);
  assert.ok(pres.buffs.some((b) => b.id === 'dreamBreath_hot'));
});

test('every unlockable ability is at least reachable and has sane numbers', () => {
  for (const cls of Object.values(CLASSES)) {
    const s = makeHero(cls.id, 60);
    for (const specId of cls.specs) {
      const spec = getSpec(cls.id, specId);
      for (const id of spec.abilities) {
        const a = ABILITIES[id];
        assert.ok(a.unlock <= 60, `${id} unlocks above max level`);
        assert.ok(a.target === 'enemy' || a.target === 'self' || a.target === undefined);
      }
    }
    const st = engine.getStats(s);
    assert.ok(st.maxHp > 500, `${cls.id} hp at 60`);
    assert.ok(st.power > 10);
    assert.ok(st.maxResource >= 100);
    assert.ok(engine.getResourceDef(s));
    void SKILLS;
  }
});
