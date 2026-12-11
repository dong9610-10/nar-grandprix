import * as THREE from 'three';
import { createRenderer, QUALITY } from './render.js';
import { initMaterials } from './mats.js';
import { buildRunner } from './runner.js';
import { loadGLB, buildRunnerFromGLB } from './glbdog.js';
import { buildWorld } from './world.js';
import { CHARS } from './dogs.js';
import { createGame, DIFF, ITEMS, ITAGS } from './game.js';
import * as T from './track.js';
import { initAudio, sfx, bark, setMuted, isMuted, music, musicDuck, setMusic, isMusicOn } from './audio.js';
import { clamp, lerp } from './util.js';
import { createMP } from './mp.js';
import { COURSES, COURSE_IDS } from './courses.js';
import * as REC from './records.js';

window.__narAlive = true;
// Human-readable failure on the loading screen (the inline guard in template.html draws it); details go to the console.
const WEBGL_HELP = '이 게임은 WebGL이라는 기능으로 3D 화면을 그려요. 지금 브라우저에서는 WebGL이 꺼져 있거나 지원되지 않아서 화면을 만들 수 없어요.\n\n• 최신 크롬·엣지·사파리·파이어폭스에서 열어 보세요.\n• 크롬·엣지라면 설정 → 시스템 → "그래픽 가속 사용"이 켜져 있는지 확인해 주세요.\n• 회사·학교 컴퓨터, 원격·자동화 브라우저(AI가 쓰는 브라우저 등)는 WebGL이 막혀 있을 수 있어요. 이 경우 게임 코드를 고쳐도 실행되지 않아요.';
function failLoad(title, msg, err) {
  if (err) console.error('[나르 그랑프리] 로딩 실패:', err);
  const detail = err ? (err.name && err.name !== 'Error' ? err.name + ': ' : '') + (err.message || String(err)) : '';
  if (window.__narFail) window.__narFail(title, msg, detail); else { const t = document.getElementById('loadTxt'); if (t) t.textContent = title + ' — ' + msg; }
}
function hasWebGL() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl')); } catch (e) { return false; } }

function main() {
  const $ = s => document.querySelector(s);
  const isTouch = matchMedia('(pointer:coarse)').matches;
  document.body.classList.toggle('touch', isTouch);
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('nargp2') || '{}'); } catch (e) { }
  const hot = window.claude?.hot?.data;
  if (hot && typeof hot === 'object') saved = { ...saved, ...hot };
  let sel = saved.sel >= 0 && saved.sel < CHARS.length ? saved.sel : 0, diff = DIFF[saved.diff] ? saved.diff : 'normal', course = COURSES[saved.course] ? saved.course : 'gp', qual = 'low'; // graphics are fixed at the light preset: higher presets stutter on most devices
  const save = () => { try { localStorage.setItem('nargp2', JSON.stringify({ sel, diff, course, q: qual })); } catch (e) { } };
  window.claude?.hot?.snapshot?.(() => ({ sel, diff, q: qual }));

  let R;
  try { R = createRenderer($('#c')); }
  catch (e) {
    if (e.code === 'webgl' || !hasWebGL()) failLoad('이 브라우저에서는 3D 그래픽(WebGL)을 쓸 수 없어요', WEBGL_HELP, e);
    else failLoad('화면을 준비하지 못했어요', '3D 화면을 만드는 중에 문제가 생겼어요. 다시 시도해 보고, 계속되면 다른 브라우저에서 열어 주세요.', e);
    return;
  }
  R.renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); failLoad('그래픽 연결이 끊겼어요', '그래픽 카드나 브라우저가 3D 화면을 잠시 멈췄어요(메모리 부족·탭 전환 등). 다시 시도를 누르면 처음부터 다시 불러와요.', new Error('webglcontextlost')); });
  R.setQuality(qual);
  initMaterials();

  // ---------- job scheduler (time-sliced generators) ----------
  const jobs = [];
  function runJobs(budget) {
    const t0 = performance.now();
    while (jobs.length && performance.now() - t0 < budget) {
      const j = jobs[0];
      try { const r = j.gen.next(); loadTick++; if (r.done) { jobs.shift(); j.done(r.value); } }
      catch (e) { jobs.length = 0; failLoad('게임을 불러오는 중 문제가 생겼어요', (j.ci != null ? '강아지 모델' : '코스와 배경') + '을 만드는 도중 오류가 났어요. 다시 시도해 보고, 계속되면 다른 브라우저에서 열어 주세요.', e); return; }
    }
  }
  const NC = CHARS.length, KV = new Array(NC).fill(null);
  let W = null, G = null, stage = '준비 중', worldDone = false, kartsDone = 0;
  // loading watchdog: a slow phone keeps making progress; a real hang or crash does not
  let loadProg = -1, loadProgT = performance.now();
  const loadErrH = e => { if (G || window.__narFailed) return; const er = e.error || e.reason; if (!er) return; if (/^(chrome|moz|safari|safari-web)-extension:/.test(e.filename || '') || /-extension:\/\//.test(er && er.stack || '')) return; /* a browser add-on's error is not ours */ failLoad('게임을 불러오는 중 문제가 생겼어요', '불러오는 도중 예상하지 못한 오류가 났어요. 다시 시도해 보고, 계속되면 다른 브라우저에서 열어 주세요.', er); };
  addEventListener('error', loadErrH); addEventListener('unhandledrejection', loadErrH);
  let loadTick = 0;
  const setLoad = () => { loadTick++; const p = (worldDone ? 0.6 : 0.05) + (kartsDone / NC) * 0.4; $('#loadBar').style.width = Math.round(p * 100) + '%'; $('#loadTxt').textContent = worldDone ? `강아지 모델링 중 (${kartsDone}/${NC})` : stage; };
  jobs.push({ gen: buildWorld(R, s => { stage = s; setLoad(); }), done: w => { W = w; worldDone = true; setLoad(); } });
  const order = [sel, ...CHARS.map((_, i) => i).filter(i => i !== sel)];
  // high-detail scanned-style models where we have them; procedural sculpt otherwise
  const LITE = isTouch ? { cell: 0.034, furLayers: 6 } : { cell: 0.03, furLayers: 10 };
  const GLB = { nar: 'assets/nar.json', bori: 'assets/bori.json', kong: 'assets/kong.json', daun: ['assets/kong.json', 'assets/daun.jpg'], choco: 'assets/choco.json', gureum: 'assets/gureum.json', jeom: 'assets/jeom.json', kkami: 'assets/kkami.json', happy: 'assets/happy.json' }, glbData = {};
  for (const id in GLB) { const g = GLB[id]; glbData[id] = loadGLB(...(Array.isArray(g) ? g : [g])).then(d => (glbData[id] = d), () => (glbData[id] = null)); }
  function* dogJob(ci) {
    const id = CHARS[ci].id;
    if (id in glbData) { while (glbData[id] instanceof Promise) yield; if (glbData[id]) { try { return yield* buildRunnerFromGLB(CHARS[ci], glbData[id], LITE); } catch (e) { console.error(e); } } }
    return yield* buildRunner(CHARS[ci], LITE);
  }
  for (const ci of order) jobs.push({ ci, gen: dogJob(ci), done: v => { KV[ci] = v; kartsDone++; setLoad(); onKartReady(); } });
  function prioritize(ci) { const k = jobs.findIndex(j => j.ci === ci); if (k > 1) jobs.splice(1, 0, jobs.splice(k, 1)[0]); }

  // ---------- UI helpers ----------
  let msgT = 0;
  const seenItems = new Set();
  function drawBones(n) { const segs = $('#boneBar').children; for (let i = 0; i < segs.length; i++) segs[i].classList.toggle('on', i < n); $('#boneBox').classList.toggle('full', n >= 8); }
  const ui = {
    flash(t, d = 1.2, small = 0) { const m = $('#msg'); m.textContent = t; m.className = small ? 'small' : ''; m.style.opacity = 1; msgT = d; },
    item(k) {
      const el = $('#item'), it = k.item;
      const btn = $('#touch .tb.it');
      if (!it) { el.innerHTML = ''; $('#itemName').innerHTML = ''; el.classList.remove('has'); btn.innerHTML = '아이템'; btn.classList.remove('has'); return; }
      if (k.roll > 0) { el.innerHTML = ITEMS[G.IKEYS[rollIcon % G.IKEYS.length]].svg; $('#itemName').innerHTML = ''; btn.innerHTML = ITEMS[G.IKEYS[rollIcon % G.IKEYS.length]].svg; return; }
      const I = ITEMS[it], cnt = k.cnt > 1 ? `<span class="cnt">×${k.cnt}</span>` : '';
      el.innerHTML = I.svg + cnt + `<em class="tag" style="background:${ITAGS[I.t][1]}">${ITAGS[I.t][0]}</em>`; el.classList.add('has'); el.style.borderColor = ITAGS[I.t][1];
      $('#itemName').innerHTML = `<b>${I.n}</b><small>${isTouch ? '' : 'X키로 사용'}</small>`;
      btn.innerHTML = I.svg + cnt + '<i>누르면 사용</i>'; btn.classList.add('has');
    },
    got(k) {
      const it = k.item; if (!it) return; const I = ITEMS[it], g = ITAGS[I.t], c = $('#getCard');
      c.innerHTML = `<div class="gi" style="border-color:${g[1]}">${I.svg}</div><div class="gt"><em style="background:${g[1]}">${g[0]}</em><b>${I.n}</b><small>${I.d}</small><i>${isTouch ? '아이템 버튼을 눌러 사용' : 'X키로 사용'}</i></div>`;
      c.hidden = false; c.classList.remove('show'); void c.offsetWidth; c.classList.add('show');
      clearTimeout(c._t); c._t = setTimeout(() => { c.hidden = true; }, seenItems.has(it) ? 1800 : 3200); seenItems.add(it);
    },
    bones(k, d) {
      drawBones(k.treats);
      const pop = document.createElement('div'); pop.className = 'bpop' + (d < 0 ? ' neg' : ''); pop.textContent = d > 0 ? '뼈다귀 +1' : `뼈다귀 ${d}`;
      $('#boneBox').append(pop); setTimeout(() => pop.remove(), 900);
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
  $('#diff').querySelectorAll('.seg').forEach(b => (b.onclick = () => { if (mpLocked()) { toast('온라인 방에서는 방장이 난이도를 정해요'); return; } diff = b.dataset.d; save(); if (G) G.diff = diff; updMenu(); if (MP) MP.publish(); }));
  $('#course').innerHTML = COURSE_IDS.map(k => `<button class="seg" data-c="${k}">${COURSES[k].n}</button>`).join('');
  $('#course').querySelectorAll('.seg').forEach(b => (b.onclick = () => { if (mpLocked()) { toast('온라인 방에서는 방장이 코스를 정해요'); return; } course = b.dataset.c; save(); if (G) G.course = course; updMenu(); if (MP) MP.publish(); }));
  // ---------- records ----------
  const DKEYS = Object.keys(DIFF);
  const sign = d => (d < 0 ? '-' : '+') + Math.abs(d).toFixed(2) + '초';
  const myName = () => (MP && MP.name) || '나';
  function recLine() {
    const b = REC.best(course, diff), fr = REC.friendsFor(course, diff)[0];
    let h = `<span>내 최고 <b>${b ? fmt(b.t) : '아직 없음'}</b></span>`;
    if (fr) h += `<span>· 친구 1등 ${esc(fr.n)} <b>${fmt(fr.t)}</b>${b ? ` (${b.t <= fr.t ? '내가 ' + Math.abs(fr.t - b.t).toFixed(2) + '초 빠름' : Math.abs(fr.t - b.t).toFixed(2) + '초 뒤짐'})` : ''}</span>`;
    h += '<button class="seg" id="recBtn">기록·친구</button>';
    $('#recLine').innerHTML = h; $('#recBtn').onclick = openRec;
  }
  function renderRec() {
    const stored = REC.canPersist();
    $('#recStore').textContent = stored ? '기록은 이 브라우저에 저장돼요(새로고침해도 남아요).' : '이 브라우저는 저장이 막혀 있어서(시크릿 모드 등) 기록이 이 창을 닫으면 사라져요. 게임은 그대로 할 수 있어요.';
    const all = REC.all();
    $('#recTable').innerHTML = '<tr><th>코스</th>' + DKEYS.map(d => `<th>${DIFF[d].n}</th>`).join('') + '</tr>' + COURSE_IDS.map(c => '<tr><th>' + COURSES[c].n + '</th>' + DKEYS.map(d => { const r = all[REC.keyOf(c, d)]; return `<td class="${c === course && d === diff ? 'on' : ''}">${r && r.t ? fmt(r.t) : '-'}</td>`; }).join('') + '</tr>').join('');
    $('#vsHead').textContent = `친구 기록 비교 · ${COURSES[course].n} · ${DIFF[diff].n} (이 기기 안에서만 비교)`;
    const mine = REC.best(course, diff), fl = REC.friendsFor(course, diff);
    let h = fl.length ? '' : '<p class="hint">이 코스·난이도에 넣은 친구 기록이 없어요.</p>';
    for (const f of fl) {
      const d = mine ? Math.round((mine.t - f.t) * 100) / 100 : null;
      const cmp = d == null ? '내 기록이 아직 없어요' : d < 0 ? `<span class="fast">내가 ${Math.abs(d).toFixed(2)}초 빠름</span>` : d > 0 ? `<span class="slow">내가 ${d.toFixed(2)}초 느림</span>` : '동점!';
      h += `<div class="vs"><span>${esc(f.n)} <b>${fmt(f.t)}</b>${f.dog ? ' · ' + esc((CHARS.find(c => c.id === f.dog) || {}).name || '') : ''}</span><span>${cmp} <button class="seg" data-del="${esc(f.n)}">지우기</button></span></div>`;
    }
    const other = REC.friends().filter(f => f.c !== course || f.d !== diff).length;
    if (other) h += `<p class="hint">다른 코스·난이도 친구 기록 ${other}개는 조건이 달라서 여기서 비교하지 않아요. 코스·난이도를 바꾸면 보여요.</p>`;
    $('#vsList').innerHTML = h;
    $('#vsList').querySelectorAll('[data-del]').forEach(b => (b.onclick = () => { REC.removeFriend(b.dataset.del, course, diff); renderRec(); recLine(); }));
  }
  function openRec() { renderRec(); $('#vsMsg').textContent = ''; $('#recM').hidden = false; }
  $('#recClose').onclick = () => { $('#recM').hidden = true; recLine(); };
  function shareLink(c, d) {
    const b = REC.best(c, d); if (!b) return null;
    const code = REC.encode(c, d, b, myName()), u = new URL(location.href); u.hash = ''; u.searchParams.delete('v'); u.searchParams.set('vs', code);
    return { code, url: u.toString() };
  }
  async function shareRec(c, d) {
    const s = shareLink(c, d); if (!s) { toast('이 코스·난이도에서 완주한 기록이 아직 없어요'); return; }
    const text = `나르 그랑프리 ${COURSES[c].n} · ${DIFF[d].n} 내 기록 ${fmt(REC.best(c, d).t)}! 이겨 봐 🐶`;
    if (navigator.share && isTouch) { try { await navigator.share({ title: '나르 그랑프리 기록', text, url: s.url }); return; } catch (e) { } }
    try { await navigator.clipboard.writeText(text + '\n' + s.url); toast('공유 링크를 복사했어요. 친구에게 붙여 넣어 보내세요'); }
    catch (e) { $('#vsIn').value = s.url; toast('복사가 막혀 있어요. 아래 칸의 링크를 직접 복사해 주세요'); }
  }
  $('#shareRec').onclick = () => shareRec(course, diff);
  function importVs(text, quiet) {
    const r = REC.decode(text, COURSE_IDS, DKEYS);
    if (!r.ok) { if (!quiet) $('#vsMsg').textContent = r.err; return false; }
    const res = REC.addFriend(r.rec), f = r.rec;
    if (res === 'bad') { if (!quiet) $('#vsMsg').textContent = '기록 코드를 읽지 못했어요. 코드를 다시 복사해 주세요.'; return false; }
    const what = `${f.n}님의 ${COURSES[f.c].n} · ${DIFF[f.d].n} 기록 ${fmt(f.t)}`;
    const msg = res === 'same' ? `${what}: 이미 더 좋은 기록이 있어서 그대로 뒀어요.` : `${what}을(를) 넣었어요!`;
    if (f.c !== course || f.d !== diff) { course = f.c; diff = f.d; save(); if (G) { G.course = course; } updMenu(); }
    renderRec(); $('#vsMsg').textContent = msg; recLine(); return true;
  }
  $('#vsAdd').onclick = () => { importVs($('#vsIn').value); $('#vsIn').value = ''; };
  // item guide (도감)
  $('#dexList').innerHTML = Object.keys(ITAGS).map(t => Object.keys(ITEMS).filter(k => ITEMS[k].t === t).map(k => { const I = ITEMS[k]; return `<li><span class="gi" style="border-color:${ITAGS[t][1]}">${I.svg}</span><span><em style="background:${ITAGS[t][1]}">${ITAGS[t][0]}</em><b>${I.n}</b><small>${I.d}</small></span></li>`; }).join('')).join('');
  $('#dexM').onclick = $('#dexBtn2').onclick = () => { $('#dex').hidden = false; };
  $('#dexClose').onclick = () => { $('#dex').hidden = true; };
  function applyQuality() { if (W && W.veg) W.veg.forEach(g => g.traverse(m => { if (m.isInstancedMesh) m.castShadow = qual === 'high' && g.castShadowDefault; })); if (W && W.grass) W.grass.userData.chunks.forEach(c => { c.count = Math.round(c.userData.max * R.q.grass); }); if (W) W.fur.forEach(f => { f.count = Math.max(R.q.fur, 4); }); }
  function updMenu() {
    const c = CHARS[sel];
    $('#iName').innerHTML = `${c.name}<span>${c.breed}</span>`; $('#iDesc').textContent = c.desc;
    $('#sSpd').style.width = c.spd * 20 + '%'; $('#sAcc').style.width = c.acc * 20 + '%'; $('#sHdl').style.width = c.hdl * 20 + '%';
    roster.querySelectorAll('.dog').forEach((b, i) => b.classList.toggle('on', i === sel));
    if (mpLocked()) { const hc = MP.hostCourse(), hd = MP.hostDiff(); if (hc && COURSES[hc]) course = hc; if (hd && DIFF[hd]) diff = hd; if (G) { G.course = course; G.diff = diff; } }
    $('#diff').querySelectorAll('.seg').forEach(b => { b.classList.toggle('on', b.dataset.d === diff); b.classList.toggle('dis', mpLocked() && b.dataset.d !== diff); });
    $('#course').querySelectorAll('.seg').forEach(b => { b.classList.toggle('on', b.dataset.c === course); b.classList.toggle('dis', mpLocked() && b.dataset.c !== course); });
    { const C = COURSES[course]; $('#cDesc').innerHTML = `<b>${C.tag} · ${C.laps}바퀴</b> ${C.d}<br><b>지름길</b> ${C.scHint}${mpLocked() ? '<br>온라인 방에서는 방장이 고른 코스·난이도로 달려요.' : ''}`; }
    recLine();
    const ready = kartsDone === NC;
    $('#start').disabled = !ready; $('#start').textContent = ready ? '출발! 멍!' : `강아지 준비 중… ${kartsDone}/${NC}`;
    if (G && G.state === 'menu') { G.sel = sel; G.showcase(); }
    renderOnline();
  }
  function updMenuLite() {
    if (mpLocked()) { const hc = MP.hostCourse(), hd = MP.hostDiff(); if (hc && COURSES[hc]) course = hc; if (hd && DIFF[hd]) diff = hd; G.course = course; G.diff = diff; }
    $('#diff').querySelectorAll('.seg').forEach(b => { b.classList.toggle('on', b.dataset.d === diff); b.classList.toggle('dis', mpLocked() && b.dataset.d !== diff); });
    $('#course').querySelectorAll('.seg').forEach(b => { b.classList.toggle('on', b.dataset.c === course); b.classList.toggle('dis', mpLocked() && b.dataset.c !== course); });
    const C = COURSES[course]; $('#cDesc').innerHTML = `<b>${C.tag} · ${C.laps}바퀴</b> ${C.d}<br><b>지름길</b> ${C.scHint}${mpLocked() ? '<br>온라인 방에서는 방장이 고른 코스·난이도로 달려요.' : ''}`; recLine();
  }
  function mpLocked() { return !!(MP && MP.online() && MP.lobby().length > 1 && !MP.isHost()); }
  function onKartReady() { if (G) { if (G.state === 'menu') updMenu(); if (MP && kartsDone === NC) MP.publish(); } }

  // ---------- flow ----------
  function enterMenu() {
    if (MP) MP.setPhase('lobby');
    keepAwake(false); $('#fsBtn').hidden = true;
    G.sel = sel; G.diff = diff; G.course = course; G.paused = false; G.showcase(); music('menu'); musicDuck(false);
    $('#menu').hidden = false; $('#hud').hidden = true; $('#pause').hidden = true; $('#result').hidden = true; $('#touch').hidden = true; $('#mute').hidden = true;
    updMenu();
  }
  function startRace(grid) {
    if (kartsDone < NC) return;
    // online: course and difficulty come from the host's announcement (mp.js already put them on G)
    initAudio(); G.sel = sel; if (!grid) { landscapeNow(); G.course = course; G.diff = diff; } else { if (COURSES[G.course]) course = G.course; if (DIFF[G.diff]) diff = G.diff; }
    if (!grid && MP && MP.online() && MP.lobby().length > 1) { if (MP.isHost()) MP.startRace(); return; }
    G.setupRace(grid ? { grid } : null); music('race'); musicDuck(false);
    if (MP) MP.setPhase(grid ? 'race' : 'solo');
    $('#menu').hidden = true; $('#hud').hidden = false; $('#result').hidden = true; $('#pause').hidden = true; $('#touch').hidden = !isTouch; $('#mute').hidden = true;
    G.inp.touch = isTouch; ui.item(G.player); lastHud = {}; $('.tr').style.visibility = ''; keepAwake(true); $('#fsBtn').hidden = true;
  }
  let MP = null;
  function renderOnline() {
    if (!MP) return;
    const st = MP.status, hs = MP.humans(), host = MP.host();
    $('#onStatus').textContent = st === 'on' ? `방 #${MP.room} · ${hs.length}명 접속` : st === 'connecting' ? '연결 중…' : '이 화면에서는 혼자 달리기만 돼요';
    const list = $('#onList'); list.textContent = '';
    for (const p of hs) { const c = CHARS[(p.data.ci | 0) % NC] || CHARS[0]; const el = document.createElement('span'); el.className = 'chip' + (p.me ? ' me' : ''); const dot = document.createElement('i'); dot.style.background = c.kart; el.append(dot, document.createTextNode(`${String(p.data.n || '?').slice(0, 12)} · ${c.name}${host && host.id === p.id ? ' · 방장' : ''}${p.data.ph && p.data.ph !== 'lobby' ? ' (달리는 중)' : ''}`)); list.append(el); }
    $('#roomLink').textContent = location.href;
    if (G && G.state === 'menu' && kartsDone === NC) {
      const multi = MP.online() && MP.lobby().length > 1;
      $('#start').disabled = multi && !MP.isHost();
      $('#start').textContent = multi ? (MP.isHost() ? `다같이 출발! (${MP.lobby().length}명)` : '방장이 출발하길 기다리는 중…') : '출발! 멍!';
      $('#solo').hidden = !multi;
    }
  }
  $('#solo').onclick = () => { if (kartsDone < NC) return; initAudio(); G.sel = sel; G.diff = diff; G.course = course; G.setupRace(null); music('race'); musicDuck(false); if (MP) MP.setPhase('solo'); $('#menu').hidden = true; $('#hud').hidden = false; $('#result').hidden = true; $('#touch').hidden = !isTouch; $('#mute').hidden = true; G.inp.touch = isTouch; ui.item(G.player); lastHud = {}; $('.tr').style.visibility = ''; };
  $('#nick').onchange = e => { if (MP) MP.setName(e.target.value); };
  $('#newRoom').onclick = () => { const code = Math.random().toString(36).slice(2, 8); location.hash = code; };
  addEventListener('hashchange', () => { if (MP) { MP.room = (location.hash || '').replace(/^#/, '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'main'; MP.connect(); } });
  $('#copyLink').onclick = () => {
    if (MP && MP.room === 'main') { location.hash = Math.random().toString(36).slice(2, 8); toast('친구 전용 방을 새로 만들었어요'); }
    const u = location.href;
    if (navigator.share) { navigator.share({ title: '나르 그랑프리', text: '같이 강아지 레이스 하자! 이 링크로 들어와 🐶', url: u }).catch(() => {}); return; } (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => { $('#copyLink').textContent = '복사됨!'; setTimeout(() => ($('#copyLink').textContent = '친구 초대'), 1500); }).catch(() => { $('#roomLink').style.display = 'block'; const r = document.createRange(); r.selectNodeContents($('#roomLink')); const sel2 = getSelection(); sel2.removeAllRanges(); sel2.addRange(r); }); };
  $('#start').onclick = () => startRace();
  const togglePause = () => { if (!G || (G.state !== 'race' && G.state !== 'countdown')) return; G.paused = !G.paused; $('#pause').hidden = !G.paused; $('#mute').hidden = true; musicDuck(G.paused); };
  $('#pauseBtn').onclick = togglePause; $('#resume').onclick = togglePause;
  $('#restart1').onclick = $('#restart2').onclick = () => { if (G && G.mp) enterMenu(); else startRace(); };
  $('#toMenu1').onclick = $('#toMenu2').onclick = enterMenu;
  $('#mute').onclick = () => { setMuted(!isMuted()); $('#mute').textContent = $('#muteBtn2').textContent = $('#muteM').textContent = isMuted() ? '소리 끔' : '소리 켬'; };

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
    const dn = e => { e.preventDefault(); initAudio(); b.classList.add('dn'); try { b.setPointerCapture(e.pointerId); } catch (er) { } if (!G) return; if (a === 'item') G.useItem(); if (a === 'drift') G.press('jump'); G.inp[a] = 1; };
    const up = e => { e.preventDefault(); b.classList.remove('dn'); if (G) G.inp[a] = 0; };
    b.addEventListener('pointerdown', dn); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    b.addEventListener('contextmenu', e => e.preventDefault());
  });
  // ---------- analog steering pad (left thumb) ----------
  const pad = $('#steerPad'), ring = $('#ring'), knob = $('#knob');
  let padId = null, padX0 = 0;
  const shape = x => { const a = Math.abs(x); return a < 0.06 ? 0 : Math.sign(x) * Math.pow((a - 0.06) / 0.94, 1.45); };
  const setAxis = v => { if (G) { G.inp.axis = shape(v); G.inp.axisOn = true; } knob.style.transform = `translateX(${v * 56}px)`; };
  pad.addEventListener('pointerdown', e => {
    e.preventDefault(); initAudio(); if (tilt.on) return; padId = e.pointerId; padX0 = e.clientX; try { pad.setPointerCapture(e.pointerId); } catch (er) { }
    const r = pad.getBoundingClientRect(); ring.style.left = Math.max(8, e.clientX - r.left - 95) + 'px'; ring.style.bottom = Math.max(8, r.bottom - e.clientY - 38) + 'px'; $('#padHint').hidden = true; setAxis(0);
  });
  pad.addEventListener('pointermove', e => { if (e.pointerId !== padId) return; setAxis(clamp((e.clientX - padX0) / 72, -1, 1)); });
  const padUp = e => { if (e.pointerId !== padId) return; padId = null; setAxis(0); ring.style.left = ''; ring.style.bottom = ''; };
  pad.addEventListener('pointerup', padUp); pad.addEventListener('pointercancel', padUp);
  // ---------- tilt steering (optional) ----------
  const tilt = { on: false, zero: 0, raw: 0 };
  const tiltAngle = e => { const o = (screen.orientation && screen.orientation.angle) || window.orientation || 0; return o === 90 ? e.beta : o === -90 || o === 270 ? -e.beta : e.gamma; };
  addEventListener('deviceorientation', e => { if (e.gamma == null) return; tilt.raw = tiltAngle(e) || 0; if (tilt.on && G) { const x = clamp((tilt.raw - tilt.zero) / 26, -1, 1); tilt.s = lerp(tilt.s || 0, x, 0.35); G.inp.axis = shape(tilt.s); G.inp.axisOn = true; knob.style.transform = `translateX(${tilt.s * 56}px)`; } });
  if (isTouch && 'DeviceOrientationEvent' in window) $('#tiltBtn').hidden = false;
  $('#tiltBtn').onclick = async () => {
    if (!tilt.on && typeof DeviceOrientationEvent.requestPermission === 'function') { try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') { toast('기울기 센서 권한이 없어서 드래그 조향을 써요'); return; } } catch (er) { toast('기울기 센서를 쓸 수 없어요'); return; } }
    tilt.on = !tilt.on; tilt.zero = tilt.raw; if (G) { G.inp.axis = 0; }
    $('#tiltBtn').textContent = tilt.on ? '조향: 기울기' : '조향: 드래그'; $('#padHint').textContent = tilt.on ? '폰을 기울여서 조향' : '엄지로 좌우로 끌어서 조향'; $('#padHint').hidden = false;
    toast(tilt.on ? '지금 각도를 가운데로 잡았어요' : '드래그 조향으로 바꿨어요');
  };
  $('#assistBtn').onclick = () => { G.assist = !G.assist; $('#assistBtn').textContent = '조향 보조: ' + (G.assist ? '켬' : '끔'); try { localStorage.setItem('nargp-assist', G.assist ? '1' : '0'); } catch (er) { } };
  // ---------- landscape first: ask to rotate on phones held upright ----------
  let portraitOk = false;
  const checkRotate = () => { const show = isTouch && !portraitOk && innerHeight > innerWidth; $('#rotate').hidden = !show; };
  addEventListener('resize', checkRotate); addEventListener('orientationchange', () => setTimeout(checkRotate, 200));
  $('#rotateSkip').onclick = () => { portraitOk = true; checkRotate(); };
  checkRotate();
  // ---------- fullscreen, wake lock, toast, pause on background ----------
  let toastT = null;
  function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 2200); }
  const fsOk = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen) && isTouch;
  const landscapeNow = async () => { if (!isTouch) return; const d = document.documentElement; try { if (!document.fullscreenElement && d.requestFullscreen) await d.requestFullscreen({ navigationUI: 'hide' }); } catch (er) { } try { await screen.orientation.lock('landscape'); } catch (er) { } };
  const goFS = async () => { const d = document.documentElement; try { if (document.fullscreenElement || document.webkitFullscreenElement) { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; } await (d.requestFullscreen || d.webkitRequestFullscreen).call(d); try { await screen.orientation.lock('landscape'); } catch (er) { } } catch (er) { toast('이 브라우저는 전체화면을 지원하지 않아요'); } };
  if (fsOk) { $('#fsM').hidden = false; $('#fsBtn2').hidden = false; }
  $('#fsM').onclick = goFS;
  $('#credM').onclick = $('#credBtn2').onclick = () => { $('#credits').hidden = false; };
  $('#credClose').onclick = () => { $('#credits').hidden = true; };
  $('#muteM').onclick = () => { setMuted(!isMuted()); $('#muteM').textContent = $('#mute').textContent = $('#muteBtn2').textContent = isMuted() ? '소리 끔' : '소리 켬'; };
  const musLbl = () => { $('#musM').textContent = $('#musBtn2').textContent = isMusicOn() ? '음악 켬' : '음악 끔'; };
  $('#musM').onclick = $('#musBtn2').onclick = () => { initAudio(); setMusic(!isMusicOn()); musLbl(); }; musLbl();
  // menu music starts with the first touch or key: browsers keep audio closed until then
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => initAudio(), { once: true });
  $('#fsBtn').onclick = goFS; $('#fsBtn2').onclick = goFS;
  let wake = null;
  const keepAwake = async on => { try { if (on && 'wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => (wake = null)); } else if (!on && wake) { await wake.release(); wake = null; } } catch (er) { } };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (G && !G.mp && (G.state === 'race' || G.state === 'countdown') && !G.paused) togglePause(); } else if (G && G.state !== 'menu') keepAwake(true); });
  $('#muteBtn2').onclick = () => { setMuted(!isMuted()); $('#muteBtn2').textContent = $('#mute').textContent = $('#muteM').textContent = isMuted() ? '소리 끔' : '소리 켬'; };
  // ---------- adaptive quality: drop a level if the phone can't keep up ----------
  const perf = { t: 0, n: 0, acc: 0, cool: 0 };
  function watchPerf(rawDt) {
    if (!G || G.state !== 'race' || G.paused) { perf.t = 0; perf.n = 0; perf.acc = 0; return; }
    perf.cool = Math.max(0, perf.cool - rawDt); if (perf.cool > 0) return;
    perf.t += rawDt; perf.n++; perf.acc += rawDt;
    if (perf.t > 4) { const fps = perf.n / perf.acc; perf.t = perf.n = perf.acc = 0;
      if (fps < 34 && R.prScale > 0.8) { R.setQuality(qual, R.prScale - 0.1); applyQuality(); perf.cool = 2; } }
  }

  // ---------- HUD ----------
  const mini = $('#mini'), mg = mini.getContext('2d');
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (let i = 0; i < T.N; i++) { minX = Math.min(minX, T.CX[i]); maxX = Math.max(maxX, T.CX[i]); minZ = Math.min(minZ, T.CZ[i]); maxZ = Math.max(maxZ, T.CZ[i]); }
  const msc = 236 / Math.max(maxX - minX, maxZ - minZ), mox = (280 - (maxX - minX) * msc) / 2, moz = (280 - (maxZ - minZ) * msc) / 2;
  const mp = (x, z) => [mox + (x - minX) * msc, 280 - (moz + (z - minZ) * msc)];
  let miniBase = null, miniKey = null;
  function drawMini() {
    if (miniKey !== G.course) { miniBase = null; miniKey = G.course; }
    if (!miniBase) { miniBase = document.createElement('canvas'); miniBase.width = miniBase.height = 280; const b = miniBase.getContext('2d'); b.lineJoin = 'round'; b.beginPath();
      for (let i = 0; i <= T.N; i += 8) { const [x, y] = mp(T.CX[i % T.N], T.CZ[i % T.N]); i ? b.lineTo(x, y) : b.moveTo(x, y); }
      b.closePath(); b.strokeStyle = 'rgba(255,255,255,.25)'; b.lineWidth = 16; b.stroke(); b.strokeStyle = '#ffffff'; b.lineWidth = 6; b.stroke();
      const [sx, sy] = mp(T.CX[0], T.CZ[0]); b.fillStyle = '#f2b630'; b.fillRect(sx - 7, sy - 3, 14, 6);
      const S = G.SC && G.SC.act; if (S) { b.beginPath(); for (let j = 0; j < S.x.length; j += 4) { const [x, y] = mp(S.x[j], S.z[j]); j ? b.lineTo(x, y) : b.moveTo(x, y); } b.setLineDash([7, 6]); b.strokeStyle = '#35d6a0'; b.lineWidth = 5; b.stroke(); b.setLineDash([]); } }
    mg.clearRect(0, 0, 280, 280); mg.drawImage(miniBase, 0, 0);
    for (const k of G.karts.slice().sort((a, b) => a.isP - b.isP)) { const [x, y] = mp(k.x, k.z); mg.beginPath(); mg.arc(x, y, k.isP ? 12 : 8, 0, Math.PI * 2); mg.fillStyle = k.c.kart; mg.fill(); mg.lineWidth = k.isP ? 5 : 2; mg.strokeStyle = k.isP ? '#fff' : '#241b2f'; mg.stroke(); }
  }
  const spc = $('#speedo'), sg = spc.getContext('2d');
  let speedoBase = null, speedoKey = '';
  function drawSpeedo(p) {
    const W2 = 400, cx = 200, cy = 210, R0 = 160, a0 = Math.PI * 0.78, a1 = Math.PI * 2.22, kmh = Math.abs(p.speed) * 1.6, f = clamp(kmh / 110, 0, 1);
    const ch = p.drift ? clamp(p.charge / 2.1, 0, 1) : 0, cc = p.charge > 2.1 ? '#ff8a00' : p.charge > 1 ? '#4cc9ff' : '#ffffff';
    const key = Math.round(kmh) + '|' + Math.round(ch * 40) + cc + (p.boost > 0 || p.zoom > 0); if (key === speedoKey) return; speedoKey = key;
    if (!speedoBase) { speedoBase = document.createElement('canvas'); speedoBase.width = speedoBase.height = W2; const b = speedoBase.getContext('2d');
      b.beginPath(); b.arc(cx, cy, R0 + 22, 0, Math.PI * 2); b.fillStyle = 'rgba(18,14,28,.72)'; b.fill();
      b.lineCap = 'round'; b.lineWidth = 20; b.strokeStyle = 'rgba(255,255,255,.14)'; b.beginPath(); b.arc(cx, cy, R0, a0, a1); b.stroke();
      b.lineWidth = 4; b.strokeStyle = 'rgba(255,255,255,.6)';
      for (let i = 0; i <= 11; i++) { const a = a0 + (a1 - a0) * i / 11, r1 = R0 - 26, r2 = R0 - (i % 2 ? 34 : 42); b.beginPath(); b.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); b.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); b.stroke(); } }
    sg.clearRect(0, 0, W2, W2); sg.drawImage(speedoBase, 0, 0);
    sg.lineCap = 'round'; sg.lineWidth = 20;
    const gr = sg.createLinearGradient(40, 0, 360, 0); gr.addColorStop(0, '#35d6a0'); gr.addColorStop(0.6, '#f2b630'); gr.addColorStop(1, '#ff6f91');
    sg.strokeStyle = gr; sg.beginPath(); sg.arc(cx, cy, R0, a0, a0 + (a1 - a0) * Math.max(f, 0.001)); sg.stroke();
    if (ch > 0) { sg.lineWidth = 10; sg.strokeStyle = cc; sg.beginPath(); sg.arc(cx, cy, R0 - 58, a0, a0 + (a1 - a0) * ch); sg.stroke(); }
    const boost = p.boost > 0 || p.zoom > 0;
    sg.fillStyle = boost ? '#ffd23f' : '#ffffff'; sg.textAlign = 'center'; sg.font = 'italic 112px "Black Han Sans", Jua, sans-serif'; sg.fillText(String(Math.round(kmh)), cx, cy + 34);
    sg.font = '30px "Black Han Sans", Jua, sans-serif'; sg.fillStyle = 'rgba(255,255,255,.7)'; sg.fillText(boost ? '질주!' : 'km/h', cx, cy + 86);
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = t => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); };
  let lastHud = {}, hudTick = 0;
  function hud() {
    const p = G.player, l = `LAP ${clamp(p.lap + 1, 1, G.laps)}/${G.laps}`;
    if (lastHud.l !== l) { $('#lapTxt').textContent = l; lastHud.l = l; }
    hudTick = (hudTick + 1) % 3; const slow = hudTick === 0;
    if (slow) $('#timeTxt').textContent = fmt(p.fin ? p.finT : G.raceT);
    const best = p.lapT.length ? fmt(Math.min(...p.lapT)) : '--:--.--'; if (lastHud.b !== best) { $('#bestTxt').textContent = best; lastHud.b = best; }
    const r = p.rank + 1; if (lastHud.r !== r) { $('#pos b').textContent = r; lastHud.r = r; }
    if (lastHud.tr !== p.treats) { drawBones(p.treats); lastHud.tr = p.treats; }
    const jh = G.state === 'race' ? G.jumpHint || 0 : 0; if (lastHud.jh !== jh) { lastHud.jh = jh; $('#touch .tb.big').classList.toggle('hint', jh > 0); $('#jumpHint').hidden = jh !== 2; }
    if (slow) drawMini(); drawSpeedo(p);
    if (p.roll > 0 && Math.floor(G.raceT * 14) !== rollIcon) { rollIcon = Math.floor(G.raceT * 14); ui.item(p); sfx('tick'); }
  }
  function showResults() {
    music('menu'); musicDuck(false);
    const order = G.karts.slice().sort((a, b) => a.rank - b.rank), P = G.player, avg = P.finT / G.laps;
    $('#rTable').innerHTML = order.map((k, i) => { const t = k.dnf ? null : k.fin ? k.finT : G.raceT + (G.laps - k.prog) * avg * 1.03; const who = esc(k.name && k.key && k.key.startsWith('p:') ? k.name : k.c.name); return `<tr class="${k.isP ? 'me' : ''}"><td>${i + 1}위</td><td>${who} <small style="opacity:.65">${k.c.breed}${k.key && k.key.startsWith('p:') && !k.isP ? ' · 친구' : ''}</small></td><td class="r">${t == null ? '기권' : fmt(t)}</td></tr>`; }).join('');
    const pr = P.rank + 1; $('#rTitle').textContent = pr === 1 ? '우승!' : pr <= 3 ? pr + '위 입상!' : pr + '위 완주';
    const bl = P.lapT.length ? Math.min(...P.lapT) : P.finT, rc = G.course, C = COURSES[rc] || COURSES.gp;
    $('#rSub').textContent = `${C.n} · ${DIFF[diff].n} · ${CHARS[sel].name} · 베스트 랩 ${fmt(bl)}`;
    let rh = '';
    if (G.mp) rh = `이번 기록 <b>${fmt(P.finT)}</b><br><span class="hint">온라인 레이스는 다른 사람이 섞여 조건이 달라서 개인 최고 기록에 넣지 않아요.</span>`;
    else {
      const r = REC.submit(rc, diff, P.finT, CHARS[sel].id), b = REC.best(rc, diff);
      rh = `이번 기록 <b>${fmt(P.finT)}</b>`;
      if (r.invalid) rh += `<br>이 기록은 정상 범위(20초~1시간)를 벗어나 저장하지 않았어요`;
      else if (r.isBest && r.prev) rh += ` <span class="newbest">최고 기록 갱신!</span><br>이전 최고 ${fmt(r.prev.t)}보다 <span class="fast">${Math.abs(r.delta).toFixed(2)}초 빨라졌어요</span>`;
      else if (r.isBest) rh += ` <span class="newbest">첫 기록!</span><br>${C.n} · ${DIFF[diff].n}의 첫 완주 기록이에요`;
      else rh += `<br>내 최고 ${fmt(b.t)} · <span class="slow">${r.delta.toFixed(2)}초 느렸어요</span>`;
      const fr = REC.friendsFor(rc, diff)[0];
      if (fr) { const d = Math.round((P.finT - fr.t) * 100) / 100; rh += `<br>친구 1등 ${esc(fr.n)} ${fmt(fr.t)}보다 ${d < 0 ? `<span class="fast">${Math.abs(d).toFixed(2)}초 빠름</span>` : d > 0 ? `<span class="slow">${d.toFixed(2)}초 느림</span>` : '동점'}`; }
      if (!r.saved && !r.invalid) rh += '<br><span class="hint">이 브라우저는 저장이 막혀 있어서 창을 닫으면 기록이 사라져요.</span>';
    }
    $('#rRec').innerHTML = rh; $('#rShare').hidden = !!G.mp;
    $('#rShare').onclick = () => shareRec(rc, diff);
    $('#result').hidden = false; $('#touch').hidden = true; $('#mute').hidden = false; $('.tr').style.visibility = 'hidden';
  }

  // ---------- loop ----------
  addEventListener('resize', () => R.resize());
  let last = performance.now(), t = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const rawDt = Math.min((now - last) / 1000, 0.25), dt = Math.min(rawDt, 0.05); last = now; watchPerf(rawDt);
    if (window.__narFailed) return;
    if (!G) { const pr = loadTick; if (pr !== loadProg) { loadProg = pr; loadProgT = now; $('#loadSlow').hidden = true; } else if (now - loadProgT > 25000) $('#loadSlow').hidden = false; }
    if (!worldDone || !KV[sel]) { runJobs(45); if (worldDone && KV[sel] && !G) boot(); return; }
    if (jobs.length) runJobs(G && G.state !== 'menu' ? 4 : 28);
    if (!G) boot();
    if (!G || window.__narFailed) return;
    t += dt;
    // one bad frame is logged and skipped; if every frame keeps failing the game is stuck, so say so and offer a retry
    try {
      if (MP) MP.tick(dt);
      const fx = G.step(dt, t);
      if (msgT > 0) { msgT -= dt; if (msgT <= 0) $('#msg').style.opacity = 0; }
      if (G.state !== 'menu' && G.state !== 'results') hud();
      R.render(fx);
      frameErr = 0;
    } catch (e) {
      frameErr++; if (frameErr <= 3) console.error('[나르 그랑프리] 프레임 오류:', e);
      if (frameErr >= 30) failLoad('게임 실행 중 문제가 생겼어요', '게임 화면을 계속 그리지 못하고 있어요. 다시 시도를 누르면 처음부터 다시 불러와요. 계속되면 다른 브라우저에서 열어 주세요.', e);
    }
  }
  let frameErr = 0;
  function boot() {
    try { bootInner(); }
    catch (e) { failLoad('게임을 시작하지 못했어요', '불러오기는 끝났지만 메뉴를 여는 중에 오류가 났어요. 다시 시도해 보고, 계속되면 다른 브라우저에서 열어 주세요.', e); }
  }
  function bootInner() {
    G = createGame(R, W, KV, ui);
    applyQuality();
    $('#load').hidden = true;
    enterMenu();
    try { G.assist = localStorage.getItem('nargp-assist') !== '0'; } catch (er) { }
    $('#assistBtn').textContent = '조향 보조: ' + (G.assist ? '켬' : '끔'); $('#assistBtn').hidden = !isTouch;
    MP = createMP(G, { onChange: () => { renderOnline(); if (G.state === 'menu') updMenuLite(); }, startRace: grid => startRace(grid), ready: () => kartsDone === NC, validCourse: c => !!COURSES[c], validDiff: d => !!DIFF[d] });
    $('#nick').value = MP.name; MP.connect();
    try { const vs = new URLSearchParams(location.search).get('vs'); if (vs) { const ok = importVs(vs, true); if (ok) { openRec(); toast('친구 기록을 받았어요! 같은 코스·난이도로 도전해 보세요'); } else toast('링크 속 친구 기록을 읽지 못했어요'); const u = new URL(location.href); u.searchParams.delete('vs'); history.replaceState(null, '', u.toString()); } } catch (e) { console.warn(e); }
    window.__nar = { G, W, R, T, MP };
  }
  setLoad();
  requestAnimationFrame(frame);
}
try { main(); } catch (e) { failLoad('게임을 시작하지 못했어요', '초기화 도중 오류가 났어요. 다시 시도해 보고, 계속되면 다른 브라우저에서 열어 주세요.', e); }
