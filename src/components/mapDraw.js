// Shared 2D canvas drawing for the minimap and the full world map.

import { BOSS_SPAWNS, HUB_PADS, LAKES, MOB_SPAWNS, NODES, NPCS, ZONES } from './worldImports.js';

const ZONE_IDS = Object.keys(ZONES);

function hexToRgba(hex, alpha) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

export function drawWorldMap(canvas, state, opts = {}) {
  if (!canvas || !state) return;
  const { mode = 'mini', cssW = 170, cssH = 170, dpr = Math.min(window.devicePixelRatio || 1, 2) } = opts;
  const W = cssW;
  const H = cssH;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const full = mode === 'full';
  const span = 560;
  const scale = Math.min(W, H) / span;
  const cx = W / 2;
  const cy = H / 2;
  const offZ = -22;
  const px = (x) => cx + x * scale;
  const pz = (z) => cy + (z - offZ) * scale;

  // Ocean background
  const ocean = ctx.createLinearGradient(0, 0, 0, H);
  ocean.addColorStop(0, '#16324c');
  ocean.addColorStop(1, '#0b1a2b');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, W, H);

  if (mode === 'mini') {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(W, H) / 2 - 2, 0, Math.PI * 2);
    ctx.clip();
  }

  // Faint latitude lines on full map
  if (full) {
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    for (let i = -260; i <= 260; i += 52) {
      ctx.beginPath();
      ctx.moveTo(px(i), 0);
      ctx.lineTo(px(i), H);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, pz(i));
      ctx.lineTo(W, pz(i));
      ctx.stroke();
    }
  }

  // Zone blobs
  for (const id of ZONE_IDS) {
    if (id === 'crossroads') continue;
    const z = ZONES[id];
    const r = z.radius * scale * 1.15;
    const gx = px(z.center.x);
    const gy = pz(z.center.z);
    const grad = ctx.createRadialGradient(gx, gy, r * 0.15, gx, gy, r);
    grad.addColorStop(0, hexToRgba(z.accent, 0.78));
    grad.addColorStop(0.72, hexToRgba(z.accent, 0.5));
    grad.addColorStop(1, hexToRgba(z.accent, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Crossroads
  {
    const z = ZONES.crossroads;
    const gx = px(z.center.x);
    const gy = pz(z.center.z);
    const r = z.radius * scale * 1.6;
    const grad = ctx.createRadialGradient(gx, gy, 1, gx, gy, r);
    grad.addColorStop(0, 'rgba(140,170,90,0.85)');
    grad.addColorStop(0.6, 'rgba(110,150,80,0.55)');
    grad.addColorStop(1, 'rgba(110,150,80,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Roads between hubs
  ctx.strokeStyle = 'rgba(230,215,180,0.28)';
  ctx.lineWidth = full ? 2.2 : 1.2;
  ctx.setLineDash(full ? [7, 5] : [3, 3]);
  const cross = ZONES.crossroads.center;
  for (const id of ZONE_IDS) {
    if (id === 'crossroads') continue;
    const z = ZONES[id];
    ctx.beginPath();
    ctx.moveTo(px(cross.x), pz(cross.z));
    ctx.lineTo(px(z.center.x), pz(z.center.z));
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Lakes
  for (const lake of LAKES) {
    ctx.fillStyle = 'rgba(70,160,220,0.85)';
    ctx.beginPath();
    ctx.arc(px(lake.x), pz(lake.z), Math.max(2, lake.radius * scale * 0.82), 0, Math.PI * 2);
    ctx.fill();
  }

  // Gathering node dots
  for (const node of NODES) {
    if (node.kind === 'fish') continue;
    let color = '#7dd3a0';
    if (node.kind === 'ore') color = '#ffb26b';
    else if (node.kind === 'herb') color = '#f9a8d4';
    else if (node.kind === 'dig') color = '#fde68a';
    else if (node.kind === 'chest') color = '#ff8a4c';
    ctx.fillStyle = color;
    ctx.globalAlpha = full ? 0.85 : 0.55;
    const s = full ? 1.9 : 1.0;
    ctx.fillRect(px(node.x) - s / 2, pz(node.z) - s / 2, s, s);
  }
  ctx.globalAlpha = 1;

  // Monster dots
  for (const spawn of MOB_SPAWNS) {
    if (spawn.boss) continue;
    const mob = state.world.mobs[spawn.id];
    if (!mob || !mob.alive) continue;
    ctx.fillStyle = mob.aggro ? '#ff4d4d' : 'rgba(239,90,90,0.8)';
    ctx.beginPath();
    ctx.arc(px(mob.x), pz(mob.z), full ? 2.2 : 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Bosses
  for (const spawn of BOSS_SPAWNS) {
    const mob = state.world.mobs[spawn.id];
    if (!mob || !mob.alive) continue;
    const bx = px(mob.x);
    const bz = pz(mob.z);
    ctx.fillStyle = '#ff9a3c';
    ctx.strokeStyle = '#2a1206';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(bx, bz, full ? 4.6 : 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (full) {
      ctx.fillStyle = '#2a1206';
      ctx.font = 'bold 8px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('☠', bx, bz + 0.5);
    }
  }

  // Hubs
  for (const pad of HUB_PADS) {
    const hx = px(pad.x);
    const hz = pz(pad.z);
    ctx.fillStyle = '#ffe08a';
    ctx.strokeStyle = '#3a2a10';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(hx, hz, full ? 5 : 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // Quest givers
  if (full) {
    for (const npc of NPCS) {
      if (npc.role !== 'quest') continue;
      if (state.npcMarkers?.[npc.id] !== '!') continue;
      ctx.fillStyle = '#ffd23f';
      ctx.font = 'bold 14px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', px(npc.x), pz(npc.z) - 10);
    }
  }

  // Zone labels on full map (a few custom offsets keep the crowded 8-zone map readable)
  if (full) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const LABEL_OFFSETS = { icecrown: -34, duskwood: -16, westfall: 58 };
    for (const id of ZONE_IDS) {
      const z = ZONES[id];
      const lx = px(z.center.x);
      const ly = pz(z.center.z);
      const label = z.name;
      ctx.font = id === 'crossroads' ? '600 11px Inter, sans-serif' : '700 14px Cinzel, Georgia, serif';
      const wText = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(8,10,18,0.62)';
      const boxY = id === 'crossroads' ? ly + 12 : ly + (LABEL_OFFSETS[id] ?? z.radius * scale * 0.62);
      const bx = lx;
      ctx.beginPath();
      ctx.roundRect(bx - wText / 2 - 6, boxY - 10, wText + 12, 20, 6);
      ctx.fill();
      ctx.fillStyle = id === 'crossroads' ? '#e8e2d4' : '#fff7e6';
      ctx.fillText(label, lx, boxY + 1);
      ctx.font = '500 9px Inter, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      if (id !== 'crossroads') {
        ctx.fillText(`Lv ${z.levelRange[0]}–${z.levelRange[1]}`, lx, boxY + 15);
      }
    }
  }

  // Player marker
  const plx = px(state.position.x);
  const plz = pz(state.position.z);
  const facing = state.facing || 0;
  if (full) {
    // Viewing cone
    ctx.fillStyle = 'rgba(125,211,252,0.18)';
    ctx.beginPath();
    ctx.moveTo(plx, plz);
    ctx.arc(plx, plz, 34, Math.PI / 2 - facing, Math.PI / 2 - facing + 0.9);
    ctx.closePath();
    ctx.fill();
  }
  ctx.save();
  ctx.translate(plx, plz);
  ctx.rotate(-facing + Math.PI);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0c2f4a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, full ? -8 : -5);
  ctx.lineTo(full ? 5.5 : 3.6, full ? 6 : 4);
  ctx.lineTo(0, full ? 3 : 2);
  ctx.lineTo(full ? -5.5 : -3.6, full ? 6 : 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Target marker
  const target = state.world.mobs?.[state.targetId];
  if (target && target.alive) {
    ctx.strokeStyle = '#ff6b6b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(px(target.x), pz(target.z), full ? 9 : 5, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (mode === 'mini') {
    // Vignette inside the circle
    const vig = ctx.createRadialGradient(cx, cy, Math.min(W, H) * 0.3, cx, cy, Math.min(W, H) * 0.52);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,214,107,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(W, H) / 2 - 2, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Compass rose
    ctx.fillStyle = 'rgba(8,10,18,0.7)';
    ctx.beginPath();
    ctx.arc(W - 32, 34, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,107,0.6)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(W - 32, 34, 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffd66b';
    ctx.font = '700 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', W - 32, 22);
    ctx.beginPath();
    ctx.moveTo(W - 32, 26);
    ctx.lineTo(W - 27, 40);
    ctx.lineTo(W - 32, 36);
    ctx.lineTo(W - 37, 40);
    ctx.closePath();
    ctx.fill();
  }
}
