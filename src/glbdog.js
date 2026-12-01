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
  const solid = new THREE.SkinnedMesh(geo, mat); solid.add(root); solid.updateMatrixWorld(true); solid.bind(skeleton);
  solid.castShadow = solid.receiveShadow = true; solid.frustumCulled = false;
  const gf = c.gfur || { len: 0.022, den: 95 };
  const furM = furSkinned(geo, { len: gf.len, den: gf.den, layers: opt.furLayers || 10, fade: 24, map: src.map });
  furM.bind(skeleton, solid.bindMatrix);
  const group = new THREE.Group(); group.rotation.order = 'YXZ'; group.add(solid, furM); group.scale.setScalar(1.5);
  const pl = (b, tip) => { const bp = b.userData.pos; return new THREE.Vector3(tip[0] - bp[0], tip[1] - bp[1], tip[2] - bp[2]); };
  return {
    c, A, root: group, solid, fur: furM, bones, legs, ears: earB, earInfo: ears, tail: [t1, t2], glb: true,
    paws: [...FR.map((f, i) => ({ b: legs.wr[i], p: pl(legs.wr[i], f.P) })), ...HD.map((f, i) => ({ b: legs.ho[i], p: pl(legs.ho[i], f.P) }))],
    st: { phase: Math.random(), mov: 0, gal: 0, dr: 0, air: 0, cel: 0, rdy: 0, ear: ears.map(() => ({ a: 0, v: 0 })), lean: 0, lastY: 0, contact: [0, 0, 0, 0] },
  };
}
