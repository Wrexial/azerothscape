import { useEffect, useRef, useState } from 'react';
import * as engine from '../game/engine.js';
import { RACES, getSpec } from '../game/classes.js';
import { ITEMS } from '../game/items.js';
import { getKeybinds, keyLabel } from '../game/keybinds.js';
import { MOB_SPAWN_BY_ID, MOB_TYPES, NODE_BY_ID, NODE_TYPES, QUEST_BY_ID } from './hudImports.js';
import { Minimap } from './Minimap.jsx';

const SLOT_COUNT = 12;

function pct(cur, max) {
  if (!max || max <= 0) return 0;
  return Math.max(0, Math.min(100, (cur / max) * 100));
}

function fmt(n) {
  const v = Math.round(n || 0);
  if (v >= 1000000) return `${(v / 1000000).toFixed(1)}m`;
  if (v >= 10000) return `${(v / 1000).toFixed(1)}k`;
  return String(v);
}

function PlayerFrame({ state, openModal }) {
  const cls = engine.getClass(state);
  const st = engine.getStats(state);
  const resDef = engine.getResourceDef(state);
  const charInfo = engine.getCharInfo(state);
  const spec = state.spec ? getSpec(state.className, state.spec) : null;
  const race = RACES[state.race] || RACES.human;
  const hpPct = pct(state.hp, st.maxHp);
  const resPct = pct(state.resource, st.maxResource);
  return (
    <div className="unit-frame player-frame">
      <button className="portrait" style={{ borderColor: cls.color, boxShadow: `0 0 18px ${cls.color}55` }} onClick={() => openModal('character')} title="Character sheet (C)">
        <span>{cls.icon}</span>
        <i className="portrait-level">{state.level}</i>
      </button>
      <div className="frame-body">
        <div className="frame-top">
          <span className="unit-name">{state.name}</span>
          <span className="unit-tag" style={{ color: cls.color }}>
            {cls.name}
          </span>
        </div>
        <div className="bar hp">
          <i style={{ width: `${hpPct}%` }} />
          <span>
            {Math.ceil(state.hp)} / {fmt(st.maxHp)} HP
          </span>
        </div>
        <div className="bar resource">
          <i style={{ width: `${resPct}%`, background: `linear-gradient(90deg, ${resDef.color}cc, ${resDef.color})` }} />
          <span>
            {Math.floor(state.resource)} / {Math.round(st.maxResource)} {resDef.name}
          </span>
        </div>
        <div className="frame-sub">
          <span>
            {race.name} · {cls.role}
          </span>
          {spec && (
            <span className="spec-tag" onClick={() => openModal('talents')} role="button" tabIndex={0}>
              {spec.icon} {spec.name}
            </span>
          )}
        </div>
        {cls.combo && (
          <div className="combo-row" title={cls.comboName}>
            <span className="combo-label">{cls.comboName}</span>
            <div className="combo-pips">
              {Array.from({ length: cls.comboMax || 5 }).map((_, i) => (
                <i key={i} className={i < state.combo ? 'is-on' : ''}>
                  {cls.comboIcon}
                </i>
              ))}
            </div>
          </div>
        )}
        <div className="xp-mini" title={`Character XP ${Math.floor(charInfo.current)} / ${charInfo.needed}`}>
          <i style={{ width: `${charInfo.percent}%` }} />
        </div>
      </div>
    </div>
  );
}

function BuffsRow({ state }) {
  if (!state.buffs || state.buffs.length === 0) return null;
  return (
    <div className="buffs-row">
      {state.buffs.map((b) => (
        <div
          key={b.id}
          className={`buff-chip ${b.shield > 0 ? 'is-shield' : ''} ${b.hotHps > 0 ? 'is-hot' : ''}`}
          title={`${b.name} — ${Math.ceil(b.remaining)}s${b.shield > 0 ? ` · Shield ${Math.ceil(b.shield)}` : ''}`}
        >
          <span className="buff-icon">{b.icon}</span>
          <span className="buff-time">{Math.ceil(b.remaining)}s</span>
        </div>
      ))}
    </div>
  );
}

function TargetFrame({ state }) {
  const target = engine.getTargetMob(state);
  if (!target) return null;
  const spawn = MOB_SPAWN_BY_ID[state.targetId];
  const def = spawn ? MOB_TYPES[spawn.type] : null;
  if (!def) return null;
  const hpPct = pct(target.hp, target.maxHp);
  return (
    <div className={`unit-frame target-frame ${def.elite ? 'is-elite' : ''}`}>
      <div className="portrait target-portrait" style={{ borderColor: def.elite ? '#ffb347' : '#ef4444' }}>
        <span>{def.elite ? '☠' : '👹'}</span>
        <i className="portrait-level">{def.level}</i>
      </div>
      <div className="frame-body">
        <div className="frame-top">
          <span className="unit-name">{def.name}</span>
          <span className="unit-tag target-tag">
            Lv {def.level}
            {def.elite ? ' · Elite' : ''}
          </span>
        </div>
        <div className="bar hp enemy">
          <i style={{ width: `${hpPct}%` }} />
          <span>
            {Math.ceil(target.hp)} / {fmt(target.maxHp)} HP
          </span>
        </div>
        {(target.enraged || target.shield > 0 || target.frenzyTimer > 0) && (
          <div className="target-flags">
            {target.enraged && <span className="flag enraged">💢 Enraged</span>}
            {target.frenzyTimer > 0 && <span className="flag frenzy">😡 Frenzy</span>}
            {target.shield > 0 && <span className="flag shield">🛡 Shield {Math.ceil(target.shield)}</span>}
          </div>
        )}
        {(target.dots.length > 0 || target.debuffs.length > 0) && (
          <div className="effect-chips">
            {target.dots.map((d) => (
              <span key={d.id} className="effect-chip dot" title={`${d.name} — ${d.dps.toFixed(1)} dps, ${Math.ceil(d.remaining)}s left`}>
                {d.icon}
                <i>{Math.ceil(d.remaining)}</i>
              </span>
            ))}
            {target.debuffs.map((d) => (
              <span key={d.id} className="effect-chip debuff" title={`${d.name} — ${Math.ceil(d.remaining)}s left`}>
                {d.icon}
                <i>{Math.ceil(d.remaining)}</i>
              </span>
            ))}
          </div>
        )}
        <div className="target-zone">{def.zone ? `Loot: ${def.hide ? ITEMS[def.hide]?.name : def.cloth ? ITEMS[def.cloth]?.name : 'gold'} · ${def.desc || ''}` : ''}</div>
      </div>
    </div>
  );
}

function QuestTracker({ state, openModal }) {
  const active = Object.entries(state.quests.active)
    .map(([id, prog]) => ({ quest: QUEST_BY_ID[id], prog }))
    .filter((a) => a.quest);
  const completed = state.quests.completed.length;
  return (
    <div className="tracker">
      <div className="tracker-head">
        <span>📜 Quest Log</span>
        <span className="tracker-count">
          {active.length} active · {completed} done
        </span>
      </div>
      {active.length === 0 ? (
        <div className="tracker-empty">Speak to a quest giver marked with <b>❗</b> to begin.</div>
      ) : (
        <ul className="tracker-list">
          {active.slice(0, 4).map(({ quest, prog }) => (
            <li key={quest.id} className="tracker-quest">
              <div className="tracker-quest-name">
                <b>{quest.name}</b>
                <span>Lv {quest.level}</span>
              </div>
              {quest.objectives.map((obj, i) => (
                <div key={i} className={`tracker-obj ${prog.progress[i] >= obj.count ? 'is-done' : ''}`}>
                  <span>{obj.label}</span>
                  <em>
                    {prog.progress[i]}/{obj.count}
                  </em>
                </div>
              ))}
              <div className="xp-mini tracker-bar">
                <i
                  style={{
                    width: `${pct(
                      prog.progress.reduce((a, b) => a + b, 0),
                      quest.objectives.reduce((a, b) => a + b.count, 0),
                    )}%`,
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {active.length > 4 && <button className="link-btn" onClick={() => openModal('quests')}>+{active.length - 4} more quests</button>}
    </div>
  );
}

function ActionBar({ state, actions }) {
  const hotbar = engine.getHotbar(state);
  const cls = engine.getClass(state);
  const st = engine.getStats(state);
  const resDef = engine.getResourceDef(state);
  const kb = getKeybinds(state);
  const slotKey = (i) => keyLabel(kb[`ability${i}`]);
  const utilKey = (id) => keyLabel(kb[id]);
  const cdGcd = cls.gcd || 1.2;
  const gcdPct = state.gcd > 0 ? Math.min(100, (state.gcd / cdGcd) * 100) : 0;
  const action = state.action?.kind === 'gather' ? state.action : null;
  let gatherPct = 0;
  let gatherLabel = '';
  if (action) {
    const node = NODE_BY_ID[action.nodeId];
    const def = node ? NODE_TYPES[node.type] : null;
    gatherLabel = def ? `${def.icon} ${def.name}` : 'Gathering';
    gatherPct = Math.max(0, Math.min(100, (1 - action.timer / action.duration) * 100));
  }

  // ---- Draggable spell bar ----
  const barRef = useRef(null);
  const dragRef = useRef(null);
  const [barPos, setBarPos] = useState(() => state.settings.barPosition || null);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    setBarPos(state.settings.barPosition || null);
  }, [state.settings.barPosition]);

  const clampBar = (d, clientX, clientY) => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const nx = Math.min(Math.max(8, d.left + (clientX - d.startX)), Math.max(8, W - d.width - 8));
    const ny = Math.min(Math.max(8, d.top + (clientY - d.startY)), Math.max(8, H - d.height - 8));
    return { xPct: nx / W, yPct: ny / H };
  };
  const onGripDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const wrap = barRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    dragRef.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    setDragging(true);
    e.preventDefault();
    e.stopPropagation();
  };
  const onGripMove = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 3) d.moved = true;
    if (d.moved) setBarPos(clampBar(d, e.clientX, e.clientY));
  };
  const onGripUp = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (d.moved) {
      const pos = clampBar(d, e.clientX, e.clientY);
      setBarPos(pos);
      actions.setBarPosition(pos);
    }
  };
  const resetBarPosition = () => {
    setBarPos(null);
    actions.resetBarPosition();
  };

  let wrapStyle;
  if (barPos) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const rect = barRef.current?.getBoundingClientRect();
    const bw = rect?.width || 720;
    const bh = rect?.height || 150;
    const left = Math.min(Math.max(8, barPos.xPct * W), Math.max(8, W - bw - 8));
    const top = Math.min(Math.max(8, barPos.yPct * H), Math.max(8, H - bh - 8));
    wrapStyle = { left: `${left}px`, top: `${top}px`, bottom: 'auto', transform: 'none' };
  }

  return (
    <div ref={barRef} className={`action-bar-wrap ${barPos ? 'is-custom' : ''} ${dragging ? 'is-dragging' : ''}`} style={wrapStyle}>
      <div
        className="bar-grip"
        title="Drag to move the spell bar · Double-click to reset its position"
        onPointerDown={onGripDown}
        onPointerMove={onGripMove}
        onPointerUp={onGripUp}
        onPointerCancel={onGripUp}
        onDoubleClick={resetBarPosition}
      >
        <span aria-hidden="true">⠿</span>
        <em>Drag bar</em>
      </div>
      {(action || state.gcd > 0) && (
        <div className="action-progress">
          {action ? (
            <>
              <span className="gather-label">{gatherLabel}</span>
              <div className="bar slim">
                <i style={{ width: `${gatherPct}%` }} />
              </div>
            </>
          ) : (
            <div className="bar slim gcd-bar">
              <i style={{ width: `${100 - gcdPct}%` }} />
            </div>
          )}
        </div>
      )}
      <div className="action-bar">
        <div className="ability-slots">
          {Array.from({ length: SLOT_COUNT }).map((_, i) => {
            const ab = hotbar[i];
            const k = slotKey(i);
            if (!ab) {
              return (
                <div key={i} className="ability-slot is-empty" title={`Empty slot (${k})`}>
                  <span className="key">{k}</span>
                </div>
              );
            }
            const cd = state.cooldowns[ab.id] || 0;
            const cdPct = cd > 0 && ab.cooldown > 0 ? Math.min(100, (cd / ab.cooldown) * 100) : 0;
            const noRes = state.resource + 0.001 < (ab.cost || 0);
            const needsTarget = ab.target === 'enemy' && !engine.getTargetMob(state);
            const dim = noRes || cd > 0 || state.gcd > 0;
            return (
              <button
                key={ab.id}
                type="button"
                className={`ability-slot ${dim ? 'is-dim' : ''} ${cd > 0 ? 'is-cd' : ''} ${needsTarget ? 'needs-target' : ''} ${
                  ab.finisher && state.combo < 1 ? 'needs-combo' : ''
                }`}
                style={{ '--school': schoolColor(ab.school) }}
                onClick={() => actions.castIndex(i)}
                title={`${ab.name} [${k}] — ${ab.desc}\nCost: ${ab.cost || 0} ${resDef.name}${ab.cooldown ? ` · Cooldown: ${ab.cooldown}s` : ''}${
                  ab.range ? ` · Range: ${ab.range}` : ''
                }`}
              >
                <span className="key">{k}</span>
                <span className="ab-icon">{ab.icon}</span>
                {ab.cost > 0 && <span className="ab-cost">{ab.cost}</span>}
                {cd > 0 && (
                  <>
                    <span className="cd-overlay" style={{ height: `${cdPct}%` }} />
                    <span className="cd-num">{cd >= 10 ? Math.ceil(cd) : cd.toFixed(1)}</span>
                  </>
                )}
                {state.gcd > 0 && cd <= 0 && <span className="gcd-overlay" style={{ height: `${gcdPct}%` }} />}
              </button>
            );
          })}
        </div>
        <div className="utility-slots">
          <button
            type="button"
            className={`util-btn ${state.mounted ? 'is-active' : ''}`}
            onClick={() => actions.toggleMount()}
            title={state.level >= 20 ? `Mount / Dismount (${utilKey('mount')}) — +90% movement speed out of combat` : 'Mount unlocks at level 20'}
            disabled={state.level < 20}
          >
            <span>🐎</span>
            <kbd>{utilKey('mount')}</kbd>
          </button>
          <button
            type="button"
            className="util-btn"
            onClick={() => actions.hearthstone()}
            title={`Hearthstone (${utilKey('hearthstone')}) — return to the Crossroads (2 min cooldown)`}
            disabled={state.hearthCd > 0}
          >
            <span>{state.hearthCd > 0 ? Math.ceil(state.hearthCd) : '🏠'}</span>
            <kbd>{utilKey('hearthstone')}</kbd>
          </button>
          <button type="button" className="util-btn" onClick={() => actions.quickUseFood()} title={`Eat best food / bandage (${utilKey('food')})`}>
            <span>🍣</span>
            <kbd>{utilKey('food')}</kbd>
          </button>
          <button type="button" className="util-btn" onClick={() => actions.quickUsePotion()} title={`Drink best potion (${utilKey('potion')})`}>
            <span>🧪</span>
            <kbd>{utilKey('potion')}</kbd>
          </button>
          <button type="button" className="util-btn" onClick={() => actions.selectNearestMob()} title={`Target nearest enemy (${utilKey('target')})`}>
            <span>🎯</span>
            <kbd>{utilKey('target')}</kbd>
          </button>
        </div>
      </div>
    </div>
  );
}

function schoolColor(school) {
  const colors = {
    physical: '#e2e8f0',
    fire: '#fb923c',
    frost: '#7dd3fc',
    arcane: '#c084fc',
    nature: '#86efac',
    shadow: '#a78bfa',
    holy: '#fde68a',
    bleed: '#f87171',
    poison: '#a3e635',
    disease: '#a3e635',
    fel: '#a3e635',
  };
  return colors[school] || '#e2e8f0';
}

function LogFeed({ state }) {
  const lines = state.log.slice(-9);
  return (
    <div className="log-feed" aria-live="polite">
      {lines.map((l, i) => (
        <div key={`${l.t}-${i}`} className={`log-line kind-${l.kind || 'info'}`}>
          {l.text}
        </div>
      ))}
    </div>
  );
}

function Toasts({ toasts }) {
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast kind-${t.kind || 'info'}`}>
          <span className="toast-icon">{t.icon || '✨'}</span>
          <div className="toast-text">
            <strong>{t.title}</strong>
            <span>{t.text}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function DeathOverlay({ state, actions }) {
  if (!state.dead) return null;
  return (
    <div className="death-overlay">
      <div className="death-card">
        <div className="death-icon">💀</div>
        <h2>You Have Fallen</h2>
        <p>Your spirit drifts toward the nearest graveyard...</p>
        <p className="death-timer">Releasing in {Math.max(0, state.respawnTimer).toFixed(1)}s</p>
        <button type="button" className="gold-btn" onClick={() => actions.releaseSpirit()}>
          Release Spirit
        </button>
      </div>
    </div>
  );
}

export default function Hud({ state, actions, openModal, toasts }) {
  const kb = getKeybinds(state);
  return (
    <div className="hud">
      <div className="hud-top-left">
        <PlayerFrame state={state} openModal={openModal} />
        <BuffsRow state={state} />
        <TargetFrame state={state} />
        <QuestTracker state={state} openModal={openModal} />
      </div>

      <div className="hud-top-right">
        <Minimap state={state} onOpenMap={() => openModal('map')} />
        <nav className="side-menu" aria-label="Panels">
          <button type="button" onClick={() => openModal('inventory')} title={`Inventory (${keyLabel(kb.panelInventory)})`}>
            <span>🎒</span>
            <em>Bag</em>
            <kbd>{keyLabel(kb.panelInventory)}</kbd>
          </button>
          <button type="button" onClick={() => openModal('skills')} title={`Skills (${keyLabel(kb.panelSkills)})`}>
            <span>📊</span>
            <em>Skills</em>
            <kbd>{keyLabel(kb.panelSkills)}</kbd>
          </button>
          <button type="button" onClick={() => openModal('professions')} title={`Professions & Crafting (${keyLabel(kb.panelProfessions)})`}>
            <span>🔨</span>
            <em>Craft</em>
            <kbd>{keyLabel(kb.panelProfessions)}</kbd>
          </button>
          <button type="button" onClick={() => openModal('talents')} title={`Specialization & Talents (${keyLabel(kb.panelTalents)})`}>
            <span>🌟</span>
            <em>Talents</em>
            <kbd>{keyLabel(kb.panelTalents)}</kbd>
          </button>
          <button type="button" onClick={() => openModal('character')} title={`Character (${keyLabel(kb.panelCharacter)})`}>
            <span>🧙</span>
            <em>Hero</em>
            <kbd>{keyLabel(kb.panelCharacter)}</kbd>
          </button>
          <button type="button" onClick={() => openModal('quests')} title={`Quest Log (${keyLabel(kb.panelQuests)})`}>
            <span>📜</span>
            <em>Quests</em>
            <kbd>{keyLabel(kb.panelQuests)}</kbd>
          </button>
          <button type="button" onClick={() => openModal('map')} title={`World Map & Flights (${keyLabel(kb.panelMap)})`}>
            <span>🗺️</span>
            <em>Map</em>
            <kbd>{keyLabel(kb.panelMap)}</kbd>
          </button>
          <button type="button" onClick={() => openModal('keybinds')} title={`Keybinds & Controls (${keyLabel(kb.panelKeybinds)})`}>
            <span>⌨️</span>
            <em>Keys</em>
            <kbd>{keyLabel(kb.panelKeybinds)}</kbd>
          </button>
          <button type="button" onClick={() => openModal('help')} title={`Help & Settings (${keyLabel(kb.panelHelp)})`}>
            <span>❔</span>
            <em>Help</em>
            <kbd>{keyLabel(kb.panelHelp)}</kbd>
          </button>
        </nav>
      </div>

      <LogFeed state={state} />
      <ActionBar state={state} actions={actions} />
      <Toasts toasts={toasts} />
      <DeathOverlay state={state} actions={actions} />
    </div>
  );
}
