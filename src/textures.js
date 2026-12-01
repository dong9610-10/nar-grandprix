// Procedural textures (canvas) for the world.
import { canvas, tex, normalFromHeight, noiseCanvas, rng, clamp } from './util.js';

const T = {};
export function worldTextures() {
  if (T.ready) return T;
  const R = rng(5);
  // ---------- asphalt ----------
  const aH = canvas(512, 512, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const v = 90 + R() * 120 | 0; g.fillStyle = `rgb(${v},${v},${v})`; const s = 1 + R() * 2.5; g.fillRect(R() * w, R() * h, s, s); }
  });
  T.asphaltN = tex(normalFromHeight(aH, 2.2), { srgb: false });
  T.asphalt = tex(canvas(512, 512, (g, w, h) => {
    g.drawImage(aH, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#5b5f68'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(20,20,25,${0.03 + R() * 0.05})`; g.beginPath(); g.ellipse(R() * w, R() * h, 20 + R() * 60, 8 + R() * 30, R() * 3, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(30,30,34,.18)'; g.fillRect(w * 0.3, 0, w * 0.12, h); g.fillRect(w * 0.58, 0, w * 0.12, h);
    g.fillStyle = '#eeeae0'; g.fillRect(w * 0.035, 0, w * 0.022, h); g.fillRect(w * 0.943, 0, w * 0.022, h);
  }));
  // ---------- town bricks ----------
  const bH = canvas(512, 512, (g, w, h) => {
    g.fillStyle = '#303030'; g.fillRect(0, 0, w, h);
    const bw = 64, bh = 32;
    for (let y = 0; y < h; y += bh) for (let x = -bw; x < w; x += bw) {
      const o = (y / bh) % 2 ? bw / 2 : 0, v = 170 + R() * 70 | 0;
      g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x + o + 2, y + 2, bw - 4, bh - 4);
    }
  });
  T.brickN = tex(normalFromHeight(bH, 3), { srgb: false });
  T.brick = tex(canvas(512, 512, (g, w, h) => {
    const bw = 64, bh = 32; g.fillStyle = '#7d756c'; g.fillRect(0, 0, w, h);
    const cols = ['#a0705c', '#8f6a5a', '#b08068', '#9a8a7a', '#8a7c70', '#a77a62'];
    for (let y = 0; y < h; y += bh) for (let x = -bw; x < w; x += bw) {
      const o = (y / bh) % 2 ? bw / 2 : 0; g.fillStyle = cols[R() * cols.length | 0]; g.fillRect(x + o + 2, y + 2, bw - 4, bh - 4);
      g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(x + o + 2, y + 2, bw - 4, 4);
    }
  }));
  // ---------- planks ----------
  const pH = canvas(256, 512, (g, w, h) => {
    g.fillStyle = '#909090'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) { g.fillStyle = '#222'; g.fillRect(0, y, w, 3); for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(255,255,255,${R() * 0.12})`; g.fillRect(0, y + 4 + R() * 26, w, 1); } }
  });
  T.planksN = tex(normalFromHeight(pH, 3), { srgb: false });
  T.planks = tex(canvas(256, 512, (g, w, h) => {
    for (let y = 0; y < h; y += 32) {
      const c = ['#8c5a34', '#7a4d2c', '#96653d', '#83552f'][R() * 4 | 0]; g.fillStyle = c; g.fillRect(0, y, w, 32);
      for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(40,20,10,${R() * 0.18})`; g.fillRect(0, y + R() * 32, w, 1 + R()); }
      g.fillStyle = '#2a1a10'; g.fillRect(0, y, w, 3);
      g.fillStyle = '#c9c4ba'; for (const x of [10, w - 14]) { g.beginPath(); g.arc(x, y + 16, 2.5, 0, 7); g.fill(); }
    }
  }));
  // ---------- play mat (bedroom) ----------
  T.mat = tex(canvas(512, 512, (g, w, h) => {
    g.fillStyle = '#7fcfb0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(255,255,255,${R() * 0.06})`; g.fillRect(R() * w, R() * h, 2, 2); }
    g.fillStyle = 'rgba(255,255,255,.35)';
    const paw = (x, y, s, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, 10 * s, 16 * s, 13 * s, 0, 0, 7); g.fill(); for (const [dx, dy] of [[-16, -8], [-6, -20], [6, -20], [16, -8]]) { g.beginPath(); g.ellipse(dx * s, dy * s, 5 * s, 7 * s, 0, 0, 7); g.fill(); } g.restore(); };
    paw(170, 140, 1.4, 0.2); paw(330, 380, 1.4, -0.2); paw(250, 470, 1, 0.1); paw(260, 30, 1, -0.1);
    g.fillStyle = '#ffd23f'; g.fillRect(w * 0.035, 0, w * 0.022, h); g.fillRect(w * 0.943, 0, w * 0.022, h);
  }));
  // ---------- gravel ----------
  const gH = noiseCanvas(256, 22, 3, 3, 40, 230);
  T.gravelN = tex(normalFromHeight(gH, 2.5), { srgb: false });
  T.gravel = tex(canvas(256, 256, (g, w, h) => { g.drawImage(gH, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#a2947c'; g.fillRect(0, 0, w, h); }));
  // ---------- kerb ----------
  T.kerb = tex(canvas(16, 128, (g, w, h) => { g.fillStyle = '#e23b2e'; g.fillRect(0, 0, w, h / 2); g.fillStyle = '#f7f5ef'; g.fillRect(0, h / 2, w, h / 2); }));
  // ---------- terrain detail ----------
  const tH = noiseCanvas(256, 16, 4, 9, 0, 255);
  T.groundN = tex(normalFromHeight(tH, 1.6), { srgb: false });
  T.ground = tex(canvas(256, 256, (g, w, h) => {
    g.drawImage(noiseCanvas(256, 8, 4, 2, 175, 255), 0, 0);
    for (let i = 0; i < 2500; i++) { g.strokeStyle = `rgba(${R() < 0.5 ? '40,70,20' : '230,240,200'},${0.15 + R() * 0.2})`; g.lineWidth = 1; const x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 3, y - 3 - R() * 4); g.stroke(); }
  }));
  // ---------- concrete ----------
  const cH = noiseCanvas(256, 12, 4, 4, 140, 255);
  T.concrete = tex(canvas(256, 256, (g) => { g.drawImage(cH, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#c9c6bf'; g.fillRect(0, 0, 256, 256); }));
  T.concreteN = tex(normalFromHeight(cH, 1.2), { srgb: false });
  // ---------- ads for the stadium wall ----------
  T.ads = tex(canvas(2048, 128, (g, w, h) => {
    const ads = [['멍멍 사료', '#e8553a', '#fff'], ['뼈다귀 마트', '#2f6fe0', '#ffd23f'], ['나르 팬클럽', '#f2b630', '#241b2f'], ['산책 가자!', '#1faa59', '#fff'], ['꼬리 살랑 TV', '#ec4899', '#fff'], ['개껌 공장', '#241b2f', '#f2b630'], ['동물병원 24시', '#0ea5b7', '#fff'], ['퍼그 최고', '#7c4ddb', '#fff']];
    const pw = w / ads.length;
    ads.forEach(([t, bg, fg], i) => { g.fillStyle = bg; g.fillRect(i * pw, 0, pw, h); g.fillStyle = fg; g.font = '64px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, i * pw + pw / 2, h / 2 + 4); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(i * pw, 0, 4, h); });
  }));
  // ---------- fabric ----------
  const weave = canvas(256, 256, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) { const v = ((x / 4 + y / 4) % 2) ? 150 : 100; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 4, 4); } });
  T.weaveN = tex(normalFromHeight(weave, 1.2), { srgb: false });
  T.quiltN = tex(normalFromHeight(canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#404040'; g.lineWidth = 5;
    for (let y = 16; y < h; y += 64) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x / w * Math.PI * 4) * 12); g.stroke(); }
    const gr = g.createRadialGradient(128, 128, 10, 128, 128, 180); gr.addColorStop(0, 'rgba(255,255,255,.2)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }), 2.5), { srgb: false });
  T.mustard = tex(canvas(256, 256, (g, w, h) => { g.fillStyle = '#d9a12e'; g.fillRect(0, 0, w, h); for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '120,80,10' : '255,230,150'},${R() * 0.08})`; g.fillRect(R() * w, R() * h, 1, 3); } }));
  T.sage = tex(canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(120,140,100,.6)'; g.lineWidth = 2;
    for (let y = 16; y < h; y += 64) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x / w * Math.PI * 4) * 12); g.stroke(); }
  }));
  T.plaid = tex(canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#5f7a6a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) { g.fillStyle = 'rgba(30,50,40,.55)'; g.fillRect(i * 32, 0, 14, h); g.fillRect(0, i * 32, w, 14); }
    g.fillStyle = 'rgba(240,240,230,.75)'; for (let i = 0; i < 8; i++) { g.fillRect(i * 32 + 22, 0, 2, h); g.fillRect(0, i * 32 + 22, w, 2); }
  }));
  T.pink = tex(canvas(256, 256, (g, w, h) => { g.fillStyle = '#f3c9cf'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(200,120,140,.5)'; g.lineWidth = 2; for (let y = 0; y < h; y += 32) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x / 20) * 4 + 16); g.stroke(); } }));
  // ---------- leaves ----------
  T.leaves = tex(canvas(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = 30 + R() * 196, y = 30 + R() * 196, a = R() * 7, s = 0.7 + R() * 0.6;
      const v = R(); g.fillStyle = `rgb(${60 + v * 60 | 0},${110 + v * 70 | 0},${40 + v * 30 | 0})`;
      g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, 0, 9 * s, 20 * s, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(30,60,20,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -18 * s); g.lineTo(0, 18 * s); g.stroke(); g.restore();
    }
  }));
  T.bark = tex(canvas(64, 256, (g, w, h) => { g.fillStyle = '#6b4a33'; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '30,18,10' : '150,120,90'},${R() * 0.4})`; g.fillRect(R() * w, R() * h, 1 + R() * 3, 20 + R() * 60); } }));
  T.stone = tex(canvas(256, 128, (g, w, h) => {
    g.fillStyle = '#6e6a63'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) for (let x = -40; x < w; x += 48 + R() * 20) { const v = 140 + R() * 60 | 0; g.fillStyle = `rgb(${v},${v - 4},${v - 10})`; g.beginPath(); g.roundRect(x + (y / 32 % 2) * 20, y + 2, 44, 28, 8); g.fill(); }
  }));
  T.water = tex(normalFromHeight(noiseCanvas(256, 6, 4, 11, 0, 255), 3.5), { srgb: false });
  T.cloud = tex(canvas(256, 128, (g, w, h) => {
    for (let i = 0; i < 26; i++) { const x = 40 + R() * 176, y = 50 + R() * 40 - Math.abs(x - 128) * 0.15, r = 18 + R() * 34; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
  }));
  T.chevron = tex(canvas(128, 128, (g, w, h) => { g.fillStyle = '#1d1a24'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd23f'; for (let i = -2; i < 4; i++) { g.beginPath(); g.moveTo(i * 48, 0); g.lineTo(i * 48 + 24, 0); g.lineTo(i * 48 + 24 + 64, h); g.lineTo(i * 48 + 64, h); g.fill(); } }));
  T.pad = tex(canvas(128, 256, (g, w, h) => {
    g.fillStyle = '#ff9f1c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff3b0'; for (let k = 0; k < 4; k++) { const y = k * 64 + 8; g.beginPath(); g.moveTo(14, y + 44); g.lineTo(64, y); g.lineTo(114, y + 44); g.lineTo(114, y + 58); g.lineTo(64, y + 18); g.lineTo(14, y + 58); g.fill(); }
  }));
  T.ready = true;
  return T;
}

export function signTex(text, bg, fg, w = 512, h = 128, font = 72) {
  return tex(canvas(w, h, (g) => {
    g.fillStyle = bg; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 18); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 6; g.stroke();
    g.fillStyle = fg; g.font = `${font}px Jua, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 4);
  }));
}
export function facadeTex(style, R) {
  const wall = ['#f3e3c8', '#e9d1c4', '#d7e6ee', '#f6efe2', '#e4dcef', '#f1d9b5'][style % 6];
  const trim = ['#7a4b2a', '#4a6b8a', '#8a3b3b', '#3d6b52', '#6a4a8a', '#8a6a2a'][style % 6];
  return tex(canvas(256, 256, (g, w, h) => {
    g.fillStyle = wall; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(0,0,0,${R() * 0.04})`; g.fillRect(R() * w, R() * h, 2, 2); }
    const win = (x, y, ww, hh) => {
      g.fillStyle = trim; g.fillRect(x - 5, y - 5, ww + 10, hh + 10);
      const gr = g.createLinearGradient(x, y, x + ww, y + hh); gr.addColorStop(0, '#9fc6dd'); gr.addColorStop(0.5, '#dff1fb'); gr.addColorStop(1, '#6f9bb8'); g.fillStyle = gr; g.fillRect(x, y, ww, hh);
      g.fillStyle = trim; g.fillRect(x + ww / 2 - 2, y, 4, hh); g.fillRect(x, y + hh / 2 - 2, ww, 4);
      g.fillStyle = '#ffffff'; g.fillRect(x - 8, y + hh + 4, ww + 16, 6);
    };
    win(30, 30, 56, 60); win(170, 30, 56, 60); win(30, 150, 56, 60);
    g.fillStyle = trim; g.fillRect(150, 140, 76, 116); g.fillStyle = '#d9b26a'; g.beginPath(); g.arc(214, 200, 5, 0, 7); g.fill();
    g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(0, h - 10, w, 10);
  }), { rep: [1, 1] });
}
export function roofTex(colr) {
  return tex(canvas(128, 128, (g, w, h) => {
    g.fillStyle = colr; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) for (let x = -16; x < w; x += 16) { g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.arc(x + ((y / 16) % 2) * 8 + 8, y + 16, 8, Math.PI, 0); g.fill(); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x + ((y / 16) % 2) * 8, y + 2, 14, 3); }
  }));
}
export function awningTex(a, b) { return tex(canvas(128, 64, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(i * 16, 0, 16, 64); } })); }
export const clampByte = v => clamp(v | 0, 0, 255);
