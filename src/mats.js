import * as THREE from 'three';
import { canvas, tex, normalFromHeight } from './util.js';

// Shell-fur: one instanced draw per dog; each instance is a shell pushed out along the normal.
export function furMesh(geo, { len = 0.04, layers = 12, den = 60, fade = 32 }) {
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color', 'fur', 'uv']) if (geo.attributes[k]) g.setAttribute(k, geo.attributes[k]);
  g.setIndex(geo.index);
  const L = new Float32Array(layers); for (let i = 0; i < layers; i++) L[i] = (i + 1) / layers;
  g.setAttribute('aLayer', new THREE.InstancedBufferAttribute(L, 1));
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  g.boundingSphere = geo.boundingSphere.clone(); g.boundingSphere.radius += len * 2;
  const U = { uFurLen: { value: len }, uDensity: { value: den }, uFade: { value: fade }, uWind: { value: 0 } };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.55 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'attribute float aLayer;\nattribute float fur;\nuniform float uFurLen;\nuniform float uWind;\nvarying vec3 vBase;\nvarying float vLayer;\n' +
      s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vBase = position; vLayer = aLayer;
      float fl = uFurLen * fur * aLayer;
      transformed += normal * fl;
      transformed.y -= fl * aLayer * 0.45;
      transformed.z -= fl * aLayer * uWind;`);
    s.fragmentShader = 'uniform float uDensity;\nuniform float uFade;\nvarying vec3 vBase;\nvarying float vLayer;\nfloat fh(vec3 p){p=fract(p*0.3183099+0.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}\n' +
      s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 q = vBase * uDensity; vec3 cl = floor(q); vec3 f = fract(q) - 0.5;
        float h = fh(cl); float r = length(f.xy + f.yz * 0.5);
        float L = vLayer;
        if (L > h * 0.9 + 0.1) discard;
        if (r > 0.75 * (1.0 - 0.8 * L / (h * 0.9 + 0.12))) discard;
        if (length(vViewPosition) > uFade) discard;
        diffuseColor.rgb *= mix(0.78, 1.04, L);
      }`);
  };
  m.customProgramCacheKey = () => 'fur-v1';
  const im = new THREE.InstancedMesh(g, m, layers);
  im.castShadow = false; im.receiveShadow = true; im.userData.U = U; im.userData.max = layers;
  return im;
}

export const M = {};
export function initMaterials() {
  // tyre tread
  const tread = canvas(256, 64, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1a1a1a'; g.lineWidth = 7;
    for (let x = -32; x < w + 32; x += 32) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 16, h / 2); g.lineTo(x, h - 8); g.stroke(); }
  });
  M.tread = tex(normalFromHeight(tread, 3), { srgb: false, rep: [10, 1] });
  M.rubber = new THREE.MeshStandardMaterial({ color: '#1d1c21', roughness: 0.86, normalMap: M.tread, normalScale: new THREE.Vector2(0.9, 0.9) });
  M.chrome = new THREE.MeshStandardMaterial({ color: '#e6e9ef', metalness: 1, roughness: 0.14 });
  M.darkMetal = new THREE.MeshStandardMaterial({ color: '#3a3b42', metalness: 0.85, roughness: 0.35 });
  M.plastic = new THREE.MeshStandardMaterial({ color: '#24212a', roughness: 0.55 });
  M.paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.3, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 });
  M.eye = new THREE.MeshPhysicalMaterial({ color: '#3a1f0e', roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.35 });
  M.pupil = new THREE.MeshPhysicalMaterial({ color: '#020101', roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.35 });
  M.nose = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.35, envMapIntensity: 0.4 });
  M.fabric = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.95, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ffffff') });
  M.leather = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  M.gold = new THREE.MeshStandardMaterial({ color: '#f0c14b', metalness: 1, roughness: 0.22 });
  M.glass = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.04, metalness: 0.3, clearcoat: 1, transparent: true, opacity: 0.88 });
  M.headlight = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff6d8', emissiveIntensity: 12, roughness: 0.2 });
  M.taillight = new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff1a1a', emissiveIntensity: 9, roughness: 0.3 });
  return M;
}
export function dogSolid(c) {
  return new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.85, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color(c.sheen).multiplyScalar(0.6), envMapIntensity: 0.6 });
}
