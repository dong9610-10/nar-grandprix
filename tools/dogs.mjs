const G = f => '/tmpglb/' + f + '.glb';
const SHIBA = G('9abfce885a834399b2c3ccaed51cd474');
// corgi body from the shiba: straight head, longer torso, much shorter legs, bigger ears, no tail
const CORGI_OPS = [
  ['dropThin', {}],
  ['straighten', { z0: 0.12, z1: 0.3, y0: 0.55 }],
  ['ears', { yb: 0.865, f: 1.6, fx: 1.5, zMin: 0.12 }],
  ['dock', { root: [0, 0.63, -0.45], r: 0.0, seed: [0, 0.92, -0.45], f: 0.06, all: true, allow: '(y > 0.66 && z < -0.24) || (y > 0.675 && z < -0.16) || (z < -0.47 && y > 0.6)' }],
  ['warp', { axis: 2, a: -0.32, b: 0.12, k: 1.3, d: 0.06, at: 0.12 }],
  ['warp', { axis: 1, a: 0.07, b: 0.42, k: 0.38, d: 0.04 }],
];
export default {
  choco: { url: G('046f4d21810e4bf68feabe393a6b83cf'), ops: [['dropThin', {}]], paint: `
    const L = (0.3 * r + 0.59 * g + 0.11 * b) / 255, sat = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    const dark = H.sstep(0.3, 0.18, L) * H.sstep(0.22, 0.1, sat);  // black coat -> chocolate
    const d = Math.min(1.25, Math.max(0.6, L / 0.12));
    const C = [64 * d, 36 * d, 23 * d];
    o[0] = H.lerp(r * 1.02, C[0], dark); o[1] = H.lerp(g * 0.98, C[1], dark); o[2] = H.lerp(b * 0.95, C[2], dark);` },
  kkami: { url: G('6ff3ec85501e444db8d0161c0dcfaedb'), ops: [['dropThin', {}]], furSkip: 'eyes', paint: `
    const L = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
    if (/eyes/i.test(tag) || L < 0.13) { o[0] = r; o[1] = g; o[2] = b; return; }
    const d = Math.min(1.7, Math.max(0.55, L / 0.62));
    o[0] = 26 * d; o[1] = 23 * d; o[2] = 24 * d;` },
  gureum: { url: G('45f1bbf15b67488fba6bea6822d8a7c3'), ops: [['dropThin', {}], ['inflate', { amt: '(0.02 + 0.012 * H(0.6, 0.75, y)) * (1 - H(0.4, 0.5, z) * H(0.58, 0.66, y))', skip: 'Eyes' }]], furSkip: 'Eyes', paint: `
    const L = (0.3 * r + 0.59 * g + 0.11 * b) / 255, brown = H.sstep(0.12, 0.25, (r - b) / 255);
    if (/eyes/i.test(tag) || L < 0.14 || (L < 0.3 && z > 0.5 && y > 0.6)) { o[0] = r; o[1] = g; o[2] = b; return; }
    const d = brown > 0.5 ? Math.min(1.05, Math.max(0.9, L / 0.38)) : Math.min(1.05, Math.max(0.86, L / 0.88));
    o[0] = 247 * d; o[1] = 244 * d; o[2] = 236 * d;` },
  jeom: { url: G('54e67354447b41caa943c7ebd66b9732'), drop: 'Eyelashes|Whiskers|EyeMoisture', furSkip: '^(?!.*Coat)', paint: `
    if (!/Coat/i.test(tag)) { o[0] = r; o[1] = g; o[2] = b; return; }
    const L = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
    if (L < 0.09) { o[0] = r; o[1] = g; o[2] = b; return; }
    const d = Math.min(1.05, Math.max(0.86, 0.95 + (L - 0.35) * 0.4));
    const [sd, id] = H.spots(x, y, z, 15, 3.1), rad = 0.2 + 0.16 * id;
    let spot = H.sstep(rad + 0.05, rad - 0.02, sd);
    const ear = H.sstep(0.82, 0.86, y) * H.sstep(0.38, 0.45, z) * H.sstep(0.06, 0.1, Math.abs(x));
    spot = Math.max(spot, ear * 0.85);
    const W = [246 * d, 244 * d, 239 * d], K = [24, 22, 24];
    o[0] = H.lerp(W[0], K[0], spot); o[1] = H.lerp(W[1], K[1], spot); o[2] = H.lerp(W[2], K[2], spot);` },
  happy: { url: G('fa387247575344d8af81c6932ae80887'), ops: [['subdivide', {}], ['smooth', { it: 3 }]] },

  kA: { url: SHIBA, ops: CORGI_OPS.slice(0, 4) },
  kAd: { url: SHIBA, dryDock: true, ops: CORGI_OPS.slice(0, 4) },
  kB: { url: SHIBA, ops: CORGI_OPS.slice(0, 5) },
  dockdbg: { url: G('9abfce885a834399b2c3ccaed51cd474'), dryDock: true, ops: [['dropThin', {}], ['dock', { root: [0, 0.61, -0.45], r: 0.0, seed: [0, 0.92, -0.45], f: 0.1, allow: '(y > 0.66 && z < -0.24) || (z < -0.47 && y > 0.6)' }]] },
  raw_shiba: { url: SHIBA },
  raw_dachs: { url: G('046f4d21810e4bf68feabe393a6b83cf') },
  raw_retr: { url: G('6ff3ec85501e444db8d0161c0dcfaedb') },
  raw_beagle: { url: G('fa387247575344d8af81c6932ae80887') },
  raw_terrier: { url: G('54e67354447b41caa943c7ebd66b9732') },
  raw_boxer: { url: G('8a495827f4c245889ce9be6526e429cd') },
  raw_jack: { url: G('45f1bbf15b67488fba6bea6822d8a7c3') },
  bori: { url: SHIBA, ops: [['dropThin', {}], ['straighten', { z0: 0.12, z1: 0.3, y0: 0.55 }]] },
  kong: { url: SHIBA, ops: CORGI_OPS, paint: `
  const S = H.sstep, L = (0.3 * r + 0.59 * g + 0.11 * b) / 255, red = S(0.16, 0.32, (r - b) / 255);
  if (L < 0.16 || (r - g > 60 && b < 140 && z > 0.6 && y < 0.62)) { o[0] = r; o[1] = g; o[2] = b; return; }
  const lt = Math.min(1.08, Math.max(0.72, L / 0.86));
  const front = S(0.0, 0.08, z) * (1 - S(0.18, 0.24, y)), collar = S(0.3, 0.33, z) * (1 - S(0.4, 0.43, z)) * S(0.3, 0.38, y) * 0.85;
  const xc = 0.03 + (z - 0.6) * 0.45, blaze = (1 - S(0.02, 0.04, Math.abs(x - xc))) * S(0.5, 0.56, z) * S(0.66, 0.7, y) * (1 - S(0.82, 0.86, y)) * S(0.2, 0.5, ny);
  const w = Math.max(front, collar, blaze, 1 - red);
  const R = [r * 1.04, g * 0.92, b * 0.8];
  o[0] = H.lerp(R[0], 246 * lt, w); o[1] = H.lerp(R[1], 242 * lt, w); o[2] = H.lerp(R[2], 236 * lt, w);
` },
  daun: { url: SHIBA, ops: CORGI_OPS, paint: `
  const S = H.sstep, L = (0.3 * r + 0.59 * g + 0.11 * b) / 255, red = S(0.16, 0.32, (r - b) / 255);
  if (r > 150 && g < 120 && b < 140 && r - g > 60 && y < 0.62 && z > 0.6) { o[0] = r; o[1] = g; o[2] = b; return; } // tongue / mouth
  if (L < 0.16) { o[0] = r * 0.9; o[1] = g * 0.9; o[2] = b * 0.95; return; } // eyes, nose, lips, claws stay
  const dk = Math.min(1.5, Math.max(0.55, L / 0.5)), lt = Math.min(1.08, Math.max(0.72, L / 0.86));
  const BLK = [30 * dk, 28 * dk, 33 * dk], WHT = [240 * lt, 238 * lt, 233 * lt], TAN = [182 * lt, 118 * lt, 66 * lt], GRY = [205 * lt, 200 * lt, 196 * lt];
  let c = red > 0.5 ? BLK : WHT, k = red;
  const head = S(0.36, 0.44, z) * S(0.5, 0.58, y);
  if (head > 0) {
    let lightCol = BLK;                                   // most of the head is black
    if (z > 0.645) lightCol = GRY;                        // muzzle: salt & pepper grey
    if (y < 0.585 && z > 0.48) lightCol = WHT;            // chin / throat
    let cheek = 0; for (const e of [[-0.09, 0.625, 0.56], [0.15, 0.625, 0.56]]) cheek = Math.max(cheek, 1 - S(0.03, 0.06, Math.hypot(x - e[0], y - e[1], z - e[2])));
    if (lightCol === BLK) lightCol = [0, 1, 2].map(i => H.lerp(BLK[i], TAN[i], cheek));
    c = [0, 1, 2].map(i => BLK[i] * red + lightCol[i] * (1 - red));
    if (y > 0.8) c = [0, 1, 2].map(i => BLK[i] * red + [196 * lt, 160 * lt, 152 * lt][i] * (1 - red)); // inner ears pinkish
    // blaze: thin white line up the muzzle top
    const xc = 0.03 + (z - 0.6) * 0.45;
    const blaze = (1 - S(0.012, 0.028, Math.abs(x - xc))) * S(0.56, 0.6, z) * S(0.64, 0.67, y) * (1 - S(0.77, 0.8, y)) * S(0.2, 0.5, ny);
    // eyebrow pips (tan dots above the eyes)
    let pip = 0; for (const e of [[-0.048, 0.748, 0.598], [0.104, 0.748, 0.598]]) pip = Math.max(pip, 1 - S(0.018, 0.032, Math.hypot(x - e[0], y - e[1], z - e[2])));
    const base = [0, 1, 2].map(i => H.lerp(BLK[i], c[i], head));
    c = base.map((v, i) => H.lerp(H.lerp(v, TAN[i], pip), WHT[i], blaze));
    k = 0;
  }
  // collar ring, chest and front legs white
  const collar = S(0.27, 0.31, z) * (1 - S(0.4, 0.44, z)) * S(0.3, 0.38, y);
  const chest = S(0.3, 0.36, z) * (1 - S(0.56, 0.6, y));
  const front = S(0.0, 0.08, z) * (1 - S(0.2, 0.26, y));
  const hindFoot = (1 - S(0.0, 0.08, z)) * (1 - S(0.09, 0.13, y));
  const belly = S(0.2, 0.6, -ny) * (1 - S(0.3, 0.36, y));
  const w = Math.max(collar, chest, front, hindFoot, belly);
  if (head < 1) { const bodyCol = red > 0.5 ? BLK : WHT; const cb = [0, 1, 2].map(i => H.lerp(bodyCol[i], WHT[i], w)); c = head > 0 ? c.map((v, i) => H.lerp(cb[i], v, head)) : cb; }
  o[0] = c[0]; o[1] = c[1]; o[2] = c[2];
` },
};
