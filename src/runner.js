// Running dogs: one sculpted SDF body, a 23-bone skeleton with auto skin weights,
// skinned shell fur, and a procedural gait animator (trot -> rotary gallop, slide, jump, celebrate).
import * as THREE from 'three';
import { polygonizeGen, sph, ell, cone, tor, box } from './sdf.js';
import { M, dogSolid } from './mats.js';
import { rng, clamp, lerp, TAU } from './util.js';

function* run(gen) { let r; while (!(r = gen.next()).done) yield; return r.value; }
export const DOG_SCALE = 1.5;

// L: leg length, bl: body length, bw: body width, hs: head scale
const BODY = {
  nar: { L: 0.6, bl: 0.86, bw: 1.15, hs: 1.02 },
  bori: { L: 0.84, bl: 1.0, bw: 0.95, hs: 0.95 },
  kong: { L: 0.44, bl: 1.15, bw: 1.05, hs: 1.0 },
  daun: { L: 0.44, bl: 1.15, bw: 1.05, hs: 1.0 },
  choco: { L: 0.42, bl: 1.42, bw: 0.85, hs: 0.9 },
  gureum: { L: 0.7, bl: 0.95, bw: 1.05, hs: 1.04 },
  jeom: { L: 1.0, bl: 1.1, bw: 0.9, hs: 0.9 },
  kkami: { L: 0.94, bl: 1.12, bw: 1.05, hs: 0.95 },
  happy: { L: 0.76, bl: 1.0, bw: 1.0, hs: 0.95 },
};

function anatomy(c) {
  const B = BODY[c.id], L = B.L, bl = B.bl, bw = B.bw, Y0 = L + 0.34;
  const A = { L, bl, bw, hs: B.hs, Y0 };
  A.mid = [0, Y0 + 0.02, 0];
  A.C = [0, Y0 + 0.06, 0.42 * bl];
  A.Hp = [0, Y0, -0.45 * bl];
  A.neck = [0, Y0 + 0.3, 0.6 * bl];
  A.headBase = [0, Y0 + 0.7, 0.74 * bl + 0.05];
  A.H = [0, Y0 + 0.98, 0.86 * bl + 0.08];
  A.T0 = [0, Y0 + 0.2, -0.84 * bl];
  const sx = 0.24 * bw, hx = 0.27 * bw, zf = 0.4 * bl, zh = -0.5 * bl;
  A.front = [-1, 1].map(s => ({ s, S: [s * sx, L + 0.18, zf], E: [s * sx * 1.03, L * 0.55, zf + 0.03], W: [s * sx * 1.03, L * 0.14, zf + 0.05], P: [s * sx * 1.03, 0.07, zf + 0.13], tip: [s * sx * 1.03, 0.05, zf + 0.24] }));
  A.hind = [-1, 1].map(s => ({ s, S: [s * hx, L + 0.2, zh], E: [s * hx, L * 0.55, zh + 0.13], W: [s * hx, L * 0.22, zh - 0.08], P: [s * hx, 0.07, zh + 0.02], tip: [s * hx, 0.05, zh + 0.14] }));
  return A;
}

// ---------- head (face, ears, nose, eyes, head paints) ----------
function addHead(c, P, A) {
  const H = A.H, hs = A.hs, sides = [-1, 1];
  const h = (x, y, z) => [H[0] + x * hs, H[1] + y * hs, H[2] + z * hs];
  const headR = c.id === 'gureum' ? [0.56, 0.53, 0.52] : c.id === 'kkami' ? [0.5, 0.43, 0.46] : [0.49, 0.44, 0.45];
  P.push(ell(H, headR.map(v => v * hs), { k: 0.13, nz: c.id === 'gureum' ? [0.03, 11] : undefined }));
  const eyes = [], ears = [];
  let noseP;
  if (c.id === 'nar') {
    P.push(ell(h(0, -0.13, 0.34), [0.26, 0.18, 0.17], { k: 0.07 }));
    for (const s of sides) P.push(ell(h(s * 0.12, -0.2, 0.33), [0.15, 0.12, 0.13], { k: 0.05 }));
    P.push(ell(h(0, -0.29, 0.27), [0.14, 0.07, 0.11], { k: 0.05 }));
    P.push(cone(h(-0.16, 0.0, 0.41), h(0.16, 0.0, 0.41), 0.042, 0.042, { k: 0.03 }));
    for (const s of sides) {
      P.push(ell(h(s * 0.18, 0.16, 0.34), [0.13, 0.06, 0.08], { k: 0.05 }));
      P.push(cone(h(s * 0.035, 0.13, 0.43), h(s * 0.06, 0.32, 0.36), 0.013, 0.011, { op: 'sub', k: 0.014 }));
      P.push(cone(h(s * 0.03, -0.22, 0.43), h(s * 0.15, -0.26, 0.38), 0.012, 0.01, { op: 'sub', k: 0.012 }));
      P.push(sph(h(s * 0.19, 0.06, 0.36), 0.1, { op: 'sub', k: 0.02 }));
      eyes.push({ p: h(s * 0.19, 0.06, 0.37), r: 0.108 * hs });
    }
    P.push(cone(h(-0.12, 0.23, 0.38), h(0.12, 0.23, 0.38), 0.011, 0.011, { op: 'sub', k: 0.012 }));
    noseP = h(0, -0.03, 0.47);
  } else {
    const L = { bori: 1.05, kong: 1.05, choco: 1.55, gureum: 0.75, jeom: 1.25, kkami: 1.2, happy: 1.15 }[c.id];
    const w = { kkami: 1.1, gureum: 1.05, choco: 0.88 }[c.id] || 1;
    P.push(cone(h(0, -0.06, 0.22), h(0, -0.13, 0.22 + 0.3 * L), 0.2 * w, 0.135 * w, { k: 0.12, nz: c.id === 'gureum' ? [0.025, 12] : undefined }));
    P.push(ell(h(0, -0.24, 0.2 + 0.16 * L), [0.13 * w, 0.06, 0.16 * L], { k: 0.06 }));
    for (const s of sides) {
      P.push(cone(h(s * 0.12 * w, -0.2, 0.2), h(s * 0.03, -0.215, 0.22 + 0.3 * L), 0.011, 0.009, { op: 'sub', k: 0.014 }));
      P.push(ell(h(s * 0.15, 0.15, 0.3), [0.12, 0.055, 0.08], { k: 0.05 }));
      if (c.id === 'bori' || c.id === 'kong') P.push(ell(h(s * 0.22, -0.12, 0.14), [0.17, 0.15, 0.15], { k: 0.08 }));
      const ez = c.id === 'gureum' ? 0.46 : 0.345;
      P.push(sph(h(s * 0.18, 0.07, ez - 0.005), 0.08, { op: 'sub', k: 0.02 }));
      eyes.push({ p: h(s * 0.18, 0.07, ez), r: (c.id === 'gureum' ? 0.088 : 0.078) * hs });
    }
    noseP = h(0, -0.075, 0.22 + 0.3 * L + 0.11);
  }
  for (const s of sides) {
    if (c.id === 'nar') {
      P.push(ell(h(s * 0.35, 0.33, -0.04), [0.18, 0.045, 0.15], { rot: [0.35, 0, -s * 0.7], k: 0.03 }));
      P.push(ell(h(s * 0.45, 0.22, 0.07), [0.13, 0.04, 0.11], { rot: [0.7, 0, -s * 1.15], k: 0.03 }));
      ears.push({ s, base: h(s * 0.3, 0.36, -0.04), tip: h(s * 0.52, 0.16, 0.1), r: 0.11, sign: 1, kind: 'fold' });
    } else if (c.id === 'bori' || c.id === 'kong') {
      const E = c.id === 'kong' ? 1.45 : 1;
      const base = h(s * 0.22, 0.3, -0.06), tip = h(s * (0.3 + 0.08 * E), 0.3 + 0.36 * E, -0.1);
      P.push(cone(base, tip, 0.15 * E, 0.025, { squash: [0, 0.2, 0.98, 2.8], k: 0.05 }));
      ears.push({ s, base, tip, r: 0.1 * E, sign: -1, kind: 'prick' });
    } else if (c.id === 'gureum') {
      P.push(ell(h(s * 0.46, -0.06, -0.03), [0.17, 0.28, 0.2], { k: 0.08, nz: [0.03, 11] }));
      ears.push({ s, base: h(s * 0.42, 0.18, -0.03), tip: h(s * 0.5, -0.3, -0.03), r: 0.14, sign: 1, kind: 'drop' });
    } else {
      const el = c.id === 'choco' ? 1.25 : c.id === 'happy' ? 1.2 : 1;
      P.push(ell(h(s * 0.45, -0.08 - 0.05 * (el - 1), -0.04), [0.06, 0.3 * el, 0.19], { rot: [0.1, 0, s * 0.14], k: 0.06 }));
      ears.push({ s, base: h(s * 0.42, 0.2, -0.04), tip: h(s * 0.5, -0.38 * el, -0.06), r: 0.09, sign: 1, kind: 'drop' });
    }
  }
  // head paints
  const pc = (col, o = {}) => ({ op: 'paint', col, soft: 0.03, ...o });
  const paint = s => P.push(s);
  if (c.id === 'nar') {
    paint(ell(h(0, -0.12, 0.34), [0.3, 0.25, 0.22], pc('#2a201c', { soft: 0.05, fur: 0.25 })));
    for (const s of sides) {
      paint(sph(h(s * 0.19, 0.06, 0.36), 0.165, pc('#2a201c', { soft: 0.035, fur: 0.3 })));
      paint(ell(h(s * 0.38, 0.28, 0.0), [0.27, 0.16, 0.24], pc('#15110f', { soft: 0.02, fur: 0.5 })));
      paint(cone(h(s * 0.035, 0.13, 0.43), h(s * 0.06, 0.34, 0.35), 0.035, 0.03, pc('#3d2f27', { soft: 0.02 })));
    }
    paint(cone(h(-0.12, 0.23, 0.38), h(0.12, 0.23, 0.38), 0.028, 0.028, pc('#4a3a30', { soft: 0.02 })));
    paint(ell(h(0, 0.24, 0.36), [0.07, 0.12, 0.08], pc('#8c765f', { soft: 0.04 })));
    paint(ell(h(0, -0.3, 0.28), [0.17, 0.08, 0.13], pc('#b9afa2', { soft: 0.035 })));
  } else if (c.id === 'bori') {
    const cr = '#f3e5d0';
    for (const s of sides) {
      paint(ell(h(s * 0.22, -0.14, 0.18), [0.2, 0.16, 0.2], pc(cr, { soft: 0.05 })));
      paint(sph(h(s * 0.14, 0.2, 0.36), 0.045, pc(cr, { soft: 0.02 })));
      paint(cone(h(s * 0.22, 0.32, -0.03), h(s * 0.36, 0.62, -0.06), 0.09, 0.015, pc('#f1d7bf', { squash: [0, 0.2, 0.98, 2.8], soft: 0.02 })));
    }
    paint(cone(h(0, -0.15, 0.25), h(0, -0.17, 0.6), 0.2, 0.15, pc(cr, { soft: 0.04 })));
  } else if (c.id === 'kong') {
    const W = '#fbf7f0';
    paint(cone(h(0, 0.42, 0.3), h(0, 0.0, 0.42), 0.04, 0.09, pc(W, { soft: 0.03 })));
    paint(cone(h(0, -0.1, 0.25), h(0, -0.16, 0.6), 0.22, 0.16, pc(W, { soft: 0.04 })));
    for (const s of sides) paint(cone(h(s * 0.24, 0.33, -0.03), h(s * 0.43, 0.75, -0.06), 0.13, 0.02, pc('#f0c7b0', { squash: [0, 0.2, 0.98, 2.8], soft: 0.02 })));
  } else if (c.id === 'choco') {
    const T = '#b8733e';
    for (const s of sides) { paint(sph(h(s * 0.15, 0.2, 0.33), 0.05, pc(T, { soft: 0.02 }))); paint(ell(h(s * 0.1, -0.2, 0.5), [0.1, 0.08, 0.25], pc(T, { soft: 0.04 }))); }
  } else if (c.id === 'gureum') {
    for (const s of sides) paint(sph(h(s * 0.18, 0.07, 0.46), 0.13, pc('#2b2624', { soft: 0.025, fur: 0.15 })));
    paint(ell(h(0, -0.13, 0.4), [0.12, 0.09, 0.12], pc('#e9e2d6', { soft: 0.05 })));
  } else if (c.id === 'jeom') {
    const R = rng(77);
    for (let i = 0; i < 26; i++) { let dx = R() - 0.5, dy = R() - 0.3, dz = R() - 0.6; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l; if (dz > 0.45 && Math.abs(dx) < 0.5) continue; paint(sph([H[0] + dx * headR[0] * hs, H[1] + dy * headR[1] * hs, H[2] + dz * headR[2] * hs], 0.04 + R() * 0.04, pc('#151515', { soft: 0.012 }))); }
    for (const s of sides) { paint(ell(h(s * 0.45, -0.1, -0.04), [0.12, 0.34, 0.24], pc('#1e1e1e', { soft: 0.02, a: 0.85 }))); paint(sph(h(s * 0.18, 0.07, 0.34), 0.105, pc('#151515', { soft: 0.02 }))); }
  } else if (c.id === 'kkami') {
    paint(ell(h(0, -0.15, 0.5), [0.14, 0.1, 0.2], pc('#2a2422', { soft: 0.05 })));
  } else if (c.id === 'happy') {
    paint(ell(H, [0.53 * hs, 0.48 * hs, 0.5 * hs], pc('#b8763d', { soft: 0.03 })));
    paint(cone(h(0, 0.46, 0.25), h(0, 0.02, 0.43), 0.035, 0.08, pc('#f6f1e8', { soft: 0.03 })));
    paint(cone(h(0, -0.08, 0.25), h(0, -0.16, 0.62), 0.22, 0.17, pc('#f6f1e8', { soft: 0.04 })));
    for (const s of sides) paint(ell(h(s * 0.45, -0.12, -0.04), [0.12, 0.42, 0.26], pc('#8a5226', { soft: 0.02 })));
  }
  P.push(sph(noseP, 0.2 * hs, { op: 'paint', fur: 0.12, soft: 0.06 }));
  for (const e of eyes) P.push(sph(e.p, e.r * 1.7, { op: 'paint', fur: 0.2, soft: 0.04 }));
  if (c.id === 'gureum') P.push(ell(h(0, -0.05, 0.38), [0.3, 0.25, 0.2], { op: 'paint', fur: 0.35, soft: 0.06 }));
  // nose prims
  const NP = [], nr = c.id === 'nar' ? [0.105, 0.075, 0.06] : c.id === 'gureum' ? [0.075, 0.06, 0.05] : [0.085, 0.062, 0.055];
  NP.push(ell(noseP, nr.map(v => v * hs), { col: c.id === 'choco' ? '#2a1712' : '#121010', k: 0.02 }));
  for (const s of sides) NP.push(sph([noseP[0] + s * nr[0] * 0.42 * hs, noseP[1] - nr[1] * 0.15, noseP[2] + nr[2] * 0.85 * hs], 0.022 * hs, { op: 'sub', k: 0.012 }));
  NP.push(cone([noseP[0], noseP[1] + nr[1] * 0.6, noseP[2] + nr[2] * 0.7], [noseP[0], noseP[1] - nr[1] * 1.1, noseP[2] + nr[2] * 0.6], 0.008, 0.008, { op: 'sub', k: 0.01 }));
  return { eyes, ears, NP, h, noseP, snout: [H[0], H[1] - 0.1 * hs, noseP[2]] };
}

// ---------- body ----------
function addBody(c, P, A) {
  const F = c.fur, { bw, bl, Y0, C, Hp, L } = A;
  P.push(ell(C, [0.4 * bw, 0.44, 0.42], { col: F, k: 0.1 }));
  P.push(ell(Hp, [0.38 * bw, 0.4, 0.42], { k: 0.2 }));
  P.push(cone(C, Hp, 0.37 * bw, 0.35 * bw, { k: 0.2 }));
  P.push(cone(A.neck, A.headBase, 0.28 * bw, 0.25, { k: 0.16 }));
  P.push(cone([0, Y0 + 0.1, 0.45 * bl], A.neck, 0.33 * bw, 0.29 * bw, { k: 0.15 }));
  if (c.id === 'gureum') { P.push(ell([0, Y0 + 0.05, 0], [0.5, 0.5, 0.75], { k: 0.15, nz: [0.045, 8] })); }
  for (const f of A.front) {
    P.push(cone([f.S[0] * 0.8, f.S[1] + 0.12, f.S[2] - 0.02], f.E, 0.16, 0.11, { k: 0.12 }));
    P.push(cone(f.E, f.W, 0.105, 0.085, { k: 0.05 }));
    P.push(ell(f.P, [0.11, 0.075, 0.14], { k: 0.06 }));
    P.push(cone(f.W, f.P, 0.085, 0.08, { k: 0.04 }));
  }
  for (const f of A.hind) {
    P.push(cone([f.S[0] * 0.9, f.S[1] + 0.08, f.S[2] + 0.02], f.E, 0.22, 0.12, { k: 0.15 }));
    P.push(cone(f.E, f.W, 0.11, 0.075, { k: 0.05 }));
    P.push(cone(f.W, f.P, 0.075, 0.08, { k: 0.04 }));
    P.push(ell(f.P, [0.1, 0.07, 0.14], { k: 0.06 }));
  }
  // tail
  const T0 = A.T0; let tail;
  if (c.id === 'nar' || c.id === 'bori') {
    const big = c.id === 'bori' ? 1.35 : 1, ctr = [0, T0[1] + 0.24 * big, T0[2] + 0.06];
    P.push(cone(T0, [0, T0[1] + 0.16, T0[2] - 0.08], 0.075 * big, 0.065 * big, { k: 0.06 }));
    P.push(tor(ctr, 0.12 * big, 0.065 * big, { rot: [-0.35, 0, 0], k: 0.04 }));
    tail = [T0, ctr, [0, ctr[1] + 0.15 * big, ctr[2]]];
  } else if (c.id === 'kong') { P.push(ell([0, T0[1], T0[2] - 0.06], [0.16, 0.14, 0.12], { k: 0.08 })); tail = [T0, [0, T0[1], T0[2] - 0.1], [0, T0[1], T0[2] - 0.2]]; }
  else if (c.id === 'gureum') { const tc = [0, T0[1] + 0.2, T0[2] - 0.1]; P.push(sph(tc, 0.25, { k: 0.08, nz: [0.04, 10] })); tail = [T0, tc, [0, tc[1] + 0.2, tc[2] - 0.1]]; }
  else {
    const m = [0, T0[1] + 0.22, T0[2] - 0.28], e = [0, T0[1] + 0.46, T0[2] - 0.52];
    P.push(cone(T0, m, 0.085, 0.06, { k: 0.05 })); P.push(cone(m, e, 0.06, 0.03, { k: 0.03 }));
    tail = [T0, m, e];
  }
  // body paints
  const pc = (col, o = {}) => ({ op: 'paint', col, soft: 0.04, ...o });
  const legsLow = (col, from = 0.55) => { for (const f of [...A.front, ...A.hind]) P.push(cone([f.E[0], f.E[1] * from / 0.55 * 0.55 + (f.E[1] - f.E[1]), f.E[2]], f.tip, 0.15, 0.15, pc(col, { soft: 0.03 }))); };
  if (c.id === 'nar') {
    P.push(ell([0, Y0 - 0.2, 0.15], [0.33, 0.28, 0.55], pc('#e0d3bf', { soft: 0.1 })));
    P.push(ell([0, Y0 + 0.1, 0.62 * bl], [0.3, 0.32, 0.2], pc('#e3d6c3', { soft: 0.08 })));
    P.push(cone([0, Y0 + 0.42, 0.35 * bl], [0, Y0 + 0.38, -0.75 * bl], 0.08, 0.1, pc('#a38d73', { soft: 0.07, a: 0.7 })));
    for (const f of [...A.front, ...A.hind]) P.push(sph(f.P, 0.15, pc('#d8ccb9', { soft: 0.05 })));
    P.push(sph(tail[1], 0.22, pc('#a99c8c', { soft: 0.05 })));
  } else if (c.id === 'bori') {
    const cr = '#f3e5d0';
    P.push(ell([0, Y0 - 0.22, 0.05], [0.32, 0.26, 0.75 * bl], pc(cr, { soft: 0.08 })));
    P.push(ell([0, Y0 + 0.1, 0.62 * bl], [0.3, 0.36, 0.22], pc(cr, { soft: 0.08 })));
    legsLow(cr); P.push(sph(tail[1], 0.12, pc(cr, { soft: 0.05 })));
  } else if (c.id === 'kong') {
    const W = '#fbf7f0';
    P.push(ell([0, Y0 + 0.05, 0.6 * bl], [0.38, 0.45, 0.28], pc(W, { soft: 0.08 })));
    P.push(tor([0, Y0 + 0.45, 0.66 * bl], 0.3, 0.12, pc(W, { rot: [0.6, 0, 0], soft: 0.06, a: 0.9 })));
    P.push(ell([0, Y0 - 0.25, 0], [0.3, 0.22, 0.7 * bl], pc(W, { soft: 0.08 })));
    legsLow(W);
  } else if (c.id === 'choco') {
    const T = '#b8733e';
    for (const s of [-1, 1]) P.push(sph([s * 0.14, Y0 + 0.05, 0.75 * bl], 0.11, pc(T, { soft: 0.05 })));
    for (const f of [...A.front, ...A.hind]) P.push(sph(f.P, 0.16, pc(T, { soft: 0.05 })));
  } else if (c.id === 'jeom') {
    const R = rng(91), pts = [[A.C, [0.42 * bw, 0.46, 0.44]], [A.Hp, [0.4 * bw, 0.42, 0.44]], [A.mid, [0.38 * bw, 0.4, 0.5]]];
    for (let i = 0; i < 60; i++) { const [cc, rr] = pts[i % 3]; let dx = R() - 0.5, dy = R() - 0.35, dz = R() - 0.5; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l; P.push(sph([cc[0] + dx * rr[0], cc[1] + dy * rr[1], cc[2] + dz * rr[2]], 0.045 + R() * 0.045, pc('#151515', { soft: 0.012 }))); }
    for (const f of [...A.front, ...A.hind]) for (let i = 0; i < 3; i++) { const t = R(); P.push(sph([lerp(f.S[0], f.W[0], t) + f.s * 0.09, lerp(f.S[1], f.W[1], t), lerp(f.S[2], f.W[2], t) + (R() - 0.5) * 0.1], 0.04, pc('#151515', { soft: 0.01 }))); }
  } else if (c.id === 'happy') {
    P.push(ell([0, Y0 + 0.36, -0.15], [0.46 * bw, 0.3, 0.7 * bl], pc('#211b19', { soft: 0.07 })));
    P.push(sph(tail[2], 0.1, pc('#f6f1e8', { soft: 0.04 })));
    P.push(ell([0, Y0 + 0.2, -0.3 * bl], [0.42 * bw, 0.3, 0.38], pc('#b8763d', { soft: 0.08, a: 0.5 })));
  }
  return tail;
}

// ---------- skin weights ----------
function segDist(px, py, pz, a, b) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], ax = px - a[0], ay = py - a[1], az = pz - a[2];
  const l2 = bx * bx + by * by + bz * bz || 1e-9, t = clamp((ax * bx + ay * by + az * bz) / l2, 0, 1);
  return Math.hypot(ax - bx * t, ay - by * t, az - bz * t);
}
export function* skinWeights(geo, segs) {
  const p = geo.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), w = new Float32Array(segs.length);
  for (let v = 0; v < n; v++) {
    if ((v & 2047) === 0) yield;
    const x = p.getX(v), y = p.getY(v), z = p.getZ(v);
    for (let k = 0; k < segs.length; k++) { const s = segs[k], d = segDist(x, y, z, s.a, s.b) / s.r; w[k] = 1 / (d * d * d * d * d * d + 1e-3); }
    let tot = 0;
    for (let j = 0; j < 4; j++) {
      let bi = 0, bv = -1; for (let k = 0; k < segs.length; k++) if (w[k] > bv) { bv = w[k]; bi = k; }
      si[v * 4 + j] = segs[bi].bone; sw[v * 4 + j] = bv; tot += bv; w[bi] = -1;
    }
    for (let j = 0; j < 4; j++) sw[v * 4 + j] /= tot;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
}

// ---------- skinned shell fur ----------
export function furSkinned(geo, { len, den, layers = 10, fade = 30, map = null }) {
  const n = geo.attributes.position.count, idx = geo.index.array, ni = idx.length;
  // bit-reversed layer order so any prefix of layers still spans the full fur length
  const order = []; for (let i = 0; i < layers; i++) order.push((i + 1) / layers);
  order.sort((a, b) => { const r = x => { let v = Math.round(x * layers) - 1, o = 0; for (let k = 0; k < 4; k++) { o = (o << 1) | (v & 1); v >>= 1; } return o; }; return r(a) - r(b); });
  const g = new THREE.BufferGeometry(), keys = ['position', 'normal', 'color', 'fur', 'skinIndex', 'skinWeight', 'uv'].filter(k => geo.attributes[k]);
  for (const key of keys) {
    const src = geo.attributes[key], it = src.itemSize, arr = new src.array.constructor(n * it * layers);
    for (let l = 0; l < layers; l++) arr.set(src.array, l * n * it);
    g.setAttribute(key, new THREE.BufferAttribute(arr, it, src.normalized));
  }
  const la = new Float32Array(n * layers); for (let l = 0; l < layers; l++) la.fill(order[l], l * n, (l + 1) * n);
  g.setAttribute('aLayer', new THREE.BufferAttribute(la, 1));
  const ix = new Uint32Array(ni * layers); for (let l = 0; l < layers; l++) for (let i = 0; i < ni; i++) ix[l * ni + i] = idx[i] + l * n;
  g.setIndex(new THREE.BufferAttribute(ix, 1));
  const U = { uFurLen: { value: len }, uDensity: { value: den }, uFade: { value: fade }, uWind: { value: 0 } };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.55, map });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'attribute float aLayer;\nattribute float fur;\nuniform float uFurLen;\nuniform float uWind;\nvarying vec3 vBase;\nvarying float vLayer;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vBase = position; vLayer = aLayer;
      float fl = uFurLen * fur * aLayer;
      transformed += normal * fl;
      transformed.y -= fl * aLayer * 0.4;
      transformed.z -= fl * aLayer * uWind;`);
    s.fragmentShader = 'uniform float uDensity;\nuniform float uFade;\nvarying vec3 vBase;\nvarying float vLayer;\nfloat fh(vec3 p){p=fract(p*0.3183099+0.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 q = vBase * uDensity; vec3 cl = floor(q); vec3 f = fract(q) - 0.5;
        float h = fh(cl); float r = length(f.xy + f.yz * 0.5); float L = vLayer;
        if (L > h * 0.9 + 0.1) discard;
        if (r > 0.75 * (1.0 - 0.8 * L / (h * 0.9 + 0.12))) discard;
        if (length(vViewPosition) > uFade) discard;
        diffuseColor.rgb *= mix(0.78, 1.04, L);
      }`);
  };
  m.customProgramCacheKey = () => 'fur-skinned-v1' + (map ? 'm' : '');
  const fm = new THREE.SkinnedMesh(g, m);
  fm.userData = { U, perLayer: ni, layers };
  fm.castShadow = false; fm.receiveShadow = true; fm.frustumCulled = false;
  fm.setLayers = k => { g.setDrawRange(0, ni * clamp(k, 0, layers)); fm.visible = k > 0; };
  return fm;
}

// ---------- build ----------
export function* buildRunner(c, opt = {}) {
  if (c.id === 'daun') c = { ...c, id: 'kong', real: c }; // procedural fallback: corgi body, own colours
  const A = anatomy(c), P = [];
  const tail = addBody(c, P, A);
  const head = addHead(c, P, A);
  const geo = yield* run(polygonizeGen(P, opt.cell || 0.03));

  // skeleton
  const bones = {}, list = [];
  const mk = (name, pos, parent) => { const b = new THREE.Bone(); b.name = name; b.userData.pos = pos; if (parent) { const pp = parent.userData.pos; b.position.set(pos[0] - pp[0], pos[1] - pp[1], pos[2] - pp[2]); parent.add(b); } else b.position.fromArray(pos); bones[name] = b; b.userData.i = list.length; list.push(b); return b; };
  const root = mk('root', [0, 0, 0]);
  const spine = mk('spine', A.mid, root);
  const chest = mk('chest', A.mid, spine), hips = mk('hips', A.mid, spine);
  const neck = mk('neck', A.neck, chest), hd = mk('head', A.headBase, neck);
  const earB = head.ears.map((e, i) => mk('ear' + i, e.base, hd));
  const legs = { sh: [], el: [], wr: [], th: [], kn: [], ho: [] };
  A.front.forEach((f, i) => { const s = mk('sh' + i, f.S, chest), e = mk('el' + i, f.E, s), w = mk('wr' + i, f.W, e); legs.sh.push(s); legs.el.push(e); legs.wr.push(w); });
  A.hind.forEach((f, i) => { const s = mk('th' + i, f.S, hips), e = mk('kn' + i, f.E, s), w = mk('ho' + i, f.W, e); legs.th.push(s); legs.kn.push(e); legs.ho.push(w); });
  const t1 = mk('t1', tail[0], hips), t2 = mk('t2', tail[1], t1);
  const segs = [];
  const seg = (b, a, e, r) => segs.push({ bone: b.userData.i, a, b: e, r });
  const { bl, Y0 } = A;
  seg(hips, A.mid, [0, Y0, -0.8 * bl], 0.42);
  seg(chest, A.mid, [0, Y0 + 0.1, 0.58 * bl], 0.44);
  seg(neck, A.neck, A.headBase, 0.3);
  seg(hd, A.headBase, head.snout, 0.5 * A.hs);
  head.ears.forEach((e, i) => seg(earB[i], e.base, e.tip, e.r));
  A.front.forEach((f, i) => { seg(legs.sh[i], [f.S[0], f.S[1] + 0.05, f.S[2]], f.E, 0.15); seg(legs.el[i], f.E, f.W, 0.1); seg(legs.wr[i], f.W, f.tip, 0.1); });
  A.hind.forEach((f, i) => { seg(legs.th[i], f.S, f.E, 0.2); seg(legs.kn[i], f.E, f.W, 0.1); seg(legs.ho[i], f.W, f.tip, 0.1); });
  seg(t1, tail[0], tail[1], 0.11); seg(t2, tail[1], tail[2], 0.1);
  yield* skinWeights(geo, segs);

  const skeleton = new THREE.Skeleton(list);
  const solid = new THREE.SkinnedMesh(geo, dogSolid(c));
  solid.add(root); solid.updateMatrixWorld(true); solid.bind(skeleton);
  solid.castShadow = solid.receiveShadow = true; solid.frustumCulled = false;
  const fur = furSkinned(geo, { len: c.furLen, den: c.furDen, layers: opt.furLayers || 10, fade: 26 });
  fur.bind(skeleton, solid.bindMatrix);

  // rigid parts parented to bones (bind pose has identity rotations, so offsets are plain differences)
  const attach = (mesh, bone, at) => { const bp = bone.userData.pos; if (at) mesh.position.set(at[0] - bp[0], at[1] - bp[1], at[2] - bp[2]); bone.add(mesh); };
  const nose = new THREE.Mesh(yield* run(polygonizeGen(head.NP, 0.009)), M.nose);
  nose.geometry.translate(-A.headBase[0], -A.headBase[1], -A.headBase[2]); nose.castShadow = true; hd.add(nose);
  const EG = new THREE.SphereGeometry(1, 24, 16);
  for (const e of head.eyes) {
    const m = new THREE.Mesh(EG, M.eye); m.scale.setScalar(e.r); attach(m, hd, e.p);
    const p = new THREE.Mesh(EG, M.pupil); p.scale.setScalar(e.r * 0.62); attach(p, hd, [e.p[0], e.p[1], e.p[2] + e.r * 0.45]);
  }
  // accessories
  const h = head.h, extras = [];
  if (c.id !== 'gureum') {
    const nb = A.neck, Ac = [];
    Ac.push(tor([0, nb[1] + 0.12, nb[2] + 0.05], 0.29 * A.bw, 0.065, { col: c.scarf, rot: [0.75, 0, 0], k: 0.02 }));
    Ac.push(cone([0, nb[1] + 0.02, nb[2] + 0.28], [0, nb[1] - 0.26, nb[2] + 0.36], 0.16, 0.04, { squash: [0, 0.25, 0.97, 3.2], k: 0.04 }));
    extras.push({ P: Ac, kind: 'fabric', bone: neck, cell: 0.016 });
    if (c.id === 'nar') {
      const tag = [nb[0], nb[1] - 0.3, nb[2] + 0.4], G2 = [cone([tag[0] - 0.07, tag[1], tag[2]], [tag[0] + 0.07, tag[1], tag[2]], 0.025, 0.025, { col: '#e8b84a', k: 0.01 })];
      for (const s of [-1, 1]) for (const t of [-1, 1]) G2.push(sph([s * 0.075, tag[1] + t * 0.025, tag[2]], 0.03, { k: 0.01 }));
      extras.push({ P: G2, kind: 'gold', bone: neck, cell: 0.008 });
    }
  }
  if (c.id === 'gureum') { const Ac = []; for (const s of [-1, 1]) Ac.push(ell(h(s * 0.16, 0.5, 0.02), [0.15, 0.09, 0.05], { col: '#ff6fa8', rot: [0, 0, s * 0.35], k: 0.03 })); Ac.push(sph(h(0, 0.5, 0.04), 0.06, { k: 0.03 })); extras.push({ P: Ac, kind: 'fabric', bone: hd, cell: 0.012 }); }
  if (c.id === 'kong') {
    extras.push({ P: [tor(h(0, 0.32, 0.0), 0.47, 0.035, { col: '#5b3a22', rot: [-0.25, 0, 0], k: 0.01 }), ...[-1, 1].map(s => tor(h(s * 0.15, 0.4, 0.37), 0.085, 0.03, { col: '#8a6a3a', rot: [Math.PI / 2 - 0.55, 0, 0], k: 0.01 }))], kind: 'leather', bone: hd, cell: 0.012 });
    extras.push({ P: [-1, 1].map(s => ell(h(s * 0.15, 0.4, 0.37), [0.08, 0.08, 0.025], { col: '#7fd2ff', rot: [-0.55, 0, 0], k: 0.01 })), kind: 'glass', bone: hd, cell: 0.01 });
  }
  if (c.id === 'kkami') {
    const Ac = [...[-1, 1].map(s => box(h(s * 0.18, 0.08, 0.42), [0.12, 0.075, 0.02], 0.03, { col: '#101010', k: 0.01 })), cone(h(-0.08, 0.1, 0.43), h(0.08, 0.1, 0.43), 0.015, 0.015, { k: 0.01 }), ...[-1, 1].map(s => cone(h(s * 0.29, 0.1, 0.42), h(s * 0.44, 0.12, 0.05), 0.014, 0.014, { k: 0.01 }))];
    extras.push({ P: Ac, kind: 'glass', bone: hd, cell: 0.01 });
  }
  for (const x of extras) { const g = yield* run(polygonizeGen(x.P, x.cell)); const bp = x.bone.userData.pos; g.translate(-bp[0], -bp[1], -bp[2]); const m = new THREE.Mesh(g, M[x.kind]); m.castShadow = true; x.bone.add(m); }

  const group = new THREE.Group(); group.rotation.order = 'YXZ';
  group.add(solid, fur); group.scale.setScalar(DOG_SCALE);
  const pawLocal = (b, tip) => { const bp = b.userData.pos; return new THREE.Vector3(tip[0] - bp[0], tip[1] - bp[1], tip[2] - bp[2]); };
  const rig = {
    c: c.real || c, A, root: group, solid, fur, bones, legs, ears: earB, earInfo: head.ears, tail: [t1, t2],
    paws: [...A.front.map((f, i) => ({ b: legs.wr[i], p: pawLocal(legs.wr[i], f.P) })), ...A.hind.map((f, i) => ({ b: legs.ho[i], p: pawLocal(legs.ho[i], f.P) }))],
    st: { phase: Math.random(), mov: 0, gal: 0, dr: 0, air: 0, cel: 0, rdy: 0, ear: head.ears.map(() => ({ a: 0, v: 0 })), lean: 0, lastY: 0, contact: [0, 0, 0, 0] },
  };
  return rig;
}

// ---------- procedural animation ----------
// s: { speed, steer, air, vy, drift, dDir, boost, spin, mode: 'idle'|'ready'|'run'|'celebrate', t }
const _v = new THREE.Vector3();
export function animateRunner(rig, s, dt, onStep) {
  const S = rig.st, b = rig.bones, Lg = rig.legs, A = rig.A;
  const sp = Math.abs(s.speed), running = s.mode === 'run';
  const k = x => clamp(dt * x, 0, 1);
  S.mov = lerp(S.mov, running ? clamp(sp / 7, 0, 1) : 0, k(6));
  S.gal = lerp(S.gal, running ? clamp((sp - 9) / 20, 0, 1) : 0, k(4));
  S.dr = lerp(S.dr, s.drift ? 1 : 0, k(8));
  S.air = lerp(S.air, s.air ? 1 : 0, k(s.air ? 10 : 14));
  S.cel = lerp(S.cel, s.mode === 'celebrate' ? 1 : 0, k(4));
  S.rdy = lerp(S.rdy, s.mode === 'ready' ? 1 : 0, k(5));
  const m = S.mov * (1 - S.air), g = S.gal;
  const freq = lerp(2.0, 2.7, g) + sp * 0.028 + (s.boost ? 0.45 : 0);
  if (S.mov > 0.02) S.phase += dt * freq;
  const P = S.phase * TAU, t = s.t;
  // leg phase offsets (trot -> rotary gallop)
  const oF = [0, lerp(0.5, 0.08, g)], oH = [lerp(0, -0.1, g), lerp(0.5, -0.02, g)];
  const aF = m * lerp(0.5, 0.95, g), aH = m * lerp(0.45, 0.85, g);
  // spine / body
  const flex = m * g;
  b.chest.rotation.set(-0.22 * flex * Math.sin(P) - 0.05 * S.rdy + 0.08 * S.dr, 0, 0);
  b.hips.rotation.set(0.18 * flex * Math.sin(P) + 0.1 * S.rdy, 0, 0);
  b.spine.rotation.set(0.04 * m * Math.sin(P * 2), 0, 0);
  const bounce = flex * 0.1 * (0.5 + 0.5 * Math.cos(P + 0.6)) + (1 - g) * m * 0.035 * Math.abs(Math.sin(P)) + S.cel * Math.abs(Math.sin(t * 7)) * 0.45;
  S.lean = lerp(S.lean, clamp(s.steer, -1, 1) * 0.2 * S.mov + s.dDir * 0.3 * S.dr, k(6));
  b.root.position.set(0, bounce - 0.07 * S.rdy - 0.1 * A.L * S.dr, 0);
  b.root.rotation.set(0.06 * flex * Math.sin(P + 0.8) - 0.12 * S.air * Math.sign(-s.vy || 1) * 0.5, 0, S.lean + (s.spin > 0 ? Math.sin(t * 24) * 0.35 : 0));
  // legs
  for (let i = 0; i < 2; i++) {
    const pf = P + TAU * oF[i], ph = P + TAU * oH[i], side = i === 0 ? -1 : 1;
    const idle = (1 - S.mov) * (1 - S.cel);
    let shx = -aF * Math.sin(pf), elx = aF * 1.1 * Math.max(0, Math.cos(pf)), wrx = aF * 0.9 * Math.max(0, Math.cos(pf - 0.4));
    let thx = aH * Math.sin(ph), knx = aH * 0.9 * Math.max(0, -Math.cos(ph)), hox = -aH * 0.6 * Math.max(0, -Math.cos(ph - 0.3));
    // slide: brace front legs, splay, paddle the hind legs
    shx = lerp(shx, -0.45 + 0.15 * Math.sin(t * 18 + i), S.dr); elx = lerp(elx, 0.25, S.dr);
    thx = lerp(thx, 0.35 + 0.25 * Math.sin(t * 16 + i * 2), S.dr); knx = lerp(knx, 0.3, S.dr);
    // airborne: superman stretch
    shx = lerp(shx, -1.05, S.air); elx = lerp(elx, 0.15, S.air); wrx = lerp(wrx, 0.2, S.air);
    thx = lerp(thx, 0.95, S.air); knx = lerp(knx, -0.15, S.air); hox = lerp(hox, 0.45, S.air);
    // ready crouch / celebrate paws
    shx += -0.15 * S.rdy; elx += 0.25 * S.rdy; thx += -0.2 * S.rdy; knx += 0.35 * S.rdy; hox += -0.3 * S.rdy;
    const hop = Math.sin(t * 7) > 0 ? 1 : 0;
    shx = lerp(shx, -0.7 - 0.4 * Math.sin(t * 14 + i * 3) * hop, S.cel); elx = lerp(elx, 0.6, S.cel);
    // idle weight shift
    shx += idle * 0.04 * Math.sin(t * 1.3 + i); thx += idle * 0.04 * Math.sin(t * 1.3 + i + 1);
    Lg.sh[i].rotation.set(shx, 0, side * (0.06 + 0.22 * S.dr + 0.08 * S.air));
    Lg.el[i].rotation.set(elx, 0, 0); Lg.wr[i].rotation.set(wrx, 0, 0);
    Lg.th[i].rotation.set(thx, 0, side * (0.05 + 0.18 * S.dr)); Lg.kn[i].rotation.set(knx, 0, 0); Lg.ho[i].rotation.set(hox, 0, 0);
    // footfall events (front contact at peak forward reach, hind likewise)
    if (onStep && m > 0.3) {
      const fF = ((pf / TAU) % 1 + 1) % 1, fH = ((ph / TAU) % 1 + 1) % 1;
      const crossed = (j, f, at) => { const prev = S.contact[j]; S.contact[j] = f; return prev < at && f >= at || (prev > f && (prev < at || f >= at)); };
      if (crossed(i, fF, 0.3)) { const p = rig.paws[i]; _v.copy(p.p); p.b.localToWorld(_v); onStep(_v, i); }
      if (crossed(2 + i, fH, 0.8)) { const p = rig.paws[2 + i]; _v.copy(p.p); p.b.localToWorld(_v); onStep(_v, 2 + i); }
    }
  }
  // neck & head stabilise against the spine, look into turns
  const look = s.mode === 'idle' ? Math.sin(t * 0.7) * 0.35 : 0;
  b.neck.rotation.set(-b.chest.rotation.x * 0.7 + 0.12 * S.air - 0.1 * S.cel + 0.15 * S.rdy, -clamp(s.steer, -1, 1) * 0.15 * S.mov, 0);
  b.head.rotation.set(0.04 * m * Math.sin(P * 2 + 1) - 0.2 * S.cel + (s.mode === 'idle' ? Math.sin(t * 0.9) * 0.08 : 0), -clamp(s.steer, -1, 1) * 0.2 * S.mov + look, (s.mode === 'idle' ? Math.sin(t * 0.5) * 0.18 : 0) + S.cel * Math.sin(t * 5) * 0.15);
  // tail: streams back at speed, wags when happy or idle
  const wag = (1 - S.mov * 0.8) * Math.sin(t * (S.cel > 0.2 || S.rdy > 0.2 ? 18 : 11)) * 0.55 + S.mov * Math.sin(P) * 0.18;
  rig.tail[0].rotation.set(0.12 - 0.5 * S.mov * (1 - S.air) + 0.25 * S.air + 0.15 * S.cel + 0.1 * S.rdy, wag, 0);
  rig.tail[1].rotation.set(0.1 * S.mov, wag * 0.6, 0);
  // ears: damped springs driven by speed, bounce and air
  const vy = (b.root.position.y - S.lastY) / Math.max(dt, 1e-3); S.lastY = b.root.position.y;
  rig.ears.forEach((e, i) => {
    const info = rig.earInfo[i], E = S.ear[i];
    const target = info.sign * ((info.kind === 'prick' ? 0.12 : 0.25) * S.mov + 0.45 * g * S.mov + 0.35 * (s.boost ? 1 : 0)) - (info.kind === 'prick' ? 0 : 0.55) * S.air * 1;
    E.v += ((target - E.a) * 120 - E.v * 9 - vy * 0.9 * (info.kind === 'prick' ? 0.3 : 1)) * dt; E.a += E.v * dt; E.a = clamp(E.a, -1.2, 1.3);
    e.rotation.set(E.a, 0, info.s * (info.kind === 'prick' ? 0.05 : 0.12) * (S.mov + Math.abs(E.a)));
  });
  rig.fur.userData.U.uWind.value = lerp(rig.fur.userData.U.uWind.value, clamp(sp / 45, 0, 1) * 0.7, k(4));
}
