// Three.js world renderer: terrain, water, sky, world objects, player rig,
// camera controls, VFX and DOM nameplates/floating combat text.
//
// Driven externally: App calls `renderer.frame(state, dt)` every rAF after
// running the engine update. The renderer never mutates gameplay state except
// draining `state.fx`.

import * as THREE from 'three';
import { SCHOOL_COLORS, getMobDef } from '../game/engine.js';
import {
  HUB_PADS,
  LAKES,
  MOB_SPAWNS,
  MOB_SPAWN_BY_ID,
  NODES,
  NODE_BY_ID,
  NPCS,
  STATIONS,
  WORLD_HALF,
  heightAt,
  smoothstep,
  zoneAt,
} from '../game/world.js';
import { MOB_TYPES, NODE_TYPES, NPC_ROLE_META, ZONES } from '../game/worldData.js';
import {
  createBankChest,
  createCloudModel,
  createFlightRoost,
  createHouseModel,
  createMobModel,
  createNodeModel,
  createNpcModel,
  createPetModel,
  createPlayerModel,
  createStationModel,
  M,
} from './models.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerpAngle = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

const BIOME_PALETTE = {
  plains: [0x6fa04c, 0x7cae57, 0x5f9044],
  forest: [0x4f8f3a, 0x66a348, 0x3f7c35],
  redrock: [0xa8502f, 0xbb6238, 0x8a3f2a],
  darkforest: [0x2f5d46, 0x3a6e55, 0x274c3e],
  desert: [0xd8b46a, 0xc99a52, 0xe2c07c],
  snow: [0xe8f2ff, 0xd3e2f4, 0xbad0e6],
  farmland: [0xc9a34a, 0xb88f3e, 0xd8b45f],
  duskwood: [0x3b3a55, 0x46436a, 0x2f2e45],
};

const SHORE_COLOR = new THREE.Color(0xb8a47c);
const DEEP_COLOR = new THREE.Color(0x3e5a63);
const DIRT_COLOR = new THREE.Color(0x9b8a6a);
const SNOW_DIRT = new THREE.Color(0xbcc9d8);
const SNOW_CAP = new THREE.Color(0xffffff);
const FARM_DIRT = new THREE.Color(0xb39455);
const DUSK_DIRT = new THREE.Color(0x4c4658);

const V = new THREE.Vector3();
const C = new THREE.Color();

function terrainColorAt(x, z, h, out) {
  const zoneId = zoneAt(x, z);
  const zoneDef = ZONES[zoneId];
  const biome = zoneDef?.biome || 'plains';
  const pal = BIOME_PALETTE[biome] || BIOME_PALETTE.plains;
  const t = Math.sin(x * 0.27 + Math.sin(z * 0.19) * 2.1) * 0.5 + 0.5;
  out.setHex(pal[t < 0.34 ? 0 : t < 0.67 ? 1 : 2]);
  const v = 0.9 + 0.2 * (Math.sin(x * 0.9 + z * 1.7) * 0.5 + 0.5);
  out.multiplyScalar(v);
  if (h < 0.9) {
    const tShore = clamp((0.9 - h) / 1.4, 0, 1);
    out.lerp(SHORE_COLOR, tShore * 0.8);
    if (h < 0) out.lerp(DEEP_COLOR, clamp(-h / 2.5, 0, 1) * 0.85);
  }
  for (const pad of HUB_PADS) {
    const d = Math.hypot(x - pad.x, z - pad.z);
    if (d < pad.r * 0.78) {
      const blend = smoothstep(pad.r * 0.78, pad.r * 0.3, d);
      const dirt = pad.zoneId === 'icecrown' ? SNOW_DIRT : pad.zoneId === 'duskwood' ? DUSK_DIRT : pad.zoneId === 'westfall' ? FARM_DIRT : DIRT_COLOR;
      out.lerp(dirt, blend * 0.82);
    }
  }
  if (biome === 'snow' && h > 13) out.lerp(SNOW_CAP, 0.55);
  return out;
}

export class WorldRenderer {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.disposed = false;
    this.time = 0;
    this.width = container.clientWidth || window.innerWidth;
    this.height = container.clientHeight || window.innerHeight;

    // ---- Renderer / scene / camera ----------------------------------------
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.canvas = this.renderer.domElement;
    this.canvas.classList.add('game-canvas');
    container.appendChild(this.canvas);

    this.scene = new THREE.Scene();
    this.skyColor = new THREE.Color(ZONES.crossroads.sky);
    this.fogColor = new THREE.Color(ZONES.crossroads.fog);
    this.scene.background = this.skyColor;
    this.scene.fog = new THREE.Fog(this.fogColor, 70, 350);

    this.camera = new THREE.PerspectiveCamera(55, this.width / this.height, 0.1, 720);

    // Lights
    this.hemi = new THREE.HemisphereLight(0xcfe8ff, 0x4a4a35, 1.05);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.1);
    this.sun.position.set(60, 110, 45);
    this.scene.add(this.sun);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.22);
    this.scene.add(this.ambient);

    // Overlay layer for nameplates & floating text
    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'overlay-layer';
    container.appendChild(this.labelLayer);
    this.hurtOverlay = document.createElement('div');
    this.hurtOverlay.className = 'hurt-vignette';
    container.appendChild(this.hurtOverlay);

    // ---- Camera controls state --------------------------------------------
    this.yaw = 0;
    this.pitch = 0.57;
    this.dist = 17.5;
    this.camFocus = new THREE.Vector3(0, 6, 16);
    this.focusInit = false;
    this.shake = 0;
    this.hurtFlash = 0;
    this.rotateInput = { left: false, right: false };

    // ---- FX / animation state ---------------------------------------------
    this.pickables = [];
    this.nodeObjs = new Map();
    this.mobObjs = new Map();
    this.npcObjs = [];
    this.stationObjs = [];
    this.projectiles = [];
    this.particles = [];
    this.rings = [];
    this.pillars = [];
    this.floaters = [];
    this.petGroups = { pet: null, tempPet: null };
    this.playerGroup = null;
    this.playerCharKey = null;
    this.playerFacing = Math.PI;
    this.lastPX = null;
    this.lastPZ = null;
    this.walkPhase = 0;
    this.swingTimer = 0;
    this.hoverPos = null;
    this.hoverTimer = 0;
    this.pointerInfo = { x: 0, y: 0, down: false, moved: false, button: 0, startTime: 0, lastX: 0, lastY: 0, id: null, pointerType: 'mouse' };
    this.activePointers = new Map();
    this.pinchDist = 0;
    this.pinchMid = null;
    this.soundTimes = {};
    this.fishAnims = [];
    this.shrines = [];
    this.lampGlowMats = [];

    this.raycaster = new THREE.Raycaster();
    this.sharedSphere = new THREE.SphereGeometry(0.18, 8, 6);
    this.sharedParticle = new THREE.IcosahedronGeometry(0.13, 0);
    this.sharedRing = new THREE.RingGeometry(0.9, 1.0, 44);
    this.matCache = new Map();

    // ---- World -------------------------------------------------------------
    this.buildTerrain();
    this.buildWater();
    this.buildClouds();
    this.buildMarkers();
    this.buildWorldObjects();

    // ---- Events ------------------------------------------------------------
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
  }

  // =======================================================================
  // Material / geometry helpers for FX
  // =======================================================================

  fxMat(cssColor, opts = {}) {
    const key = `${cssColor}|${JSON.stringify(opts)}`;
    if (!this.matCache.has(key)) {
      this.matCache.set(
        key,
        new THREE.MeshBasicMaterial({
          color: cssColor,
          transparent: true,
          depthWrite: false,
          ...opts,
        }),
      );
    }
    return this.matCache.get(key);
  }

  schoolColor(school) {
    return SCHOOL_COLORS[school] || '#ffffff';
  }

  // =======================================================================
  // World construction
  // =======================================================================

  buildTerrain() {
    const size = WORLD_HALF * 2 + 60;
    const seg = 150;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = heightAt(x, z);
      pos.setY(i, h);
      terrainColorAt(x, z, h, c);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 1,
      metalness: 0,
    });
    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.name = 'terrain';
    this.scene.add(this.terrain);
  }

  buildWater() {
    const geo = new THREE.PlaneGeometry(WORLD_HALF * 2 + 180, WORLD_HALF * 2 + 180, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x2f7fb8,
      transparent: true,
      opacity: 0.8,
      roughness: 0.2,
      metalness: 0.15,
      depthWrite: false,
    });
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.y = 0.02;
    this.water.renderOrder = 1;
    this.scene.add(this.water);
  }

  buildClouds() {
    let s = 12345;
    const rng = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    this.clouds = [];
    for (let i = 0; i < 12; i += 1) {
      const cloud = createCloudModel(rng);
      const angle = rng() * Math.PI * 2;
      const dist = 90 + rng() * 190;
      cloud.position.set(Math.cos(angle) * dist, 58 + rng() * 26, Math.sin(angle) * dist);
      cloud.rotation.y = rng() * Math.PI;
      this.scene.add(cloud);
      this.clouds.push(cloud);
    }
  }

  buildMarkers() {
    const ringGeo = new THREE.RingGeometry(0.86, 1.08, 36);
    this.targetRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xff5a5a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.visible = false;
    this.targetRing.renderOrder = 2;
    this.scene.add(this.targetRing);

    this.destMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.64, 24),
      new THREE.MeshBasicMaterial({ color: 0x9ff3c0, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.destMarker.rotation.x = -Math.PI / 2;
    this.destMarker.visible = false;
    this.destMarker.renderOrder = 2;
    this.scene.add(this.destMarker);
  }

  tagPick(group, kind, id) {
    group.userData.pick = { kind, id };
    this.pickables.push(group);
    return group;
  }

  buildWorldObjects() {
    // --- Resource nodes & fishing spots
    for (const node of NODES) {
      const def = NODE_TYPES[node.type];
      const group = createNodeModel(node);
      const y = def.kind === 'fish' ? 0.03 : heightAt(node.x, node.z);
      group.position.set(node.x, y, node.z);
      group.rotation.y = node.rot || 0;
      this.tagPick(group, 'node', node.id);
      this.scene.add(group);
      const entry = { group, node, def, baseScale: node.scale || 1, phase: (node.x * 0.31 + node.z * 0.17) % 6.28 };
      this.nodeObjs.set(node.id, entry);
      if (def.kind === 'fish') this.fishAnims.push(entry);
    }

    // --- Monsters
    for (const spawn of MOB_SPAWNS) {
      const def = MOB_TYPES[spawn.type];
      const group = createMobModel(def);
      group.position.set(spawn.x, heightAt(spawn.x, spawn.z), spawn.z);
      group.rotation.y = spawn.rot || 0;
      this.tagPick(group, 'mob', spawn.id);
      this.scene.add(group);
      const plate = this.createMobPlate(def, spawn.id);
      const entry = {
        id: spawn.id,
        group,
        body: group.userData.body,
        aura: group.userData.aura || null,
        crown: group.userData.crown || null,
        spawn,
        def,
        baseScale: def.scale || 1,
        phase: (spawn.x * 0.13 + spawn.z * 0.29) % 6.28,
        facing: spawn.rot || 0,
        wasAlive: true,
        spawnT: 1,
        lunge: 0,
        plate,
        plateBar: plate.querySelector('.plate-bar i'),
      };
      this.mobObjs.set(spawn.id, entry);
    }

    // --- NPCs
    for (const npc of NPCS) {
      const group = createNpcModel(npc);
      group.position.set(npc.x, heightAt(npc.x, npc.z), npc.z);
      group.rotation.y = npc.facing || 0;
      this.tagPick(group, 'npc', npc.id);
      this.scene.add(group);
      const meta = NPC_ROLE_META[npc.role] || NPC_ROLE_META.quest;
      const plate = document.createElement('div');
      plate.className = 'plate plate-npc';
      plate.innerHTML = `<span class="plate-npc-inner"><span class="npc-role-icon">${meta.icon}</span><b>${npc.name}</b><em class="plate-marker"></em></span>`;
      plate.dataset.kind = 'npc';
      plate.dataset.id = npc.id;
      plate.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.callbacks.onInteract?.('npc', npc.id);
      });
      this.labelLayer.appendChild(plate);
      this.npcObjs.push({ npc, group, plate, marker: plate.querySelector('.plate-marker'), emblem: group.userData.emblem, phase: npc.x * 0.1 });
    }

    // --- Stations + hub decoration
    for (const station of STATIONS) {
      const group = createStationModel(station);
      group.position.set(station.x, heightAt(station.x, station.z), station.z);
      group.rotation.y = station.facing || 0;
      this.tagPick(group, 'station', station.id);
      this.scene.add(group);
      const icon = station.kind === 'furnace' ? '🔥' : station.kind === 'anvil' ? '⚒️' : '🍳';
      const plate = document.createElement('div');
      plate.className = 'plate plate-station';
      plate.innerHTML = `<span>${icon} ${station.label}</span>`;
      plate.dataset.kind = 'station';
      plate.dataset.id = station.id;
      plate.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.callbacks.onInteract?.('station', station.id);
      });
      this.labelLayer.appendChild(plate);
      this.stationObjs.push({
        station,
        group,
        body: group.userData.body,
        flames: group.userData.body?.userData?.flames || null,
        plate,
      });
    }

    // --- Hub decoration: houses, roost, bank chest
    for (const pad of HUB_PADS) {
      const zone = ZONES[pad.zoneId];
      const scale = pad.zoneId === 'crossroads' ? 1.25 : 1;
      const ringDist = pad.r * 0.86;
      const roofColors = {
        elwynn: 0x7a3f2e,
        westfall: 0x9a3f2e,
        durotar: 0x8a3a26,
        duskwood: 0x35304a,
        ashenvale: 0x2f4f5f,
        tanaris: 0x9a6a2e,
        icecrown: 0x4a5f7a,
        crossroads: 0x7a3f2e,
      };
      const wallColors = {
        elwynn: 0xd8c9a0,
        westfall: 0xd9c08a,
        durotar: 0xc9a07a,
        duskwood: 0x7a7488,
        ashenvale: 0x9fb0a8,
        tanaris: 0xd9c08a,
        icecrown: 0xc9d6e6,
        crossroads: 0xd8c9a0,
      };
      const angles = [0.72, 1.85, 3.35, 4.55, 5.6];
      angles.forEach((a, idx) => {
        if (idx === 4 && pad.zoneId !== 'crossroads') return;
        const house = createHouseModel(idx + 1, {
          size: (pad.zoneId === 'crossroads' ? 1.05 : 0.85) * (0.92 + ((idx * 37) % 13) / 60),
          roofColor: roofColors[pad.zoneId] || 0x7a3f2e,
          wallColor: wallColors[pad.zoneId] || 0xd8c9a0,
          tower: pad.zoneId === 'crossroads' && idx === 3,
        });
        const x = pad.x + Math.cos(a) * ringDist;
        const z = pad.z + Math.sin(a) * ringDist;
        house.position.set(x, heightAt(x, z), z);
        house.rotation.y = -a + Math.PI / 2;
        this.scene.add(house);
      });
      // Flight roost near the flight master (offset -8,5 scaled)
      const hs = zone.hubScale || 1;
      const fx0 = pad.x + -12.5 * hs;
      const fz0 = pad.z + 10 * hs;
      const roost = createFlightRoost();
      roost.position.set(fx0, heightAt(fx0, fz0), fz0);
      roost.rotation.y = 0.5;
      this.scene.add(roost);
      // Bank chest near banker
      const bx = pad.x + -11.2 * hs;
      const bz = pad.z + -7.6 * hs;
      const chest = createBankChest();
      chest.position.set(bx, heightAt(bx, bz), bz);
      chest.rotation.y = 0.3;
      this.scene.add(chest);
    }
    this.buildHubDecor();
  }

  buildHubDecor() {
    let s = 987654321;
    const rng = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const treeByZone = {
      crossroads: ['oak', 'maple', 'willow', 'oak'],
      elwynn: ['oak', 'oak', 'willow', 'oak'],
      westfall: ['oak', 'maple', 'willow', 'oak'],
      durotar: ['oak', 'willow', 'oak', 'willow'],
      duskwood: ['yew', 'maple', 'yew', 'magic'],
      ashenvale: ['maple', 'yew', 'maple', 'maple'],
      tanaris: ['yew', 'yew', 'magic', 'yew'],
      icecrown: ['frostbark', 'frostbark', 'magic', 'frostbark'],
    };
    const glowColor = { crossroads: '#ffd66b', elwynn: '#a7f3d0', westfall: '#ffe08a', durotar: '#fdba74', duskwood: '#c4b5fd', ashenvale: '#5eead4', tanaris: '#fde68a', icecrown: '#bae6fd' };

    for (const pad of HUB_PADS) {
      const zoneId = pad.zoneId;
      // Central rune shrine
      const shrine = createShrine(glowColor[zoneId] || '#ffd66b');
      const sx = pad.x - (zoneId === 'crossroads' ? 3.2 : 2.2);
      const sz = pad.z - (zoneId === 'crossroads' ? 2.6 : 1.8);
      shrine.position.set(sx, heightAt(sx, sz), sz);
      shrine.rotation.y = rng() * 6.28;
      shrine.userData.phase = rng() * 6.28;
      this.scene.add(shrine);
      this.shrines.push(shrine);

      // Lamp posts around the plaza
      for (let i = 0; i < 4; i += 1) {
        const a = Math.PI / 4 + (i / 4) * Math.PI * 2 + 0.25;
        const rr = pad.r * 0.62;
        const lx = pad.x + Math.cos(a) * rr;
        const lz = pad.z + Math.sin(a) * rr;
        const lamp = createLamp();
        lamp.position.set(lx, heightAt(lx, lz), lz);
        lamp.rotation.y = -a;
        this.scene.add(lamp);
      }

      // Crates & barrels near the plaza edge
      const propKinds = ['crate', 'barrel', 'crate', 'crate', 'barrel'];
      propKinds.forEach((kind, i) => {
        const a = (i / propKinds.length) * Math.PI * 2 + rng() * 0.7;
        const rr = pad.r * (0.55 + rng() * 0.18);
        const px = pad.x + Math.cos(a) * rr;
        const pz = pad.z + Math.sin(a) * rr;
        const prop = kind === 'crate' ? createCrate(rng) : createBarrel(rng);
        prop.position.set(px, heightAt(px, pz), pz);
        prop.rotation.y = rng() * Math.PI;
        this.scene.add(prop);
      });

      // Decorative trees on the grassy rim
      const types = treeByZone[zoneId] || treeByZone.crossroads;
      const count = zoneId === 'crossroads' ? 14 : 9;
      for (let i = 0; i < count; i += 1) {
        const a = (i / count) * Math.PI * 2 + rng() * 0.35;
        const rr = pad.r * (1.12 + rng() * 0.42);
        const tx = pad.x + Math.cos(a) * rr;
        const tz = pad.z + Math.sin(a) * rr;
        if (Math.hypot(tx, tz) > WORLD_HALF - 18) continue;
        let inLake = false;
        for (const lake of LAKES) {
          if (Math.hypot(tx - lake.x, tz - lake.z) < lake.radius * 1.6) inLake = true;
        }
        if (inLake || heightAt(tx, tz) < 0.8) continue;
        const key = types[Math.floor(rng() * types.length)];
        const tree = createNodeModel({ type: `tree_${key}`, scale: 0.85 + rng() * 0.55 });
        tree.position.set(tx, heightAt(tx, tz), tz);
        tree.rotation.y = rng() * 6.28;
        this.scene.add(tree);
      }
      // A few boulders
      for (let i = 0; i < 4; i += 1) {
        const a = rng() * Math.PI * 2;
        const rr = pad.r * (1.18 + rng() * 0.5);
        const bx = pad.x + Math.cos(a) * rr;
        const bz = pad.z + Math.sin(a) * rr;
        if (heightAt(bx, bz) < 0.8) continue;
        const rock = createBoulder(rng);
        rock.position.set(bx, heightAt(bx, bz), bz);
        this.scene.add(rock);
      }
    }
  }

  // =======================================================================
  // DOM plates
  // =======================================================================

  createMobPlate(def, mobId) {
    const el = document.createElement('div');
    el.className = `plate plate-mob${def.elite ? ' is-elite' : ''}`;
    el.innerHTML = `<span class="plate-name">${def.elite ? '<span class="plate-elite">☠</span>' : ''}${def.name} <em>Lv ${def.level}</em></span><div class="plate-bar"><i></i></div>`;
    el.style.display = 'none';
    el.dataset.kind = 'mob';
    el.dataset.id = mobId;
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onInteract?.('mob', mobId);
    });
    this.labelLayer.appendChild(el);
    return el;
  }

  createNodePlate(entry) {
    const el = document.createElement('div');
    el.className = 'plate plate-node';
    el.innerHTML = `<span>${entry.def.icon} ${entry.def.name}</span>`;
    el.style.display = 'none';
    el.dataset.kind = 'node';
    el.dataset.id = entry.node.id;
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onInteract?.('node', entry.node.id);
    });
    this.labelLayer.appendChild(el);
    entry.plate = el;
    return el;
  }

  // =======================================================================
  // Events
  // =======================================================================

  bindEvents() {
    const canvas = this.canvas;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this._onPointerDown = (e) => {
      canvas.focus?.();
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activePointers.size === 1) {
        this.pointerInfo = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          down: true,
          moved: false,
          button: e.button,
          startTime: performance.now(),
          pointerType: e.pointerType || 'mouse',
        };
      } else if (this.activePointers.size === 2) {
        const pts = [...this.activePointers.values()];
        this.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.pinchMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        if (this.pointerInfo) this.pointerInfo.moved = true;
      }
      if (e.button === 2 || e.button === 1) e.preventDefault();
    };

    this._onPointerMove = (e) => {
      this.hoverPos = { x: e.clientX, y: e.clientY };
      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (this.activePointers.size >= 2) {
        const pts = [...this.activePointers.values()];
        const nd = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        if (this.pinchDist > 4 && nd > 4) {
          this.dist = clamp(this.dist * (this.pinchDist / nd), 7, 36);
        }
        if (this.pinchMid) {
          const dx = mid.x - this.pinchMid.x;
          const dy = mid.y - this.pinchMid.y;
          this.yaw -= dx * 0.006;
          this.pitch = clamp(this.pitch + dy * 0.004, 0.18, 1.32);
        }
        this.pinchDist = nd;
        this.pinchMid = mid;
        return;
      }
      const pi = this.pointerInfo;
      if (!pi || !pi.down || pi.id !== e.pointerId) return;
      const dx = e.clientX - pi.lastX;
      const dy = e.clientY - pi.lastY;
      pi.lastX = e.clientX;
      pi.lastY = e.clientY;
      pi.x = e.clientX;
      pi.y = e.clientY;
      if (!pi.moved && Math.hypot(e.clientX - pi.startX, e.clientY - pi.startY) > 8) pi.moved = true;
      if (pi.moved) {
        this.yaw -= dx * 0.0062;
        this.pitch = clamp(this.pitch + dy * 0.0042, 0.18, 1.32);
      }
    };

    this._onPointerUp = (e) => {
      const wasPrimary = this.pointerInfo && this.pointerInfo.id === e.pointerId;
      this.activePointers.delete(e.pointerId);
      if (wasPrimary) {
        const pi = this.pointerInfo;
        pi.down = false;
        const elapsed = performance.now() - pi.startTime;
        if (!pi.moved && elapsed < 700 && pi.button === 0) {
          this.handleClick(e.clientX, e.clientY, e.pointerType || pi.pointerType || 'mouse');
        }
        if (this.activePointers.size === 0) {
          this.pointerInfo = { x: 0, y: 0, startX: 0, startY: 0, down: false, moved: false, button: 0, startTime: 0, lastX: 0, lastY: 0, id: null, pointerType: 'mouse' };
          this.pinchMid = null;
          this.pinchDist = 0;
        }
      }
    };

    this._onWheel = (e) => {
      e.preventDefault();
      this.dist = clamp(this.dist * (1 + e.deltaY * 0.0011), 7, 36);
    };

    canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    canvas.addEventListener('wheel', this._onWheel, { passive: false });
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  getYaw() {
    return this.yaw;
  }

  ndcFromClient(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * 2 - 1,
      y: -((clientY - rect.top) / rect.height) * 2 + 1,
    };
  }

  /**
   * Forgiving interaction pick: try an exact mesh raycast first, then fall back
   * to a generous screen-space proximity check so clicking near a tree, ore
   * vein, monster or NPC still counts. `pad` adds extra pixels for touch.
   */
  pickAt(clientX, clientY, opts = {}) {
    const ndc = this.ndcFromClient(clientX, clientY);
    this.raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, true);
    for (const hit of hits) {
      if (hit.distance > 95) break;
      let o = hit.object;
      while (o) {
        if (o.userData?.pick) return { pick: o.userData.pick, distance: hit.distance, exact: true };
        o = o.parent;
      }
    }
    return this.pickNearScreen(clientX, clientY, opts.pad || 0);
  }

  /** Screen-space proximity picking using each object's projected radius. */
  pickNearScreen(clientX, clientY, pad = 0) {
    const state = this._state;
    if (!state) return null;
    const cam = this.camera.position;
    const focal = (this.height || 900) / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    let best = null;
    const consider = (kind, id, wx, wy, wz, worldRadius, priority = 0, maxDist = 72) => {
      const dx = wx - cam.x;
      const dy = wy - cam.y;
      const dz = wz - cam.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > maxDist || dist < 0.4) return;
      const sp = this.projectPoint(wx, wy, wz);
      if (!sp) return;
      const screenRadius = Math.max(12, (worldRadius * focal) / dist);
      const clickDist = Math.hypot(sp.x - clientX, sp.y - clientY);
      const reach = screenRadius + 9 + pad;
      if (clickDist > reach) return;
      let score = clickDist / reach - priority + Math.min(0.25, dist / 400);
      if (!best || score < best.score) {
        best = { pick: { kind, id }, distance: dist, screenRadius, screenDist: clickDist, score };
      }
    };
    // Monsters (only living, visible ones)
    for (const [id, entry] of this.mobObjs) {
      const mob = state.world.mobs[id];
      if (!mob || !mob.alive || !entry.group.visible) continue;
      const p = entry.group.position;
      const sc = entry.baseScale || 1;
      consider('mob', id, p.x, p.y + 0.95 * sc, p.z, 1.25 * sc + (entry.def.elite ? 0.25 : 0), 0.18, 72);
    }
    // NPCs
    for (const entry of this.npcObjs) {
      const p = entry.group.position;
      const isBoard = entry.npc.role === 'board';
      consider('npc', entry.npc.id, p.x, p.y + 1.2, p.z, isBoard ? 1.6 : 1.05, 0.16, 60);
    }
    // Stations
    for (const entry of this.stationObjs) {
      const p = entry.group.position;
      consider('station', entry.station.id, p.x, p.y + 0.85, p.z, 1.35, 0.12, 50);
    }
    // Resource nodes & fishing spots
    for (const [id, entry] of this.nodeObjs) {
      const def = entry.def;
      const ns = state.world.nodes[id];
      if (def.charges > 0 && ns && ns.charges <= 0) continue;
      const p = entry.group.position;
      const sc = entry.baseScale || 1;
      let yOff = 0.75 * sc;
      let rad = 1.0 * sc;
      if (def.kind === 'tree') {
        yOff = 2.1 * sc;
        rad = 1.7 * sc;
      } else if (def.kind === 'fish') {
        yOff = 0.06;
        rad = 1.15;
      } else if (def.kind === 'herb') {
        yOff = 0.5 * sc;
        rad = 0.78;
      } else if (def.kind === 'dig') {
        yOff = 0.45 * sc;
        rad = 1.05;
      } else if (def.kind === 'chest') {
        yOff = 0.65 * sc;
        rad = 1.0 * sc;
      }
      consider('node', id, p.x, p.y + yOff, p.z, rad, 0, 70);
    }
    return best;
  }

  handleClick(clientX, clientY, pointerType = 'mouse') {
    const pad = pointerType === 'touch' || pointerType === 'pen' ? 14 : 0;
    const hit = this.pickAt(clientX, clientY, { pad });
    if (hit) {
      this.callbacks.onInteract?.(hit.pick.kind, hit.pick.id);
      return;
    }
    const ndc = this.ndcFromClient(clientX, clientY);
    this.raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), this.camera);
    const terrainHits = this.raycaster.intersectObject(this.terrain, false);
    if (terrainHits.length > 0) {
      const p = terrainHits[0].point;
      this.callbacks.onGroundClick?.(p.x, p.z);
      this.callbacks.onSound?.('click');
    }
  }

  // =======================================================================
  // Entity positions
  // =======================================================================

  mobScale(mobId) {
    const sp = MOB_SPAWN_BY_ID[mobId];
    return sp ? MOB_TYPES[sp.type]?.scale || 1 : 1;
  }

  entityPos(state, kind, id) {
    if (kind === 'player') {
      const p = state.position;
      return { x: p.x, y: heightAt(p.x, p.z) + 1.35, z: p.z };
    }
    if (kind === 'mob') {
      const m = state.world.mobs[id];
      if (!m) return null;
      return { x: m.x, y: heightAt(m.x, m.z) + 0.85 + this.mobScale(id) * 0.55, z: m.z };
    }
    if (kind === 'node') {
      const n = NODE_BY_ID[id];
      if (!n) return null;
      return { x: n.x, y: (n.kind === 'fish' ? 0 : heightAt(n.x, n.z)) + 1.0, z: n.z };
    }
    if (kind === 'pet' || kind === 'tempPet') {
      const pg = this.petGroups[kind];
      if (pg?.group) {
        return { x: pg.group.position.x, y: pg.group.position.y + 0.9, z: pg.group.position.z };
      }
      const p = state.position;
      return { x: p.x, y: heightAt(p.x, p.z) + 1.0, z: p.z };
    }
    if (kind === 'npc') {
      const entry = this.npcObjs.find((e) => e.npc.id === id);
      if (!entry) return null;
      const n = entry.npc;
      return { x: n.x, y: heightAt(n.x, n.z) + (n.role === 'board' ? 1.7 : 1.45), z: n.z };
    }
    if (kind === 'station') {
      const entry = this.stationObjs.find((e) => e.station.id === id);
      if (!entry) return null;
      const st = entry.station;
      return { x: st.x, y: heightAt(st.x, st.z) + 0.9, z: st.z };
    }
    return null;
  }

  /** World point that is guaranteed to sit on the visible body of a pickable. */
  pickPoint(kind, id) {
    if (kind === 'mob') {
      const e = this.mobObjs.get(id);
      if (!e || !e.group.visible) return null;
      const p = e.group.position;
      return { x: p.x, y: p.y + 0.82 * e.baseScale, z: p.z };
    }
    if (kind === 'node') {
      const e = this.nodeObjs.get(id);
      if (!e || !e.group.visible) return null;
      const p = e.group.position;
      const baseH = e.def.kind === 'tree' ? 1.9 : e.def.kind === 'ore' ? 0.8 : e.def.kind === 'herb' ? 0.6 : e.def.kind === 'dig' ? 0.5 : e.def.kind === 'chest' ? 0.7 : 0.14;
      return { x: p.x, y: p.y + baseH * (e.baseScale || 1), z: p.z };
    }
    if (kind === 'npc') {
      const e = this.npcObjs.find((n) => n.npc.id === id);
      if (!e) return null;
      const p = e.group.position;
      return { x: p.x, y: p.y + 1.25, z: p.z };
    }
    if (kind === 'station') {
      const e = this.stationObjs.find((n) => n.station.id === id);
      if (!e) return null;
      const p = e.group.position;
      return { x: p.x, y: p.y + 0.75, z: p.z };
    }
    return null;
  }

  floatPos(state, kind, id) {
    if (kind === 'player') {
      const p = state.position;
      return { x: p.x, y: heightAt(p.x, p.z) + 2.75, z: p.z };
    }
    if (kind === 'mob') {
      const m = state.world.mobs[id];
      if (!m) return null;
      const sc = this.mobScale(id);
      return { x: m.x, y: heightAt(m.x, m.z) + 1.75 + sc * 0.85, z: m.z };
    }
    if (kind === 'node') {
      const n = NODE_BY_ID[id];
      if (!n) return null;
      return { x: n.x, y: heightAt(n.x, n.z) + 2.2, z: n.z };
    }
    const p = this.entityPos(state, kind, id);
    return p ? { x: p.x, y: p.y + 0.9, z: p.z } : null;
  }

  // =======================================================================
  // FX
  // =======================================================================

  sound(kind, minGap = 70) {
    const now = performance.now();
    if (now - (this.soundTimes[kind] || 0) < minGap) return;
    this.soundTimes[kind] = now;
    this.callbacks.onSound?.(kind);
  }

  handleFx(state, events) {
    for (const e of events) {
      switch (e.type) {
        case 'float':
          this.spawnFloat(state, e);
          break;
        case 'projectile':
          this.spawnProjectile(state, e);
          break;
        case 'impact': {
          const p = this.entityPos(state, e.targetKind, e.targetId);
          if (p) {
            this.spawnBurst(p.x, p.y, p.z, this.schoolColor(e.school), 7, { speed: 4, life: 0.38, up: 1.2 });
          }
          this.sound('hit', 55);
          break;
        }
        case 'swing': {
          this.swingTimer = 0.28;
          const p = this.entityPos(state, e.targetKind, e.targetId);
          if (p) this.spawnBurst(p.x, p.y, p.z, '#f8fafc', 5, { speed: 3, life: 0.25, up: 0.8 });
          this.sound('swing', 70);
          break;
        }
        case 'ring':
          this.spawnRingAt(e.x, e.z, e.radius || 3, this.schoolColor(e.school), 0.65);
          break;
        case 'heal': {
          const p = this.entityPos(state, e.targetKind, e.targetId);
          if (p) {
            this.spawnBurst(p.x, p.y + 0.3, p.z, this.schoolColor(e.school || 'nature'), 8, {
              speed: 1.4,
              life: 0.75,
              up: 2.2,
              gravity: -3,
            });
          }
          this.sound('heal', 140);
          break;
        }
        case 'buff': {
          const p = this.entityPos(state, e.targetKind, e.targetId);
          if (p) this.spawnRingAt(p.x, p.z, 2.2, this.schoolColor(e.school), 0.5);
          break;
        }
        case 'levelup': {
          const p = this.entityPos(state, 'player');
          if (p) {
            this.spawnPillar(p.x, p.z, '#ffd166');
            this.spawnRingAt(p.x, p.z, 5, '#ffd166', 1.1);
            this.spawnBurst(p.x, p.y + 1, p.z, '#ffd166', 22, { speed: 3.5, life: 1.1, up: 4, gravity: -2 });
          }
          this.sound('levelup', 250);
          break;
        }
        case 'skillup': {
          const p = this.entityPos(state, 'player');
          if (p) this.spawnRingAt(p.x, p.z, 3, '#c084fc', 0.75);
          this.sound('skillup', 200);
          break;
        }
        case 'nodeHit': {
          const n = NODE_BY_ID[e.nodeId];
          if (n) {
            const y = (n.kind === 'fish' ? 0.2 : heightAt(n.x, n.z)) + 1.0;
            this.spawnBurst(n.x, y, n.z, e.color || '#ffffff', 8, { speed: 3, life: 0.55, up: 2 });
          }
          this.sound('gather', 90);
          break;
        }
        case 'death': {
          if (e.targetKind === 'mob') {
            const p = this.entityPos(state, 'mob', e.targetId);
            const col = typeof e.color === 'number' ? `#${e.color.toString(16).padStart(6, '0')}` : '#ffffff';
            const dx = p?.x ?? e.x ?? 0;
            const dz = p?.z ?? e.z ?? 0;
            const dy = heightAt(dx, dz) + 1.0;
            this.spawnBurst(dx, dy, dz, col, 20, { speed: 5, life: 0.85, up: 3.5 });
            this.spawnRingAt(dx, dz, 2.6, '#ffffff', 0.55);
            this.sound('death', 120);
          } else {
            const p = this.entityPos(state, 'player');
            const dx = e.x ?? state.position.x;
            const dz = e.z ?? state.position.z;
            this.spawnBurst(dx, heightAt(dx, dz) + 1.2, dz, '#f87171', 22, { speed: 4, life: 0.9, up: 3 });
            this.spawnRingAt(dx, dz, 3.4, '#ef4444', 0.8);
            void p;
            this.sound('playerDeath', 300);
          }
          break;
        }
        case 'respawn': {
          this.spawnRingAt(e.x, e.z, 2.6, '#fde68a', 0.7);
          this.spawnBurst(e.x, heightAt(e.x, e.z) + 0.8, e.z, '#fde68a', 10, { speed: 1.6, life: 0.7, up: 2 });
          break;
        }
        case 'crit':
          this.shake = Math.max(this.shake, 0.2);
          break;
        case 'hurt':
          this.hurtFlash = 0.6;
          this.shake = Math.max(this.shake, 0.13);
          this.sound('hurt', 110);
          break;
        case 'mobAttack': {
          const entry = this.mobObjs.get(e.mobId);
          if (entry) entry.lunge = 0.25;
          break;
        }
        default:
          break;
      }
    }
  }

  spawnFloat(state, e) {
    const base = this.floatPos(state, e.targetKind, e.targetId) || this.floatPos(state, 'player');
    if (!base) return;
    const el = document.createElement('div');
    el.className = `float-text ${e.size || 'normal'}`;
    el.textContent = e.text;
    el.style.color = e.color || '#ffffff';
    this.labelLayer.appendChild(el);
    const follow = e.targetKind === 'player' || e.targetKind === 'mob' ? { kind: e.targetKind, id: e.targetId } : null;
    this.floaters.push({
      el,
      follow,
      fixed: { x: base.x, y: base.y, z: base.z },
      ox: (Math.random() - 0.5) * 1.1,
      oz: (Math.random() - 0.5) * 0.6,
      life: 0,
      maxLife: e.size === 'crit' ? 1.25 : e.size === 'small' ? 0.9 : 1.05,
    });
    if (this.floaters.length > 70) {
      const old = this.floaters.shift();
      old.el.remove();
    }
  }

  spawnProjectile(state, e) {
    const to = this.entityPos(state, e.toKind || 'mob', e.toId);
    if (!to) return;
    let from;
    if (e.from === 'pet' || e.from === 'tempPet') {
      const pg = this.petGroups[e.from];
      if (pg?.group) {
        from = { x: pg.group.position.x, y: pg.group.position.y + 1.0, z: pg.group.position.z };
      }
    }
    if (e.from === 'mob' && e.fromId) {
      const mp = this.entityPos(state, 'mob', e.fromId);
      if (mp) from = { x: mp.x, y: mp.y + 0.3, z: mp.z };
    }
    if (!from) {
      const p = state.position;
      const f = state.facing;
      from = { x: p.x + Math.sin(f) * 0.6, y: heightAt(p.x, p.z) + 1.75, z: p.z + Math.cos(f) * 0.6 };
    }
    const color = this.schoolColor(e.school);
    const mesh = new THREE.Mesh(this.sharedSphere, this.fxMat(color, { opacity: 0.95 }));
    mesh.scale.setScalar(1.35);
    mesh.position.set(from.x, from.y, from.z);
    this.scene.add(mesh);
    const dist = Math.hypot(to.x - from.x, to.z - from.z);
    this.projectiles.push({
      mesh,
      from: new THREE.Vector3(from.x, from.y, from.z),
      to: new THREE.Vector3(to.x, to.y, to.z),
      t: 0,
      dur: clamp(dist / 62, 0.08, 0.2),
      color,
    });
    this.sound('cast', 90);
  }

  spawnBurst(x, y, z, color, count = 8, opts = {}) {
    const speed = opts.speed ?? 3.5;
    const life = opts.life ?? 0.45;
    const up = opts.up ?? 1.5;
    const gravity = opts.gravity ?? -13;
    const mat = this.fxMat(color, { opacity: 0.95 });
    for (let i = 0; i < count; i += 1) {
      if (this.particles.length > 230) {
        const old = this.particles.shift();
        this.scene.remove(old.mesh);
      }
      const mesh = new THREE.Mesh(this.sharedParticle, mat);
      const s = 0.5 + Math.random() * 0.9;
      mesh.scale.setScalar(s);
      mesh.position.set(x + (Math.random() - 0.5) * 0.4, y + (Math.random() - 0.5) * 0.4, z + (Math.random() - 0.5) * 0.4);
      this.scene.add(mesh);
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * speed;
      this.particles.push({
        mesh,
        vx: Math.cos(a) * r,
        vy: up * (0.4 + Math.random() * 0.8),
        vz: Math.sin(a) * r,
        gravity,
        life: 0,
        maxLife: life * (0.7 + Math.random() * 0.5),
        spin: (Math.random() - 0.5) * 9,
      });
    }
  }

  spawnRingAt(x, z, radius, color, life = 0.6) {
    if (this.rings.length > 24) {
      const old = this.rings.shift();
      this.scene.remove(old.mesh);
    }
    const mesh = new THREE.Mesh(
      this.sharedRing,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    const y = heightAt(x, z) + 0.12;
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(radius * 0.25);
    mesh.renderOrder = 3;
    this.scene.add(mesh);
    this.rings.push({ mesh, radius, life: 0, maxLife: life });
  }

  spawnPillar(x, z, color) {
    const geo = new THREE.CylinderGeometry(0.75, 1.1, 7.5, 12, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    const y = heightAt(x, z) + 3.75;
    mesh.position.set(x, y, z);
    mesh.renderOrder = 3;
    this.scene.add(mesh);
    this.pillars.push({ mesh, mat, life: 0, maxLife: 1.2, geo });
  }

  // =======================================================================
  // Main frame
  // =======================================================================

  frame(state, dtRaw) {
    if (this.disposed) return;
    const dt = clamp(dtRaw || 0, 0, 0.1);
    this.time += dt;
    const now = this.time;
    this._state = state;

    // 1. Drain engine FX
    if (state.fx && state.fx.length) {
      const events = state.fx;
      state.fx = [];
      this.handleFx(state, events);
    }

    const dtClamped = dt > 0.0001 ? dt : 0.016;
    const playerDef = state.position;

    // 2. Camera focus + rotation input
    if (this.rotateInput.left) this.yaw += dt * 1.8;
    if (this.rotateInput.right) this.yaw -= dt * 1.8;
    const focusY = heightAt(playerDef.x, playerDef.z) + 1.8;
    if (!this.focusInit) {
      this.camFocus.set(playerDef.x, focusY, playerDef.z);
      this.focusInit = true;
    } else {
      const d = Math.hypot(playerDef.x - this.camFocus.x, playerDef.z - this.camFocus.z);
      if (d > 26) this.camFocus.set(playerDef.x, focusY, playerDef.z);
      else this.camFocus.lerp(V.set(playerDef.x, focusY, playerDef.z), 1 - Math.exp(-dtClamped * 9));
    }
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    let camX = this.camFocus.x + Math.sin(this.yaw) * cp * this.dist;
    let camZ = this.camFocus.z + Math.cos(this.yaw) * cp * this.dist;
    let camY = this.camFocus.y + sp * this.dist;
    const groundCam = heightAt(camX, camZ) + 1.4;
    if (camY < groundCam) camY = groundCam;
    if (this.shake > 0) {
      camX += (Math.random() - 0.5) * this.shake;
      camY += (Math.random() - 0.5) * this.shake;
      camZ += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dtClamped * 1.3);
    }
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(this.camFocus);

    // 3. Sky / fog lerp by zone
    const zoneId = zoneAt(playerDef.x, playerDef.z);
    const zoneDef = ZONES[zoneId] || ZONES.crossroads;
    const skyK = Math.min(1, dtClamped * 1.3);
    this.skyColor.lerp(C.set(zoneDef.sky), skyK);
    this.fogColor.lerp(C.set(zoneDef.fog), skyK);
    this.scene.background = this.skyColor;
    this.scene.fog.color.copy(this.fogColor);
    this.sun.position.set(this.camFocus.x + 60, 110, this.camFocus.z + 45);
    this.sun.target.position.set(this.camFocus.x, 0, this.camFocus.z);
    this.sun.target.updateMatrixWorld();
    this.water.position.x = 0;

    // 4. Clouds drift
    for (const cloud of this.clouds) {
      cloud.position.x += dtClamped * 1.2;
      if (cloud.position.x > WORLD_HALF + 70) cloud.position.x = -WORLD_HALF - 70;
    }

    // 5. Player
    this.updatePlayer(state, dtClamped, now);

    // 6. Pets
    this.updatePets(state, dtClamped, now);

    // 7. Mobs
    this.updateMobs(state, dtClamped, now);

    // 8. Nodes, fish ripples, stations
    this.updateNodes(state, dtClamped, now);

    for (const shrine of this.shrines) {
      const crystal = shrine.userData.crystal;
      if (crystal) {
        crystal.rotation.y = now * 0.8;
        crystal.position.y = 2.95 + Math.sin(now * 1.7 + shrine.userData.phase) * 0.13;
      }
      if (shrine.userData.ring) shrine.userData.ring.rotation.z = now * 0.45;
    }

    // 9. FX simulations
    this.updateFx(dtClamped, now);

    // 10. Target marker & destination marker
    this.updateMarkers(state, dtClamped, now);

    // 11. Hurt overlay
    if (this.hurtFlash > 0) {
      this.hurtFlash = Math.max(0, this.hurtFlash - dtClamped * 1.7);
      this.hurtOverlay.style.opacity = String(this.hurtFlash);
    } else if (this.hurtOverlay.style.opacity !== '0') {
      this.hurtOverlay.style.opacity = '0';
    }

    // 12. Nameplates
    this.updatePlates(state, now);

    // 13. Hover cursor (throttled)
    this.hoverTimer -= dtClamped;
    if (this.hoverTimer <= 0 && this.hoverPos && !this.pointerInfo.down && !this.pointerInfo.moved) {
      this.hoverTimer = 0.14;
      const hit = this.pickAt(this.hoverPos.x, this.hoverPos.y);
      const cursor = hit ? 'pointer' : 'default';
      if (this.canvas.style.cursor !== cursor) this.canvas.style.cursor = cursor;
    }

    this.renderer.render(this.scene, this.camera);
  }

  // =======================================================================
  // Player
  // =======================================================================

  ensurePlayer(state) {
    const key = `${state.race}|${state.className}`;
    if (this.playerGroup && this.playerCharKey === key) return;
    if (this.playerGroup) this.scene.remove(this.playerGroup);
    const model = createPlayerModel(state.race, state.className);
    this.scene.add(model);
    this.playerGroup = model;
    this.playerCharKey = key;
    this.lastPX = null;
    this.lastPZ = null;
  }

  updatePlayer(state, dt, now) {
    this.ensurePlayer(state);
    const group = this.playerGroup;
    const p = state.position;
    const y = heightAt(p.x, p.z);
    group.position.set(p.x, y, p.z);

    const ud = group.userData;
    const rig = ud.rig;
    const mount = ud.mount;

    // Movement detection
    let speed = 0;
    if (this.lastPX != null) {
      const d = Math.hypot(p.x - this.lastPX, p.z - this.lastPZ);
      speed = d / dt;
      if (speed > 60) speed = 0; // teleport
    }
    this.lastPX = p.x;
    this.lastPZ = p.z;
    const moving = speed > 0.6;
    const moveAmp = clamp(speed / 8.5, 0, 1.35);

    this.playerFacing = lerpAngle(this.playerFacing, state.facing, 1 - Math.exp(-dt * 13));
    group.rotation.y = this.playerFacing;

    if (moving) this.walkPhase += dt * (state.mounted ? 12 : 9.5) * Math.min(1.35, moveAmp + 0.25);

    // Limb animation
    const swingAmp = moving ? moveAmp : 0;
    let legL = Math.sin(this.walkPhase) * 0.78 * swingAmp;
    let legR = -Math.sin(this.walkPhase) * 0.78 * swingAmp;
    let armL = -Math.sin(this.walkPhase) * 0.55 * swingAmp;
    let armR = Math.sin(this.walkPhase) * 0.55 * swingAmp;

    // Attack swing
    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
      const t = 1 - this.swingTimer / 0.28;
      armR = -1.5 - Math.sin(t * Math.PI) * 1.7;
      armL = 0.2;
    } else if (!moving && state.action?.kind === 'gather') {
      const sw = Math.sin(now * 7.5);
      armR = -1.05 + sw * 0.95;
      armL = -0.25 - sw * 0.25;
      rig.rotation.x = 0.09;
    } else if (!moving && state.action?.kind) {
      armR = -0.4 + Math.sin(now * 4) * 0.15;
    }

    if (state.dead) {
      rig.rotation.z += (1.45 - rig.rotation.z) * (1 - Math.exp(-dt * 8));
      rig.position.y += (0.35 - rig.position.y) * (1 - Math.exp(-dt * 8));
      legL = 0;
      legR = 0;
      armL = 0.3;
      armR = 0.3;
    } else if (state.action?.kind !== 'gather') {
      rig.rotation.z *= Math.max(0, 1 - dt * 8);
      rig.rotation.x *= Math.max(0, 1 - dt * 8);
    }

    const mounted = state.mounted && !state.dead;
    mount.visible = mounted;
    const rigTargetY = mounted ? 1.12 : 0;
    rig.position.y += (rigTargetY - rig.position.y) * (1 - Math.exp(-dt * 9));

    if (mounted) {
      legL = -0.7;
      legR = -0.7;
      armL = -0.55;
      armR = -0.55;
      const legs = mount.userData.legs || [];
      legs.forEach((leg, i) => {
        leg.rotation.x = Math.sin(this.walkPhase * 1.2 + (i < 2 ? 0 : Math.PI) + (i % 2 ? 0 : 0.3)) * (moving ? 0.5 : 0.04);
      });
    }

    ud.leftLeg.rotation.x = legL;
    ud.rightLeg.rotation.x = legR;
    ud.leftLeg.rotation.z = mounted ? 0.5 : 0;
    ud.rightLeg.rotation.z = mounted ? -0.5 : 0;
    ud.leftArm.rotation.x = armL;
    ud.rightArm.rotation.x = armR;
    if (ud.ring) {
      ud.ring.visible = !state.dead;
      ud.ring.material.opacity = 0.35 + Math.sin(now * 2.4) * 0.12;
    }
    // Idle breathing
    const bob = moving ? Math.abs(Math.sin(this.walkPhase)) * 0.05 * Math.min(1.2, moveAmp + 0.2) : Math.sin(now * 1.7) * 0.02;
    rig.position.y += bob * 0.0; // limbs already move; keep deterministic
  }

  // =======================================================================
  // Pets
  // =======================================================================

  updatePets(state, dt, now) {
    for (const slot of ['pet', 'tempPet']) {
      const pet = state[slot];
      const existing = this.petGroups[slot];
      if (!pet) {
        if (existing?.group) existing.group.visible = false;
        continue;
      }
      if (!existing || existing.kind !== pet.kind) {
        if (existing?.group) this.scene.remove(existing.group);
        const group = createPetModel(pet.kind);
        this.scene.add(group);
        this.petGroups[slot] = { group, kind: pet.kind };
      }
      const pg = this.petGroups[slot];
      pg.group.visible = true;
      const p = state.position;
      const f = this.playerFacing;
      const side = slot === 'pet' ? 1.5 : -1.5;
      const back = slot === 'pet' ? -0.9 : -1.3;
      const rx = Math.cos(f);
      const rz = -Math.sin(f);
      const fx = Math.sin(f);
      const fz = Math.cos(f);
      const gx = p.x + rx * side + fx * back;
      const gz = p.z + rz * side + fz * back;
      const gy = heightAt(gx, gz);
      const lerp = 1 - Math.exp(-dt * 6);
      pg.group.position.x += (gx - pg.group.position.x) * lerp;
      pg.group.position.z += (gz - pg.group.position.z) * lerp;
      pg.group.position.y = gy + Math.abs(Math.sin(now * 3.2 + (slot === 'pet' ? 0 : 1.7))) * 0.08;
      const target = state.world.mobs[state.targetId];
      const desired = target && target.alive ? Math.atan2(target.x - pg.group.position.x, target.z - pg.group.position.z) : f;
      pg.group.rotation.y = lerpAngle(pg.group.rotation.y, desired, 1 - Math.exp(-dt * 8));
    }
  }

  // =======================================================================
  // Mobs
  // =======================================================================

  updateMobs(state, dt, now) {
    for (const [id, entry] of this.mobObjs) {
      const mob = state.world.mobs[id];
      if (!mob) continue;
      if (!mob.alive) {
        if (entry.group.visible) entry.group.visible = false;
        entry.wasAlive = false;
        entry.lunge = 0;
        continue;
      }
      if (!entry.wasAlive) {
        entry.wasAlive = true;
        entry.spawnT = 0;
      }
      entry.group.visible = true;
      entry.spawnT = Math.min(1, (entry.spawnT ?? 1) + dt * 2.8);
      const pop = 0.55 + 0.45 * entry.spawnT;
      entry.body.scale.setScalar(entry.baseScale * pop);

      const gy = heightAt(mob.x, mob.z);
      entry.group.position.set(mob.x, gy, mob.z);
      const targetFacing = mob.facing ?? entry.facing;
      entry.facing = lerpAngle(entry.facing, targetFacing, 1 - Math.exp(-dt * 9));
      entry.group.rotation.y = entry.facing;
      entry.body.position.y = Math.sin(now * 2.1 + entry.phase) * 0.05;
      entry.body.position.z = 0;

      if (entry.lunge > 0) {
        entry.lunge = Math.max(0, entry.lunge - dt);
        const k = Math.sin((1 - entry.lunge / 0.25) * Math.PI);
        entry.body.position.z += k * 0.7;
        entry.body.rotation.x = -k * 0.25;
      } else if (entry.body.rotation.x !== 0) {
        entry.body.rotation.x *= Math.max(0, 1 - dt * 10);
      }

      if (entry.aura) {
        entry.aura.rotation.z += dt * 0.7;
        entry.aura.material.opacity = 0.4 + Math.sin(now * 3 + entry.phase) * 0.15;
      }
      if (entry.crown) {
        entry.crown.rotation.y = now * 0.9;
        entry.crown.position.y = (2.3 + Math.sin(now * 2 + entry.phase) * 0.06) * entry.baseScale;
      }
    }
  }

  // =======================================================================
  // Nodes / stations
  // =======================================================================

  updateNodes(state, dt, now) {
    for (const [id, entry] of this.nodeObjs) {
      const { def, group, baseScale, phase } = entry;
      const ns = state.world.nodes[id];
      const depleted = def.charges > 0 && ns && ns.charges <= 0;
      if (depleted) {
        if (group.visible) group.visible = false;
        continue;
      }
      if (!group.visible) group.visible = true;
      if (def.kind === 'fish') {
        const ripples = group.userData.ripples || [];
        const active = state.action?.kind === 'gather' && state.action?.nodeId === id;
        const speed = active ? 2.8 : 1.1;
        ripples.forEach((ring, i) => {
          const t = ((now * speed + phase + i * 0.5) % 1 + 1) % 1;
          const s = 0.45 + t * 1.25;
          ring.scale.set(s, s, s);
          ring.material.opacity = (1 - t) * (active ? 0.85 : 0.5);
        });
        group.position.y = 0.03 + Math.sin(now * 1.8 + phase) * 0.02;
      } else if (def.kind === 'tree') {
        group.rotation.z = Math.sin(now * 0.9 + phase) * 0.012;
      } else if (def.kind === 'chest' && group.userData.sparkle) {
        const halo = group.userData.sparkle;
        halo.rotation.z = now * 0.9 + phase;
        halo.position.y = 1.42 + Math.sin(now * 2.6 + phase) * 0.09;
      }
      group.scale.setScalar(baseScale);
    }

    for (const st of this.stationObjs) {
      if (st.flames) {
        st.flames.forEach((f, i) => {
          f.scale.y = 0.85 + Math.sin(now * 8 + i * 2.1) * 0.22;
          f.scale.x = 0.9 + Math.sin(now * 6.3 + i) * 0.12;
          f.rotation.y = now * 1.4 + i;
        });
      }
    }
  }

  // =======================================================================
  // FX simulation
  // =======================================================================

  updateFx(dt, now) {
    // Particles
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.spin * dt;
      p.mesh.rotation.y += p.spin * dt * 0.7;
      const k = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(Math.max(0.05, k * 1.1));
    }

    // Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const pr = this.projectiles[i];
      pr.t += dt / pr.dur;
      const k = Math.min(1, pr.t);
      pr.mesh.position.lerpVectors(pr.from, pr.to, k);
      pr.mesh.position.y += Math.sin(k * Math.PI) * 0.35;
      pr.mesh.scale.setScalar(1.3 + Math.sin(k * Math.PI) * 0.5);
      if (k >= 1) {
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // Rings
    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const r = this.rings[i];
      r.life += dt;
      const k = r.life / r.maxLife;
      if (k >= 1) {
        this.scene.remove(r.mesh);
        r.mesh.material.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - k, 2);
      const s = 0.3 + ease * r.radius;
      r.mesh.scale.set(s, s, s);
      r.mesh.material.opacity = (1 - k) * 0.9;
    }

    // Pillars
    for (let i = this.pillars.length - 1; i >= 0; i -= 1) {
      const pl = this.pillars[i];
      pl.life += dt;
      const k = pl.life / pl.maxLife;
      if (k >= 1) {
        this.scene.remove(pl.mesh);
        pl.mat.dispose();
        pl.geo.dispose();
        this.pillars.splice(i, 1);
        continue;
      }
      pl.mat.opacity = (1 - k) * 0.6;
      pl.mesh.scale.set(1 + k * 0.6, 0.6 + Math.min(1, k * 3) * 0.6, 1 + k * 0.6);
    }

    // Floaters (DOM)
    for (let i = this.floaters.length - 1; i >= 0; i -= 1) {
      const f = this.floaters[i];
      f.life += dt;
      if (f.life >= f.maxLife) {
        f.el.remove();
        this.floaters.splice(i, 1);
        continue;
      }
      const k = f.life / f.maxLife;
      let base = f.fixed;
      if (f.follow) {
        const cur = this.floatPos(this._state, f.follow.kind, f.follow.id);
        if (cur) base = cur;
      }
      const pos = this.projectPoint(base.x + f.ox * (0.4 + k * 0.8), base.y + k * 1.55, base.z + f.oz);
      if (!pos) {
        f.el.style.display = 'none';
      } else {
        f.el.style.display = '';
        f.el.style.transform = `translate3d(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
      f.el.style.opacity = String(k > 0.7 ? (1 - k) / 0.3 : Math.min(1, k * 8));
    }
  }

  // =======================================================================
  // Markers / plates
  // =======================================================================

  updateMarkers(state, dt, now) {
    // Target ring
    const target = state.world.mobs[state.targetId];
    if (target && target.alive) {
      const def = MOB_SPAWN_BY_ID[state.targetId] ? getMobDef({ type: MOB_SPAWN_BY_ID[state.targetId].type }) : null;
      this.targetRing.visible = true;
      this.targetRing.position.set(target.x, heightAt(target.x, target.z) + 0.09, target.z);
      const pulse = 1 + Math.sin(now * 5) * 0.07;
      const r = (def?.elite ? 1.75 : 1.25) * pulse;
      this.targetRing.scale.set(r, r, r);
      this.targetRing.material.color.setHex(def?.elite ? 0xffa53a : 0xff5a5a);
    } else if (this.targetRing.visible) {
      this.targetRing.visible = false;
    }

    // Destination marker
    if (state.moveTarget && !state.dead) {
      this.destMarker.visible = true;
      const p = state.moveTarget;
      this.destMarker.position.set(p.x, heightAt(p.x, p.z) + 0.1, p.z);
      const s = 1 + Math.sin(now * 6) * 0.14;
      this.destMarker.scale.set(s, s, s);
    } else if (this.destMarker.visible) {
      this.destMarker.visible = false;
    }
  }

  projectPoint(x, y, z) {
    V.set(x, y, z);
    const inFront = V.clone().applyMatrix4(this.camera.matrixWorldInverse).z < -0.15;
    if (!inFront) return null;
    V.project(this.camera);
    if (V.z < -1 || V.z > 1) return null;
    return { x: (V.x * 0.5 + 0.5) * this.width, y: (-V.y * 0.5 + 0.5) * this.height };
  }

  placePlate(el, worldX, worldY, worldZ, maxDist, camPos) {
    const dx = worldX - this.camFocus.x;
    const dz = worldZ - this.camFocus.z;
    if (dx * dx + dz * dz > maxDist * maxDist) {
      if (el.style.display !== 'none') el.style.display = 'none';
      return;
    }
    const p = this.projectPoint(worldX, worldY, worldZ);
    if (!p) {
      if (el.style.display !== 'none') el.style.display = 'none';
      return;
    }
    if (el.style.display === 'none') el.style.display = '';
    el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    void camPos;
  }

  updatePlates(state, now) {
    this._state = state;
    // Mobs
    for (const [id, entry] of this.mobObjs) {
      const mob = state.world.mobs[id];
      const el = entry.plate;
      if (!mob || !mob.alive) {
        if (el.style.display !== 'none') el.style.display = 'none';
        continue;
      }
      const gy = heightAt(mob.x, mob.z) + 1.9 + entry.baseScale * 0.95;
      this.placePlate(el, mob.x, gy, mob.z, 54, this.camera.position);
      if (el.style.display === 'none') continue;
      const pct = clamp((mob.hp / mob.maxHp) * 100, 0, 100);
      if (entry.plateBar) entry.plateBar.style.width = `${pct.toFixed(0)}%`;
      const isTarget = state.targetId === id;
      if (entry.plateTarget !== isTarget) {
        entry.plateTarget = isTarget;
        el.classList.toggle('is-target', isTarget);
      }
      const aggro = mob.aggro;
      if (entry.plateAggro !== aggro) {
        entry.plateAggro = aggro;
        el.classList.toggle('is-aggro', aggro);
      }
    }

    // NPCs
    for (const entry of this.npcObjs) {
      const { npc, plate, marker } = entry;
      const gy = heightAt(npc.x, npc.z) + 3.0;
      this.placePlate(plate, npc.x, gy, npc.z, 46, this.camera.position);
      const mark = state.npcMarkers?.[npc.id] || '';
      if (entry.lastMark !== mark) {
        entry.lastMark = mark;
        marker.textContent = mark === '·' ? '…' : mark;
        marker.style.display = mark ? '' : 'none';
        marker.classList.toggle('is-active', mark === '!');
      }
      if (entry.emblem) {
        entry.emblem.position.y = 3.08 + Math.sin(now * 2.1 + entry.phase) * 0.08;
        entry.emblem.rotation.y = now * 1.5;
      }
      // Face the player when nearby
      const d = Math.hypot(npc.x - state.position.x, npc.z - state.position.z);
      if (d < 12) {
        const desired = Math.atan2(state.position.x - npc.x, state.position.z - npc.z);
        entry.group.rotation.y = lerpAngle(entry.group.rotation.y, desired, 0.08);
      }
    }

    // Stations
    for (const entry of this.stationObjs) {
      const { station, plate } = entry;
      const gy = heightAt(station.x, station.z) + 2.6;
      this.placePlate(plate, station.x, gy, station.z, 16, this.camera.position);
    }

    // Nodes (lazy plates, only within 12m)
    for (const [id, entry] of this.nodeObjs) {
      const dx = entry.node.x - state.position.x;
      const dz = entry.node.z - state.position.z;
      const near = dx * dx + dz * dz < 12.5 * 12.5;
      if (!entry.plate) {
        if (!near) continue;
        this.createNodePlate(entry);
      }
      const el = entry.plate;
      const ns = state.world.nodes[id];
      const depleted = entry.def.charges > 0 && ns && ns.charges <= 0;
      if (!near || depleted) {
        if (el.style.display !== 'none') el.style.display = 'none';
        continue;
      }
      const y = (entry.def.kind === 'fish' ? 0.9 : heightAt(entry.node.x, entry.node.z) + (entry.def.kind === 'tree' ? 6.6 : entry.def.kind === 'ore' ? 2.3 : 1.7));
      this.placePlate(el, entry.node.x, y, entry.node.z, 12.5, this.camera.position);
    }
  }

  // =======================================================================
  // Cleanup
  // =======================================================================

  dispose() {
    this.disposed = true;
    try {
      this.resizeObserver?.disconnect();
    } catch {
      /* ignore */
    }
    const canvas = this.canvas;
    canvas.removeEventListener('pointerdown', this._onPointerDown);
    canvas.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      r.mesh.material.dispose();
    }
    for (const p of this.pillars) {
      this.scene.remove(p.mesh);
      p.mat.dispose();
      p.geo.dispose();
    }
    for (const f of this.floaters) f.el.remove();
    this.renderer.dispose();
    try {
      this.container.innerHTML = '';
    } catch {
      /* ignore */
    }
  }
}

function meshAt(parent, geometry, material, x, y, z) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function createShrine(glowColor) {
  const g = new THREE.Group();
  const stone = M(0x7a7f8a, { roughness: 0.95 });
  const stoneDark = M(0x555a66, { roughness: 0.95 });
  const gold = M(0xd9b45a, { roughness: 0.4, metalness: 0.35 });
  const glow = M(glowColor, { emissive: glowColor, emissiveIntensity: 1.1, roughness: 0.3 });
  meshAt(g, new THREE.CylinderGeometry(2.7, 3.1, 0.4, 12), stoneDark, 0, 0.2, 0);
  meshAt(g, new THREE.CylinderGeometry(2.0, 2.3, 0.35, 12), stone, 0, 0.56, 0);
  meshAt(g, new THREE.CylinderGeometry(0.95, 1.2, 0.55, 10), stoneDark, 0, 0.98, 0);
  meshAt(g, new THREE.CylinderGeometry(0.55, 0.8, 0.35, 8), gold, 0, 1.4, 0);
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const px = Math.cos(a) * 1.75;
    const pz = Math.sin(a) * 1.75;
    meshAt(g, new THREE.CylinderGeometry(0.14, 0.2, 1.7, 6), stone, px, 1.55, pz);
    meshAt(g, new THREE.ConeGeometry(0.22, 0.42, 4), gold, px, 2.62, pz);
  }
  const crystal = meshAt(g, new THREE.OctahedronGeometry(0.48, 0), glow, 0, 2.95, 0);
  crystal.scale.set(1, 1.55, 1);
  const ring = meshAt(g, new THREE.TorusGeometry(0.92, 0.045, 6, 26), glow, 0, 2.35, 0);
  ring.rotation.x = Math.PI / 2;
  g.userData.crystal = crystal;
  g.userData.ring = ring;
  g.traverse((c) => {
    if (c.isMesh) {
      c.castShadow = false;
      c.receiveShadow = false;
    }
  });
  return g;
}

function createLamp() {
  const g = new THREE.Group();
  const post = M(0x3a3440, { roughness: 0.6, metalness: 0.25 });
  const gold = M(0xd9b45a, { roughness: 0.4, metalness: 0.35 });
  const glow = M(0xffd98a, { emissive: 0xffc857, emissiveIntensity: 1.5 });
  meshAt(g, new THREE.CylinderGeometry(0.34, 0.44, 0.32, 7), post, 0, 0.16, 0);
  meshAt(g, new THREE.CylinderGeometry(0.08, 0.11, 3.0, 6), post, 0, 1.65, 0);
  meshAt(g, new THREE.SphereGeometry(0.3, 8, 6), glow, 0, 3.3, 0);
  meshAt(g, new THREE.ConeGeometry(0.34, 0.28, 6), gold, 0, 3.68, 0);
  meshAt(g, new THREE.TorusGeometry(0.34, 0.045, 5, 12), gold, 0, 3.04, 0).rotation.x = Math.PI / 2;
  return g;
}

function createCrate(rng) {
  const g = new THREE.Group();
  const wood = M(0x7a5a38, { roughness: 0.95 });
  const woodDark = M(0x5a4028, { roughness: 0.95 });
  const sz = 0.7 + rng() * 0.25;
  meshAt(g, new THREE.BoxGeometry(sz, sz, sz), wood, 0, sz / 2, 0);
  meshAt(g, new THREE.BoxGeometry(sz * 1.04, 0.09, sz * 1.04), woodDark, 0, sz * 0.82, 0);
  meshAt(g, new THREE.BoxGeometry(sz * 1.04, 0.09, sz * 1.04), woodDark, 0, sz * 0.18, 0);
  meshAt(g, new THREE.BoxGeometry(0.09, sz * 0.98, sz * 1.03), woodDark, 0, sz / 2, 0);
  return g;
}

function createBarrel(rng) {
  const g = new THREE.Group();
  const wood = M(0x6b4a2c, { roughness: 0.95 });
  const metal = M(0x4a4f58, { metalness: 0.4, roughness: 0.5 });
  const h = 0.85 + rng() * 0.2;
  meshAt(g, new THREE.CylinderGeometry(0.36, 0.36, h, 10), wood, 0, h / 2, 0);
  meshAt(g, new THREE.CylinderGeometry(0.39, 0.39, 0.08, 10), metal, 0, h * 0.22, 0);
  meshAt(g, new THREE.CylinderGeometry(0.39, 0.39, 0.08, 10), metal, 0, h * 0.78, 0);
  return g;
}

function createBoulder(rng) {
  const g = new THREE.Group();
  const rock = M(0x83868f, { roughness: 1 });
  const r = 0.5 + rng() * 0.75;
  const m = meshAt(g, new THREE.DodecahedronGeometry(r, 0), rock, 0, r * 0.55, 0);
  m.rotation.set(rng() * 3, rng() * 3, rng() * 3);
  m.scale.set(1, 0.72 + rng() * 0.2, 1);
  return g;
}

