// One presence-style channel for multiplayer, two transports:
//  - inside claude.ai: the artifact `room` capability (named room per race room)
//  - on the public web: PeerJS WebRTC in a star; the first browser in a room is the relay, others connect to it.
// Every participant keeps ONE small state object; everyone sees everyone's latest object.

const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
const loadScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });

export async function openNet(roomName, onPeers, onStatus = () => {}) {
  const safe = String(roomName).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'main';
  if (window.claude && typeof window.claude.use === 'function') {
    const room = await withTimeout(window.claude.use('room'), 8000).catch(() => null);
    if (!room) { onStatus('off'); return null; }
    let r; try { r = await room.join('nargp-' + safe); } catch (e) { onStatus('off'); return null; }
    let me = null;
    r.onPeers(ch => { const list = ch.peers.map(p => ({ id: p.peer, me: p.isMe && p.sameTab, data: p.presence || {} })); const m = list.find(p => p.me); if (m) me = m.id; onPeers(list); }, () => onStatus('off'));
    r.onConnection(c => onStatus(c ? 'on' : 'connecting'));
    let pending = {}, timer = null;
    const flush = () => { timer = null; const p = pending; pending = {}; r.presence(p).catch(() => {}); };
    return { kind: 'room', room: safe, get me() { return me; }, set(patch) { Object.assign(pending, patch); if (!timer) timer = setTimeout(flush, 66); }, close() { r.leave().catch(() => {}); } };
  }
  // ---- public web: PeerJS ----
  try { if (!window.Peer) await loadScript('https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'); } catch (e) { onStatus('off'); return null; }
  const HOST = 'nargp-v2-' + safe;
  let peer = null, myId = null, isHost = false, hostConn = null, my = {}, all = {}, closed = false, tick = null;
  const conns = new Map();
  const emit = () => onPeers(Object.entries(all).map(([id, data]) => ({ id, me: id === myId, data: data || {} })));
  const cleanup = () => { clearInterval(tick); tick = null; conns.forEach(c => c.close()); conns.clear(); if (peer) { try { peer.destroy(); } catch (e) { } } peer = null; hostConn = null; isHost = false; };
  const retry = () => { if (closed) return; cleanup(); onStatus('connecting'); setTimeout(startHost, 400 + Math.random() * 1600); };
  function startHost() {
    if (closed) return;
    peer = new window.Peer(HOST);
    peer.on('open', id => {
      isHost = true; myId = id; all = { [id]: my }; onStatus('on'); emit();
      tick = setInterval(() => { all[myId] = my; const msg = { all }; conns.forEach(c => { if (c.open) c.send(msg); }); emit(); }, 66);
    });
    peer.on('connection', c => {
      c.on('open', () => conns.set(c.peer, c));
      c.on('data', d => { if (d && typeof d === 'object' && d.p && typeof d.p === 'object') all[c.peer] = d.p; });
      const gone = () => { conns.delete(c.peer); delete all[c.peer]; };
      c.on('close', gone); c.on('error', gone);
    });
    peer.on('error', e => { if (e.type === 'unavailable-id') { cleanup(); startClient(); } else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') retry(); });
    peer.on('disconnected', () => { if (!closed && peer) peer.reconnect(); });
  }
  function startClient() {
    if (closed) return;
    peer = new window.Peer();
    peer.on('open', id => {
      myId = id; hostConn = peer.connect(HOST, { reliable: true });
      hostConn.on('open', () => onStatus('on'));
      hostConn.on('data', d => { if (d && d.all && typeof d.all === 'object') { all = d.all; all[myId] = my; emit(); } });
      hostConn.on('close', retry);
      tick = setInterval(() => { if (hostConn && hostConn.open) hostConn.send({ p: my }); }, 66);
    });
    peer.on('error', e => { if (e.type === 'peer-unavailable' || e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') retry(); });
  }
  onStatus('connecting');
  startHost();
  return {
    kind: 'p2p', room: safe, get me() { return myId; },
    set(patch) { for (const k in patch) { if (patch[k] === null) delete my[k]; else my[k] = patch[k]; } if (myId) all[myId] = my; },
    close() { closed = true; cleanup(); },
  };
}
