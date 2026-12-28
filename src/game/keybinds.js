// Keybind configuration & helpers. Pure JS — no DOM, no React.
//
// Bindings live in `state.settings.keybinds` as a map of action id -> key token
// (lower-case `KeyboardEvent.key` value, with 'space' for the space bar and
// `null` for an unbound action). `state.settings.barPosition` stores the custom
// spell-bar position as viewport fractions ({ xPct, yPct }) or null for default.

export const RESERVED_KEYS = ['w', 'a', 's', 'd', 'escape'];

export const KEYBIND_GROUPS = ['Spell Bar', 'Utility', 'Panels', 'Camera'];

export const DEFAULT_KEYBINDS = {
  ability0: '1',
  ability1: '2',
  ability2: '3',
  ability3: '4',
  ability4: '5',
  ability5: '6',
  ability6: '7',
  ability7: '8',
  ability8: '9',
  ability9: '0',
  ability10: '-',
  ability11: '=',

  mount: 'z',
  hearthstone: 'x',
  food: 'f',
  potion: 'g',
  target: 'tab',

  cameraLeft: 'q',
  cameraRight: 'e',

  panelInventory: 'i',
  panelSkills: 'k',
  panelProfessions: 'p',
  panelTalents: 'n',
  panelCharacter: 'c',
  panelQuests: 'l',
  panelMap: 'm',
  panelHelp: 'h',
  panelKeybinds: 'b',
};

export const KEYBIND_ACTIONS = [
  ...Array.from({ length: 12 }, (_, i) => ({
    id: `ability${i}`,
    group: 'Spell Bar',
    label: `Ability Slot ${i + 1}`,
    icon: String(i + 1),
    desc: `Cast or use hotbar slot ${i + 1}`,
    slot: i,
  })),
  { id: 'mount', group: 'Utility', label: 'Mount / Dismount', icon: '🐎', desc: 'Summon your steed out of combat (level 20+)' },
  { id: 'hearthstone', group: 'Utility', label: 'Hearthstone', icon: '🏠', desc: 'Return to the Crossroads (2 min cooldown)' },
  { id: 'food', group: 'Utility', label: 'Eat Food / Bandage', icon: '🍣', desc: 'Quick-use the best food in your bag' },
  { id: 'potion', group: 'Utility', label: 'Drink Potion', icon: '🧪', desc: 'Quick-use the best potion or elixir in your bag' },
  { id: 'target', group: 'Utility', label: 'Target Nearest Enemy', icon: '🎯', desc: 'Select and approach the closest living monster' },
  { id: 'cameraLeft', group: 'Camera', label: 'Rotate Camera Left', icon: '🔄', desc: 'Hold to orbit the camera counter-clockwise', hold: true },
  { id: 'cameraRight', group: 'Camera', label: 'Rotate Camera Right', icon: '🔁', desc: 'Hold to orbit the camera clockwise', hold: true },
  { id: 'panelInventory', group: 'Panels', label: 'Inventory', icon: '🎒', desc: 'Open your bag, equipment and item details' },
  { id: 'panelSkills', group: 'Panels', label: 'Skills', icon: '📊', desc: 'Open the 21-skill overview' },
  { id: 'panelProfessions', group: 'Panels', label: 'Professions & Crafting', icon: '🔨', desc: 'Open crafting recipes' },
  { id: 'panelTalents', group: 'Panels', label: 'Specialization & Talents', icon: '🌟', desc: 'Choose a spec and spend talent points' },
  { id: 'panelCharacter', group: 'Panels', label: 'Character Sheet', icon: '🧙', desc: 'Open stats, gear and records' },
  { id: 'panelQuests', group: 'Panels', label: 'Quest Log', icon: '📜', desc: 'Open active and completed quests' },
  { id: 'panelMap', group: 'Panels', label: 'World Map & Flight Paths', icon: '🗺️', desc: 'Open the world map and fast travel' },
  { id: 'panelHelp', group: 'Panels', label: 'Help & Settings', icon: '❔', desc: 'Open help, settings and new-character options' },
  { id: 'panelKeybinds', group: 'Panels', label: 'Keybinds & Controls', icon: '⌨️', desc: 'Open this keybind configuration panel' },
];

export const KEYBIND_ACTION_MAP = Object.fromEntries(KEYBIND_ACTIONS.map((a) => [a.id, a]));

/** Normalize a KeyboardEvent.key value into a storage token (or null for modifiers). */
export function normalizeKey(key) {
  if (key === undefined || key === null) return null;
  if (key === ' ' || key === 'Spacebar') return 'space';
  if (key === 'Esc') return 'escape';
  const lower = String(key).toLowerCase();
  if (
    lower === '' ||
    lower === 'control' ||
    lower === 'shift' ||
    lower === 'alt' ||
    lower === 'meta' ||
    lower === 'capslock' ||
    lower === 'os' ||
    lower === 'dead' ||
    lower === 'unidentified' ||
    lower === 'process'
  ) {
    return null;
  }
  return lower;
}

/** Human-friendly label for a stored key token. */
export function keyLabel(token) {
  if (!token) return '—';
  const labels = {
    space: 'Space',
    tab: 'Tab',
    escape: 'Esc',
    enter: 'Enter',
    backspace: '⌫',
    delete: 'Del',
    insert: 'Ins',
    home: 'Home',
    end: 'End',
    pageup: 'PgUp',
    pagedown: 'PgDn',
    arrowup: '↑',
    arrowdown: '↓',
    arrowleft: '←',
    arrowright: '→',
    contextmenu: 'Menu',
    capslock: 'Caps',
  };
  if (labels[token]) return labels[token];
  if (token.length === 1) return token.toUpperCase();
  return token.charAt(0).toUpperCase() + token.slice(1);
}

export function defaultKeybinds() {
  return { ...DEFAULT_KEYBINDS };
}

/** Return a valid keybind map for a game state (never undefined). */
export function getKeybinds(state) {
  const kb = state?.settings?.keybinds;
  if (!kb || typeof kb !== 'object') return DEFAULT_KEYBINDS;
  return kb;
}

/** Merge saved bindings over defaults, dropping invalid entries and fixing duplicates. */
export function normalizeKeybinds(raw) {
  const out = defaultKeybinds();
  if (!raw || typeof raw !== 'object') return out;
  for (const action of KEYBIND_ACTIONS) {
    if (!(action.id in raw)) continue;
    const val = raw[action.id];
    if (val === null || val === '') {
      out[action.id] = null;
      continue;
    }
    if (typeof val !== 'string' || val.length > 24) continue;
    const token = val === ' ' ? 'space' : val.toLowerCase();
    if (RESERVED_KEYS.includes(token)) continue;
    out[action.id] = token;
  }
  // Resolve duplicate tokens deterministically: keep the first, restore the
  // later action's default if that default is still free, otherwise unbind it.
  const seen = new Set();
  for (const action of KEYBIND_ACTIONS) {
    const token = out[action.id];
    if (!token) continue;
    if (!seen.has(token)) {
      seen.add(token);
      continue;
    }
    const fallback = DEFAULT_KEYBINDS[action.id];
    if (fallback && !seen.has(fallback) && !RESERVED_KEYS.includes(fallback)) {
      out[action.id] = fallback;
      seen.add(fallback);
    } else {
      out[action.id] = null;
    }
  }
  return out;
}

/**
 * Bind `rawToken` to `actionId`. If another action already uses that key, the
 * two actions swap keys (the displaced action receives this action's old key,
 * which may be null). Reserved movement/escape keys are rejected.
 */
export function assignKeybind(keybinds, actionId, rawToken) {
  if (!KEYBIND_ACTION_MAP[actionId]) return { keybinds, ok: false, reason: 'unknown-action' };
  const token = rawToken === ' ' ? 'space' : String(rawToken || '').toLowerCase();
  if (!token) return { keybinds, ok: false, reason: 'empty' };
  if (RESERVED_KEYS.includes(token)) return { keybinds, ok: false, reason: 'reserved', token };
  const next = { ...defaultKeybinds(), ...(keybinds || {}) };
  const previous = next[actionId] ?? null;
  let displaced = null;
  for (const action of KEYBIND_ACTIONS) {
    if (action.id === actionId) continue;
    if (next[action.id] === token) {
      displaced = action.id;
      break;
    }
  }
  if (displaced) {
    next[displaced] = previous && !RESERVED_KEYS.includes(previous) ? previous : null;
    // Avoid creating a duplicate of the previous key.
    if (next[displaced]) {
      for (const action of KEYBIND_ACTIONS) {
        if (action.id === actionId || action.id === displaced) continue;
        if (next[action.id] === next[displaced]) next[action.id] = null;
      }
    }
  }
  next[actionId] = token;
  return { keybinds: next, ok: true, displaced };
}

/** Remove the binding for an action (action becomes unbound). */
export function unbindKeybind(keybinds, actionId) {
  if (!KEYBIND_ACTION_MAP[actionId]) return { ...defaultKeybinds(), ...(keybinds || {}) };
  return { ...defaultKeybinds(), ...(keybinds || {}), [actionId]: null };
}

export function resetKeybinds() {
  return defaultKeybinds();
}

/** Map key token -> action id, for routing keyboard events. */
export function keyActionMap(keybinds) {
  const map = {};
  const kb = keybinds || DEFAULT_KEYBINDS;
  for (const action of KEYBIND_ACTIONS) {
    const token = kb[action.id];
    if (token) map[token] = action.id;
  }
  return map;
}

/** Validate a stored spell-bar position. Returns { xPct, yPct } or null. */
export function normalizeBarPosition(pos) {
  if (!pos || typeof pos !== 'object') return null;
  const x = Number(pos.xPct);
  const y = Number(pos.yPct);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return {
    xPct: Math.max(0, Math.min(1, x)),
    yPct: Math.max(0, Math.min(1, y)),
  };
}
