import * as THREE from 'three';
import { createRenderer } from './render.js';
import { initMaterials } from './mats.js';
import { buildKart, buildDog } from './kart.js';
import { CHARS } from './dogs.js';
const R = createRenderer(document.getElementById('c'));
R.setQuality(new URLSearchParams(location.search).get('q') || 'high');
initMaterials();
const g = new THREE.Mesh(new THREE.CircleGeometry(30, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6f9e4a', roughness: 1 })); g.receiveShadow = true; R.scene.add(g);
const run = gen => { let r; while (!(r = gen.next()).done); return r.value; };
const sel = +(new URLSearchParams(location.search).get('i') || 0);
const k = run(buildKart(CHARS[sel], sel)); R.scene.add(k.root); k.root.rotation.y = 0.6;
const view = new URLSearchParams(location.search).get('v') || 'a';
if (view === 'face') { R.camera.position.set(0.9, 2.65, 2.9); R.camera.lookAt(0, 2.35, 0.2); R.camera.fov = 30; }
else { R.camera.position.set(4.5, 3.2, 6.5); R.camera.lookAt(0, 1.1, 0); R.camera.fov = 40; }
if (view === 'face') k.root.rotation.y = 0.25;
R.camera.updateProjectionMatrix(); R.resize(); R.follow(0, 0, 0);
k.fur.count = R.q.fur;
R.render(); window.done = true;
