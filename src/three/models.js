// Procedural low-poly 3D models built entirely from primitives.
// Every builder returns a THREE.Group positioned with its feet at y = 0 and
// facing +Z (so renderer can rotate with rotation.y = facing).

import * as THREE from 'three';
import { CLASSES, RACES } from '../game/classes.js';
import { NODE_TYPES, NPC_ROLE_META } from '../game/worldData.js';

// ---------------------------------------------------------------------------
// Shared caches / helpers
// ---------------------------------------------------------------------------

const materialCache = new Map();
const geometryCache = new Map();

export function M(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  if (!materialCache.has(key)) {
    materialCache.set(
      key,
      new THREE.MeshStandardMaterial({
        color,
        flatShading: true,
        roughness: 0.86,
        metalness: 0.04,
        ...opts,
      }),
    );
  }
  return materialCache.get(key);
}

function G(key, factory) {
  if (!geometryCache.has(key)) geometryCache.set(key, factory());
  return geometryCache.get(key);
}

const boxG = (w, h, d) => G(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
const sphereG = (r, ws = 8, hs = 6) => G(`sph:${r}:${ws}:${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
const coneG = (r, h, seg = 6) => G(`cone:${r}:${h}:${seg}`, () => new THREE.ConeGeometry(r, h, seg));
const cylG = (rt, rb, h, seg = 7) => G(`cyl:${rt}:${rb}:${h}:${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
const dodecaG = (r) => G(`dod:${r}`, () => new THREE.DodecahedronGeometry(r, 0));
const icosaG = (r) => G(`ico:${r}`, () => new THREE.IcosahedronGeometry(r, 0));
const octaG = (r) => G(`oct:${r}`, () => new THREE.OctahedronGeometry(r, 0));
const torusG = (r, tube, rs = 6, ts = 20) => G(`tor:${r}:${tube}:${rs}:${ts}`, () => new THREE.TorusGeometry(r, tube, rs, ts));

function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function box(parent, w, h, d, material, x = 0, y = 0, z = 0) {
  return mesh(parent, boxG(w, h, d), material, x, y, z);
}

function sph(parent, r, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = mesh(parent, sphereG(r), material, x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
}

function cone(parent, r, h, material, x = 0, y = 0, z = 0) {
  return mesh(parent, coneG(r, h), material, x, y, z);
}

function cyl(parent, rt, rb, h, material, x = 0, y = 0, z = 0) {
  return mesh(parent, cylG(rt, rb, h), material, x, y, z);
}

function tagAll(obj) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = false;
      child.receiveShadow = false;
    }
  });
  return obj;
}

function em(color, intensity = 0.7) {
  return { emissive: color, emissiveIntensity: intensity };
}

// ---------------------------------------------------------------------------
// Humanoid builder (shared by player, NPCs, humanoid monsters)
// ---------------------------------------------------------------------------

function buildHumanoid(opts = {}) {
  const {
    skin = 0xe0b18a,
    armor = 0x8a6a4a,
    trim = 0xd9b45a,
    pants = 0x3a3340,
    boots = 0x2a2530,
    robe = false,
    hood = false,
    helm = false,
    cape = false,
    scale = 1,
    horns = false,
    ears = false,
    tusks = false,
    glowEyes = false,
    shoulders = false,
    bulky = 1,
    sword = false,
    staff = false,
    bow = false,
    dagger = false,
    ragged = false,
    blindfold = false,
    wings = false,
    wingColor = 0x1f7f7a,
    glaive = false,
    offhandGlaive = false,
  } = opts;

  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);
  rig.scale.setScalar(scale);

  const skinMat = M(skin);
  const armorMat = M(armor, { roughness: 0.75 });
  const trimMat = M(trim, { roughness: 0.5, metalness: 0.25 });
  const pantsMat = M(pants);
  const bootsMat = M(boots);
  const darkMat = M(0x1b1a22);

  // Legs (pivot at hip)
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.21 * bulky, 0.84, 0);
  rig.add(leftLeg);
  box(leftLeg, 0.26 * bulky, 0.8, 0.28, pantsMat, 0, -0.42, 0);
  box(leftLeg, 0.28 * bulky, 0.22, 0.4, bootsMat, 0, -0.74, 0.05);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.21 * bulky, 0.84, 0);
  rig.add(rightLeg);
  box(rightLeg, 0.26 * bulky, 0.8, 0.28, pantsMat, 0, -0.42, 0);
  box(rightLeg, 0.28 * bulky, 0.22, 0.4, bootsMat, 0, -0.74, 0.05);

  // Torso
  const torsoMat = robe ? M(armor, { roughness: 0.9 }) : armorMat;
  if (robe) {
    // Robe skirt + chest
    const skirt = mesh(rig, coneG(0.62 * bulky, 1.35, 7), torsoMat, 0, 0.66, 0);
    skirt.scale.z = 0.82;
    box(rig, 0.82 * bulky, 0.92, 0.48 * bulky, torsoMat, 0, 1.36, 0);
  } else {
    box(rig, 0.84 * bulky, 0.94, 0.48 * bulky, torsoMat, 0, 1.34, 0);
  }
  if (!robe) {
    box(rig, 0.88 * bulky, 0.16, 0.52 * bulky, trimMat, 0, 0.9, 0);
  } else {
    box(rig, 0.84 * bulky, 0.12, 0.5 * bulky, trimMat, 0, 1.05, 0);
  }
  if (ragged) {
    // tattered cloth strips
    const ragMat = M(0x4a3a3a, { side: THREE.DoubleSide });
    for (let i = -1; i <= 1; i += 1) {
      const rag = box(rig, 0.22, 0.55, 0.04, ragMat, i * 0.24, 0.62, 0.3);
      rag.rotation.z = i * 0.12;
    }
  }

  // Shoulder pads
  if (shoulders) {
    sph(rig, 0.24, trimMat, -0.56 * bulky, 1.76, 0, 1.1, 0.8, 1.0);
    sph(rig, 0.24, trimMat, 0.56 * bulky, 1.76, 0, 1.1, 0.8, 1.0);
  }

  if (wings) {
    const wingMat = M(wingColor, { side: THREE.DoubleSide, roughness: 0.85, ...em(wingColor, 0.25) });
    const boneMat = M(trim, { roughness: 0.5, metalness: 0.3 });
    for (const x of [-1, 1]) {
      const wing = new THREE.Group();
      wing.position.set(x * 0.24, 1.68, -0.3);
      wing.rotation.set(-0.5, x * 0.25, x * -0.95);
      const membrane = mesh(wing, coneG(0.44, 1.55, 5), wingMat, 0, 0.64, 0);
      membrane.scale.set(1, 1, 0.14);
      box(wing, 0.07, 1.45, 0.07, boneMat, 0, 0.66, 0.045);
      const rib = box(wing, 0.05, 1.0, 0.05, boneMat, x * 0.26, 0.5, 0.03);
      rib.rotation.z = x * -0.38;
      rig.add(wing);
    }
  }

  // Arms
  const armMat = robe ? M(armor, { roughness: 0.9 }) : armorMat;
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.55 * bulky, 1.72, 0);
  rig.add(leftArm);
  box(leftArm, 0.22 * bulky, 0.72, 0.24, armMat, 0, -0.34, 0);
  sph(leftArm, 0.14, skinMat, 0, -0.74, 0);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.55 * bulky, 1.72, 0);
  rig.add(rightArm);
  box(rightArm, 0.22 * bulky, 0.72, 0.24, armMat, 0, -0.34, 0);
  const rightHand = sph(rightArm, 0.14, skinMat, 0, -0.74, 0);

  // Head
  const head = new THREE.Group();
  head.position.set(0, 2.06, 0);
  rig.add(head);
  sph(head, 0.31, skinMat, 0, 0, 0, 1, 1.05, 0.96);

  // Eyes
  const eyeMat = glowEyes ? M(0x7df9ff, em(0x7df9ff, 1.6)) : darkMat;
  box(head, 0.07, 0.08, 0.04, eyeMat, -0.12, 0.04, 0.29);
  box(head, 0.07, 0.08, 0.04, eyeMat, 0.12, 0.04, 0.29);

  if (blindfold) {
    box(head, 0.58, 0.15, 0.09, M(0x1a1422), 0, 0.05, 0.285);
    box(head, 0.5, 0.035, 0.06, M(trim, em(trim, 1.3)), 0, 0.05, 0.335);
  }

  if (horns) {
    const hornMat = M(0xe8e0cc);
    const hl = cone(head, 0.09, 0.5, hornMat, -0.3, 0.28, 0);
    hl.rotation.z = 0.75;
    const hr = cone(head, 0.09, 0.5, hornMat, 0.3, 0.28, 0);
    hr.rotation.z = -0.75;
  }
  if (ears) {
    const earMat = skinMat;
    const el = cone(head, 0.08, 0.42, earMat, -0.34, 0.12, 0);
    el.rotation.z = 1.0;
    const er = cone(head, 0.08, 0.42, earMat, 0.34, 0.12, 0);
    er.rotation.z = -1.0;
  }
  if (tusks) {
    const tuskMat = M(0xf2ead6);
    const tl = cone(head, 0.045, 0.2, tuskMat, -0.12, -0.14, 0.27);
    tl.rotation.x = Math.PI;
    const tr = cone(head, 0.045, 0.2, tuskMat, 0.12, -0.14, 0.27);
    tr.rotation.x = Math.PI;
  }

  if (helm) {
    cyl(head, 0.32, 0.35, 0.3, trimMat, 0, 0.2, 0);
    box(head, 0.1, 0.16, 0.36, trimMat, 0, 0.34, 0.06);
    const spike = cone(head, 0.08, 0.28, trimMat, 0, 0.44, 0);
    spike.scale.set(1, 1, 1);
  } else if (hood) {
    const hood = mesh(head, coneG(0.42, 0.72, 7), M(armor, { roughness: 0.95 }), 0, 0.16, -0.06);
    hood.scale.z = 0.95;
    box(head, 0.52, 0.14, 0.14, M(armor, { roughness: 0.95 }), 0, 0.24, 0.23);
  } else if (opts.hair) {
    const hairMat = M(opts.hair);
    sph(head, 0.32, hairMat, 0, 0.12, -0.04, 1.02, 0.85, 1.0);
  }

  if (cape) {
    const capeMat = M(trim, { side: THREE.DoubleSide, roughness: 0.95 });
    const c = box(rig, 0.62 * bulky, 1.1, 0.05, capeMat, 0, 1.32, -0.3);
    c.rotation.x = 0.12;
  }

  // Weapons
  const weapon = new THREE.Group();
  rightArm.add(weapon);
  weapon.position.set(0, -0.74, 0.04);
  const bladeMat = M(0xd8e2ec, { roughness: 0.35, metalness: 0.55 });
  const woodMat = M(0x7a5230);
  const buildGlaive = (arm, side) => {
    const glaiveMat = M(0xa3e635, { emissive: 0x65a30d, emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.4 });
    const w = new THREE.Group();
    arm.add(w);
    w.position.set(0, -0.72, 0.06);
    w.rotation.x = 0.2;
    w.rotation.z = side * 0.42;
    box(w, 0.08, 0.34, 0.08, darkMat, 0, 0.0, 0);
    box(w, 0.11, 1.0, 0.06, glaiveMat, 0, 0.68, 0);
    cone(w, 0.08, 0.26, glaiveMat, 0, 1.3, 0);
    for (const s2 of [-1, 1]) {
      const blade = cone(w, 0.09, 0.86, glaiveMat, s2 * 0.34, 0.66, 0);
      blade.rotation.z = s2 * -0.68;
    }
    const cross = box(w, 0.42, 0.09, 0.1, M(0x2a2530, { metalness: 0.4, roughness: 0.4 }), 0, 0.16, 0);
    cross.rotation.z = 0;
  };
  if (sword) {
    weapon.rotation.x = -1.1;
    box(weapon, 0.1, 1.0, 0.05, bladeMat, 0, 0.55, 0);
    box(weapon, 0.34, 0.07, 0.09, trimMat, 0, 0.05, 0);
    box(weapon, 0.07, 0.24, 0.07, woodMat, 0, -0.1, 0);
    cone(weapon, 0.06, 0.16, bladeMat, 0, 1.12, 0);
  } else if (staff) {
    weapon.rotation.x = -0.2;
    cyl(weapon, 0.045, 0.055, 1.95, woodMat, 0, 0.45, 0);
    sph(weapon, 0.16, M(trim, em(trim, 1.1)), 0, 1.48, 0);
    if (opts.staffOrb) {
      // optional extra ring
      const ring = mesh(weapon, torusG(0.24, 0.03, 5, 14), M(trim, em(trim, 0.8)), 0, 1.48, 0);
      ring.rotation.x = Math.PI / 2;
    }
  } else if (bow) {
    weapon.rotation.x = 0;
    const bowMesh = mesh(weapon, torusG(0.62, 0.05, 5, 16), woodMat, 0, 0.2, 0.1);
    bowMesh.rotation.y = Math.PI / 2;
    bowMesh.rotation.z = Math.PI / 2;
    bowMesh.scale.set(1, 1.1, 1);
    box(weapon, 0.02, 1.25, 0.02, M(0xe8e0cc), 0, 0.2, 0.32);
  } else if (dagger) {
    weapon.rotation.x = -1.2;
    box(weapon, 0.08, 0.5, 0.04, bladeMat, 0, 0.3, 0);
    box(weapon, 0.24, 0.06, 0.07, trimMat, 0, 0.05, 0);
    box(weapon, 0.06, 0.18, 0.06, darkMat, 0, -0.08, 0);
  }
  if (glaive) buildGlaive(rightArm, 1);
  if (offhandGlaive) buildGlaive(leftArm, -1);
  void rightHand;

  root.userData = { rig, leftArm, rightArm, leftLeg, rightLeg, head, weapon, scale };
  return root;
}

function buildMount(trimColor) {
  const g = new THREE.Group();
  const bodyMat = M(0x3b3348, { roughness: 0.8 });
  const trimMat = M(trimColor, em(trimColor, 0.35));
  const darkMat = M(0x221d2b);
  const legs = [];
  // body
  box(g, 1.25, 0.62, 0.58, bodyMat, 0, 1.28, 0);
  box(g, 0.8, 0.16, 0.66, trimMat, 0, 1.62, -0.02); // saddle
  // neck + head
  const neck = box(g, 0.34, 0.85, 0.4, bodyMat, 0, 1.72, 0.48);
  neck.rotation.x = -0.55;
  box(g, 0.36, 0.36, 0.72, bodyMat, 0, 2.08, 0.86);
  box(g, 0.26, 0.22, 0.34, darkMat, 0, 2.0, 1.26);
  box(g, 0.06, 0.1, 0.04, trimMat, -0.12, 2.16, 1.04);
  box(g, 0.06, 0.1, 0.04, trimMat, 0.12, 2.16, 1.04);
  // ears
  const earL = cone(g, 0.06, 0.2, bodyMat, -0.13, 2.3, 0.74);
  const earR = cone(g, 0.06, 0.2, bodyMat, 0.13, 2.3, 0.74);
  earL.rotation.x = -0.3;
  earR.rotation.x = -0.3;
  // mane
  box(g, 0.12, 0.85, 0.14, trimMat, 0, 1.86, 0.42);
  // tail
  const tail = box(g, 0.14, 0.7, 0.14, darkMat, 0, 1.35, -0.72);
  tail.rotation.x = 0.5;
  // legs
  for (const [x, z] of [
    [-0.42, 0.34],
    [0.42, 0.34],
    [-0.42, -0.36],
    [0.42, -0.36],
  ]) {
    const leg = new THREE.Group();
    leg.position.set(x, 0.98, z);
    box(leg, 0.18, 0.98, 0.2, bodyMat, 0, -0.49, 0);
    box(leg, 0.22, 0.16, 0.28, trimMat, 0, -0.94, 0.03);
    g.add(leg);
    legs.push(leg);
  }
  g.userData = { legs };
  return g;
}

export function createPlayerModel(raceId, classId) {
  const race = RACES[raceId] || RACES.human;
  const cls = CLASSES[classId] || CLASSES.warrior;
  const style = CLASS_VISUAL[cls.id] || CLASS_VISUAL.warrior;

  const root = buildHumanoid({
    skin: race.skin,
    armor: style.armor,
    trim: style.trim,
    pants: style.pants,
    boots: style.boots,
    robe: style.robe,
    hood: style.hood,
    helm: style.helm,
    cape: style.cape,
    shoulders: style.shoulders,
    scale: (race.scale || 1) * 1.0,
    horns: !!race.horns || !!style.horns,
    blindfold: !!style.blindfold,
    wings: !!style.wings,
    wingColor: style.wingColor,
    ears: !!race.ears,
    tusks: !!race.tusks,
    glowEyes: !!race.glowingEyes,
    hair: race.ears && !style.hood && !style.helm ? 0x2b2f3a : null,
    sword: style.weapon === 'sword',
    staff: style.weapon === 'staff',
    bow: style.weapon === 'bow',
    dagger: style.weapon === 'dagger',
    glaive: style.weapon === 'glaive',
    offhandGlaive: style.weapon === 'glaive',
    staffOrb: style.weapon === 'staff',
  });

  const mount = buildMount(new THREE.Color(style.trim).getHex());
  mount.visible = false;
  mount.scale.setScalar(1.18);
  root.add(mount);
  root.userData.mount = mount;
  root.userData.raceId = raceId;
  root.userData.classId = classId;

  // class accent aura ring at the feet
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.75, 0.92, 28),
    new THREE.MeshBasicMaterial({ color: style.trim, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  root.add(ring);
  root.userData.ring = ring;

  tagAll(root);
  return root;
}

const CLASS_VISUAL = {
  warrior: { armor: 0x8a6a4a, trim: 0xc69b6d, pants: 0x4a3a30, boots: 0x2b2320, helm: true, cape: true, shoulders: true, weapon: 'sword' },
  mage: { armor: 0x4b3f8f, trim: 0x3fc7eb, pants: 0x3a3166, boots: 0x2a2540, robe: true, hood: true, weapon: 'staff' },
  rogue: { armor: 0x33333f, trim: 0xfff468, pants: 0x26262e, boots: 0x1b1b22, hood: true, weapon: 'dagger' },
  paladin: { armor: 0xd9c98e, trim: 0xf48cba, pants: 0x8a7a5a, boots: 0x5a4a3a, robe: true, helm: true, cape: true, shoulders: true, weapon: 'sword' },
  hunter: { armor: 0x4f6b3a, trim: 0xaad372, pants: 0x3a4a2c, boots: 0x2a2f22, hood: true, weapon: 'bow' },
  priest: { armor: 0xe8e4d8, trim: 0xffe066, pants: 0xb8b4a8, boots: 0x8a867a, robe: true, hood: true, weapon: 'staff' },
  shaman: { armor: 0x355c7a, trim: 0x0070de, pants: 0x2a4058, boots: 0x1e2f42, shoulders: true, weapon: 'staff' },
  druid: { armor: 0x3f6b3a, trim: 0xff7c0a, pants: 0x33482c, boots: 0x2a3322, robe: true, hood: true, weapon: 'staff' },
  warlock: { armor: 0x2e2238, trim: 0x9482c9, pants: 0x221a2a, boots: 0x171219, robe: true, hood: true, shoulder: true, shoulders: true, weapon: 'staff' },
  deathknight: { armor: 0x2f3540, trim: 0xc41e3a, pants: 0x22262e, boots: 0x15181d, helm: true, cape: true, shoulders: true, weapon: 'sword' },
  demonhunter: { armor: 0x3a2f52, trim: 0xa3e635, pants: 0x262038, boots: 0x16121f, shoulders: true, blindfold: true, horns: true, weapon: 'glaive' },
  monk: { armor: 0x3f6b52, trim: 0xd9b45a, pants: 0x8a5a36, boots: 0x3a2a20, shoulders: false, weapon: 'staff' },
  evoker: { armor: 0x2a5a5a, trim: 0xf59e0b, pants: 0x1f3f44, boots: 0x142a2e, robe: true, hood: false, shoulders: true, wings: true, wingColor: 0x1f8a84, horns: true, weapon: 'staff' },
};

export function createPetModel(kind) {
  const g = new THREE.Group();
  if (kind === 'imp') {
    const skin = M(0xd94f3a);
    const dark = M(0x5a1f1a);
    box(g, 0.45, 0.5, 0.32, skin, 0, 0.62, 0);
    const head = sph(g, 0.24, skin, 0, 1.08, 0.02);
    void head;
    const hl = cone(g, 0.06, 0.28, dark, -0.16, 1.3, 0);
    hl.rotation.z = 0.5;
    const hr = cone(g, 0.06, 0.28, dark, 0.16, 1.3, 0);
    hr.rotation.z = -0.5;
    box(g, 0.06, 0.07, 0.04, M(0xffe066, em(0xffe066, 1.4)), -0.09, 1.12, 0.23);
    box(g, 0.06, 0.07, 0.04, M(0xffe066, em(0xffe066, 1.4)), 0.09, 1.12, 0.23);
    box(g, 0.14, 0.4, 0.14, skin, -0.28, 0.7, 0).rotation.z = -0.4;
    box(g, 0.14, 0.4, 0.14, skin, 0.28, 0.7, 0).rotation.z = 0.4;
    box(g, 0.16, 0.32, 0.16, dark, -0.13, 0.18, 0);
    box(g, 0.16, 0.32, 0.16, dark, 0.13, 0.18, 0);
    // fiery hands
    sph(g, 0.11, M(0xff7c2e, em(0xff7c2e, 1.2)), -0.42, 0.5, 0.05);
    sph(g, 0.11, M(0xff7c2e, em(0xff7c2e, 1.2)), 0.42, 0.5, 0.05);
    g.scale.setScalar(0.9);
  } else if (kind === 'treant') {
    const bark = M(0x5a3f2a);
    const leaf = M(0x3f8f4a);
    cyl(g, 0.3, 0.42, 1.2, bark, 0, 0.6, 0);
    sph(g, 0.85, leaf, 0, 1.75, 0, 1.1, 0.9, 1.1);
    sph(g, 0.55, leaf, 0.5, 1.45, 0.2);
    sph(g, 0.5, leaf, -0.5, 1.5, -0.1);
    const armL = box(g, 0.16, 1.0, 0.16, bark, -0.62, 1.05, 0.1);
    armL.rotation.z = -0.85;
    const armR = box(g, 0.16, 1.0, 0.16, bark, 0.62, 1.05, 0.1);
    armR.rotation.z = 0.85;
    box(g, 0.06, 0.08, 0.04, M(0xffe066, em(0xffe066, 1.2)), -0.12, 1.2, 0.27);
    box(g, 0.06, 0.08, 0.04, M(0xffe066, em(0xffe066, 1.2)), 0.12, 1.2, 0.27);
  } else if (kind === 'ghoul') {
    const skin = M(0x8aa4b8);
    const dark = M(0x3f4a58);
    box(g, 0.5, 0.62, 0.34, skin, 0, 0.78, 0);
    sph(g, 0.26, skin, 0, 1.28, 0.08);
    box(g, 0.08, 0.08, 0.04, M(0x7df9ff, em(0x7df9ff, 1.5)), -0.1, 1.3, 0.32);
    box(g, 0.08, 0.08, 0.04, M(0x7df9ff, em(0x7df9ff, 1.5)), 0.1, 1.3, 0.32);
    const armL = box(g, 0.14, 0.7, 0.14, skin, -0.34, 0.82, 0.22);
    armL.rotation.x = -0.9;
    const armR = box(g, 0.14, 0.7, 0.14, skin, 0.34, 0.82, 0.22);
    armR.rotation.x = -0.9;
    box(g, 0.16, 0.5, 0.16, dark, -0.14, 0.24, 0);
    box(g, 0.16, 0.5, 0.16, dark, 0.14, 0.24, 0);
    box(g, 0.3, 0.34, 0.04, dark, 0, 1.05, 0.22).rotation.z = 0.2;
  } else if (kind === 'ox') {
    const fur = M(0x5a3f2a);
    const dark = M(0x33241a);
    const horn = M(0xe8e0cc);
    const glow = M(0x7dd3fc, em(0x7dd3fc, 1.2));
    box(g, 1.45, 0.78, 0.78, fur, 0, 0.92, 0);
    box(g, 0.7, 0.62, 0.56, fur, 0, 1.2, 0.62);
    box(g, 0.42, 0.32, 0.34, dark, 0, 1.06, 1.0);
    for (const x of [-1, 1]) {
      const h = cone(g, 0.1, 0.62, horn, x * 0.44, 1.5, 0.52);
      h.rotation.z = x * -0.95;
      h.rotation.x = -0.25;
      box(g, 0.08, 0.08, 0.05, glow, x * 0.24, 1.28, 0.92);
    }
    box(g, 0.88, 0.14, 0.86, M(0xd9b45a), 0, 1.32, -0.05);
    for (const [x, z] of [
      [-0.5, 0.32],
      [0.5, 0.32],
      [-0.5, -0.34],
      [0.5, -0.34],
    ]) {
      box(g, 0.22, 0.62, 0.22, dark, x, 0.31, z);
      box(g, 0.26, 0.14, 0.3, horn, x, 0.07, z + 0.03);
    }
    const tail = box(g, 0.1, 0.1, 0.72, dark, 0, 1.1, -0.74);
    tail.rotation.x = 0.5;
    g.scale.setScalar(1.12);
  } else {
    // wolf / spirit wolf / dire beast
    const isSpirit = kind === 'spiritwolf';
    const isDire = kind === 'direbeast';
    const bodyColor = isSpirit ? 0x9fd8ff : isDire ? 0xd9772e : 0x6f7380;
    const accentColor = isSpirit ? 0xe0f6ff : isDire ? 0xffd166 : 0xd8d8e0;
    const bodyMat = isSpirit ? M(bodyColor, { transparent: true, opacity: 0.78, ...em(0x7dd3fc, 0.7) }) : M(bodyColor);
    const accentMat = M(accentColor);
    const s = isDire ? 1.3 : 0.9;
    box(g, 1.1, 0.5, 0.46, bodyMat, 0, 0.72, 0);
    box(g, 0.42, 0.48, 0.4, bodyMat, 0, 0.92, 0.62);
    box(g, 0.26, 0.24, 0.34, bodyMat, 0, 0.88, 0.95);
    cone(g, 0.09, 0.24, accentMat, -0.16, 1.25, 0.6);
    cone(g, 0.09, 0.24, accentMat, 0.16, 1.25, 0.6);
    box(g, 0.1, 0.06, 0.03, M(isSpirit ? 0xffffff : 0x1b1a22, isSpirit ? em(0xffffff, 1.5) : {}), -0.14, 1.0, 0.86);
    box(g, 0.1, 0.06, 0.03, M(isSpirit ? 0xffffff : 0x1b1a22, isSpirit ? em(0xffffff, 1.5) : {}), 0.14, 1.0, 0.86);
    for (const [x, z] of [
      [-0.38, 0.34],
      [0.38, 0.34],
      [-0.38, -0.32],
      [0.38, -0.32],
    ]) {
      box(g, 0.14, 0.55, 0.14, bodyMat, x, 0.28, z);
    }
    const tail = cone(g, 0.12, 0.7, accentMat, 0, 0.95, -0.64);
    tail.rotation.x = -1.0;
    if (isDire) {
      // spine spikes
      for (let i = 0; i < 3; i += 1) {
        cone(g, 0.1, 0.3, M(0xffd166, em(0xffd166, 0.5)), 0, 1.08, 0.25 - i * 0.32);
      }
    }
    g.scale.setScalar(s);
  }
  tagAll(g);
  return g;
}

// ---------------------------------------------------------------------------
// Monster models
// ---------------------------------------------------------------------------

export function createMobModel(def) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  group.userData.body = body;
  const scale = def.scale || 1;

  switch (def.archetype) {
    case 'boar':
      buildBoar(body, def);
      break;
    case 'wolf':
      buildWolf(body, def);
      break;
    case 'scorpion':
      buildScorpion(body, def);
      break;
    case 'spider':
      buildSpider(body, def);
      break;
    case 'lizard':
      buildLizard(body, def);
      break;
    case 'ogre':
      buildOgre(body, def);
      break;
    case 'skeleton':
      buildSkeleton(body, def);
      break;
    case 'undead':
      buildUndead(body, def);
      break;
    case 'golem':
      buildGolem(body, def);
      break;
    default:
      buildHumanoidMob(body, def);
      break;
  }

  body.scale.setScalar(scale);

  if (def.elite) {
    // menacing aura ring + crown spikes
    const auraColor = def.accent || 0xff5d2e;
    const aura = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 1.95, 32),
      new THREE.MeshBasicMaterial({ color: auraColor, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
    );
    aura.rotation.x = -Math.PI / 2;
    aura.position.y = 0.06;
    aura.scale.setScalar(Math.max(1, scale * 0.9));
    group.add(aura);
    group.userData.aura = aura;
    const crown = new THREE.Group();
    const crownMat = M(0xffd166, em(0xffd166, 0.5));
    for (let i = -1; i <= 1; i += 1) {
      const spike = cone(crown, 0.09, 0.42, crownMat, i * 0.2, 0, 0);
      spike.rotation.z = -i * 0.35;
    }
    crown.position.set(0, 2.3 * scale, 0.05);
    group.add(crown);
    group.userData.crown = crown;
  }

  tagAll(group);
  return group;
}

function buildBoar(body, def) {
  const c = def.color ?? 0x8a5a3b;
  const acc = def.accent ?? 0xe0c0a0;
  const hide = M(c);
  const dark = M(new THREE.Color(c).multiplyScalar(0.65).getHex());
  const tusk = M(0xf2ead6);
  box(body, 1.3, 0.76, 0.82, hide, 0, 0.86, 0);
  box(body, 0.52, 0.56, 0.54, hide, 0, 1.0, 0.68);
  box(body, 0.34, 0.3, 0.26, M(acc), 0, 0.88, 1.02);
  for (const x of [-0.17, 0.17]) {
    const t = cone(body, 0.055, 0.32, tusk, x, 0.84, 1.08);
    t.rotation.x = -0.7;
  }
  const earL = cone(body, 0.1, 0.26, dark, -0.24, 1.32, 0.6);
  const earR = cone(body, 0.1, 0.26, dark, 0.24, 1.32, 0.6);
  earL.rotation.z = 0.25;
  earR.rotation.z = -0.25;
  // bristle ridge
  for (let i = 0; i < 4; i += 1) cone(body, 0.08, 0.3, dark, 0, 1.3, 0.3 - i * 0.22);
  box(body, 0.06, 0.07, 0.04, M(0x1b1a22), -0.2, 1.08, 0.95);
  box(body, 0.06, 0.07, 0.04, M(0x1b1a22), 0.2, 1.08, 0.95);
  for (const [x, z] of [
    [-0.42, 0.28],
    [0.42, 0.28],
    [-0.42, -0.28],
    [0.42, -0.28],
  ]) {
    box(body, 0.2, 0.5, 0.2, dark, x, 0.25, z);
  }
  const tail = box(body, 0.08, 0.08, 0.38, dark, 0, 1.0, -0.52);
  tail.rotation.x = 0.5;
}

function buildWolf(body, def) {
  const c = def.color ?? 0x6f7380;
  const acc = def.accent ?? 0xd8d8e0;
  const fur = M(c);
  const dark = M(new THREE.Color(c).multiplyScalar(0.6).getHex());
  const light = M(acc);
  box(body, 1.05, 0.52, 0.46, fur, 0, 0.84, -0.05);
  box(body, 0.48, 0.54, 0.46, fur, 0, 0.94, 0.5);
  box(body, 0.34, 0.32, 0.42, fur, 0, 1.0, 0.86);
  box(body, 0.24, 0.18, 0.3, light, 0, 0.92, 1.08);
  box(body, 0.1, 0.08, 0.05, M(0x1b1a22), 0, 0.98, 1.24);
  cone(body, 0.1, 0.3, dark, -0.16, 1.38, 0.56);
  cone(body, 0.1, 0.3, dark, 0.16, 1.38, 0.56);
  box(body, 0.07, 0.06, 0.04, M(def.accent ? new THREE.Color(acc).getHex() : 0x7df9ff, em(def.accent ? acc : 0x7df9ff, 0.8)), -0.14, 1.08, 0.86);
  box(body, 0.07, 0.06, 0.04, M(new THREE.Color(acc).getHex(), em(acc, 0.8)), 0.14, 1.08, 0.86);
  for (const [x, z] of [
    [-0.36, 0.3],
    [0.36, 0.3],
    [-0.36, -0.34],
    [0.36, -0.34],
  ]) {
    box(body, 0.16, 0.68, 0.16, fur, x, 0.34, z);
    box(body, 0.19, 0.14, 0.24, dark, x, 0.07, z + 0.03);
  }
  const tail = cone(body, 0.14, 0.86, light, 0, 0.96, -0.68);
  tail.rotation.x = -1.05;
}

function buildScorpion(body, def) {
  const c = def.color ?? 0x9a4b2f;
  const acc = def.accent ?? 0xffb347;
  const carapace = M(c);
  const dark = M(new THREE.Color(c).multiplyScalar(0.55).getHex());
  const glow = M(acc, em(acc, 0.8));
  sph(body, 0.72, carapace, 0, 0.58, 0, 1.15, 0.55, 1.35);
  sph(body, 0.36, carapace, 0, 0.5, 0.86);
  for (const x of [-1, 1]) {
    box(body, 0.5, 0.16, 0.18, carapace, x * 0.62, 0.44, 0.86).rotation.y = x * 0.35;
    sph(body, 0.24, carapace, x * 0.86, 0.46, 1.08, 1.0, 0.7, 1.2);
    const claw = box(body, 0.2, 0.12, 0.28, dark, x * 1.12, 0.46, 1.16);
    claw.rotation.y = x * 0.4;
    for (let i = 0; i < 3; i += 1) {
      const leg = box(body, 0.64, 0.1, 0.1, dark, x * 0.85, 0.34, 0.42 - i * 0.36);
      leg.rotation.z = x * 0.45;
    }
    box(body, 0.07, 0.07, 0.04, glow, x * 0.15, 0.68, 1.24);
  }
  // Tail segments arcing up
  let px = 0;
  let py = 0.62;
  let pz = -0.82;
  for (let i = 0; i < 5; i += 1) {
    const r = 0.26 - i * 0.03;
    sph(body, r, carapace, px, py, pz);
    py += 0.34;
    pz += 0.14 * (i - 1.2);
  }
  const stinger = cone(body, 0.14, 0.44, glow, 0, py - 0.05, pz + 0.3);
  stinger.rotation.x = 1.5;
}

function buildSpider(body, def) {
  const c = def.color ?? 0x3f4a5a;
  const acc = def.accent ?? 0xb04cf0;
  const shell = M(c);
  const dark = M(new THREE.Color(c).multiplyScalar(0.6).getHex());
  const glow = M(acc, em(acc, 1.0));
  sph(body, 0.82, shell, 0, 0.88, -0.36, 1.1, 0.95, 1.2);
  sph(body, 0.42, shell, 0, 0.78, 0.56);
  for (const x of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) {
      const leg = new THREE.Group();
      leg.position.set(x * 0.42, 0.72, 0.44 - i * 0.28);
      const upper = box(leg, 0.9, 0.09, 0.09, dark, x * 0.45, 0.14, 0);
      upper.rotation.z = x * -0.55;
      const lower = box(leg, 0.1, 0.82, 0.1, dark, x * 0.86, -0.24, 0);
      lower.rotation.z = x * 0.22;
      body.add(leg);
    }
  }
  for (const x of [-0.16, -0.06, 0.06, 0.16]) {
    sph(body, 0.055, glow, x, 0.86, 0.93);
  }
  // fangs
  const f1 = cone(body, 0.06, 0.26, glow, -0.13, 0.62, 0.92);
  f1.rotation.x = Math.PI;
  const f2 = cone(body, 0.06, 0.26, glow, 0.13, 0.62, 0.92);
  f2.rotation.x = Math.PI;
  // markings
  sph(body, 0.16, glow, 0, 1.46, -0.4, 1, 0.5, 1.4);
}

function buildLizard(body, def) {
  const c = def.color ?? 0x9a8a4a;
  const acc = def.accent ?? 0xfbbf24;
  const hide = M(c);
  const dark = M(new THREE.Color(c).multiplyScalar(0.6).getHex());
  const spike = M(acc, em(acc, 0.4));
  box(body, 1.45, 0.52, 0.66, hide, 0, 0.62, -0.05);
  box(body, 0.52, 0.44, 0.56, hide, 0, 0.66, 0.82);
  box(body, 0.36, 0.2, 0.36, hide, 0, 0.58, 1.24);
  box(body, 0.06, 0.07, 0.04, M(0x1b1a22), -0.2, 0.78, 1.1);
  box(body, 0.06, 0.07, 0.04, M(0x1b1a22), 0.2, 0.78, 1.1);
  const tail = cone(body, 0.3, 1.5, hide, 0, 0.56, -1.15);
  tail.rotation.x = -Math.PI / 2;
  tail.rotation.z = 0;
  for (let i = 0; i < 5; i += 1) {
    const s = cone(body, 0.1, 0.36 - i * 0.03, spike, 0, 0.98 - i * 0.015, 0.5 - i * 0.36);
    s.rotation.x = -0.2;
  }
  for (const [x, z] of [
    [-0.52, 0.32],
    [0.52, 0.32],
    [-0.52, -0.42],
    [0.52, -0.42],
  ]) {
    box(body, 0.2, 0.46, 0.2, dark, x, 0.24, z).rotation.z = x > 0 ? -0.35 : 0.35;
    box(body, 0.24, 0.1, 0.3, dark, x, 0.06, z + 0.04);
  }
}

function buildHumanoidMob(body, def) {
  const c = def.color ?? 0x8a6a4a;
  const acc = def.accent ?? 0xd9b45a;
  const isRobed = def.archetype === 'humanoid' && (def.id.includes('Hexer') || def.id.includes('Shaman') || def.id.includes('Hellcaller') || def.id.includes('Xavius') || def.id.includes('Geomancer'));
  const skin = M(c);
  const cloth = M(new THREE.Color(c).multiplyScalar(0.62).getHex());
  const trim = M(acc, em(acc, 0.35));
  const bulky = def.scale && def.scale > 1.2 ? 1.15 : 1;
  // torso
  box(body, 0.86 * bulky, 0.95, 0.5 * bulky, isRobed ? cloth : skin, 0, 1.32, 0);
  if (isRobed) {
    const skirt = mesh(body, coneG(0.56 * bulky, 1.3, 7), cloth, 0, 0.66, 0);
    skirt.scale.z = 0.85;
    box(body, 0.8 * bulky, 0.12, 0.52, trim, 0, 1.34, 0);
  } else {
    box(body, 0.9 * bulky, 0.16, 0.54, trim, 0, 0.92, 0);
  }
  sph(body, 0.2, trim, -0.55 * bulky, 1.74, 0, 1.1, 0.8, 1);
  sph(body, 0.2, trim, 0.55 * bulky, 1.74, 0, 1.1, 0.8, 1);
  // head
  const head = new THREE.Group();
  head.position.set(0, 2.04, 0);
  body.add(head);
  sph(head, 0.3, skin, 0, 0, 0, 1, 1.02, 0.96);
  box(head, 0.07, 0.08, 0.04, M(acc, em(acc, 1.3)), -0.11, 0.04, 0.28);
  box(head, 0.07, 0.08, 0.04, M(acc, em(acc, 1.3)), 0.11, 0.04, 0.28);
  // horns / ears / tusks based on type
  if (def.id === 'satyrHellcaller' || def.id === 'shadeOfXavius') {
    const h1 = cone(head, 0.08, 0.55, M(0x2a2030), -0.25, 0.26, -0.05);
    h1.rotation.z = 0.9;
    const h2 = cone(head, 0.08, 0.55, M(0x2a2030), 0.25, 0.26, -0.05);
    h2.rotation.z = -0.9;
  } else if (def.id === 'koboldGeomancer') {
    const e1 = cone(head, 0.12, 0.4, skin, -0.3, 0.1, 0);
    e1.rotation.z = 1.1;
    const e2 = cone(head, 0.12, 0.4, skin, 0.3, 0.1, 0);
    e2.rotation.z = -1.1;
    // candle
    cyl(head, 0.06, 0.07, 0.26, M(0xf2ead6), 0, 0.42, 0.02);
    sph(head, 0.07, M(0xffc857, em(0xffc857, 1.5)), 0, 0.6, 0.02);
  } else if (def.id === 'jinZakk' || def.id === 'kolkarCentaur' || def.id === 'quilboarThornweaver') {
    const tk1 = cone(head, 0.05, 0.24, M(0xf2ead6), -0.13, -0.14, 0.26);
    tk1.rotation.x = Math.PI;
    const tk2 = cone(head, 0.05, 0.24, M(0xf2ead6), 0.13, -0.14, 0.26);
    tk2.rotation.x = Math.PI;
    if (def.id === 'kolkarCentaur' || def.id === 'jinZakk') {
      const earL = cone(head, 0.08, 0.42, skin, -0.32, 0.12, 0);
      earL.rotation.z = 1.0;
      const earR = cone(head, 0.08, 0.42, skin, 0.32, 0.12, 0);
      earR.rotation.z = -1.0;
    }
    if (def.id === 'quilboarThornweaver') {
      for (let i = -1; i <= 1; i += 1) cone(head, 0.07, 0.3, trim, i * 0.16, 0.34, -0.1);
    }
  } else if (def.id === 'furbolgShaman') {
    const earL = cone(head, 0.12, 0.34, skin, -0.28, 0.22, 0);
    earL.rotation.z = 0.6;
    const earR = cone(head, 0.12, 0.34, skin, 0.28, 0.22, 0);
    earR.rotation.z = -0.6;
  } else if (isRobed) {
    const hood = mesh(head, coneG(0.4, 0.68, 7), cloth, 0, 0.15, -0.05);
    hood.scale.z = 0.95;
  }

  // arms
  const armL = new THREE.Group();
  armL.position.set(-0.56 * bulky, 1.72, 0);
  body.add(armL);
  box(armL, 0.22 * bulky, 0.74, 0.24, isRobed ? cloth : skin, 0, -0.34, 0);
  if (!isRobed) sph(armL, 0.15, skin, 0, -0.76, 0);
  const armR = new THREE.Group();
  armR.position.set(0.56 * bulky, 1.72, 0);
  body.add(armR);
  box(armR, 0.22 * bulky, 0.74, 0.24, isRobed ? cloth : skin, 0, -0.34, 0);
  if (!isRobed) sph(armR, 0.15, skin, 0, -0.76, 0);

  // weapon (staff / club / cleaver)
  if (isRobed) {
    const staff = cyl(armR, 0.045, 0.055, 1.7, M(0x5a3f2a), 0, -0.35, 0.3);
    staff.rotation.x = -0.15;
    sph(armR, 0.15, M(acc, em(acc, 1.2)), 0, 0.46, 0.44);
  } else {
    const club = cyl(armR, 0.075, 0.13, 1.0, M(0x5a3f2a), 0, -0.55, 0.2);
    club.rotation.x = -0.6;
    sph(armR, 0.19, M(0x6a4a33), 0, -0.24, 0.5);
  }

  // legs
  if (!isRobed) {
    box(body, 0.26 * bulky, 0.82, 0.28, cloth, -0.22 * bulky, 0.43, 0);
    box(body, 0.26 * bulky, 0.82, 0.28, cloth, 0.22 * bulky, 0.43, 0);
    box(body, 0.28 * bulky, 0.18, 0.4, M(0x2a2530), -0.22 * bulky, 0.09, 0.05);
    box(body, 0.28 * bulky, 0.18, 0.4, M(0x2a2530), 0.22 * bulky, 0.09, 0.05);
  }
}

function buildOgre(body, def) {
  const c = def.color ?? 0xb08a5a;
  const acc = def.accent ?? 0x8a2f2f;
  const skin = M(c);
  const cloth = M(new THREE.Color(c).multiplyScalar(0.55).getHex());
  const trim = M(acc);
  box(body, 1.35, 1.15, 0.85, skin, 0, 1.42, 0);
  sph(body, 0.68, skin, 0, 1.2, 0.28, 1.0, 0.85, 0.55); // belly
  // head small
  const head = new THREE.Group();
  head.position.set(0, 2.24, 0.08);
  body.add(head);
  sph(head, 0.32, skin, 0, 0, 0, 1.05, 0.95, 1.0);
  box(head, 0.07, 0.07, 0.04, M(acc, em(acc, 1.1)), -0.12, 0.04, 0.3);
  box(head, 0.07, 0.07, 0.04, M(acc, em(acc, 1.1)), 0.12, 0.04, 0.3);
  const tk1 = cone(head, 0.055, 0.24, M(0xf2ead6), -0.12, -0.16, 0.28);
  tk1.rotation.x = Math.PI;
  const tk2 = cone(head, 0.055, 0.24, M(0xf2ead6), 0.12, -0.16, 0.28);
  tk2.rotation.x = Math.PI;
  box(body, 1.4, 0.2, 0.9, trim, 0, 0.92, 0);
  // loincloth
  box(body, 0.7, 0.62, 0.08, cloth, 0, 0.66, 0.46);
  // arms
  const armL = new THREE.Group();
  armL.position.set(-0.84, 1.88, 0);
  body.add(armL);
  box(armL, 0.36, 0.95, 0.38, skin, 0, -0.42, 0);
  sph(armL, 0.22, skin, 0, -0.94, 0);
  const armR = new THREE.Group();
  armR.position.set(0.84, 1.88, 0);
  body.add(armR);
  box(armR, 0.36, 0.95, 0.38, skin, 0, -0.42, 0);
  sph(armR, 0.22, skin, 0, -0.94, 0);
  const club = cyl(armR, 0.11, 0.2, 1.45, M(0x5a3f2a), 0, -0.95, 0.25);
  club.rotation.x = -0.7;
  sph(armR, 0.3, M(0x4a3324), 0, -0.35, 0.78);
  // legs
  box(body, 0.44, 0.9, 0.46, cloth, -0.36, 0.46, 0);
  box(body, 0.44, 0.9, 0.46, cloth, 0.36, 0.46, 0);
  box(body, 0.46, 0.22, 0.64, M(0x2a2530), -0.36, 0.11, 0.06);
  box(body, 0.46, 0.22, 0.64, M(0x2a2530), 0.36, 0.11, 0.06);
}

function buildSkeleton(body, def) {
  const c = def.color ?? 0xd8e2ec;
  const acc = def.accent ?? 0x7dd3fc;
  const bone = M(c);
  const dark = M(0x1b1a22);
  const glow = M(acc, em(acc, 1.4));
  // legs
  box(body, 0.16, 0.86, 0.18, bone, -0.2, 0.43, 0);
  box(body, 0.16, 0.86, 0.18, bone, 0.2, 0.43, 0);
  box(body, 0.22, 0.14, 0.34, bone, -0.2, 0.07, 0.06);
  box(body, 0.22, 0.14, 0.34, bone, 0.2, 0.07, 0.06);
  // torso: ribs
  box(body, 0.14, 0.95, 0.14, bone, 0, 1.32, -0.05);
  for (let i = 0; i < 4; i += 1) {
    box(body, 0.62 - i * 0.04, 0.09, 0.3, bone, 0, 1.62 - i * 0.2, 0);
  }
  box(body, 0.7, 0.1, 0.32, bone, 0, 0.88, 0); // pelvis
  if (def.elite) {
    // dark robe
    const skirt = mesh(body, coneG(0.62, 1.4, 7), M(new THREE.Color(c).multiplyScalar(0.35).getHex()), 0, 0.68, -0.02);
    skirt.scale.z = 0.85;
    const collar = mesh(body, coneG(0.52, 0.5, 7), M(new THREE.Color(c).multiplyScalar(0.3).getHex()), 0, 1.9, -0.06);
    collar.rotation.x = Math.PI;
  }
  // arms
  const armL = new THREE.Group();
  armL.position.set(-0.47, 1.74, 0);
  body.add(armL);
  box(armL, 0.13, 0.85, 0.13, bone, 0, -0.42, 0);
  sph(armL, 0.11, bone, 0, -0.88, 0);
  const armR = new THREE.Group();
  armR.position.set(0.47, 1.74, 0);
  body.add(armR);
  box(armR, 0.13, 0.85, 0.13, bone, 0, -0.42, 0);
  sph(armR, 0.11, bone, 0, -0.88, 0);
  // sword
  const blade = box(armR, 0.1, 1.0, 0.04, M(0xc8d4e0, { metalness: 0.5, roughness: 0.35 }), 0, -1.25, 0.25);
  blade.rotation.x = -0.5;
  // skull
  const head = new THREE.Group();
  head.position.set(0, 2.16, 0);
  body.add(head);
  sph(head, 0.29, bone, 0, 0, 0, 1, 1.05, 0.95);
  box(head, 0.16, 0.18, 0.14, bone, 0, -0.24, 0.1);
  box(head, 0.1, 0.1, 0.05, glow, -0.12, 0.03, 0.26);
  box(head, 0.1, 0.1, 0.05, glow, 0.12, 0.03, 0.26);
  if (def.elite) {
    const hat = cyl(head, 0.2, 0.36, 0.5, M(0x2a2140), 0, 0.44, -0.02);
    void hat;
    const tip = cone(head, 0.22, 0.5, M(0x2a2140), 0, 0.9, -0.04);
    tip.rotation.z = 0.18;
    for (let i = -1; i <= 1; i += 1) {
      const spike = cone(head, 0.07, 0.38, M(acc, em(acc, 0.9)), i * 0.32, 0.32, 0.14);
      spike.rotation.z = -i * 0.4;
    }
  }
}

function buildGolem(body, def) {
  const c = def.color ?? 0xb9a05a;
  const acc = def.accent ?? 0xf59e0b;
  const straw = M(c);
  const metal = M(new THREE.Color(c).multiplyScalar(0.62).getHex(), { roughness: 0.7, metalness: 0.25 });
  const dark = M(0x3a3340);
  const glow = M(acc, em(acc, 1.0));
  // Stompy legs
  for (const x of [-0.36, 0.36]) {
    box(body, 0.34, 0.7, 0.42, metal, x, 0.38, 0);
    box(body, 0.48, 0.22, 0.58, dark, x, 0.11, 0.05);
    box(body, 0.4, 0.12, 0.46, metal, x, 0.72, 0);
  }
  // Straw & metal torso
  box(body, 1.08, 1.06, 0.78, straw, 0, 1.3, 0);
  box(body, 1.18, 0.24, 0.86, metal, 0, 0.84, 0);
  sph(body, 0.4, metal, 0, 1.36, 0.42, 1.0, 1.0, 0.35);
  // Rotating chest gear
  const gear = mesh(body, torusG(0.33, 0.075, 5, 12), metal, 0, 1.42, 0.5);
  gear.rotation.z = 0.3;
  for (let i = 0; i < 4; i += 1) {
    const tooth = box(body, 0.14, 0.14, 0.1, metal, Math.cos(i * 1.57) * 0.33, 1.42 + Math.sin(i * 1.57) * 0.33, 0.5);
    tooth.rotation.z = i * 1.57;
  }
  // Head
  box(body, 0.5, 0.42, 0.44, metal, 0, 2.08, 0.02);
  box(body, 0.13, 0.1, 0.05, glow, -0.13, 2.11, 0.25);
  box(body, 0.13, 0.1, 0.05, glow, 0.13, 2.11, 0.25);
  box(body, 0.34, 0.07, 0.06, dark, 0, 1.97, 0.25);
  // Exhaust pipe
  const pipe = cyl(body, 0.07, 0.09, 0.55, dark, 0.28, 2.46, -0.16);
  pipe.rotation.z = -0.18;
  box(body, 0.2, 0.1, 0.2, metal, 0.32, 2.74, -0.16);
  // Heavy arms
  for (const x of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(x * 0.74, 1.74, 0);
    body.add(arm);
    sph(body, 0.24, metal, x * 0.74, 1.74, 0);
    box(arm, 0.3, 0.92, 0.32, metal, 0, -0.42, 0);
    box(arm, 0.46, 0.34, 0.46, dark, 0, -0.98, 0.04);
    const spike = cone(arm, 0.12, 0.34, glow, 0, -1.28, 0.04);
    spike.rotation.x = Math.PI;
  }
}

function buildUndead(body, def) {
  const c = def.color ?? 0x8aa4b8;
  const acc = def.accent ?? 0x7df9ff;
  const flesh = M(c);
  const rag = M(new THREE.Color(c).multiplyScalar(0.5).getHex());
  const glow = M(acc, em(acc, 1.5));
  // hunched torso
  box(body, 0.78, 0.95, 0.46, flesh, 0, 1.28, 0.06);
  const chest = box(body, 0.84, 0.34, 0.5, rag, 0, 1.66, 0.06);
  chest.rotation.x = 0.12;
  // tattered skirt
  for (const x of [-0.26, 0, 0.26]) {
    const strip = box(body, 0.22, 0.72, 0.06, rag, x, 0.74, 0.24);
    strip.rotation.z = x * 0.35;
  }
  box(body, 0.26, 0.82, 0.28, rag, -0.22, 0.42, 0);
  box(body, 0.26, 0.82, 0.28, rag, 0.22, 0.42, 0);
  // head
  const head = new THREE.Group();
  head.position.set(0, 2.04, 0.16);
  body.add(head);
  sph(head, 0.3, flesh, 0, 0, 0, 1, 1.05, 0.96);
  box(head, 0.1, 0.08, 0.05, glow, -0.12, 0.05, 0.27);
  box(head, 0.1, 0.08, 0.05, glow, 0.12, 0.05, 0.27);
  // jaw open
  box(head, 0.2, 0.08, 0.2, M(0x1b1a22), 0, -0.2, 0.16);
  // arms reaching forward
  for (const x of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(x * 0.52, 1.68, 0.1);
    body.add(arm);
    const upper = box(arm, 0.2, 0.66, 0.22, flesh, 0, -0.3, 0.14);
    upper.rotation.x = -0.9;
    const hand = sph(arm, 0.15, flesh, 0, -0.44, 0.62);
    hand.rotation.x = 0;
  }
  // shoulder spikes
  cone(body, 0.1, 0.32, rag, -0.5, 1.92, 0.05);
  cone(body, 0.1, 0.32, rag, 0.5, 1.92, 0.05);
}

// ---------------------------------------------------------------------------
// NPCs, stations, houses
// ---------------------------------------------------------------------------

export function createNpcModel(npc) {
  const meta = NPC_ROLE_META[npc.role] || NPC_ROLE_META.quest;
  if (npc.role === 'board') {
    const g = new THREE.Group();
    const wood = M(0x5f4630);
    const woodLight = M(0x8a6a42);
    const paper = M(0xf2e6c2, em(0xf2e6c2, 0.12));
    const ink = M(0x3a2a20);
    box(g, 0.16, 2.1, 0.16, wood, -0.95, 1.05, 0);
    box(g, 0.16, 2.1, 0.16, wood, 0.95, 1.05, 0);
    box(g, 2.25, 1.2, 0.14, woodLight, 0, 1.75, 0);
    box(g, 2.36, 0.14, 0.2, wood, 0, 2.42, 0);
    for (const [x, y, r] of [
      [-0.62, 1.95, -0.08],
      [-0.05, 1.85, 0.05],
      [0.55, 1.98, 0.1],
      [0.35, 1.55, -0.05],
      [-0.5, 1.55, 0.04],
    ]) {
      const sheet = box(g, 0.42, 0.5, 0.04, paper, x, y, 0.09);
      sheet.rotation.z = r;
      const line1 = box(g, 0.26, 0.04, 0.02, ink, x, y + 0.1, 0.12);
      line1.rotation.z = r;
      const line2 = box(g, 0.2, 0.04, 0.02, ink, x, y - 0.02, 0.12);
      line2.rotation.z = r;
    }
    const emblem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 0),
      new THREE.MeshStandardMaterial({ color: meta.color, emissive: meta.color, emissiveIntensity: 0.9, flatShading: true }),
    );
    emblem.position.set(0, 3.08, 0);
    g.add(emblem);
    g.userData.emblem = emblem;
    tagAll(g);
    return g;
  }
  const roleColors = {
    quest: { robe: 0xd9b45a, trim: 0xfef3c7, hood: false, helm: false },
    vendor: { robe: 0x4f8f5a, trim: 0xd9f99d, hood: false, helm: false },
    banker: { robe: 0x3f6fa8, trim: 0xbfdbfe, hood: false, helm: false },
    flight: { robe: 0xa84a3f, trim: 0xfecaca, hood: true, helm: false },
  };
  const rc = roleColors[npc.role] || roleColors.quest;
  const isFlight = npc.role === 'flight';
  const model = buildHumanoid({
    skin: npc.role === 'banker' ? 0xe0b18a : 0xd8a878,
    armor: rc.robe,
    trim: rc.trim,
    pants: new THREE.Color(rc.robe).multiplyScalar(0.6).getHex(),
    boots: 0x2a2530,
    robe: true,
    hood: rc.hood,
    helm: rc.helm,
    cape: isFlight,
    staff: npc.role === 'quest' || npc.role === 'banker',
    shoulders: npc.role === 'banker',
    scale: 1.02,
  });
  // role marker: small floating emblem above head
  const icon = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.16, 0),
    new THREE.MeshStandardMaterial({ color: meta.color, emissive: meta.color, emissiveIntensity: 0.9, flatShading: true }),
  );
  icon.position.set(0, 3.05, 0);
  model.add(icon);
  model.userData.emblem = icon;
  tagAll(model);
  return model;
}

export function createStationModel(station) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  g.userData.body = body;
  if (station.kind === 'furnace') {
    const stone = M(0x5f6068, { roughness: 0.95 });
    const dark = M(0x2f3038);
    box(body, 1.9, 1.7, 1.6, stone, 0, 0.85, 0);
    box(body, 0.9, 1.2, 0.9, dark, 0, 2.0, -0.25);
    box(body, 1.2, 0.2, 1.2, dark, 0, 2.66, -0.25);
    // glowing mouth
    const mouth = box(body, 0.9, 0.7, 0.12, M(0xff8a2e, em(0xff8a2e, 1.5)), 0, 0.62, 0.82);
    void mouth;
    box(body, 0.5, 0.16, 0.16, M(0xffd166, em(0xffd166, 1.8)), 0, 0.4, 0.86);
    // coals
    box(body, 1.6, 0.22, 0.5, dark, 0, 1.8, 0.7);
  } else if (station.kind === 'anvil') {
    const metal = M(0x4a4f58, { metalness: 0.5, roughness: 0.5 });
    const wood = M(0x5a3f2a);
    cyl(body, 0.55, 0.62, 0.55, wood, 0, 0.28, 0);
    box(body, 0.6, 0.34, 0.46, metal, 0, 0.7, 0);
    box(body, 1.15, 0.22, 0.44, metal, 0, 0.96, 0);
    const horn = cone(body, 0.2, 0.55, metal, 0.7, 0.96, 0);
    horn.rotation.z = -Math.PI / 2;
    box(body, 0.7, 0.1, 0.3, metal, -0.2, 0.86, 0);
  } else {
    // cooking fire
    const stone = M(0x6a6a72);
    const wood = M(0x5a3f2a);
    const flames = [];
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2;
      sph(body, 0.2, stone, Math.cos(a) * 0.72, 0.12, Math.sin(a) * 0.72, 1.1, 0.8, 1.1);
    }
    for (let i = 0; i < 3; i += 1) {
      const log = cyl(body, 0.11, 0.13, 1.25, wood, 0, 0.26, 0);
      log.rotation.z = Math.PI / 2 - 0.35;
      log.rotation.y = (i / 3) * Math.PI;
    }
    // spit + pot
    const spitMat = M(0x3a3038);
    cyl(body, 0.05, 0.05, 1.9, spitMat, 0, 0.9, 0).rotation.z = Math.PI / 2;
    cyl(body, 0.07, 0.07, 1.0, spitMat, -0.7, 0.5, 0).rotation.z = 0.2;
    cyl(body, 0.07, 0.07, 1.0, spitMat, 0.7, 0.5, 0).rotation.z = -0.2;
    for (let i = 0; i < 3; i += 1) {
      const flame = mesh(body, coneG(0.26 - i * 0.05, 0.75 - i * 0.12, 6), M(i === 0 ? 0xff6b2e : i === 1 ? 0xffb02e : 0xffe066, em(i === 0 ? 0xff6b2e : 0xffb02e, 1.6)), (i - 1) * 0.18, 0.62 + i * 0.06, (i % 2) * 0.1 - 0.05);
      flames.push(flame);
    }
    body.userData.flames = flames;
  }
  tagAll(g);
  return g;
}

export function createHouseModel(seed = 1, opts = {}) {
  const { size = 1, roofColor = 0x7a3f2e, wallColor = 0xc9b48a, tower = false } = opts;
  const g = new THREE.Group();
  const wall = M(wallColor, { roughness: 0.95 });
  const roof = M(roofColor, { roughness: 0.9 });
  const wood = M(0x4f3724);
  const glass = M(0xffd98a, em(0xffd98a, 1.1));
  const w = 5.2 * size;
  const h = 3.2 * size;
  const d = 4.2 * size;
  box(g, w, h, d, wall, 0, h / 2, 0);
  // roof pyramid
  const r = mesh(g, coneG(4.3 * size, 2.4 * size, 4), roof, 0, h + 1.2 * size, 0);
  r.rotation.y = Math.PI / 4;
  // timber framing
  box(g, w + 0.1, 0.18, 0.18, wood, 0, h, d / 2);
  box(g, 0.18, h, 0.18, wood, -w / 2, h / 2, d / 2);
  box(g, 0.18, h, 0.18, wood, w / 2, h / 2, d / 2);
  // door
  box(g, 1.0 * size, 1.8 * size, 0.14, wood, 0, 0.9 * size, d / 2 + 0.02);
  sph(g, 0.07, M(0xffd166), 0.3 * size, 0.9 * size, d / 2 + 0.11);
  // windows
  box(g, 0.7 * size, 0.7 * size, 0.12, glass, -w * 0.3, h * 0.62, d / 2 + 0.02);
  box(g, 0.7 * size, 0.7 * size, 0.12, glass, w * 0.3, h * 0.62, d / 2 + 0.02);
  box(g, 0.12, 0.7 * size, 0.7 * size, glass, w / 2 + 0.02, h * 0.62, 0);
  // chimney
  box(g, 0.55, 2.0 * size, 0.55, M(0x6a6a72), w * 0.28, h + 1.2 * size, -d * 0.15);
  if (tower) {
    const t = cyl(g, 1.5, 1.8, 7.5, M(0x9a9488, { roughness: 0.95 }), -w * 0.7, 3.75, -d * 0.3);
    void t;
    const tr = mesh(g, coneG(2.2, 2.6, 6), roof, -w * 0.7, 8.8, -d * 0.3);
    void tr;
    box(g, 0.7, 0.9, 0.15, glass, -w * 0.7, 5.8, -d * 0.3 + 1.6);
    const flag = box(g, 0.07, 1.6, 0.07, wood, -w * 0.7, 10.8, -d * 0.3);
    void flag;
    box(g, 1.2, 0.7, 0.06, M(0x3f7fb8), -w * 0.7 + 0.62, 11.2, -d * 0.3);
  }
  void seed;
  tagAll(g);
  return g;
}

// ---------------------------------------------------------------------------
// Resource node models
// ---------------------------------------------------------------------------

const TREE_LOOK = {
  oak: { trunk: 0x6b4a2f, leaf: [0x4f8f3a, 0x5fa044, 0x3f7a35] },
  willow: { trunk: 0x6b5a3a, leaf: [0x7fb069, 0x94c47a, 0x5f9a55] },
  maple: { trunk: 0x5f4530, leaf: [0xe0863a, 0xd96b2b, 0xc49a3a] },
  yew: { trunk: 0x4a3a2c, leaf: [0x2f6b45, 0x3b7d52, 0x275c3b] },
  magic: { trunk: 0x3a4f5a, leaf: [0x3f8fa8, 0x7dd3fc, 0x5b6fd6] },
  frostbark: { trunk: 0x5b6f8a, leaf: [0xdceeff, 0xb9d6f2, 0x8fb8dd] },
};

export function createNodeModel(node) {
  const def = NODE_TYPES[node.type];
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  g.userData.body = body;

  if (def.kind === 'tree') {
    const key = node.type.replace('tree_', '');
    const look = TREE_LOOK[key] || TREE_LOOK.oak;
    const trunkMat = M(look.trunk);
    const trunk = mesh(body, cylG(0.3, 0.48, 3.0, 7), trunkMat, 0, 1.5, 0);
    void trunk;
    // roots
    for (let i = 0; i < 3; i += 1) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      const root = cone(body, 0.2, 0.7, trunkMat, Math.cos(a) * 0.45, 0.18, Math.sin(a) * 0.45);
      root.rotation.z = Math.cos(a) * 0.9;
      root.rotation.x = -Math.sin(a) * 0.9;
    }
    const leafMats = look.leaf.map((c) => M(c, key === 'magic' ? em(c, 0.25) : {}));
    if (key === 'frostbark') {
      // snowy pine
      for (let i = 0; i < 4; i += 1) {
        const coneM = mesh(body, coneG(1.5 - i * 0.26, 1.7, 7), leafMats[i % 3], 0, 3.0 + i * 1.0, 0);
        void coneM;
      }
      const top = cone(body, 0.28, 0.9, M(0xffffff), 0, 7.1, 0);
      void top;
    } else {
      sph(body, 1.55, leafMats[0], 0, 4.1, 0, 1.15, 0.95, 1.15);
      sph(body, 1.15, leafMats[1], 0.85, 4.9, 0.2, 1.0, 0.9, 1.0);
      sph(body, 1.05, leafMats[2], -0.75, 4.6, -0.35, 1.0, 0.95, 1.0);
      sph(body, 0.95, leafMats[1], 0.1, 5.4, -0.15, 1.0, 0.9, 1.0);
      sph(body, 0.85, leafMats[0], -0.35, 3.6, 0.85);
      if (key === 'willow') {
        // hanging fronds
        for (let i = 0; i < 5; i += 1) {
          const a = (i / 5) * Math.PI * 2;
          const frond = cone(body, 0.16, 1.6, leafMats[1], Math.cos(a) * 1.35, 3.1, Math.sin(a) * 1.35);
          frond.rotation.x = Math.PI;
        }
      }
      if (key === 'magic') {
        for (let i = 0; i < 5; i += 1) {
          const a = i * 1.7;
          sph(body, 0.14, M(0xe0f7ff, em(0xbae6fd, 2.0)), Math.cos(a) * 1.4, 4.1 + Math.sin(a * 1.3) * 1.1, Math.sin(a) * 1.4);
        }
      }
      if (key === 'maple') {
        for (let i = 0; i < 6; i += 1) {
          const a = i * 1.1;
          const leaf = box(body, 0.28, 0.06, 0.28, M(0xf59e0b, em(0xf59e0b, 0.25)), Math.cos(a) * 1.2, 3.3 + (i % 3) * 0.5, Math.sin(a) * 1.2);
          leaf.rotation.y = a * 2;
        }
      }
    }
  } else if (def.kind === 'ore') {
    const rockMat = M(0x767a82, { roughness: 0.95 });
    const rockDark = M(0x5a5d66, { roughness: 0.95 });
    const accent = new THREE.Color(def.accent).getHex();
    const crystalMat = M(accent, { emissive: accent, emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.2 });
    sph(body, 0.95, rockMat, 0, 0.48, 0, 1.15, 0.75, 1.0);
    sph(body, 0.66, rockDark, 0.72, 0.34, 0.3, 1.0, 0.8, 1.0);
    sph(body, 0.6, rockDark, -0.62, 0.3, -0.25, 1.0, 0.75, 1.0);
    for (let i = 0; i < 6; i += 1) {
      const a = i * 1.05 + 0.3;
      const dist = 0.15 + (i % 2) * 0.42;
      const c = mesh(body, octaG(0.28 + (i % 3) * 0.06), crystalMat, Math.cos(a) * dist, 0.9 + (i % 2) * 0.22, Math.sin(a) * dist);
      c.rotation.set(a * 0.7, a, a * 0.4);
      c.scale.y = 1.7;
    }
    const big = mesh(body, octaG(0.32), crystalMat, 0.1, 1.35, 0.05);
    big.scale.y = 2.0;
    big.rotation.z = 0.2;
  } else if (def.kind === 'herb') {
    const stemMat = M(0x3f8f3a);
    const flowerColor = new THREE.Color(def.color).getHex();
    const flowerMat = M(flowerColor, { emissive: flowerColor, emissiveIntensity: 0.35 });
    const leafMat = M(0x4fae4a);
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + 0.3;
      const x = Math.cos(a) * 0.32;
      const z = Math.sin(a) * 0.32;
      const stem = cyl(body, 0.025, 0.035, 0.62 + (i % 2) * 0.2, stemMat, x, 0.34, z);
      stem.rotation.z = x * 0.7;
      stem.rotation.x = -z * 0.7;
      sph(body, 0.17, flowerMat, x * 1.25, 0.68 + (i % 2) * 0.2, z * 1.25, 1, 0.8, 1);
      const leaf = box(body, 0.26, 0.04, 0.12, leafMat, x * 0.8, 0.28, z * 0.8);
      leaf.rotation.y = a;
      leaf.rotation.z = 0.35;
    }
    sph(body, 0.14, flowerMat, 0, 0.9, 0, 1, 0.9, 1);
  } else if (def.kind === 'chest') {
    const wood = M(0x7a4f28, { roughness: 0.85 });
    const woodDark = M(0x5a3a1e, { roughness: 0.85 });
    const gold = M(0xd9b45a, { metalness: 0.45, roughness: 0.4 });
    const glowColor = new THREE.Color(def.accent).getHex();
    const dark = M(0x2a1c12);
    box(body, 1.3, 0.7, 0.85, wood, 0, 0.42, 0);
    box(body, 1.34, 0.16, 0.89, gold, 0, 0.8, 0);
    const lid = mesh(body, cylG(0.42, 0.42, 1.3, 10), woodDark, 0, 0.92, 0);
    lid.rotation.z = Math.PI / 2;
    lid.scale.set(1, 1, 0.92);
    for (const x of [-0.4, 0.4]) {
      box(body, 0.14, 0.98, 0.92, gold, x, 0.9, 0);
    }
    box(body, 0.17, 0.24, 0.08, gold, 0, 0.6, 0.45);
    sph(body, 0.06, dark, 0, 0.58, 0.51);
    // little sparkle hovering above the lock
    sph(body, 0.11, M(glowColor, em(glowColor, 1.5)), 0.46, 1.42, 0.18);
    const halo = mesh(body, torusG(0.24, 0.03, 5, 14), M(glowColor, em(glowColor, 0.8)), 0.46, 1.42, 0.18);
    halo.rotation.x = Math.PI / 2;
    g.userData.sparkle = halo;
  } else if (def.kind === 'dig') {
    const mound = M(0xc2a36a, { roughness: 1 });
    const stone = M(0xa8987a, { roughness: 1 });
    sph(body, 1.0, mound, 0, 0.2, 0, 1.25, 0.42, 1.15);
    // broken pillars
    const p1 = cyl(body, 0.2, 0.24, 1.1, stone, -0.55, 0.55, -0.2);
    p1.rotation.z = 0.12;
    const p2 = cyl(body, 0.18, 0.22, 0.65, stone, 0.5, 0.36, 0.25);
    p2.rotation.z = -0.25;
    // glowing rune ring
    const runeMat = M(0xfde68a, em(0xfde68a, 0.9));
    const ring = mesh(body, torusG(0.5, 0.035, 5, 20), runeMat, 0.05, 0.44, 0.05);
    ring.rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i += 1) {
      const a = i * 2.1;
      const coin = mesh(body, octaG(0.13), M(0xffd166, em(0xffd166, 0.8)), Math.cos(a) * 0.72, 0.3, Math.sin(a) * 0.72);
      coin.scale.y = 0.4;
    }
  } else {
    // fishing spot
    const color = new THREE.Color(def.accent).getHex();
    const rippleMat = new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false });
    const ring1 = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 24), rippleMat);
    ring1.rotation.x = -Math.PI / 2;
    ring1.position.y = 0.06;
    body.add(ring1);
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.9, 0.98, 24), rippleMat.clone());
    ring2.material.opacity = 0.35;
    ring2.rotation.x = -Math.PI / 2;
    ring2.position.y = 0.05;
    body.add(ring2);
    // bobber
    sph(body, 0.14, M(0xfef2f2), 0.1, 0.16, 0.1);
    sph(body, 0.07, M(0xef4444, em(0xef4444, 0.4)), 0.1, 0.28, 0.1);
    // splash sparkle
    sph(body, 0.18, M(color, em(color, 1.0)), -0.2, 0.14, -0.15, 1.2, 0.4, 1.2);
    g.userData.ripples = [ring1, ring2];
  }

  g.scale.setScalar(node.scale || 1);
  tagAll(g);
  return g;
}

// ---------------------------------------------------------------------------
// Misc props
// ---------------------------------------------------------------------------

export function createCloudModel(rng) {
  const g = new THREE.Group();
  const cloudMat = M(0xffffff, { transparent: true, opacity: 0.82, roughness: 1 });
  const n = 4 + Math.floor(rng() * 3);
  for (let i = 0; i < n; i += 1) {
    const r = 4 + rng() * 5;
    sph(g, r, cloudMat, (i - n / 2) * 5 + rng() * 2, rng() * 2, rng() * 4 - 2, 1.4, 0.55, 1.0);
  }
  g.traverse((c) => {
    if (c.isMesh) c.renderOrder = -1;
  });
  return g;
}

export function createFlightRoost() {
  const g = new THREE.Group();
  const wood = M(0x5a3f2a);
  const stone = M(0x7a7f88);
  cyl(g, 1.4, 1.7, 0.5, stone, 0, 0.25, 0);
  cyl(g, 0.24, 0.32, 3.2, wood, 0, 1.85, 0);
  // platform
  cyl(g, 1.5, 1.4, 0.18, wood, 0, 3.5, 0);
  // rail posts
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    cyl(g, 0.06, 0.06, 0.7, wood, Math.cos(a) * 1.35, 3.9, Math.sin(a) * 1.35);
  }
  // little gryphon statue
  const bronze = M(0xb08d57, { metalness: 0.4, roughness: 0.5 });
  box(g, 0.5, 0.55, 0.7, bronze, 0, 4.2, 0);
  box(g, 0.3, 0.55, 0.32, bronze, 0, 4.65, 0.35);
  box(g, 0.22, 0.18, 0.3, M(0xd9b45a), 0, 4.8, 0.55);
  const wl = box(g, 0.1, 0.7, 0.9, bronze, -0.36, 4.45, -0.1);
  const wr = box(g, 0.1, 0.7, 0.9, bronze, 0.36, 4.45, -0.1);
  wl.rotation.z = 0.5;
  wr.rotation.z = -0.5;
  tagAll(g);
  return g;
}

export function createBankChest() {
  const g = new THREE.Group();
  const wood = M(0x6b4526);
  const gold = M(0xd9b45a, { metalness: 0.45, roughness: 0.4 });
  box(g, 1.4, 0.7, 0.9, wood, 0, 0.45, 0);
  box(g, 1.46, 0.24, 0.96, gold, 0, 0.86, 0);
  box(g, 0.18, 0.26, 0.08, gold, 0, 0.6, 0.48);
  sph(g, 0.07, M(0x1b1a22), 0, 0.6, 0.55);
  tagAll(g);
  return g;
}
