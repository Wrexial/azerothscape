import test from 'node:test';
import assert from 'node:assert/strict';

import * as engine from '../src/game/engine.js';
import { MOB_TYPES } from '../src/game/worldData.js';
import { NODES, NODE_BY_ID } from '../src/game/world.js';
import { firstSpawnOfType, makeHero, runUntil, teleport, teleportToNpc } from './helpers.mjs';

test('quest prerequisites unlock chains and bounty boards are repeatable with cooldowns', () => {
  const s = makeHero('warrior', 2);
  teleportToNpc(s, 'npc_crossroads_quest');

  // q_road_wardens requires q_first_steps to be completed.
  const available0 = engine.getAvailableQuests(s, 'npc_crossroads_quest').map((q) => q.id);
  assert.ok(available0.includes('q_first_steps'));
  assert.ok(available0.includes('q_road_wardens') === false, 'follow-up locked behind prerequisite');
  assert.equal(engine.acceptQuest(s, 'q_road_wardens'), false, 'cannot accept locked quest');
  assert.equal(engine.acceptQuest(s, 'q_first_steps'), true);
  engine.questEvent(s, { type: 'kill', target: 'boar', count: 3 });
  engine.questEvent(s, { type: 'kill', target: 'forestWolf', count: 2 });
  assert.ok(s.quests.completed.includes('q_first_steps'));
  assert.ok(engine.getAvailableQuests(s, 'npc_crossroads_quest').some((q) => q.id === 'q_road_wardens'), 'prerequisite unlocks follow-up');
  assert.equal(engine.acceptQuest(s, 'q_road_wardens'), true);
  engine.questEvent(s, { type: 'kill', target: 'forestWolf', count: 4 });
  engine.questEvent(s, { type: 'kill', target: 'koboldGeomancer', count: 3 });
  assert.ok(s.quests.completed.includes('q_road_wardens'));

  // Bounty board: repeatable kill quest with a cooldown.
  teleportToNpc(s, 'npc_crossroads_board');
  const boardAvailable = engine.getAvailableQuests(s, 'npc_crossroads_board');
  assert.ok(boardAvailable.some((q) => q.id === 'b_cross_wolves' && q.repeatable));
  assert.equal(engine.acceptQuest(s, 'b_cross_wolves'), true);
  assert.ok(s.quests.active.b_cross_wolves);
  const xpBefore = s.xp;
  const goldBefore = s.gold;
  const questsBefore = s.stats.questsCompleted;
  engine.questEvent(s, { type: 'kill', target: 'forestWolf', count: 5 });
  assert.equal(s.quests.active.b_cross_wolves, undefined);
  assert.equal(s.stats.questsCompleted, questsBefore + 1);
  assert.ok(!s.quests.completed.includes('b_cross_wolves'), 'repeatables are not added to the permanent completed list');
  assert.ok(s.quests.cooldowns.b_cross_wolves > s.time, 'bounty goes on cooldown');
  assert.ok(s.xp > xpBefore && s.gold > goldBefore, 'rewards granted');
  // While on cooldown it is hidden from the board and cannot be accepted.
  assert.ok(!engine.getAvailableQuests(s, 'npc_crossroads_board').some((q) => q.id === 'b_cross_wolves'));
  assert.equal(engine.acceptQuest(s, 'b_cross_wolves'), false);
  const cooling = engine.getNpcCooldownQuests(s, 'npc_crossroads_board');
  assert.ok(cooling.some((c) => c.quest.id === 'b_cross_wolves' && c.remaining > 0));
  // Advance time past the cooldown -> it can be run again.
  s.time += 181;
  assert.ok(engine.getAvailableQuests(s, 'npc_crossroads_board').some((q) => q.id === 'b_cross_wolves'));
  assert.equal(engine.acceptQuest(s, 'b_cross_wolves'), true);
  const quests2 = s.stats.questsCompleted;
  const gold2 = s.gold;
  engine.questEvent(s, { type: 'kill', target: 'forestWolf', count: 5 });
  assert.equal(s.stats.questsCompleted, quests2 + 1);
  assert.ok(s.gold > gold2);
  // Markers are maintained for both quest givers and bounty boards.
  assert.ok('npc_crossroads_quest' in s.npcMarkers);
  assert.ok('npc_crossroads_board' in s.npcMarkers);
});

test('treasure chests give loot, count toward quests, deplete and respawn', () => {
  const s = makeHero('warrior', 10);
  teleportToNpc(s, 'npc_crossroads_quest');
  assert.equal(engine.acceptQuest(s, 'q_treasure_hunter'), true);

  const chests = NODES.filter((n) => n.kind === 'chest').slice(0, 2);
  const node = NODE_BY_ID[chests[0].id];
  const goldBefore = s.gold;
  teleport(s, node.x + 6, node.z + 1);
  assert.equal(engine.interactNode(s, node.id), true);
  const opened = runUntil(s, () => s.world.nodes[node.id].charges === 0, 14);
  assert.equal(opened, true, 'chest should open');
  assert.equal(s.stats.chestsOpened, 1);
  assert.ok(s.gold > goldBefore);
  assert.equal(s.quests.active.q_treasure_hunter.progress[0], 1);
  assert.equal(engine.interactNode(s, node.id), false, 'opened chest cannot be looted again');

  // Second chest completes the quest.
  const node2 = NODE_BY_ID[chests[1].id];
  teleport(s, node2.x + 6, node2.z + 1);
  engine.interactNode(s, node2.id);
  runUntil(s, () => s.quests.completed.includes('q_treasure_hunter'), 14);
  assert.ok(s.quests.completed.includes('q_treasure_hunter'));
  assert.equal(s.stats.chestsOpened, 2);

  // Chest restocks when its respawn timer elapses.
  const ns = s.world.nodes[node.id];
  ns.respawnAt = s.time;
  engine.update(s, 0.05);
  assert.equal(ns.charges, 1, 'chest respawns');
});

test('mob special attacks: frenzy, heal, shield, bolt and slam', () => {
  const s = makeHero('warrior', 30);
  const prime = (type) => {
    const spawn = firstSpawnOfType(type)[0];
    const mob = s.world.mobs[spawn.id];
    for (const m of Object.values(s.world.mobs)) {
      if (m.aggro) {
        m.aggro = false;
        m.hp = m.maxHp;
      }
    }
    mob.alive = true;
    mob.hp = mob.maxHp;
    mob.aggro = true;
    mob.dots = [];
    mob.debuffs = [];
    mob.shield = 0;
    mob.frenzyTimer = 0;
    mob.specialTimer = 0;
    mob.attackTimer = 0;
    mob.enraged = false;
    mob.x = spawn.x;
    mob.z = spawn.z;
    s.targetId = null;
    s.autoTimer = 5;
    s.dead = false;
    teleport(s, spawn.x + 1.2, spawn.z);
    return { spawn, mob, def: MOB_TYPES[type] };
  };

  // Frenzy (boar)
  let { spawn, mob, def } = prime('boar');
  engine.update(s, 0.05);
  assert.ok(mob.frenzyTimer > 0, 'frenzy starts');
  assert.equal(mob.specialTimer, def.special.cooldown);
  assert.ok(s.log.some((l) => l.text.includes('frenzy')));

  // Heal (furbolg shaman)
  ({ mob, def } = prime('furbolgShaman'));
  mob.hp = Math.round(mob.maxHp * 0.4);
  const hpBefore = mob.hp;
  engine.update(s, 0.05);
  assert.ok(mob.hp > hpBefore, 'shaman heals itself');
  assert.ok(s.log.some((l) => l.text.includes('heals itself')));

  // Shield (quilboar thornweaver)
  ({ spawn, mob, def } = prime('quilboarThornweaver'));
  engine.update(s, 0.05);
  assert.ok(mob.shield > 0, 'gains a damage shield');
  const hpBeforeShield = mob.hp;
  const dealt = engine.dealDamageToMob(s, mob, 10, { school: 'physical', mobId: spawn.id, from: 'player' });
  assert.equal(dealt, 0, 'shield absorbs the hit');
  assert.equal(mob.hp, hpBeforeShield, 'health untouched while shield holds');

  // Bolt (kobold geomancer) — ranged spell bypasses most armor.
  s.hp = engine.getStats(s).maxHp;
  ({ mob, def } = prime('koboldGeomancer'));
  const hpBeforeBolt = s.hp;
  engine.update(s, 0.05);
  assert.ok(s.hp < hpBeforeBolt, 'spell damages the player');
  assert.ok(s.log.some((l) => l.text.includes(def.special.name)));
  assert.equal(mob.specialTimer, def.special.cooldown);

  // Slam (Hogger) — heavy physical blow.
  s.hp = engine.getStats(s).maxHp;
  ({ mob, def } = prime('hogger'));
  const hpBeforeSlam = s.hp;
  engine.update(s, 0.05);
  assert.ok(s.hp < hpBeforeSlam - 5, 'slam hits hard');
  assert.ok(s.log.some((l) => l.text.includes('slams')));
});

test('beast meat drops and new cooking recipes (roasts, steaks, hearty stew buff)', () => {
  const s = makeHero('warrior', 10);
  const spawn = firstSpawnOfType('boar')[0];
  const mob = s.world.mobs[spawn.id];
  mob.hp = 1;
  s.targetId = spawn.id;
  const oldRng = s._rng;
  s._rng = () => 0.01; // force all loot rolls to succeed
  engine.dealDamageToMob(s, mob, 50, { school: 'physical', mobId: spawn.id, from: 'player' });
  s._rng = oldRng;
  assert.equal(mob.alive, false);
  assert.ok(engine.countItem(s, 'rawBoarMeat') >= 1, 'boars drop raw meat');

  engine.addItem(s, 'rawBoarMeat', 2);
  engine.addItem(s, 'peacebloom', 1);
  assert.equal(engine.craft(s, 'cook_roastedBoar', 1), true);
  assert.ok(engine.countItem(s, 'roastedBoar') >= 1);
  assert.ok(s.skills.cooking > 0);
  // Unlock higher cooking tiers for the test character.
  s.skills.cooking = 8000;
  assert.equal(engine.craft(s, 'cook_heartyStew', 1), true);
  assert.ok(engine.countItem(s, 'heartyStew') >= 1);
  assert.equal(engine.craft(s, 'cook_grilledWolfSteak', 1), false, 'no raw wolf meat yet');
  engine.addItem(s, 'rawWolfMeat', 1);
  assert.equal(engine.craft(s, 'cook_grilledWolfSteak', 1), true);
  assert.ok(engine.countItem(s, 'grilledWolfSteak') >= 1);

  // Hearty Stew heals and grants its damage buff.
  s.hp = 10;
  s.itemCooldown = 0;
  const stewIndex = s.inventory.findIndex((e) => e && e.id === 'heartyStew');
  assert.equal(engine.useItem(s, stewIndex), true);
  assert.ok(s.hp > 10);
  assert.ok(s.buffs.some((b) => b.id === 'heartyStew' && b.mods.dmgPct > 0.04));

  // Quick-use food picks up the new meals.
  engine.addItem(s, 'roastedBoar', 1);
  s.hp = 10;
  s.itemCooldown = 0;
  assert.equal(engine.quickUseFood(s), true);
  assert.ok(s.hp > 10);
});
