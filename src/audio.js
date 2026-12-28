// Tiny WebAudio synth for game sound effects. Fails silently when audio is
// unavailable. Audio context is created/resumed on first user gesture.

let ctx = null;
let master = null;

export function initAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.16;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch {
    ctx = null;
  }
}

function tone(freq, dur, type = 'sine', gain = 0.15, when = 0, slideTo = null) {
  if (!ctx || !master) return;
  try {
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  } catch {
    /* ignore */
  }
}

function noise(dur, gain = 0.1, when = 0, filterFreq = 900) {
  if (!ctx || !master) return;
  try {
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(ctx.currentTime + when);
  } catch {
    /* ignore */
  }
}

export function playSound(kind) {
  if (!ctx) return;
  switch (kind) {
    case 'click':
      tone(520, 0.05, 'triangle', 0.08, 0, 380);
      break;
    case 'hit':
      noise(0.09, 0.22, 0, 700);
      tone(170, 0.08, 'square', 0.07, 0, 90);
      break;
    case 'swing':
      noise(0.13, 0.16, 0, 1500);
      break;
    case 'cast':
      tone(520, 0.16, 'sine', 0.09, 0, 880);
      break;
    case 'gather':
      tone(340, 0.05, 'triangle', 0.1, 0, 240);
      noise(0.06, 0.1, 0, 500);
      break;
    case 'heal':
      tone(523, 0.14, 'sine', 0.09);
      tone(659, 0.16, 'sine', 0.09, 0.08);
      tone(784, 0.22, 'sine', 0.08, 0.16);
      break;
    case 'hurt':
      tone(130, 0.14, 'sawtooth', 0.11, 0, 70);
      noise(0.08, 0.12, 0, 350);
      break;
    case 'playerDeath':
      tone(220, 0.5, 'sawtooth', 0.13, 0, 50);
      tone(330, 0.4, 'sine', 0.08, 0.12, 110);
      break;
    case 'death':
      tone(260, 0.25, 'triangle', 0.1, 0, 70);
      noise(0.2, 0.14, 0, 400);
      break;
    case 'levelup':
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.3, 'triangle', 0.12, i * 0.085));
      break;
    case 'skillup':
      tone(660, 0.16, 'triangle', 0.1);
      tone(880, 0.24, 'triangle', 0.1, 0.1);
      break;
    case 'quest':
      [392, 523, 659].forEach((f, i) => tone(f, 0.25, 'sine', 0.1, i * 0.08));
      break;
    default:
      break;
  }
}
