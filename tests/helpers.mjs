import * as engine from '../src/game/engine.js';
import { MOB_SPAWN_BY_ID, MOB_SPAWNS, heightAt } from '../src/game/world.js';
import { NPC_BY_ID } from '../src/game/world.js';
import { xpToNextCharLevel } from '../src/game/skills.js';

export function totalXpForLevel(level) {
  let xp = 0;
  for (let l = 1; l < level; l += 1) xp += xpToNextCharLevel(l);
  return xp;
}

export function makeHero(className = 'warrior', level = 1, race = 'human') {
  const state = engine.createGame({ name: 'Tester', race, className, seed: 12345 });
  if (level > 1) {
    engine.addCharXp(state, totalXpForLevel(level), { showText: false });
  }
  const st = engine.getStats(state);
  state.hp = st.maxHp;
  const resDef = engine.getResourceDef(state);
  state.resource = resDef.pctStart != null ? Math.round(st.maxResource * resDef.pctStart) : resDef.start ?? 0;
  return state;
}

export function teleport(state, x, z) {
  state.position.x = x;
  state.position.z = z;
  state.position.y = heightAt(x, z);
  state.moveTarget = null;
  state.pending = null;
}

export function teleportToNpc(state, npcId) {
  const npc = NPC_BY_ID[npcId];
  teleport(state, npc.x + 2, npc.z + 1);
  return npc;
}

export function run(state, seconds, step = 0.05) {
  const steps = Math.ceil(seconds / step);
  for (let i = 0; i < steps; i += 1) engine.update(state, step);
}

export function runUntil(state, cond, maxSeconds = 40, step = 0.05) {
  const steps = Math.ceil(maxSeconds / step);
  for (let i = 0; i < steps; i += 1) {
    if (cond()) return true;
    engine.update(state, step);
  }
  return cond();
}

/** Teleport next to a mob, auto-attack (plus optional ability rotation) until it dies. */
export function fightMob(state, mobId, rotation = [], maxSeconds = 70) {
  const spawn = MOB_SPAWN_BY_ID[mobId];
  if (!spawn) throw new Error(`No mob spawn ${mobId}`);
  teleport(state, spawn.x + 1.5, spawn.z + 0.5);
  engine.interactMob(state, mobId);
  let t = 0;
  while (state.world.mobs[mobId].alive && !state.dead && t < maxSeconds) {
    engine.update(state, 0.05);
    t += 0.05;
    if (!state.dead && state.gcd <= 0) {
      for (const id of rotation) {
        if (engine.isAbilityUnlocked(state, id) && engine.castAbility(state, id)) break;
      }
    }
  }
  return t;
}

export function firstSpawnOfType(type) {
  const spawns = MOB_SPAWNS.filter((m) => m.type === type);
  return spawns;
}
