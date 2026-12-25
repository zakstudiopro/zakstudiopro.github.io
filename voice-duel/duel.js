/* Voice Duel — the score.
   Two halves, one number out of a hundred.

   The room (40) is the mic check's five readings, judged by the engine's own
   thresholds. The delivery (60) is how the line was said: pace, beats, energy.
   Delivery carries more because a duel is about the read, and a slightly live
   room should not erase a good one.

   Pure function. It takes the engine's numbers and the delivery measurements
   and returns the readings the page draws. Nothing here touches the DOM, so
   phase two's live match can score a take the same way. */

import { classify } from './miccheck-engine.js';

const ROOM_MAX = 30;
const DELIVERY_MAX = 70;
const EACH_ROOM = 6;
const PACE_MAX = 24;
const BEATS_MAX = 23;
const ENERGY_MAX = 23;

/* The room is worth less than the read on purpose. A quiet room is easy to
   find and a good read is not, so a live room must not outscore a better
   performance: measured on the same take, a hiss bad enough to fail the noise
   reading costs 18 points, and the delivery half can carry more than that. */
const ROOM_POINTS = {
  noise: { good: 6, watch: 4, fix: 1 },
  level: { good: 6, a_little_low: 4, low: 2, hot: 2, clipping: 0, unknown: 3 },
  reverb: { good: 6, watch: 4, fix: 1, unknown: 3 },
  sibilance: { good: 6, watch: 4, fix: 1, unknown: 3 },
  distance: { normal: 6, close: 2, far: 2, unknown: 3 },
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round1 = (v) => Math.round(v * 10) / 10;

/* Pace: the line against the time the studio would take over it.
   Full marks inside twelve percent either way, gone at forty. */
function pacePoints(spanSec, target) {
  const ratio = spanSec / target;
  const miss = Math.abs(ratio - 1);
  const points = PACE_MAX * clamp(1 - miss / 0.45, 0, 1);
  const status = miss <= 0.12 ? 'good' : miss <= 0.25 ? 'watch' : 'fix';
  return { points: round1(points), status, ratio, spanSec, target };
}

/* Beats: a line needs air in it. A long line with none reads flat; a take
   chopped into pieces reads hesitant; a hole in the middle loses the room. */
function pausePoints(d, wordCount) {
  let points = BEATS_MAX;
  if (wordCount >= 8 && d.pauseCount === 0) points -= 5;
  if (d.pauseCount > 6) points -= (d.pauseCount - 6) * 3;
  if (d.longestPause > 1.2) points -= 4;
  if (d.longestPause > 2.0) points -= 4;
  points = clamp(points, 0, BEATS_MAX);
  const status = points >= BEATS_MAX * 0.8 ? 'good' : points >= BEATS_MAX * 0.55 ? 'watch' : 'fix';
  return { points: round1(points), status, count: d.pauseCount, longest: d.longestPause };
}

/* Energy: how far the level travels across the line. A read that never moves
   is a read with nothing in it; a read that swings wildly is shouting. */
/* A read with 20 dB between its quietest and loudest word is not shouting,
   it is acting. Only a genuinely flat take is marked down, and only an
   extreme swing loses anything at the top. */
function energyPoints(spreadDb) {
  let points;
  if (spreadDb <= 9) points = ENERGY_MAX * clamp((spreadDb - 3) / 6, 0, 1);
  else if (spreadDb <= 24) points = ENERGY_MAX;
  else points = Math.max(ENERGY_MAX * 0.5, ENERGY_MAX - (spreadDb - 24) * 1.2);
  points = round1(points);
  const status = points >= ENERGY_MAX * 0.8 ? 'good' : points >= ENERGY_MAX * 0.55 ? 'watch' : 'fix';
  return { points, status, spreadDb };
}

export function scoreTake(engineResult, delivery, line, lang) {
  const v = classify(engineResult);
  if (!v || !delivery) return null;

  const readings = [];

  for (const id of ['noise', 'level', 'reverb', 'sibilance', 'distance']) {
    const status = v[id].status;
    const table = ROOM_POINTS[id];
    const points = Number.isFinite(table[status]) ? table[status] : 4;
    readings.push({
      id,
      group: 'room',
      status: points >= 7 ? 'good' : points >= 4 ? 'watch' : 'fix',
      raw: status,
      points,
      max: EACH_ROOM,
      metric: v[id],
    });
  }

  const words = (lang === 'ar' ? line.ar : line.en).trim().split(/\s+/).length;
  const target = line.target[lang] || line.target.en;
  const pace = pacePoints(delivery.spanSec, target);
  const beats = pausePoints(delivery, words);
  const energy = energyPoints(delivery.spreadDb);

  readings.push({ id: 'pace', group: 'delivery', status: pace.status, points: pace.points, max: PACE_MAX, metric: pace });
  readings.push({ id: 'beats', group: 'delivery', status: beats.status, points: beats.points, max: BEATS_MAX, metric: beats });
  readings.push({ id: 'energy', group: 'delivery', status: energy.status, points: energy.points, max: ENERGY_MAX, metric: energy });

  const room = round1(readings.filter((r) => r.group === 'room').reduce((s, r) => s + r.points, 0));
  const deliveryScore = round1(readings.filter((r) => r.group === 'delivery').reduce((s, r) => s + r.points, 0));

  return {
    total: Math.round(room + deliveryScore),
    room: Math.round(room),
    delivery: Math.round(deliveryScore),
    roomMax: ROOM_MAX,
    deliveryMax: DELIVERY_MAX,
    readings,
    fixed: readings.filter((r) => r.status === 'fix').map((r) => r.id),
    watched: readings.filter((r) => r.status === 'watch').map((r) => r.id),
  };
}
