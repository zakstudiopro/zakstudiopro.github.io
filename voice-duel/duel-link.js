/* Voice Duel — the challenge link.
   A score travels in the URL, so there is no server, no account and no
   database. The payload is four numbers and a line id, base64url after the
   hash, which browsers never send to a server: the link is the whole game.

   Nothing is trusted on the way back in. A hand-edited link can claim any
   score, which is fine between friends; the page only ever reads numbers and
   a known line id out of it, and draws them as text. */

import { byId } from './lines.js';

const KEY = 'd';

function toB64url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s) {
  const pad = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(pad + '='.repeat((4 - (pad.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeChallenge({ line, total, room, delivery }) {
  return toB64url(JSON.stringify({ v: 1, l: line, s: total, r: room, d: delivery }));
}

/* Returns null when there is no duel in the link at all, and a reason when
   there is one but it cannot be read. The page says which, rather than
   silently pretending the link was never there. */
export function decodeChallenge(hash) {
  const raw = String(hash || '').replace(/^#/, '');
  if (!raw) return null;
  const m = raw.split('&').find((p) => p.startsWith(KEY + '='));
  if (!m) return null;
  let data;
  try { data = JSON.parse(fromB64url(m.slice(KEY.length + 1))); } catch (e) { return { ok: false, reason: 'bad' }; }
  if (!data || typeof data !== 'object') return { ok: false, reason: 'bad' };
  if (!Number.isFinite(data.v)) return { ok: false, reason: 'bad' };
  if (data.v !== 1) return { ok: false, reason: 'version' };
  if (!byId(data.l)) return { ok: false, reason: 'line' };
  const total = Number(data.s);
  const room = Number(data.r);
  const delivery = Number(data.d);
  if (!Number.isFinite(total) || total < 0 || total > 100) return { ok: false, reason: 'bad' };
  return {
    ok: true,
    line: data.l,
    total: Math.round(total),
    room: Number.isFinite(room) ? Math.round(room) : null,
    delivery: Number.isFinite(delivery) ? Math.round(delivery) : null,
  };
}

export function challengeUrl(challenge) {
  const base = location.origin + location.pathname;
  return base + '#' + KEY + '=' + encodeChallenge(challenge);
}
