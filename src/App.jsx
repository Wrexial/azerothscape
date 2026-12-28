import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as engine from './game/engine.js';
import { assignKeybind, getKeybinds, keyActionMap, normalizeKey, resetKeybinds as resetKeybindsToDefault, unbindKeybind } from './game/keybinds.js';
import { NPC_BY_ID, STATION_BY_ID } from './game/world.js';
import { WorldRenderer } from './three/scene.js';
import CreateScreen from './components/CreateScreen.jsx';
import Hud from './components/Hud.jsx';
import GameModal from './components/Panels.jsx';
import { initAudio, playSound } from './audio.js';

const PANEL_ACTIONS = {
  panelInventory: 'inventory',
  panelSkills: 'skills',
  panelProfessions: 'professions',
  panelTalents: 'talents',
  panelCharacter: 'character',
  panelQuests: 'quests',
  panelMap: 'map',
  panelHelp: 'help',
  panelKeybinds: 'keybinds',
};

export default function App() {
  const stateRef = useRef(null);
  const rendererRef = useRef(null);
  const keysRef = useRef(new Set());
  const containerRef = useRef(null);
  const screenRef = useRef('create');
  const modalRef = useRef(null);

  const [loaded, setLoaded] = useState(false);
  const [screen, setScreen] = useState('create');
  const [modal, setModal] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [hadSave, setHadSave] = useState(false);
  const [, setHudTick] = useState(0);

  screenRef.current = screen;
  modalRef.current = modal;

  const bump = useCallback(() => {
    setHudTick((t) => (t + 1) % 1000000);
  }, []);

  // ---- Load saved game -----------------------------------------------------
  useEffect(() => {
    let saved = null;
    try {
      const raw = localStorage.getItem(engine.SAVE_KEY);
      if (raw) {
        saved = engine.deserializeGame(raw);
        if (saved) setHadSave(true);
      }
    } catch {
      saved = null;
    }
    if (saved) {
      stateRef.current = saved;
      setScreen('game');
    }
    setLoaded(true);
  }, []);

  // ---- Actions bound to the engine -----------------------------------------
  const actions = useMemo(() => {
    const bind =
      (fn) =>
      (...args) => {
        const s = stateRef.current;
        if (!s) return undefined;
        const r = fn(s, ...args);
        bump();
        return r;
      };
    return {
      castIndex: (index) => {
        const s = stateRef.current;
        if (!s) return;
        const hotbar = engine.getHotbar(s);
        const ab = hotbar[index];
        if (!ab) return;
        engine.castAbility(s, ab.id);
        bump();
      },
      castAbility: bind(engine.castAbility),
      useItem: bind(engine.useItem),
      equipItem: bind(engine.equipItem),
      unequipItem: bind(engine.unequipItem),
      sellItem: bind(engine.sellItem),
      sellRelics: bind(engine.sellRelics),
      buyItem: bind(engine.buyItem),
      depositItem: bind(engine.depositItem),
      depositAllMaterials: bind(engine.depositAllMaterials),
      withdrawItem: bind(engine.withdrawItem),
      craft: bind(engine.craft),
      disenchant: bind(engine.disenchant),
      acceptQuest: bind(engine.acceptQuest),
      chooseSpec: bind(engine.chooseSpec),
      spendTalent: bind(engine.spendTalent),
      toggleMount: bind(engine.toggleMount),
      hearthstone: bind(engine.hearthstone),
      quickUseFood: bind(engine.quickUseFood),
      quickUsePotion: bind(engine.quickUsePotion),
      selectNearestMob: bind(engine.selectNearestMob),
      fastTravel: bind(engine.fastTravel),
      releaseSpirit: bind(engine.releaseSpirit),
      toggleSound: () => {
        const s = stateRef.current;
        if (!s) return;
        s.settings.sound = !(s.settings.sound !== false);
        bump();
      },
      setBarPosition: (pos) => {
        const s = stateRef.current;
        if (!s || !pos) return;
        s.settings.barPosition = { xPct: pos.xPct, yPct: pos.yPct };
        bump();
      },
      resetBarPosition: () => {
        const s = stateRef.current;
        if (!s) return;
        s.settings.barPosition = null;
        bump();
      },
      assignKeybind: (actionId, token) => {
        const s = stateRef.current;
        if (!s) return { ok: false };
        const result = assignKeybind(s.settings.keybinds || {}, actionId, token);
        if (result.ok) {
          s.settings.keybinds = result.keybinds;
          bump();
        }
        return result;
      },
      unbindKeybind: (actionId) => {
        const s = stateRef.current;
        if (!s) return;
        s.settings.keybinds = unbindKeybind(s.settings.keybinds || {}, actionId);
        bump();
      },
      resetKeybinds: () => {
        const s = stateRef.current;
        if (!s) return;
        s.settings.keybinds = resetKeybindsToDefault();
        bump();
      },
      newCharacter: () => {
        try {
          localStorage.removeItem(engine.SAVE_KEY);
        } catch {
          /* ignore */
        }
        stateRef.current = null;
        keysRef.current.clear();
        setModal(null);
        setToasts([]);
        setHadSave(false);
        setScreen('create');
      },
    };
  }, [bump]);

  const openModal = useCallback((type, data) => {
    const s = stateRef.current;
    if (s) engine.setInput(s, 0, 0);
    keysRef.current.clear();
    setModal({ type, data });
    playSound('click');
  }, []);

  const closeModal = useCallback(() => setModal(null), []);

  function drainToasts(s) {
    const now = Date.now();
    if (s.toasts && s.toasts.length) {
      const incoming = s.toasts.splice(0).map((t) => ({ ...t, expires: now + 4800 }));
      for (const t of incoming) {
        if (t.kind === 'quest' || t.kind === 'levelup') playSound('quest');
      }
      setToasts((prev) => [...prev, ...incoming].slice(-3));
    }
    setToasts((prev) => {
      const next = prev.filter((t) => t.expires > now);
      return next.length === prev.length ? prev : next;
    });
  }

  // ---- Create character ------------------------------------------------------
  const startGame = useCallback(
    ({ name, race, className }) => {
      initAudio();
      const seed = ((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
      const s = engine.createGame({ name, race, className, seed });
      stateRef.current = s;
      keysRef.current.clear();
      setModal(null);
      setToasts([]);
      setScreen('game');
    },
    [],
  );

  // ---- World interaction callback -------------------------------------------
  const handleWorldInteract = useCallback(
    (kind, id) => {
      const s = stateRef.current;
      if (!s || s.dead) return;
      if (kind === 'node') {
        engine.interactNode(s, id);
        bump();
      } else if (kind === 'mob') {
        engine.interactMob(s, id);
        bump();
      } else if (kind === 'npc') {
        const npc = NPC_BY_ID[id];
        if (!npc) return;
        playSound('click');
        if (npc.role === 'quest' || npc.role === 'board') setModal({ type: 'npc', data: id });
        else if (npc.role === 'vendor') setModal({ type: 'vendor' });
        else if (npc.role === 'banker') setModal({ type: 'bank' });
        else if (npc.role === 'flight') setModal({ type: 'map' });
      } else if (kind === 'station') {
        const st = STATION_BY_ID[id];
        playSound('click');
        setModal({ type: 'professions', data: st?.kind === 'fire' ? 'cooking' : 'smithing' });
      }
    },
    [bump],
  );

  // ---- Keyboard controls ------------------------------------------------------
  useEffect(() => {
    const onKeyDown = (e) => {
      const s = stateRef.current;
      if (!s || screenRef.current !== 'game') return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
      const token = normalizeKey(e.key);
      if (token === 'escape') {
        if (modalRef.current) {
          setModal(null);
          e.preventDefault();
        }
        return;
      }
      if (modalRef.current) return;
      if (token === null) return;

      // Reserved movement keys are always tracked as held keys.
      if (token === 'w' || token === 'a' || token === 's' || token === 'd') {
        keysRef.current.add(token);
        return;
      }
      const kb = getKeybinds(s);

      // Hold-to-rotate camera keys (default Q / E, remappable).
      if (token === kb.cameraLeft || token === kb.cameraRight) {
        keysRef.current.add(token);
        e.preventDefault();
        return;
      }
      if (e.repeat) return;

      const action = keyActionMap(kb)[token];
      if (!action) return;

      if (action.startsWith('ability')) {
        const idx = Number(action.slice('ability'.length));
        const ab = engine.getHotbar(s)[idx];
        if (ab) engine.castAbility(s, ab.id);
        e.preventDefault();
        bump();
        return;
      }
      switch (action) {
        case 'mount':
          engine.toggleMount(s);
          bump();
          e.preventDefault();
          return;
        case 'hearthstone':
          engine.hearthstone(s);
          bump();
          e.preventDefault();
          return;
        case 'food':
          engine.quickUseFood(s);
          bump();
          e.preventDefault();
          return;
        case 'potion':
          engine.quickUsePotion(s);
          bump();
          e.preventDefault();
          return;
        case 'target':
          engine.selectNearestMob(s);
          bump();
          e.preventDefault();
          return;
        default:
          break;
      }
      const panel = PANEL_ACTIONS[action];
      if (panel) {
        e.preventDefault();
        openModal(panel);
      }
    };
    const onKeyUp = (e) => {
      const token = normalizeKey(e.key);
      if (token) keysRef.current.delete(token);
    };
    const onBlur = () => {
      keysRef.current.clear();
      const s = stateRef.current;
      if (s) engine.setInput(s, 0, 0);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [bump, openModal]);

  // ---- Renderer + main loop ---------------------------------------------------
  useEffect(() => {
    if (screen !== 'game') return;
    const state = stateRef.current;
    const el = containerRef.current;
    if (!state || !el) return;

    const renderer = new WorldRenderer(el, {
      onInteract: handleWorldInteract,
      onGroundClick: (x, z) => {
        const s = stateRef.current;
        if (!s) return;
        engine.moveTo(s, x, z);
      },
      onSound: (kind) => {
        const s = stateRef.current;
        if (s && s.settings.sound !== false) playSound(kind);
      },
    });
    rendererRef.current = renderer;
    // Debug / automation handle (used by the smoke test and handy in devtools).
    window.__AZ__ = { state: () => stateRef.current, renderer, engine };

    let raf = 0;
    let last = performance.now();
    let frame = 0;
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const s = stateRef.current;
      if (!s) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;

      const keys = keysRef.current;
      // Hold-to-rotate camera keys follow the current keybinds.
      if (!modalRef.current) {
        const kb = getKeybinds(s);
        renderer.rotateInput.left = Boolean(kb.cameraLeft) && keys.has(kb.cameraLeft);
        renderer.rotateInput.right = Boolean(kb.cameraRight) && keys.has(kb.cameraRight);
      } else {
        renderer.rotateInput.left = false;
        renderer.rotateInput.right = false;
      }

      // Camera-relative WASD movement
      if (!modalRef.current) {
        let kx = 0;
        let kz = 0;
        if (keys.has('w')) kz += 1;
        if (keys.has('s')) kz -= 1;
        if (keys.has('d')) kx += 1;
        if (keys.has('a')) kx -= 1;
        if (kx !== 0 || kz !== 0) {
          const yaw = renderer.getYaw();
          const fx = -Math.sin(yaw);
          const fz = -Math.cos(yaw);
          const rx = Math.cos(yaw);
          const rz = -Math.sin(yaw);
          engine.setInput(s, fx * kz + rx * kx, fz * kz + rz * kx);
        } else {
          engine.setInput(s, 0, 0);
        }
      } else {
        engine.setInput(s, 0, 0);
      }

      engine.update(s, dt);
      renderer.frame(s, dt);

      frame += 1;
      if (frame % 6 === 0) {
        drainToasts(s);
        bump();
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      renderer.dispose();
      rendererRef.current = null;
      delete window.__AZ__;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  // ---- Autosave ----------------------------------------------------------------
  useEffect(() => {
    if (screen !== 'game') return;
    const save = () => {
      const s = stateRef.current;
      if (!s) return;
      try {
        localStorage.setItem(engine.SAVE_KEY, JSON.stringify(engine.serializeGame(s)));
      } catch {
        /* quota / private mode — ignore */
      }
    };
    const id = setInterval(save, 4000);
    const onHide = () => {
      if (document.visibilityState === 'hidden') save();
    };
    window.addEventListener('beforeunload', save);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      clearInterval(id);
      window.removeEventListener('beforeunload', save);
      document.removeEventListener('visibilitychange', onHide);
      save();
    };
  }, [screen]);

  // ---- First gesture audio unlock ----------------------------------------------
  useEffect(() => {
    const unlock = () => initAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  if (!loaded) {
    return (
      <div className="loading-screen">
        <div className="loading-sigil">⚔</div>
        <p>Summoning Azeroth...</p>
      </div>
    );
  }

  if (screen !== 'game' || !stateRef.current) {
    return <CreateScreen onStart={startGame} hasSave={hadSave} />;
  }

  const state = stateRef.current;

  return (
    <div className="game-root">
      <div ref={containerRef} className="scene-container" />
      <Hud state={state} actions={actions} openModal={openModal} toasts={toasts} />
      {modal && (
        <GameModal
          key={modal.type + (modal.data || '')}
          modal={modal}
          state={state}
          actions={actions}
          close={closeModal}
          openModal={openModal}
        />
      )}
    </div>
  );
}
