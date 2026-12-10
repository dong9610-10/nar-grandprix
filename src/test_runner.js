import * as THREE from 'three';
import { createRenderer } from './render.js';
import { initMaterials } from './mats.js';
import { buildRunner, animateRunner } from './runner.js';
import { CHARS } from './dogs.js';
const q = new URLSearchParams(location.search);
const R = createRenderer(document.getElementById('c'));
R.setQuality(q.get('q') || 'mid');
initMaterials();
const g = new THREE.Mesh(new THREE.CircleGeometry(60, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6f9e4a', roughness: 1 })); g.receiveShadow = true; R.scene.add(g);
const run = gen => { let r; while (!(r = gen.next()).done); return r.value; };
const ids = (q.get('i') || '0').split(',').map(Number);
const rigs = ids.map((i, k) => { const r = run(buildRunner(CHARS[i])); r.root.position.set((k - (ids.length - 1) / 2) * 4.2, 0, 0); R.scene.add(r.root); r.fur.setLayers(R.q.fur); return r; });
const mode = q.get('m') || 'run', speed = +(q.get('s') || 40), view = q.get('v') || 'side';
const yaw = +(q.get('yaw') || 0);
rigs.forEach(r => r.root.rotation.y = yaw);
const W = ids.length * 4.2;
if (view === 'side') { R.camera.position.set(0, 2.2, Math.max(9, W * 1.1)); R.camera.lookAt(0, 1.6, 0); R.camera.fov = 40; R.camera.position.x = 0; R.camera.position.z = 0; R.camera.position.set(Math.max(9, W * 1.1), 2.4, 0); R.camera.lookAt(0, 1.5, 0); }
else if (view === 'front') { R.camera.position.set(0, 2.6, 7.5); R.camera.lookAt(0, 2, 0); R.camera.fov = 40; }
else { R.camera.position.set(-5, 3.4, -7); R.camera.lookAt(0, 1.6, 0); R.camera.fov = 45; }
R.camera.updateProjectionMatrix(); R.resize(); R.follow(0, 0, 0);
const phase = +(q.get('p') || 0);
rigs.forEach(r => { r.st.phase = phase; });
let t = 0; const st = { speed, steer: +(q.get('steer') || 0), air: q.get('air') === '1', vy: 0, drift: q.get('drift') === '1', dDir: 1, boost: 0, spin: 0, mode, t: 0 };
for (let f = 0; f < 90; f++) { t += 1 / 60; st.t = t; rigs.forEach(r => animateRunner(r, st, 1 / 60)); }
rigs.forEach(r => { r.st.phase = phase; st.t = t; animateRunner(r, st, 0.0001); });
R.render(); window.done = true;
