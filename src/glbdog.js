// Auto-rig a generated (static, textured) dog mesh onto the same 23-bone skeleton the procedural dogs use,
// so animateRunner drives it unchanged. Landmarks (legs, body, head, ears, tail) are found by analysing the mesh.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { furSkinned, skinWeights } from './runner.js';
import { clamp } from './util.js';

export async function loadGLB(url, texUrl) {
  const [gltf, tex] = await Promise.all([new GLTFLoader().loadAsync(url), texUrl ? new THREE.TextureLoader().loadAsync(texUrl) : null]);
  if (tex) { tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; }
  let mesh = null; gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o; });
  if (!mesh) throw new Error('no mesh');
  const g0 = mesh.geometry, g = new THREE.BufferGeometry();
  for (const k in g0.attributes) { const a = g0.attributes[k]; const flat = a.isInterleavedBufferAttribute ? a.clone() : a; const arr = new Float32Array(flat.count * flat.itemSize); for (let i = 0; i < flat.count; i++) for (let c = 0; c < flat.itemSize; c++) arr[i * flat.itemSize + c] = flat.getComponent ? flat.getComponent(i, c) : flat.array[i * flat.itemSize + c]; g.setAttribute(k, new THREE.BufferAttribute(arr, flat.itemSize)); }
  g.setIndex(g0.index ? new THREE.BufferAttribute(new Uint32Array(g0.index.array), 1) : null); g.applyMatrix4(mesh.matrixWorld);
  return { geo: g, map: tex || mesh.material.map || null, nmap: mesh.material.normalMap || null };
}

const HEIGHT0 = 2.37; // default head-top height in rig units, matches the procedural Nar
function* run(gen) { let r; while (!(r = gen.next()).done) yield; return r.value; }

export function* buildRunnerFromGLB(c, src, opt = {}) {
  const geo = src.geo.clone(), P = geo.attributes.position, n = P.count, baked = !!geo.attributes._fur, HEIGHT = c.glbH || HEIGHT0;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  { const N = geo.attributes.normal; for (let i = 0; i < N.count; i++) if (!(Math.abs(N.getX(i)) + Math.abs(N.getY(i)) + Math.abs(N.getZ(i)) > 1e-6)) N.setXYZ(i, 0, 1, 0); } // degenerate faces would give NaN shading
  // --- normalise: feet on y=0, head towards +z, fixed height ---
  geo.computeBoundingBox(); let bb = geo.boundingBox;
  geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  geo.computeBoundingBox(); bb = geo.boundingBox;
  const H0 = bb.max.y;
  // head = the highest 8% of vertices; its horizontal offset gives the facing direction
  const ys = []; for (let i = 0; i < n; i++) ys.push(P.getY(i)); ys.sort((a, b) => a - b);
  const yTopCut = ys[Math.floor(n * 0.92)];
  let hx = 0, hz = 0, hc = 0; for (let i = 0; i < n; i++) if (P.getY(i) > yTopCut) { hx += P.getX(i); hz += P.getZ(i); hc++; }
  if (!baked) geo.rotateY(-Math.atan2(hx / hc, hz / hc)); // baked assets already face +z
  const s = HEIGHT / H0; geo.scale(s, s, s);
  geo.computeBoundingBox(); bb = geo.boundingBox; const Ht = bb.max.y, Lz = bb.max.z - bb.min.z;
  yield;

  // --- legs: k-means on the low vertices ---
  const low = []; for (let i = 0; i < n; i += 2) if (P.getY(i) < Ht * 0.16) low.push([P.getX(i), P.getZ(i)]);
  let lx0 = 1e9, lx1 = -1e9, lz0 = 1e9, lz1 = -1e9; for (const [x, z] of low) { lx0 = Math.min(lx0, x); lx1 = Math.max(lx1, x); lz0 = Math.min(lz0, z); lz1 = Math.max(lz1, z); }
  const C = [[lx0 * 0.6, lz1 * 0.6 + lz0 * 0.4 > 0 ? lz1 * 0.7 : lz1], [lx1 * 0.6, lz1 * 0.7], [lx0 * 0.6, lz0 * 0.7], [lx1 * 0.6, lz0 * 0.7]]; // FL(-x) FR(+x) HL HR
  C[0][1] = C[1][1] = lz1 * 0.7 + lz0 * 0.3; C[2][1] = C[3][1] = lz0 * 0.7 + lz1 * 0.3;
  for (let it = 0; it < 12; it++) {
    const acc = C.map(() => [0, 0, 0]);
    for (const [x, z] of low) { let bi = 0, bd = 1e9; C.forEach((cc, k) => { const d = (x - cc[0]) ** 2 + (z - cc[1]) ** 2; if (d < bd) { bd = d; bi = k; } }); acc[bi][0] += x; acc[bi][1] += z; acc[bi][2]++; }
    acc.forEach((a, k) => { if (a[2]) { C[k][0] = a[0] / a[2]; C[k][1] = a[1] / a[2]; } });
  }
  // make sure 0/2 are -x and 0/1 are front
  C.sort((a, b) => b[1] - a[1]); const front = C.slice(0, 2).sort((a, b) => a[0] - b[0]), hind = C.slice(2).sort((a, b) => a[0] - b[0]);
  const zf = (front[0][1] + front[1][1]) / 2, zh = (hind[0][1] + hind[1][1]) / 2, bodyL = zf - zh;
  yield;

  // --- body band between the legs: belly and back heights ---
  let yBot = 1e9, yTop = -1e9, wMax = 0;
  for (let i = 0; i < n; i += 2) { const z = P.getZ(i); if (Math.abs(z - (zf + zh) / 2) < bodyL * 0.15) { const y = P.getY(i); if (Math.abs(P.getX(i)) < 0.12 * HEIGHT) { if (y > Ht * 0.08) yBot = Math.min(yBot, y); yTop = Math.max(yTop, y); } wMax = Math.max(wMax, Math.abs(P.getX(i))); } }
  if (yBot > 1e8) yBot = Ht * 0.3;
  const Yb = (yBot + yTop) / 2, bodyR = Math.max((yTop - yBot) / 2, 0.2), legLen = yBot;
  // --- head: vertices in front of the shoulders and above the back line ---
  let h0 = [1e9, 1e9, 1e9], h1 = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++) { const y = P.getY(i), z = P.getZ(i); if (z > zf - bodyL * 0.05 && y > Yb + bodyR * 0.35) { const x = P.getX(i); h0 = [Math.min(h0[0], x), Math.min(h0[1], y), Math.min(h0[2], z)]; h1 = [Math.max(h1[0], x), Math.max(h1[1], y), Math.max(h1[2], z)]; } }
  const headC = [0, (h0[1] + h1[1]) / 2 + (h1[1] - h0[1]) * 0.08, (h0[2] + h1[2]) / 2 - (h1[2] - h0[2]) * 0.1], headR = Math.max((h1[1] - h0[1]) / 2, 0.3);
  const snout = [0, headC[1] - headR * 0.25, bb.max.z];
  // --- tail: what sticks out behind the hind legs above the hips ---
  let tc = [0, 0, 0], tn = 0, tEnd = null, far = 0;
  for (let i = 0; i < n; i++) { const z = P.getZ(i), y = P.getY(i); if (z < zh - bodyL * 0.12 && y > Yb) { tc[0] += P.getX(i); tc[1] += y; tc[2] += z; tn++; const d = (zh - z) + (y - Yb); if (d > far) { far = d; tEnd = [P.getX(i), y, z]; } } }
  if (tn) tc = tc.map(v => v / tn); else tc = [0, Yb + bodyR, zh - bodyL * 0.3];
  if (!tEnd) tEnd = [0, tc[1] + 0.2, tc[2] - 0.2];
  // --- ears: outermost head vertices in the upper half ---
  const ears = [-1, 1].map(sd => { let best = null, bx = 0, sum = [0, 0, 0], cnt = 0; for (let i = 0; i < n; i++) { const x = P.getX(i) * sd, y = P.getY(i), z = P.getZ(i); if (z > zf && y > headC[1] && x > (h1[0] - h0[0]) * 0.28) { sum[0] += P.getX(i); sum[1] += y; sum[2] += z; cnt++; if (x > bx) { bx = x; best = [P.getX(i), y, z]; } } }
    const base = cnt ? [sum[0] / cnt * 0.75, sum[1] / cnt, sum[2] / cnt] : [sd * headR * 0.6, headC[1] + headR * 0.6, headC[2]];
    const kind = c.earKind || 'fold';
    return { s: sd, base, tip: best || [sd * headR, headC[1], headC[2]], r: headR * (kind === 'prick' ? 0.34 : 0.3), sign: kind === 'prick' ? -1 : 1, kind }; });
  // per-dog ear size: stretch the ear vertices away from the ear base
  if (c.earS && c.earS !== 1) for (const e of ears) {
    const bx = e.base[0], by = e.base[1], bz = e.base[2], dx = e.tip[0] - bx, dy = e.tip[1] - by, dz = e.tip[2] - bz, L2 = dx * dx + dy * dy + dz * dz || 1;
    for (let i = 0; i < n; i++) { const x = P.getX(i) - bx, y = P.getY(i) - by, z = P.getZ(i) - bz; if (x * e.s < -0.02) continue; const t = (x * dx + y * dy + z * dz) / L2; if (t < 0.05 || t > 1.25) continue; const px = x - dx * t, py = y - dy * t, pz = z - dz * t; if (px * px + py * py + pz * pz > (e.r * 1.7) ** 2) continue;
      const k = 1 + (c.earS - 1) * clamp(t * 1.6, 0, 1); P.setXYZ(i, bx + x * k, by + y * k, bz + z * k); }
    e.tip = [bx + dx * c.earS, by + dy * c.earS, bz + dz * c.earS];
  }
  yield;

  // --- skeleton (same names as the procedural rig) ---
  const A = { L: legLen, hs: 1 };
  const mid = [0, Yb, (zf + zh) / 2], neck = [0, Yb + bodyR * 0.6, zf + bodyR * 0.15], headBase = [0, headC[1] - headR * 0.55, headC[2] - headR * 0.35];
  const bones = {}, list = [];
  const mk = (name, pos, parent) => { const b = new THREE.Bone(); b.name = name; b.userData.pos = pos; if (parent) { const pp = parent.userData.pos; b.position.set(pos[0] - pp[0], pos[1] - pp[1], pos[2] - pp[2]); parent.add(b); } else b.position.fromArray(pos); bones[name] = b; b.userData.i = list.length; list.push(b); return b; };
  const root = mk('root', [0, 0, 0]), spine = mk('spine', mid, root), chest = mk('chest', mid, spine), hips = mk('hips', mid, spine);
  const nk = mk('neck', neck, chest), hd = mk('head', headBase, nk);
  const earB = ears.map((e, i) => mk('ear' + i, e.base, hd));
  const legs = { sh: [], el: [], wr: [], th: [], kn: [], ho: [] }, FR = [], HD = [];
  front.forEach(([x, z], i) => { const S = [x, Yb - bodyR * 0.1, z], E = [x, legLen * 0.55, z + 0.02], Wr = [x, legLen * 0.15, z + 0.03], Pw = [x, 0.06, z + 0.08]; FR.push({ S, E, W: Wr, P: Pw, tip: [x, 0.04, z + 0.2] }); const a = mk('sh' + i, S, chest), b = mk('el' + i, E, a), w = mk('wr' + i, Wr, b); legs.sh.push(a); legs.el.push(b); legs.wr.push(w); });
  hind.forEach(([x, z], i) => { const S = [x, Yb - bodyR * 0.05, z], E = [x, legLen * 0.55, z + 0.08], Wr = [x, legLen * 0.22, z - 0.06], Pw = [x, 0.06, z + 0.02]; HD.push({ S, E, W: Wr, P: Pw, tip: [x, 0.04, z + 0.14] }); const a = mk('th' + i, S, hips), b = mk('kn' + i, E, a), w = mk('ho' + i, Wr, b); legs.th.push(a); legs.kn.push(b); legs.ho.push(w); });
  const t0 = [0, Yb + bodyR * 0.5, zh - bodyL * 0.08], t1 = mk('t1', t0, hips), t2 = mk('t2', tc, t1);
  const legR = Math.max(0.07, Math.min(0.16, Math.abs(front[1][0] - front[0][0]) * 0.22));
  const segs = []; const seg = (b, a, e, r) => segs.push({ bone: b.userData.i, a, b: e, r });
  seg(hips, mid, [0, Yb, zh - bodyL * 0.25], bodyR * 1.05); seg(chest, mid, [0, Yb + bodyR * 0.2, zf + bodyR * 0.1], bodyR * 1.05);
  seg(nk, neck, headBase, bodyR * 0.75); seg(hd, headBase, snout, headR * 1.05);
  ears.forEach((e, i) => seg(earB[i], e.base, e.tip, e.r));
  FR.forEach((f, i) => { seg(legs.sh[i], [f.S[0], f.S[1] + bodyR * 0.2, f.S[2]], f.E, legR * 1.3); seg(legs.el[i], f.E, f.W, legR); seg(legs.wr[i], f.W, f.tip, legR); });
  HD.forEach((f, i) => { seg(legs.th[i], f.S, f.E, legR * 1.6); seg(legs.kn[i], f.E, f.W, legR); seg(legs.ho[i], f.W, f.tip, legR); });
  if (!c.noTail) { seg(t1, t0, tc, 0.12); seg(t2, tc, tEnd, 0.12); }
  yield* skinWeights(geo, segs);
  // colour (white so the texture shows through) and fur length, shorter on the face
  const col = new Float32Array(n * 3).fill(1), fur = new Float32Array(n);
  for (let i = 0; i < n; i++) { const z = P.getZ(i), y = P.getY(i); const face = clamp((z - (headC[2] + headR * 0.1)) / (headR * 0.5), 0, 1) * (y > headC[1] - headR ? 1 : 0); fur[i] = (1 - face * 0.8) * (baked ? geo.attributes._fur.getX(i) : 1); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('fur', new THREE.BufferAttribute(fur, 1));
  geo.computeBoundingSphere();

  const skeleton = new THREE.Skeleton(list);
  const mat = new THREE.MeshPhysicalMaterial({ map: src.map, roughness: 0.86, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(c.sheen).multiplyScalar(0.5), envMapIntensity: 0.6 });
  if (src.nmap) { mat.normalMap = src.nmap; mat.normalScale = new THREE.Vector2(0.8, 0.8); }
  if (c.texMul) mat.color.setScalar(c.texMul);
  const solid = new THREE.SkinnedMesh(geo, mat); solid.add(root); solid.updateMatrixWorld(true); solid.bind(skeleton);
  solid.castShadow = solid.receiveShadow = true; solid.frustumCulled = false;
  const gf = c.gfur || { len: 0.022, den: 95 };
  const furM = furSkinned(geo, { len: gf.len, den: gf.den, layers: opt.furLayers || 10, fade: 24, map: src.map });
  furM.bind(skeleton, solid.bindMatrix);
  const group = new THREE.Group(); group.rotation.order = 'YXZ'; group.add(solid, furM); group.scale.setScalar(1.5);
  dressDog(c, { P, n, headC, headR, neck, headBase, hd, nk, t1, t0, Yb, bodyR, HEIGHT });
  const pl = (b, tip) => { const bp = b.userData.pos; return new THREE.Vector3(tip[0] - bp[0], tip[1] - bp[1], tip[2] - bp[2]); };
  return {
    dbg: { headC, headR }, c, A, root: group, solid, fur: furM, bones, legs, ears: earB, earInfo: ears, tail: [t1, t2], glb: true,
    paws: [...FR.map((f, i) => ({ b: legs.wr[i], p: pl(legs.wr[i], f.P) })), ...HD.map((f, i) => ({ b: legs.ho[i], p: pl(legs.ho[i], f.P) }))],
    st: { phase: Math.random(), mov: 0, gal: 0, dr: 0, air: 0, cel: 0, rdy: 0, ear: ears.map(() => ({ a: 0, v: 0 })), lean: 0, lastY: 0, contact: [0, 0, 0, 0] },
  };
}

// ---------- per-dog dressing: glossy eyes, collar + bandana, an optional fluffy tail ----------
const eyeTexCache = {};
function eyeTex(iris) {
  if (eyeTexCache[iris]) return eyeTexCache[iris];
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g = cv.getContext('2d');
  g.fillStyle = '#0d0907'; g.fillRect(0, 0, 256, 128);
  const cx = 64, cy = 64; // u = 0.25 faces +z
  const rg = g.createRadialGradient(cx, cy, 4, cx, cy, 34); rg.addColorStop(0, '#000'); rg.addColorStop(0.42, '#000'); rg.addColorStop(0.5, iris); rg.addColorStop(0.85, iris); rg.addColorStop(1, '#0d0907');
  g.fillStyle = rg; g.beginPath(); g.arc(cx, cy, 34, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.ellipse(cx - 11, cy - 12, 8, 7, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(cx + 10, cy + 11, 3.5, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return (eyeTexCache[iris] = t);
}
function bandanaTex(col) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128; const g = cv.getContext('2d');
  g.fillStyle = col; g.fillRect(0, 0, 128, 128); g.fillStyle = 'rgba(255,255,255,.85)';
  for (let y = 8; y < 128; y += 22) for (let x = (y / 22 % 2) * 11 + 6; x < 128; x += 22) { g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const rel = (bone, p) => new THREE.Vector3(p[0] - bone.userData.pos[0], p[1] - bone.userData.pos[1], p[2] - bone.userData.pos[2]);
function dressDog(c, L) {
  const { P, n, headC, headR, neck, headBase, hd, nk, t1, t0, HEIGHT } = L, u = HEIGHT / 2.4;
  // --- eyes: placed on the face surface where the painted eyes are ---
  const E = c.eye;
  if (E) {
    const r = headR * (E.r || 0.1), mat = new THREE.MeshPhysicalMaterial({ map: eyeTex(E.iris || '#4a2c16'), roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.08, envMapIntensity: 0.3 });
    const geo = new THREE.SphereGeometry(1, 20, 14);
    for (const sd of [-1, 1]) {
      const ex = sd * headR * E.x, ey = headC[1] + headR * E.y;
      let zs = -1e9; for (let i = 0; i < n; i++) { const x = P.getX(i), y = P.getY(i); if (Math.abs(x - ex) < r * 0.9 && Math.abs(y - ey) < r * 0.9 && P.getZ(i) > headC[2] - headR) zs = Math.max(zs, P.getZ(i)); }
      if (zs < -1e8) zs = headC[2] + headR * 0.8;
      const m = new THREE.Mesh(geo, mat); m.scale.set(r, r * (E.sq || 1), r * 0.8);
      m.position.copy(rel(hd, [ex, ey, zs - r * (E.depth ?? 0.5) + (E.dz || 0) * headR]));
      m.rotation.y = sd * (E.yaw ?? 0.2); m.castShadow = false; hd.add(m);
    }
  }
  // --- collar and bandana around the neck ---
  if (c.collar === true) {
    // the neck is the thinnest slice between the shoulders and the back of the skull (ears excluded)
    const yCap = headC[1] + headR * 0.15, za = neck[2] - L.bodyR * 0.6, zb = headC[2] - headR * 0.2, NS = 14, sl = [];
    for (let k = 0; k <= NS; k++) sl.push({ z: za + (zb - za) * k / NS, x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, c: 0 });
    for (let i = 0; i < n; i++) { const y = P.getY(i); if (y > yCap || y < L.Yb - L.bodyR) continue; const z = P.getZ(i), k = Math.round((z - za) / (zb - za) * NS); if (k < 0 || k > NS || Math.abs(sl[k].z - z) > 0.04 * u) continue; const q = sl[k], x = P.getX(i); q.x0 = Math.min(q.x0, x); q.x1 = Math.max(q.x1, x); q.y0 = Math.min(q.y0, y); q.y1 = Math.max(q.y1, y); q.c++; }
    let best = null; for (const q of sl) if (q.c > 8) { const a = (q.x1 - q.x0) * (q.y1 - q.y0); if (!best || a < best.a) best = { ...q, a }; }
    const zN = best ? best.z + (c.collarDz || 0) * headR : neck[2]; let { x0, x1, y0, y1 } = best || { x0: -0.3, x1: 0.3, y0: neck[1] - 0.3, y1: neck[1] + 0.3 };
    if (x1 > x0) {
      const cy = (y0 + y1) / 2, rx = (x1 - x0) / 2 * 1.04, ry = (y1 - y0) / 2 * 1.04, col = new THREE.Color(c.scarf || '#e94560');
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.075 * u / Math.max(rx, ry), 8, 32), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 }));
      ring.scale.set(rx, ry, Math.max(rx, ry)); ring.position.copy(rel(nk, [0, cy, zN])); nk.add(ring);
      const tag = new THREE.Mesh(new THREE.CylinderGeometry(0.075 * u, 0.075 * u, 0.02 * u, 12).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ffd23f', metalness: 0.9, roughness: 0.25 }));
      tag.position.copy(rel(nk, [0, y0 - 0.06 * u, zN + 0.03 * u])); nk.add(tag);
      if (c.bandana !== false) {
        const w = rx * 1.7, h = ry * 1.15, sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.quadraticCurveTo(0, -0.08 * u, w / 2, 0); sh.quadraticCurveTo(w * 0.12, -h * 0.6, 0, -h); sh.quadraticCurveTo(-w * 0.12, -h * 0.6, -w / 2, 0);
        const bg = new THREE.ShapeGeometry(sh, 8); { const uv = bg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.6 / u, uv.getY(i) * 1.6 / u); }
        const bm = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ map: bandanaTex(c.scarf || '#e94560'), roughness: 0.85, side: THREE.DoubleSide }));
        bm.position.copy(rel(nk, [0, cy - ry * 0.35, zN + rx * 0.55])); bm.rotation.x = -0.55; bm.castShadow = true; nk.add(bm);
      }
    }
  }
  // --- fluffy tail (for coats whose scan has none, when the dog should have one) ---
  if (c.fluffTail) {
    const parts = [], cols = [], base = new THREE.Color(c.fluffTail.col || c.fur), tip = new THREE.Color(c.fluffTail.tip || '#fff8ee');
    for (let k = 0; k < 9; k++) { const a = k / 8, ang = a * 2.3, R = 0.42 * u, sg = new THREE.SphereGeometry((0.15 + 0.1 * Math.sin(a * Math.PI)) * u, 10, 8); sg.translate(0, Math.sin(ang) * R + 0.05 * u, -(1 - Math.cos(ang)) * R * 0.25 - a * 0.28 * u + (a > 0.6 ? (a - 0.6) * 0.5 * u : 0));
      const cc = base.clone().lerp(tip, clamp((a - 0.55) * 2.4, 0, 1)), arr = new Float32Array(sg.attributes.position.count * 3); for (let v = 0; v < arr.length; v += 3) { arr[v] = cc.r; arr[v + 1] = cc.g; arr[v + 2] = cc.b; } sg.setAttribute('color', new THREE.BufferAttribute(arr, 3)); parts.push(sg); }
    const tm = new THREE.Mesh(mergeG(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })); tm.castShadow = true;
    tm.position.copy(rel(t1, [0, t0[1] - 0.02 * u, t0[2] + 0.05 * u])); tm.rotation.x = -0.35; t1.add(tm);
  }
}
function mergeG(list) {
  let nv = 0; for (const g of list) nv += g.attributes.position.count;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = []; let o = 0;
  for (const g of list) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3); for (const i of g.index.array) idx.push(i + o); o += g.attributes.position.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
