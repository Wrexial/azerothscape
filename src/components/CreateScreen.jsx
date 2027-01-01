import { useMemo, useState } from 'react';
import { ABILITY_LIST, CLASSES, RACES, RESOURCES } from '../game/classes.js';
import { SPECS_BY_CLASS } from '../game/classes.js';
import { initAudio } from '../audio.js';

const NAME_PARTS = {
  human: ['Aiden', 'Mara', 'Tobias', 'Elise', 'Rowan', 'Lena'],
  orc: ['Garok', 'Thruma', 'Grosh', 'Uzka', 'Drakka', 'Morg'],
  dwarf: ['Brom', 'Helga', 'Thrain', 'Dagna', 'Kildrak', 'Bryn'],
  nightelf: ['Aelith', 'Faelar', 'Sylara', 'Thalor', 'Ilyana', 'Rin'],
  undead: ['Mortis', 'Sylvi', 'Graven', 'Mirelle', 'Dusk', 'Corvin'],
  tauren: ['Khan', 'Aponi', 'Tahu', 'Yuma', 'Chetan', 'Nokee'],
  troll: ['Zul', 'Jin', 'Ral', 'Vex', 'Kaz', 'Malo'],
  bloodelf: ['Kael', 'Lira', 'Sorel', 'Vela', 'Aeron', 'Ithi'],
};

const NAME_SUFFIX = ['Stormborn', 'Dawnblade', 'Emberhand', 'Frostwarden', 'Swiftfoot', 'Ironheart', 'Moonward', 'Ashwalker', 'Skysong', 'Grimward'];

export default function CreateScreen({ onStart, hasSave }) {
  const [name, setName] = useState('Aiden');
  const [race, setRace] = useState('human');
  const [className, setClassName] = useState('warrior');

  const cls = CLASSES[className];
  const raceDef = RACES[race];
  const resDef = RESOURCES[cls.resource];

  const baseAbilities = useMemo(
    () =>
      ABILITY_LIST.filter((a) => a.class === className && !a.spec)
        .sort((a, b) => a.unlock - b.unlock)
        .slice(0, 7),
    [className],
  );
  const specs = Object.values(SPECS_BY_CLASS[className] || {});

  const randomName = () => {
    const first = NAME_PARTS[race][Math.floor(Math.random() * NAME_PARTS[race].length)];
    const last = NAME_SUFFIX[Math.floor(Math.random() * NAME_SUFFIX.length)];
    setName(`${first} ${last}`);
  };

  const start = () => {
    initAudio();
    onStart({ name: name.trim() || 'Adventurer', race, className });
  };

  return (
    <div className="create-screen">
      <div className="create-backdrop" aria-hidden="true">
        <div className="create-orb orb-a" />
        <div className="create-orb orb-b" />
        <div className="create-orb orb-c" />
        <div className="create-grid-fade" />
      </div>

      <div className="create-content">
        <header className="create-header">
          <div className="create-sigil">⚔</div>
          <h1 className="create-title">
            AZEROTH<span>SCAPE</span>
          </h1>
          <p className="create-tagline">A 3D RuneScape-style skilling &amp; raiding RPG set in a world of warcraft</p>
          <div className="create-stats-row">
            <span>13 Classes</span>
            <span>175 Abilities</span>
            <span>21 Skills</span>
            <span>18 Quests</span>
            <span>5 Zones · 5 Bosses</span>
          </div>
        </header>

        <div className="create-grid">
          <section className="create-panel">
            <h2 className="panel-title">
              <span className="title-ornament">✦</span> Choose Your Race
            </h2>
            <div className="race-grid">
              {Object.values(RACES).map((r) => (
                <button
                  key={r.id}
                  className={`race-card ${race === r.id ? 'is-selected' : ''}`}
                  onClick={() => setRace(r.id)}
                  type="button"
                >
                  <span className="race-icon">{r.icon}</span>
                  <span className="race-name">{r.name}</span>
                </button>
              ))}
            </div>
            <div className="race-detail">
              <div className="race-detail-head">
                <span className="race-detail-icon">{raceDef.icon}</span>
                <div>
                  <strong>{raceDef.name}</strong>
                  <p>{raceDef.desc}</p>
                </div>
              </div>
              <div className="passive-pill">
                <span>✦ Racial</span> {raceDef.passiveText}
              </div>
            </div>

            <h2 className="panel-title second-title">
              <span className="title-ornament">✦</span> Choose Your Class
            </h2>
            <div className="class-grid">
              {Object.values(CLASSES).map((c) => (
                <button
                  key={c.id}
                  className={`class-card ${className === c.id ? 'is-selected' : ''}`}
                  onClick={() => setClassName(c.id)}
                  type="button"
                  style={{ '--class-color': c.color }}
                >
                  <span className="class-icon">{c.icon}</span>
                  <span className="class-name">{c.name}</span>
                  <span className="class-role">{c.role}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="create-panel preview-panel">
            <h2 className="panel-title">
              <span className="title-ornament">✦</span> Your Hero
            </h2>
            <div className="name-row">
              <label htmlFor="hero-name">Name</label>
              <div className="name-input-wrap">
                <input
                  id="hero-name"
                  value={name}
                  maxLength={18}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Adventurer"
                  autoComplete="off"
                />
                <button type="button" className="dice-btn" onClick={randomName} title="Random name">
                  🎲
                </button>
              </div>
            </div>

            <div className="preview-hero" style={{ '--class-color': cls.color }}>
              <div className="preview-portrait">{cls.icon}</div>
              <div className="preview-hero-text">
                <h3>{cls.name}</h3>
                <p>
                  {raceDef.name} · {cls.role} · {cls.armor} armor
                </p>
              </div>
              <div className="preview-level">Lv 1</div>
            </div>

            <p className="preview-desc">{cls.desc}</p>

            <div className="preview-block">
              <h4>
                <span className="res-dot" style={{ background: resDef.color }} /> {resDef.name}
              </h4>
              <p>{resDef.desc}</p>
            </div>

            <div className="preview-block">
              <h4>Core Abilities</h4>
              <div className="preview-abilities">
                {baseAbilities.map((a) => (
                  <div className="preview-ability" key={a.id} title={`${a.name} (unlocks at level ${a.unlock}): ${a.desc}`}>
                    <span className="pa-icon">{a.icon}</span>
                    <span className="pa-name">{a.name}</span>
                    <span className="pa-lvl">Lv {a.unlock}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="preview-block">
              <h4>Specializations · chosen at level 10</h4>
              <div className="preview-specs">
                {specs.map((s) => (
                  <div className="preview-spec" key={s.id}>
                    <span className="ps-icon">{s.icon}</span>
                    <div>
                      <strong>{s.name}</strong>
                      <small>{s.passiveText}</small>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <button type="button" className="start-btn" onClick={start}>
              <span>Enter Azeroth</span>
              <small>{name.trim() || 'Adventurer'} · {raceDef.name} {cls.name}</small>
            </button>
            {hasSave && <p className="create-note save-note">Starting a new hero replaces your existing save.</p>}
            <p className="create-note">Progress saves automatically in this browser. Works with mouse, keyboard and touch.</p>
          </section>
        </div>

        <footer className="create-footer">
          Fan-made, non-commercial project. World of Warcraft and its characters are trademarks of Blizzard Entertainment. This project is not
          affiliated with or endorsed by Blizzard.
          <br />
          <a className="discord-link" href="https://discord.gg/as4nU8eVaw" target="_blank" rel="noopener noreferrer">
            💬 Playtesting new builds? Join the Alias Games Discord →
          </a>
        </footer>
      </div>
    </div>
  );
}
