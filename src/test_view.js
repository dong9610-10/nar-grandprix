import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
const q = new URLSearchParams(location.search);
const W = 900, H = 340;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, H); document.body.appendChild(r.domElement);
r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene(); scene.background = new THREE.Color('#cfd6dc');
scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
const sun = new THREE.DirectionalLight('#fff', 2); sun.position.set(3, 5, 4); scene.add(sun);
new GLTFLoader().load(q.get('f'), g => {
  const root = g.scene; scene.add(root); root.updateMatrixWorld(true);
  let nMesh = 0, nSkin = 0, nTri = 0, mats = new Set();
  root.traverse(o => { if (o.isMesh) { nMesh++; if (o.isSkinnedMesh) nSkin++; nTri += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => mats.add(m)); } });
  const bb = new THREE.Box3().setFromObject(root), c = bb.getCenter(new THREE.Vector3()), s = bb.getSize(new THREE.Vector3());
  const R = Math.max(s.x, s.y, s.z) * 0.62;
  const cam = new THREE.PerspectiveCamera(30, W / 3 / H, R * 0.05, R * 50);
  r.setScissorTest(true);
  const views = [[1, 0.25, 0], [0, 0.2, 1], [0.7, 0.35, 0.7]];
  views.forEach((v, i) => {
    const d = new THREE.Vector3(...v).normalize();
    cam.position.copy(c).addScaledVector(d, R / Math.tan(15 * Math.PI / 180) * 1.05); cam.lookAt(c);
    r.setViewport(i * W / 3, 0, W / 3, H); r.setScissor(i * W / 3, 0, W / 3, H); r.render(scene, cam);
  });
  window.info = { nMesh, nSkin, nTri: Math.round(nTri), mats: mats.size, anims: g.animations.length, size: [s.x, s.y, s.z].map(v => +v.toFixed(2)), maps: [...mats].filter(m => m.map).length };
  window.done = true;
}, undefined, e => { window.info = { err: String(e) }; window.done = true; });
