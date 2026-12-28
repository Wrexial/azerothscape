import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_KEYBINDS,
  KEYBIND_ACTIONS,
  KEYBIND_GROUPS,
  assignKeybind,
  defaultKeybinds,
  getKeybinds,
  keyActionMap,
  keyLabel,
  normalizeBarPosition,
  normalizeKey,
  normalizeKeybinds,
  resetKeybinds,
  unbindKeybind,
} from '../src/game/keybinds.js';
import * as engine from '../src/game/engine.js';

test('default keybinds cover all 28 actions with unique keys', () => {
  assert.equal(KEYBIND_ACTIONS.length, 28);
  assert.equal(Object.keys(DEFAULT_KEYBINDS).length, 28);
  const tokens = Object.values(DEFAULT_KEYBINDS);
  assert.equal(new Set(tokens).size, tokens.length, 'no duplicate default keys');
  assert.equal(DEFAULT_KEYBINDS.ability0, '1');
  assert.equal(DEFAULT_KEYBINDS.ability11, '=');
  assert.equal(DEFAULT_KEYBINDS.mount, 'z');
  assert.equal(DEFAULT_KEYBINDS.target, 'tab');
  assert.equal(DEFAULT_KEYBINDS.cameraLeft, 'q');
  assert.equal(DEFAULT_KEYBINDS.cameraRight, 'e');
  assert.equal(DEFAULT_KEYBINDS.panelKeybinds, 'b');
  for (const group of ['Spell Bar', 'Utility', 'Camera', 'Panels']) assert.ok(KEYBIND_GROUPS.includes(group));
  for (const action of KEYBIND_ACTIONS) {
    assert.ok(action.group && action.label && action.icon, `${action.id} incomplete`);
    assert.ok(DEFAULT_KEYBINDS[action.id] !== undefined, `${action.id} missing default`);
  }
  // Reset / default helpers return fresh copies
  const a = resetKeybinds();
  a.ability0 = 'x';
  assert.equal(DEFAULT_KEYBINDS.ability0, '1');
  assert.equal(defaultKeybinds().ability0, '1');
});

test('normalizeKey and keyLabel handle letters, special keys and modifiers', () => {
  assert.equal(normalizeKey(' '), 'space');
  assert.equal(normalizeKey('Spacebar'), 'space');
  assert.equal(normalizeKey('Tab'), 'tab');
  assert.equal(normalizeKey('Q'), 'q');
  assert.equal(normalizeKey('Escape'), 'escape');
  assert.equal(normalizeKey('ArrowUp'), 'arrowup');
  assert.equal(normalizeKey('Shift'), null);
  assert.equal(normalizeKey('Control'), null);
  assert.equal(normalizeKey('Alt'), null);
  assert.equal(normalizeKey('Meta'), null);
  assert.equal(normalizeKey(''), null);
  assert.equal(keyLabel('space'), 'Space');
  assert.equal(keyLabel('tab'), 'Tab');
  assert.equal(keyLabel('arrowup'), '↑');
  assert.equal(keyLabel('q'), 'Q');
  assert.equal(keyLabel('1'), '1');
  assert.equal(keyLabel('-'), '-');
  assert.equal(keyLabel('='), '=');
  assert.equal(keyLabel(null), '—');
});

test('assignKeybind swaps conflicting keys and rejects reserved keys', () => {
  const start = defaultKeybinds();
  // Bind ability0 to 'z' (currently Mount) -> Mount receives ability0's old key '1'.
  const res = assignKeybind(start, 'ability0', 'z');
  assert.equal(res.ok, true);
  assert.equal(res.displaced, 'mount');
  assert.equal(res.keybinds.ability0, 'z');
  assert.equal(res.keybinds.mount, '1');
  assert.equal(start.ability0, '1', 'input keybinds object is not mutated');
  const tokens = Object.values(res.keybinds).filter(Boolean);
  assert.equal(new Set(tokens).size, tokens.length, 'no duplicate after swap');

  for (const key of ['w', 'a', 's', 'd', 'escape', 'W', 'Escape']) {
    const bad = assignKeybind(start, 'ability1', key);
    assert.equal(bad.ok, false, `${key} should be reserved`);
    assert.equal(bad.reason, 'reserved');
    assert.equal(bad.keybinds, start);
  }
  assert.equal(assignKeybind(start, 'nope', 'r').ok, false);
  assert.equal(assignKeybind(start, 'ability1', '').ok, false);

  // Binding a free key doesn't displace anything.
  const free = assignKeybind(start, 'ability2', 'r');
  assert.equal(free.ok, true);
  assert.equal(free.displaced, null);
  assert.equal(free.keybinds.ability2, 'r');

  // Unbound actions are skipped by conflict search; their old (null) key is
  // swapped into the displaced action when they are involved.
  const unboundFood = unbindKeybind(start, 'food');
  assert.equal(unboundFood.food, null);
  const rebind = assignKeybind(unboundFood, 'potion', 'f');
  assert.equal(rebind.ok, true);
  assert.equal(rebind.displaced, null, 'food has no key to conflict with');
  assert.equal(rebind.keybinds.potion, 'f');
  assert.equal(rebind.keybinds.food, null);

  // cameraLeft takes 'f' (potion's key) -> potion receives cameraLeft's old 'q'.
  const chain = assignKeybind(rebind.keybinds, 'cameraLeft', 'f');
  assert.equal(chain.ok, true);
  assert.equal(chain.displaced, 'potion');
  assert.equal(chain.keybinds.cameraLeft, 'f');
  assert.equal(chain.keybinds.potion, 'q');
  const chainTokens = Object.values(chain.keybinds).filter(Boolean);
  assert.equal(new Set(chainTokens).size, chainTokens.length);

  // When an unbound action takes a key that is in use, the displaced action
  // inherits null (the unbound action's old key) rather than being left broken.
  const takeover = assignKeybind(unboundFood, 'food', 'z');
  assert.equal(takeover.ok, true);
  assert.equal(takeover.displaced, 'mount');
  assert.equal(takeover.keybinds.food, 'z');
  assert.equal(takeover.keybinds.mount, null);
  const takeoverTokens = Object.values(takeover.keybinds).filter(Boolean);
  assert.equal(new Set(takeoverTokens).size, takeoverTokens.length);
});

test('normalizeKeybinds migrates old saves and repairs invalid bindings', () => {
  const base = normalizeKeybinds(undefined);
  assert.deepEqual(base, DEFAULT_KEYBINDS);
  assert.deepEqual(normalizeKeybinds(null), DEFAULT_KEYBINDS);

  const migrated = normalizeKeybinds({
    ability0: 'r',
    mount: 'w', // reserved -> ignored, default kept
    food: null, // explicit unbound preserved
    cameraLeft: 'F1',
    potion: 'r', // duplicate of ability0 -> falls back to default 'g'
    unknownAction: 'p', // ignored
  });
  assert.equal(migrated.ability0, 'r');
  assert.equal(migrated.mount, DEFAULT_KEYBINDS.mount);
  assert.equal(migrated.food, null);
  assert.equal(migrated.cameraLeft, 'f1');
  assert.equal(migrated.potion, 'g');
  assert.equal(migrated.unknownAction, undefined);
  const tokens = Object.values(migrated).filter(Boolean);
  assert.equal(new Set(tokens).size, tokens.length);

  // Duplicate where the later action's default is already taken -> unbound.
  const dup = normalizeKeybinds({ ability0: '2', ability1: '2' });
  assert.equal(dup.ability0, '2');
  assert.equal(dup.ability1, null);
  // Invalid values keep defaults.
  const badTypes = normalizeKeybinds({ ability0: 7, ability1: 'x'.repeat(40), ability2: {}, ability3: 'Space' });
  assert.equal(badTypes.ability0, '1');
  assert.equal(badTypes.ability1, '2');
  assert.equal(badTypes.ability2, '3');
  assert.equal(badTypes.ability3, 'space');
  // Duplicate resolution resets the later action to a free default, otherwise unbinds it.
  const dupFree = normalizeKeybinds({ ability0: 'q' });
  assert.equal(dupFree.ability0, 'q');
  assert.equal(dupFree.cameraLeft, null, 'cameraLeft default q collides with ability0 and has no other default');
  const dupOther = normalizeKeybinds({ ability0: 'z' });
  assert.equal(dupOther.ability0, 'z');
  assert.equal(dupOther.mount, null, 'mount default z already taken, so mount unbinds');
});

test('keyActionMap routes tokens to actions and follows rebinds', () => {
  const map = keyActionMap(DEFAULT_KEYBINDS);
  assert.equal(map['1'], 'ability0');
  assert.equal(map['='], 'ability11');
  assert.equal(map['tab'], 'target');
  assert.equal(map['q'], 'cameraLeft');
  assert.equal(map['e'], 'cameraRight');
  assert.equal(map['b'], 'panelKeybinds');
  assert.equal(map['h'], 'panelHelp');
  assert.equal(map['w'], undefined, 'reserved movement keys are not actions');

  const custom = assignKeybind(defaultKeybinds(), 'ability0', 'z').keybinds;
  const cm = keyActionMap(custom);
  assert.equal(cm.z, 'ability0');
  assert.equal(cm['1'], 'mount');
  assert.equal(cm['-'], 'ability10');

  // Unbound actions disappear from the routing map.
  const unbound = unbindKeybind(defaultKeybinds(), 'mount');
  assert.equal(keyActionMap(unbound).z, undefined);
});

test('engine stores, saves and migrates keybinds and spell-bar position', () => {
  const s = engine.createGame({ name: 'Keys', race: 'human', className: 'monk', seed: 11 });
  assert.equal(s.settings.keybinds.ability0, '1');
  assert.equal(s.settings.keybinds.cameraLeft, 'q');
  assert.equal(s.settings.barPosition, null);
  assert.equal(getKeybinds(s), s.settings.keybinds);
  assert.equal(getKeybinds(null), DEFAULT_KEYBINDS);

  s.settings.keybinds = assignKeybind(s.settings.keybinds, 'ability0', 'r').keybinds;
  s.settings.barPosition = { xPct: 0.25, yPct: 0.7 };
  const loaded = engine.deserializeGame(JSON.stringify(engine.serializeGame(s)));
  assert.ok(loaded);
  assert.equal(loaded.settings.keybinds.ability0, 'r');
  assert.equal(loaded.settings.keybinds.mount, 'z');
  assert.deepEqual(loaded.settings.barPosition, { xPct: 0.25, yPct: 0.7 });

  // Old saves without keybinds / bar position get defaults while keeping other settings.
  const old = engine.serializeGame(s);
  old.settings = { sound: false };
  const oldLoaded = engine.deserializeGame(JSON.stringify(old));
  assert.equal(oldLoaded.settings.sound, false);
  assert.equal(oldLoaded.settings.keybinds.ability0, '1');
  assert.equal(oldLoaded.settings.keybinds.panelKeybinds, 'b');
  assert.equal(oldLoaded.settings.barPosition, null);

  // Invalid bar positions are discarded/clamped.
  assert.equal(normalizeBarPosition(null), null);
  assert.equal(normalizeBarPosition({ xPct: 'x', yPct: 0.5 }), null);
  assert.deepEqual(normalizeBarPosition({ xPct: 1.5, yPct: -0.2 }), { xPct: 1, yPct: 0 });
  assert.deepEqual(normalizeBarPosition({ xPct: '0.4', yPct: '0.8' }), { xPct: 0.4, yPct: 0.8 });
});
