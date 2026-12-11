// Room logic (src/mp.js) with a fake presence network: several "tabs" share one presence table.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.location = { hash: '#t' };
globalThis.performance = globalThis.performance || { now: () => Date.now() };
const { createMP } = await import('../src/mp.js');

function world() {
  const table = {}; let n = 0;
  const tabs = [];
  function tab(name, { course = 'gp', diff = 'normal', t0 } = {}) {
    const G = { sel: 0, course, diff, karts: [], player: null, packKart: k => [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], unpackKart: (k, a) => { k.got = (k.got || 0) + 1; } };
    const started = [];
    const hooks = { onChange() {}, ready: () => true, validCourse: c => ['walk', 'gp', 'sports'].includes(c), validDiff: d => ['easy', 'normal', 'hard'].includes(d),
      startRace: grid => { started.push({ grid, course: G.course, diff: G.diff }); G.karts = grid.map(e => ({ key: e.key, ci: e.ci, remote: e.kind === 'remote', v: { root: {}, label: {} } })); G.player = G.karts.find(k => !k.remote && k.key.startsWith('p:')); M.setPhase('race'); } };
    const M = createMP(G, hooks); if (t0) M.t0 = t0;
    let tid = 'peer' + (++n);
    M.net = { get me() { return tid; }, set(p) { const o = table[tid] || (table[tid] = {}); for (const k in p) { if (p[k] === null) delete o[k]; else o[k] = p[k]; } } };
    M.status = 'on';
    const T = { name, G, M, started, hooks, reconnect() { const d = table[tid]; delete table[tid]; tid = 'peer' + (++n); table[tid] = d; }, leave() { delete table[tid]; tabs.splice(tabs.indexOf(T), 1); } };
    M.publish(); tabs.push(T); return T;
  }
  function sync() { for (const T of tabs) T.M.peers = Object.entries(table).map(([id, data]) => ({ id, me: id === T.M.net.me, data: JSON.parse(JSON.stringify(data)) })); }
  function step(times = 2, dt = 0.016) { for (let i = 0; i < times; i++) { sync(); for (const T of tabs) { T.M.tick(dt); T.M.sendT = -1e9; } } }
  return { tab, step, table, sync };
}

test('host course AND difficulty reach every participant', () => {
  const w = world(); const A = w.tab('A', { course: 'sports', diff: 'hard', t0: 1 }), B = w.tab('B', { course: 'walk', diff: 'easy', t0: 2 });
  w.step(); assert.equal(B.M.hostCourse(), 'sports'); assert.equal(B.M.hostDiff(), 'hard');
  A.M.startRace(); w.step(3);
  assert.equal(A.started.length, 1); assert.equal(B.started.length, 1);
  assert.equal(B.started[0].course, 'sports'); assert.equal(B.started[0].diff, 'hard');
  assert.equal(A.M.rid, B.M.rid);
});
test('a late joiner does not start the race that is already running', () => {
  const w = world(); const A = w.tab('A', { t0: 1 }), B = w.tab('B', { t0: 2 }); w.step(); A.M.startRace(); w.step(3);
  const C = w.tab('C', { t0: 3 }); w.step(4);
  assert.equal(C.started.length, 0); assert.equal(C.M.phase, 'lobby');
});
test('a short gap in the host\'s packets does not hand the bots over', () => {
  const w = world(); const A = w.tab('A', { t0: 1 }), B = w.tab('B', { t0: 2 }); w.step(); A.M.startRace(); w.step(3);
  const d = w.table[A.M.net.me]; delete w.table[A.M.net.me]; w.step(2, 1); w.table[A.M.net.me] = d; w.step(2);
  assert.equal(B.M.raceHost, A.M.uid);
});
test('reconnect with a new transport id keeps the same dog in the race', () => {
  const w = world(); const A = w.tab('A', { t0: 1 }), B = w.tab('B', { t0: 2 }); w.step(); A.M.startRace(); w.step(3);
  const bKey = 'p:' + B.M.uid, onA = A.G.karts.find(k => k.key === bKey); const before = onA.got || 0;
  B.reconnect(); w.step(5);
  assert.ok((onA.got || 0) > before, 'A keeps receiving B after B reconnects'); assert.ok(!onA.dnf);
});
test('host leaves mid race: oldest remaining racer takes over the bots, same race id', () => {
  const w = world(); const A = w.tab('A', { t0: 1 }), B = w.tab('B', { t0: 2 }), C = w.tab('C', { t0: 3 }); w.step(); A.M.startRace(); w.step(3);
  const rid = B.M.rid; assert.equal(C.M.raceHost, A.M.uid, 'nobody grabs the bots while the start is still propagating'); A.leave(); w.step(5, 1);
  assert.equal(B.M.raceHost, B.M.uid); assert.equal(C.M.raceHost, B.M.uid);
  assert.equal(B.M.rid, rid); assert.ok(B.G.karts.filter(k => k.key.startsWith('b:')).every(k => !k.remote));
  assert.ok(C.G.karts.filter(k => k.key.startsWith('b:')).every(k => k.remote));
});
test('packets from another race id are ignored', () => {
  const w = world(); const A = w.tab('A', { t0: 1 }), B = w.tab('B', { t0: 2 }); w.step(); A.M.startRace(); w.step(3);
  const onA = A.G.karts.find(k => k.key === 'p:' + B.M.uid); const before = onA.got || 0;
  B.M.rid = 12345; B.M.net.set({ rid: 12345 }); w.step(3);
  assert.equal(onA.got || 0, before);
});
test('an announcement with an unknown course/difficulty does not start anyone', () => {
  const w = world(); const A = w.tab('A', { t0: 1 }), B = w.tab('B', { t0: 2 }); w.step();
  A.G.course = 'moon'; A.M.startRace(); w.step(3);
  assert.equal(B.started.length, 0);
});
