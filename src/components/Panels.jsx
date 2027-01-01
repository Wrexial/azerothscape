import { useEffect, useMemo, useState } from 'react';
import * as engine from '../game/engine.js';
import { ABILITIES, ABILITY_LIST, CLASSES, RACES, TALENTS, getClassSpecs, getSpec } from '../game/classes.js';
import { EQUIP_SLOTS, ITEMS, SLOT_LABELS, itemSellValue } from '../game/items.js';
import { PROFESSIONS, RECIPES } from '../game/recipes.js';
import { MAX_SKILL_LEVEL, SKILLS, SKILL_GROUPS } from '../game/skills.js';
import { KEYBIND_ACTIONS, KEYBIND_GROUPS, RESERVED_KEYS, getKeybinds, keyLabel, normalizeKey } from '../game/keybinds.js';
import { NODE_TYPES, QUESTS, QUEST_BY_ID, VENDOR_STOCK, ZONE_IDS, ZONES } from '../game/worldData.js';
import { NPC_BY_ID } from '../game/world.js';
import { zoneAt } from '../game/world.js';
import { WorldMapCanvas } from './Minimap.jsx';

const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, (a / b) * 100)) : 0);
const gold = (n) => `${Math.floor(n || 0)}g`;
const fmtTime = (secs) => {
  const s = Math.floor(secs || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
};

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

export function Modal({ title, icon, onClose, children, wide, extraClass = '' }) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`modal ${wide ? 'modal-wide' : ''} ${extraClass}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <h2>
            <span className="modal-icon">{icon}</span>
            {title}
          </h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

function ItemStats({ item }) {
  if (!item) return null;
  const rows = [];
  if (item.stats) {
    const s = item.stats;
    if (s.power) rows.push(['⚔️', 'Power', `+${s.power}`]);
    if (s.armor) rows.push(['🛡️', 'Armor', `+${s.armor}`]);
    if (s.stam) rows.push(['❤️', 'Stamina', `+${s.stam} (+${s.stam * 5} HP)`]);
    if (s.crit) rows.push(['💥', 'Critical Strike', `+${s.crit}%`]);
  }
  return (
    <div className="item-stats">
      {item.levelReq > 1 && (
        <div className={`item-stat req ${item.levelReq > 1 ? '' : ''}`}>
          <span>Level required</span>
          <b>{item.levelReq}</b>
        </div>
      )}
      {item.ilvl && (
        <div className="item-stat">
          <span>Item level</span>
          <b>{item.ilvl}</b>
        </div>
      )}
      {rows.map(([ic, label, val]) => (
        <div className="item-stat" key={label}>
          <span>
            {ic} {label}
          </span>
          <b>{val}</b>
        </div>
      ))}
      {item.slot && (
        <div className="item-stat">
          <span>Slot</span>
          <b>{SLOT_LABELS[item.slot] || item.slot}</b>
        </div>
      )}
    </div>
  );
}

function ItemDetail({ entry, state }) {
  if (!entry) return <div className="item-detail empty">Select an item to inspect it.</div>;
  const def = ITEMS[entry.id];
  if (!def) return null;
  return (
    <div className="item-detail">
      <div className="item-detail-head">
        <span className="item-detail-icon" style={{ borderColor: gearRarityColor(def) }}>
          {def.icon}
        </span>
        <div>
          <h3 style={{ color: gearRarityColor(def) }}>{def.name}</h3>
          <p className="item-type">
            {def.type === 'gear' ? `${SLOT_LABELS[def.slot] || def.slot} · Item Level ${def.ilvl}` : typeLabel(def.type)}
            {entry.qty > 1 ? ` · ×${entry.qty}` : ''}
          </p>
        </div>
      </div>
      {def.desc && <p className="item-desc">{def.desc}</p>}
      <ItemStats item={def} />
      <div className="item-value">
        <span>Sell value</span>
        <b>{gold(itemSellValue(entry))} each</b>
      </div>
      {def.use?.permanent && (
        <div className="item-note">✨ Permanent upgrade: {Object.entries(def.use.permanent).map(([k, v]) => `${k} +${k === 'crit' ? `${Math.round(v * 100)}%` : v}`).join(', ')}</div>
      )}
      {def.type === 'gear' && (
        <div className="item-compare">
          Equipped:{' '}
          {state.equipment[def.slot] ? ITEMS[state.equipment[def.slot].id]?.name : <span className="muted">empty</span>}
        </div>
      )}
    </div>
  );
}

function typeLabel(t) {
  const map = {
    ore: 'Ore',
    bar: 'Bar',
    log: 'Log',
    hide: 'Hide',
    cloth: 'Cloth',
    herb: 'Herb',
    gem: 'Gem',
    fish: 'Raw Fish',
    meat: 'Raw Meat',
    consumable: 'Consumable',
    dust: 'Enchanting Material',
    vial: 'Vial',
    relic: 'Relic — sell to a vendor',
    misc: 'Material',
  };
  return map[t] || 'Item';
}

function gearRarityColor(def) {
  if (def.type !== 'gear') {
    const colors = { consumable: '#4ade80', relic: '#fbbf24', gem: '#22d3ee', herb: '#86efac', ore: '#fb923c', bar: '#cbd5e1' };
    return colors[def.type] || '#e2e8f0';
  }
  if (def.ilvl >= 55) return '#c084fc';
  if (def.ilvl >= 40) return '#60a5fa';
  if (def.ilvl >= 20) return '#4ade80';
  return '#e2e8f0';
}

function SlotGrid({ entries, cols, selected, onSelect, emptyLabel = '' }) {
  return (
    <div className="slot-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {entries.map((entry, i) => {
        const def = entry ? ITEMS[entry.id] : null;
        return (
          <button
            key={i}
            type="button"
            className={`slot ${selected === i ? 'is-selected' : ''} ${entry ? '' : 'is-empty'}`}
            onClick={() => entry && onSelect?.(i)}
            disabled={!entry && !emptyLabel}
            title={def ? `${def.name}${entry.qty > 1 ? ` ×${entry.qty}` : ''}` : ''}
            style={def ? { borderColor: `${gearRarityColor(def)}66` } : undefined}
          >
            {def && <span className="slot-icon">{def.icon}</span>}
            {def && entry.qty > 1 && <span className="slot-qty">{entry.qty}</span>}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Inventory
// ---------------------------------------------------------------------------

function InventoryPanel({ state, actions, close, openModal }) {
  const [sel, setSel] = useState(null);
  const entry = sel != null ? state.inventory[sel] : null;
  const def = entry ? ITEMS[entry.id] : null;
  const st = engine.getStats(state);
  const used = state.inventory.filter(Boolean).length;

  return (
    <Modal title="Inventory" icon="🎒" onClose={close} wide>
      <div className="inv-layout">
        <div className="inv-main">
          <div className="inv-topline">
            <span className="gold-pill">🪙 {gold(state.gold)}</span>
            <span className="muted">
              {used}/{engine.INV_SIZE} slots used
            </span>
            <button type="button" className="ghost-btn" onClick={() => openModal('professions')}>
              🔨 Professions
            </button>
          </div>
          <SlotGrid entries={state.inventory} cols={7} selected={sel} onSelect={setSel} />
          {sel != null && def && (
            <div className="inv-actions">
              {(def.type === 'gear' || def.use) && (
                <button
                  type="button"
                  className="gold-btn small"
                  onClick={() => {
                    const ok = actions.useItem(sel);
                    if (ok && def.type === 'gear') setSel(null);
                  }}
                >
                  {def.type === 'gear' ? '⚔️ Equip' : '✨ Use'}
                </button>
              )}
              <button type="button" className="ghost-btn" onClick={() => actions.sellItem(sel, 1)}>
                Sell 1 ({gold(itemSellValue(entry))})
              </button>
              {entry.qty > 1 && (
                <button type="button" className="ghost-btn" onClick={() => actions.sellItem(sel, entry.qty)}>
                  Sell all ({gold(itemSellValue(entry) * entry.qty)})
                </button>
              )}
              {def.type === 'gear' && (
                <button type="button" className="ghost-btn" onClick={() => actions.disenchant(sel)}>
                  ✨ Disenchant
                </button>
              )}
              {def.use && (
                <span className="muted small-note">{def.desc}</span>
              )}
            </div>
          )}
        </div>
        <aside className="inv-side">
          <h3 className="side-title">Equipped</h3>
          <div className="equip-list">
            {EQUIP_SLOTS.map((slot) => {
              const eq = state.equipment[slot];
              const it = eq ? ITEMS[eq.id] : null;
              return (
                <button
                  key={slot}
                  type="button"
                  className={`equip-row ${eq ? '' : 'is-empty'}`}
                  onClick={() => eq && actions.unequipItem(slot)}
                  disabled={!eq}
                  title={it ? `${it.name} — click to unequip` : `${SLOT_LABELS[slot]}: empty`}
                >
                  <span className="equip-slot-icon" style={it ? { borderColor: `${gearRarityColor(it)}88` } : undefined}>
                    {it ? it.icon : '·'}
                  </span>
                  <span className="equip-slot-name">
                    <em>{SLOT_LABELS[slot]}</em>
                    <b style={{ color: it ? gearRarityColor(it) : undefined }}>{it ? it.name : 'Empty'}</b>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="stat-summary">
            <div>
              <span>⚔️ Power</span>
              <b>{st.power.toFixed(1)}</b>
            </div>
            <div>
              <span>🛡️ Armor</span>
              <b>
                {Math.round(st.armor)} <small>({Math.round(st.armorReduction * 100)}%)</small>
              </b>
            </div>
            <div>
              <span>❤️ Health</span>
              <b>{st.maxHp}</b>
            </div>
            <div>
              <span>💥 Crit</span>
              <b>{Math.round(st.crit * 100)}%</b>
            </div>
          </div>
          <div className="inv-detail-wrap">
            <ItemDetail entry={entry} state={state} />
          </div>
        </aside>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Bank
// ---------------------------------------------------------------------------

function BankPanel({ state, actions, close }) {
  const [sel, setSel] = useState(null); // { from:'bank'|'inv', i }
  const selEntry = sel ? (sel.from === 'bank' ? state.bank[sel.i] : state.inventory[sel.i]) : null;
  const bankUsed = state.bank.filter(Boolean).length;
  const invUsed = state.inventory.filter(Boolean).length;

  return (
    <Modal title="Bank" icon="🏦" onClose={close} wide extraClass="bank-modal">
      <div className="bank-topline">
        <span className="gold-pill">🪙 {gold(state.gold)}</span>
        <span className="muted">
          Bank {bankUsed}/{engine.BANK_SIZE} · Bag {invUsed}/{engine.INV_SIZE}
        </span>
        <button type="button" className="gold-btn small" onClick={() => actions.depositAllMaterials()}>
          📥 Deposit All Materials
        </button>
      </div>
      <div className="bank-layout">
        <div className="bank-col">
          <h3 className="side-title">Bank</h3>
          <div className="bank-scroll">
            <SlotGrid entries={state.bank} cols={10} selected={sel?.from === 'bank' ? sel.i : null} onSelect={(i) => setSel({ from: 'bank', i })} />
          </div>
        </div>
        <div className="bank-col bag-col">
          <h3 className="side-title">Your Bag</h3>
          <SlotGrid entries={state.inventory} cols={5} selected={sel?.from === 'inv' ? sel.i : null} onSelect={(i) => setSel({ from: 'inv', i })} />
          <div className="bank-detail">
            <ItemDetail entry={selEntry} state={state} />
            {selEntry && (
              <button
                type="button"
                className="gold-btn small"
                onClick={() => {
                  if (sel.from === 'bank') actions.withdrawItem(sel.i);
                  else actions.depositItem(sel.i);
                  setSel(null);
                }}
              >
                {sel.from === 'bank' ? '📤 Withdraw to Bag' : '📥 Deposit to Bank'}
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Vendor
// ---------------------------------------------------------------------------

function VendorPanel({ state, actions, close }) {
  const [sel, setSel] = useState(null);
  const entry = sel != null ? state.inventory[sel] : null;
  const def = entry ? ITEMS[entry.id] : null;
  return (
    <Modal title="Merchant" icon="🛒" onClose={close} wide>
      <div className="vendor-topline">
        <span className="gold-pill">🪙 {gold(state.gold)}</span>
        <button type="button" className="ghost-btn" onClick={() => actions.sellRelics()}>
          🏺 Sell all relics
        </button>
      </div>
      <div className="vendor-layout">
        <div className="vendor-col">
          <h3 className="side-title">Wares for Sale</h3>
          <div className="vendor-list">
            {VENDOR_STOCK.map((s) => {
              const it = ITEMS[s.id];
              if (!it) return null;
              return (
                <div className="vendor-row" key={s.id}>
                  <span className="vendor-icon">{it.icon}</span>
                  <div className="vendor-info">
                    <b>{it.name}</b>
                    <small>{it.desc || (it.stats ? `Power +${it.stats.power} · Armor +${it.stats.armor} · Stamina +${it.stats.stam}` : '')}</small>
                  </div>
                  <span className="vendor-price">🪙 {s.price}</span>
                  <button type="button" className="gold-btn small" onClick={() => actions.buyItem(s.id, 1)} disabled={state.gold < s.price}>
                    Buy
                  </button>
                </div>
              );
            })}
          </div>
        </div>
        <div className="vendor-col">
          <h3 className="side-title">Your Bag</h3>
          <SlotGrid entries={state.inventory} cols={7} selected={sel} onSelect={setSel} />
          {sel != null && def && (
            <div className="vendor-sell-detail">
              <ItemDetail entry={entry} state={state} />
              <div className="inv-actions">
                <button type="button" className="gold-btn small" onClick={() => actions.sellItem(sel, 1)}>
                  Sell 1 (+{gold(itemSellValue(entry))})
                </button>
                {entry.qty > 1 && (
                  <button type="button" className="ghost-btn" onClick={() => actions.sellItem(sel, entry.qty)}>
                    Sell all (+{gold(itemSellValue(entry) * entry.qty)})
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Professions & crafting
// ---------------------------------------------------------------------------

function ProfessionsPanel({ state, actions, close, initialTab }) {
  const [tab, setTab] = useState(initialTab || 'smithing');
  const info = engine.getSkillInfo(state, tab);
  const recipes = useMemo(() => RECIPES.filter((r) => r.profession === tab).sort((a, b) => a.levelReq - b.levelReq || a.name.localeCompare(b.name)), [tab]);
  const categoryOrder =
    tab === 'smithing' ? ['Smelting', 'Weapons', 'Armor'] : tab === 'cooking' ? ['Food'] : tab === 'enchanting' ? ['Scrolls'] : tab === 'jewelcrafting' ? ['Jewelry'] : tab === 'firstaid' ? ['Bandages'] : tab === 'alchemy' ? ['Potions'] : ['Weapons', 'Armor'];
  const categories = [];
  for (const cat of categoryOrder) {
    if (recipes.some((r) => r.category === cat)) categories.push(cat);
  }
  for (const r of recipes) {
    if (!categories.includes(r.category)) categories.push(r.category);
  }
  const skillDef = SKILLS[tab];

  const disenchantables = [];
  if (tab === 'enchanting') {
    state.inventory.forEach((entry, i) => {
      if (entry && ITEMS[entry.id]?.type === 'gear') disenchantables.push({ entry, i });
    });
  }

  return (
    <Modal title="Professions" icon="🔨" onClose={close} wide extraClass="prof-modal">
      <div className="prof-layout">
        <aside className="prof-tabs">
          {PROFESSIONS.map((p) => {
            const s = SKILLS[p];
            const lvl = engine.getSkillLevel(state, p);
            return (
              <button key={p} type="button" className={`prof-tab ${tab === p ? 'is-active' : ''}`} onClick={() => setTab(p)}>
                <span className="prof-tab-icon">{s.icon}</span>
                <span className="prof-tab-text">
                  <b>{s.name}</b>
                  <small>Lv {lvl}</small>
                </span>
              </button>
            );
          })}
          <p className="prof-tip">Click a furnace, anvil or cooking fire in town to jump straight to a profession.</p>
        </aside>
        <div className="prof-main">
          <div className="prof-head">
            <div className="prof-head-title">
              <span className="prof-big-icon">{skillDef.icon}</span>
              <div>
                <h3>{skillDef.name}</h3>
                <p>{skillDef.desc}</p>
              </div>
            </div>
            <div className="prof-level">
              <span>Level {info.level}</span>
              <div className="bar slim">
                <i style={{ width: `${info.percent}%` }} />
              </div>
              <small>
                {info.level >= MAX_SKILL_LEVEL ? 'MAX' : `${Math.floor(info.current)} / ${info.needed} xp`}
              </small>
            </div>
          </div>

          {categories.map((cat) => (
            <div key={cat} className="recipe-group">
              <h4 className="recipe-cat">{cat}</h4>
              <div className="recipe-list">
                {recipes
                  .filter((r) => r.category === cat)
                  .map((r) => {
                    const locked = info.level < r.levelReq;
                    const can1 = engine.canCraft(state, r, 1);
                    const can5 = engine.canCraft(state, r, 5);
                    const out = ITEMS[r.output.item];
                    return (
                      <div key={r.id} className={`recipe-row ${locked ? 'is-locked' : ''} ${can1 ? 'is-craftable' : ''}`}>
                        <span className="recipe-icon">{r.icon}</span>
                        <div className="recipe-info">
                          <div className="recipe-name">
                            <b>{r.name}</b>
                            {locked ? <span className="req-pill locked">🔒 Lv {r.levelReq}</span> : <span className="req-pill">Lv {r.levelReq}</span>}
                            <span className="xp-pill">+{r.xp} xp</span>
                          </div>
                          <div className="recipe-desc">{r.desc}</div>
                          <div className="recipe-inputs">
                            {r.inputs.map((inp) => {
                              const have = engine.countItem(state, inp.item);
                              const idef = ITEMS[inp.item];
                              return (
                                <span key={inp.item} className={`ingredient ${have >= inp.qty ? 'have' : 'missing'}`}>
                                  {idef.icon} {idef.name} {Math.min(have, 999)}/{inp.qty}
                                </span>
                              );
                            })}
                            {r.station && <span className="station-pill">near {r.station === 'furnace' ? 'furnace' : r.station === 'anvil' ? 'anvil' : 'cooking fire'}</span>}
                          </div>
                        </div>
                        <div className="recipe-actions">
                          <button type="button" className="gold-btn small" disabled={!can1} onClick={() => actions.craft(r.id, 1)} title={`Craft ${out?.name}`}>
                            Craft
                          </button>
                          <button type="button" className="ghost-btn small" disabled={!can5} onClick={() => actions.craft(r.id, 5)}>
                            ×5
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          ))}

          {tab === 'enchanting' && (
            <div className="recipe-group">
              <h4 className="recipe-cat">Disenchant Gear</h4>
              {disenchantables.length === 0 ? (
                <p className="muted">You have no gear in your bag to disenchant. Crafted or looted weapons and armor can be turned into Arcane Dust.</p>
              ) : (
                <div className="recipe-list">
                  {disenchantables.map(({ entry, i }) => {
                    const d = ITEMS[entry.id];
                    return (
                      <div key={i} className="recipe-row is-craftable">
                        <span className="recipe-icon">{d.icon}</span>
                        <div className="recipe-info">
                          <div className="recipe-name">
                            <b>{d.name}</b>
                            <span className="xp-pill">+{10 + Math.round((d.ilvl || 1) * 1.5)} xp</span>
                          </div>
                          <div className="recipe-desc">Item level {d.ilvl} · yields ~{Math.max(1, Math.round(d.ilvl / 6))}+ Arcane Dust</div>
                        </div>
                        <div className="recipe-actions">
                          <button type="button" className="gold-btn small" onClick={() => actions.disenchant(i)}>
                            Disenchant
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

function SkillsPanel({ state, close }) {
  const [selSkill, setSelSkill] = useState('attack');
  const skill = SKILLS[selSkill];
  const info = engine.getSkillInfo(state, selSkill);
  const totalLevel = Object.values(SKILLS).reduce((acc, s) => acc + engine.getSkillLevel(state, s.id), 0);

  const training = useMemo(() => {
    if (!skill) return null;
    if (skill.group === 'Gathering') {
      const seen = new Set();
      const nodes = [];
      for (const [typeId, def] of Object.entries(NODE_TYPES)) {
        if (def.skill === selSkill && !seen.has(def.name)) {
          seen.add(def.name);
          nodes.push({ typeId, ...def });
        }
      }
      nodes.sort((a, b) => a.levelReq - b.levelReq);
      return { kind: 'nodes', nodes };
    }
    if (skill.group === 'Artisan') {
      const recipes = RECIPES.filter((r) => r.profession === selSkill).sort((a, b) => a.levelReq - b.levelReq);
      return { kind: 'recipes', recipes };
    }
    const abs = ABILITY_LIST.filter((a) => a.class === state.className && a.skill === selSkill).sort((a, b) => a.unlock - b.unlock);
    return { kind: 'combat', abilities: abs };
  }, [selSkill, skill, state.className]);

  let bonusText = '';
  if (selSkill === 'defense') {
    const lvl = engine.getSkillLevel(state, 'defense');
    bonusText = `Current bonus: +${((lvl - 1) * 2.2).toFixed(1)} armor and +${Math.round((lvl - 1) * 2.2 * 5)} max health.`;
  } else if (selSkill === 'faith') {
    const lvl = engine.getSkillLevel(state, 'faith');
    bonusText = `Current bonus: +${((lvl - 1) * 0.5).toFixed(1)}% healing done.`;
  } else if (['attack', 'ranged', 'sorcery'].includes(selSkill)) {
    const lvl = engine.getSkillLevel(state, selSkill);
    bonusText = `Current bonus: +${((lvl - 1) * 0.7).toFixed(1)} Power while using ${CLASSES[state.className].primarySkill === selSkill ? 'your primary skill' : 'this skill'}.`;
  }

  return (
    <Modal title="Skills" icon="📊" onClose={close} wide extraClass="skills-modal">
      <div className="skills-layout">
        <div className="skills-grid-wrap">
          <div className="skills-topline">
            <span className="gold-pill">Total Level {totalLevel}</span>
            <span className="muted">21 skills · max level {MAX_SKILL_LEVEL}</span>
          </div>
          {SKILL_GROUPS.map((group) => (
            <div key={group} className="skill-group">
              <h3 className="skill-group-title">{group}</h3>
              <div className="skill-grid">
                {Object.values(SKILLS)
                  .filter((s) => s.group === group)
                  .map((s) => {
                    const si = engine.getSkillInfo(state, s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        className={`skill-card ${selSkill === s.id ? 'is-selected' : ''}`}
                        onClick={() => setSelSkill(s.id)}
                        style={{ '--skill-color': s.color }}
                      >
                        <span className="skill-icon">{s.icon}</span>
                        <span className="skill-name">{s.name}</span>
                        <span className="skill-level">{si.level}</span>
                        <span className="skill-bar">
                          <i style={{ width: `${si.percent}%` }} />
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </div>
        <aside className="skill-detail">
          <div className="skill-detail-head" style={{ '--skill-color': skill.color }}>
            <span className="skill-detail-icon">{skill.icon}</span>
            <div>
              <h3>{skill.name}</h3>
              <p>{skill.group} skill</p>
            </div>
          </div>
          <div className="skill-level-big">
            <div>
              <span>Level</span>
              <strong>{info.level}</strong>
            </div>
            <div className="skill-xp">
              <div className="bar slim">
                <i style={{ width: `${info.percent}%`, background: skill.color }} />
              </div>
              <small>{info.level >= MAX_SKILL_LEVEL ? 'Maximum level reached' : `${Math.floor(info.current)} / ${info.needed} xp to level ${info.level + 1}`}</small>
            </div>
          </div>
          <p className="skill-desc">{skill.desc}</p>
          {bonusText && <p className="skill-bonus">{bonusText}</p>}

          {training?.kind === 'nodes' && (
            <>
              <h4 className="detail-subtitle">Where to train</h4>
              <div className="train-list">
                {training.nodes.map((n) => (
                  <div key={n.typeId} className={`train-row ${info.level < n.levelReq ? 'is-locked' : ''}`}>
                    <span className="train-icon">{n.icon}</span>
                    <div>
                      <b>
                        {n.kind === 'dig' ? 'Dig Sites — Tanaris' : n.name}
                        {n.levelReq > 1 && <em> · Lv {n.levelReq}+</em>}
                      </b>
                      <small>
                        {n.kind === 'dig'
                          ? `+${n.xp} xp · random relics`
                          : `+${n.xp} xp · ${ITEMS[n.item]?.icon || ''} ${ITEMS[n.item]?.name || n.item}`}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {training?.kind === 'combat' && (
            <>
              <h4 className="detail-subtitle">How to train</h4>
              <p className="skill-note">
                {selSkill === 'defense'
                  ? 'Defense XP is earned whenever a monster hits you.'
                  : 'Using abilities and auto-attacks tied to this skill trains it.'}
              </p>
              <div className="train-list">
                {training.abilities.length === 0 && <p className="muted">Your class has no abilities tied to this skill — racial or gear bonuses still apply.</p>}
                {training.abilities.map((a) => (
                  <div key={a.id} className="train-row">
                    <span className="train-icon">{a.icon}</span>
                    <div>
                      <b>
                        {a.name} <em>· Lv {a.unlock}{a.spec ? ` · ${a.spec}` : ''}</em>
                      </b>
                      <small>{a.desc}</small>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {training?.kind === 'recipes' && (
            <>
              <h4 className="detail-subtitle">Recipes</h4>
              <div className="train-list">
                {training.recipes.slice(0, 10).map((r) => (
                  <div key={r.id} className={`train-row ${info.level < r.levelReq ? 'is-locked' : ''}`}>
                    <span className="train-icon">{r.icon}</span>
                    <div>
                      <b>
                        {r.name} <em>· Lv {r.levelReq}+</em>
                      </b>
                      <small>+{r.xp} xp · needs {r.inputs.map((inp) => `${inp.qty}× ${ITEMS[inp.item]?.name}`).join(', ')}</small>
                    </div>
                  </div>
                ))}
                {training.recipes.length > 10 && <p className="muted small-note">+{training.recipes.length - 10} more recipes — open Professions (P) to craft.</p>}
              </div>
            </>
          )}
        </aside>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Quests
// ---------------------------------------------------------------------------

function QuestsPanel({ state, close }) {
  const active = Object.entries(state.quests.active)
    .map(([id, prog]) => ({ quest: QUEST_BY_ID[id], prog }))
    .filter((a) => a.quest);
  const completed = state.quests.completed.map((id) => QUEST_BY_ID[id]).filter(Boolean);
  return (
    <Modal title="Quest Log" icon="📜" onClose={close} wide extraClass="quest-modal">
      <div className="quest-layout">
        <div className="quest-col">
          <h3 className="side-title">Active Quests ({active.length})</h3>
          {active.length === 0 && (
            <p className="muted">
              No active quests. Find a quest giver with a golden <b style={{ color: '#ffd66b' }}>❗</b> above their head in any town.
            </p>
          )}
          {active.map(({ quest, prog }) => (
            <div key={quest.id} className="quest-card">
              <div className="quest-card-head">
                <h4>{quest.name}</h4>
                <span className="req-pill">Lv {quest.level}</span>
              </div>
              <p className="quest-text">{quest.text}</p>
              {quest.objectives.map((obj, i) => (
                <div key={i} className={`quest-obj ${prog.progress[i] >= obj.count ? 'is-done' : ''}`}>
                  <span>
                    {prog.progress[i] >= obj.count ? '✔' : '▫'} {obj.label}
                  </span>
                  <b>
                    {prog.progress[i]}/{obj.count}
                  </b>
                </div>
              ))}
              <div className="quest-rewards">
                <span>🎁 Rewards:</span>
                <b>+{quest.rewards.xp} XP</b>
                <b>+{quest.rewards.gold}g</b>
                {(quest.rewards.items || []).map((it) => {
                  const d = ITEMS[it.id];
                  return (
                    <span key={it.id} className="quest-reward-item" title={d?.desc || ''}>
                      {d?.icon} {d?.name}
                      {it.qty > 1 ? ` ×${it.qty}` : ''}
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="quest-col">
          <h3 className="side-title">Completed ({completed.length})</h3>
          {completed.length === 0 && <p className="muted">Completed quests will appear here.</p>}
          <div className="completed-list">
            {completed.map((q) => (
              <div key={q.id} className="completed-row">
                <span>🏆</span>
                <div>
                  <b>{q.name}</b>
                  <small>{ZONES[q.zone]?.name || ''} · +{q.rewards.xp} XP</small>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// World map & travel
// ---------------------------------------------------------------------------

function WorldMapPanel({ state, actions, close }) {
  const currentZone = zoneAt(state.position.x, state.position.z);
  const hubs = ZONE_IDS.map((id) => ({ zone: ZONES[id], cost: engine.travelCost(state, id) }));
  return (
    <Modal title="World Map & Flight Paths" icon="🗺️" onClose={close} wide extraClass="map-modal">
      <div className="map-layout">
        <div className="map-canvas-wrap">
          <WorldMapCanvas state={state} width={620} height={460} />
          <div className="map-legend">
            <span><i className="dot you" /> You</span>
            <span><i className="dot mob" /> Monster</span>
            <span><i className="dot boss" /> Boss</span>
            <span><i className="dot hub" /> Town</span>
            <span><i className="dot quest" /> Quest</span>
            <span><i className="dot tree" /> Trees</span>
            <span><i className="dot ore" /> Ore</span>
            <span><i className="dot herb" /> Herbs</span>
            <span><i className="dot dig" /> Dig site</span>
            <span><i className="dot chest" /> Chest</span>
          </div>
        </div>
        <aside className="flight-list">
          <h3 className="side-title">Flight Paths</h3>
          <p className="muted small-note">Fly by gryphon, wind rider or hippogryph. Requires being out of combat. Cost scales with distance.</p>
          {hubs.map(({ zone, cost }) => (
            <div key={zone.id} className={`flight-row ${zone.id === currentZone ? 'is-here' : ''}`}>
              <div className="flight-info">
                <b>{zone.hubName}</b>
                <small>
                  {zone.name} · Lv {zone.levelRange[0]}–{zone.levelRange[1]}
                </small>
              </div>
              {zone.id === currentZone ? (
                <span className="here-pill">You are here</span>
              ) : (
                <button
                  type="button"
                  className="gold-btn small"
                  disabled={state.gold < cost || state.inCombat || state.dead}
                  onClick={() => {
                    if (actions.fastTravel(zone.id)) close();
                  }}
                  title={state.inCombat ? 'Cannot travel in combat' : `Fly to ${zone.hubName}`}
                >
                  🦅 Fly · {cost}g
                </button>
              )}
            </div>
          ))}
        </aside>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Talents & specialization
// ---------------------------------------------------------------------------

function TalentsPanel({ state, actions, close }) {
  const cls = CLASSES[state.className];
  const points = engine.getTalentPoints(state);
  const earned = Math.floor(state.level / 5);
  const specs = Object.values(getClassSpecs(state.className));
  const currentSpec = state.spec ? getSpec(state.className, state.spec) : null;

  return (
    <Modal title="Specialization & Talents" icon="🌟" onClose={close} wide extraClass="talents-modal">
      <div className="talents-topline">
        <span className="gold-pill">⭐ Talent Points: {points}</span>
        <span className="muted">
          {earned} earned (1 per 5 levels) · {state.level} / 60
        </span>
      </div>

      <h3 className="side-title">Specialization{currentSpec ? ` · ${currentSpec.name}` : ' · chosen at level 10'}</h3>
      <div className="spec-grid">
        {specs.map((spec) => {
          const active = state.spec === spec.id;
          const locked = !state.spec && state.level < 10;
          return (
            <div key={spec.id} className={`spec-card ${active ? 'is-active' : ''} ${locked ? 'is-locked' : ''}`}>
              <div className="spec-card-head">
                <span className="spec-icon">{spec.icon}</span>
                <div>
                  <h4>{spec.name}</h4>
                  <small>{spec.passiveText}</small>
                </div>
              </div>
              <p>{spec.desc}</p>
              <div className="spec-abilities">
                {spec.abilities.map((id) => {
                  const a = ABILITIES[id];
                  if (!a) return null;
                  return (
                    <div key={id} className="spec-ability" title={a.desc}>
                      <span>{a.icon}</span>
                      <b>{a.name}</b>
                      <em>Lv {a.unlock}</em>
                    </div>
                  );
                })}
              </div>
              {active ? (
                <div className="spec-active-pill">✓ Active specialization</div>
              ) : state.spec ? (
                <div className="muted small-note">Locked in — you already chose {currentSpec?.name}.</div>
              ) : (
                <button type="button" className="gold-btn small" disabled={locked} onClick={() => actions.chooseSpec(spec.id)}>
                  {locked ? 'Reach level 10' : `Choose ${spec.name}`}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <h3 className="side-title" style={{ marginTop: 18 }}>
        Talents
      </h3>
      <div className="talent-list">
        {TALENTS.map((t) => {
          const rank = state.talents[t.id] || 0;
          const canSpend = points > 0 && rank < t.maxRank;
          return (
            <div key={t.id} className={`talent-row ${rank > 0 ? 'has-rank' : ''}`}>
              <span className="talent-icon">{t.icon}</span>
              <div className="talent-info">
                <b>
                  {t.name} <em>{rank}/{t.maxRank}</em>
                </b>
                <small>{t.desc}</small>
                <div className="talent-pips">
                  {Array.from({ length: t.maxRank }).map((_, i) => (
                    <i key={i} className={i < rank ? 'is-on' : ''} />
                  ))}
                </div>
              </div>
              <button type="button" className="gold-btn small square" disabled={!canSpend} onClick={() => actions.spendTalent(t.id)} title={`Learn ${t.name}`}>
                +
              </button>
            </div>
          );
        })}
      </div>
      <p className="muted small-note" style={{ marginTop: 10 }}>
        {cls.name} · {points > 0 ? `You have ${points} unspent talent point${points > 1 ? 's' : ''}.` : 'Earn talent points by leveling up every 5 levels.'}
      </p>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Character sheet
// ---------------------------------------------------------------------------

function CharacterPanel({ state, close, openModal }) {
  const cls = engine.getClass(state);
  const race = RACES[state.race];
  const spec = state.spec ? getSpec(state.className, state.spec) : null;
  const st = engine.getStats(state);
  const resDef = engine.getResourceDef(state);
  const charInfo = engine.getCharInfo(state);
  return (
    <Modal title="Character" icon="🧙" onClose={close} wide extraClass="char-modal">
      <div className="char-layout">
        <div className="char-left">
          <div className="char-hero" style={{ '--class-color': cls.color }}>
            <div className="char-portrait">{cls.icon}</div>
            <div>
              <h3>{state.name}</h3>
              <p>
                Level {state.level} {race.name} {cls.name}
              </p>
              {spec && (
                <p className="char-spec">
                  {spec.icon} {spec.name} · {spec.passiveText}
                </p>
              )}
            </div>
          </div>
          <div className="char-xp">
            <div className="bar slim">
              <i style={{ width: `${charInfo.percent}%` }} />
            </div>
            <small>
              {charInfo.next ? `${Math.floor(charInfo.current)} / ${charInfo.needed} XP to level ${charInfo.next}` : 'Maximum level reached'}
            </small>
          </div>

          <div className="char-stats-grid">
            <div><span>❤️ Max Health</span><b>{st.maxHp}</b></div>
            <div><span>🔷 {resDef.name}</span><b>{Math.round(st.maxResource)}</b></div>
            <div><span>⚔️ Power</span><b>{st.power.toFixed(1)}</b></div>
            <div><span>🛡️ Armor</span><b>{Math.round(st.armor)} <small>({Math.round(st.armorReduction * 100)}% DR)</small></b></div>
            <div><span>💥 Crit Chance</span><b>{Math.round(st.crit * 100)}%</b></div>
            <div><span>⚡ Attack Speed</span><b>{st.autoSpeed.toFixed(2)}s</b></div>
            <div><span>👟 Move Speed</span><b>{st.speed.toFixed(1)} u/s</b></div>
            <div><span>💚 Healing Bonus</span><b>+{Math.round((st.healMult - 1) * 100)}%</b></div>
            <div><span>💰 Gold Bonus</span><b>+{Math.round((st.mods.goldPct || 0) * 100)}%</b></div>
            <div><span>⛏️ Gathering XP</span><b>+{Math.round((st.mods.gatherXpPct || 0) * 100)}%</b></div>
          </div>
          <div className="char-equip">
            {EQUIP_SLOTS.map((slot) => {
              const eq = state.equipment[slot];
              const it = eq ? ITEMS[eq.id] : null;
              return (
                <div key={slot} className={`char-equip-slot ${it ? '' : 'is-empty'}`} title={it ? `${it.name}` : SLOT_LABELS[slot]}>
                  <span>{it ? it.icon : '·'}</span>
                  <small>{SLOT_LABELS[slot]}</small>
                </div>
              );
            })}
          </div>
          <button type="button" className="ghost-btn" onClick={() => openModal('inventory')}>
            🎒 Manage Inventory
          </button>
        </div>
        <div className="char-right">
          <h3 className="side-title">Records</h3>
          <div className="records-list">
            <div><span>Gold</span><b>🪙 {gold(state.gold)}</b></div>
            <div><span>Monsters slain</span><b>{state.stats.kills}</b></div>
            <div><span>Bosses defeated</span><b>{state.stats.bosses}</b></div>
            <div><span>Deaths</span><b>{state.stats.deaths}</b></div>
            <div><span>Quests completed</span><b>{state.stats.questsCompleted}/{QUESTS.length}</b></div>
            <div><span>Resources gathered</span><b>{state.stats.nodesGathered}</b></div>
            <div><span>Treasure chests opened</span><b>{state.stats.chestsOpened || 0}</b></div>
            <div><span>Items crafted</span><b>{state.stats.itemsCrafted}</b></div>
            <div><span>Beasts skinned</span><b>{state.stats.skinned}</b></div>
            <div><span>Dig sites excavated</span><b>{state.stats.dug}</b></div>
            <div><span>Total damage dealt</span><b>{Math.round(state.stats.damageDealt).toLocaleString()}</b></div>
            <div><span>Time played</span><b>{fmtTime(state.stats.playTime)}</b></div>
          </div>
          <h3 className="side-title" style={{ marginTop: 16 }}>Character Bonuses</h3>
          <div className="bonus-list">
            <div><span>Racial</span><b>{race.passiveText}</b></div>
            {spec && <div><span>Specialization</span><b>{spec.passiveText}</b></div>}
            <div><span>Active talents</span><b>{Object.values(state.talents).reduce((a, b) => a + b, 0)} ranks</b></div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// NPC quest dialog
// ---------------------------------------------------------------------------

function NpcPanel({ state, actions, close, npcId }) {
  const npc = NPC_BY_ID[npcId];
  if (!npc) return null;
  const isBoard = npc.role === 'board';
  const available = engine.getAvailableQuests(state, npcId);
  const active = engine.getNpcActiveQuests(state, npcId);
  const cooldown = isBoard ? engine.getNpcCooldownQuests(state, npcId) : [];
  const completedHere = QUESTS.filter((q) => q.giver === npcId && state.quests.completed.includes(q.id));
  const speech = isBoard
    ? available.length > 0
      ? 'Fresh bounties are pinned to the board. Gold, supplies and a little glory await — and the board restocks, so check back often.'
      : active.length > 0
        ? 'Finish your posted bounty and the reward is yours.'
        : 'Every bounty has been taken or is restocking. Check back in a few minutes.'
    : available.length > 0
      ? 'Adventurer! I have work that needs doing. Will you lend a hand?'
      : active.length > 0
        ? 'How goes your task? Azeroth is counting on you.'
        : 'You have done all I could ask, hero. The land is safer thanks to you.';
  return (
    <Modal title={npc.name} icon={isBoard ? '📋' : '📜'} onClose={close} extraClass={`npc-modal ${isBoard ? 'bounty-modal' : ''}`}>
      <div className="npc-dialog">
        <div className="npc-speech">
          <span className="npc-avatar">{isBoard ? '📋' : '🧙'}</span>
          <p>{speech}</p>
        </div>
        {active.length > 0 && (
          <>
            <h4 className="detail-subtitle">{isBoard ? 'Active Bounties' : 'In Progress'}</h4>
            {active.map((q) => {
              const prog = state.quests.active[q.id];
              return (
                <div key={q.id} className="npc-quest is-active">
                  <div className="npc-quest-head">
                    <b>{q.name}</b>
                    <span className="req-pill">In progress</span>
                  </div>
                  {q.objectives.map((obj, i) => (
                    <div key={i} className="quest-obj">
                      <span>{obj.label}</span>
                      <b>
                        {prog.progress[i]}/{obj.count}
                      </b>
                    </div>
                  ))}
                </div>
              );
            })}
          </>
        )}
        {available.length > 0 && (
          <>
            <h4 className="detail-subtitle">{isBoard ? 'Posted Bounties' : 'Available Quests'}</h4>
            {[...available].sort((a, b) => a.level - b.level).map((q) => (
              <div key={q.id} className="npc-quest">
                <div className="npc-quest-head">
                  <b>{q.name}</b>
                  <span className="npc-quest-pills">
                    {q.repeatable && <span className="req-pill bounty-pill">🔁 Bounty</span>}
                    <span className="req-pill">Lv {q.level}</span>
                  </span>
                </div>
                <p className="quest-text">{q.text}</p>
                {q.objectives.map((obj, i) => (
                  <div key={i} className="quest-obj">
                    <span>▫ {obj.label}</span>
                    <b>0/{obj.count}</b>
                  </div>
                ))}
                <div className="quest-rewards">
                  <span>🎁</span>
                  <b>+{q.rewards.xp} XP</b>
                  <b>+{q.rewards.gold}g</b>
                  {(q.rewards.items || []).map((it) => (
                    <span key={it.id} className="quest-reward-item">
                      {ITEMS[it.id]?.icon} {ITEMS[it.id]?.name}
                      {it.qty > 1 ? ` ×${it.qty}` : ''}
                    </span>
                  ))}
                </div>
                <button type="button" className="gold-btn small" onClick={() => actions.acceptQuest(q.id)}>
                  {q.repeatable ? 'Accept Bounty' : 'Accept Quest'}
                </button>
              </div>
            ))}
          </>
        )}
        {cooldown.length > 0 && (
          <>
            <h4 className="detail-subtitle">Restocking</h4>
            <div className="cooldown-list">
              {cooldown.map(({ quest, remaining }) => (
                <div key={quest.id} className="cooldown-row">
                  <span>{quest.name}</span>
                  <b>
                    {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
                  </b>
                </div>
              ))}
            </div>
          </>
        )}
        {completedHere.length > 0 && (
          <p className="muted small-note">
            Completed for {npc.name}: {completedHere.map((q) => q.name).join(', ')}
          </p>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Help & settings
// ---------------------------------------------------------------------------

function KeybindsPanel({ state, actions, close }) {
  const [capturing, setCapturing] = useState(null);
  const [notice, setNotice] = useState(null);
  const kb = getKeybinds(state);
  const hotbar = engine.getHotbar(state);

  useEffect(() => {
    if (!capturing) return undefined;
    const onKey = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      const token = normalizeKey(e.key);
      if (token === 'escape') {
        setCapturing(null);
        setNotice(null);
        return;
      }
      if (token === 'backspace' || token === 'delete') {
        actions.unbindKeybind(capturing);
        setCapturing(null);
        setNotice({ kind: 'ok', text: 'Key unbound. Click the button again to assign a new key.' });
        return;
      }
      if (token === null) return;
      if (RESERVED_KEYS.includes(token)) {
        setNotice({ kind: 'warn', text: `${keyLabel(token)} is reserved for movement or closing panels. Choose another key.` });
        return;
      }
      const result = actions.assignKeybind(capturing, token);
      if (result?.ok) {
        setNotice({
          kind: 'ok',
          text: result.displaced
            ? `Bound ${keyLabel(token)}. Swapped keys with ${KEYBIND_ACTIONS.find((a) => a.id === result.displaced)?.label || 'another action'}.`
            : `Bound ${keyLabel(token)}.`,
        });
      }
      setCapturing(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [capturing, actions]);

  return (
    <Modal title="Keybinds & Controls" icon="⌨️" onClose={close} wide extraClass="keybinds-modal">
      <div className="keybinds-topline">
        <span className="muted small-note">
          Click a key button, then press the key you want. Conflicts swap automatically. Backspace unbinds a key.{' '}
          <b>W A S D</b> (movement) and <b>Esc</b> (close panels) are reserved.
        </span>
      </div>
      {notice && <div className={`keybind-notice ${notice.kind}`}>{notice.text}</div>}
      <div className="keybinds-grid">
        {KEYBIND_GROUPS.map((group) => (
          <section key={group} className="keybind-group">
            <h3 className="side-title">{group}</h3>
            <div className="keybind-list">
              {KEYBIND_ACTIONS.filter((a) => a.group === group).map((action) => {
                const ability = action.slot != null ? hotbar[action.slot] : null;
                const isCapturing = capturing === action.id;
                const bound = kb[action.id];
                return (
                  <div key={action.id} className={`keybind-row ${isCapturing ? 'is-capturing' : ''}`}>
                    <span className="keybind-icon">{action.slot != null ? ability?.icon || '·' : action.icon}</span>
                    <div className="keybind-info">
                      <b>
                        {action.slot != null
                          ? `Slot ${action.slot + 1}${ability ? ` — ${ability.name}` : ' — Empty'}`
                          : action.label}
                      </b>
                      <small>{action.slot != null ? ability?.desc || 'Unlocks as you level up or choose a specialization' : action.desc}</small>
                    </div>
                    <button
                      type="button"
                      className={`keybind-key ${isCapturing ? 'is-listening' : ''} ${bound ? '' : 'is-unbound'}`}
                      onClick={() => {
                        setNotice(null);
                        setCapturing(isCapturing ? null : action.id);
                      }}
                      title="Click, then press a new key. Backspace unbinds."
                    >
                      {isCapturing ? 'Press a key…' : keyLabel(bound)}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <div className="keybinds-actions">
        <button
          type="button"
          className="gold-btn small"
          onClick={() => {
            actions.resetKeybinds();
            setCapturing(null);
            setNotice({ kind: 'ok', text: 'All keys reset to defaults.' });
          }}
        >
          ↺ Reset Keys to Defaults
        </button>
        <button
          type="button"
          className="ghost-btn"
          onClick={() => {
            actions.resetBarPosition();
            setNotice({ kind: 'ok', text: 'Spell bar moved back to the bottom center.' });
          }}
        >
          ↺ Reset Spell Bar Position
        </button>
        <span className="muted small-note keybinds-tip">
          Tip: drag the ⠿ handle above the spell bar to move it; double-click the handle to snap it back to the bottom.
        </span>
      </div>
    </Modal>
  );
}

function HelpPanel({ state, actions, close, openModal }) {
  const soundOn = state.settings?.sound !== false;
  const kb = getKeybinds(state);
  const abilityKeys = Array.from({ length: 12 }, (_, i) => keyLabel(kb[`ability${i}`])).join(' ');
  return (
    <Modal title="Help & Settings" icon="❔" onClose={close} wide extraClass="help-modal">
      <div className="help-layout">
        <div className="help-col">
          <h3 className="side-title">Controls</h3>
          <table className="controls-table">
            <tbody>
              <tr><td>Left click ground</td><td>Walk to location</td></tr>
              <tr><td>Left click monster / resource / NPC (or its nameplate)</td><td>Target, gather, or talk — clicks near objects count too</td></tr>
              <tr><td>Right-drag or drag</td><td>Orbit camera</td></tr>
              <tr><td>Mouse wheel / pinch</td><td>Zoom camera</td></tr>
              <tr><td>{keyLabel(kb.cameraLeft)} / {keyLabel(kb.cameraRight)}</td><td>Rotate camera</td></tr>
              <tr><td>W A S D</td><td>Move (camera-relative)</td></tr>
              <tr><td className="keys-cell">{abilityKeys}</td><td>Use hotbar abilities</td></tr>
              <tr><td>{keyLabel(kb.target)}</td><td>Target nearest enemy</td></tr>
              <tr><td>{keyLabel(kb.mount)} / {keyLabel(kb.hearthstone)}</td><td>Mount / Hearthstone</td></tr>
              <tr><td>{keyLabel(kb.food)} / {keyLabel(kb.potion)}</td><td>Eat food / drink potion</td></tr>
              <tr>
                <td>
                  {[kb.panelInventory, kb.panelSkills, kb.panelProfessions, kb.panelTalents, kb.panelCharacter, kb.panelQuests, kb.panelMap, kb.panelKeybinds, kb.panelHelp]
                    .map((k) => keyLabel(k))
                    .join(' ')}
                </td>
                <td>Panels (bag, skills, craft, talents, hero, quests, map, keys, help)</td>
              </tr>
              <tr><td>Esc</td><td>Close panel</td></tr>
            </tbody>
          </table>
          <div className="help-controls-actions">
            <button type="button" className="ghost-btn" onClick={() => openModal('keybinds')}>
              ⌨️ Configure Keybinds ({keyLabel(kb.panelKeybinds)})
            </button>
            <span className="muted small-note">Every ability slot, utility, camera and panel key can be rebound and saved.</span>
          </div>
          <h3 className="side-title" style={{ marginTop: 16 }}>How to Play</h3>
          <ul className="help-tips">
            <li><b>Gather:</b> click glowing trees, ore veins, herbs, fishing ripples or dig sites. You walk over and gather automatically.</li>
            <li><b>Craft:</b> open Professions ({keyLabel(kb.panelProfessions)}) to smelt, cook, brew, stitch, enchant and forge. Higher tiers need higher skill levels.</li>
            <li><b>Fight:</b> click a monster to walk into range and auto-attack. Press ability keys while in range. Rage builds with auto-attacks; mana regenerates; energy is fast.</li>
            <li><b>Spell bar:</b> drag the ⠿ handle above the bar to move it anywhere on screen; double-click the handle to snap it back. Its position is saved with your character.</li>
            <li><b>Keybinds:</b> open Keybinds ({keyLabel(kb.panelKeybinds)}) to remap ability keys, utilities, camera rotation and panel shortcuts. Conflicts swap keys automatically.</li>
            <li><b>Level 10:</b> choose a specialization ({keyLabel(kb.panelTalents)}) for two signature abilities and a passive bonus.</li>
            <li><b>Level 20:</b> press {keyLabel(kb.mount)} to mount up for +90% movement speed outside combat.</li>
            <li><b>Quests:</b> accept from quest givers with ❗, complete objectives, and rewards arrive automatically.</li>
            <li><b>Flight paths:</b> use the World Map ({keyLabel(kb.panelMap)}) or a flight master to fly between town hubs for gold.</li>
            <li><b>Death:</b> you respawn at the nearest graveyard for free. No item loss.</li>
          </ul>
          <button
            type="button"
            className="gold-btn"
            onClick={() => {
              if (actions.fastTravel('crossroads', { free: true })) close();
            }}
            title="Emergency teleport to town"
          >
            🏠 Emergency Return to Crossroads (free)
          </button>
        </div>
        <div className="help-col">
          <h3 className="side-title">Settings</h3>
          <div className="settings-box">
            <button type="button" className={`toggle-btn ${soundOn ? 'is-on' : ''}`} onClick={() => actions.toggleSound()}>
              {soundOn ? '🔊 Sound: On' : '🔇 Sound: Off'}
            </button>
            <p className="muted small-note">Sound effects are synthesized in your browser with WebAudio. No audio files needed.</p>
          </div>
          <h3 className="side-title" style={{ marginTop: 16 }}>Character</h3>
          <div className="settings-box">
            <p className="muted small-note">
              {state.name} · Level {state.level} {RACES[state.race]?.name} {CLASSES[state.className]?.name}. Progress is saved automatically in this browser.
            </p>
            <button
              type="button"
              className="danger-btn"
              onClick={() => {
                if (window.confirm('Abandon this hero and start a new character? Your saved progress will be erased.')) {
                  actions.newCharacter();
                }
              }}
            >
              🗑️ Abandon Hero &amp; New Character
            </button>
          </div>
          <h3 className="side-title" style={{ marginTop: 16 }}>About</h3>
          <p className="muted small-note">
            Azerothscape is a fan-made, non-commercial browser RPG inspired by RuneScape's skilling sandbox and World of Warcraft's world and classes.
            Everything is procedural: terrain, models, effects and sound are generated in code. World of Warcraft is a trademark of Blizzard Entertainment;
            this project is not affiliated with or endorsed by Blizzard.
          </p>
          <div className="help-links">
            <span>Built with React + Three.js + Vite</span>
            <span>Hosted on Netlify · Source on GitHub</span>
            <a className="discord-link" href="https://discord.gg/as4nU8eVaw" target="_blank" rel="noopener noreferrer">
              💬 Playtesting new builds? Join the Alias Games Discord →
            </a>
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Modal router
// ---------------------------------------------------------------------------

export default function GameModal({ modal, state, actions, close, openModal }) {
  if (!modal) return null;
  switch (modal.type) {
    case 'inventory':
      return <InventoryPanel state={state} actions={actions} close={close} openModal={openModal} />;
    case 'bank':
      return <BankPanel state={state} actions={actions} close={close} />;
    case 'vendor':
      return <VendorPanel state={state} actions={actions} close={close} />;
    case 'professions':
      return <ProfessionsPanel state={state} actions={actions} close={close} initialTab={modal.data} />;
    case 'skills':
      return <SkillsPanel state={state} close={close} />;
    case 'quests':
      return <QuestsPanel state={state} close={close} />;
    case 'map':
      return <WorldMapPanel state={state} actions={actions} close={close} />;
    case 'talents':
      return <TalentsPanel state={state} actions={actions} close={close} />;
    case 'character':
      return <CharacterPanel state={state} close={close} openModal={openModal} />;
    case 'npc':
      return <NpcPanel state={state} actions={actions} close={close} npcId={modal.data} />;
    case 'keybinds':
      return <KeybindsPanel state={state} actions={actions} close={close} />;
    case 'help':
      return <HelpPanel state={state} actions={actions} close={close} openModal={openModal} />;
    default:
      return null;
  }
}
