import test from 'node:test';
import assert from 'node:assert/strict';

import { ABILITIES, ABILITY_LIST, CLASSES, RACES, RESOURCES, SPECS_BY_CLASS, TALENTS } from '../src/game/classes.js';
import { GEAR_IDS, ITEMS, METAL_TIERS, WOOD_TIERS, HIDE_TIERS, CLOTH_TIERS, GEM_TIERS } from '../src/game/items.js';
import { RECIPES, RECIPE_BY_ID, PROFESSIONS } from '../src/game/recipes.js';
import { SKILLS, SKILL_IDS, charLevelFromXp, mobXp, skillLevelFromXp, xpForSkillLevel, xpToNextCharLevel } from '../src/game/skills.js';
import { BOSS_SPAWNS, MOB_SPAWNS, NPC_BY_ID, NPCS, NODES, STATIONS, heightAt, hubPosition, zoneAt } from '../src/game/world.js';
import {
  MOB_TYPES,
  NODE_TYPES,
  QUESTS,
  QUEST_BY_ID,
  SPAWNS_PER_TYPE,
  VENDOR_STOCK,
  ZONE_IDS,
  ZONE_MOB_TYPES,
  ZONES,
} from '../src/game/worldData.js';
import * as engine from '../src/game/engine.js';

test('20+ skills defined with icons and XP curve is monotonic', () => {
  assert.ok(SKILL_IDS.length >= 20);
  for (const id of SKILL_IDS) {
    const s = SKILLS[id];
    assert.ok(s.name && s.icon && s.group && s.desc, `skill ${id} incomplete`);
  }
  let prev = 0;
  for (let l = 1; l <= 99; l += 1) {
    const xp = xpForSkillLevel(l);
    assert.ok(xp >= prev);
    prev = xp;
  }
  assert.equal(xpForSkillLevel(1), 0);
  assert.equal(skillLevelFromXp(0), 1);
  assert.equal(skillLevelFromXp(xpForSkillLevel(2)), 2);
  assert.equal(skillLevelFromXp(xpForSkillLevel(50)), 50);
  assert.equal(skillLevelFromXp(xpForSkillLevel(99) + 100000), 99);
  assert.ok(xpToNextCharLevel(1) > 0);
  let total = 0;
  for (let l = 1; l < 60; l += 1) total += xpToNextCharLevel(l);
  assert.equal(charLevelFromXp(total).level, 60);
  assert.ok(mobXp(10, true) > mobXp(10, false) * 2);
});

test('13 classes, 8 races, 170+ abilities and every spec unlocks two valid abilities', () => {
  assert.equal(Object.keys(CLASSES).length, 13);
  assert.equal(Object.keys(RACES).length, 8);
  assert.ok(ABILITY_LIST.length >= 170, `only ${ABILITY_LIST.length} abilities`);
  const ids = new Set();
  for (const a of ABILITY_LIST) {
    assert.ok(!ids.has(a.id), `duplicate ability id ${a.id}`);
    ids.add(a.id);
    assert.ok(CLASSES[a.class], `${a.id} has invalid class`);
    assert.ok(RESOURCES[CLASSES[a.class].resource], `${a.class} missing resource`);
    assert.ok(a.name && a.icon && a.desc, `${a.id} missing flavour`);
    assert.ok(a.target === 'enemy' || a.target === 'self', `${a.id} bad target`);
    assert.ok(a.cost >= 0 && a.cooldown >= 0 && a.range >= 0 && a.unlock >= 1);
    assert.ok(Array.isArray(a.effects) && a.effects.length > 0, `${a.id} has no effects`);
    assert.ok(a.school, `${a.id} has no school`);
  }
  for (const cls of Object.values(CLASSES)) {
    const base = ABILITY_LIST.filter((a) => a.class === cls.id && !a.spec);
    assert.ok(base.length >= 8, `${cls.id} only has ${base.length} base abilities`);
    const specs = SPECS_BY_CLASS[cls.id];
    assert.ok(specs, `${cls.id} missing specs`);
    for (const specId of cls.specs) {
      const spec = specs[specId];
      assert.ok(spec, `${cls.id} missing spec ${specId}`);
      assert.equal(spec.abilities.length, 2);
      for (const abilityId of spec.abilities) {
        const a = ABILITIES[abilityId];
        assert.ok(a, `spec ability ${abilityId} missing`);
        assert.equal(a.class, cls.id, `${abilityId} class mismatch`);
        assert.equal(a.spec, specId, `${abilityId} spec mismatch`);
      }
    }
  }
  assert.equal(TALENTS.length, 5);
  for (const t of TALENTS) assert.ok(t.maxRank >= 1 && t.perRank);
});

test('items, gear and recipes are internally consistent', () => {
  assert.ok(Object.keys(ITEMS).length > 150);
  assert.ok(GEAR_IDS.length > 100);
  for (const [id, item] of Object.entries(ITEMS)) {
    assert.equal(item.id, id);
    assert.ok(item.name && item.icon, `item ${id} missing name/icon`);
    assert.ok(item.value >= 1, `item ${id} has no value`);
    if (item.type === 'gear') {
      assert.ok(item.slot && item.levelReq >= 1 && item.ilvl >= 1, `gear ${id} incomplete`);
      assert.ok(item.stats && typeof item.stats.power === 'number');
      assert.equal(item.stackable, false);
    }
    if (item.use) assert.ok(item.desc, `consumable ${id} lacks desc`);
  }
  for (const t of [...METAL_TIERS, ...WOOD_TIERS, ...HIDE_TIERS, ...CLOTH_TIERS, ...GEM_TIERS]) {
    assert.ok(t.key && t.ilvl >= 1);
  }
  assert.ok(RECIPES.length > 120);
  for (const r of RECIPES) {
    assert.ok(PROFESSIONS.includes(r.profession), `recipe ${r.id} bad profession`);
    assert.ok(SKILLS[r.profession], `recipe ${r.id} profession not a skill`);
    assert.ok(r.levelReq >= 1 && r.xp > 0);
    assert.ok(r.inputs.length > 0, `recipe ${r.id} has no inputs`);
    for (const inp of r.inputs) {
      assert.ok(ITEMS[inp.item], `recipe ${r.id} unknown input ${inp.item}`);
      assert.ok(inp.qty >= 1);
    }
    assert.ok(ITEMS[r.output.item], `recipe ${r.id} unknown output ${r.output.item}`);
    assert.ok(RECIPE_BY_ID[r.id]);
    assert.ok(r.icon && r.name && r.desc);
  }
  for (const s of VENDOR_STOCK) {
    assert.ok(ITEMS[s.id], `vendor stock unknown item ${s.id}`);
    assert.ok(s.price >= 1);
  }
});

test('zones, hubs, quests and mobs form a valid world', () => {
  assert.equal(ZONE_IDS.length, 8);
  for (const z of Object.values(ZONES)) {
    assert.ok(z.center && z.radius > 20 && z.hubName && z.desc);
    assert.equal(zoneAt(z.center.x, z.center.z), z.id, `zoneAt center mismatch for ${z.id}`);
    const hub = hubPosition(z.id);
    assert.ok(Number.isFinite(hub.y) && hub.y > 1);
  }
  // Mob spawns: regular types * SPAWNS_PER_TYPE + one boss per wild zone.
  const perZone = {};
  for (const m of MOB_SPAWNS) {
    perZone[m.zoneId] = (perZone[m.zoneId] || 0) + 1;
    const def = MOB_TYPES[m.type];
    assert.ok(def, `spawn ${m.id} unknown type ${m.type}`);
    assert.equal(zoneAt(m.x, m.z), m.zoneId, `mob ${m.id} outside its zone`);
    assert.ok(heightAt(m.x, m.z) > 0.3, `mob ${m.id} spawned in water`);
  }
  const expectedMobs = Object.values(ZONE_MOB_TYPES).reduce((sum, cfg) => sum + cfg.regular.length * SPAWNS_PER_TYPE + 1, 0);
  assert.equal(MOB_SPAWNS.length, expectedMobs);
  assert.equal(expectedMobs, 145);
  for (const id of Object.keys(ZONES).filter((z) => z !== 'crossroads')) {
    const expected = ZONE_MOB_TYPES[id].regular.length * SPAWNS_PER_TYPE + 1;
    assert.equal(perZone[id], expected, `zone ${id} has ${perZone[id]} mobs, expected ${expected}`);
  }
  assert.equal(MOB_SPAWNS.filter((m) => m.boss).length, 7);
  assert.equal(BOSS_SPAWNS.length, 7);
  // Every mob type has a valid signature special attack and zone.
  const specialTypes = new Set(['frenzy', 'heal', 'shield', 'bolt', 'slam']);
  for (const def of Object.values(MOB_TYPES)) {
    assert.ok(def.name && def.level >= 1 && ZONES[def.zone] === ZONE_MOB_TYPES[def.zone] || ZONES[def.zone], `mob ${def.id} bad zone`);
    assert.ok(def.special && specialTypes.has(def.special.type), `mob ${def.id} missing/invalid special`);
    assert.ok(def.special.cooldown >= 5);
    if (def.meat) assert.ok(ITEMS[def.meat], `mob ${def.id} unknown meat ${def.meat}`);
    if (def.hide) assert.ok(ITEMS[def.hide], `mob ${def.id} unknown hide ${def.hide}`);
    if (def.cloth) assert.ok(ITEMS[def.cloth], `mob ${def.id} unknown cloth ${def.cloth}`);
  }
  // NPCs & stations
  assert.equal(NPCS.length, 40);
  assert.equal(STATIONS.length, 24);
  for (const npc of NPCS) {
    assert.ok(npc.name && npc.role && npc.zoneId);
    assert.ok(NPC_BY_ID[npc.id]);
  }
  assert.equal(NPCS.filter((n) => n.role === 'board').length, 8);
  // Quests
  assert.ok(QUESTS.length >= 70);
  assert.ok(QUESTS.filter((q) => q.level <= 30).length >= 55, 'should have plenty of low/mid level quests');
  assert.ok(QUESTS.filter((q) => q.repeatable).length >= 16, 'bounty boards should offer repeatable quests');
  for (const q of QUESTS) {
    const giver = NPC_BY_ID[q.giver];
    assert.ok(giver && (giver.role === 'quest' || giver.role === 'board'), `quest ${q.id} giver invalid`);
    assert.ok(ZONES[q.zone], `quest ${q.id} zone invalid`);
    assert.ok(q.objectives.length > 0);
    for (const obj of q.objectives) {
      if (obj.type === 'kill') assert.ok(MOB_TYPES[obj.target], `quest ${q.id} unknown kill target ${obj.target}`);
      if (obj.type === 'gather' || obj.type === 'craft') assert.ok(ITEMS[obj.item], `quest ${q.id} unknown item ${obj.item}`);
      assert.ok(obj.count >= 1 && obj.label);
    }
    if (q.repeatable) {
      assert.equal(giver.role, 'board', `repeatable quest ${q.id} must come from a bounty board`);
      assert.ok(q.cooldown >= 60);
    }
    for (const req of q.requires || []) assert.ok(QUEST_BY_ID[req], `quest ${q.id} unknown prerequisite ${req}`);
    assert.ok(q.rewards.xp > 0 && q.rewards.gold >= 0);
    for (const it of q.rewards.items || []) assert.ok(ITEMS[it.id], `quest ${q.id} unknown reward ${it.id}`);
  }
  // Quest kill targets must actually spawn somewhere
  for (const q of QUESTS) {
    for (const obj of q.objectives) {
      if (obj.type === 'kill') {
        assert.ok(MOB_SPAWNS.some((m) => m.type === obj.target), `quest ${q.id} target ${obj.target} never spawns`);
      }
    }
  }
  // Nodes
  assert.ok(NODES.length > 200);
  for (const n of NODES) {
    const def = NODE_TYPES[n.type];
    assert.ok(def, `node ${n.id} unknown type ${n.type}`);
    assert.ok(SKILLS[def.skill], `node ${n.id} bad skill`);
    if (def.kind === 'fish') {
      assert.ok(n.lakeId, 'fish node missing lakeId');
    } else {
      assert.ok(heightAt(n.x, n.z) > 0.5, `node ${n.id} (${n.type}) underwater`);
      if (n.zoneId !== 'crossroads') assert.equal(zoneAt(n.x, n.z), n.zoneId, `node ${n.id} outside zone`);
    }
  }
  for (const zoneId of ['elwynn', 'westfall', 'durotar', 'duskwood', 'ashenvale', 'tanaris', 'icecrown']) {
    assert.ok(NODES.some((n) => n.zoneId === zoneId && n.kind === 'fish'), `zone ${zoneId} has no fishing`);
    assert.ok(NODES.some((n) => n.zoneId === zoneId && n.kind === 'ore'), `zone ${zoneId} has no ore`);
    assert.ok(NODES.some((n) => n.zoneId === zoneId && n.kind === 'chest'), `zone ${zoneId} has no treasure chests`);
  }
  assert.ok(NODES.filter((n) => n.kind === 'chest').length >= 30);
});

test('world summary and save helpers do not crash', () => {
  const summary = engine.getWorldSummary();
  assert.equal(summary.zones, 8);
  assert.equal(summary.bosses, 7);
  assert.equal(summary.mobs, 145);
  assert.equal(summary.npcs, 40);
  assert.equal(summary.stations, 24);
  assert.ok(summary.abilities >= 170);
  assert.equal(summary.talents, 5);
  const state = engine.createGame({ name: 'Summary', race: 'orc', className: 'shaman', seed: 7 });
  const json = JSON.stringify(engine.serializeGame(state));
  const loaded = engine.deserializeGame(json);
  assert.ok(loaded);
  assert.equal(loaded.className, 'shaman');
  assert.equal(loaded.race, 'orc');
  assert.equal(engine.deserializeGame('not json'), null);
  assert.equal(engine.deserializeGame('{}'), null);
  assert.equal(engine.deserializeGame(JSON.stringify({ ...state, className: 'nope' })), null);
});
