// Living track: things dogs love (sprinklers, a hydrant, leaf piles), things that distract them (a duck family crossing,
// a giant rolling ball), and moving scenery (hot-air balloons, birds, a windmill, butterflies).
import * as THREE from 'three';
import * as T from './track.js';
import { canvas, tex, clamp, lerp, TAU, rng } from './util.js';
import { M } from './mats.js';

const { N, CX, CY, CZ, RX, RZ, TX, TZ, SEG, wi } = T;
const along = (a, b) => wi(b - a + N / 2) - N / 2;

export function buildFun(scene, W) {
  const F = { water: [], leaves: [], ducks: null, balls: [], obstacles: [] };
  const rand = rng(7);
  const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
  const shadow = o => { o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };
  const place = (o, i, lat, dy = 0, face = 0) => { const [x, y, z] = T.at(i, lat, dy); o.position.set(x, y, z); o.rotation.y = T.heading(i) + face; scene.add(shadow(o)); return o; };

  // ---------- water droplets (one particle pool for all sprinklers) ----------
  const DM = 2200, dg = new THREE.BufferGeometry(), dpos = new Float32Array(DM * 3), dalpha = new Float32Array(DM);
  dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3)); dg.setAttribute('alpha', new THREE.BufferAttribute(dalpha, 1));
  const dropTex = tex(canvas(32, 32, g => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.5, 'rgba(210,240,255,.7)'); r.addColorStop(1, 'rgba(200,230,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); }));
  const dmat = new THREE.ShaderMaterial({
    uniforms: { map: { value: dropTex }, size: { value: 15 } }, transparent: true, depthWrite: false,
    vertexShader: 'attribute float alpha; varying float vA; uniform float size; void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * (12.0 / -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D map; varying float vA; void main(){ vec4 c = texture2D(map, gl_PointCoord); gl_FragColor = vec4(mix(vec3(0.6, 0.82, 1.0), vec3(1.0), c.r * 0.5), c.a * vA * 0.6); }',
  });
  const drops = new THREE.Points(dg, dmat); drops.frustumCulled = false; scene.add(drops);
  const D = Array.from({ length: DM }, () => ({ life: 0 })); let dh = 0;
  let dAlive = 0, dIdle = false;
  const drop = (x, y, z, vx, vy, vz, life) => { const q = D[dh]; dh = (dh + 1) % DM; Object.assign(q, { x, y, z, vx, vy, vz, life, max: life }); dAlive = Math.max(dAlive, life); };

  // ---------- lawn sprinklers (park) and an open fire hydrant (town) ----------
  const brass = std('#c99a3a', { metalness: 0.8, roughness: 0.3 }), green = std('#2f8f4e'), red = std('#d23b2f', { roughness: 0.45 });
  for (const [i, kind] of [[468, 'sprinkler'], [560, 'sprinkler'], [1236, 'hydrant']]) {
    const sd = kind === 'hydrant' ? 1 : -1, lat = sd * (T.ROAD + 2.4), g = new THREE.Group();
    if (kind === 'sprinkler') {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.3, 0.6), green); base.position.y = 0.15; g.add(base);
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.4, 10).rotateZ(Math.PI / 2), brass); tube.position.y = 0.55; g.add(tube);
      const hose = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.1, 6, 24, Math.PI * 1.3), std('#3aa655')); hose.rotation.x = Math.PI / 2; hose.position.set(0, 0.1, -1.4); g.add(hose);
      tube.userData.dyn = true; F.water.push({ i, lat, sd, kind, g, tube, cd: new Map(), on: true, band: i });
    } else {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 1.6, 16), red); body.position.y = 0.8; g.add(body);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.47, 16, 8, 0, TAU, 0, Math.PI / 2), red); cap.position.y = 1.6; g.add(cap);
      for (const s of [-1, 1]) { const n = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.5, 10).rotateZ(Math.PI / 2), brass); n.position.set(s * 0.55, 1.1, 0); g.add(n); }
      const puddle = new THREE.Mesh(new THREE.CircleGeometry(5, 24).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: '#7fa9c4', roughness: 0.05, transparent: true, opacity: 0.45, clearcoat: 1 })); puddle.position.set(-sd * 0, 0.08, 0); g.add(puddle);
      F.water.push({ i, lat, sd, kind, g, cd: new Map(), on: true, band: i });
    }
    place(g, i, lat, 0, kind === 'hydrant' ? Math.PI / 2 : -Math.PI / 2);
  }

  // ---------- leaf piles (park, lake) ----------
  const leafCols = ['#d9822b', '#c4521f', '#e8b03a', '#9c3d1c', '#b9762a'];
  const leafG = new THREE.PlaneGeometry(0.62, 0.44); leafG.rotateX(-Math.PI / 2);
  const pileMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  for (const [i, lat] of [[300, 6], [520, -6.5], [610, 4], [1960, -5], [2060, 6], [2240, -6]]) {
    const parts = [], c = new THREE.Color();
    for (let k = 0; k < 260; k++) { const a = rand() * TAU, r = Math.sqrt(rand()) * 2.8, h = Math.pow(1 - r / 2.8, 0.7) * 1.6 * (0.4 + rand() * 0.6); const lg = leafG.clone(); lg.rotateY(rand() * TAU); lg.rotateX((rand() - 0.5) * 1.2); lg.translate(Math.cos(a) * r, h + 0.05, Math.sin(a) * r); c.set(leafCols[k % 5]).multiplyScalar(0.8 + rand() * 0.4); const col = new Float32Array(lg.attributes.position.count * 3); for (let v = 0; v < col.length; v += 3) { col[v] = c.r; col[v + 1] = c.g; col[v + 2] = c.b; } lg.setAttribute('color', new THREE.BufferAttribute(col, 3)); parts.push(lg); }
    const geo = mergeAll(parts), m = new THREE.Mesh(geo, pileMat); m.userData.dyn = true; const [x, y, z] = T.at(i, lat); m.position.set(x, y, z); m.receiveShadow = true; scene.add(m);
    F.leaves.push({ i, lat, x, y, z, m, t: 0 });
  }
  // flying leaves when a pile is scattered
  const LM = 260, lInst = new THREE.InstancedMesh(leafG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: THREE.DoubleSide }), LM);
  lInst.frustumCulled = false; lInst.count = LM; scene.add(lInst);
  const LP = Array.from({ length: LM }, (_, k) => ({ life: 0, col: new THREE.Color(leafCols[k % 5]) })); let lh = 0;
  LP.forEach((p, k) => lInst.setColorAt(k, p.col)); let lAlive = 0, lIdle = false;

  // ---------- duck family crossing (lake) ----------
  {
    const i = 2150, white = std('#f4f1ea', { roughness: 0.8 }), yellow = std('#f2c94c', { roughness: 0.8 }), orange = std('#f08a24', { roughness: 0.5 });
    const duck = (s, mom) => {
      const g = new THREE.Group(), b = mom ? white : yellow;
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 12).scale(0.85, 0.75, 1.2), b); body.position.y = 0.6; g.add(body);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.5, 8).rotateX(-Math.PI / 2 - 0.6), b); tail.position.set(0, 0.85, -0.7); g.add(tail);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), b); head.position.set(0, 1.25, 0.55); g.add(head);
      const beak = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8).scale(1, 0.45, 1.5), orange); beak.position.set(0, 1.18, 0.9); g.add(beak);
      for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), M.pupil); e.position.set(sx * 0.2, 1.33, 0.8); g.add(e); const w = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8).scale(0.3, 0.6, 1), b); w.position.set(sx * 0.48, 0.7, -0.05); g.add(w); g.userData['w' + (sx > 0 ? 'r' : 'l')] = w; const f = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.3), orange); f.position.set(sx * 0.22, 0.03, 0.15); g.add(f); }
      g.scale.setScalar(s); return shadow(g);
    };
    const fam = [duck(2.1, true), duck(1.2), duck(1.15), duck(1.1)];
    fam.forEach(d => { d.userData.dyn = true; scene.add(d); });
    // a warning sign before the crossing
    const sgn = new THREE.Group(), st = tex(canvas(256, 256, g => { g.translate(128, 128); g.rotate(Math.PI / 4); g.fillStyle = '#ffd23f'; g.strokeStyle = '#241b2f'; g.lineWidth = 12; g.fillRect(-80, -80, 160, 160); g.strokeRect(-80, -80, 160, 160); g.rotate(-Math.PI / 4); g.font = '84px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🦆', 0, 4); }));
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshStandardMaterial({ map: st, transparent: true, side: THREE.DoubleSide })); plate.position.y = 4; sgn.add(plate);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 4, 6), M.darkMetal); pole.position.y = 2; sgn.add(pole);
    place(sgn, wi(i - 60), T.ROAD + 3, 0, Math.PI);
    // zebra crossing
    const zc = tex(canvas(256, 64, g => { g.clearRect(0, 0, 256, 64); g.fillStyle = 'rgba(255,255,255,.92)'; for (let x = 8; x < 256; x += 32) g.fillRect(x, 0, 18, 64); }));
    const zm = new THREE.Mesh(new THREE.PlaneGeometry(2 * T.ROAD, 3.4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: zc, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })); place(zm, i, 0, 0.09);
    F.ducks = { i, fam, x: -(T.ROAD + 5), dir: 1, wait: 2, hop: [0, 0, 0, 0] };
  }

  // ---------- giant rolling balls (bedroom) ----------
  {
    const yarn = tex(canvas(256, 256, g => { g.fillStyle = '#e5577a'; g.fillRect(0, 0, 256, 256); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3; for (let k = 0; k < 70; k++) { g.beginPath(); const y0 = rand() * 256; g.moveTo(0, y0); g.bezierCurveTo(80, y0 + (rand() - 0.5) * 120, 170, y0 + (rand() - 0.5) * 120, 256, y0 + (rand() - 0.5) * 60); g.stroke(); } g.strokeStyle = 'rgba(120,20,50,.3)'; for (let k = 0; k < 40; k++) { g.beginPath(); const x0 = rand() * 256; g.moveTo(x0, 0); g.bezierCurveTo(x0 + (rand() - 0.5) * 100, 90, x0 + (rand() - 0.5) * 100, 170, x0, 256); g.stroke(); } }));
    const ballTex = tex(canvas(256, 128, (g, w, h) => { g.fillStyle = '#d4ec3a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fbfbf0'; g.lineWidth = 9; g.beginPath(); for (let x = 0; x <= w; x += 4) g.lineTo(x, h / 2 + Math.sin(x / w * TAU * 2) * h * 0.28); g.stroke(); }));
    for (const [i, kind, ph] of [[1690, 'yarn', 0], [1795, 'ball', 2.2]]) {
      const r = kind === 'yarn' ? 2.3 : 2.0;
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 22), new THREE.MeshPhysicalMaterial({ map: kind === 'yarn' ? yarn : ballTex, roughness: 1, sheen: 1, sheenColor: new THREE.Color(kind === 'yarn' ? '#ffb3c7' : '#f4ffb0') }));
      m.userData.dyn = true; scene.add(shadow(m));
      if (kind === 'yarn') { const tail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0, 0], [1, -0.4, 2], [-0.6, -1.0, 4], [0.5, -2.2, 6]].map(p => new THREE.Vector3(...p))), 30, 0.08, 6), std('#e5577a', { roughness: 1 })); m.add(tail); }
      F.balls.push({ i, r, m, ph, lat: 0, roll: 0, kind });
    }
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s1 = new THREE.Vector3(1, 1, 1), sv = new THREE.Vector3();

  // ---------- label sprite helper ----------
  const signTex = (txt, bg, fg = '#241b2f') => tex(canvas(512, 160, g => { g.fillStyle = bg; g.strokeStyle = '#241b2f'; g.lineWidth = 12; g.beginPath(); g.roundRect(8, 8, 496, 144, 36); g.fill(); g.stroke(); g.fillStyle = fg; g.font = '78px "Black Han Sans", Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 256, 86); }));
  const signBoard = (txt, bg, w = 5.2) => { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.3125), new THREE.MeshStandardMaterial({ map: signTex(txt, bg), side: THREE.DoubleSide, roughness: 0.7 })); b.position.y = 3.6; g.add(b); for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.6, 6), M.darkMetal); p.position.set(sx * w * 0.42, 1.8, -0.05); g.add(p); } return g; };

  // ---------- dig spots: run through the loose dirt to dig up an item (or a bone) ----------
  F.digs = [];
  {
    const dirt = std('#8a5a33', { roughness: 1 }), dark = std('#5e3a1e', { roughness: 1 }), pebble = std('#b9ab95', { roughness: 0.9 });
    const moundG = new THREE.SphereGeometry(2.4, 18, 10, 0, TAU, 0, Math.PI / 2); { const p = moundG.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), n = 1 + 0.12 * Math.sin(x * 3.1 + z * 1.7) + 0.08 * Math.sin(z * 4.3); p.setX(i, x * n); p.setZ(i, z * n); p.setY(i, p.getY(i) * 0.42); } moundG.computeVertexNormals(); }
    for (const [i, lat] of [[455, 8], [870, -8], [1395, 8], [1830, -8.5], [2275, 8]]) { // halfway between item-box rows (190, 720, 1130, 1660, 2010)
      const g = new THREE.Group(), m = new THREE.Mesh(moundG, dirt); g.add(m);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(1.1, 16).rotateX(-Math.PI / 2), dark); hole.position.set(0.3, 1.02, 0.1); g.add(hole);
      for (let k = 0; k < 7; k++) { const pb = new THREE.Mesh(new THREE.SphereGeometry(0.18 + rand() * 0.15, 7, 5), k % 2 ? pebble : dark); const a = rand() * TAU, r = 2.5 + rand() * 0.8; pb.position.set(Math.cos(a) * r, 0.1, Math.sin(a) * r); g.add(pb); }
      // a bone sticking out so it reads as "dig here"
      const bone = new THREE.Group(), bm = std('#fff3d6', { roughness: 0.6 }); bone.add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.1, 8), bm)); for (const sy of [-1, 1]) for (const sx of [-1, 1]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), bm); b.position.set(sx * 0.15, sy * 0.58, 0); bone.add(b); } bone.position.set(-0.4, 1.5, -0.2); bone.rotation.set(0.3, 0, 0.5); bone.scale.setScalar(1.7); bone.userData.dyn = true; g.add(bone); g.scale.setScalar(1.3);
      place(g, i, lat);
      const sg = signBoard('땅파기! 🐾', '#ffd23f', 4.2); place(sg, wi(i - 8), lat + Math.sign(lat) * 3.2, 0, Math.PI);
      const [x, y, z] = T.at(i, lat); m.userData.dyn = true; F.digs.push({ i, lat, x, y, z, m, bone, t: 0 });
    }
  }

  // ---------- BBQ grill in town: the sausage smell drags dogs toward the kerb ----------
  {
    const i = 1185, sd = 1, lat = T.ROAD + 4.5, g = new THREE.Group();
    const black = std('#26222b', { roughness: 0.5, metalness: 0.5 }), wood = std('#8a5a2b', { roughness: 0.9 });
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(1.4, 18, 10, 0, TAU, Math.PI / 2, Math.PI / 2), black); bowl.position.y = 2.2; g.add(bowl);
    const grate = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.06, 18), std('#888', { metalness: 1, roughness: 0.4 })); grate.position.y = 2.2; g.add(grate);
    for (let k = 0; k < 3; k++) { const a = k / 3 * TAU, l = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 6), black); l.position.set(Math.cos(a) * 0.9, 1.0, Math.sin(a) * 0.9); l.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25); g.add(l); }
    const sm = std('#c9472f', { roughness: 0.35 }); for (let k = 0; k < 5; k++) { const c = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.8, 4, 8).rotateZ(Math.PI / 2), sm); c.position.set(0, 2.32, -0.8 + k * 0.4); g.add(c); }
    const table = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.15, 1.3), wood); table.position.set(2.6, 1.6, 0); g.add(table);
    for (const [dx, dz] of [[1.5, -0.5], [3.7, -0.5], [1.5, 0.5], [3.7, 0.5]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.6, 0.12), wood); l.position.set(dx, 0.8, dz); g.add(l); }
    const umb = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.0, 12, 1, true), new THREE.MeshStandardMaterial({ map: tex(canvas(128, 32, gg => { for (let k = 0; k < 8; k++) { gg.fillStyle = k % 2 ? '#fff' : '#e63946'; gg.fillRect(k * 16, 0, 16, 32); } })), side: THREE.DoubleSide })); umb.position.set(2.6, 4.2, 0); g.add(umb);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 6), M.darkMetal); pole.position.set(2.6, 2.1, 0); g.add(pole);
    place(g, i, lat, 0, Math.PI / 2);
    place(signBoard('🌭 냄새 주의!', '#ffffff', 4.6), wi(i - 34), T.ROAD + 3, 0, Math.PI);
    // smoke puffs
    const SMN = 40, sg = new THREE.BufferGeometry(), spos = new Float32Array(SMN * 3), sal = new Float32Array(SMN);
    sg.setAttribute('position', new THREE.BufferAttribute(spos, 3)); sg.setAttribute('alpha', new THREE.BufferAttribute(sal, 1));
    const smat = new THREE.ShaderMaterial({ uniforms: { map: { value: dropTex } }, transparent: true, depthWrite: false,
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = 260.0 / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D map; varying float vA; void main(){ vec4 c = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vec3(0.93, 0.9, 0.86), c.a * vA * 0.45); }' });
    const pts = new THREE.Points(sg, smat); pts.frustumCulled = false; scene.add(pts);
    const [gx, gy, gz] = T.at(i, lat, 2.4);
    F.bbq = { i, sd, pts, sg, spos, sal, gx, gy, gz, list: Array.from({ length: SMN }, (_, k) => ({ age: k / SMN * 4 })), cd: new Map() };
  }

  // ---------- bouncy beds in the bedroom: a launch pad lane ----------
  F.beds = [];
  {
    const mat = new THREE.MeshStandardMaterial({ map: tex(canvas(128, 128, g => { g.fillStyle = '#f7f3ff'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#8fb8ff'; for (let k = 0; k < 128; k += 32) g.fillRect(k, 0, 14, 128); g.fillStyle = 'rgba(255,255,255,.7)'; for (let y = 16; y < 128; y += 32) for (let x = 8; x < 128; x += 32) { g.beginPath(); g.arc(x, y, 3, 0, TAU); g.fill(); } })), roughness: 0.85 });
    const frame = std('#b5835a', { roughness: 0.7 }), pil = std('#ffffff', { roughness: 0.9 }), pinkP = std('#ffb3c7', { roughness: 0.9 });
    for (const [i, lat] of [[1745, -6.5], [1862, 6.5]]) {
      const g = new THREE.Group(), top = new THREE.Group(); g.add(top);
      const m = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.9, 7.5), mat); m.position.y = 0.75; top.add(m);
      const f = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.4, 7.9), frame); f.position.y = 0.2; g.add(f);
      const hb = new THREE.Mesh(new THREE.BoxGeometry(5.8, 2.4, 0.35), frame); hb.position.set(0, 1.2, 3.9); g.add(hb);
      for (const [sx, pm] of [[-1.3, pil], [1.3, pinkP]]) { const pw = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8).scale(1.1, 0.35, 0.6), pm); pw.position.set(sx, 1.45, 3.0); top.add(pw); }
      top.userData.dyn = true;
      place(g, i, lat);
      place(signBoard('통통 침대 ▲', '#8fb8ff', 4.2), wi(i - 26), lat + Math.sign(lat) * 6, 0, Math.PI);
      F.beds.push({ i, lat, top, sq: 0 });
    }
  }

  // ---------- bubble machine on the bridge: pop bubbles for little speed kicks ----------
  {
    const i0 = 1470, mlat = -(T.ROAD + 2.4), g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.4, 1.4), std('#7c4ddb', { roughness: 0.4 })); body.position.y = 0.7; g.add(body);
    const fan = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.1, 6, 18), std('#ffd23f')); fan.position.set(0, 1.0, 0.75); g.add(fan); fan.userData.dyn = true;
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.45, 16), std('#bfe9ff', { emissive: '#4cc9ff', emissiveIntensity: 0.6 })); face.position.set(0, 1.0, 0.71); g.add(face);
    place(g, i0, mlat, 0, -Math.PI / 2);
    const BN = 36, bgm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.55, 14, 10), new THREE.MeshStandardMaterial({ color: '#dff4ff', emissive: '#7fd6ff', emissiveIntensity: 0.25, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.45, depthWrite: false }), BN);
    bgm.frustumCulled = false; scene.add(bgm);
    const cols = ['#ffd6f0', '#d6f0ff', '#e8ffd6', '#fff3c4']; for (let k = 0; k < BN; k++) bgm.setColorAt(k, new THREE.Color(cols[k % 4]));
    const spawn = (b, first) => { b.i = i0 + (rand() - 0.5) * 70; b.lat = mlat + 1; b.v = 2.5 + rand() * 3; b.h = 1.4 + rand() * 2.4; b.ph = rand() * TAU; b.life = first ? rand() * 12 : 0; b.s = 0.7 + rand() * 0.6; b.pop = 0; };
    const list = Array.from({ length: BN }, () => { const b = {}; spawn(b, true); return b; });
    F.bub = { m: bgm, list, spawn, fan, i0 };
  }

  // ---------- party bunting strung across the road ----------
  {
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.45, 0, 0, 0.45, 0, 0, 0, -0.9, 0], 3)); tri.computeVertexNormals();
    const spots = [40, 1062, 1215, 1455, 1545, 2335], per = 22, fl = new THREE.InstancedMesh(tri, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }), spots.length * per);
    const poleG = new THREE.CylinderGeometry(0.12, 0.14, 8.5, 6).translate(0, 4.25, 0), poles = new THREE.InstancedMesh(poleG, M.darkMetal, spots.length * 2);
    const bc = ['#ff6f91', '#ffd23f', '#35d6a0', '#4cc9ff', '#ffffff', '#ff9f1c']; let n = 0, pn = 0;
    for (const i of spots) {
      const L = T.ROAD + 3.2, [ax, ay, az] = T.at(i, -L), [bx, by, bz] = T.at(i, L), top = Math.max(ay, by) + 8.2;
      for (const [px, py, pz] of [[ax, ay, az], [bx, by, bz]]) { m4.makeTranslation(px, py, pz); poles.setMatrixAt(pn++, m4); }
      for (let k = 0; k < per; k++) { const f = (k + 0.5) / per, x = lerp(ax, bx, f), z = lerp(az, bz, f), y = top - Math.sin(f * Math.PI) * 1.6; e.set(0, T.heading(i), 0); q.setFromEuler(e); v.set(x, y, z); m4.compose(v, q, s1); fl.setMatrixAt(n, m4); fl.setColorAt(n, new THREE.Color(bc[k % bc.length])); n++; }
    }
    scene.add(fl, poles); poles.castShadow = true;
  }

  // ---------- scenery that moves ----------
  // hot-air balloons with paw prints
  const balloonTex = c => tex(canvas(256, 256, g => { const cols = c; for (let k = 0; k < 8; k++) { g.fillStyle = cols[k % cols.length]; g.fillRect(k * 32, 0, 32, 256); } g.fillStyle = 'rgba(255,255,255,.9)'; for (const [x, y] of [[64, 120], [192, 120]]) { g.beginPath(); g.ellipse(x, y + 10, 18, 15, 0, 0, TAU); g.fill(); for (const [dx, dy] of [[-16, -12], [-6, -22], [6, -22], [16, -12]]) { g.beginPath(); g.ellipse(x + dx, y + dy, 5, 7, 0, 0, TAU); g.fill(); } } }));
  F.balloons = [];
  for (const [x, z, y, cols] of [[60, -120, 75, ['#ff6f91', '#ffd23f']], [380, 200, 95, ['#4cc9ff', '#ffffff']], [-160, 120, 85, ['#35d6a0', '#f2b630']], [300, -380, 110, ['#7c4ddb', '#ffb3c7']]]) {
    const g = new THREE.Group();
    const env = new THREE.Mesh(new THREE.SphereGeometry(7, 24, 18).scale(1, 1.15, 1), new THREE.MeshStandardMaterial({ map: balloonTex(cols), roughness: 0.55 })); env.position.y = 9; g.add(env);
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.1, 1.4, 12), std('#8a5a2b', { roughness: 0.95 })); g.add(basket);
    for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + 0.4, rope = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 4.4, 4), M.darkMetal); rope.position.set(Math.cos(a) * 1.4, 2.6, Math.sin(a) * 1.4); g.add(rope); }
    g.position.set(x, y, z); g.userData.dyn = true; scene.add(g); F.balloons.push({ g, x, y, z, ph: rand() * TAU });
  }
  // windmill on the hill
  {
    const i = 840, [x0, y0, z0] = T.at(i, -(T.ROAD + 55)), y = W.heightAt(x0, z0), g = new THREE.Group();
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.6, 16, 10), std('#f3ead8', { roughness: 0.85 })); tower.position.y = 8; g.add(tower);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3, 4, 10), std('#b5452c')); roof.position.y = 18; g.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3, 0.3), std('#6b4423')); door.position.set(0, 1.5, 3.5); g.add(door);
    const hub = new THREE.Group(); hub.position.set(0, 15, 3.2); hub.userData.dyn = true; g.add(hub);
    for (let k = 0; k < 4; k++) { const arm = new THREE.Group(); arm.rotation.z = k * Math.PI / 2; const sail = new THREE.Mesh(new THREE.BoxGeometry(2.4, 9, 0.15), std('#ffffff', { roughness: 0.9 })); sail.position.y = 5.6; arm.add(sail); const beam = new THREE.Mesh(new THREE.BoxGeometry(0.35, 11, 0.35), std('#6b4423')); beam.position.y = 5; arm.add(beam); hub.add(arm); }
    g.position.set(x0, y - 0.5, z0); g.rotation.y = T.heading(i) + Math.PI / 2; scene.add(shadow(g)); F.windmill = hub;
  }
  // birds: two flocks circling
  {
    const wing = new THREE.BufferGeometry(); wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.4, -1.2, 0, 0, 0, 0, -0.3, 0, 0, 0.4, 1.2, 0, 0, 0, 0, -0.3], 3)); wing.computeVertexNormals();
    const bm = new THREE.InstancedMesh(wing, new THREE.MeshBasicMaterial({ color: '#2a2433', side: THREE.DoubleSide }), 16); bm.frustumCulled = false; scene.add(bm);
    F.birds = { m: bm, list: Array.from({ length: 16 }, (_, k) => ({ f: k < 8 ? 0 : 1, o: [(k % 8) * 2.2 - 8, (k % 3) * 0.8, Math.abs((k % 8) - 3.5) * 2.4], ph: rand() * TAU })) };
  }
  // butterflies near the road in the park and by the lake
  {
    const wg = new THREE.PlaneGeometry(0.5, 0.4).translate(0.25, 0, 0);
    const bfTex = tex(canvas(64, 64, g => { g.clearRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(26, 24, 22, 18, -0.4, 0, TAU); g.fill(); g.beginPath(); g.ellipse(22, 48, 14, 11, 0.4, 0, TAU); g.fill(); }));
    const cols = ['#ffd23f', '#ffffff', '#ff9fc0', '#8fd3ff', '#ffa94d'];
    const n = 60, bf = new THREE.InstancedMesh(wg, new THREE.MeshBasicMaterial({ map: bfTex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }), n * 2);
    bf.frustumCulled = false; scene.add(bf);
    const list = [];
    for (let k = 0; k < n; k++) { const i = [300 + rand() * 300, 1950 + rand() * 300][k % 2] | 0, sd = rand() < 0.5 ? -1 : 1, [x, y, z] = T.at(i, sd * (T.ROAD + 4 + rand() * 10)); list.push({ x, y: W.heightAt(x, z) + 0.8 + rand() * 1.2, z, ph: rand() * TAU }); const c = new THREE.Color(cols[k % 5]); bf.setColorAt(k * 2, c); bf.setColorAt(k * 2 + 1, c); }
    F.bfly = { m: bf, list };
  }

  // ---------- runtime ----------
  F.update = (dt, t, karts, hooks) => {
    // sprinklers / hydrant: spray a band across the road; dogs running through it get a cool-down dash
    for (const w of F.water) {
      if (w.kind === 'sprinkler') { const sw = Math.sin(t * 0.9 + w.i); w.tube.rotation.x = sw * 0.9; w.band = w.i + Math.round(sw * 7 / SEG); w.on = true; }
      else { w.on = (t % 5) < 3.2; w.band = w.i; }
      if (w.on && hooks.near(w.i, 120)) {
        const sw = w.kind === 'sprinkler' ? Math.sin(t * 0.9 + w.i) : 0;
        for (let n = 0; n < (w.kind === 'hydrant' ? 26 : 18); n++) {
          const [x, y, z] = T.at(w.i, w.lat, w.kind === 'hydrant' ? 1.1 : 0.6), ri = w.i, out = -w.sd * (14 + Math.random() * 10), up = 10 + Math.random() * 5, fw = w.kind === 'hydrant' ? (Math.random() - 0.5) * 2 : sw * 7 + (Math.random() - 0.5) * 2.5;
          drop(x, y, z, RX[ri] * out + TX[ri] * fw, up, RZ[ri] * out + TZ[ri] * fw, 1.4);
        }
      }
      if (!w.on) continue;
      for (const k of karts) {
        const d = Math.abs(along(k.idx, w.band)) * SEG; if (d > 2.6 || Math.abs(k.lat) > T.ROAD + 1.5) continue;
        if ((w.cd.get(k) || 0) > t) continue; w.cd.set(k, t + 3);
        hooks.splash(k, w.kind);
      }
    }
    if (dAlive > 0 || !dIdle) { dIdle = dAlive <= 0; dAlive -= dt;
    for (let i = 0; i < DM; i++) { const q2 = D[i], j = i * 3; if (q2.life > 0) { q2.life -= dt; q2.vy -= 18 * dt; q2.x += q2.vx * dt; q2.y += q2.vy * dt; q2.z += q2.vz * dt; dpos[j] = q2.x; dpos[j + 1] = q2.y; dpos[j + 2] = q2.z; dalpha[i] = Math.min(1, q2.life / q2.max * 2); } else { dpos[j + 1] = -999; dalpha[i] = 0; } }
    dg.attributes.position.needsUpdate = true; dg.attributes.alpha.needsUpdate = true; }
    // leaf piles burst when a dog runs through
    for (const L of F.leaves) {
      if (L.t > 0) { L.t -= dt; const s = L.t > 9 ? 0.001 : Math.min(1, (9 - L.t) / 2); L.m.scale.set(1, Math.max(s, 0.001), 1); if (L.t <= 0) L.m.scale.set(1, 1, 1); continue; }
      for (const k of karts) if (Math.hypot(k.x - L.x, k.z - L.z) < 3.2 && !k.air) {
        L.t = 12; hooks.leaves(k);
        if (hooks.near(L.i, 90)) for (let n = 0; n < 70; n++) { const p = LP[lh]; lh = (lh + 1) % LM; lAlive = 3.5; Object.assign(p, { x: L.x + (Math.random() - 0.5) * 3, y: L.y + 0.5, z: L.z + (Math.random() - 0.5) * 3, vx: (Math.random() - 0.5) * 9 + Math.sin(k.h) * k.speed * 0.25, vy: 5 + Math.random() * 7, vz: (Math.random() - 0.5) * 9 + Math.cos(k.h) * k.speed * 0.25, life: 2.2 + Math.random(), rx: Math.random() * TAU, ry: Math.random() * TAU, sp: (Math.random() - 0.5) * 12 }); }
        break;
      }
    }
    if (lAlive > 0 || !lIdle) { lIdle = lAlive <= 0; lAlive -= dt;
    for (let k = 0; k < LM; k++) { const p = LP[k]; if (p.life > 0) { p.life -= dt; p.vy = Math.max(p.vy - 9 * dt, -2.2); p.vx *= Math.pow(0.4, dt); p.vz *= Math.pow(0.4, dt); p.x += (p.vx + Math.sin(t * 3 + k) * 1.2) * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.sp * dt; e.set(p.rx, p.ry + p.rx * 0.3, p.rx * 0.5); q.setFromEuler(e); v.set(p.x, p.y, p.z); m4.compose(v, q, s1); } else { v.set(0, -999, 0); m4.compose(v, q, s1); } lInst.setMatrixAt(k, m4); }
    lInst.instanceMatrix.needsUpdate = true; }
    // ducks waddle across, wait, waddle back
    { const Dk = F.ducks, edge = T.ROAD + 5;
      if (Dk.wait > 0) Dk.wait -= dt; else { Dk.x += Dk.dir * dt * 2.2; if (Math.abs(Dk.x) > edge) { Dk.x = Math.sign(Dk.x) * edge; Dk.dir *= -1; Dk.wait = 3 + Math.random() * 3; } }
      const moving = Dk.wait <= 0;
      Dk.fam.forEach((d, n) => {
        const lat = Dk.x - Dk.dir * n * 2.6, li = wi(Dk.i + (n % 2 ? 1 : -1)), [x, y, z] = T.at(li, clamp(lat, -edge - 6, edge + 6));
        Dk.hop[n] = Math.max(0, Dk.hop[n] - dt);
        d.position.set(x, y + (moving ? Math.abs(Math.sin(t * 9 + n)) * 0.12 : 0) + Math.sin(Dk.hop[n] * 6) * Dk.hop[n] * 2, z);
        d.rotation.set(0, Math.atan2(RX[li] * Dk.dir, RZ[li] * Dk.dir), moving ? Math.sin(t * 9 + n) * 0.12 : 0);
        const fl = Dk.hop[n] > 0 ? Math.sin(t * 40) * 0.8 : 0; d.userData.wl.rotation.z = fl; d.userData.wr.rotation.z = -fl;
        d.userData.lat = lat; d.userData.idx = li;
      });
      for (const k of karts) for (let n = 0; n < Dk.fam.length; n++) { const d = Dk.fam[n]; if (Math.hypot(k.x - d.position.x, k.z - d.position.z) < (n ? 1.7 : 2.3) && !k.air && Dk.hop[n] <= 0) { Dk.hop[n] = 0.6; hooks.duck(k); } }
    }
    // rolling balls sweep side to side across the road
    for (const b of F.balls) {
      const lat = Math.sin(t * 0.55 + b.ph) * (T.ROAD - b.r + 0.5), dl = lat - b.lat; b.lat = lat; b.roll += dl / b.r;
      const [x, y, z] = T.at(b.i, lat); b.m.position.set(x, y + b.r, z); const h = T.heading(b.i); b.m.rotation.set(0, h, -b.roll); b.x = x; b.z = z;
      for (const k of karts) if (Math.hypot(k.x - x, k.z - z) < b.r + 1.1 && k.y < y + b.r * 1.6) hooks.ball(k, b);
    }
    // dig spots
    for (const d of F.digs) {
      if (d.t > 0) { d.t -= dt; const s = d.t > 7 ? 0.25 : 1 - Math.min(d.t / 7, 1) * 0.75; d.m.scale.set(1, s, 1); d.bone.visible = d.t <= 0; continue; }
      for (const k of karts) if (Math.hypot(k.x - d.x, k.z - d.z) < 3.6 && !k.air) { d.t = 8; d.bone.visible = false; hooks.dig(k, d); break; }
    }
    // BBQ smell: a sideways pull toward the grill, strongest right next to it
    { const B = F.bbq, near = hooks.near(B.i, 140);
      if (near) { for (let k = 0; k < B.list.length; k++) { const p = B.list[k]; p.age += dt; if (p.age > 4) p.age -= 4; const a = p.age, j = k * 3, ri = B.i, drift = -a * 3.2; B.spos[j] = B.gx + RX[ri] * drift * B.sd + Math.sin(a * 2 + k) * 0.8; B.spos[j + 1] = B.gy + a * 1.4; B.spos[j + 2] = B.gz + RZ[ri] * drift * B.sd + TX[ri] * Math.sin(a + k) * 1.2; B.sal[k] = Math.min(1, a * 2) * (1 - a / 4); } B.sg.attributes.position.needsUpdate = true; B.sg.attributes.alpha.needsUpdate = true; }
      B.pts.visible = near;
      for (const k of karts) { const a = Math.abs(along(k.idx, B.i)) * SEG; if (a > 26 || k.zoom > 0) continue; const f = 1 - a / 26, pull = 5.5 * f * dt * B.sd; k.x += RX[k.idx] * pull; k.z += RZ[k.idx] * pull; if ((B.cd.get(k) || 0) < t) { B.cd.set(k, t + 6); hooks.smell(k); } } }
    // bouncy beds
    for (const b of F.beds) {
      b.sq = Math.max(0, b.sq - dt); b.top.scale.y = 1 - Math.sin(b.sq * 14) * b.sq * 0.6; b.top.position.y = 0;
      for (const k of karts) { const a = along(k.idx, b.i) * SEG; if (Math.abs(a) < 3.6 && Math.abs(k.lat - b.lat) < 2.9 && !k.air && (k.bedCd || 0) < t) { k.bedCd = t + 1; b.sq = 0.5; hooks.bounce(k); } }
    }
    // bubbles drift across the bridge and pop on contact
    { const Bu = F.bub, near = hooks.near(Bu.i0, 160); Bu.m.visible = near;
      if (near) { Bu.fan.rotation.z = t * 8;
        Bu.list.forEach((b, k) => {
          b.life += dt; if (b.pop > 0) { b.pop -= dt; if (b.pop <= 0) Bu.spawn(b); }
          const lat = b.lat + b.life * b.v, out = lat > T.ROAD + 4;
          if (out) Bu.spawn(b);
          const [x, y, z] = T.at(b.i, b.lat + b.life * b.v, b.h + Math.sin(t * 1.5 + b.ph) * 0.6);
          const sc = b.pop > 0 ? b.s * (1 + (0.15 - b.pop) * 12) : Math.min(1, b.life * 2) * b.s;
          if (b.pop <= 0) for (const kk of karts) if (Math.abs(kk.x - x) < 1.9 && Math.abs(kk.z - z) < 1.9 && Math.abs(kk.y + 1.3 - y) < 2.2) { b.pop = 0.15; hooks.pop(kk); break; }
          v.set(x, y, z); sv.setScalar(b.pop > 0 && b.pop < 0.05 ? 0.001 : sc); m4.compose(v, q.identity(), sv); Bu.m.setMatrixAt(k, m4);
        }); Bu.m.instanceMatrix.needsUpdate = true; } }
    // scenery
    for (const B of F.balloons) { B.g.position.set(B.x + Math.sin(t * 0.05 + B.ph) * 30, B.y + Math.sin(t * 0.3 + B.ph) * 3, B.z + Math.cos(t * 0.04 + B.ph) * 30); B.g.rotation.y = t * 0.05 + B.ph; }
    if (F.windmill) F.windmill.rotation.z = t * 0.6;
    { const Bd = F.birds; Bd.list.forEach((b, k) => { const c = b.f ? [-60, 70, 160] : [380, 60, -200], a = t * 0.12 + b.f * 2, r = 110; const fx = c[0] + Math.cos(a) * r, fz = c[2] + Math.sin(a) * r, dir = a + Math.PI / 2; const ox = b.o[0] * Math.cos(dir) - b.o[2] * Math.sin(dir), oz = b.o[0] * Math.sin(dir) * -1 + b.o[2] * Math.cos(dir) * -1; e.set(0, -dir, 0); q.setFromEuler(e); v.set(fx + ox, c[1] + b.o[1] + Math.sin(t + b.ph) * 1.5, fz + oz); const fl = 1 + Math.sin(t * 9 + b.ph) * 0.0; sv.set(1.4, 1.4 * (0.4 + 0.6 * Math.abs(Math.sin(t * 8 + b.ph))), 1.4); m4.compose(v, q, sv); Bd.m.setMatrixAt(k, m4); }); Bd.m.instanceMatrix.needsUpdate = true; }
    if (((t * 60) | 0) % 2 === 0) { const Bf = F.bfly, cp = hooks.cam; let any = false; Bf.list.forEach((b, k) => { if (Bf.init && cp && Math.abs(b.x - cp.x) + Math.abs(b.z - cp.z) > 140) return; any = true; const x = b.x + Math.sin(t * 0.7 + b.ph) * 2.5, y = b.y + Math.sin(t * 1.9 + b.ph) * 0.6, z = b.z + Math.cos(t * 0.6 + b.ph * 2) * 2.5, yaw = t * 0.7 + b.ph, flap = Math.sin(t * 18 + b.ph) * 1.1;
      for (const s of [0, 1]) { e.set(0, yaw, s ? Math.PI - flap : flap, 'YXZ'); q.setFromEuler(e); v.set(x, y, z); m4.compose(v, q, s1); Bf.m.setMatrixAt(k * 2 + s, m4); } }); if (any) Bf.m.instanceMatrix.needsUpdate = true; Bf.init = true; }
  };
  // AI hint: lateral spots to avoid near index i
  F.avoid = (idx) => {
    const out = [];
    for (let n = 0; n < F.ducks.fam.length; n++) { const d = F.ducks.fam[n]; if (d.userData.idx != null) { const a = along(idx, d.userData.idx) * SEG; if (a > 0 && a < 40) out.push(d.userData.lat); } }
    for (const b of F.balls) { const a = along(idx, b.i) * SEG; if (a > 0 && a < 45) out.push(b.lat); }
    return out;
  };
  return F;
}

function mergeAll(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), idx = []; let o = 0;
  for (const g of list) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3); for (const i of g.index.array) idx.push(i + o); o += g.attributes.position.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
