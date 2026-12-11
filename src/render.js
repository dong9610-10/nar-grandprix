import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

export const QUALITY = {
  low: { n: '낮음', pr: 1, shadow: 1024, bloom: false, ao: false, fur: 0, grass: 0.35, msaa: 0, furDogs: 0 },
  mid: { n: '보통', pr: 1.25, shadow: 2048, bloom: true, ao: false, fur: 5, grass: 0.6, msaa: 2, furDogs: 2 },
  high: { n: '높음', pr: 1.5, shadow: 2048, bloom: true, ao: false, fur: 8, grass: 1, msaa: 4, furDogs: 3 },
};

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uSpeed: { value: 0 }, uBoost: { value: 0 }, uVig: { value: 0.34 }, uSat: { value: 1.16 }, uTime: { value: 0 },
    uSun: { value: new THREE.Vector2(0.5, 0.5) }, uSunOn: { value: 0 }, uAspect: { value: 1 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float uSpeed;uniform float uBoost;uniform float uVig;uniform float uSat;uniform float uTime;uniform vec2 uSun;uniform float uSunOn;uniform float uAspect;varying vec2 vUv;
  float hash(float n){return fract(sin(n)*43758.5453);}
  void main(){
    vec2 c=vUv-0.5; float r=length(c);
    float blur=uSpeed*0.35+uBoost*0.9;
    vec4 base=texture2D(tDiffuse,vUv); vec4 col=base;
    float em=smoothstep(0.12,0.5,r);
    if(blur>0.001 && em>0.0){ vec4 acc=vec4(0.0); for(int i=0;i<6;i++){ float s=1.0-blur*0.019*float(i); acc+=texture2D(tDiffuse,0.5+c*s);} col=mix(base,acc/6.0,em); }
    // chromatic fringe at the edges when boosting
    float ca=uBoost*0.006*smoothstep(0.2,0.6,r);
    if(ca>0.0){ col.r=texture2D(tDiffuse,vUv+c*ca).r; col.b=texture2D(tDiffuse,vUv-c*ca).b; }
    // anime speed lines
    float lines=clamp(uSpeed*1.4-0.55,0.0,1.0)*0.6+uBoost*0.7;
    if(lines>0.0){ float a=atan(c.y,c.x); float id=floor(a*48.0); float h=hash(id+floor(uTime*14.0)*7.13);
      float w=smoothstep(0.86,1.0,h)*smoothstep(0.24,0.62,r)*(0.5+0.5*sin(r*40.0-uTime*60.0+h*20.0)); col.rgb+=vec3(w*lines*1.6); }
    // sun glare + ghosts, only when the sun disc itself is on screen and unoccluded
    if(uSunOn>0.0){
      float lum=dot(texture2D(tDiffuse,uSun).rgb,vec3(0.3,0.6,0.1)); float vis=uSunOn*smoothstep(4.0,14.0,lum);
      vec2 d=(vUv-uSun)*vec2(uAspect,1.0); float g=exp(-length(d)*5.0)*0.9+exp(-abs(d.y)*90.0)*exp(-abs(d.x)*3.0)*0.5;
      col.rgb+=vec3(1.0,0.82,0.6)*g*vis*1.1;
      vec2 axis=vec2(0.5)-uSun;
      for(int i=1;i<4;i++){ float f=float(i)*0.17; vec2 gp=uSun+axis*f; float gd=length((vUv-gp)*vec2(uAspect,1.0)); float rr=0.012+0.012*float(i);
        col.rgb+=vec3(0.6+0.1*float(i),0.75,1.0-0.12*float(i))*smoothstep(rr,rr*0.5,gd)*0.12*vis; }
    }
    float l=dot(col.rgb,vec3(0.2126,0.7152,0.0722)); col.rgb=max(mix(vec3(l),col.rgb,uSat),0.0);
    col.rgb*=mix(vec3(0.97,0.99,1.04),vec3(1.03,1.0,0.96),smoothstep(0.15,0.75,l));
    { vec3 c1=clamp(col.rgb,0.0,1.0); col.rgb+=(c1*c1*(3.0-2.0*c1)-c1)*0.15; }
    col.rgb*=1.0-uVig*dot(c,c)*1.8;
    col.rgb+=(hash(dot(vUv,vec2(12.9898,78.233))+uTime)-0.5)*0.015;
    gl_FragColor=col;
  }`,
};

export function createRenderer(canvas) {
  // Try the fast GPU first, then the browser's default and a low-power context: some laptops and locked-down browsers
  // refuse a 'high-performance' request but grant an ordinary one. If none works, WebGL itself is unavailable here.
  let renderer = null, lastErr = null;
  for (const opt of [{ powerPreference: 'high-performance' }, { powerPreference: 'default' }, { powerPreference: 'low-power', precision: 'mediump' }]) {
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, ...opt }); break; } catch (e) { lastErr = e; console.warn('[나르 그랑프리] WebGL context failed with', opt, e); }
  }
  if (!renderer) { const e = new Error('WEBGL_CONTEXT: ' + (lastErr && lastErr.message || 'unavailable')); e.code = 'webgl'; throw e; }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.54;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(66, 1, 0.3, 5200);

  // physically based sky + image based lighting from it
  const sky = new Sky(); sky.scale.setScalar(4500);
  const su = sky.material.uniforms;
  su.turbidity.value = 3.4; su.rayleigh.value = 2.4; su.mieCoefficient.value = 0.006; su.mieDirectionalG.value = 0.86;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 24), THREE.MathUtils.degToRad(212));
  su.sunPosition.value.copy(sunDir);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); envScene.add(sky);
  const env = pmrem.fromScene(envScene, 0.02).texture;
  // the sky never changes: bake it once into a cube map instead of running the scattering shader on every pixel each frame
  const skyRT = new THREE.WebGLCubeRenderTarget(768, { type: THREE.HalfFloatType, generateMipmaps: false });
  new THREE.CubeCamera(1, 5000, skyRT).update(renderer, envScene);
  scene.background = skyRT.texture; scene.environment = env;
  scene.fog = new THREE.Fog('#d3d9dc', 340, 1800);
  scene.add(new THREE.HemisphereLight('#cfe6ff', '#5d7a3a', 0.35));
  const sun = new THREE.DirectionalLight('#ffd6a8', 4.8);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 420 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035;
  scene.add(sun, sun.target);

  let composer = null, passes = {}, q = QUALITY.mid, qKey = 'mid', prScale = 1;
  function build() {
    if (composer) { composer.dispose(); composer = null; }
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, q.pr) * prScale);
    renderer.setSize(w, h, false);
    sun.shadow.mapSize.set(q.shadow, q.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    if (!q.bloom && !q.ao) { passes = {}; return; }
    const pr = renderer.getPixelRatio();
    const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: q.msaa });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    if (q.ao) { const ao = new GTAOPass(scene, camera, w, h); ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.6, thickness: 1.5, scale: 1.1 }); ao.blendIntensity = 0.85;
      const ov = ao.overrideVisibility.bind(ao);
      ao.overrideVisibility = function () { ov(); scene.traverse(o => { if (o.isSprite || (o.material && o.material.transparent && !o.material.alphaTest)) o.visible = false; }); };
      composer.addPass(ao); passes.ao = ao; }
    if (q.bloom) { const b = new UnrealBloomPass(new THREE.Vector2(w, h), 0.28, 0.5, 7.5); composer.addPass(b); passes.bloom = b; }
    const grade = new ShaderPass(GradeShader); composer.addPass(grade); passes.grade = grade;
    composer.addPass(new OutputPass());
  }
  function setQuality(k, scale = 1) { qKey = k; q = QUALITY[k]; prScale = scale; build(); }
  function resize() {
    const w = innerWidth, h = innerHeight; camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h, false); if (composer) composer.setSize(w, h);
  }
  const sp = new THREE.Vector3(), clock = { t: 0 };
  function render(fx) {
    if (!composer) { renderer.render(scene, camera); return; }
    const u = passes.grade.uniforms; clock.t += 1 / 60;
    const tgtS = fx ? fx.speed : 0, tgtB = fx ? fx.boost : 0;
    u.uSpeed.value += (tgtS - u.uSpeed.value) * 0.1; u.uBoost.value += (tgtB - u.uBoost.value) * 0.12; u.uTime.value = clock.t; u.uAspect.value = camera.aspect;
    sp.copy(sunDir).multiplyScalar(3000).add(camera.position).project(camera);
    const on = sp.z < 1 && Math.abs(sp.x) < 1.05 && Math.abs(sp.y) < 1.05;
    u.uSunOn.value = on ? 1 : 0; u.uSun.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5);
    composer.render();
  }
  function follow(x, y, z) {
    sun.position.set(x + sunDir.x * 200, y + sunDir.y * 200, z + sunDir.z * 200);
    sun.target.position.set(x, y, z);
  }
  setQuality('mid');
  return { get prScale() { return prScale; }, renderer, scene, camera, sun, sunDir, env, setQuality, resize, render, follow, get q() { return q; }, get qKey() { return qKey; } };
}
