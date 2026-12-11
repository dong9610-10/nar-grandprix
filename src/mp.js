// Multiplayer orchestration over the presence channel (net.js): lobby, host-started races, state sync, item events.
import { openNet } from './net.js';
import { CHARS } from './dogs.js';

export function createMP(G, hooks) {
  let name = ''; try { name = localStorage.getItem('nargp-name') || ''; } catch (e) { }
  if (!name) name = '멍멍이' + (100 + Math.floor(Math.random() * 900));
  // uid: this tab's identity for the whole visit. The transport id (PeerJS / room peer id) can change on a reconnect,
  // so race grids and packets are keyed by uid, never by the transport id.
  const uid = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const M = { net: null, peers: [], status: 'off', name, uid, t0: Date.now(), phase: 'lobby', raceSeen: null, synced: false, rid: null, rules: null, seq: 0, out: [], lastSeq: {}, sendT: 0, raceHost: null, active: false };
  const uidOf = p => (p && p.data && typeof p.data.u === 'string' ? p.data.u : null);
  const room = () => (location.hash || '').replace(/^#/, '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'main';
  M.room = room();

  M.connect = async () => {
    if (M.net) M.net.close();
    M.status = 'connecting'; hooks.onChange();
    M.net = await openNet(M.room, list => { M.peers = list; hooks.onChange(); }, s => { M.status = s; hooks.onChange(); });
    if (!M.net) { M.status = 'off'; hooks.onChange(); return; }
    M.publish();
  };
  M.publish = () => { if (M.net) M.net.set({ u: M.uid, n: M.name.slice(0, 12), ci: G.sel, t0: M.t0, ph: M.phase, rd: !!hooks.ready(), c: String(G.course || 'gp').slice(0, 12), d: String(G.diff || 'normal').slice(0, 8), rid: M.active ? M.rid : null }); };
  M.setName = n => { M.name = String(n || '').trim().slice(0, 12) || M.name; try { localStorage.setItem('nargp-name', M.name); } catch (e) { } M.publish(); hooks.onChange(); };
  const valid = p => p && p.data && typeof p.data.t0 === 'number' && uidOf(p);
  M.humans = () => M.peers.filter(valid);
  const byAge = (a, b) => a.data.t0 - b.data.t0 || (uidOf(a) < uidOf(b) ? -1 : 1);
  M.host = () => { const h = M.humans().slice().sort(byAge); return h[0] || null; };
  M.isHost = () => { const h = M.host(); return !h || h.me; };
  M.lobby = () => M.humans().filter(p => p.data.ph === 'lobby' && p.data.rd);
  M.online = () => !!M.net && M.status === 'on' && M.humans().length > 1;
  // the room races on the host's course
  M.hostCourse = () => { const h = M.host(); return h && h.data && typeof h.data.c === 'string' ? h.data.c : null; };
  M.hostDiff = () => { const h = M.host(); return h && h.data && typeof h.data.d === 'string' ? h.data.d : null; };

  // host: start a race for everyone waiting in the lobby
  M.startRace = () => {
    const humans = M.lobby().sort((a, b) => a.data.t0 - b.data.t0).slice(0, 8), used = new Set(), g = [];
    for (const p of humans) { let ci = p.data.ci | 0; if (ci < 0 || ci > 7 || used.has(ci)) ci = [0, 1, 2, 3, 4, 5, 6, 7].find(i => !used.has(i)); used.add(ci); g.push([uidOf(p), ci, String(p.data.n || '').slice(0, 12)]); }
    const bots = [0, 1, 2, 3, 4, 5, 6, 7].filter(i => !used.has(i));
    M.net.set({ race: { id: Date.now() % 1e9 + Math.floor(Math.random() * 1000), g, bots, c: String(G.course || 'gp'), d: String(G.diff || 'normal') } });
  };
  // everyone: watch the host's race announcement
  // A race announcement only starts dogs that were in the lobby when it appeared. The announcement still sitting in the
  // host's state when we first connect belongs to a race that is already running (or over): it is marked as seen, so a
  // late joiner waits in the lobby instead of starting that race from the grid on its own.
  function watchRace() {
    const h = M.host(); if (!h) return;
    const r = h.data.race;
    if (!M.synced) { M.synced = true; if (r && r.id != null) M.raceSeen = r.id; return; }
    if (!r || r.id === M.raceSeen || !Array.isArray(r.g)) return;
    M.raceSeen = r.id;
    const mine = r.g.find(e => e[0] === M.uid); if (!mine) return;
    if (M.phase !== 'lobby' || !hooks.ready()) return;
    const course = typeof r.c === 'string' && hooks.validCourse && hooks.validCourse(r.c) ? r.c : null;
    const diff = typeof r.d === 'string' && hooks.validDiff && hooks.validDiff(r.d) ? r.d : null;
    if (!course || !diff) return; // an announcement from an older/unknown version: do not start with mixed rules
    M.rid = r.id; M.rules = { c: course, d: diff }; M.raceHost = uidOf(h); M.hostGone = 0; M.active = true; M.lastSeq = {}; M.out = [];
    const grid = [];
    for (const [id, ci, nm] of r.g) grid.push({ ci, kind: id === M.uid ? 'player' : 'remote', key: 'p:' + id, name: nm });
    for (const ci of r.bots || []) grid.push({ ci, kind: h.me ? 'ai' : 'remote', key: 'b:' + ci });
    G.course = course; G.diff = diff;
    hooks.startRace(grid);
  }
  M.setPhase = ph => { M.phase = ph; if (ph === 'lobby') { M.active = false; M.rid = null; if (M.net) M.net.set({ s: null, b: null, e: null }); } M.publish(); };

  G.onEvent = ev => { if (!M.active) return; M.out.push([++M.seq, ...ev]); if (M.out.length > 12) M.out.shift(); };
  G.onRemoteHit = (k, msg) => G.onEvent(['hit', k.key, String(msg || '').slice(0, 32)]);

  M.tick = (dt) => {
    if (!M.net) return;
    if (M.phase === 'lobby') watchRace();
    if (!M.active || !G.karts.length) return;
    const now = performance.now(), byKey = {}; for (const k of G.karts) byKey[k.key] = k;
    // incoming
    // only packets from dogs in THIS race (same race id) are used: a peer still in an older race, or already back in
    // the lobby, never moves our dogs
    const present = new Set(), inRace = [];
    for (const p of M.peers) {
      const u = uidOf(p); if (p.me || !p.data || !u || u === M.uid) continue;
      if (p.data.rid !== M.rid) continue;
      present.add('p:' + u); inRace.push(p);
      const k = byKey['p:' + u]; if (k && p.data.s) G.unpackKart(k, p.data.s);
      if (u === M.raceHost && p.data.b && typeof p.data.b === 'object') for (const ci in p.data.b) { const bk = byKey['b:' + ci]; if (bk && bk.remote) G.unpackKart(bk, p.data.b[ci]); }
      if (Array.isArray(p.data.e)) for (const ev of p.data.e) {
        if (!Array.isArray(ev) || typeof ev[0] !== 'number' || ev[0] <= (M.lastSeq[u] || 0)) continue;
        M.lastSeq[u] = ev[0]; const owner = byKey['p:' + u], type = ev[1];
        if (type === 'hit') { const tk = byKey[ev[2]]; if (tk && !tk.remote) G.applyHit(tk, String(ev[3] || '').slice(0, 32)); }
        else if (type === 'mud' && Number.isFinite(ev[2]) && Number.isFinite(ev[3])) G.remoteMud(ev[2], ev[3], owner);
        else if (type === 'sq' && Number.isFinite(ev[2]) && Number.isFinite(ev[3])) G.remoteSqueak(ev[2], ev[3], owner);
        else if (type === 'ball' && Number.isFinite(ev[2]) && Number.isFinite(ev[3]) && Number.isFinite(ev[4])) G.remoteBall(ev[2], ev[3], Math.min(ev[4], 120), String(ev[5] || ''), owner);
        else if (type === 'sqr' && Number.isFinite(ev[2]) && Number.isFinite(ev[3]) && Number.isFinite(ev[4])) G.remoteSquirrel(ev[2], ev[3], Math.min(ev[4], 140), String(ev[5] || ''), owner);
        else if (type === 'bell' && Number.isFinite(ev[2])) G.remoteBell(ev[2], owner);
        else if (type === 'fris' && Number.isFinite(ev[2]) && Number.isFinite(ev[3]) && Number.isFinite(ev[4])) G.remoteFrisbee(ev[2], ev[3], Math.min(ev[4], 140), owner);
        else if (type === 'saus' && Number.isFinite(ev[2]) && Number.isFinite(ev[3])) G.remoteSausage(ev[2], ev[3], owner);
      }
    }
    // players who left: hide their dog
    for (const k of G.karts) if (k.key.startsWith('p:') && k.remote && !present.has(k.key)) { k.gone = (k.gone || 0) + dt; if (k.gone > 3 && !k.fin) { k.v.root.visible = false; k.v.label.visible = false; k.fin = true; k.finT = 0; k.dnf = true; } } else k.gone = 0;
    // the dog running the bots left this race (closed the tab or went back to the lobby): the oldest dog still in this
    // race takes them over, so the race keeps the same id, course and difficulty
    // (only after it has been missing for a few seconds: right after the start, peers' race ids are still arriving)
    if (M.raceHost !== M.uid && !present.has('p:' + M.raceHost)) M.hostGone = (M.hostGone || 0) + dt; else M.hostGone = 0;
    if (M.hostGone > 3) {
      M.hostGone = 0;
      const next = inRace.concat([{ data: { t0: M.t0, u: M.uid } }]).sort(byAge)[0];
      M.raceHost = uidOf(next);
      if (M.raceHost === M.uid) for (const k of G.karts) if (k.key.startsWith('b:') && k.remote) { k.remote = false; k.net = null; }
    }
    // outgoing (15 Hz)
    if (now - M.sendT > 66) {
      M.sendT = now;
      const patch = { s: G.packKart(G.player), e: M.out, rid: M.rid };
      if (M.raceHost === M.uid) { const b = {}; for (const k of G.karts) if (k.key.startsWith('b:') && !k.remote) b[k.ci] = G.packKart(k); patch.b = b; }
      M.net.set(patch);
    }
  };
  return M;
}
