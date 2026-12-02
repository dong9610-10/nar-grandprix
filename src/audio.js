// Dog-race soundscape, synthesised with Web Audio: paws per surface, panting synced to the stride,
// barks/yips/whines per breed, referee whistles, wind and a crowd bed. No engines.
let AC = null, master = null, NB = null, muted = false, wind = null, crowd = null;
export function initAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const comp = AC.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(AC.destination);
    master = AC.createGain(); master.gain.value = muted ? 0 : 0.6; master.connect(comp);
    NB = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate); const d = NB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type, f, q) => { const s = AC.createBufferSource(); s.buffer = NB; s.loop = true; const fl = AC.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = AC.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(master); s.start(); return { s, fl, g }; };
    wind = loop('lowpass', 500, 0.7);
    crowd = loop('bandpass', 1100, 0.6);
    const lfo = AC.createOscillator(), lg = AC.createGain(); lfo.frequency.value = 0.35; lg.gain.value = 300; lfo.connect(lg); lg.connect(crowd.fl.frequency); lfo.start();
  } catch (e) { AC = null; }
}
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.6; }
export const isMuted = () => muted;
const now = () => AC.currentTime;
function env(g, t, a, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
function nz(t, dur, type, f0, f1, q, vol) {
  const s = AC.createBufferSource(), fl = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = NB; s.playbackRate.value = 0.8 + Math.random() * 0.4; fl.type = type; fl.Q.value = q;
  fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(Math.max(f1, 30), t + dur);
  env(g, t, 0.004, vol, dur); s.connect(fl); fl.connect(g); g.connect(master); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.02);
}
function osc(t, dur, type, f0, f1, vol, a = 0.006) {
  const o = AC.createOscillator(), g = AC.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
  env(g, t, a, vol, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02); return o;
}
// a bark: buzzy glottal source through two vocal formants, plus a breathy attack
function woof(t, p = 1, len = 0.15, vol = 0.35) {
  const o = AC.createOscillator(), g = AC.createGain(), f1 = AC.createBiquadFilter(), f2 = AC.createBiquadFilter(), mix = AC.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(420 * p, t); o.frequency.linearRampToValueAtTime(560 * p, t + len * 0.25); o.frequency.exponentialRampToValueAtTime(260 * p, t + len);
  f1.type = 'bandpass'; f1.frequency.value = 850 * p; f1.Q.value = 4; f2.type = 'bandpass'; f2.frequency.value = 2300 * p; f2.Q.value = 6;
  o.connect(f1); o.connect(f2); f1.connect(mix); f2.connect(mix); mix.gain.value = 1; mix.connect(g); g.connect(master);
  env(g, t, 0.012, vol, len); o.start(t); o.stop(t + len + 0.03);
  nz(t, 0.05, 'bandpass', 1500 * p, 900 * p, 1.2, vol * 0.4);
}
export function bark(p = 1, n = 2) { if (!AC) return; const t = now(); for (let i = 0; i < n; i++) woof(t + i * 0.2, p * (1 - i * 0.04)); }
export function yip(p = 1) { if (!AC) return; woof(now(), p * 1.7, 0.08, 0.28); }
export function whine(p = 1) {
  if (!AC) return; const t = now(), o = AC.createOscillator(), g = AC.createGain(), v = AC.createOscillator(), vg = AC.createGain(), fl = AC.createBiquadFilter();
  o.type = 'triangle'; o.frequency.setValueAtTime(700 * p, t); o.frequency.linearRampToValueAtTime(1250 * p, t + 0.22); o.frequency.linearRampToValueAtTime(650 * p, t + 0.65);
  v.frequency.value = 9; vg.gain.value = 25 * p; v.connect(vg); vg.connect(o.frequency); fl.type = 'bandpass'; fl.frequency.value = 1100 * p; fl.Q.value = 1.5;
  o.connect(fl); fl.connect(g); g.connect(master); env(g, t, 0.05, 0.22, 0.7); o.start(t); v.start(t); o.stop(t + 0.75); v.stop(t + 0.75);
}
export function howl(p = 1) {
  if (!AC) return; const t = now(), o = AC.createOscillator(), g = AC.createGain(), v = AC.createOscillator(), vg = AC.createGain(), fl = AC.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(380 * p, t); o.frequency.linearRampToValueAtTime(640 * p, t + 0.5); o.frequency.linearRampToValueAtTime(560 * p, t + 1.3); o.frequency.linearRampToValueAtTime(420 * p, t + 1.7);
  v.frequency.value = 6; vg.gain.value = 14; v.connect(vg); vg.connect(o.frequency); fl.type = 'bandpass'; fl.frequency.value = 900 * p; fl.Q.value = 3;
  o.connect(fl); fl.connect(g); g.connect(master); env(g, t, 0.25, 0.3, 1.8); o.start(t); v.start(t); o.stop(t + 1.85); v.stop(t + 1.85);
}
// one breath of a running dog: a quick voiced "hah" then a softer intake
export function pant(strength = 1, p = 1) {
  if (!AC || strength < 0.05) return; const t = now();
  nz(t, 0.11, 'bandpass', 1500 * p, 950 * p, 3, 0.11 * strength);
  nz(t + 0.14, 0.09, 'bandpass', 800 * p, 1100 * p, 3, 0.05 * strength);
}
// a paw landing: the surface decides the colour of the sound
export function paw(surface, vol = 1) {
  if (!AC) return; const t = now(), v = 0.16 * vol;
  if (surface === 'grass' || surface === 'gravel') { nz(t, 0.07, 'bandpass', 3800, 2200, 0.9, v * 0.9); osc(t, 0.05, 'sine', 110, 60, v * 0.5); }
  else if (surface === 'planks') { osc(t, 0.09, 'sine', 230, 150, v * 1.2); nz(t, 0.04, 'bandpass', 900, 700, 2, v * 0.5); }
  else if (surface === 'mat') { nz(t, 0.08, 'lowpass', 600, 300, 0.7, v * 1.2); }
  else if (surface === 'brick') { nz(t, 0.04, 'bandpass', 1700, 1300, 2.5, v * 0.9); osc(t, 0.05, 'sine', 160, 90, v * 0.6); }
  else { nz(t, 0.035, 'bandpass', 2400, 1800, 2.5, v * 0.8); osc(t, 0.05, 'sine', 120, 70, v * 0.55); }
}
export function whistle(long = false) {
  if (!AC) return; const t = now(), dur = long ? 0.7 : 0.16, o = AC.createOscillator(), g = AC.createGain(), tr = AC.createOscillator(), tg = AC.createGain();
  o.type = 'sine'; o.frequency.value = long ? 3100 : 2800; tr.frequency.value = 38; tg.gain.value = 120; tr.connect(tg); tg.connect(o.frequency);
  o.connect(g); g.connect(master); env(g, t, 0.01, 0.16, dur); o.start(t); tr.start(t); o.stop(t + dur + 0.02); tr.stop(t + dur + 0.02);
  nz(t, dur, 'bandpass', 3000, 3000, 6, 0.03);
}
export function cheer(amount = 1) { if (!AC || !crowd) return; const t = now(); crowd.g.gain.cancelScheduledValues(t); crowd.g.gain.setValueAtTime(crowd.g.gain.value, t); crowd.g.gain.linearRampToValueAtTime(0.09 * amount + 0.02, t + 0.3); crowd.g.gain.linearRampToValueAtTime(0.02, t + 3); }
const SFX = {
  item: () => [784, 988, 1319].forEach((f, i) => osc(now() + i * 0.06, 0.14, 'triangle', f, f, 0.18)),
  tick: () => osc(now(), 0.03, 'square', 1500, 1400, 0.04),
  boost: () => { nz(now(), 0.5, 'bandpass', 500, 2600, 1, 0.2); },
  squeak: () => { const t = now(); osc(t, 0.12, 'sine', 1100, 1900, 0.25); osc(t + 0.12, 0.15, 'sine', 1900, 1000, 0.25); },
  throw: () => osc(now(), 0.18, 'triangle', 300, 900, 0.18),
  splat: () => nz(now(), 0.35, 'lowpass', 900, 150, 0.8, 0.35),
  land: () => { nz(now(), 0.18, 'lowpass', 400, 120, 0.8, 0.3); },
  finish: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => osc(now() + i * 0.12, 0.2, 'triangle', f, f, 0.2)),
  lap: () => [784, 988, 1175].forEach((f, i) => osc(now() + i * 0.09, 0.14, 'triangle', f, f, 0.18)),
  bump: () => nz(now(), 0.14, 'lowpass', 500, 150, 0.8, 0.25),
  crunch: () => { const t = now(); for (let i = 0; i < 3; i++) nz(t + i * 0.05, 0.04, 'highpass', 2500, 4000, 0.7, 0.12); },
  ding: () => { const t = now(); osc(t, 0.25, 'triangle', 1319, 1319, 0.16); osc(t + 0.08, 0.35, 'triangle', 1760, 1760, 0.14); },
  clatter: () => { const t = now(); for (let i = 0; i < 4; i++) { osc(t + i * 0.07 + Math.random() * 0.03, 0.08, 'sine', 320 - i * 40, 160, 0.16); nz(t + i * 0.07, 0.03, 'bandpass', 1200, 800, 2, 0.08); } },
  jump: () => nz(now(), 0.12, 'bandpass', 700, 1400, 1.5, 0.08),
  splash: () => { const t = now(); nz(t, 0.5, 'bandpass', 2600, 900, 0.7, 0.22); nz(t + 0.05, 0.4, 'highpass', 4000, 3000, 0.6, 0.1); },
  quack: () => { const t = now(); for (let i = 0; i < 2; i++) { osc(t + i * 0.18, 0.13, 'sawtooth', 520, 380, 0.1); nz(t + i * 0.18, 0.12, 'bandpass', 1300, 900, 3, 0.08); } },
  rustle: () => { const t = now(); for (let i = 0; i < 6; i++) nz(t + i * 0.035, 0.06, 'highpass', 3000, 6000, 0.6, 0.07); },
  boing: () => { const t = now(); osc(t, 0.35, 'sine', 180, 520, 0.22); osc(t + 0.12, 0.25, 'sine', 520, 260, 0.12); },
};
export function sfx(n) { if (!AC) return; try { SFX[n] && SFX[n](); } catch (e) { } }
// called every frame: wind with speed, crowd near the stands
export function ambience(speed, crowdNear) {
  if (!AC || !wind) return; const t = now();
  wind.g.gain.setTargetAtTime(muted ? 0 : Math.min(Math.abs(speed) / 55, 1.2) * 0.09, t, 0.15);
  wind.fl.frequency.setTargetAtTime(300 + Math.abs(speed) * 18, t, 0.2);
  if (crowd.g.gain.value < 0.025 || crowdNear > 0) crowd.g.gain.setTargetAtTime(muted ? 0 : 0.008 + crowdNear * 0.05, t, 0.5);
}
export const engine = () => {};
