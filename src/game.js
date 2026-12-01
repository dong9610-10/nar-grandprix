import * as THREE from 'three';
import * as T from './track.js';
import { clamp, lerp, wrapA, TAU, canvas, tex } from './util.js';
import { sfx, bark, yip, whine, howl, pant, paw, whistle, cheer, ambience } from './audio.js';
import { buildAgility, along, sIdx } from './agility.js';
import { CHARS } from './dogs.js';
import { animateRunner } from './runner.js';

const { N, CX, CY, CZ, TX, TZ, RX, RZ, SEG, LEN, wi } = T;
export const LAPS = 3;
export const DIFF = { easy: { ai: 0.86, n: '쉬움' }, normal: { ai: 0.95, n: '보통' }, hard: { ai: 1.03, n: '어려움' } };

export const ITEMS = {
  bone: { n: '뼈다귀 부스트', svg: '<svg viewBox="0 0 64 64"><path d="M18 26a7 7 0 1 1 8-8l14 14a7 7 0 1 1 8 8 7 7 0 1 1-8 8L26 34a7 7 0 1 1-8-8z" fill="#fff8e7" stroke="#241b2f" stroke-width="3"/></svg>' },
  ball: { n: '테니스공', svg: '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="22" fill="#d7f23b" stroke="#241b2f" stroke-width="3"/><path d="M14 20c10 6 10 18 0 24M50 20c-10 6-10 18 0 24" fill="none" stroke="#fff" stroke-width="4"/></svg>' },
  mud: { n: '진흙 웅덩이', svg: '<svg viewBox="0 0 64 64"><path d="M10 40c0-8 8-10 12-14 6-6 16-4 20 0 6 0 14 4 12 12 0 8-10 10-22 10S10 46 10 40z" fill="#7a4a24" stroke="#241b2f" stroke-width="3"/><circle cx="26" cy="36" r="4" fill="#a8703f"/><circle cx="40" cy="40" r="3" fill="#a8703f"/></svg>' },
  treats: { n: '간식 3개', svg: '<svg viewBox="0 0 64 64"><g stroke="#241b2f" stroke-width="3" fill="#e0a15a"><circle cx="20" cy="40" r="11"/><circle cx="44" cy="40" r="11"/><circle cx="32" cy="20" r="11"/></g><g fill="#7a4a24"><circle cx="17" cy="38" r="2"/><circle cx="23" cy="43" r="2"/><circle cx="42" cy="37" r="2"/><circle cx="47" cy="43" r="2"/><circle cx="30" cy="18" r="2"/><circle cx="35" cy="23" r="2"/></g></svg>' },
  squeak: { n: '삑삑이', svg: '<svg viewBox="0 0 64 64"><ellipse cx="30" cy="36" rx="20" ry="16" fill="#ff6f91" stroke="#241b2f" stroke-width="3"/><circle cx="44" cy="22" r="10" fill="#ff6f91" stroke="#241b2f" stroke-width="3"/><path d="M53 22l8-3-7 7z" fill="#f2b630" stroke="#241b2f" stroke-width="2"/><circle cx="46" cy="20" r="2" fill="#241b2f"/></svg>' },
  zoom: { n: '우다다!', svg: '<svg viewBox="0 0 64 64"><path d="M36 4L14 36h14l-6 24 28-34H36z" fill="#f2b630" stroke="#241b2f" stroke-width="3" stroke-linejoin="round"/></svg>' },
};
const IKEYS = Object.keys(ITEMS);
function rollItem(r) {
  const w = { mud: 30 * (1 - r) + 4, ball: 22 + 8 * (1 - r), squeak: 16 - 8 * r, bone: 16 + 12 * r, treats: 4 + 28 * r, zoom: r > 0.45 ? 30 * (r - 0.4) : 0 };
  let s = 0; for (const k in w) s += w[k]; let x = Math.random() * s; for (const k in w) { x -= w[k]; if (x <= 0) return k; } return 'bone';
}

export function createGame(R, W, KV, ui) {
  const scene = R.scene, camera = R.camera;
  const AG = buildAgility(scene, W);
  const PITCH = { nar: 0.95, bori: 1.1, kong: 1.15, daun: 1.08, choco: 1.0, gureum: 1.35, jeom: 0.9, kkami: 0.78, happy: 1.0 };
  const surfaceOf = k => !k.onRoad ? 'grass' : ({ 3: 'brick', 4: 'planks', 5: 'mat' })[T.ZONE[k.idx]] || 'asphalt';
  // ---------- particles ----------
  function pointsSys(max, size, additive, texDraw) {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(max * 3), col = new Float32Array(max * 4);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    const m = new THREE.PointsMaterial({ size, map: tex(canvas(64, 64, texDraw)), vertexColors: true, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true });
    const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p);
    const parts = Array.from({ length: max }, () => ({ life: 0 })); let head = 0; const c = new THREE.Color();
    return {
      emit(x, y, z, vx, vy, vz, life, colr, a = 1, grav = 6) { const q = parts[head]; head = (head + 1) % max; c.set(colr); Object.assign(q, { x, y, z, vx, vy, vz, life, max: life, r: c.r, g: c.g, b: c.b, a, grav }); },
      update(dt) {
        for (let i = 0; i < max; i++) {
          const q = parts[i], j = i * 3, k = i * 4;
          if (q.life > 0) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vy -= q.grav * dt; const f = Math.max(q.life / q.max, 0); pos[j] = q.x; pos[j + 1] = q.y; pos[j + 2] = q.z; col[k] = q.r; col[k + 1] = q.g; col[k + 2] = q.b; col[k + 3] = f * q.a; }
          else { pos[j + 1] = -999; col[k + 3] = 0; }
        }
        g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
      },
    };
  }
  const soft = (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,.6)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); };
  const sparks = pointsSys(700, 0.7, true, soft);
  const smoke = pointsSys(500, 2.6, false, soft);
  const dust = pointsSys(500, 1.1, false, soft);
  // ---------- paw prints (replace tyre skid marks) ----------
  const pawTex = tex(canvas(64, 64, (g) => { g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(32, 40, 13, 11, 0, 0, 7); g.fill(); for (const [x, y] of [[17, 24], [26, 14], [38, 14], [47, 24]]) { g.beginPath(); g.ellipse(x, y, 5, 6.5, 0, 0, 7); g.fill(); } }));
  const SK = 700, skid = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.7, 0.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#2a2018', map: pawTex, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), SK);
  skid.frustumCulled = false; skid.count = 0; scene.add(skid); let skHead = 0; const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3(1, 1, 1);
  function skidAt(x, y, z, h) { e4.set(0, h + Math.PI, 0); q4.setFromEuler(e4); v4.set(x, y + 0.08, z); m4.compose(v4, q4, s4); skid.setMatrixAt(skHead, m4); skHead = (skHead + 1) % SK; skid.count = Math.min(skid.count + 1, SK); skid.instanceMatrix.needsUpdate = true; }

  // ---------- item visuals ----------
  const ballTex = tex(canvas(256, 128, (g, w, h) => { g.fillStyle = '#d4ec3a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fbfbf0'; g.lineWidth = 9; g.beginPath(); for (let x = 0; x <= w; x += 4) g.lineTo(x, h / 2 + Math.sin(x / w * TAU * 2) * h * 0.28); g.stroke(); }));
  const ballMat = new THREE.MeshPhysicalMaterial({ map: ballTex, roughness: 1, sheen: 1, sheenColor: new THREE.Color('#f4ffb0') }), ballGeo = new THREE.SphereGeometry(0.8, 24, 16);
  const mudMat = new THREE.MeshPhysicalMaterial({ color: '#4a2d16', roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.15, normalMap: R.scene.userData.waterN || null });
  const mudGeo = new THREE.CircleGeometry(2.7, 28).rotateX(-Math.PI / 2);
  { const p = mudGeo.attributes.position; for (let i = 1; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), r = 1 + 0.18 * Math.sin(a * 5) + 0.1 * Math.sin(a * 9); p.setX(i, p.getX(i) * r); p.setZ(i, p.getZ(i) * r); } }
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ff6f91', transparent: true, opacity: 0.8, depthWrite: false });
  const balls = [], muds = [], rings = [];

  // ---------- labels ----------
  function labelTex(text, col) { return tex(canvas(256, 64, (g, w, h) => { g.font = '40px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = '#241b2f'; g.strokeText(text, w / 2, h / 2 + 2); g.fillStyle = col; g.fillText(text, w / 2, h / 2 + 2); })); }
  function label(text, col) {
    const t = tex(canvas(256, 64, (g, w, h) => { g.font = '40px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = '#241b2f'; g.strokeText(text, w / 2, h / 2 + 2); g.fillStyle = col; g.fillText(text, w / 2, h / 2 + 2); }));
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, fog: false })); s.scale.set(4.0, 1.0, 1); scene.add(s); return s;
  }

  // ---------- state ----------
  const G = { assist: true, state: 'menu', karts: [], player: null, raceT: 0, cdT: 0, finishOrder: [], sel: 0, diff: 'normal', paused: false, startPress: -1, resultT: 0, wrongT: 0, camYaw: 0, leader: -1, lastLapMsg: 0, shake: 0, camRoll: 0, orbit: 0 };
  const inp = { left: 0, right: 0, gas: 0, brake: 0, drift: 0, item: 0, touch: false };
  G.inp = inp;
  const prepped = new Set();
  function prep(ci) { const v = KV[ci]; if (!v || prepped.has(ci)) return v; prepped.add(ci); v.baseScale = v.root.scale.x; v.root.visible = false; scene.add(v.root); v.label = label(CHARS[ci].name, CHARS[ci].kart); v.label.visible = false; return v; }
  G.prep = prep;

  function newKart(ci, isP) {
    const c = CHARS[ci], v = prep(ci);
    return { c, ci, isP, v, x: 0, y: 0, z: 0, vy: 0, air: false, gPrev: 0, idx: 0, lat: 0, h: 0, speed: 0, vx: 0, vz: 0, lap: -1, prog: 0, boost: 0, zoom: 0, spin: 0, spinA: 0, drift: 0, dDir: 0, charge: 0, hop: 0, item: null, cnt: 0, roll: 0, steer: 0,
      maxS: 35 + c.spd * 1.6, acc: 15 + c.acc * 3, turn: 1.5 + c.hdl * 0.16, rb: 1, aiLat: 0, aiLatT: 0, aiItemT: 2, fin: false, finT: 0, lapT: [], lapStart: 0, rank: 0, padCd: 0, skill: 1, skidD: 0, pitch: 0, treats: 0, weave: 0, weaveSide: 0, inTun: false, jumpQ: false, hopCd: 0, pantN: 0, afDone: false };
  }
  function groundY(k) {
    const f = ((k.x - CX[k.idx]) * TX[k.idx] + (k.z - CZ[k.idx]) * TZ[k.idx]) / SEG;
    let g = T.heightAtIdx(k.idx + f);
    g += AG.ground(k.idx, f, k.lat);
    if (W.ramp && Math.abs(k.lat) < 7) { const d = wi(W.ramp.idx - k.idx + N / 2) - N / 2 - f; if (d >= 0 && d < W.ramp.len) g += 1.4 * (1 - d / W.ramp.len); }
    return g;
  }
  // cfg (multiplayer): { grid: [{ ci, kind: 'player'|'ai'|'remote', key }] }
  function setupRace(cfg) {
    clearItems();
    G.karts.forEach(k => { k.v.root.visible = false; k.v.label.visible = false; });
    G.karts = []; G.mp = cfg || null;
    let grid = cfg && cfg.grid;
    if (!grid) { const others = []; for (let i = 0; i < CHARS.length; i++) if (i !== G.sel) others.push(i); for (let i = others.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [others[i], others[j]] = [others[j], others[i]]; } const order = others.slice(0, 7); order.splice(5, 0, G.sel); grid = order.map(ci => ({ ci, kind: ci === G.sel ? 'player' : 'ai' })); }
    grid.forEach((gEnt, gi) => {
      const ci = gEnt.ci, k = newKart(ci, gEnt.kind === 'player'); const back = 10 + gi * 7.5, lat = gi % 2 ? 4.5 : -4.5, fi = N - back / SEG;
      k.remote = gEnt.kind === 'remote'; k.key = gEnt.key || 'b:' + ci; k.name = gEnt.name || '';
      { const want = k.name && k.key.startsWith('p:') ? k.name : CHARS[ci].name; if (k.v.labelText !== want) { k.v.label.material.map = labelTex(want, CHARS[ci].kart); k.v.label.material.needsUpdate = true; k.v.labelText = want; } }
      const [x, y, z] = T.at(fi, lat); Object.assign(k, { x, y, z, idx: wi(Math.round(fi)), aiLat: lat, skill: 0.95 + Math.random() * 0.07 });
      k.h = T.heading(k.idx); T.project(k, true); k.gPrev = k.y = groundY(k);
      k.v.root.visible = true; k.v.label.visible = !k.isP;
      G.karts.push(k); if (k.isP) G.player = k;
    });
    G.look = null; G.camBack = 8;
    G.raceT = 0; G.cdT = 0; G.finishOrder = []; G.state = 'countdown'; G.startPress = -1; G.camYaw = G.player.h; G.wrongT = 0; G.leader = -1; G.paused = false;
    W.setLights(0); W.boxes.forEach(b => { b.t = 0; b.g.visible = true; });
    skid.count = 0; skHead = 0; AG.hurdles.forEach(h => h.down = 0); AG.treats.forEach(tr => tr.t = 0); AG.lure.idx = 30;
    ranks();
    if (W.setScreen) W.setScreen('곧 출발!', `${CHARS[G.sel].name} 출전 · ${DIFF[G.diff].n}`);
  }
  function clearItems() { for (const b of balls) scene.remove(b.m); balls.length = 0; for (const m of muds) scene.remove(m.m); muds.length = 0; for (const r of rings) scene.remove(r.m); rings.length = 0; }
  function showcase() {
    G.state = 'menu'; clearItems();
    KV.forEach((v, ci) => { if (v && v.label) { v.root.visible = false; v.label.visible = false; } });
    const v = prep(G.sel); if (!v) return; v.root.visible = true; v.root.rotation.set(0, 0, 0); v.root.position.set(W.podium.x, W.podium.y, W.podium.z); v.root.scale.setScalar(v.baseScale);
  }

  function hit(k, msg) {
    if (k.remote) { if (G.onRemoteHit) G.onRemoteHit(k, msg); return; }
    if (k.zoom > 0 || k.spin > 0 || (k.fin && !k.isP)) return;
    k.spin = 1.1; k.drift = 0; k.charge = 0; k.boost = 0;
    for (let i = 0; i < 16; i++) sparks.emit(k.x, k.y + 3.4, k.z, (Math.random() - 0.5) * 8, 4 + Math.random() * 4, (Math.random() - 0.5) * 8, 0.9, '#ffe066');
    k.treats = Math.max(0, k.treats - 2);
    if (k.isP) { whine(PITCH[k.c.id]); ui.flash(msg || '깨갱!'); G.shake = 0.8; buzz([60, 40, 60]); } else if (dist(k, G.player) < 40) bark(PITCH[k.c.id], 1);
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const buzz = ms => { if (inp.touch && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) { } };
  G.buzz = buzz;
  G.applyHit = (k, msg) => { const r = k.remote; k.remote = false; hit(k, msg); k.remote = r; };

  function useItem(k) {
    const it = k.item; if (!it || k.roll > 0) return;
    if (it === 'bone') { k.boost = Math.max(k.boost, 1.5); if (k.isP) { sfx('boost'); yip(PITCH[k.c.id]); } }
    else if (it === 'treats') { k.boost = Math.max(k.boost, 0.9); if (k.isP) sfx('boost'); k.cnt--; if (k.cnt > 0) { if (k.isP) ui.item(k); return; } }
    else if (it === 'zoom') { k.zoom = 3.4; k.boost = 0; if (k.isP) { sfx('boost'); bark(PITCH[k.c.id] * 1.2, 3); ui.flash('우다다다!'); } }
    else if (it === 'ball') {
      const ahead = G.karts.find(o => o !== k && o.rank === k.rank - 1) || null;
      const m = new THREE.Mesh(ballGeo, ballMat); m.castShadow = true; scene.add(m);
      balls.push({ m, idx: k.idx + 3, lat: k.lat, sp: Math.max(k.speed + 32, 74), own: k, tgt: ahead, life: 6, age: 0 });
      if (G.onEvent && !k.remote) G.onEvent(['ball', k.idx + 3, +k.lat.toFixed(1), Math.round(Math.max(k.speed + 32, 74)), ahead ? ahead.key : '']);
      if (k.isP || dist(k, G.player) < 50) sfx('throw');
    } else if (it === 'mud') {
      const bx = k.x - Math.sin(k.h) * 3.6, bz = k.z - Math.cos(k.h) * 3.6;
      const m = new THREE.Mesh(mudGeo, mudMat); const o = { x: bx, z: bz, idx: k.idx, lat: 0 }; T.project(o); m.position.set(bx, T.heightAtIdx(o.idx) + 0.12, bz); m.receiveShadow = true; scene.add(m);
      muds.push({ m, x: bx, z: bz, life: 25, own: k, age: 0 }); if (k.isP) sfx('splat');
      if (G.onEvent && !k.remote) G.onEvent(['mud', bx, bz]);
    } else if (it === 'squeak') {
      sfx('squeak'); const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.25, 8, 40), ringMat.clone()); r.rotation.x = Math.PI / 2; scene.add(r); rings.push({ m: r, t: 0, k });
      for (const o of G.karts) if (o !== k && dist(o, k) < 17 && !o.remote) hit(o, '삑삑이에 깜짝!');
      if (G.onEvent && !k.remote) G.onEvent(['sq', k.x, k.z]);
    }
    k.item = null; k.cnt = 0; if (k.isP) ui.item(k);
  }
  G.remoteMud = (x, z, owner) => { const m = new THREE.Mesh(mudGeo, mudMat); const o = { x, z, idx: owner ? owner.idx : 0, lat: 0 }; T.project(o, !owner); m.position.set(x, T.heightAtIdx(o.idx) + 0.12, z); scene.add(m); muds.push({ m, x, z, life: 25, own: owner, age: 1 }); };
  G.remoteSqueak = (x, z, owner) => { sfx('squeak'); const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.25, 8, 40), ringMat.clone()); r.rotation.x = Math.PI / 2; scene.add(r); rings.push({ m: r, t: 0, k: owner || { x, y: 0, z } }); for (const o of G.karts) if (!o.remote && o !== owner && Math.hypot(o.x - x, o.z - z) < 17) hit(o, '삑삑이에 깜짝!'); };
  G.remoteBall = (idx, lat, sp, tgtKey, owner) => { const m = new THREE.Mesh(ballGeo, ballMat); scene.add(m); balls.push({ m, idx, lat, sp, own: owner, tgt: G.karts.find(k => k.key === tgtKey) || null, life: 6, age: 0, visualOnly: true }); };
  G.useItem = () => { if (G.state === 'race' && !G.paused) useItem(G.player); };
  G.press = (a) => { if (a === 'gas' && G.state === 'countdown' && G.startPress < 0) G.startPress = G.cdT; if (a === 'jump' && G.state === 'race' && G.player && !G.paused) G.player.jumpQ = true; };

  function driveInput(k, dt) {
    if (k.isP && !k.fin) { let s = (inp.right ? 1 : 0) - (inp.left ? 1 : 0); if (!s && inp.axisOn) s = inp.axis || 0; return { steer: s, gas: inp.touch ? !inp.brake : inp.gas, brake: inp.brake, drift: inp.drift }; }
    if (k.isP && k.fin) { const ti = wi(k.idx + 20); return { steer: clamp(-wrapA(Math.atan2(CX[ti] - k.x, CZ[ti] - k.z) - k.h) * 2, -1, 1), gas: false, brake: k.speed > 0.5, drift: 0 }; }
    k.aiLatT -= dt; if (k.aiLatT <= 0) { k.aiLatT = 2 + Math.random() * 3; k.aiLat = (Math.random() - 0.5) * 13; }
    let tl = k.aiLat;
    for (const m of muds) { if (Math.hypot(m.x - k.x, m.z - k.z) < 32) { const ml = (m.x - CX[k.idx]) * RX[k.idx] + (m.z - CZ[k.idx]) * RZ[k.idx]; if (Math.abs(ml - tl) < 4) tl = ml + (ml > 0 ? -5 : 5); } }
    if (!k.item && !k.roll) for (const b of W.boxes) { if (b.t > 0) continue; const dx = b.x - k.x, dz = b.z - k.z, d = Math.hypot(dx, dz); if (d < 36 && d > 4 && dx * Math.sin(k.h) + dz * Math.cos(k.h) > 0) { tl = (b.x - CX[k.idx]) * RX[k.idx] + (b.z - CZ[k.idx]) * RZ[k.idx]; break; } }
    for (const h of AG.hurdles) { const d = along(k.idx, h.idx) * SEG; if (d > 3 && d < 3 + k.speed * 0.16 && !k.air && h.down <= 0 && Math.random() < 0.5 * k.skill) k.jumpQ = true; }
    { const d0 = along(k.idx, AG.poles[0].idx) * SEG, d1 = along(k.idx, AG.poles[AG.poles.length - 1].idx) * SEG; if (d0 < 25 && d1 > -3) tl = Math.abs(tl) < 5 ? (tl >= 0 ? 6 : -6) : tl; }
    { const d = along(k.idx, T.JUMP) * SEG; if (d > -2 && d < 45) tl = lerp(tl, 0, 0.85); }
    { const tn = AG.tunnel, d = along(k.idx, tn.i0) * SEG; if (d > -tn.len * SEG && d < 25 && Math.abs(tl - tn.lat) < 3.4) tl = tn.lat + 4.2; }
    const la = Math.round((9 + k.speed * 0.42) / SEG), ti = wi(k.idx + la), tx = CX[ti] + RX[ti] * tl, tz = CZ[ti] + RZ[ti] * tl;
    const d = wrapA(Math.atan2(tx - k.x, tz - k.z) - k.h);
    const far = wi(k.idx + Math.round(40 / SEG)), curv = Math.abs(wrapA(T.heading(far) - T.heading(k.idx)));
    if (k.item && !k.roll && !k.fin) {
      k.aiItemT -= dt;
      if (k.aiItemT <= 0) {
        let use = true;
        if (k.item === 'squeak') use = G.karts.some(o => o !== k && dist(o, k) < 15);
        if (k.item === 'mud') use = G.karts.some(o => o !== k && o.prog < k.prog && k.prog - o.prog < 40 / LEN);
        if (k.item === 'ball') use = k.rank > 0;
        if (use) { useItem(k); k.aiItemT = 0.6 + Math.random() * 2.5; } else k.aiItemT = 0.4;
      }
    }
    return { steer: clamp(-d * 2.6, -1, 1), gas: true, brake: curv > 1.1 && k.speed > k.maxS * 0.8, drift: 0 };
  }

  function stepKart(k, dt) {
    const I = driveInput(k, dt);
    if (k.isP) { // ramp steering in gently, let it return a bit faster: no twitchy snaps
      const into = Math.abs(I.steer) > Math.abs(k.steer) && (Math.sign(I.steer) === Math.sign(k.steer) || k.steer === 0);
      const rate = into ? 3.4 : 6.5; k.steer += clamp(I.steer - k.steer, -rate * dt, rate * dt);
    } else k.steer = lerp(k.steer, I.steer, clamp(dt * 5, 0, 1));
    if (k.roll > 0) { k.roll -= dt; if (k.roll <= 0) { k.roll = 0; if (k.isP) { sfx('item'); ui.item(k); buzz(12); } } }
    k.boost = Math.max(0, k.boost - dt); k.zoom = Math.max(0, k.zoom - dt); k.hop = Math.max(0, k.hop - dt); k.padCd = Math.max(0, k.padCd - dt);
    const onRoad = Math.abs(k.lat) < T.ROAD + 1.2;
    let max = k.maxS * k.rb * (onRoad || k.zoom > 0 ? 1 : 0.58) * (1 + k.treats * 0.012);
    k.hopCd = Math.max(0, k.hopCd - dt);
    if (k.jumpQ) { k.jumpQ = false; if (!k.air && k.spin <= 0 && k.hopCd <= 0) { k.vy = 9.5; k.air = true; k.y += 0.05; k.hopCd = 0.35; if (k.isP) sfx('jump'); } }
    if (k.boost > 0) max *= 1.32; if (k.zoom > 0) max *= 1.42;
    if (k.spin > 0) { k.spin -= dt; k.spinA += dt * 13; k.speed *= Math.pow(0.15, dt); if (k.spin <= 0) { k.spinA = 0; k.spin = 0; } }
    else {
      if (k.boost > 0 || k.zoom > 0) k.speed = Math.min(max, k.speed + 70 * dt);
      if (!k.air) {
        if (I.gas && !I.brake) { if (k.speed < max) k.speed += k.acc * (1 - k.speed / (max * 1.08)) * dt * 2.2; else k.speed = lerp(k.speed, max, clamp(dt * 2.5, 0, 1)); }
        else if (I.brake) { k.speed -= (k.speed > 0 ? 42 : 14) * dt; if (k.speed < -14) k.speed = -14; }
        else { k.speed *= Math.pow(0.55, dt); if (Math.abs(k.speed) < 0.3) k.speed = 0; }
        if (!onRoad && k.zoom <= 0 && k.speed > max) k.speed = lerp(k.speed, max, clamp(dt * 3, 0, 1));
      }
      if (I.drift && !k.drift && Math.abs(I.steer) > 0.2 && k.speed > 20 && k.hop <= 0 && !k.air) { k.drift = 1; k.dDir = Math.sign(I.steer); k.charge = 0; k.hop = 0.25; }
      if (k.drift && (!I.drift || k.speed < 14)) {
        if (k.charge > 2.1) { k.boost = Math.max(k.boost, 1.35); if (k.isP) { sfx('boost'); yip(PITCH[k.c.id]); ui.flash('슈퍼 슬라이드 대시!', 0.8, 1); } }
        else if (k.charge > 1) { k.boost = Math.max(k.boost, 0.75); if (k.isP) sfx('boost'); }
        k.drift = 0; k.charge = 0;
      }
      let st = k.steer;
      if (k.drift) { st = k.dDir * lerp(0.55, 1.25, (clamp(I.steer * k.dDir, -1, 1) + 1) / 2); k.charge += dt * (0.75 + 0.5 * Math.abs(I.steer)); }
      const v = Math.abs(k.speed), Rt = (9 + 0.42 * v) * (1.2 - k.c.hdl * 0.05);
      let yawRate = (v / Rt) * Math.min(1, v / 6) * (k.drift ? 1.15 : 1) * (k.air ? 0.3 : 1) * (k.speed >= 0 ? 1 : -1);
      k.yawVel = lerp(k.yawVel || 0, -st * yawRate, clamp(dt * 9, 0, 1));
      k.h += k.yawVel * dt;
      // steering assist for thumbs: with no input, ease the heading along the track
      if (k.isP && inp.touch && G.assist && !k.drift && !k.air && k.speed > 6) {
        // look ahead along the track, keep the current line but pull back from the edges
        const la = Math.round((10 + k.speed * 0.45) / SEG), ti = wi(k.idx + la), keep = clamp(k.lat, -6, 6) * 0.7;
        const want = Math.atan2(CX[ti] + RX[ti] * keep - k.x, CZ[ti] + RZ[ti] * keep - k.z), err = wrapA(want - k.h);
        const w = Math.abs(I.steer) < 0.08 ? 2.2 : Math.abs(k.lat) > T.ROAD - 1 ? 0.8 : 0;
        k.h += err * Math.min(1, dt * w);
      }
    }
    const fx = Math.sin(k.h) * k.speed, fz = Math.cos(k.h) * k.speed, grip = k.air ? 0.6 : k.drift ? 3.2 : 9, gt = clamp(grip * dt, 0, 1);
    k.vx = lerp(k.vx, fx, gt); k.vz = lerp(k.vz, fz, gt);
    k.x += k.vx * dt; k.z += k.vz * dt;
    const prev = k.idx; T.project(k);
    if (Math.abs(k.lat) > T.WALL - 1) {
      const s = Math.sign(k.lat), i = k.idx, nx = RX[i] * s, nz = RZ[i] * s;
      k.x = CX[i] + RX[i] * s * (T.WALL - 1); k.z = CZ[i] + RZ[i] * s * (T.WALL - 1); k.lat = s * (T.WALL - 1);
      const vn = k.vx * nx + k.vz * nz, sp = Math.hypot(k.vx, k.vz) + 1e-3;
      if (vn > 0) {
        const hard = clamp(vn / sp, 0, 1);
        k.vx -= nx * vn * 1.15; k.vz -= nz * vn * 1.15; k.speed *= 1 - 0.45 * hard;
        k.h += wrapA(T.heading(i) - k.h) * Math.min(1, dt * (2 + 9 * hard)); k.yawVel = 0;
        if (hard > 0.2) { if (k.isP && k.speed > 12) { sfx('bump'); G.shake = Math.max(G.shake, 0.4 * hard); } k.drift = 0; }
        for (let n = 0; n < 3; n++) sparks.emit(k.x, k.y + 0.6, k.z, (Math.random() - 0.5) * 6, 2 + Math.random() * 3, (Math.random() - 0.5) * 6, 0.4, '#ffd27a');
      }
    }
    // vertical
    const g = groundY(k);
    k.vy -= 40 * dt; k.y += k.vy * dt;
    if (k.y <= g) {
      if (k.air && k.vy < -8) { for (let n = 0; n < 10; n++) smoke.emit(k.x + (Math.random() - 0.5) * 3, g + 0.3, k.z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 4, 1 + Math.random(), (Math.random() - 0.5) * 4, 0.9, '#d8cfc0', 0.5, -0.5); if (k.isP) { sfx('land'); G.shake = Math.max(G.shake, 0.5); buzz(25); } }
      k.y = g; k.air = false; k.vy = clamp((g - k.gPrev) / Math.max(dt, 1e-3), -30, 30);
    } else if (k.y - g > 0.3) k.air = true;
    k.gPrev = g;
    if (W.ramp && k.vy < 8 && k.y - groundY(k) < 2 && Math.abs(k.lat) < 7 && prev !== k.idx && wi(W.ramp.idx - prev + N / 2) - N / 2 >= 0 && wi(W.ramp.idx - k.idx + N / 2) - N / 2 < 0) { k.vy = Math.max(k.vy, 12 + k.speed * 0.08); k.air = true; k.boost = Math.max(k.boost, 0.6); if (k.isP) { sfx('boost'); bark(PITCH[k.c.id], 1); ui.flash('점프!', 0.6, 1); } }
    // laps
    if (prev > N * 0.8 && k.idx < N * 0.2) {
      k.lap++; if (k.lap >= 1) k.lapT.push(G.raceT - k.lapStart); k.lapStart = G.raceT;
      if (k.lap >= LAPS && !k.fin) { k.fin = true; k.finT = G.raceT; G.finishOrder.push(k); if (k.isP) playerFinish(); }
      else if (k.isP && k.lap >= 0) { if (k.lap === LAPS - 1) { ui.flash('마지막 랩!', 1.5, 1); sfx('lap'); } else if (k.lap > 0) { ui.flash('LAP ' + (k.lap + 1), 1, 1); sfx('lap'); } }
    } else if (prev < N * 0.2 && k.idx > N * 0.8) k.lap--;
    k.prog = k.lap + k.idx / N;
    // ---- agility ----
    const crossed = i => along(prev, i) > 0 && along(k.idx, i) <= 0;
    const hgt = k.y - groundY(k);
    for (const h of AG.hurdles) if (crossed(h.idx) && Math.abs(k.lat) < T.ROAD + 1.2) {
      if (hgt > 0.5) { k.boost = Math.max(k.boost, 0.45); if (k.isP) { sfx('ding'); ui.flash('허들 클리어!', 0.6, 1); } }
      else if (h.down <= 0) { h.down = 2.6; k.speed *= 0.5; k.spin = Math.max(k.spin, 0.35); if (k.isP) { sfx('clatter'); whine(PITCH[k.c.id]); ui.flash('허들에 걸렸어!', 0.8, 1); G.shake = 0.5; buzz(50); } else if (dist(k, G.player) < 40) sfx('clatter'); }
    }
    for (let pi = 0; pi < AG.poles.length; pi++) { const p = AG.poles[pi]; if (!crossed(p.idx)) continue;
      if (Math.abs(k.lat) < 0.9) { k.speed *= 0.7; p.wob = 0.35; k.weave = 0; if (k.isP) sfx('bump'); }
      else if (Math.abs(k.lat) < 4.6) { const sd = Math.sign(k.lat); k.weave = (pi === 0 || sd !== k.weaveSide) && (pi === 0 || k.weave === pi) ? k.weave + 1 : 0; k.weaveSide = sd;
        if (k.isP && k.weave > 1) ui.flash('위브 ' + k.weave + '/' + AG.poles.length, 0.35, 1);
        if (k.weave === AG.poles.length) { k.boost = Math.max(k.boost, 1.8); k.weave = 0; if (k.isP) { sfx('ding'); yip(PITCH[k.c.id]); ui.flash('위브 완벽!', 1.2, 1); } } }
      else k.weave = 0; }
    if (crossed(AG.hoop.idx) && Math.hypot(k.lat, k.y + 1.6 - AG.hoop.y) < AG.hoop.r) { k.boost = Math.max(k.boost, 1.5); if (k.isP) { sfx('ding'); ui.flash('타이어 통과!', 1, 1); G.shake = 0.3; } }
    if (crossed(AG.aframe.idx) && Math.abs(k.lat) < AG.aframe.w) { k.boost = Math.max(k.boost, 0.6); if (k.isP) ui.flash('A-프레임!', 0.6, 1); }
    { const tn = AG.tunnel, d = along(tn.i0, k.idx); if (d >= 0 && d <= tn.len) { const rel = k.lat - tn.lat;
        if (k.inTun) { if (Math.abs(rel) > tn.r - 0.9) { k.lat = tn.lat + Math.sign(rel) * (tn.r - 0.9); const i = k.idx; k.x = CX[i] + RX[i] * k.lat; k.z = CZ[i] + RZ[i] * k.lat; } }
        else if (d < 2 && Math.abs(rel) < tn.r - 0.6) { k.inTun = true; if (k.isP) ui.flash('터널!', 0.5, 1); }
        else if (Math.abs(rel) < tn.r + 0.8) { const sd = Math.sign(rel) || 1; k.lat = tn.lat + sd * (tn.r + 0.8); const i = k.idx; k.x = CX[i] + RX[i] * k.lat; k.z = CZ[i] + RZ[i] * k.lat; k.speed *= 0.97; } }
      else if (k.inTun) { k.inTun = false; if (d > tn.len && d < tn.len + 30) { k.boost = Math.max(k.boost, 0.9); if (k.isP) { sfx('ding'); ui.flash('터널 통과!', 0.8, 1); } } } }
    for (const tr of AG.treats) if (tr.t <= 0 && Math.hypot(tr.x - k.x, tr.z - k.z) < 2.1 && Math.abs(tr.y - k.y - 1.2) < 2.2) { tr.t = 6; if (k.treats < 10) k.treats++; if (k.isP) sfx('crunch'); }
    if (k.padCd <= 0 && !k.air) for (const [i, l] of W.pads) if (Math.abs(wi(k.idx - i + N / 2) - N / 2) < 4 / SEG && Math.abs(k.lat - l) < 3) { k.boost = Math.max(k.boost, 1); k.padCd = 1; if (k.isP) sfx('boost'); }
    if (!k.item && k.roll <= 0) for (const b of W.boxes) {
      if (b.t > 0) continue;
      if (Math.hypot(b.x - k.x, b.z - k.z) < 2.9 && Math.abs(b.y + 1.7 - k.y - 1) < 3) {
        b.t = 2.5; b.g.visible = false;
        for (let i = 0; i < 14; i++) sparks.emit(b.x, b.y + 1.7, b.z, (Math.random() - 0.5) * 10, 3 + Math.random() * 3, (Math.random() - 0.5) * 10, 0.7, ['#ff6f91', '#f2b630', '#35d6a0', '#7dd3fc'][i % 4]);
        k.item = rollItem(clamp(k.rank / 7 + (k.c.luck || 0), 0, 1)); k.cnt = k.item === 'treats' ? 3 : 1; k.roll = k.isP ? 1.1 : 0.5; k.aiItemT = 1 + Math.random() * 3;
        if (k.isP) ui.item(k); break;
      }
    }
    for (const m of muds) { if (m.age < 0.4 && m.own === k) continue; if (Math.hypot(m.x - k.x, m.z - k.z) < 2.7 && k.spin <= 0 && k.zoom <= 0 && !k.air) { hit(k, '진흙 철퍽!'); m.life = Math.min(m.life, 0.4); if (k.isP) sfx('splat'); for (let n = 0; n < 10; n++) smoke.emit(m.x, k.y + 0.4, m.z, (Math.random() - 0.5) * 6, 3 + Math.random() * 3, (Math.random() - 0.5) * 6, 0.7, '#5a3a1e', 0.9, 9); } }
    // fx
    const ch = Math.cos(k.h), sh = Math.sin(k.h), bx = k.x - sh * 1.6, bz = k.z - ch * 1.6;
    k.onRoad = onRoad;
    if (k.drift && k.speed > 10 && !k.air) {
      const colr = k.charge > 2.1 ? '#ff8a00' : k.charge > 1 ? '#4cc9ff' : '#fff6e0';
      for (const s of [-1, 1]) sparks.emit(bx + ch * s * 0.5, k.y + 0.25, bz - sh * s * 0.5, (Math.random() - 0.5) * 3 - sh * 4, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3 - ch * 4, 0.4, colr);
      if (Math.random() < 0.7) smoke.emit(bx, k.y + 0.4, bz, (Math.random() - 0.5) * 3, 1.4, (Math.random() - 0.5) * 3, 1.1, onRoad ? '#e8e2d6' : '#b9a684', 0.45, -0.5);
    }
    if ((k.boost > 0 || k.zoom > 0) && Math.random() < 0.95) {
      const zc = ['#ff6f91', '#f2b630', '#35d6a0', '#4cc9ff'];
      for (let n = 0; n < 1; n++) sparks.emit(k.x - sh * 1.9 + (Math.random() - 0.5) * 0.8, k.y + 1.2 + Math.random() * 1.4, k.z - ch * 1.9 + (Math.random() - 0.5) * 0.8, -k.vx * 0.25, 0.2, -k.vz * 0.25, 0.35, k.zoom > 0 ? zc[Math.random() * 4 | 0] : '#ffb347', 1, 0);
    }
  }
  // footfall from the animator: dust puffs and paw prints
  function footfall(k, p, leg) {
    if (k.isP) paw(surfaceOf(k), clamp(k.speed / 35, 0.35, 1));
    if (dist(k, G.player) > 70) return;
    const hard = k.drift || !k.onRoad || k.spin > 0;
    if (hard) for (let i = 0; i < 3; i++) dust.emit(p.x + (Math.random() - 0.5) * 0.5, k.y + 0.15, p.z + (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 2.5 - Math.sin(k.h) * 2, 0.8 + Math.random(), (Math.random() - 0.5) * 2.5 - Math.cos(k.h) * 2, 0.8, k.onRoad ? '#e0d8c8' : '#a89470', 0.5, -0.2);
    else if (Math.random() < 0.35) dust.emit(p.x, k.y + 0.1, p.z, (Math.random() - 0.5), 0.5, (Math.random() - 0.5), 0.5, '#d9d2c4', 0.18, -0.2);
    if (hard && k.speed > 6) skidAt(p.x, k.y, p.z, k.h);
  }

  function stepRemote(k, dt) {
    const n = k.net; if (!n) return;
    const age = Math.min((performance.now() - n.at) / 1000, 0.2), px = n.x + Math.sin(n.h) * n.speed * age, pz = n.z + Math.cos(n.h) * n.speed * age;
    const a = clamp(dt * 8, 0, 1); k.x = lerp(k.x, px, a); k.z = lerp(k.z, pz, a); k.y = lerp(k.y, n.y, a);
    k.h += wrapA(n.h - k.h) * a; k.speed = n.speed; k.vx = Math.sin(k.h) * k.speed; k.vz = Math.cos(k.h) * k.speed; k.vy = 0;
    k.drift = n.f & 1 ? 1 : 0; k.dDir = n.f & 2 ? 1 : -1; k.air = !!(n.f & 4); k.boost = n.f & 8 ? 0.2 : 0; k.zoom = n.f & 16 ? 0.2 : 0; k.spin = n.f & 32 ? 0.2 : 0; k.spinA = k.spin ? k.spinA + dt * 13 : 0;
    k.steer = lerp(k.steer, clamp(wrapA(n.h - (k.ph ?? n.h)) * -20, -1, 1), a); k.ph = n.h;
    T.project(k); k.lap = n.lap; k.prog = n.prog; k.treats = n.tr || 0;
    if (n.fin && !k.fin) { k.fin = true; k.finT = n.fin; G.finishOrder.push(k); }
    k.onRoad = Math.abs(k.lat) < T.ROAD + 1.2;
  }
  // compact network state of a locally simulated kart
  G.packKart = k => [Math.round(k.x * 10) / 10, Math.round(k.z * 10) / 10, Math.round(k.y * 10) / 10, Math.round(k.h * 1000) / 1000, Math.round(k.speed * 10) / 10,
    (k.drift ? 1 : 0) | (k.dDir > 0 ? 2 : 0) | (k.air ? 4 : 0) | (k.boost > 0 ? 8 : 0) | (k.zoom > 0 ? 16 : 0) | (k.spin > 0 ? 32 : 0), k.lap, Math.round(k.prog * 10000) / 10000, k.fin ? Math.round(k.finT * 100) / 100 : 0, k.treats];
  G.unpackKart = (k, a) => { if (!Array.isArray(a) || a.length < 10) return; const [x, z, y, h, speed, f, lap, prog, fin, tr] = a.map(Number); if (![x, z, y, h, speed].every(Number.isFinite)) return; const first = !k.net; k.net = { x, z, y, h, speed, f, lap, prog, fin, tr, at: performance.now() }; if (first) { k.x = x; k.z = z; k.y = y; k.h = h; } };
  function collide() {
    const K = G.karts;
    for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) {
      const a = K[i], b = K[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d < 2.8 && d > 0.001 && Math.abs(a.y - b.y) < 2) {
        const nx = dx / d, nz = dz / d, p = (2.8 - d) * (a.remote || b.remote ? 0.6 : 0.3); if (!a.remote) { a.x -= nx * p; a.z -= nz * p; } if (!b.remote) { b.x += nx * p; b.z += nz * p; }
        if (a.zoom > 0 && b.zoom <= 0) hit(b, '우다다에 쾅!'); else if (b.zoom > 0 && a.zoom <= 0) hit(a, '우다다에 쾅!');
        else { const t = (a.speed - b.speed) * 0.08; if (!a.remote) a.speed -= t; if (!b.remote) b.speed += t; if ((a.isP || b.isP) && Math.abs(t) > 0.5) sfx('bump'); }
      }
    }
  }
  function stepItems(dt, t) {
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i]; b.life -= dt; b.age += dt; b.idx += (b.sp * dt) / SEG;
      let tl = 0; if (b.tgt && !b.tgt.fin) { const gap = wi(b.tgt.idx - wi(Math.floor(b.idx)) + N / 2) - N / 2; if (gap < 60 / SEG && gap > -4) tl = b.tgt.lat; }
      b.lat = lerp(b.lat, tl, clamp(dt * 2.5, 0, 1));
      const [x, y, z] = T.at(b.idx, b.lat); b.m.position.set(x, y + 0.9 + Math.abs(Math.sin(b.age * 9)) * 1.3, z); b.m.rotation.x += dt * 15;
      let done = b.life <= 0;
      for (const k of G.karts) { if (k === b.own && b.age < 0.6) continue; if (Math.hypot(k.x - x, k.z - z) < 2.5 && Math.abs(k.y - y) < 3) { if (!b.visualOnly) hit(k, '테니스공에 맞았다!'); done = true; break; } }
      if (done) { scene.remove(b.m); balls.splice(i, 1); }
    }
    for (let i = muds.length - 1; i >= 0; i--) { const m = muds[i]; m.life -= dt; m.age += dt; m.m.scale.setScalar(Math.max(Math.min(m.age * 4, 1) * (m.life < 1 ? Math.max(m.life, 0) : 1), 0.01)); if (m.life <= 0) { scene.remove(m.m); muds.splice(i, 1); } }
    for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i]; r.t += dt; r.m.position.set(r.k.x, r.k.y + 1, r.k.z); r.m.scale.setScalar(1 + r.t * 36); r.m.material.opacity = Math.max(0, 0.8 - r.t * 1.6); if (r.t > 0.5) { scene.remove(r.m); rings.splice(i, 1); } }
    for (const b of W.boxes) { if (b.t > 0) { b.t -= dt; if (b.t <= 0) b.g.visible = true; } b.g.rotation.y += dt * 1.4; b.g.rotation.x = Math.sin(t * 2 + b.x) * 0.3; b.g.position.y = b.y + 1.7 + Math.sin(t * 3 + b.z) * 0.25; b.p.rotation.y -= dt * 3; }
  }
  function ranks() {
    const live = G.karts.filter(k => !k.fin).sort((a, b) => b.prog - a.prog);
    G.finishOrder.concat(live).forEach((k, i) => (k.rank = i));
    const lead = G.finishOrder[0] || live[0];
    if (lead && lead.ci !== G.leader && G.state === 'race' && W.setScreen) { G.leader = lead.ci; W.setScreen(`선두: ${lead.c.name}`, lead.c.breed + ` · LAP ${clamp(lead.lap + 1, 1, LAPS)}/${LAPS}`); }
  }
  function rubber() {
    const dm = DIFF[G.diff].ai, P = G.player;
    for (const k of G.karts) {
      if (k.isP) { k.rb = 1; continue; }
      const gap = (k.prog - P.prog) * LEN; let r = dm * k.skill;
      if (gap > 30) r *= lerp(1, 0.9, clamp((gap - 30) / 120, 0, 1)); else if (gap < -30) r *= lerp(1, 1.1, clamp((-gap - 30) / 150, 0, 1));
      if (P.fin) r = dm; if (G.mp) r = dm * k.skill; k.rb = r;
    }
  }
  function playerFinish() { const p = G.player; for (let i = 0; i < 160; i++) sparks.emit(p.x + (Math.random() - 0.5) * 8, p.y + 6 + Math.random() * 4, p.z + (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6, 2.5 + Math.random(), ['#ff6f91', '#f2b630', '#35d6a0', '#4cc9ff', '#ffffff'][i % 5], 1, 3); G.orbit = 0; sfx('finish'); cheer(1.4); if (G.player.rank === 0) setTimeout(() => howl(PITCH[G.player.c.id]), 600); else setTimeout(() => bark(PITCH[G.player.c.id], 3), 500); ui.flash(G.player.rank === 0 ? '우승이다 멍!' : '골인!', 3); G.resultT = 3.5; G.state = 'finished'; }

  function placeKart(k, dt, t) {
    const v = k.v, r = v.root;
    r.position.set(k.x, k.y, k.z);
    k.visYaw = lerp(k.visYaw || 0, k.drift ? -k.dDir * 0.42 : 0, clamp(dt * 7, 0, 1));
    r.rotation.y = k.h + k.visYaw + k.spinA;
    const slope = T.SLOPE[k.idx] * Math.cos(wrapA(k.h - T.heading(k.idx)));
    const pt = k.air ? clamp(-k.vy * 0.02, -0.3, 0.3) : -Math.atan(slope);
    k.pitch = lerp(k.pitch, pt, clamp(dt * 8, 0, 1));
    r.rotation.x = k.pitch;
    r.scale.setScalar(v.baseScale * lerp(r.scale.x / v.baseScale, k.zoom > 0 ? 1.18 : 1, 0.15));
    const mode = G.state === 'countdown' ? 'ready' : k.fin && k.speed < 8 ? 'celebrate' : 'run';
    animateRunner(v, { speed: k.speed, steer: k.steer, air: k.air, vy: k.vy, drift: !!k.drift, dDir: k.dDir, boost: k.boost > 0 || k.zoom > 0, spin: k.spin, mode, t }, dt, (p, leg) => footfall(k, p, leg));
    if (k.isP) { const n = Math.floor(v.st.phase); if (n !== k.pantN) { k.pantN = n; if (k.speed > 8 && !k.air) pant(clamp(k.speed / 45, 0, 1) * (0.6 + Math.min(G.raceT / 60, 0.6)), PITCH[k.c.id]); } }
    v.label.position.set(k.x, k.y + 5.0, k.z); { const dc = camera.position.distanceTo(v.label.position); v.label.visible = !k.isP && dc > 14 && dc < 110; }
  }

  // ---------- camera ----------
  const tmpV = new THREE.Vector3();
  function updateCamera(dt, t) {
    if (G.state === 'menu') {
      const P = W.podium, a = t * 0.18 + 0.6, v = KV[G.sel];
      if (v && v.label) { v.root.visible = true; { const d0 = ui.menuDist(), an = P.ry - Math.PI / 2 + Math.sin(a) * 0.45; v.root.rotation.set(0, Math.atan2(-Math.sin(an), -Math.cos(an)) + 0.55 + Math.sin(t * 0.35) * 0.45, 0); } animateRunner(v, { speed: 0, steer: 0, air: false, vy: 0, drift: false, dDir: 0, boost: false, spin: 0, mode: 'idle', t }, dt); v.fur.setLayers(R.q.fur); }
      const d = ui.menuDist(), ang = P.ry - Math.PI / 2 + Math.sin(a) * 0.45, ox = Math.sin(ang), oz = Math.cos(ang);
      camera.position.set(P.x - ox * d, P.y + d * 0.22 + 1.4, P.z - oz * d);
      camera.lookAt(P.x, P.y + 1.9, P.z);
      ui.menuOffset(camera);
      R.follow(P.x, P.y, P.z);
      return;
    }
    camera.clearViewOffset();
    const p = G.player;
    G.camYaw += wrapA(p.h + (p.visYaw || 0) * 0.4 - G.camYaw) * clamp(dt * 3.2, 0, 1);
    const fast = p.boost > 0 || p.zoom > 0 ? 1 : 0, spf = clamp(Math.abs(p.speed) / 45, 0, 1);
    G.camBack = lerp(G.camBack || 8, 7.8 + spf * 1.0 + fast * 1.0, clamp(dt * 2, 0, 1));
    const back = G.camBack, up = 3.3 + spf * 0.25;
    if (G.state === 'finished' || G.state === 'results') {
      G.orbit += dt * 0.35; const a = p.h + Math.PI * 0.85 + G.orbit, r = 9;
      tmpV.set(p.x + Math.sin(a) * r, p.y + 3.2, p.z + Math.cos(a) * r);
      camera.position.lerp(tmpV, clamp(dt * 3, 0, 1)); camera.lookAt(p.x, p.y + 2, p.z);
      camera.fov = lerp(camera.fov, 55, 0.05); camera.updateProjectionMatrix(); R.follow(p.x, p.y, p.z); return;
    }
    tmpV.set(p.x - Math.sin(G.camYaw) * back, p.y + up, p.z - Math.cos(G.camYaw) * back);
    const gy = W.heightAt(tmpV.x, tmpV.z) + 1.2; if (tmpV.y < gy) tmpV.y = gy;
    if (G.state === 'countdown') {
      const e = 1 - Math.pow(1 - clamp(G.cdT / 2.7, 0, 1), 3), a = G.camYaw + Math.PI * (1 - e) * 0.95, r = lerp(14, back, e);
      camera.position.set(p.x - Math.sin(a) * r, p.y + lerp(4, up, e), p.z - Math.cos(a) * r);
    } else camera.position.lerp(tmpV, clamp(dt * 6, 0, 1));
    G.shake = Math.max(0, G.shake - dt * 2.5);
    const sk = G.shake * G.shake * 0.2;
    if (sk > 0.001) { camera.position.x += (Math.random() - 0.5) * sk; camera.position.y += (Math.random() - 0.5) * sk; }
    if (!G.look) G.look = new THREE.Vector3(p.x, p.y + 2, p.z);
    G.look.lerp(tmpV.set(p.x + Math.sin(G.camYaw) * 6, p.y + 2.1, p.z + Math.cos(G.camYaw) * 6), clamp(dt * 10, 0, 1));
    camera.lookAt(G.look);
    G.camRoll = lerp(G.camRoll, -p.steer * 0.018 * spf, clamp(dt * 3, 0, 1));
    camera.rotateZ(G.camRoll);
    const portrait = innerWidth < innerHeight, tf = (portrait ? 76 : 62) + fast * 7 + spf * 6;
    camera.fov = lerp(camera.fov, tf, clamp(dt * 2.5, 0, 1)); camera.updateProjectionMatrix();
    R.follow(p.x, p.y, p.z);
  }

  // big furry props: only draw their shells when the camera is near enough to see fur
  const wp = new THREE.Vector3();
  function cullProps() {
    for (const f of W.fur) { f.getWorldPosition(wp); const s = f.parent ? f.parent.scale.x : 1; f.visible = R.q.fur > 0 && camera.position.distanceTo(wp) < f.userData.U.uFade.value + s * 2; }
  }
  // ---------- main step ----------
  G.step = (dt, t) => {
    W.update(dt, t);
    sparks.update(dt); smoke.update(dt); dust.update(dt);
    { const lead = G.karts.length && G.state !== 'menu' ? G.karts.find(k => k.rank === 0) : null; AG.update(dt, t, lead ? lead.idx : null, G.player && G.state !== 'menu' ? G.player.idx : null); }
    if (G.state === 'menu') { updateCamera(dt, t); cullProps(); return null; }
    if (G.paused) return null;
    if (G.state === 'countdown') {
      G.cdT += dt; const n = Math.floor(G.cdT);
      if (n !== G.cdShown && n < 3) { G.cdShown = n; ui.flash(String(3 - n), 0.9); whistle(false); W.setLights(n + 1); }
      if (G.cdT >= 3) {
        G.state = 'race'; G.cdShown = -1; ui.flash('출발!', 0.9); whistle(true); cheer(1.2); W.setLights(4);
        if (G.startPress >= 2 && G.startPress < 2.85) { G.player.boost = 1.1; sfx('boost'); } else if (G.startPress >= 0 && G.startPress < 1) G.player.spin = 0.6;
      }
      ambience(0, 1);
    }
    if (G.state === 'race' || G.state === 'finished' || G.state === 'results') {
      G.raceT += dt; rubber(); for (const k of G.karts) { if (k.remote) stepRemote(k, dt); else stepKart(k, dt); } collide(); stepItems(dt, t); ranks();
      const p = G.player, along = p.vx * TX[p.idx] + p.vz * TZ[p.idx];
      G.wrongT = along < -4 ? G.wrongT + dt : 0; if (G.wrongT > 1) ui.flash('역주행!', 0.6, 1);
      if (G.state === 'finished') { G.resultT -= dt; const humansDone = !G.mp || G.karts.every(k => !k.remote || k.fin || !k.net) || G.resultT < -25; if (G.resultT <= 0 && humansDone) { G.state = 'results'; ui.results(); } }
      ambience(p.speed, T.ZONE[p.idx] === 0 ? 1 - clamp(Math.abs(p.lat + 10) / 60, 0, 1) : 0);
      if (W.crowd) W.crowd.uCheer.value = lerp(W.crowd.uCheer.value, 1, dt);
    } else stepItems(dt, t);
    for (const k of G.karts) placeKart(k, dt, t);
    // fur only close to the camera
    const fq = R.q.fur;
    { const nmax = R.qKey === 'high' ? 8 : R.qKey === 'mid' ? 3 : 0, ds = G.karts.map(k => [camera.position.distanceTo(k.v.root.position), k]).sort((a, b) => a[0] - b[0]); ds.forEach(([d, k], i) => k.v.fur.setLayers(i < nmax && d < 22 ? fq : 0)); }
    updateCamera(dt, t);
    cullProps();
    const p = G.player; return { speed: G.state === 'race' ? clamp(Math.abs(p.speed) / 55, 0, 1) : 0, boost: G.state === 'race' && (p.boost > 0 || p.zoom > 0) ? 1 : 0 };
  };
  G.AG = AG; G.PITCH = PITCH;
  G.showcase = showcase; G.setupRace = setupRace; G.ITEMS = ITEMS; G.IKEYS = IKEYS;
  return G;
}
