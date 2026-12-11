// Dog characters, sculpted as signed-distance fields.
import { sph, ell, cone, tor, box } from './sdf.js';
import { rng } from './util.js';

export const CHARS = [
  { id: 'nar', name: '나르', breed: '퍼그', kart: '#f2b630', kart2: '#35d6a0', scarf: '#35d6a0', fur: '#c8a885', sheen: '#efe0c8', furLen: 0.035, furDen: 70, spd: 3, acc: 5, hdl: 5, earKind: 'fold',
    desc: '주름진 이마, 까만 귀, 동그란 눈의 주인공. 몸은 작아도 출발과 코너링은 최고예요.' },
  { id: 'bori', name: '보리', breed: '시바견', kart: '#e8553a', kart2: '#fff4e2', scarf: '#2f6fe0', fur: '#cf7a36', sheen: '#ffd9a8', furLen: 0.06, furDen: 60, spd: 4, acc: 3, hdl: 3, glbH: 2.85, earKind: 'prick', gfur: { len: 0.03, den: 85 },
    desc: '도도한 시바. 직선에서 빠르고 고집도 세요.' },
  { id: 'kong', fluffTail: { col: '#d07a38', tip: '#fff4e2' }, name: '콩이', breed: '웰시코기', kart: '#2f6fe0', kart2: '#ffd23f', scarf: '#ffd23f', fur: '#d88b44', sheen: '#ffe0b0', furLen: 0.06, furDen: 60, spd: 2, acc: 5, hdl: 4, hs: 1.03, glbH: 2.35, earKind: 'prick', noTail: true, gfur: { len: 0.017, den: 140 },
    desc: '짧은 다리, 폭발적인 가속. 엉덩이 실룩실룩 달리기가 트레이드마크예요.' },
  { id: 'daun', earS: 1.22, name: '다운', breed: '웰시코기', kart: '#3a3a46', kart2: '#f5f5f5', scarf: '#e94560', fur: '#1c1a1c', sheen: '#b4adbd', furLen: 0.03, furDen: 80, spd: 3, acc: 4, hdl: 5, glbH: 2.65, earKind: 'prick', noTail: true, gfur: { len: 0.016, den: 150 },
    desc: '꼬리 없는 블랙&화이트 웰시코기. 눈썹 위 갈색 점이 매력! 짧은 다리로 코너를 칼같이 돌아요.' },
  { id: 'choco', eye: { x: 0.31, y: 0.2, yaw: 0.35, depth: 0.85, r: 0.09 }, texMul: 1.35, name: '초코', breed: '닥스훈트', kart: '#7c4ddb', kart2: '#ffb3c7', scarf: '#ffb3c7', fur: '#4a2919', sheen: '#9a6a4a', furLen: 0.025, furDen: 80, spd: 5, acc: 2, hdl: 3, bl: 1.25, glbH: 2.05, earKind: 'drop', gfur: { len: 0.012, den: 120 },
    desc: '긴 허리 덕분에 최고 속도가 빨라요. 코너에선 조심!' },
  { id: 'gureum', name: '구름', breed: '비숑', kart: '#ec4899', kart2: '#ffffff', scarf: '#7dd3fc', fur: '#f7f4ec', sheen: '#ffffff', furLen: 0.075, furDen: 50, spd: 2, acc: 4, hdl: 5, hs: 1.08, glbH: 2.3, earKind: 'drop', gfur: { len: 0.06, den: 70 },
    desc: '솜사탕 같은 비숑. 핸들링이 가장 부드러워요.' },
  { id: 'jeom', name: '점박이', breed: '달마시안', kart: '#1faa59', kart2: '#ffffff', scarf: '#e53935', fur: '#f2f0ea', sheen: '#ffffff', furLen: 0.02, furDen: 90, spd: 4, acc: 3, hdl: 4, glbH: 3.0, earKind: 'drop', gfur: { len: 0.01, den: 130 },
    desc: '점이 101개쯤 있는 레이서. 모든 능력이 고르게 좋아요.' },
  { id: 'kkami', eye: { x: 0.48, y: -0.15, r: 0.16, yaw: 0.25, iris: '#5a3418' }, texMul: 2.6, name: '까미', breed: '래브라도', kart: '#f97316', kart2: '#1f1f1f', scarf: '#facc15', fur: '#1d1918', sheen: '#6b625c', furLen: 0.03, furDen: 80, spd: 5, acc: 3, hdl: 2, bw: 1.08, glbH: 2.9, earKind: 'drop', gfur: { len: 0.014, den: 110 },
    desc: '힘센 래브라도. 최고 속도는 높지만 회전이 묵직해요.' },
  { id: 'happy', name: '해피', breed: '비글', kart: '#0ea5b7', kart2: '#f2b630', scarf: '#f2b630', fur: '#f1ece2', sheen: '#ffffff', furLen: 0.03, furDen: 80, spd: 3, acc: 4, hdl: 3, luck: 0.18, glbH: 2.6, earKind: 'drop', gfur: { len: 0.014, den: 110 },
    desc: '냄새를 쫓는 비글. 아이템 운이 좋아요.' },
];

// returns { body:prims, nose:prims, eyes:[{p,r}], extras:[{prims, mat}] }
export function dogParts(c, pose = 'kart') {
  const P = [], X = [], R = rng(c.id.length * 97 + 13);
  const S = pose === 'kart' ? 0.95 : 0.12;
  const F = c.fur, bw = c.bw || 1, bl = c.bl || 1, hs = c.hs || 1;
  const H = [0, S + 1.46, 0.03];
  const h = (x, y, z) => [H[0] + x * hs, H[1] + y * hs, H[2] + z * hs];
  const sides = [-1, 1];

  // ---------- body ----------
  P.push(ell([0, S + 0.3, -0.42 * bl], [0.5 * bw, 0.42, 0.5 * bl], { col: F, k: 0.1 }));
  P.push(ell([0, S + 0.7, -0.2 * bl], [0.45 * bw, 0.5, 0.4], { rot: [-0.22, 0, 0], k: 0.2 }));
  P.push(cone([0, S + 0.86, -0.17], [0, S + 1.16, -0.04], 0.32 * bw, 0.28, { k: 0.15 }));
  if (c.id === 'choco') P.push(ell([0, S + 0.45, -0.75], [0.42, 0.36, 0.55], { k: 0.15 }));

  // ---------- head ----------
  const headR = c.id === 'gureum' ? [0.56, 0.53, 0.52] : c.id === 'kkami' ? [0.5, 0.43, 0.46] : [0.49, 0.44, 0.45];
  P.push(ell(H, headR.map(v => v * hs), { k: 0.13, nz: c.id === 'gureum' ? [0.03, 11] : undefined }));

  const eyes = [];
  let noseP;
  if (c.id === 'nar') {
    // pug: flat face, jowls, underbite, wrinkles
    P.push(ell(h(0, -0.13, 0.34), [0.26, 0.18, 0.17], { k: 0.07 }));
    for (const s of sides) P.push(ell(h(s * 0.12, -0.2, 0.33), [0.15, 0.12, 0.13], { k: 0.05 }));
    P.push(ell(h(0, -0.29, 0.27), [0.14, 0.07, 0.11], { k: 0.05 }));
    P.push(cone(h(-0.16, 0.0, 0.41), h(0.16, 0.0, 0.41), 0.042, 0.042, { k: 0.03 }));
    for (const s of sides) {
      P.push(ell(h(s * 0.18, 0.16, 0.34), [0.13, 0.06, 0.08], { k: 0.05 }));
      P.push(cone(h(s * 0.035, 0.13, 0.43), h(s * 0.06, 0.32, 0.36), 0.013, 0.011, { op: 'sub', k: 0.014 }));
      P.push(cone(h(s * 0.03, -0.22, 0.43), h(s * 0.15, -0.26, 0.38), 0.012, 0.01, { op: 'sub', k: 0.012 }));
      P.push(sph(h(s * 0.19, 0.06, 0.36), 0.1, { op: 'sub', k: 0.02 }));
    }
    P.push(cone(h(-0.12, 0.23, 0.38), h(0.12, 0.23, 0.38), 0.011, 0.011, { op: 'sub', k: 0.012 }));
    for (const s of sides) eyes.push({ p: h(s * 0.19, 0.06, 0.37), r: 0.108 * hs });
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

  // ---------- ears ----------
  for (const s of sides) {
    if (c.id === 'nar') {
      P.push(ell(h(s * 0.35, 0.33, -0.04), [0.18, 0.045, 0.15], { rot: [0.35, 0, -s * 0.7], k: 0.03 }));
      P.push(ell(h(s * 0.45, 0.22, 0.07), [0.13, 0.04, 0.11], { rot: [0.7, 0, -s * 1.15], k: 0.03 }));
    } else if (c.id === 'bori' || c.id === 'kong') {
      const E = c.id === 'kong' ? 1.45 : 1;
      P.push(cone(h(s * 0.22, 0.3, -0.06), h(s * (0.3 + 0.08 * E), 0.3 + 0.36 * E, -0.1), 0.15 * E, 0.025, { squash: [0, 0.2, 0.98, 2.8], k: 0.05 }));
    } else if (c.id === 'gureum') {
      P.push(ell(h(s * 0.46, -0.06, -0.03), [0.17, 0.28, 0.2], { k: 0.08, nz: [0.03, 11] }));
    } else {
      const el = c.id === 'choco' ? 1.25 : c.id === 'happy' ? 1.2 : 1;
      P.push(ell(h(s * 0.45, -0.08 - 0.05 * (el - 1), -0.04), [0.06, 0.3 * el, 0.19], { rot: [0.1, 0, s * 0.14], k: 0.06 }));
    }
  }

  // ---------- legs ----------
  for (const s of sides) {
    if (pose === 'kart') {
      P.push(cone([s * 0.25 * bw, S + 0.78, -0.02], [s * 0.24, S + 0.63, 0.55], 0.13, 0.1, { k: 0.1 }));
      P.push(ell([s * 0.23, S + 0.65, 0.66], [0.11, 0.085, 0.12], { k: 0.05 }));
      P.push(ell([s * 0.33 * bw, S + 0.22, -0.25], [0.2, 0.25, 0.34], { rot: [0.2, 0, 0], k: 0.1 }));
      P.push(cone([s * 0.33 * bw, S + 0.1, 0], [s * 0.3, S + 0.06, 0.3], 0.1, 0.085, { k: 0.06 }));
      P.push(ell([s * 0.3, S + 0.04, 0.4], [0.1, 0.07, 0.13], { k: 0.04 }));
    } else {
      P.push(cone([s * 0.24 * bw, S + 0.8, 0.02], [s * 0.25, 0.14, 0.22], 0.12, 0.095, { k: 0.1 }));
      P.push(ell([s * 0.25, 0.08, 0.3], [0.11, 0.075, 0.14], { k: 0.05 }));
      P.push(ell([s * 0.36 * bw, S + 0.25, -0.25], [0.21, 0.27, 0.36], { rot: [0.1, 0, 0], k: 0.1 }));
      P.push(ell([s * 0.31, 0.07, 0.12], [0.1, 0.07, 0.16], { k: 0.06 }));
    }
  }

  // ---------- tail ----------
  const T0 = [0, S + 0.42, -0.86 * bl];
  if (c.id === 'nar' || c.id === 'bori') {
    const big = c.id === 'bori' ? 1.35 : 1;
    P.push(cone(T0, [0, S + 0.62, -0.92 * bl], 0.07 * big, 0.065 * big, { k: 0.06 }));
    P.push(tor([0, S + 0.72, -0.86 * bl], 0.12 * big, 0.065 * big, { rot: [-0.5, 0, 0], k: 0.04 }));
  } else if (c.id === 'kong') P.push(ell([0, S + 0.35, -0.95], [0.16, 0.14, 0.12], { k: 0.08 }));
  else if (c.id === 'gureum') P.push(sph([0, S + 0.6, -0.95], 0.24, { k: 0.08, nz: [0.04, 10] }));
  else P.push(cone(T0, [0, S + 0.9, -1.25 * bl], 0.085, 0.035, { k: 0.05 }));
  if (c.id === 'gureum') { P.push(ell([0, S + 0.55, -0.3], [0.56, 0.62, 0.6], { k: 0.12, nz: [0.04, 9] })); }

  // ---------- paint ----------
  const paint = (shape) => { shape.op = 'paint'; P.push(shape); };
  const pc = (col, o = {}) => ({ op: 'paint', col, soft: 0.03, ...o });
  if (c.id === 'nar') {
    paint(ell(h(0, -0.12, 0.34), [0.3, 0.25, 0.22], pc('#2a201c', { soft: 0.05, fur: 0.25 })));
    for (const s of sides) {
      paint(sph(h(s * 0.19, 0.06, 0.36), 0.165, pc('#2a201c', { soft: 0.035, fur: 0.3 })));
      paint(ell(h(s * 0.38, 0.28, 0.0), [0.27, 0.16, 0.24], pc('#15110f', { soft: 0.02, fur: 0.5 })));
      paint(cone(h(s * 0.035, 0.13, 0.43), h(s * 0.06, 0.34, 0.35), 0.035, 0.03, pc('#3d2f27', { soft: 0.02 })));
      paint(sph([s * 0.23, S + 0.65, 0.68], 0.13, pc('#d8ccb9', { soft: 0.05 })));
    }
    paint(cone(h(-0.12, 0.23, 0.38), h(0.12, 0.23, 0.38), 0.028, 0.028, pc('#4a3a30', { soft: 0.02 })));
    paint(ell(h(0, 0.24, 0.36), [0.07, 0.12, 0.08], pc('#8c765f', { soft: 0.04 })));
    paint(ell(h(0, -0.3, 0.28), [0.17, 0.08, 0.13], pc('#b9afa2', { soft: 0.035 })));
    paint(ell([0, S + 0.6, 0.15], [0.3, 0.4, 0.22], pc('#e0d3bf', { soft: 0.1 })));
    paint(cone([0, S + 1.05, -0.3], [0, S + 0.45, -0.85], 0.08, 0.1, pc('#a38d73', { soft: 0.07, a: 0.7 })));
    paint(sph([0, S + 0.72, -0.86], 0.2, pc('#a99c8c', { soft: 0.05 })));
  } else if (c.id === 'bori') {
    const cr = '#f3e5d0';
    for (const s of sides) {
      paint(ell(h(s * 0.22, -0.14, 0.18), [0.2, 0.16, 0.2], pc(cr, { soft: 0.05 })));
      paint(sph(h(s * 0.14, 0.2, 0.36), 0.045, pc(cr, { soft: 0.02 })));
      paint(cone(h(s * 0.22, 0.32, -0.03), h(s * 0.36, 0.62, -0.06), 0.09, 0.015, pc('#f1d7bf', { squash: [0, 0.2, 0.98, 2.8], soft: 0.02 })));
      paint(sph([s * 0.23, S + 0.65, 0.66], 0.14, pc(cr, { soft: 0.05 })));
    }
    paint(cone(h(0, -0.15, 0.25), h(0, -0.17, 0.6), 0.2, 0.15, pc(cr, { soft: 0.04 })));
    paint(ell([0, S + 0.75, 0.05], [0.3, 0.5, 0.3], pc(cr, { soft: 0.08 })));
    paint(sph([0, S + 0.62, -0.94], 0.09, pc(cr, { soft: 0.05 })));
  } else if (c.id === 'kong') {
    const W = '#fbf7f0';
    paint(cone(h(0, 0.42, 0.3), h(0, 0.0, 0.42), 0.04, 0.09, pc(W, { soft: 0.03 })));
    paint(cone(h(0, -0.1, 0.25), h(0, -0.16, 0.6), 0.22, 0.16, pc(W, { soft: 0.04 })));
    paint(ell([0, S + 0.75, 0.05], [0.36, 0.55, 0.32], pc(W, { soft: 0.08 })));
    paint(tor([0, S + 1.0, -0.1], 0.3, 0.12, pc(W, { soft: 0.06, a: 0.85 })));
    for (const s of sides) {
      paint(sph([s * 0.23, S + 0.62, 0.62], 0.16, pc(W, { soft: 0.05 })));
      paint(sph([s * 0.3, S + 0.04, 0.4], 0.16, pc(W, { soft: 0.05 })));
      paint(cone(h(s * 0.24, 0.33, -0.03), h(s * 0.43, 0.75, -0.06), 0.13, 0.02, pc('#f0c7b0', { squash: [0, 0.2, 0.98, 2.8], soft: 0.02 })));
    }
  } else if (c.id === 'choco') {
    const T = '#b8733e';
    for (const s of sides) {
      paint(sph(h(s * 0.15, 0.2, 0.33), 0.05, pc(T, { soft: 0.02 })));
      paint(ell(h(s * 0.1, -0.2, 0.5), [0.1, 0.08, 0.25], pc(T, { soft: 0.04 })));
      paint(sph([s * 0.15, S + 0.6, 0.2], 0.1, pc(T, { soft: 0.05 })));
      paint(sph([s * 0.23, S + 0.65, 0.66], 0.15, pc(T, { soft: 0.05 })));
      paint(sph([s * 0.3, S + 0.04, 0.4], 0.15, pc(T, { soft: 0.05 })));
    }
  } else if (c.id === 'gureum') {
    for (const s of sides) paint(sph(h(s * 0.18, 0.07, 0.46), 0.13, pc('#2b2624', { soft: 0.025, fur: 0.15 })));
    paint(ell(h(0, -0.13, 0.4), [0.12, 0.09, 0.12], pc('#e9e2d6', { soft: 0.05 })));
  } else if (c.id === 'jeom') {
    const pts = [[[0, S + 0.65, -0.25], [0.48, 0.55, 0.5]], [[0, S + 0.3, -0.42], [0.52, 0.44, 0.52]], [H, headR]];
    for (let i = 0; i < 70; i++) {
      const [cc, rr] = pts[i % 3]; let dx = R() - 0.5, dy = R() - 0.35, dz = R() - 0.5; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      if (i % 3 === 2 && dz > 0.45 && Math.abs(dx) < 0.5) continue;
      paint(sph([cc[0] + dx * rr[0], cc[1] + dy * rr[1], cc[2] + dz * rr[2]], 0.045 + R() * 0.045, pc('#151515', { soft: 0.012 })));
    }
    for (const s of sides) { paint(ell(h(s * 0.45, -0.1, -0.04), [0.12, 0.34, 0.24], pc('#1e1e1e', { soft: 0.02, a: 0.85 }))); paint(sph(h(s * 0.18, 0.07, 0.34), 0.105, pc('#151515', { soft: 0.02 }))); }
  } else if (c.id === 'kkami') {
    paint(ell(h(0, -0.15, 0.5), [0.14, 0.1, 0.2], pc('#2a2422', { soft: 0.05 })));
  } else if (c.id === 'happy') {
    const B = '#b8763d', K = '#211b19';
    paint(ell(H, [0.53, 0.48, 0.5], pc(B, { soft: 0.03 })));
    paint(cone(h(0, 0.46, 0.25), h(0, 0.02, 0.43), 0.035, 0.08, pc('#f6f1e8', { soft: 0.03 })));
    paint(cone(h(0, -0.08, 0.25), h(0, -0.16, 0.62), 0.22, 0.17, pc('#f6f1e8', { soft: 0.04 })));
    for (const s of sides) paint(ell(h(s * 0.45, -0.12, -0.04), [0.12, 0.42, 0.26], pc('#8a5226', { soft: 0.02 })));
    paint(ell([0, S + 0.85, -0.55], [0.5, 0.34, 0.45], pc(K, { soft: 0.07 })));
    paint(sph([0, S + 0.9, -1.25], 0.09, pc('#f6f1e8', { soft: 0.04 })));
  }

  // shorter fur around the nose and eyes so faces stay readable
  P.push(sph(noseP, 0.2 * hs, { op: 'paint', fur: 0.12, soft: 0.06 }));
  for (const e of eyes) P.push(sph(e.p, e.r * 1.7, { op: 'paint', fur: 0.2, soft: 0.04 }));
  if (c.id === 'gureum') P.push(ell(h(0, -0.05, 0.38), [0.3, 0.25, 0.2], { op: 'paint', fur: 0.35, soft: 0.06 }));

  // ---------- nose ----------
  const N = [];
  const nr = c.id === 'nar' ? [0.105, 0.075, 0.06] : c.id === 'gureum' ? [0.075, 0.06, 0.05] : [0.085, 0.062, 0.055];
  N.push(ell(noseP, nr.map(v => v * hs), { col: c.id === 'choco' ? '#2a1712' : '#121010', k: 0.02 }));
  for (const s of [-1, 1]) N.push(sph([noseP[0] + s * nr[0] * 0.42 * hs, noseP[1] - nr[1] * 0.15, noseP[2] + nr[2] * 0.85 * hs], 0.022 * hs, { op: 'sub', k: 0.012 }));
  N.push(cone([noseP[0], noseP[1] + nr[1] * 0.6, noseP[2] + nr[2] * 0.7], [noseP[0], noseP[1] - nr[1] * 1.1, noseP[2] + nr[2] * 0.6], 0.008, 0.008, { op: 'sub', k: 0.01 }));

  // ---------- accessories ----------
  const neckY = S + 1.0, scarfCol = c.scarf;
  if (c.id !== 'gureum') {
    const A = [];
    A.push(tor([0, neckY, -0.12], 0.3 * bw, 0.07, { col: scarfCol, rot: [0.25, 0, 0], k: 0.02 }));
    A.push(cone([0, neckY - 0.02, 0.2], [0, neckY - 0.33, 0.3], 0.17, 0.04, { squash: [0, 0.3, 0.95, 3.2], k: 0.04 }));
    A.push(sph([0, neckY - 0.02, 0.2], 0.07, { k: 0.03 }));
    X.push({ prims: A, kind: 'fabric', cell: 0.016 });
  }
  if (c.id === 'nar') {
    const A = [cone([-0.07, neckY - 0.17, 0.26], [0.07, neckY - 0.17, 0.26], 0.025, 0.025, { col: '#e8b84a', k: 0.01 })];
    for (const s of sides) for (const t of [-1, 1]) A.push(sph([s * 0.075, neckY - 0.17 + t * 0.025, 0.26], 0.03, { k: 0.01 }));
    X.push({ prims: A, kind: 'gold', cell: 0.008 });
  }
  if (c.id === 'gureum') {
    const A = [];
    for (const s of sides) A.push(ell(h(s * 0.16, 0.5, 0.02), [0.15, 0.09, 0.05], { col: '#ff6fa8', rot: [0, 0, s * 0.35], k: 0.03 }));
    A.push(sph(h(0, 0.5, 0.04), 0.06, { k: 0.03 }));
    X.push({ prims: A, kind: 'fabric', cell: 0.012 });
  }
  if (c.id === 'kong') {
    const A = [tor(h(0, 0.32, 0.0), 0.47, 0.035, { col: '#5b3a22', rot: [-0.25, 0, 0], k: 0.01 })];
    for (const s of sides) A.push(tor(h(s * 0.15, 0.4, 0.37), 0.085, 0.03, { col: '#8a6a3a', rot: [Math.PI / 2 - 0.55, 0, 0], k: 0.01 }));
    X.push({ prims: A, kind: 'leather', cell: 0.012 });
    const G = []; for (const s of sides) G.push(ell(h(s * 0.15, 0.4, 0.37), [0.08, 0.08, 0.025], { col: '#7fd2ff', rot: [-0.55, 0, 0], k: 0.01 }));
    X.push({ prims: G, kind: 'glass', cell: 0.01 });
  }
  if (c.id === 'kkami') {
    const A = [];
    for (const s of sides) A.push(box(h(s * 0.18, 0.08, 0.42), [0.12, 0.075, 0.02], 0.03, { col: '#101010', k: 0.01 }));
    A.push(cone(h(-0.08, 0.1, 0.43), h(0.08, 0.1, 0.43), 0.015, 0.015, { k: 0.01 }));
    for (const s of sides) A.push(cone(h(s * 0.29, 0.1, 0.42), h(s * 0.44, 0.12, 0.05), 0.014, 0.014, { k: 0.01 }));
    X.push({ prims: A, kind: 'glass', cell: 0.01 });
  }
  return { body: P, nose: N, eyes, extras: X, head: H };
}
