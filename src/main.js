import * as THREE from 'three';
import { createRenderer, QUALITY } from './render.js';
import { initMaterials } from './mats.js';
import { buildRunner } from './runner.js';
import { loadGLB, buildRunnerFromGLB } from './glbdog.js';
import { buildWorld } from './world.js';
import { CHARS } from './dogs.js';
import { createGame, DIFF, LAPS, ITEMS } from './game.js';
import * as T from './track.js';
import { initAudio, sfx, bark, setMuted, isMuted } from './audio.js';
import { clamp } from './util.js';
import { createMP } from './mp.js';

{
  const $ = s => document.querySelector(s);
  const isTouch = matchMedia('(pointer:coarse)').matches;
  document.body.classList.toggle('touch', isTouch);
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('nargp2') || '{}'); } catch (e) { }
  const hot = window.claude?.hot?.data;
  if (hot && typeof hot === 'object') saved = { ...saved, ...hot };
  let sel = saved.sel >= 0 && saved.sel < 8 ? saved.sel : 0, diff = DIFF[saved.diff] ? saved.diff : 'normal', qual = QUALITY[saved.q] ? saved.q : isTouch ? 'mid' : 'high';
  const save = () => { try { localStorage.setItem('nargp2', JSON.stringify({ sel, diff, q: qual })); } catch (e) { } };
  window.claude?.hot?.snapshot?.(() => ({ sel, diff, q: qual }));

  const R = createRenderer($('#c'));
  R.setQuality(qual);
  initMaterials();

  // ---------- job scheduler (time-sliced generators) ----------
  const jobs = [];
  function runJobs(budget) { const t0 = performance.now(); while (jobs.length && performance.now() - t0 < budget) { const j = jobs[0]; let r; try { r = j.gen.next(); } catch (e) { console.error(e); $('#loadTxt').textContent = '오류: ' + e.message; jobs.length = 0; return; } if (r.done) { jobs.shift(); j.done(r.value); } } }
  const KV = new Array(8).fill(null);
  let W = null, G = null, stage = '준비 중', worldDone = false, kartsDone = 0;
  const setLoad = () => { const p = (worldDone ? 0.6 : 0.05) + (kartsDone / 8) * 0.4; $('#loadBar').style.width = Math.round(p * 100) + '%'; $('#loadTxt').textContent = worldDone ? `강아지 모델링 중 (${kartsDone}/8)` : stage; };
  jobs.push({ gen: buildWorld(R, s => { stage = s; setLoad(); }), done: w => { W = w; worldDone = true; setLoad(); } });
  const order = [sel, ...[0, 1, 2, 3, 4, 5, 6, 7].filter(i => i !== sel)];
  // high-detail scanned-style models where we have them; procedural sculpt otherwise
  const GLB = { nar: 'assets/nar.json' }, glbData = {};
  for (const id in GLB) glbData[id] = loadGLB(GLB[id]).then(d => (glbData[id] = d), () => (glbData[id] = null));
  function* dogJob(ci) {
    const id = CHARS[ci].id;
    if (id in glbData) { while (glbData[id] instanceof Promise) yield; if (glbData[id]) { try { return yield* buildRunnerFromGLB(CHARS[ci], glbData[id]); } catch (e) { console.error(e); } } }
    return yield* buildRunner(CHARS[ci]);
  }
  for (const ci of order) jobs.push({ ci, gen: dogJob(ci), done: v => { KV[ci] = v; kartsDone++; setLoad(); onKartReady(); } });
  function prioritize(ci) { const k = jobs.findIndex(j => j.ci === ci); if (k > 1) jobs.splice(1, 0, jobs.splice(k, 1)[0]); }

  // ---------- UI helpers ----------
  let msgT = 0;
  const ui = {
    flash(t, d = 1.2, small = 0) { const m = $('#msg'); m.textContent = t; m.className = small ? 'small' : ''; m.style.opacity = 1; msgT = d; },
    item(k) {
      const el = $('#item'), it = k.item;
      if (!it) { el.innerHTML = ''; $('#itemName').textContent = ''; return; }
      if (k.roll > 0) { el.innerHTML = ITEMS[G.IKEYS[rollIcon % G.IKEYS.length]].svg; $('#itemName').textContent = ''; return; }
      el.innerHTML = ITEMS[it].svg + (k.cnt > 1 ? `<span class="cnt">×${k.cnt}</span>` : ''); $('#itemName').textContent = ITEMS[it].n + (isTouch ? '' : ' · X');
    },
    results: showResults,
    free() {
      const H = innerHeight, Wd = innerWidth, top = $('.brand').getBoundingClientRect().bottom, pr = $('.panel').getBoundingClientRect();
      return pr.left > Wd * 0.45 ? { l: 0, r: pr.left, t: top, b: H } : { l: 0, r: Wd, t: top, b: pr.top };
    },
    menuDist() {
      const H = innerHeight, f = ui.free(), fh = Math.max(f.b - f.t, 120), fw = Math.max(f.r - f.l, 160);
      const tn = Math.tan((17 * Math.PI) / 180); return Math.max((7.4 * H) / fh, (9.6 * H) / fw) / (2 * tn);
    },
    menuOffset(cam) {
      const H = innerHeight, Wd = innerWidth, f = ui.free();
      cam.fov = 34; cam.setViewOffset(Wd, H, Wd / 2 - (f.l + f.r) / 2, H / 2 - (f.t + f.b) / 2, Wd, H); cam.updateProjectionMatrix();
    },
  };
  let rollIcon = 0;

  // ---------- menu ----------
  const roster = $('#roster');
  roster.innerHTML = CHARS.map((c, i) => `<button class="dog" data-i="${i}"><span class="face" style="background:${c.kart}">${c.name[0]}</span><b>${c.name}</b><small>${c.breed}</small></button>`).join('');
  roster.querySelectorAll('.dog').forEach(b => (b.onclick = () => { sel = +b.dataset.i; save(); prioritize(sel); updMenu(); initAudio(); bark(G && G.PITCH ? G.PITCH[CHARS[sel].id] : 1); if (MP) { G.sel = sel; MP.publish(); } }));
  $('#diff').innerHTML = Object.keys(DIFF).map(k => `<button class="seg" data-d="${k}">${DIFF[k].n}</button>`).join('');
  $('#diff').querySelectorAll('.seg').forEach(b => (b.onclick = () => { diff = b.dataset.d; save(); updMenu(); }));
  $('#qual').innerHTML = Object.keys(QUALITY).map(k => `<button class="seg" data-q="${k}">${QUALITY[k].n}</button>`).join('');
  $('#qual').querySelectorAll('.seg').forEach(b => (b.onclick = () => { qual = b.dataset.q; save(); R.setQuality(qual); applyQuality(); updMenu(); }));
  function applyQuality() { if (W && W.veg) W.veg.forEach(m => { m.castShadow = qual === 'high'; }); if (W && W.grass) { W.grass.count = Math.round(W.grassMax * R.q.grass); } if (W) W.fur.forEach(f => { f.count = Math.max(R.q.fur, 4); }); }
  function updMenu() {
    const c = CHARS[sel];
    $('#iName').innerHTML = `${c.name}<span>${c.breed}</span>`; $('#iDesc').textContent = c.desc;
    $('#sSpd').style.width = c.spd * 20 + '%'; $('#sAcc').style.width = c.acc * 20 + '%'; $('#sHdl').style.width = c.hdl * 20 + '%';
    roster.querySelectorAll('.dog').forEach((b, i) => b.classList.toggle('on', i === sel));
    $('#diff').querySelectorAll('.seg').forEach(b => b.classList.toggle('on', b.dataset.d === diff));
    $('#qual').querySelectorAll('.seg').forEach(b => b.classList.toggle('on', b.dataset.q === qual));
    const ready = kartsDone === 8;
    $('#start').disabled = !ready; $('#start').textContent = ready ? '출발! 멍!' : `강아지 준비 중… ${kartsDone}/8`;
    if (G && G.state === 'menu') { G.sel = sel; G.showcase(); }
    renderOnline();
  }
  function onKartReady() { if (G) { if (G.state === 'menu') updMenu(); if (MP && kartsDone === 8) MP.publish(); } }

  // ---------- flow ----------
  function enterMenu() {
    if (MP) MP.setPhase('lobby');
    G.sel = sel; G.diff = diff; G.paused = false; G.showcase();
    $('#menu').hidden = false; $('#hud').hidden = true; $('#pause').hidden = true; $('#result').hidden = true; $('#touch').hidden = true; $('#mute').hidden = false;
    updMenu();
  }
  function startRace(grid) {
    if (kartsDone < 8) return;
    initAudio(); G.sel = sel; G.diff = diff;
    if (!grid && MP && MP.online() && MP.lobby().length > 1) { if (MP.isHost()) MP.startRace(); return; }
    G.setupRace(grid ? { grid } : null);
    if (MP) MP.setPhase(grid ? 'race' : 'solo');
    $('#menu').hidden = true; $('#hud').hidden = false; $('#result').hidden = true; $('#pause').hidden = true; $('#touch').hidden = !isTouch; $('#mute').hidden = true;
    G.inp.touch = isTouch; ui.item(G.player); lastHud = {}; $('.tr').style.visibility = '';
  }
  let MP = null;
  function renderOnline() {
    if (!MP) return;
    const st = MP.status, hs = MP.humans(), host = MP.host();
    $('#onStatus').textContent = st === 'on' ? `방 #${MP.room} · ${hs.length}명 접속` : st === 'connecting' ? '연결 중…' : '이 화면에서는 혼자 달리기만 돼요';
    const list = $('#onList'); list.textContent = '';
    for (const p of hs) { const c = CHARS[(p.data.ci | 0) % 8] || CHARS[0]; const el = document.createElement('span'); el.className = 'chip' + (p.me ? ' me' : ''); const dot = document.createElement('i'); dot.style.background = c.kart; el.append(dot, document.createTextNode(`${String(p.data.n || '?').slice(0, 12)} · ${c.name}${host && host.id === p.id ? ' · 방장' : ''}${p.data.ph && p.data.ph !== 'lobby' ? ' (달리는 중)' : ''}`)); list.append(el); }
    $('#roomLink').textContent = location.href;
    if (G && G.state === 'menu' && kartsDone === 8) {
      const multi = MP.online() && MP.lobby().length > 1;
      $('#start').disabled = multi && !MP.isHost();
      $('#start').textContent = multi ? (MP.isHost() ? `다같이 출발! (${MP.lobby().length}명)` : '방장이 출발하길 기다리는 중…') : '출발! 멍!';
      $('#solo').hidden = !multi;
    }
  }
  $('#solo').onclick = () => { if (kartsDone < 8) return; initAudio(); G.sel = sel; G.diff = diff; G.setupRace(null); if (MP) MP.setPhase('solo'); $('#menu').hidden = true; $('#hud').hidden = false; $('#result').hidden = true; $('#touch').hidden = !isTouch; $('#mute').hidden = true; G.inp.touch = isTouch; ui.item(G.player); lastHud = {}; $('.tr').style.visibility = ''; };
  $('#nick').onchange = e => { if (MP) MP.setName(e.target.value); };
  $('#newRoom').onclick = () => { const code = Math.random().toString(36).slice(2, 8); location.hash = code; };
  addEventListener('hashchange', () => { if (MP) { MP.room = (location.hash || '').replace(/^#/, '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'main'; MP.connect(); } });
  $('#copyLink').onclick = () => { const u = location.href; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => { $('#copyLink').textContent = '복사됨!'; setTimeout(() => ($('#copyLink').textContent = '초대 링크 복사'), 1500); }).catch(() => { $('#roomLink').style.display = 'block'; const r = document.createRange(); r.selectNodeContents($('#roomLink')); const sel2 = getSelection(); sel2.removeAllRanges(); sel2.addRange(r); }); };
  $('#start').onclick = () => startRace();
  const togglePause = () => { if (!G || (G.state !== 'race' && G.state !== 'countdown')) return; G.paused = !G.paused; $('#pause').hidden = !G.paused; $('#mute').hidden = !G.paused; };
  $('#pauseBtn').onclick = togglePause; $('#resume').onclick = togglePause;
  $('#restart1').onclick = $('#restart2').onclick = () => { if (G && G.mp) enterMenu(); else startRace(); };
  $('#toMenu1').onclick = $('#toMenu2').onclick = enterMenu;
  $('#mute').onclick = () => { setMuted(!isMuted()); $('#mute').textContent = isMuted() ? '소리 끔' : '소리 켬'; };

  // ---------- input ----------
  const KM = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'drift', ShiftLeft: 'drift', ShiftRight: 'drift', KeyX: 'item', KeyE: 'item', ControlLeft: 'item' };
  addEventListener('keydown', e => {
    if (!G) return;
    if (e.code === 'Escape' || e.code === 'KeyP') { togglePause(); return; }
    if (e.code === 'Enter' && G.state === 'menu') { startRace(); return; }
    const a = KM[e.code]; if (!a) return; e.preventDefault();
    if (a === 'item' && !G.inp.item) G.useItem();
    if (e.code === 'Space' && !e.repeat) G.press('jump');
    G.inp[a] = 1; G.press(a);
  });
  addEventListener('keyup', e => { const a = KM[e.code]; if (a && G) G.inp[a] = 0; });
  document.querySelectorAll('.tb').forEach(b => {
    const a = b.dataset.k;
    const dn = e => { e.preventDefault(); initAudio(); b.classList.add('dn'); if (!G) return; if (a === 'item') G.useItem(); if (a === 'drift') G.press('jump'); G.inp[a] = 1; };
    const up = e => { e.preventDefault(); b.classList.remove('dn'); if (G) G.inp[a] = 0; };
    b.addEventListener('pointerdown', dn); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
  });

  // ---------- HUD ----------
  const mini = $('#mini'), mg = mini.getContext('2d');
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (let i = 0; i < T.N; i++) { minX = Math.min(minX, T.CX[i]); maxX = Math.max(maxX, T.CX[i]); minZ = Math.min(minZ, T.CZ[i]); maxZ = Math.max(maxZ, T.CZ[i]); }
  const msc = 236 / Math.max(maxX - minX, maxZ - minZ), mox = (280 - (maxX - minX) * msc) / 2, moz = (280 - (maxZ - minZ) * msc) / 2;
  const mp = (x, z) => [mox + (x - minX) * msc, 280 - (moz + (z - minZ) * msc)];
  function drawMini() {
    mg.clearRect(0, 0, 280, 280); mg.lineJoin = 'round'; mg.beginPath();
    for (let i = 0; i <= T.N; i += 8) { const [x, y] = mp(T.CX[i % T.N], T.CZ[i % T.N]); i ? mg.lineTo(x, y) : mg.moveTo(x, y); }
    mg.closePath(); mg.strokeStyle = 'rgba(255,255,255,.25)'; mg.lineWidth = 16; mg.stroke(); mg.strokeStyle = '#ffffff'; mg.lineWidth = 6; mg.stroke();
    const [sx, sy] = mp(T.CX[0], T.CZ[0]); mg.fillStyle = '#f2b630'; mg.fillRect(sx - 7, sy - 3, 14, 6);
    for (const k of G.karts.slice().sort((a, b) => a.isP - b.isP)) { const [x, y] = mp(k.x, k.z); mg.beginPath(); mg.arc(x, y, k.isP ? 12 : 8, 0, Math.PI * 2); mg.fillStyle = k.c.kart; mg.fill(); mg.lineWidth = k.isP ? 5 : 2; mg.strokeStyle = k.isP ? '#fff' : '#241b2f'; mg.stroke(); }
  }
  const spc = $('#speedo'), sg = spc.getContext('2d');
  function drawSpeedo(p) {
    const W2 = 400, cx = 200, cy = 210, R0 = 160, a0 = Math.PI * 0.78, a1 = Math.PI * 2.22, kmh = Math.abs(p.speed) * 1.6, f = clamp(kmh / 110, 0, 1);
    sg.clearRect(0, 0, W2, W2);
    sg.beginPath(); sg.arc(cx, cy, R0 + 22, 0, Math.PI * 2); sg.fillStyle = 'rgba(18,14,28,.72)'; sg.fill();
    sg.lineCap = 'round'; sg.lineWidth = 20; sg.strokeStyle = 'rgba(255,255,255,.14)'; sg.beginPath(); sg.arc(cx, cy, R0, a0, a1); sg.stroke();
    const gr = sg.createLinearGradient(40, 0, 360, 0); gr.addColorStop(0, '#35d6a0'); gr.addColorStop(0.6, '#f2b630'); gr.addColorStop(1, '#ff6f91');
    sg.strokeStyle = gr; sg.beginPath(); sg.arc(cx, cy, R0, a0, a0 + (a1 - a0) * Math.max(f, 0.001)); sg.stroke();
    sg.lineWidth = 4; sg.strokeStyle = 'rgba(255,255,255,.6)';
    for (let i = 0; i <= 11; i++) { const a = a0 + (a1 - a0) * i / 11, r1 = R0 - 26, r2 = R0 - (i % 2 ? 34 : 42); sg.beginPath(); sg.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); sg.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); sg.stroke(); }
    const ch = p.drift ? clamp(p.charge / 2.1, 0, 1) : 0, cc = p.charge > 2.1 ? '#ff8a00' : p.charge > 1 ? '#4cc9ff' : '#ffffff';
    if (ch > 0) { sg.lineWidth = 10; sg.strokeStyle = cc; sg.beginPath(); sg.arc(cx, cy, R0 - 58, a0, a0 + (a1 - a0) * ch); sg.stroke(); }
    const boost = p.boost > 0 || p.zoom > 0;
    sg.fillStyle = boost ? '#ffd23f' : '#ffffff'; sg.textAlign = 'center'; sg.font = 'italic 112px "Black Han Sans", Jua, sans-serif'; sg.fillText(String(Math.round(kmh)), cx, cy + 34);
    sg.font = '30px "Black Han Sans", Jua, sans-serif'; sg.fillStyle = 'rgba(255,255,255,.7)'; sg.fillText(boost ? '질주!' : 'km/h', cx, cy + 86);
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = t => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); };
  let lastHud = {};
  function hud() {
    const p = G.player, l = `LAP ${clamp(p.lap + 1, 1, LAPS)}/${LAPS}`;
    if (lastHud.l !== l) { $('#lapTxt').textContent = l; lastHud.l = l; }
    $('#timeTxt').textContent = fmt(p.fin ? p.finT : G.raceT);
    const best = p.lapT.length ? fmt(Math.min(...p.lapT)) : '--:--.--'; if (lastHud.b !== best) { $('#bestTxt').textContent = best; lastHud.b = best; }
    const r = p.rank + 1; if (lastHud.r !== r) { $('#pos b').textContent = r; lastHud.r = r; }
    if (lastHud.tr !== p.treats) { $('#treatTxt').textContent = p.treats + ' / 10'; lastHud.tr = p.treats; }
    drawMini(); drawSpeedo(p);
    if (p.roll > 0 && Math.floor(G.raceT * 14) !== rollIcon) { rollIcon = Math.floor(G.raceT * 14); ui.item(p); sfx('tick'); }
  }
  function showResults() {
    const order = G.karts.slice().sort((a, b) => a.rank - b.rank), P = G.player, avg = P.finT / LAPS;
    $('#rTable').innerHTML = order.map((k, i) => { const t = k.dnf ? null : k.fin ? k.finT : G.raceT + (LAPS - k.prog) * avg * 1.03; const who = esc(k.name && k.key && k.key.startsWith('p:') ? k.name : k.c.name); return `<tr class="${k.isP ? 'me' : ''}"><td>${i + 1}위</td><td>${who} <small style="opacity:.65">${k.c.breed}${k.key && k.key.startsWith('p:') && !k.isP ? ' · 친구' : ''}</small></td><td class="r">${t == null ? '기권' : fmt(t)}</td></tr>`; }).join('');
    const pr = P.rank + 1; $('#rTitle').textContent = pr === 1 ? '우승!' : pr <= 3 ? pr + '위 입상!' : pr + '위 완주';
    let best = {}; try { best = JSON.parse(localStorage.getItem('nargp2-best') || '{}'); } catch (e) { }
    const key = CHARS[sel].id + '-' + diff; let rec = '';
    if (!best[key] || P.finT < best[key]) { best[key] = P.finT; rec = ' · 새 기록!'; try { localStorage.setItem('nargp2-best', JSON.stringify(best)); } catch (e) { } }
    const bl = P.lapT.length ? Math.min(...P.lapT) : P.finT;
    $('#rSub').textContent = `${CHARS[sel].name} · ${DIFF[diff].n} · 기록 ${fmt(P.finT)} · 베스트 랩 ${fmt(bl)}${rec}`;
    $('#result').hidden = false; $('#touch').hidden = true; $('#mute').hidden = false; $('.tr').style.visibility = 'hidden';
  }

  // ---------- loop ----------
  addEventListener('resize', () => R.resize());
  let last = performance.now(), t = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    if (!worldDone || !KV[sel]) { runJobs(45); if (worldDone && KV[sel] && !G) boot(); return; }
    if (jobs.length) runJobs(G && G.state !== 'menu' ? 4 : 28);
    if (!G) boot();
    t += dt;
    if (MP) MP.tick(dt);
    const fx = G.step(dt, t);
    if (msgT > 0) { msgT -= dt; if (msgT <= 0) $('#msg').style.opacity = 0; }
    if (G.state !== 'menu' && G.state !== 'results') hud();
    R.render(fx);
  }
  function boot() {
    G = createGame(R, W, KV, ui);
    applyQuality();
    $('#load').hidden = true;
    enterMenu();
    MP = createMP(G, { onChange: renderOnline, startRace: grid => startRace(grid), ready: () => kartsDone === 8 });
    $('#nick').value = MP.name; MP.connect();
    window.__nar = { G, W, R, T, MP };
  }
  setLoad();
  requestAnimationFrame(frame);
}
