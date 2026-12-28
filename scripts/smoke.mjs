// ---------------------------------------------------------------------------
// Browser smoke test — starts Vite preview + headless Chrome/Edge via CDP and
// plays through the game end-to-end: create hero, click world objects in 3D,
// gather, quest, fight, pick a specialization, craft, fly between towns and
// fight the Icecrown boss. Captures screenshots into smoke-out/.
// Run with `npm run smoke` (requires a prior build).
// ---------------------------------------------------------------------------
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.SMOKE_PORT || 4174);
const DEBUG_PORT = Number(process.env.SMOKE_DEBUG_PORT || 9344);
const LIVE_URL = process.env.SMOKE_URL || null;
const BASE = LIVE_URL || `http://127.0.0.1:${PORT}`;
const OUT_DIR = path.join(ROOT, 'smoke-out');

const BROWSER_CANDIDATES = [
  process.env.CHROME_PATH,
  process.env.BROWSER_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const xpToNextLevel = (l) => Math.floor(60 * Math.pow(l, 1.25) + 60 * l);
const totalXpForLevel = (level) => {
  let xp = 0;
  for (let l = 1; l < level; l += 1) xp += xpToNextLevel(l);
  return xp;
};

async function waitFor(fn, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      lastError = err;
    }
    await sleep(120);
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`);
}

function createCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    let nextId = 0;
    ws.addEventListener('open', () => {
      const send = (method, params = {}) =>
        new Promise((res, rej) => {
          const id = ++nextId;
          pending.set(id, { resolve: res, reject: rej });
          ws.send(JSON.stringify({ id, method, params }));
        });
      const evaluate = async (expression) => {
        const out = await send('Runtime.evaluate', {
          expression,
          returnByValue: true,
          awaitPromise: true,
        });
        if (out.exceptionDetails) {
          throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text);
        }
        return out.result?.value;
      };
      resolve({ send, evaluate, close: () => ws.close() });
    });
    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data));
      } catch {
        return;
      }
      if (msg.id && pending.has(msg.id)) {
        const { resolve: res, reject: rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message || 'CDP command failed'));
        else res(msg.result);
      }
    });
    ws.addEventListener('error', () => reject(new Error('Could not connect to browser CDP.')));
  });
}

async function main() {
  if (!LIVE_URL && !existsSync(path.join(ROOT, 'dist', 'index.html'))) {
    throw new Error('dist/index.html missing — run npm run build first.');
  }
  const browserPath = BROWSER_CANDIDATES.find((p) => existsSync(p));
  if (!browserPath) throw new Error('No Chrome/Edge found. Set CHROME_PATH.');
  mkdirSync(OUT_DIR, { recursive: true });

  const userDataDir = mkdtempSync(path.join(os.tmpdir(), 'azerothscape-smoke-'));
  const preview = LIVE_URL
    ? null
    : spawn(
        process.execPath,
        [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
        { cwd: ROOT, stdio: 'ignore' },
      );
  let browser = null;
  let cdp = null;
  try {
    await waitFor(async () => (await fetch(BASE)).ok, 15000, 'Vite preview server');
    browser = spawn(
      browserPath,
      [
        '--headless=new',
        '--no-sandbox',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--disable-background-networking',
        '--mute-audio',
        '--enable-unsafe-swiftshader',
        '--window-size=1440,900',
        `--remote-debugging-port=${DEBUG_PORT}`,
        `--user-data-dir=${userDataDir}`,
        'about:blank',
      ],
      { stdio: 'ignore' },
    );
    await waitFor(async () => (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`)).ok, 15000, 'browser debug endpoint');
    const target = await (
      await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?${encodeURIComponent(`${BASE}/`)}`, { method: 'PUT' })
    ).json();
    cdp = await createCdp(target.webSocketDebuggerUrl);
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

    const ev = async (expression) => cdp.evaluate(expression);
    const screenshot = async (name) => {
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const file = path.join(OUT_DIR, `${name}.png`);
      writeFileSync(file, Buffer.from(shot.data, 'base64'));
      return file;
    };
    const checks = [];
    const check = (name, ok, detail = '') => {
      checks.push({ name, ok: !!ok, detail });
      if (!ok) console.error(`✖ ${name}${detail ? ` — ${detail}` : ''}`);
      else console.log(`✓ ${name}`);
    };
    const clickAt = async (x, y) => {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await sleep(50);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    };
    const press = async (key, code = null) => {
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: code || key, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0 });
      await sleep(70);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: code || key, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0 });
    };
    const tp = async (x, z) => {
      await ev(`(() => {
        const az = window.__AZ__; const s = az.state();
        s.position.x = ${Number(x)}; s.position.z = ${Number(z)};
        s.moveTarget = null; s.pending = null; s.action = null; s.input.x = 0; s.input.z = 0;
        az.renderer.yaw = 0; az.renderer.pitch = 0.57; az.renderer.dist = 17.5;
        return true;
      })()`);
      await sleep(750);
    };
    const screenOf = async (kind, id, extraY = 0) =>
      ev(`(() => {
        const az = window.__AZ__; const s = az.state();
        const p = az.renderer.pickPoint(${JSON.stringify(kind)}, ${JSON.stringify(id)}) || az.renderer.entityPos(s, ${JSON.stringify(kind)}, ${JSON.stringify(id)});
        if (!p) return null;
        return az.renderer.projectPoint(p.x, p.y + ${Number(extraY)}, p.z);
      })()`);
    const clickEntity = async (kind, id, extraY = 0.2) => {
      const p = await screenOf(kind, id, extraY);
      if (!p) return false;
      await clickAt(p.x, p.y);
      return true;
    };
    const stateEval = (body) => ev(`(() => { const az = window.__AZ__; const s = az.state(); ${body} })()`);

    await cdp.evaluate(`(() => {
      window.__smokeErrors = [];
      const push = (m) => window.__smokeErrors.push(String(m));
      const origErr = console.error.bind(console);
      console.error = (...args) => { push(args.map(String).join(' ')); origErr(...args); };
      window.addEventListener('error', (e) => push('window.error: ' + (e.message || e.error)));
      window.addEventListener('unhandledrejection', (e) => push('unhandledrejection: ' + (e.reason && e.reason.message || e.reason)));
      true;
    })()`);

    // ======================= 1. Character creation =========================
    await waitFor(() => ev(`!!document.querySelector('.create-screen')`), 15000, 'create screen');
    await sleep(350);
    check(
      'Create screen renders title + 8 races + 13 classes',
      await ev(`document.querySelector('.create-title')?.textContent.includes('AZEROTH') && document.querySelectorAll('.race-card').length === 8 && document.querySelectorAll('.class-card').length === 13`),
    );
    await screenshot('01-create');

    await ev(`(() => { const cards = [...document.querySelectorAll('.class-card')]; const mage = cards.find((c) => c.textContent.includes('Mage')); if (mage) mage.click(); return true; })()`);
    await sleep(150);
    await ev(`document.querySelector('.start-btn').click(); true`);
    await waitFor(() => ev(`!!document.querySelector('.game-canvas') && !!document.querySelector('.player-frame') && !!window.__AZ__`), 15000, 'game screen');
    await sleep(2200);
    check(
      'HUD renders player frame, 12-slot action bar and minimap',
      await ev(`!!document.querySelector('.player-frame') && !!document.querySelector('.action-bar') && !!document.querySelector('.minimap canvas') && document.querySelectorAll('.ability-slot').length === 12`),
    );
    check('WebGL scene is alive and drawing', await ev(`(() => { const gl = (window.__AZ__.renderer.renderer.getContext()); return !!gl && !gl.isContextLost() && window.__AZ__.renderer.renderer.info.render.calls > 50; })()`));
    check('World mobs + NPCs have nameplates', await ev(`document.querySelectorAll('.plate-mob').length >= 70 && document.querySelectorAll('.plate-npc').length >= 20`));

    // Keyboard movement + camera rotation (camera keys are remappable now).
    const posBeforeMove = await stateEval(`return { x: s.position.x, z: s.position.z };`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 });
    await sleep(650);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 });
    await sleep(200);
    const posAfterMove = await stateEval(`return { x: s.position.x, z: s.position.z };`);
    check(
      'WASD movement works',
      Math.hypot(posAfterMove.x - posBeforeMove.x, posAfterMove.z - posBeforeMove.z) > 1.5,
    );
    const yawBefore = await ev(`window.__AZ__.renderer.yaw`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69 });
    await sleep(380);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69 });
    await sleep(120);
    const yawAfter = await ev(`window.__AZ__.renderer.yaw`);
    check('Camera rotation keys work', Math.abs(yawAfter - yawBefore) > 0.15);

    // ======================= 2. Explore Elwynn Vale ========================
    const copperNode = await stateEval(`const nodes = [...az.renderer.nodeObjs.values()]; const n = nodes.find((e) => e.node.type === 'ore_copper' && e.node.zoneId === 'elwynn'); return { id: n.node.id, x: n.node.x, z: n.node.z };`);
    await tp(copperNode.x, copperNode.z + 6.5);
    await sleep(500);
    await screenshot('02-elwynn');

    // Click the copper vein in 3D to walk over and mine it.
    const clickedNode = await clickEntity('node', copperNode.id, 0);
    check('3D click dispatched on copper vein', clickedNode);
    await waitFor(() => stateEval(`return (s.pending && s.pending.nodeId === ${JSON.stringify(copperNode.id)}) || (s.action && s.action.nodeId === ${JSON.stringify(copperNode.id)}) || az.engine.countItem(s, 'copperOre') > 0;`), 4000, 'node interaction');
    await sleep(2600);
    await screenshot('03-gathering');
    await waitFor(() => stateEval(`return az.engine.countItem(s, 'copperOre') >= 1 && s.skills.mining > 0;`), 12000, 'first ore gathered');
    check(
      'Clicking a 3D resource gathers it (ore + Mining XP)',
      await stateEval(`return az.engine.countItem(s, 'copperOre') >= 1 && s.skills.mining > 0 && s.stats.nodesGathered >= 1;`),
    );

    // ======================= 3. Quest giver NPC in 3D ======================
    const questNpc = await stateEval(`const npc = az.renderer.npcObjs.find((n) => n.npc.id === 'npc_elwynn_quest'); return { id: npc.npc.id, x: npc.npc.x, z: npc.npc.z };`);
    await tp(questNpc.x, questNpc.z + 7);
    check('3D click dispatched on quest giver', await clickEntity('npc', questNpc.id, 0));
    await waitFor(() => ev(`!!document.querySelector('.npc-modal')`), 5000, 'NPC quest dialog');
    check('Clicking a quest giver opens the NPC dialog', await ev(`!!document.querySelector('.npc-modal .npc-quest')`));
    await sleep(250);
    await screenshot('04-npc-dialog');
    await ev(`(() => { const btn = [...document.querySelectorAll('.npc-modal .npc-quest .gold-btn')][0]; if (btn) btn.click(); return true; })()`);
    await waitFor(() => stateEval(`return Object.keys(s.quests.active).length >= 1;`), 4000, 'quest accepted');
    check('Accepting a quest adds it to the tracker', await ev(`document.querySelector('.tracker-quest') !== null`));
    await ev(`document.querySelector('.modal-close').click(); true`);
    await sleep(200);
    // Nameplates are clickable too (much bigger tap target than the 3D model).
    await ev(`document.querySelector('.plate-npc[data-id="npc_elwynn_quest"]')?.click(); true`);
    await waitFor(() => ev(`!!document.querySelector('.npc-modal')`), 4000, 'nameplate opens NPC dialog');
    check('Clicking an NPC nameplate opens its dialog', await ev(`!!document.querySelector('.plate-npc[data-id="npc_elwynn_quest"]') && !!document.querySelector('.npc-modal')`));
    await ev(`document.querySelector('.modal-close').click(); true`);
    await sleep(200);

    // ======================= 3b. Treasure chests & bounty boards ============
    const chest = await stateEval(`const e = [...az.renderer.nodeObjs.values()].find((n) => n.node.kind === 'chest' && n.node.zoneId === 'elwynn'); return { id: e.node.id, x: e.node.x, z: e.node.z };`);
    await tp(chest.x, chest.z + 6.5);
    await sleep(400);
    const goldBeforeChest = await stateEval(`return s.gold;`);
    check('3D click dispatched on treasure chest', await clickEntity('node', chest.id, 0));
    await waitFor(() => stateEval(`return s.stats.chestsOpened >= 1;`), 12000, 'chest opened');
    check(
      'Treasure chest opens for loot and gold',
      await stateEval(`return s.stats.chestsOpened >= 1 && s.gold > ${goldBeforeChest};`),
    );
    const boardNpc = await stateEval(`const e = az.renderer.npcObjs.find((n) => n.npc.id === 'npc_elwynn_board'); return { x: e.npc.x, z: e.npc.z };`);
    await tp(boardNpc.x, boardNpc.z + 7);
    await sleep(250);
    await ev(`document.querySelector('.plate-npc[data-id="npc_elwynn_board"]')?.click(); true`);
    await waitFor(() => ev(`!!document.querySelector('.npc-modal.bounty-modal')`), 4000, 'bounty board dialog');
    check(
      'Bounty board lists repeatable bounties',
      await ev(`document.querySelectorAll('.bounty-modal .bounty-pill').length >= 2 && [...document.querySelectorAll('.bounty-modal .gold-btn')].some((b) => b.textContent.includes('Accept Bounty'))`),
    );
    await sleep(250);
    await screenshot('04b-bounties');
    await ev(`(() => { const btn = [...document.querySelectorAll('.bounty-modal .gold-btn')].find((b) => b.textContent.includes('Accept Bounty')); if (btn) btn.click(); return true; })()`);
    await waitFor(() => stateEval(`return Object.keys(s.quests.active).some((id) => id.startsWith('b_'));`), 3000, 'bounty accepted');
    check('Accepting a bounty adds it to the quest tracker', await ev(`document.querySelector('.tracker-quest') !== null`));
    await ev(`document.querySelector('.modal-close').click(); true`);
    await sleep(200);

    // ======================= 4. Level to 10 & choose spec in UI ============
    await stateEval(`az.engine.addCharXp(s, ${totalXpForLevel(10)}); return s.level;`);
    await waitFor(() => stateEval(`return s.level >= 10;`), 4000, 'level 10');
    await press('n', 'KeyN');
    await waitFor(() => ev(`!!document.querySelector('.talents-modal')`), 5000, 'talents panel');
    await sleep(250);
    await screenshot('05-talents');
    await ev(`(() => { const btn = [...document.querySelectorAll('.spec-card .gold-btn')].find((b) => b.textContent.includes('Fire')); if (btn) btn.click(); return true; })()`);
    await waitFor(() => stateEval(`return s.spec === 'fire';`), 3000, 'fire spec chosen');
    check('Choosing a specialization in the Talents panel works', await stateEval(`return s.spec === 'fire' && az.engine.getHotbar(s).length >= 5;`));
    await ev(`document.querySelector('.modal-close').click(); true`);
    await sleep(200);

    // ======================= 5. Fight a forest wolf in 3D ==================
    const wolf = await stateEval(`const e = [...az.renderer.mobObjs.values()].find((m) => m.spawn.type === 'forestWolf'); return { id: e.id, x: e.spawn.x, z: e.spawn.z };`);
    await tp(wolf.x, wolf.z + 9);
    const wscreen = await screenOf('mob', wolf.id, 0);
    // Hover feedback: moving the mouse over the wolf turns the cursor into a pointer.
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: wscreen.x, y: wscreen.y });
    await sleep(350);
    check('Hovering an interactable shows a pointer cursor', await ev(`document.querySelector('.game-canvas').style.cursor === 'pointer'`));
    // Forgiving click: find a pixel that misses the exact mesh but is within the wolf's
    // generous screen-space hit area, then click it via real mouse events.
    const forgiving = await ev(`(() => {
      const az = window.__AZ__; const p = az.renderer.pickPoint('mob', ${JSON.stringify(wolf.id)});
      const s = az.renderer.projectPoint(p.x, p.y, p.z);
      for (const [dx, dy] of [[30, 0], [-30, 0], [0, 28], [0, -28], [28, 24], [-28, 24], [28, -24], [-28, -24]]) {
        const hit = az.renderer.pickAt(s.x + dx, s.y + dy, { pad: 0 });
        if (hit && !hit.exact && hit.pick.kind === 'mob' && hit.pick.id === ${JSON.stringify(wolf.id)}) {
          return { x: s.x + dx, y: s.y + dy };
        }
      }
      return null;
    })()`);
    check('Near-click proximity picks the wolf even off its mesh', !!forgiving);
    if (forgiving) await clickAt(forgiving.x, forgiving.y);
    await waitFor(() => stateEval(`return s.targetId === ${JSON.stringify(wolf.id)};`), 4000, 'wolf targeted via forgiving click');
    check('Clicking near a monster (not its exact mesh) targets it', true);
    await press('1', 'Digit1'); // fireball
    await sleep(500);
    await press('1', 'Digit1');
    await sleep(320);
    await screenshot('06-combat');
    // Keep casting until the wolf dies (up to ~15s).
    let dead = false;
    for (let i = 0; i < 18; i += 1) {
      await sleep(700);
      if (await stateEval(`return !s.world.mobs[${JSON.stringify(wolf.id)}].alive;`)) {
        dead = true;
        break;
      }
      if (await stateEval(`return s.gcd <= 0;`)) await press('1', 'Digit1');
      if (await stateEval(`return s.dead;`)) break;
    }
    await sleep(500);
    check(
      'Casting abilities from the hotbar damages and kills a monster',
      dead && (await stateEval(`return s.stats.kills >= 1 && s.xp > ${totalXpForLevel(10)};`)),
    );

    // Boost the hero to max level for the later boss fight (toasts expire while we craft/fly).
    await stateEval(`az.engine.addCharXp(s, 3000000); return s.level;`);

    // ======================= 6. Craft via Professions UI ====================
    await stateEval(`az.engine.addItem(s, 'copperOre', 5); return az.engine.countItem(s, 'copperOre');`);
    await ev(`(() => { [...document.querySelectorAll('.side-menu button')].find((b) => b.title.includes('Professions'))?.click(); return true; })()`);
    await waitFor(() => ev(`!!document.querySelector('.prof-layout')`), 5000, 'professions panel');
    await sleep(300);
    check(
      'Professions panel defaults to Smelting and lists recipes',
      await ev(`document.querySelector('.recipe-cat')?.textContent.includes('Smelting') && document.querySelectorAll('.recipe-row').length > 8`),
    );
    await screenshot('07-professions');
    const barsBefore = await stateEval(`return az.engine.countItem(s, 'copperBar');`);
    await ev(`(() => { const row = [...document.querySelectorAll('.recipe-row')].find((r) => r.textContent.includes('Smelt Copper Bar')); const btn = row?.querySelector('.gold-btn'); if (btn) btn.click(); return !!btn; })()`);
    await sleep(350);
    check('Clicking Craft in the Professions panel smelts a bar', (await stateEval(`return az.engine.countItem(s, 'copperBar');`)) === barsBefore + 1);
    await ev(`document.querySelector('.modal-close').click(); true`);
    await sleep(200);

    // ======================= 7. Panels: skills + inventory =================
    await press('k', 'KeyK');
    await waitFor(() => ev(`!!document.querySelector('.skills-modal')`), 5000, 'skills panel');
    check('Skills panel shows all 21 skills', await ev(`document.querySelectorAll('.skill-card').length === 21`));
    await sleep(250);
    await screenshot('08-skills');
    await ev(`document.querySelector('.modal-close').click(); true`);
    await sleep(200);

    await press('i', 'KeyI');
    await waitFor(() => ev(`!!document.querySelector('.inv-layout')`), 5000, 'inventory panel');
    check('Inventory has 28 slots and 7 equipment slots', await ev(`document.querySelectorAll('.inv-main .slot').length === 28 && document.querySelectorAll('.equip-row').length === 7`));
    await sleep(250);
    await screenshot('09-inventory');
    await ev(`document.querySelector('.modal-close').click(); true`);
    await sleep(200);

    // ======================= 7b. Keybinds panel ============================
    await press('b', 'KeyB');
    await waitFor(() => ev(`!!document.querySelector('.keybinds-modal')`), 5000, 'keybinds panel');
    await sleep(250);
    check('Keybinds panel lists all 28 bindable actions', await ev(`document.querySelectorAll('.keybind-row').length === 28`));
    await screenshot('13-keybinds');
    // Rebind ability slot 1 from '1' to 'r' via key capture.
    await ev(`document.querySelector('.keybind-row .keybind-key').click(); true`);
    await waitFor(() => ev(`document.querySelector('.keybind-row .keybind-key')?.textContent.includes('Press a key')`), 2000, 'keybind capture mode');
    await press('r', 'KeyR');
    await waitFor(() => stateEval(`return s.settings.keybinds.ability0 === 'r';`), 3000, 'ability0 rebound');
    check(
      'Capturing a key remaps the ability slot and updates the UI',
      (await stateEval(`return s.settings.keybinds.ability0 === 'r';`)) && (await ev(`document.querySelector('.keybind-row .keybind-key')?.textContent.trim() === 'R'`)),
    );
    // Close the panel and confirm the new key actually routes to the ability (no target -> log message).
    await ev(`document.querySelector('.modal-close').click(); true`);
    await sleep(200);
    const logLenBefore = await stateEval(`return s.log.length;`);
    await press('r', 'KeyR');
    await sleep(250);
    check(
      'The newly bound key triggers the ability slot in game',
      await stateEval(`return s.log.length > ${logLenBefore} && s.log[s.log.length - 1].text.toLowerCase().includes('no target');`),
    );
    // Reopen, reset keys to defaults, verify ability0 is '1' again.
    await press('b', 'KeyB');
    await waitFor(() => ev(`!!document.querySelector('.keybinds-modal')`), 5000, 'keybinds reopen');
    await ev(`(() => { const btn = [...document.querySelectorAll('.keybinds-actions .gold-btn')].find((b) => b.textContent.includes('Reset Keys')); if (btn) btn.click(); return !!btn; })()`);
    await waitFor(() => stateEval(`return s.settings.keybinds.ability0 === '1';`), 3000, 'keybinds reset');
    check(
      'Reset Keys restores default bindings',
      (await stateEval(`return s.settings.keybinds.ability0 === '1' && s.settings.keybinds.ability11 === '=';`)) && (await ev(`document.querySelector('.keybind-row .keybind-key')?.textContent.trim() === '1'`)),
    );
    await ev(`document.querySelector('.modal-close').click(); true`);
    await sleep(200);

    // ======================= 7c. Draggable spell bar =======================
    const gripRect = await ev(`(() => { const g = document.querySelector('.bar-grip'); if (!g) return null; const r = g.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    check('Spell bar has a drag handle', !!gripRect);
    if (gripRect) {
      const gx = gripRect.x;
      const gy = gripRect.y;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: gx, y: gy });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: gx, y: gy, button: 'left', buttons: 1, clickCount: 1 });
      await sleep(60);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: gx + 90, y: gy - 70, button: 'left', buttons: 1 });
      await sleep(60);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: gx + 160, y: gy - 120, button: 'left', buttons: 1 });
      await sleep(90);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: gx + 160, y: gy - 120, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(350);
    }
    const movedPos = await stateEval(`return s.settings.barPosition;`);
    const movedStyle = await ev(`(() => { const w = document.querySelector('.action-bar-wrap'); const r = w.getBoundingClientRect(); return { left: w.style.left, top: w.style.top, cls: w.className, rect: { x: r.left, y: r.top } }; })()`);
    check(
      'Dragging the handle moves the spell bar and persists its position',
      !!movedPos && Number.isFinite(movedPos.xPct) && movedPos.yPct < 0.92 && movedStyle.cls.includes('is-custom') && movedStyle.left !== '' && movedStyle.top !== '',
      JSON.stringify({ movedPos, movedStyle }),
    );
    // Double-click the handle to snap the bar back to bottom-center.
    await ev(`document.querySelector('.bar-grip').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); true`);
    await sleep(300);
    check(
      'Double-clicking the handle resets the spell bar position',
      (await stateEval(`return s.settings.barPosition === null;`)) && (await ev(`!document.querySelector('.action-bar-wrap').classList.contains('is-custom')`)),
    );

    // ======================= 8. Flight paths via World Map =================
    await stateEval(`s.gold = 120; return s.gold;`);
    await press('m', 'KeyM');
    await waitFor(() => ev(`!!document.querySelector('.map-layout')`), 5000, 'world map');
    await sleep(350);
    check('World map renders 8 flight destinations', await ev(`document.querySelectorAll('.flight-row').length === 8`));
    await screenshot('10-map');
    const goldBeforeFlight = await stateEval(`return s.gold;`);
    await ev(`(() => { const row = [...document.querySelectorAll('.flight-row')].find((r) => r.textContent.includes('Razor Hill')); const btn = row?.querySelector('.gold-btn'); if (btn) btn.click(); return true; })()`);
    await waitFor(() => stateEval(`return s.position.x > 60;`), 4000, 'flight to Durotar');
    await sleep(1800);
    check(
      'Flying to Razor Hill deducts gold and moves the hero to Durotar',
      await stateEval(`return s.gold < ${goldBeforeFlight} && s.visited.includes('durotar');`) && (await ev(`!document.querySelector('.map-layout')`)),
    );
    await screenshot('11-durotar');

    // ======================= 8b. New zones: Westfall & Duskwood =============
    await stateEval(`s.gold = 150; return s.gold;`);
    await press('m', 'KeyM');
    await waitFor(() => ev(`!!document.querySelector('.map-layout')`), 5000, 'world map 2');
    await ev(`(() => { const row = [...document.querySelectorAll('.flight-row')].find((r) => r.textContent.includes('Sentinel Hill')); row?.querySelector('.gold-btn')?.click(); return true; })()`);
    await waitFor(() => stateEval(`return s.position.z > 110 && Math.abs(s.position.x) < 20;`), 4000, 'flight to Westfall');
    await sleep(1700);
    await stateEval(`s.toasts.length = 0; return true;`);
    await sleep(300);
    check('Flying to Sentinel Hill reaches Westfall', await stateEval(`return s.visited.includes('westfall') && s.position.z > 105;`));
    await screenshot('11b-westfall');
    await press('m', 'KeyM');
    await waitFor(() => ev(`!!document.querySelector('.map-layout')`), 5000, 'world map 3');
    await ev(`(() => { const row = [...document.querySelectorAll('.flight-row')].find((r) => r.textContent.includes('Darkshire')); row?.querySelector('.gold-btn')?.click(); return true; })()`);
    await waitFor(() => stateEval(`return s.position.z < -40 && s.position.z > -100 && Math.abs(s.position.x) < 20;`), 4000, 'flight to Duskwood');
    await sleep(1700);
    await stateEval(`s.toasts.length = 0; return true;`);
    await sleep(300);
    check('Flying to Darkshire reaches Duskwood', await stateEval(`return s.visited.includes('duskwood') && s.position.z < -40;`));
    await screenshot('11c-duskwood');

    // ======================= 9. Icecrown boss fight ========================
    await stateEval(`const st = az.engine.getStats(s); s.hp = st.maxHp; s.resource = st.maxResource; return s.level;`);
    const boss = await stateEval(`const e = [...az.renderer.mobObjs.values()].find((m) => m.spawn.boss && m.spawn.zoneId === 'icecrown'); return { id: e.id, x: e.spawn.x, z: e.spawn.z, name: e.def.name };`);
    await tp(boss.x, boss.z + 10);
    await sleep(500);
    await clickEntity('mob', boss.id, 0);
    await waitFor(() => stateEval(`return s.targetId === ${JSON.stringify(boss.id)};`), 4000, 'boss targeted');
    await sleep(300);
    await stateEval(`az.engine.castAbility(s, 'pyroblast'); return true;`);
    await sleep(1400);
    await stateEval(`az.engine.castAbility(s, 'fireball'); return true;`);
    await sleep(450);
    await screenshot('12-boss');
    check(
      'Final boss fight runs with abilities + nameplates (no errors)',
      await stateEval(`return s.world.mobs[${JSON.stringify(boss.id)}].hp < s.world.mobs[${JSON.stringify(boss.id)}].maxHp && s.stats.damageDealt > 0;`),
    );
    // Wait for the boss to cast its signature Frost Blast (exercises mob specials + mob projectiles).
    await waitFor(() => stateEval(`return s.log.some((l) => l.text.includes('Frost Blast'));`), 12000, 'boss special attack');
    check('Boss special attacks fire in-game', await stateEval(`return s.log.some((l) => l.text.includes('Frost Blast')) && !s.dead;`));

    // ======================= 10. Persistence & errors ======================
    await sleep(1200);
    await cdp.send('Page.reload');
    await waitFor(() => ev(`!!document.querySelector('.game-canvas') && !!document.querySelector('.player-frame') && !!window.__AZ__`), 15000, 'reloaded game');
    await sleep(1500);
    check(
      'Save persisted across reload',
      await ev(`document.querySelector('.player-frame .unit-name')?.textContent.includes('Aiden') && document.querySelector('.player-frame .portrait-level')?.textContent === '60'`),
    );
    const errors = await ev(`window.__smokeErrors || []`);
    check('No runtime console errors during full playthrough', errors.length === 0, errors.slice(0, 4).join(' | '));

    const failed = checks.filter((c) => !c.ok);
    console.log(`\n${checks.length - failed.length}/${checks.length} checks passed. Screenshots in smoke-out/.`);
    if (failed.length) process.exitCode = 1;
  } finally {
    try {
      cdp?.close();
    } catch {
      /* ignore */
    }
    try {
      browser?.kill();
    } catch {
      /* ignore */
    }
    try {
      preview?.kill();
    } catch {
      /* ignore */
    }
    await sleep(400);
    try {
      rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
