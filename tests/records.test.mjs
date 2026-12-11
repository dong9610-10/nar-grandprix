// Records and share codes (src/records.js) with a fake localStorage.
import test from 'node:test';
import assert from 'node:assert/strict';
const store = {}; let blocked = false;
globalThis.localStorage = { getItem: k => { if (blocked) throw new Error('blocked'); return k in store ? store[k] : null; }, setItem: (k, v) => { if (blocked) throw new Error('blocked'); store[k] = String(v); }, removeItem: k => { delete store[k]; } };
const R = await import('../src/records.js');
const C = ['walk', 'gp', 'sports'], D = ['easy', 'normal', 'hard'];
const reset = () => { for (const k in store) delete store[k]; blocked = false; };

test('best only improves, keys are separate', () => {
  reset();
  assert.equal(R.submit('gp', 'normal', 150.5, 'nar').isBest, true);
  const s = R.submit('gp', 'normal', 155, 'nar'); assert.equal(s.isBest, false); assert.equal(s.delta, 4.5);
  const f = R.submit('gp', 'normal', 148.25, 'nar'); assert.equal(f.isBest, true); assert.equal(f.delta, -2.25);
  R.submit('walk', 'normal', 100, 'nar');
  assert.equal(R.best('gp', 'normal').t, 148.25); assert.equal(R.best('walk', 'normal').t, 100); assert.equal(R.best('sports', 'normal'), null);
});
test('impossible times are not saved', () => {
  reset(); const r = R.submit('gp', 'easy', 3, 'nar'); assert.equal(r.invalid, true); assert.equal(R.best('gp', 'easy'), null);
  assert.equal(R.submit('gp', 'easy', NaN, 'nar').invalid, true);
});
test('broken JSON in storage: starts fresh, keeps a copy, does not claim storage is blocked', () => {
  reset(); store['nargp-rec-v1'] = '{{{'; assert.deepEqual(Object.keys(R.all()).filter(k => k !== '__migrated'), []);
  assert.equal(store['nargp-rec-v1-broken'], '{{{');
  assert.equal(R.submit('gp', 'normal', 120, 'nar').saved, true);
});
test('junk entries are normalised away', () => {
  reset();
  store['nargp-rec-v1'] = JSON.stringify({ __migrated: 1, 'gp|normal': { t: '120', dog: 'x' }, 'walk|hard': { t: 99.123, dog: '<img src=x onerror=alert(1)>' }, 'x|y|z': { t: 100 }, 'sports|easy': 5, 'gp|easy': { t: 1e9 } });
  const a = R.all(); assert.deepEqual(Object.keys(a).sort(), ['__migrated', 'walk|hard']);
  assert.equal(a['walk|hard'].t, 99.12); assert.ok(!/[<>]/.test(a['walk|hard'].dog));
  store['nargp-friends-v1'] = JSON.stringify([{ c: 'gp', d: 'normal', t: 130, n: '<b>해커</b>' }, { c: 'gp', d: 'normal', t: 'x' }, null, 5, { c: '<x>', d: 'normal', t: 120 }]);
  const f = R.friends(); assert.equal(f.length, 1); assert.ok(!/[<>]/.test(f[0].n));
});
test('share code round trip, tampering, garbage, wrong course', () => {
  reset();
  const code = R.encode('gp', 'normal', { t: 148.25, dog: 'kong' }, '친구');
  const ok = R.decode('보세요 https://x/?vs=' + code + ' 끝', C, D); assert.equal(ok.ok, true); assert.equal(ok.rec.t, 148.25);
  const p = code.split('.'); assert.equal(R.decode(p[0] + '.' + p[1].slice(0, -2) + 'AA.' + p[2], C, D).ok, false);
  for (const junk of ['', 'asdf', 'NAR1.', 'NAR1.%%%%.zz', null, undefined, {}, 'NAR1.' + 'A'.repeat(700) + '.abc']) assert.equal(R.decode(junk, C, D).ok, false);
  assert.equal(R.decode(R.encode('moon', 'normal', { t: 120 }, 'x'), C, D).ok, false);
  const evil = R.decode(R.encode('gp', 'normal', { t: 120 }, '<script>alert(1)</script>'), C, D);
  assert.equal(evil.ok, true); assert.ok(!/[<>]/.test(evil.rec.n));
});
test('friends: dedupe, keep faster, compare only same course+difficulty', () => {
  reset();
  assert.equal(R.addFriend({ c: 'gp', d: 'normal', t: 150, n: 'a' }), 'new');
  assert.equal(R.addFriend({ c: 'gp', d: 'normal', t: 160, n: 'a' }), 'same');
  assert.equal(R.addFriend({ c: 'gp', d: 'normal', t: 140, n: 'a' }), 'better');
  assert.equal(R.addFriend({ c: 'walk', d: 'normal', t: 90, n: 'a' }), 'new');
  assert.equal(R.addFriend({ c: 'gp', d: 'normal', t: 'x', n: 'b' }), 'bad');
  assert.equal(R.friendsFor('gp', 'normal').length, 1); assert.equal(R.friendsFor('gp', 'normal')[0].t, 140);
  assert.equal(R.friendsFor('sports', 'normal').length, 0);
});
test('storage blocked: game keeps working in memory and says it is not saved', () => {
  reset(); blocked = true;
  const r = R.submit('gp', 'hard', 150, 'nar'); assert.equal(r.saved, false); assert.equal(R.canPersist(), false);
  assert.equal(R.best('gp', 'hard').t, 150);
});
