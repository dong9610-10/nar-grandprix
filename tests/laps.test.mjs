// Lap counting rules (src/laps.js): only full, in-order laps count.
import test from 'node:test';
import assert from 'node:assert/strict';
import { initLap, advance, CPN } from '../src/laps.js';
const N = 2400;
// drive from idx a to b (signed number of samples, may cross the line) in small steps, like the game does
function drive(k, from, delta, step = 7) {
  let i = from; const dir = Math.sign(delta), evs = [];
  for (let d = 0; Math.abs(d) < Math.abs(delta);) { const s = Math.min(step, Math.abs(delta) - Math.abs(d)) * dir; const ni = ((i + s) % N + N) % N; const e = advance(k, i, ni, N); if (e) evs.push(e); i = ni; d += s; }
  return { i, evs };
}
const fresh = () => { const k = {}; initLap(k); return k; };

test('grid start: first forward crossing starts lap 0', () => {
  const k = fresh(); const r = drive(k, N - 60, 80);
  assert.equal(k.lap, 0); assert.deepEqual(r.evs, ['lap']);
});
test('three normal laps count', () => {
  const k = fresh(); let r = drive(k, N - 60, 80); r = drive(k, r.i, 3 * N);
  assert.equal(k.lap, 3);
});
test('rocking back and forth over the line never adds a lap', () => {
  const k = fresh(); let r = drive(k, N - 60, 80);
  for (let n = 0; n < 20; n++) { r = drive(k, r.i, -40); r = drive(k, r.i, 40); }
  assert.equal(k.lap, 0);
});
test('reversing a whole lap then driving forward: no free lap', () => {
  const k = fresh(); let r = drive(k, N - 60, 80);           // lap 0 at idx 20
  r = drive(k, r.i, -N);                                     // backward one full loop: a lap is taken away
  assert.equal(k.lap, -1);
  r = drive(k, r.i, 40);                                     // a little forward: still nothing
  assert.equal(k.lap, -1);
  r = drive(k, r.i, N - 40);                                 // the lost lap has to be driven again in full
  assert.equal(k.lap, 0);
});
test('crossing the line backward then forward right away is net zero', () => {
  const k = fresh(); let r = drive(k, N - 60, 80); r = drive(k, r.i, N); assert.equal(k.lap, 1);
  r = drive(k, r.i, -60); assert.equal(k.lap, 0); r = drive(k, r.i, 60); assert.equal(k.lap, 1);
});
test('index jump across most of the track (projection glitch / teleport) does not give a lap', () => {
  const k = fresh(); let r = drive(k, N - 60, 80);           // lap 0, idx 20
  // jump straight from sector 1 to just before the line, then cross it
  advance(k, 300, 2350, N); advance(k, 2350, 10, N);
  assert.equal(k.lap, 0);
  // the same jump done the other way round (forward across most of the loop) gives no lap either
  const k2 = fresh(); drive(k2, N - 60, 80); advance(k2, 20, 1300, N); advance(k2, 1300, 2390, N); const e = advance(k2, 2390, 5, N);
  assert.equal(k2.lap, 0); assert.equal(e, 'skip');
  // the dog can still complete a proper lap afterwards (no soft lock)
  r = drive(k, 10, N); assert.equal(k.lap, 1);
});
test('jitter back and forth over a checkpoint is harmless', () => {
  const k = fresh(); let r = drive(k, N - 60, 80);
  r = drive(k, r.i, 280); for (let n = 0; n < 10; n++) { advance(k, 295, 305, N); advance(k, 305, 295, N); }
  r = drive(k, 295, N - 295 + 20); assert.equal(k.lap, 1);
});
test('a big single step (whistle teleport, 38 samples) still passes the checkpoint it jumps over', () => {
  const k = fresh(); let r = drive(k, N - 60, 80);
  r = drive(k, r.i, 280 - r.i); const e = advance(k, 280, 318, N); assert.equal(e, null); assert.equal(k.cp, 2);
  r = drive(k, 318, N - 318 + 10); assert.equal(k.lap, 1);
});
test('CPN checkpoints exist', () => assert.equal(CPN, 8));
