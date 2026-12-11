// Best times per course + difficulty, kept in this browser's localStorage, plus friends' times imported from share codes.
// Nothing here talks to a server: records never sync between devices, and a share code can be edited by hand
// (the checksum only catches copy/paste damage, it does not prove a time is real).
const KEY = 'nargp-rec-v1', FKEY = 'nargp-friends-v1', OLD = 'nargp2-best';
const mem = {}; // fallback when storage is blocked (private mode, disabled cookies): records last until the tab closes
let persist = true;
function read(k, def) {
  let v;
  try { v = localStorage.getItem(k); } catch (e) { persist = false; return k in mem ? mem[k] : def; }
  if (!v) return def;
  try { return JSON.parse(v); } catch (e) { // damaged data: keep a copy aside and start fresh instead of crashing
    try { localStorage.setItem(k + '-broken', v); } catch (e2) { /* ignore */ }
    return def;
  }
}
function write(k, v) {
  mem[k] = v;
  try { localStorage.setItem(k, JSON.stringify(v)); persist = true; return true; } catch (e) { persist = false; return false; }
}
export const canPersist = () => { try { const t = '__nargp_t'; localStorage.setItem(t, '1'); localStorage.removeItem(t); persist = true; } catch (e) { persist = false; } return persist; };

export const keyOf = (c, d) => c + '|' + d;
const okTime = t => typeof t === 'number' && isFinite(t) && t > 20 && t < 3600;
const clean = s => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12);

// keep only well-formed entries: "course|difficulty" -> { t: seconds, dog: id, ts: ms }. Anything else that ended up in
// storage (hand edits, an old or broken version, a half-written value) is dropped instead of breaking the menus.
const KEY_RE = /^[a-z]{1,12}\|[a-z]{1,8}$/;
function normRecs(r) {
  const out = {}; if (!r || typeof r !== 'object' || Array.isArray(r)) return out;
  if (r.__migrated) out.__migrated = 1;
  for (const k of Object.keys(r)) {
    const v = r[k]; if (!KEY_RE.test(k) || !v || typeof v !== 'object') continue;
    const t = typeof v.t === 'number' ? Math.round(v.t * 100) / 100 : NaN; if (!okTime(t)) continue;
    out[k] = { t, dog: clean(v.dog), ts: Number.isFinite(v.ts) ? v.ts : 0 };
  }
  return out;
}
function normFriend(r) {
  if (!r || typeof r !== 'object' || typeof r.c !== 'string' || typeof r.d !== 'string' || typeof r.t !== 'number' || !okTime(r.t)) return null;
  const c = r.c, d = r.d; if (!/^[a-z]{1,12}$/.test(c) || !/^[a-z]{1,8}$/.test(d)) return null;
  return { c, d, t: Math.round(r.t * 100) / 100, dog: clean(r.dog), n: clean(r.n) || '친구', ts: Number.isFinite(r.ts) ? r.ts : 0 };
}

export function all() {
  const r = normRecs(read(KEY, {}));
  // older versions kept one best time per dog + difficulty on the original course: carry the fastest over once
  if (!r.__migrated) {
    const old = read(OLD, {});
    if (old && typeof old === 'object') for (const k in old) {
      const m = /^([a-z]+)-(easy|normal|hard)$/.exec(k), t = old[k];
      if (!m || !okTime(t)) continue;
      const key = keyOf('gp', m[2]);
      if (!r[key] || t < r[key].t) r[key] = { t: Math.round(t * 100) / 100, dog: m[1], ts: 0, old: true };
    }
    r.__migrated = 1; write(KEY, r);
  }
  return r;
}
export function best(c, d) { const r = all()[keyOf(c, d)]; return r && okTime(r.t) ? r : null; }
// returns { prev, isBest, delta } where delta = this time minus the previous best (negative = faster)
export function submit(c, d, t, dog) {
  const r = all(), k = keyOf(c, d), prev = r[k] && okTime(r[k].t) ? r[k] : null;
  t = Math.round(t * 100) / 100;
  if (!okTime(t)) return { prev, isBest: false, delta: null, saved: false, invalid: true };
  const isBest = !prev || t < prev.t;
  if (isBest) { r[k] = { t, dog, ts: Date.now() }; write(KEY, r); }
  return { prev, isBest, delta: prev ? Math.round((t - prev.t) * 100) / 100 : null, saved: persist };
}

// ---- share codes: NAR1.<base64url json>.<checksum> ----
function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }
const b64e = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64d = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
export function encode(c, d, rec, name) {
  const p = JSON.stringify({ v: 1, c, d, t: Math.round(rec.t * 100), g: rec.dog || '', n: clean(name) || '친구', ts: rec.ts || Date.now() });
  const body = b64e(p); return 'NAR1.' + body + '.' + fnv(body);
}
// accepts a bare code or any text/link that contains one; never throws
export function decode(text, validCourses, validDiffs) {
  try {
    const s = String(text || '');
    const m = /NAR1\.([A-Za-z0-9_-]{8,600})\.([a-z0-9]{1,8})/.exec(s.replace(/%2E/gi, '.'));
    if (!m) return { ok: false, err: '기록 코드를 찾지 못했어요. "NAR1."로 시작하는 코드나 공유 링크를 통째로 붙여 넣어 주세요.' };
    if (fnv(m[1]) !== m[2]) return { ok: false, err: '코드가 중간에 잘렸거나 바뀌었어요. 친구에게 다시 받아 주세요.' };
    const o = JSON.parse(b64d(m[1]));
    if (!o || o.v !== 1) return { ok: false, err: '지원하지 않는 기록 코드예요.' };
    if (!validCourses.includes(o.c)) return { ok: false, err: '알 수 없는 코스의 기록이에요.' };
    if (!validDiffs.includes(o.d)) return { ok: false, err: '알 수 없는 난이도의 기록이에요.' };
    const t = o.t / 100; if (!okTime(t)) return { ok: false, err: '기록 시간이 올바르지 않아요.' };
    return { ok: true, rec: { c: o.c, d: o.d, t, dog: clean(o.g), n: clean(o.n) || '친구', ts: Number(o.ts) || 0 } };
  } catch (e) { return { ok: false, err: '기록 코드를 읽지 못했어요. 코드를 다시 복사해 주세요.' }; }
}

// ---- friends' records (same browser only) ----
export function friends() { const f = read(FKEY, []); return Array.isArray(f) ? f.map(normFriend).filter(Boolean).slice(-60) : []; }
export function addFriend(rec) {
  rec = normFriend(rec); if (!rec) return 'bad';
  const f = friends(), i = f.findIndex(r => r.n === rec.n && r.c === rec.c && r.d === rec.d);
  let res = 'new';
  if (i >= 0) { if (rec.t < f[i].t) { f[i] = rec; res = 'better'; } else res = 'same'; } else f.push(rec);
  while (f.length > 60) f.shift();
  write(FKEY, f); return res;
}
export function removeFriend(n, c, d) { write(FKEY, friends().filter(r => !(r.n === n && r.c === c && r.d === d))); }
export function friendsFor(c, d) { return friends().filter(r => r.c === c && r.d === d).sort((a, b) => a.t - b.t); }
