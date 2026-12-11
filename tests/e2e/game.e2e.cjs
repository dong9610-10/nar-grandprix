// Browser checks on the built index.html (needs Playwright + Chromium; uses SwiftShader software WebGL).
//   node tests/e2e/game.e2e.cjs            run everything
//   node tests/e2e/game.e2e.cjs laps walls  run some groups
const path = require('path'), { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8799, URL0 = `http://localhost:${PORT}/index.html`;
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const results = []; const ok = (name, cond, info = '') => { results.push([cond ? 'PASS' : 'FAIL', name, info]); console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); };
async function open(b, { course = 'gp', diff = 'normal', hash = '', vp = { width: 640, height: 360 } } = {}) {
  const p = await (await b.newContext({ viewport: vp })).newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push(String(e)));
  await p.route('**/fonts.googleapis.com/**', r => r.abort()); if (!hash) await p.route('**/peerjs**', r => r.abort());
  await p.addInitScript(([c, d]) => { try { localStorage.setItem('nargp2', JSON.stringify({ sel: 0, diff: d, course: c, q: 'low' })); } catch (e) { } }, [course, diff]);
  await p.goto(URL0 + hash);
  await p.waitForFunction(() => window.__nar && !document.querySelector('#start').disabled, null, { timeout: 900000 });
  return p;
}
async function race(p) { await p.evaluate(() => document.querySelector('#start').click()); await p.waitForFunction(() => __nar.G.state === 'race', null, { timeout: 60000 }); }

const groups = {
  // laps: cheating by reversing, rocking on the line, or jumping the dog around must not add laps
  async laps(b) {
    const p = await open(b); await race(p);
    const r = await p.evaluate(() => {
      const { G, T } = __nar, P = G.player, N = T.N, out = {};
      const place = (i, lat = 0) => { const [x, , z] = T.at(i, lat); P.x = x; P.z = z; P.idx = ((i % N) + N) % N; P.h = T.heading(P.idx); P.speed = 25; P.vx = Math.sin(P.h) * 25; P.vz = Math.cos(P.h) * 25; T.project(P); };
      const run = (sec, gas = 1) => { G.inp.gas = gas; G.inp.brake = gas < 0 ? 1 : 0; for (let i = 0; i < sec * 60; i++) G.step(1 / 60, i / 60); G.inp.gas = 0; G.inp.brake = 0; };
      out.start = P.lap;
      run(2); out.afterStart = P.lap;                                   // drove over the line from the grid: lap 0
      // 1) teleport back before the line and drive over it again (skipping the whole lap)
      for (let n = 0; n < 3; n++) { place(N - 40); run(2.5); }
      out.teleportLoop = P.lap;
      // 2) rock back and forth over the line
      place(30); for (let n = 0; n < 4; n++) { P.h += Math.PI; P.speed = 20; run(1.2); P.h += Math.PI; P.speed = 20; run(1.2); }
      out.rocking = P.lap;
      // 3) the lap still counts when it is really driven: walk the dog through every checkpoint, then over the line
      place(60); for (let f = 0; f < 60 * 120 && P.lap < 1; f++) { const [x, , z] = T.at(P.idx, 0); P.x = x; P.z = z; P.y = Math.max(P.y, 0); P.h = T.heading(P.idx); P.speed = 45; P.vx = Math.sin(P.h) * 45; P.vz = Math.cos(P.h) * 45; P.stun = 0; P.spin = 0; G.step(1 / 60, f / 60); }
      out.realLap = P.lap; out.state = G.state; out.prog = +P.prog.toFixed(3);
      return out;
    });
    ok('laps: grid start gives lap 0', r.afterStart === 0, JSON.stringify(r));
    ok('laps: teleporting back before the line gives no lap', r.teleportLoop === 0);
    ok('laps: rocking over the line gives no lap', r.rocking === 0);
    ok('laps: a lap driven through every checkpoint counts', r.realLap === 1);
    ok('laps: no page errors', !p.errs.length, p.errs.slice(0, 2).join(' | '));
    await p.close();
  },
  // walls: the barrier is only open at the shortcut gaps, in both directions
  async walls(b) {
    for (const course of ['walk', 'gp', 'sports']) {
      const p = await open(b, { course }); await race(p);
      const r = await p.evaluate(() => {
        const { G, T } = __nar, P = G.player, S = G.SC.act, N = T.N, out = {};
        const at = (i, lat) => { const [x, , z] = T.at(i, lat); return [x, z]; };
        const place = (i, lat, ang, sp = 30) => { const [x, z] = at(i, lat); P.x = x; P.z = z; P.idx = i; T.project(P); P.h = T.heading(i) + ang; P.speed = sp; P.vx = Math.sin(P.h) * sp; P.vz = Math.cos(P.h) * sp; G.SC.reset(P); };
        const run = sec => { G.inp.gas = 1; for (let i = 0; i < sec * 60; i++) { P.speed = Math.max(P.speed, 20); G.step(1 / 60, i / 60); } G.inp.gas = 0; };
        // a road spot along the shortcut with no gap: middle of the bend
        const mid = (S.a + Math.round(((S.b - S.a + N) % N) / 2)) % N;
        out.midInGap = G.SC.inGap(mid);
        // steer straight at the barrier from the road (towards the shortcut side)
        place(mid, S.side * 14, -S.side * 1.2); let maxOut = 0; for (let n = 0; n < 90; n++) { run(1 / 60); maxOut = Math.max(maxOut, P.lat * S.side); }
        out.throughWall = maxOut; out.outFlag = !!P.scOut;
        // from the trail (outside the wall) steer back at the barrier in the middle: must stay outside
        // (just outside the barrier in the middle of the bend, already "out", steering at the road)
        place(mid, S.side * 20, 0); P.scOut = true; P.h = T.heading(mid) - S.side * 1.4; P.speed = 30; P.vx = Math.sin(P.h) * 30; P.vz = Math.cos(P.h) * 30;
        let minOut = 1e9; for (let n = 0; n < 120; n++) { run(1 / 60); minOut = Math.min(minOut, P.lat * S.side); }
        out.backThroughWall = minOut;
        // the real entrance still works: start on the trail's first samples and drive along it
        const j0 = 2; P.x = S.x[j0]; P.z = S.z[j0]; P.idx = S.idx[j0]; T.project(P); G.SC.reset(P); P.h = Math.atan2(S.x[j0 + 6] - S.x[j0], S.z[j0 + 6] - S.z[j0]); P.speed = 25; P.vx = Math.sin(P.h) * 25; P.vz = Math.cos(P.h) * 25;
        let reachedOut = false; for (let n = 0; n < 60 * 6; n++) { const nn = G.SC.near(S, P.x, P.z), jj = Math.min(S.x.length - 1, nn.j + 10); P.h = Math.atan2(S.x[jj] - P.x, S.z[jj] - P.z); P.speed = Math.max(P.speed, 22); G.inp.gas = 1; G.step(1 / 60, n / 60); if (P.scOut) reachedOut = true; }
        out.entered = reachedOut;
        return out;
      });
      ok(`walls(${course}): middle of the bend is not a gap`, r.midInGap === false);
      ok(`walls(${course}): cannot drive out through a solid barrier`, r.throughWall <= T_WALL_OK && !r.outFlag, JSON.stringify(r));
      ok(`walls(${course}): cannot come back in through a solid barrier`, r.backThroughWall >= 19.4, 'minLat ' + r.backThroughWall.toFixed(2));
      ok(`walls(${course}): the marked entrance still leads onto the trail`, r.entered);
      ok(`walls(${course}): no page errors`, !p.errs.length, p.errs.slice(0, 2).join(' | '));
      await p.close();
    }
  },
  // frame errors: one bad frame is skipped, a stuck loop shows the error screen with a retry button
  async frames(b) {
    const p = await open(b);
    const r = await p.evaluate(async () => {
      const { G } = __nar, orig = G.step; let n = 0;
      G.step = (...a) => { if (n++ < 1) throw new Error('test: one bad frame'); return orig(...a); };
      await new Promise(r => setTimeout(r, 1500));
      const after1 = { failed: !!window.__narFailed };
      G.step = () => { throw new Error('test: stuck frame'); };
      await new Promise(r => setTimeout(r, 3000));
      return { after1, failed: !!window.__narFailed, title: document.getElementById('errTitle').textContent, detail: document.getElementById('errCode').textContent, retry: !document.getElementById('errRetry').closest('[hidden]') };
    });
    ok('frames: a single bad frame does not stop the game', r.after1.failed === false);
    ok('frames: a frame that keeps failing shows the error screen', r.failed && /실행 중/.test(r.title), JSON.stringify(r));
    ok('frames: the error screen shows the error text and a retry button', /stuck frame/.test(r.detail) && r.retry);
    await p.close();
  },
  // loading: WebGL missing -> clear message; slow network -> still loads (no false failure)
  async loading() {
    const b1 = await chromium.launch({ args: ['--disable-webgl', '--disable-3d-apis'] });
    const p = await b1.newPage(); await p.goto(URL0); await p.waitForTimeout(6000);
    const r = await p.evaluate(() => ({ failed: !!window.__narFailed, title: document.getElementById('errTitle').textContent, detail: document.getElementById('errCode').textContent }));
    ok('loading: no WebGL shows the WebGL explanation', r.failed && /WebGL/.test(r.title), JSON.stringify(r));
    await b1.close();
    const b2 = await chromium.launch({ args: GL }); const p2 = await b2.newPage();
    const cdp = await p2.context().newCDPSession(p2);
    await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: 120 * 1024, uploadThroughput: 120 * 1024 });
    await p2.route('**/peerjs**', r => r.abort()); await p2.route('**/fonts.googleapis.com/**', r => r.abort());
    const t0 = Date.now(); await p2.goto(URL0, { timeout: 300000 });
    await p2.waitForFunction(() => window.__nar || window.__narFailed, null, { timeout: 900000 });
    const r2 = await p2.evaluate(() => ({ failed: !!window.__narFailed, title: window.__narFailed ? document.getElementById('errTitle').textContent : '' }));
    ok('loading: a slow (~120 KB/s) download still loads without a false error', !r2.failed, `took ${((Date.now() - t0) / 1000).toFixed(0)}s ${r2.title}`);
    await b2.close();
  },
  // laps on the big screen follow the course
  async screen(b) {
    const p = await open(b, { course: 'walk' }); await race(p);
    const r = await p.evaluate(() => { const { G } = __nar; for (let i = 0; i < 60 * 4; i++) G.step(1 / 60, i / 60); return { laps: G.laps, scr: (G.lastScreen || '') }; });
    const txt = await p.evaluate(() => window.__scrTxt || '');
    ok('screen: walk course has 2 laps', r.laps === 2);
    await p.close();
  },
  // online: two tabs in one room, host picks course+difficulty, both race the same rules
  async online(b) {
    const room = '#e2e' + Math.random().toString(36).slice(2, 7);
    const A = await open(b, { course: 'sports', diff: 'hard', hash: room }); const B = await open(b, { course: 'walk', diff: 'easy', hash: room });
    await A.waitForFunction(() => document.querySelectorAll('#onList .chip').length >= 2, null, { timeout: 60000 }).catch(() => {});
    await B.waitForTimeout(3000);
    const lob = await B.evaluate(() => ({ c: document.querySelector('#course .seg.on')?.dataset.c, d: document.querySelector('#diff .seg.on')?.dataset.d, dis: document.querySelectorAll('#diff .seg.dis').length }));
    ok('online: guest menu shows host course and difficulty, locked', lob.c === 'sports' && lob.d === 'hard' && lob.dis === 2, JSON.stringify(lob));
    await A.evaluate(() => document.querySelector('#start').click());
    for (const p of [A, B]) await p.waitForFunction(() => __nar.G.state === 'race', null, { timeout: 120000 }).catch(() => {});
    await A.waitForTimeout(3000);
    const s = await Promise.all([A, B].map(p => p.evaluate(() => { const { G, MP } = __nar; return { st: G.state, c: G.course, d: G.diff, laps: G.laps, rid: MP.rid, remotes: G.karts.filter(k => k.net).length }; })));
    ok('online: both race the same course, difficulty, laps and race id', s[0].st === 'race' && s[1].st === 'race' && s[0].c === s[1].c && s[0].d === s[1].d && s[0].d === 'hard' && s[0].laps === s[1].laps && s[0].rid === s[1].rid, JSON.stringify(s));
    ok('online: guest receives the other dogs', s[1].remotes >= 7, 'remotes ' + s[1].remotes);
    ok('online: no page errors', !A.errs.length && !B.errs.length, A.errs.concat(B.errs).slice(0, 2).join(' | '));
    await A.close(); await B.close();
  },
};
const T_WALL_OK = 17.6; // road side of the wall clamp (WALL - 1 = 17.5) plus rounding

(async () => {
  const srv = require('./serve.cjs')(ROOT, PORT);
  const want = process.argv.slice(2), names = want.length ? want : Object.keys(groups);
  const b = await chromium.launch({ args: GL });
  for (const n of names) { try { await groups[n](b); } catch (e) { ok(n + ': ran without crashing', false, String(e).slice(0, 300)); } }
  await b.close(); srv.close();
  const fail = results.filter(r => r[0] === 'FAIL').length; console.log(`\n${results.length - fail} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
