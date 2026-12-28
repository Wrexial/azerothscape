# Azerothscape

**A 3D RuneScape-style skilling & raiding RPG set in a World of Warcraft–inspired world.**  
Pick from **13 classes** and 8 races, explore six hand-built 3D zones, master 21 skills, craft or loot 110 pieces of gear, choose a specialization, and bring down five elite bosses — including the Echo of Kel'Thuzad.

Built with **React 18 + Three.js + Vite**, fully client-side, saved automatically in your browser. Hosted on **Netlify**, source on **GitHub**.

> **Play now:** https://azerothscape.netlify.app  
> **Source:** https://github.com/Wrexial/azerothscape

[![Netlify Status](https://api.netlify.com/api/v1/badges/b246efb3-c3f3-4142-b9fb-3b27215dbe12/deploy-status)](https://app.netlify.com/projects/azerothscape)

> **Fan-made, non-commercial project.** World of Warcraft and its characters are trademarks and copyrights of Blizzard Entertainment. This project is not affiliated with or endorsed by Blizzard. All art, models, terrain, effects and sounds are original and generated in code — no Blizzard assets are included.

---

## Screenshots

| Character creation | Elwynn Vale |
| --- | --- |
| ![Create screen](docs/create.jpg) | ![Elwynn Vale](docs/elwynn.jpg) |

| Gathering ore | Fighting a forest wolf |
| --- | --- |
| ![Gathering copper](docs/gathering.jpg) | ![Combat](docs/combat.jpg) |

| Durotar Wastes (Razor Hill) | Icecrown boss fight |
| --- | --- |
| ![Durotar](docs/durotar.jpg) | ![Boss fight](docs/boss.jpg) |

| Specializations & talents | Professions & crafting |
| --- | --- |
| ![Talents](docs/talents.jpg) | ![Professions](docs/professions.jpg) |

| Skills panel | World map & flight paths |
| --- | --- |
| ![Skills](docs/skills.jpg) | ![World map](docs/map.jpg) |

| Inventory & equipment | NPC quest dialog |
| --- | --- |
| ![Inventory](docs/inventory.jpg) | ![NPC dialog](docs/npc.jpg) |

| Keybinds & controls |
| --- |
| ![Keybinds panel](docs/keybinds.jpg) |

*A 28-action keybind editor (conflicts swap, Backspace unbinds, reset to defaults) and a spell bar you can drag anywhere on screen.*

---

## Features

### A living 3D world
- **True 3D, no game engine needed** — procedural low-poly terrain, water, clouds, biome-coloured vertex terrain and a third-person orbit camera built with Three.js.
- **Six zones, one seamless continent**: The Crossroads (central hub), Elwynn Vale (lush forest, Lv 1–10), Durotar Wastes (red canyons, Lv 8–20), Ashenvale Glade (dark twilight forest, Lv 18–32), Tanaris Dunes (desert, Lv 30–46) and Icecrown Peaks (frozen mountains, Lv 46–60). Each zone has its own sky, fog, terrain palette, trees, mobs and mood.
- **Towns with landmarks**: every hub has a quest giver, vendor, banker, flight master, furnace, anvil, cooking fire, a glowing rune shrine, lamp posts, crates, barrels, houses and a flight roost. Click stations to jump straight into crafting.
- **Click-to-move, RuneScape style**: click the ground to walk, click trees/ore/herbs/fishing ripples/dig sites to gather, click monsters to attack, click NPCs to talk. Picking is forgiving: exact mesh raycasts fall back to generous screen-space hit areas around each object, nameplates are clickable directly (with glowing hover feedback), and the cursor turns into a pointer over anything interactable — on desktop and with extra touch padding on mobile. Also supports WASD, camera orbit (drag / Q / E), zoom (wheel / pinch), and touch.
- **Atmosphere**: zone-blended sky and fog, animated water, drifting clouds, swaying trees, rippling fishing spots, flickering fires, rotating rune crystals, and glowing spell effects.

### 13 classes · 175 abilities
Every class has its own resource mechanic, a 10-ability base kit, and **two specializations** (chosen at level 10) that each unlock two more abilities. Every class's full kit fits a 12-slot hotbar. Every ability has its own icon, school, cost, cooldown, range and effect list — projectiles, AoE rings, bleeds, poisons, burns, stuns, roots, slows, shields, HoTs, heals, charges, grips, summons and much more.

| Class | Resource | Role | Specializations |
| --- | --- | --- | --- |
| ⚔️ Warrior | Rage | Melee | **Arms** (Mortal Strike, Bladestorm) · **Fury** (Rampage, Avatar) |
| 🔮 Mage | Mana | Caster | **Fire** (Combustion, Dragon's Breath) · **Frost** (Icy Veins, Glacial Spike) |
| 🗡️ Rogue | Energy + Combo Points | Melee | **Assassination** (Mutilate, Vendetta) · **Combat** (Killing Spree, Adrenaline Rush) |
| 🌟 Paladin | Mana + Holy Power | Hybrid | **Retribution** (Blade of Justice, Avenging Wrath) · **Protection** (Shield of the Righteous, Guardian of Ancient Kings) |
| 🏹 Hunter | Focus | Ranged | **Marksmanship** (Chimera Shot, Trueshot Aura) · **Beast Mastery** (Bestial Wrath, Dire Beast) |
| ✨ Priest | Mana | Caster | **Discipline** (Penance, Power Infusion) · **Shadow** (Vampiric Touch, Shadowform) |
| ⚡ Shaman | Mana | Hybrid | **Elemental** (Lava Burst, Ascendance) · **Enhancement** (Lava Lash, Windfury) |
| 🍃 Druid | Mana | Hybrid | **Balance** (Starsurge, Celestial Alignment) · **Feral** (Ferocious Bite, Berserk) |
| 👿 Warlock | Mana | Caster | **Destruction** (Chaos Bolt, Dark Soul) · **Affliction** (Drain Soul, Death Coil) |
| 💀 Death Knight | Runic Power | Melee | **Frost** (Obliterate, Frostwyrm's Fury) · **Blood** (Heart Strike, Vampiric Blood) |
| 😈 Demon Hunter | Fury | Melee | **Havoc** (Essence Break, The Hunt) · **Vengeance** (Soul Cleave, Fel Devastation) |
| 🥋 Monk | Energy + Chi | Melee | **Windwalker** (Fists of Fury, Storm Earth and Fire) · **Brewmaster** (Celestial Brew, Invoke Niuzao) |
| 🐉 Evoker | Essence | Caster | **Devastation** (Dragonrage, Shattering Star) · **Preservation** (Dream Breath, Rewind) |

Highlights:
- **Combat depth**: auto-attacks, GCD, cooldowns, critical strikes, damage-over-time ticks, shields, HoTs, buffs/debuffs, dodge, armor damage reduction, elite CC resistance, boss **enrage** at 50% health, combo-point, Holy Power and Chi finishers, and summons (hunter wolf, warlock imp, death knight ghoul, shaman feral spirits, druid treant, dire beast, Windwalker spirits and Brewmaster's Niuzao). Pets fight beside you on screen. Demon Hunters wield glowing twin warglaives and a fel blindfold; Evokers spread glowing dragon wings and horns.
- **Class resources**: Rage builds from auto-attacks and decays out of combat; Energy regenerates fast; Mana pools grow with level; Focus regenerates; Runic Power is generated by rune strikes and spent on frost/unholy powers. **Fury** (Demon Hunter) is built by Demon's Bite, Fel Rush and auto-attacks; **Chi** (Monk) are finisher points earned by Tiger Palm and Keg Smash; **Essence** (Evoker) is a fast-regenerating well powering breath and disintegrate spells.
- **8 races** with mechanical racial passives (Human, Orc, Dwarf, Night Elf, Undead, Tauren, Troll, Blood Elf) and distinct 3D models (horns, tusks, pointed ears, glowing undead eyes, scale).
- **5 talents** (Might, Fortitude, Precision, Alacrity, Vitality), 5 ranks each, 1 point per 5 levels.

### 21 skills, RuneScape style
All skills have independent XP curves up to level 99 with individual level-up toasts and a 21-skill Total Level.

- **Combat (6):** Attack, Strength, Defense, Ranged, Sorcery, Faith — trained by using relevant abilities, auto-attacks, taking hits and healing. Your class's primary skill adds Power; Defense adds armor and health; Faith boosts healing.
- **Gathering (6):**
  - **Mining** — 6 ore tiers (Copper → Runite) with level requirements, respawning veins and a chance to pop gems.
  - **Woodcutting** — 6 tree tiers (Oak → Frostbark) across the zones.
  - **Fishing** — click shoreline ripples in each zone's lake for 5 fish tiers.
  - **Herbalism** — 5 herbs (Peacebloom → Icecap).
  - **Skinning** — automatically skin beasts you slay for 5 hide tiers.
  - **Archaeology** — excavate dig sites in Tanaris for relics, gold and XP.
- **Artisan (9):**
  - **Smithing** — smelt ores/alloys into 8 bars and forge swords, axes, daggers, helms, chestplates, legplates and warboots (56 recipes).
  - **Fletching** — carve 6 tiers of bows and staves from logs.
  - **Leatherworking** — stitch 5 tiers of leather armor.
  - **Tailoring** — weave 4 tiers of cloth hoods, robes and leggings.
  - **Cooking** — cook 5 kinds of fish into percentage-healing food.
  - **Alchemy** — brew healing/mana potions and elixirs (+damage, damage reduction, flask) from herbs and vials.
  - **First Aid** — weave 4 tiers of bandages.
  - **Enchanting** — disenchant any gear into Arcane Dust and inscribe 4 permanent-stat **enchant scrolls**.
  - **Jewelcrafting** — set 5 tiers of gems into rings and trinkets.

139 recipes in total. Crafting uses the same inventory as everything else, shows have/need ingredient counts, and grants skill XP.

### Gear, loot, inventory & economy
- **110 generated gear items** across 7 equipment slots (weapon, helm, chest, legs, boots, ring, trinket), with Power, Armor, Stamina and Crit stats and level requirements. Loot rolls prefer class-appropriate weapon types.
- **28-slot bag** with stackable materials (up to 999), unique gear instances, click-to-inspect details, equip/unequip, sell, disenchant, and auto-sell overflow.
- **120-slot bank** with individual deposits/withdrawals plus "Deposit All Materials".
- **Vendors** sell vials, potions, food and starter weapons; buy anything, or one-click sell all relics.
- **Gold** from kills, quests, relic sales and auto-sold overflow. Human/racial gold bonuses apply.
- **Quick-use keys**: `F` eats the best food/bandage, `G` drinks the best potion.

### Quests, bosses & travel
- **18 quests** across all hubs: kill, gather, craft and archaeology objectives, auto-completing with XP, gold, gear and consumable rewards. Quest givers show a bouncing gold `❗`; the HUD tracker shows live progress.
- **5 elite bosses** — Hogger (Elwynn), Jin'Zakk the Hexer (Durotar), Shade of Xavius (Ashenvale), Oggrak the Sandbreaker (Tanaris) and Echo of Kel'Thuzad (Icecrown). Bosses have 3.1× health, a golden crown, an aura ring, hit harder, enrage at 50% HP, drop two pieces of gear and respawn after 75 seconds.
- **80 monster spawns** across 15 monster types using 9 procedural 3D archetypes (boar, wolf, scorpion, spider, lizard, ogre, humanoid, undead, skeleton) with elite scaling, idle bob, aggro lunge and nameplates with health bars.
- **Flight paths**: every hub has a flight master; open the world map (`M`) and fly between hubs for a gold cost that scales with distance.
- **Hearthstone** (`X`): return to the Crossroads on a 2-minute cooldown.
- **Mount** (`Z`, level 20+): +90% movement speed outside combat.
- **Death is forgiving**: you release to the nearest graveyard with 65% health, no item loss, and mobs drop aggro.

### Interface & quality of life
- Full HUD: player frame (HP, resource, XP, Combo/Holy Power/Chi pips, buffs), target frame (HP, DoTs, debuffs, enrage), quest tracker, action bar with 12 ability slots + cooldown/GCD overlays + cost labels, five utility buttons, scrolling combat log, toast notifications, and a circular canvas minimap.
- **Custom keybinds (28 actions)**: remap every ability slot, utility button (mount, hearthstone, food, potion, target), camera rotation key and panel shortcut from the **Keybinds & Controls** panel (`B`). Click a key button and press a key; conflicts swap keys automatically, Backspace unbinds, and one click resets everything to defaults. Labels on the action bar, utility buttons, side menu and Help panel update instantly, and bindings persist in your save. `W A S D` movement and `Esc` are reserved.
- **Movable spell bar**: drag the small ⠿ handle above the action bar to place the spell bar anywhere on screen; it is clamped to stay inside the viewport, works with mouse and touch, saves its position with your character, and double-clicking the handle snaps it back to bottom-center.
- Panels: **Inventory**, **Skills** (with "how to train" lists), **Professions** (9 tabs, ingredient counts, craft ×1/×5, disenchant list), **Talents & Specializations**, **Character sheet** (full stats, equipment, records), **Quest Log**, **World Map & flight paths**, **Keybinds & Controls**, **Bank**, **Vendor**, **NPC quest dialog**.
- **Synthesized sound effects** via WebAudio (hits, casts, gathering, heals, level-ups, quests, deaths) with a toggle — zero audio files.
- **Autosave** to `localStorage` every 4 seconds, on tab hide and on unload. Reloading restores level, gear, position, quests, bank, cooldowns-independent state, world mob/node respawns, settings and logs.
- Responsive layout for desktop and mobile/touch, with pinch-zoom and one-finger orbit camera.

---

## Controls

| Input | Action |
| --- | --- |
| **Left click ground** | Walk to location |
| **Left click monster / resource / NPC / station** | Target, gather, talk, or open crafting |
| **Right-drag or drag** | Orbit camera |
| **Mouse wheel / pinch** | Zoom camera |
| **Q / E** (default) | Rotate camera (hold; remappable) |
| **W A S D** | Camera-relative movement (reserved) |
| **1 2 3 4 5 6 7 8 9 0 - =** (default) | Use hotbar abilities 1–12 (remappable) |
| **Tab** (default) | Target nearest enemy (remappable) |
| **Z / X** (default) | Mount / Hearthstone (remappable) |
| **F / G** (default) | Eat food / drink potion (remappable) |
| **I K P N C L M H** + **B** (default) | Bag, Skills, Professions, Talents, Hero, Quests, Map, Help, Keybinds (remappable) |
| **Drag the ⠿ handle** above the spell bar | Move the spell bar anywhere on screen (saved automatically) |
| **Double-click the ⠿ handle** | Snap the spell bar back to bottom-center |
| **Esc** | Close panel (reserved) |

All non-reserved keys can be rebound from **Keybinds & Controls** (`B`): click a key button, press the new key, and if another action already uses it the two swap keys automatically. Backspace unbinds a key, **Reset Keys to Defaults** restores everything, and bindings plus the spell bar position are saved with your character.

---

## Getting started

```bash
npm install
npm run dev       # http://localhost:5173
npm test          # node --test tests/*.test.js  (29 tests)
npm run build     # production build to dist/
npm run preview   # preview the build
npm run smoke     # build + headless Chrome/Edge end-to-end playthrough (screenshots to smoke-out/)
```

`npm run smoke` needs Chrome or Edge installed (set `CHROME_PATH` if it is somewhere unusual). It starts a local preview, drives the real 3D game through CDP and checks 33 behaviours including 3D click raycasting, forgiving near-click picking, clickable nameplates, hover cursor feedback, WASD/camera rotation, keybind capture + routing + reset, spell-bar dragging + reset, gathering, quests, UI panels, flight paths, boss combat, persistence and zero console errors.

### Deploying

- **Netlify**: static build (`npm run build`, publish `dist`), configured in `netlify.toml` with SPA redirects and immutable asset caching. The live site is https://azerothscape.netlify.app. The project is linked to this GitHub repo (deploy key + repo webhook), so every push to `main` triggers a production deploy automatically.
- **GitHub**: `main` is the deploy branch; `.github/workflows/ci.yml` runs `npm ci`, `npm test` and `npm run build` on Node 20 for every push/PR.

---

## Architecture

```
azerothscape/
├── index.html                  meta, fonts, favicon, manifest
├── netlify.toml                build + SPA redirects + asset caching
├── vite.config.js              React plugin + manual chunks (three / react / game data)
├── public/                     favicon.svg, manifest.webmanifest, og-image.svg
├── docs/                       README screenshots
├── scripts/smoke.mjs           headless browser playthrough + screenshots
├── tests/
│   ├── data.test.js            data integrity (abilities, items, recipes, world, quests)
│   ├── engine.test.js          pure engine logic (combat, skills, crafting, quests, save…)
│   ├── keybinds.test.js        keybind defaults, swaps, reserved keys, migration, bar position
│   └── helpers.mjs             deterministic test harness
└── src/
    ├── main.jsx                React entry
    ├── App.jsx                 screen routing, rAF loop, input, autosave, actions
    ├── audio.js                WebAudio synth sound effects
    ├── styles.css              full game UI + responsive layout
    ├── game/                   pure JS game logic (no React, no Three.js, no DOM)
    │   ├── skills.js           21 skills, XP curves, char level curve, mob XP
    │   ├── classes.js          8 races, 13 classes, 7 resources, 175 abilities, 13 classes × 2 specs, talents
    │   ├── keybinds.js         default keybinds, 28 bindable actions, conflict swapping, key normalization, bar position
    │   ├── items.js            181 items incl. 110 generated gear items, tiers, stats, loot rolls
    │   ├── recipes.js          139 crafting recipes generated from tier tables
    │   ├── worldData.js        zones, node types, mob types, NPCs, quests, vendor stock
    │   ├── world.js            seeded noise terrain, lakes, deterministic node/mob/NPC placement
    │   └── engine.js           state, stats, combat, AI, gathering, crafting, quests, travel, save
    ├── three/
    │   ├── models.js           procedural low-poly models (player, mount, pets, mobs, nodes, NPCs, buildings, props)
    │   └── scene.js            Three.js renderer: terrain, water, sky, camera, input/raycasting, VFX, nameplates
    └── components/
        ├── CreateScreen.jsx    race/class/name selection + live class preview
        ├── Hud.jsx             frames, buffs, tracker, action bar, log, toasts, death overlay
        ├── Panels.jsx          all modal panels + NPC dialog + help/settings
        ├── Minimap.jsx         minimap + world map canvas components
        ├── mapDraw.js          shared 2D map drawing
        ├── worldImports.js     re-exports for map drawing
        └── hudImports.js       re-exports for the HUD
```

**Key design decisions**
- The **engine is pure and mutable-but-serializable**: it never touches the DOM, React, Three.js or `localStorage`. All random rolls go through `state._rng` so tests are deterministic. Rendering reads state every frame; React reads it at ~10 Hz for the HUD/menus.
- The **world layout is fully deterministic** from seeded RNG, so engine collision/gathering, the 3D scene, the minimap and the world map all agree on every tree, rock, fish spot, mob and NPC.
- **VFX are event-driven**: the engine pushes lightweight events to `state.fx`; the renderer drains and converts them into projectiles, bursts, rings, pillars, floating combat text, DOM nameplates and sound callbacks.
- `window.__AZ__` is a small debug/automation handle (`state()`, `renderer`, `engine`) used by the smoke test and useful in devtools.

---

## Testing

- **29 node:test tests** (unit + data integrity) run in ~0.2s:
  - data tests validate every ability, spec, item, recipe, quest, giver, mob spawn, node placement, lake, zone and reward reference.
  - keybind tests cover all 28 default bindings, key normalization/labels, conflict swapping, reserved-key rejection, unbinding, save migration/repair, action routing, and spell-bar position validation.
  - engine tests cover all 13 class starter kits (including dedicated Demon Hunter, Monk, Evoker resources, Chi finishers, ox pet, specs and hotbar-size tests), levelling/spec/talents, auto-attack combat + loot + respawns, ability costs/GCD/cooldowns/range/DoTs, shield/HoT/buff interactions, rogue combo points, AoE, gathering/depletion/respawn/quest completion, fishing + cooking + alchemy + consumables, smithing + gear + disenchanting + scrolls, overflow/bank/vendoring, travel/hearthstone/mount restrictions, death/release, pets/expiry, boss enrage, save round-trips and ability reachability at level 60.
- **Browser smoke test** (`npm run smoke`) verifies the real build in headless Chrome/Edge with WebGL and 33 end-to-end checks; see `scripts/smoke.mjs`.

---

## Credits & disclaimer

Azerothscape is a fan-made, non-commercial browser RPG inspired by the skilling sandbox of RuneScape and the world, classes and abilities of World of Warcraft. World of Warcraft is a trademark of Blizzard Entertainment; this project is not affiliated with or endorsed by Blizzard. All code, procedural models, terrain, UI, effects and synthesized sounds are original to this project. Built with React, Three.js, Vite and Netlify.
