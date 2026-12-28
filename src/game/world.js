// Procedural world layout shared by the engine, the 3D renderer and the minimap.
// Everything here is deterministic (seeded) so the world is identical on every load.

import {
  HUB_OFFSETS,
  LAKE_DEFS,
  MOB_TYPES,
  NODE_PLACEMENTS,
  NODE_TYPES,
  NPC_DEFS,
  SPAWNS_PER_TYPE,
  WORLD_HALF,
  ZONE_IDS,
  ZONE_MOB_TYPES,
  ZONES,
} from './worldData.js';

export { WORLD_HALF };

// ---------------------------------------------------------------------------
// Deterministic RNG + noise
// ---------------------------------------------------------------------------

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
export function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function valueNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  const u = smooth(fx);
  const v = smooth(fz);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

function fbm(x, z, octaves = 3) {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let total = 0;
  for (let i = 0; i < octaves; i += 1) {
    value += valueNoise(x * freq, z * freq) * amp;
    total += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return value / total;
}

// ---------------------------------------------------------------------------
// Zones, lakes, hubs
// ---------------------------------------------------------------------------

export const LAKES = LAKE_DEFS.map((l) => {
  const zone = ZONES[l.zoneId];
  return {
    ...l,
    x: zone.center.x + l.dx,
    z: zone.center.z + l.dz,
  };
});

/** Nearest zone by normalized distance (so small hubs don't swallow big zones). */
export function zoneAt(x, z) {
  let best = 'crossroads';
  let bestD = Infinity;
  for (const id of ZONE_IDS) {
    const zone = ZONES[id];
    const d = Math.hypot(x - zone.center.x, z - zone.center.z) / zone.radius;
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  return best;
}

function rawHeight(x, z) {
  const zone = zoneAt(x, z);
  const n = fbm(x * 0.018 + 11.3, z * 0.018 - 4.7, 3);
  let h = 2.4 + n * 6.2;

  const biome = ZONES[zone]?.biome || 'plains';
  if (zone === 'crossroads') {
    h = 2.6 + n * 2.4;
  } else if (biome === 'desert') {
    h += Math.sin(x * 0.07 + fbm(x * 0.03, z * 0.03, 2) * 5) * 1.7 + 1.4;
  } else if (biome === 'redrock') {
    h += Math.abs(fbm(x * 0.032 + 2, z * 0.032 + 5, 2) - 0.45) * 7;
  } else if (biome === 'snow') {
    h += (fbm(x * 0.03 - 8, z * 0.03 + 9, 2) - 0.3) * 6.5;
  } else if (biome === 'darkforest') {
    h += (fbm(x * 0.04 + 7, z * 0.04 - 2, 2) - 0.4) * 3.5;
  } else if (biome === 'farmland') {
    h += (fbm(x * 0.03 + 4, z * 0.03 - 3, 2) - 0.5) * 2.2;
  } else if (biome === 'duskwood') {
    h += (fbm(x * 0.04 + 6, z * 0.04 + 3, 2) - 0.45) * 4.8;
  }

  // Carve lakes.
  for (const lake of LAKES) {
    const d = Math.hypot(x - lake.x, z - lake.z) / lake.radius;
    if (d < 1.7) {
      const t = smoothstep(0.62, 1.6, d);
      h = lerp(-4.6, h, t);
    }
  }

  // Outer ocean falloff.
  const r = Math.hypot(x, z);
  if (r > WORLD_HALF - 26) {
    const t = smoothstep(WORLD_HALF - 26, WORLD_HALF + 6, r);
    h = lerp(h, -8, t);
  }
  return h;
}

/** Flattened building pads for every hub. */
export const HUB_PADS = ZONE_IDS.map((id) => {
  const zone = ZONES[id];
  const raw = rawHeight(zone.center.x, zone.center.z);
  const r = id === 'crossroads' ? 38 : 26;
  const h = id === 'crossroads' ? Math.max(3.2, Math.min(4.6, raw)) : Math.max(2.8, Math.min(7, raw));
  return { zoneId: id, x: zone.center.x, z: zone.center.z, r, h };
});

export function heightAt(x, z) {
  let h = rawHeight(x, z);
  for (const pad of HUB_PADS) {
    const d = Math.hypot(x - pad.x, z - pad.z);
    const outer = pad.r * 1.4;
    if (d < outer) {
      const t = smoothstep(pad.r * 0.72, outer, d);
      h = lerp(pad.h, h, t);
    }
  }
  return h;
}

export function hubPosition(zoneId) {
  const pad = HUB_PADS.find((p) => p.zoneId === zoneId);
  return { x: pad.x, y: pad.h, z: pad.z };
}

// ---------------------------------------------------------------------------
// Node placements
// ---------------------------------------------------------------------------

const nodeRng = mulberry32(0x5eedc0de);
const usedSpots = [];

function spotIsFree(x, z, spacing) {
  for (const s of usedSpots) {
    if (Math.hypot(x - s.x, z - s.z) < spacing) return false;
  }
  return true;
}

function inLake(x, z, extra = 2) {
  for (const lake of LAKES) {
    if (Math.hypot(x - lake.x, z - lake.z) < lake.radius * 1.55 + extra) return true;
  }
  return false;
}

function tooCloseToHub(x, z, extra = 0) {
  for (const pad of HUB_PADS) {
    if (Math.hypot(x - pad.x, z - pad.z) < pad.r + extra) return true;
  }
  return false;
}

export const NODES = [];
let nodeSeq = 0;

for (const spec of NODE_PLACEMENTS) {
  const zone = ZONES[spec.zone];
  const typeDef = NODE_TYPES[spec.type];
  const minDist = spec.min ?? (spec.zone === 'crossroads' ? 45 : 30);
  const maxDist = spec.max ?? zone.radius * 0.86;
  let placed = 0;
  let attempts = 0;
  while (placed < spec.count && attempts < 420) {
    attempts += 1;
    const angle = nodeRng() * Math.PI * 2;
    const dist = minDist + nodeRng() * Math.max(1, maxDist - minDist);
    const x = zone.center.x + Math.cos(angle) * dist;
    const z = zone.center.z + Math.sin(angle) * dist;
    if (Math.hypot(x, z) > WORLD_HALF - 18) continue;
    if (spec.zone !== 'crossroads' && zoneAt(x, z) !== spec.zone) continue;
    if (inLake(x, z)) continue;
    if (tooCloseToHub(x, z, 4)) continue;
    if (heightAt(x, z) < 1.1) continue;
    if (!spotIsFree(x, z, 3.7)) continue;

    const node = {
      id: `n_${nodeSeq++}`,
      type: spec.type,
      kind: typeDef.kind,
      zoneId: spec.zone,
      x,
      z,
      y: heightAt(x, z),
      rot: nodeRng() * Math.PI * 2,
      scale: 0.85 + nodeRng() * 0.35,
    };
    usedSpots.push({ x, z, kind: 'node' });
    NODES.push(node);
    placed += 1;
  }
}

// Fishing spots inside every lake.
export const FISH_SPOTS = [];
let fishSeq = 0;
for (const lake of LAKES) {
  const count = 6;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + (lakeFishAngle(lake.id) || 0);
    // Fish from the shoreline: spots sit in the shallows at the lake rim.
    const dist = lake.radius * (1.08 + (i % 2) * 0.06);
    const x = lake.x + Math.cos(angle) * dist;
    const z = lake.z + Math.sin(angle) * dist;
    const node = {
      id: `f_${fishSeq++}`,
      type: lake.fishNode,
      kind: 'fish',
      zoneId: lake.zoneId,
      x,
      z,
      y: 0.05,
      rot: angle,
      scale: 1,
      lakeId: lake.id,
    };
    NODES.push(node);
    FISH_SPOTS.push(node);
  }
}
function lakeFishAngle(id) {
  // deterministic pseudo-angle per lake id
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) % 360;
  return (h / 360) * Math.PI * 2;
}

export const NODE_BY_ID = Object.fromEntries(NODES.map((n) => [n.id, n]));

// ---------------------------------------------------------------------------
// NPCs & stations
// ---------------------------------------------------------------------------

export const NPCS = [];
export const STATIONS = [];

for (const zoneId of ZONE_IDS) {
  const zone = ZONES[zoneId];
  const scale = zone.hubScale || 1;
  const names = NPC_DEFS[zoneId];
  for (const role of ['quest', 'vendor', 'banker', 'flight', 'board']) {
    const off = HUB_OFFSETS[role];
    const x = zone.center.x + off.x * scale;
    const z = zone.center.z + off.z * scale;
    NPCS.push({
      id: `npc_${zoneId}_${role}`,
      name: names[role],
      role,
      zoneId,
      x,
      z,
      y: heightAt(x, z),
      facing: Math.atan2(zone.center.x - x, zone.center.z - z),
    });
  }
  for (const kind of ['furnace', 'anvil', 'fire']) {
    const off = HUB_OFFSETS[kind];
    const x = zone.center.x + off.x * scale;
    const z = zone.center.z + off.z * scale;
    STATIONS.push({
      id: `station_${zoneId}_${kind}`,
      kind,
      label: kind === 'furnace' ? 'Furnace' : kind === 'anvil' ? 'Anvil' : 'Cooking Fire',
      zoneId,
      x,
      z,
      y: heightAt(x, z),
      facing: Math.atan2(zone.center.x - x, zone.center.z - z),
    });
  }
}

export const NPC_BY_ID = Object.fromEntries(NPCS.map((n) => [n.id, n]));
export const STATION_BY_ID = Object.fromEntries(STATIONS.map((s) => [s.id, s]));

// ---------------------------------------------------------------------------
// Monster spawns
// ---------------------------------------------------------------------------

export const MOB_SPAWNS = [];
const mobRng = mulberry32(0xb00c0de);
let mobSeq = 0;

function mobSpotValid(x, z, zoneId) {
  if (Math.hypot(x, z) > WORLD_HALF - 20) return false;
  if (zoneAt(x, z) !== zoneId) return false;
  if (inLake(x, z, 0)) return false;
  if (tooCloseToHub(x, z, 4)) return false;
  if (heightAt(x, z) < 0.9) return false;
  for (const m of MOB_SPAWNS) {
    if (Math.hypot(x - m.x, z - m.z) < 6.2) return false;
  }
  return true;
}

for (const zoneId of Object.keys(ZONE_MOB_TYPES)) {
  const zone = ZONES[zoneId];
  const cfg = ZONE_MOB_TYPES[zoneId];
  for (const type of cfg.regular) {
    const def = MOB_TYPES[type];
    let placed = 0;
    let attempts = 0;
    while (placed < SPAWNS_PER_TYPE && attempts < 500) {
      attempts += 1;
      const angle = mobRng() * Math.PI * 2;
      const minD = 30;
      const maxD = Math.max(minD + 4, zone.radius * 0.88);
      const dist = minD + mobRng() * (maxD - minD);
      const x = zone.center.x + Math.cos(angle) * dist;
      const z = zone.center.z + Math.sin(angle) * dist;
      if (!mobSpotValid(x, z, zoneId)) continue;
      MOB_SPAWNS.push({
        id: `m_${mobSeq++}`,
        type,
        zoneId,
        x,
        z,
        elite: false,
        level: def.level,
        rot: mobRng() * Math.PI * 2,
      });
      placed += 1;
    }
  }
  // Boss spawn
  let bAngle = cfg.bossAngle;
  let dist = cfg.bossDist;
  let bx = 0;
  let bz = 0;
  for (let i = 0; i < 140; i += 1) {
    bx = zone.center.x + Math.cos(bAngle) * dist;
    bz = zone.center.z + Math.sin(bAngle) * dist;
    if (mobSpotValid(bx, bz, zoneId)) break;
    bAngle += 0.35;
    if (i % 8 === 7) dist = Math.max(40, dist - 5);
  }
  MOB_SPAWNS.push({
    id: `m_${mobSeq++}`,
    type: cfg.boss,
    zoneId,
    x: bx,
    z: bz,
    elite: true,
    boss: true,
    level: MOB_TYPES[cfg.boss].level,
    rot: 0,
  });
}

export const MOB_SPAWN_BY_ID = Object.fromEntries(MOB_SPAWNS.map((m) => [m.id, m]));

/** Boss spawn coordinates by zone (handy for minimap markers). */
export const BOSS_SPAWNS = MOB_SPAWNS.filter((m) => m.boss);

export function hubForZone(zoneId) {
  const z = ZONES[zoneId] || ZONES.crossroads;
  return hubPosition(z.id);
}

/** Nearest zone hub to a world position. */
export function nearestHubZone(x, z) {
  let best = 'crossroads';
  let bestD = Infinity;
  for (const id of ZONE_IDS) {
    const pad = HUB_PADS.find((p) => p.zoneId === id);
    const d = Math.hypot(x - pad.x, z - pad.z);
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  return best;
}
