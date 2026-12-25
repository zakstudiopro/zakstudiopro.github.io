/* Voice Duel — delivery measurement.
   The mic check engine measures the room and the signal. This measures the
   performance: how long the line took, where the beats fell, and how much the
   level moved. It reads the same samples the engine read and uses the same
   speech gate the engine chose, so the two halves of the score agree about
   which frames were speech.

   No DOM, no network, no storage. Pure numbers in, pure numbers out. */

const FRAME = 2048;
const HOP = 512;
const GAP_MIN = 0.25; // shorter than this is not a beat, it is a consonant or a breath

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))))];

export function measureDelivery(pcm, fs, engine) {
  const n = pcm.length;
  const frames = Math.floor((n - FRAME) / HOP) + 1;
  if (frames < 4) return null;

  const db = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const off = f * HOP;
    let sum = 0;
    for (let j = 0; j < FRAME; j++) { const v = pcm[off + j]; sum += v * v; }
    const ms = sum / FRAME;
    db[f] = ms > 0 ? 10 * Math.log10(ms) : -120;
  }

  const base = engine && Number.isFinite(engine.speechThresholdDb) ? engine.speechThresholdDb : -62;
  // A noisy take must not look "dynamic" because the noise filled its quiet
  // frames, and its noise must not count as beats. Everything that follows is
  // judged on frames well clear of the room.
  const floor = engine && Number.isFinite(engine.noiseFloorDb) ? engine.noiseFloorDb : -110;
  const gate = Math.max(base, floor + 10);      // frames clear of the room, for the level spread
  const gapGate = Math.min(base, floor + 6);    // a pause is the signal falling back to the room

  let first = -1;
  let last = -1;
  const speechDb = [];
  for (let f = 0; f < frames; f++) {
    if (db[f] > gate) {
      if (first < 0) first = f;
      last = f;
      speechDb.push(db[f]);
    }
  }
  if (first < 0 || last <= first) return null;

  const frameSec = HOP / fs;
  const spanSec = (last - first + 1) * frameSec;

  // The beats: runs of quiet inside the line, long enough to be a breath.
  const gaps = [];
  let f = first;
  while (f <= last) {
    if (db[f] > gapGate) { f++; continue; }
    const start = f;
    while (f <= last && db[f] <= gapGate) f++;
    const dur = (f - start) * frameSec;
    if (dur >= GAP_MIN) gaps.push({ at: (start - first) * frameSec, dur });
  }

  speechDb.sort((a, b) => a - b);
  const spreadDb = pct(speechDb, 90) - pct(speechDb, 10);

  return {
    spanSec,
    frameSec,
    gaps,
    pauseCount: gaps.length,
    longestPause: gaps.reduce((m, g) => Math.max(m, g.dur), 0),
    spreadDb,
    levelMedianDb: pct(speechDb, 50),
  };
}
