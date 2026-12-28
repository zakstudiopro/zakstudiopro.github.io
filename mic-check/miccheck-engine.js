/*
 * Zak Studio — Mic Check analysis engine
 * Plain ES module, no DOM. Runs in the browser and in Node (for tests).
 *
 * Everything here is measurement of the raw signal. No AI, no model, no
 * network. The same code runs on a live recording and on an attached file,
 * so both paths produce one set of numbers.
 */

export const ENGINE_VERSION = '1.1.0';
export const __test = { integratedLoudness: (...a) => integratedLoudness(...a) };

/* ---------------------------------------------------------------- helpers */

const TAU = Math.PI * 2;
const dB = (x) => 10 * Math.log10(Math.max(x, 1e-20));

/* RBJ high shelf */
function highShelf(fs, f0, Q, gainDb) {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (TAU * f0) / fs;
  const c = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Q);
  const sA = 2 * Math.sqrt(A) * alpha;
  const b0 = A * (A + 1 + (A - 1) * c + sA);
  const b1 = -2 * A * (A - 1 + (A + 1) * c);
  const b2 = A * (A + 1 + (A - 1) * c - sA);
  const a0 = A + 1 - (A - 1) * c + sA;
  const a1 = 2 * (A - 1 - (A + 1) * c);
  const a2 = A + 1 - (A - 1) * c - sA;
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

/* RBJ high pass */
function highPass(fs, f0, Q) {
  const w0 = (TAU * f0) / fs;
  const c = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Q);
  const b0 = (1 + c) / 2;
  const b1 = -(1 + c);
  const b2 = (1 + c) / 2;
  const a0 = 1 + alpha;
  const a1 = -2 * c;
  const a2 = 1 - alpha;
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

function biquad(x, coef) {
  const [b0, b1, b2, a1, a2] = coef;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const xn = x[i];
    const yn = b0 * xn + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = xn; y2 = y1; y1 = yn;
    y[i] = yn;
  }
  return y;
}

/* ------------------------------------------------------------------- FFT */
function makeFFT(n) {
  const levels = Math.log2(n) | 0;
  const cosT = new Float64Array(n / 2);
  const sinT = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cosT[i] = Math.cos((TAU * i) / n);
    sinT[i] = Math.sin((TAU * i) / n);
  }
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let j = 0; j < levels; j++) r |= ((i >> j) & 1) << (levels - 1 - j);
    rev[i] = r;
  }
  return function fft(re, im) {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = i, k = 0; j < i + half; j++, k += step) {
          const l = j + half;
          const tre = re[l] * cosT[k] + im[l] * sinT[k];
          const tim = -re[l] * sinT[k] + im[l] * cosT[k];
          re[l] = re[j] - tre; im[l] = im[j] - tim;
          re[j] += tre; im[j] += tim;
        }
      }
    }
  };
}

/* ------------------------------------------------------- BS.1770 loudness */
function integratedLoudness(x, fs) {
  // K-weighting: +4 dB high shelf at 1.5 kHz, then 38 Hz high pass.
  // (Same two stages and the same gating as the LUFS readout in the plugin.)
  const kw = biquad(biquad(x, highShelf(fs, 1500, Math.SQRT1_2, 4.0)), highPass(fs, 38, 0.5));

  const blockLen = Math.round(0.4 * fs);
  const hop = Math.round(0.1 * fs);
  if (kw.length < blockLen) return null;

  const blocks = [];
  for (let i = 0; i + blockLen <= kw.length; i += hop) {
    let sum = 0;
    for (let j = i; j < i + blockLen; j++) sum += kw[j] * kw[j];
    const ms = sum / blockLen;
    if (ms > 0) blocks.push({ ms, L: -0.691 + 10 * Math.log10(ms) });
  }
  if (!blocks.length) return null;

  const abs = blocks.filter((b) => b.L > -70);
  if (!abs.length) return null;
  const meanAbs = abs.reduce((s, b) => s + Math.pow(10, b.L / 10), 0) / abs.length;
  const relGate = -0.691 + 10 * Math.log10(meanAbs) - 10;
  const gated = abs.filter((b) => b.L > relGate);
  if (!gated.length) return null;
  const meanGated = gated.reduce((s, b) => s + Math.pow(10, b.L / 10), 0) / gated.length;
  return -0.691 + 10 * Math.log10(meanGated);
}

/* ------------------------------------------------------------- utilities */
function mixToMono(channels) {
  if (channels.length === 1) return channels[0];
  const n = channels[0].length;
  const out = new Float32Array(n);
  for (let c = 0; c < channels.length; c++) {
    const ch = channels[c];
    for (let i = 0; i < n; i++) out[i] += ch[i];
  }
  for (let i = 0; i < n; i++) out[i] /= channels.length;
  return out;
}

function percentile(arr, p) {
  if (!arr.length) return null;
  const a = Array.from(arr).sort((x, y) => x - y);
  const idx = Math.min(a.length - 1, Math.max(0, Math.round((p / 100) * (a.length - 1))));
  return a[idx];
}

function median(arr) {
  return percentile(arr, 50);
}

/* Fundamental frequency from one frame, by normalised autocorrelation.
 *
 * Why this and not a band: the distance reading is a low-end balance, and a
 * fixed 60-180 Hz band holds the first two harmonics of a bass and none at
 * all of a soprano. Its level follows the pitch of the speaker far more than
 * the distance to the mic (r = -0.61 across 24 real takes). Measuring the
 * low end against the speaker's own fundamental takes the pitch back out
 * (r = 0.01) while keeping the part that moves with distance.
 *
 * The autocorrelation comes from the frame's own power spectrum, so it costs
 * one extra transform per frame and nothing else. Dividing by the window's
 * autocorrelation removes the taper's bias against low pitches. */
function makeF0Estimator(n, fs) {
  const fft = makeFFT(n);
  const ar = new Float64Array(n);
  const ai = new Float64Array(n);
  const lagLo = Math.floor(fs / 400);
  const lagHi = Math.ceil(fs / 65);
  // autocorrelation of the analysis window, used to unbias the result
  const wac = new Float64Array(lagHi + 2);
  let w0 = 0;
  for (let i = 0; i < n; i++) {
    const wv = 0.5 - 0.5 * Math.cos((TAU * i) / (n - 1));
    w0 += wv * wv;
  }
  for (let lag = 0; lag <= lagHi + 1; lag++) {
    let acc = 0;
    for (let i = 0; i + lag < n; i++) {
      const a = 0.5 - 0.5 * Math.cos((TAU * i) / (n - 1));
      const b = 0.5 - 0.5 * Math.cos((TAU * (i + lag)) / (n - 1));
      acc += a * b;
    }
    wac[lag] = acc / w0;
  }
  return function f0Of(re, im) {
    for (let k = 0; k <= n / 2; k++) {
      const p = re[k] * re[k] + im[k] * im[k];
      ar[k] = p;
      ai[k] = 0;
      if (k > 0 && k < n / 2) { ar[n - k] = p; ai[n - k] = 0; }
    }
    fft(ar, ai);                                  // inverse transform up to 1/n
    const r0 = ar[0] / n;
    if (!(r0 > 0)) return null;
    let bestLag = 0;
    let best = 0;
    for (let lag = lagLo; lag <= lagHi; lag++) {
      const v = ar[lag] / n / (wac[lag] || 1);
      if (v > best) { best = v; bestLag = lag; }
    }
    if (!bestLag || best / r0 < 0.3) return null;
    // parabolic refinement around the peak
    const y0 = ar[bestLag - 1] / n / (wac[bestLag - 1] || 1);
    const y1 = best;
    const y2 = ar[bestLag + 1] / n / (wac[bestLag + 1] || 1);
    const den = y0 - 2 * y1 + y2;
    const shift = Math.abs(den) > 1e-12 ? 0.5 * (y0 - y2) / den : 0;
    const lag = bestLag + Math.max(-0.5, Math.min(0.5, shift));
    const f0 = fs / lag;
    return f0 >= 60 && f0 <= 420 ? f0 : null;
  };
}

/* ------------------------------------------------------------------ main */

/**
 * @param {Float32Array[]} channels  raw samples per channel, -1..1
 * @param {number} fs                sample rate
 */
export function analyse(channels, fs) {
  const x = mixToMono(channels.filter((c) => c && c.length));
  const n = x.length;
  const durationSec = n / fs;

  if (durationSec < 2.0) {
    return { ok: false, error: 'too_short', durationSec };
  }

  // Remove DC without touching the low end that proximity lives in.
  let dc = 0;
  for (let i = 0; i < n; i++) dc += x[i];
  dc /= n;
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = x[i] - dc;

  // ---- framing: 42.7 ms windows, 10.7 ms hop at 48 kHz
  const frameLen = 1 << 11;                 // 2048
  const hop = 512;
  const frames = Math.max(0, Math.floor((n - frameLen) / hop) + 1);
  if (frames < 8) return { ok: false, error: 'too_short', durationSec };

  const frameDb = new Float32Array(frames);
  const frameRms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const off = f * hop;
    let sum = 0;
    for (let j = 0; j < frameLen; j++) {
      const v = s[off + j];
      sum += v * v;
    }
    const ms = sum / frameLen;
    frameRms[f] = Math.sqrt(ms);
    frameDb[f] = ms > 0 ? 10 * Math.log10(ms) : -120;
  }

  // ---- noise floor: the quiet tenth of the take, floored at digital silence
  const sorted = Array.from(frameDb).sort((a, b) => a - b);
  const p10 = sorted[Math.floor(sorted.length * 0.10)];
  const p5 = sorted[Math.floor(sorted.length * 0.05)];
  const silentShare = sorted.filter((v) => v < -95).length / sorted.length;
  const noiseFloorDb = Math.max(p10, -110);
  const noiseMeasured = silentShare < 0.5 && p5 > -110;

  // ---- speech frames
  const speechThreshold = Math.max(noiseFloorDb + 8, -62);
  const isSpeech = new Uint8Array(frames);
  for (let f = 0; f < frames; f++) isSpeech[f] = frameDb[f] > speechThreshold ? 1 : 0;

  // merge gaps shorter than 250 ms so a sentence is one region
  const gapFrames = Math.round(0.25 * fs / hop);
  const regions = [];
  let f = 0;
  while (f < frames) {
    if (!isSpeech[f]) { f++; continue; }
    let start = f, end = f, lastActive = f;
    while (f < frames && (isSpeech[f] || f - lastActive <= gapFrames)) {
      if (isSpeech[f]) lastActive = f;
      end = lastActive;
      f++;
    }
    const minFrames = Math.round(0.15 * fs / hop);
    if (end - start >= minFrames) regions.push([start, end]);
    f = Math.max(f, end + 1);
  }
  // rebuild a clean speech mask from the merged regions
  const speech = new Uint8Array(frames);
  let speechFrames = 0;
  for (const [a, b] of regions) {
    for (let i = a; i <= b; i++) { speech[i] = 1; speechFrames++; }
  }
  const speechSeconds = (speechFrames * hop) / fs;
  if (speechSeconds < 0.8) {
    return { ok: false, error: 'no_speech', durationSec, noiseFloorDb };
  }

  // ---- loudness (LUFS integrated, gated)
  const lufs = integratedLoudness(s, fs);

  // ---- peak and clipping
  let peak = 0, clipped = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(s[i]);
    if (a > peak) peak = a;
    if (a >= 0.9995) clipped++;
  }
  const peakDb = peak > 0 ? 20 * Math.log10(peak) : -120;

  // ---- spectral measures on speech frames (one FFT per frame)
  const fft = makeFFT(frameLen);
  const win = new Float64Array(frameLen);
  for (let i = 0; i < frameLen; i++) win[i] = 0.5 - 0.5 * Math.cos((TAU * i) / (frameLen - 1));

  const binHz = fs / frameLen;
  const bandBins = (lo, hi) => [Math.max(1, Math.ceil(lo / binHz)), Math.min(frameLen / 2 - 1, Math.floor(hi / binHz))];
  const bands = {
    low: bandBins(60, 180),          // legacy fixed band, kept for diagnostics
    prox: bandBins(400, 1500),
    mid: bandBins(1000, 5000),
    sib: bandBins(5000, 9000),
    total: bandBins(100, 9000),
  };

  const re = new Float64Array(frameLen);
  const im = new Float64Array(frameLen);
  const f0Of = makeF0Estimator(frameLen, fs);
  const sibRatios = [];
  const lowRatios = [];
  const fixedRatios = [];
  const f0Frames = [];
  let sibFrames = 0;

  for (let fr = 0; fr < frames; fr++) {
    if (!speech[fr]) continue;
    // only frames with real speech energy take part in the spectral averages
    if (frameDb[fr] < speechThreshold + 3) continue;
    const off = fr * hop;
    for (let j = 0; j < frameLen; j++) { re[j] = s[off + j] * win[j]; im[j] = 0; }
    fft(re, im);
    const energy = (b) => {
      let e = 0;
      for (let k = b[0]; k <= b[1]; k++) e += re[k] * re[k] + im[k] * im[k];
      return e;
    };
    const eLow = energy(bands.low);
    const eProx = energy(bands.prox);
    const eMid = energy(bands.mid);
    const eSib = energy(bands.sib);
    if (eMid > 0 && eSib > 0) { sibRatios.push(10 * Math.log10(eSib / eMid)); sibFrames++; }
    if (eProx > 0 && eLow > 0) fixedRatios.push(10 * Math.log10(eLow / eProx));

    /* Distance, measured against the voice instead of against a fixed band.
     * A fixed 60-180 Hz band holds the first two harmonics of a bass and none
     * at all of a soprano, so its level tracks the pitch of the speaker far
     * more than the distance to the mic. The band here starts below the
     * speaker's own fundamental and stops before the reference band, so every
     * voice is measured on the same harmonics of itself. */
    const f0 = f0Of(re, im);
    if (f0) {
      f0Frames.push(f0);
      const lo = 0.6 * f0;
      const hi = Math.min(3 * f0, 380);
      if (hi > lo + 20) {
        const eVoice = energy(bandBins(lo, hi));
        if (eVoice > 0 && eProx > 0) lowRatios.push(10 * Math.log10(eVoice / eProx));
      }
    }
  }

  const sibilanceDb = sibFrames ? median(sibRatios) : null;
  const sibilanceWorstDb = sibFrames ? percentile(sibRatios, 90) : null;
  const lowRatioDb = lowRatios.length >= 3 ? median(lowRatios) : null;
  const lowRatioFixedDb = fixedRatios.length ? median(fixedRatios) : null;
  const f0Hz = f0Frames.length >= 5 ? median(f0Frames) : null;

  // ---- reverb: how fast the level falls when speech stops.
  // Primary reading: the last offset in the take, measured inside the tail
  // band just above the room floor, so a word's own fast decay does not get
  // mistaken for the room. Fallback: the pauses between phrases.
  const floor = noiseFloorDb + 3;
  const frameSec = hop / fs;

  function tailSlope(fromFrame, maxSec) {
    // last local peak in the second before the offset
    let peakIdx = fromFrame, peak = -Infinity;
    const back = Math.round(0.6 / frameSec);
    for (let j = Math.max(0, fromFrame - back); j <= fromFrame; j++) {
      if (frameDb[j] > peak) { peak = frameDb[j]; peakIdx = j; }
    }
    const hi = Math.min(floor + 18, peak - 2);
    if (hi <= floor + 2) return null;
    const pts = [];
    const limit = Math.min(frames - 1, peakIdx + Math.round(maxSec / frameSec));
    for (let j = peakIdx; j <= limit; j++) {
      const lv = frameDb[j];
      if (lv <= floor + 1) break;
      if (lv <= hi) pts.push([(j - peakIdx) * frameSec, lv]);
    }
    if (pts.length < 5) return { dry: true };
    const span = pts[pts.length - 1][0] - pts[0][0];
    const drop = pts[0][1] - pts[pts.length - 1][1];
    if (span < 0.04 || drop < 4) return { dry: true };
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const [t, lv] of pts) { sx += t; sy += lv; sxx += t * t; sxy += t * lv; }
    const k = pts.length;
    const den = k * sxx - sx * sx;
    if (Math.abs(den) < 1e-9) return null;
    const slope = (k * sxy - sx * sy) / den;
    if (slope > -6) return null;
    return { rt60: Math.min(60 / -slope, 1.5), span, drop, slope };
  }

  let reverbRt60 = null;
  let reverbSamples = 0;
  let reverbSource = null;
  const lastRegion = regions[regions.length - 1];
  const tailStart = lastRegion[1];
  const tailAvailSec = (frames - 1 - tailStart) * frameSec;

  if (tailAvailSec >= 0.5) {
    const t = tailSlope(tailStart, 1.2);
    if (t) {
      reverbRt60 = t.dry ? 0.08 : t.rt60;
      reverbSamples = 1;
      reverbSource = 'tail';
    }
  }

  if (reverbRt60 == null) {
    const gaps = [];
    for (let i = 1; i < frames; i++) {
      if (isSpeech[i]) continue;
      let j = i;
      while (j < frames && !isSpeech[j]) j++;
      if (j - i >= 6) gaps.push(i - 1);
      i = j;
    }
    const est = [];
    let dryCount = 0;
    for (const g of gaps) {
      const t = tailSlope(g, 0.6);
      if (!t) continue;
      if (t.dry) dryCount++;
      else est.push(t.rt60);
    }
    // The pause fallback may only ever add a "your room is live" finding.
    // Several independent pauses have to agree that the decay is slow before
    // it says anything; a fast decay from speech alone proves nothing.
    if (est.length >= 4) {
      est.sort((a, b) => a - b);
      const p20 = est[Math.floor(est.length * 0.2)];
      if (p20 >= 0.35) {
        reverbRt60 = est[Math.floor(est.length * 0.5)];
        reverbSamples = est.length;
        reverbSource = 'pauses';
      }
    } else if (est.length === 0 && dryCount >= 2) {
      reverbRt60 = 0.08;
      reverbSamples = dryCount;
      reverbSource = 'pauses';
    }
  }

  const snrDb = lufs != null && noiseMeasured ? lufs - noiseFloorDb : null;

  return {
    ok: true,
    engine: ENGINE_VERSION,
    durationSec,
    sampleRate: fs,
    speechSeconds,
    regions: regions.length,
    noiseFloorDb,
    noiseMeasured,
    speechThresholdDb: speechThreshold,
    lufs,
    peakDb,
    clippedSamples: clipped,
    sibilanceDb,
    sibilanceWorstDb,
    lowRatioDb,
    lowRatioFixedDb,
    f0Hz,
    reverbRt60,
    reverbSamples,
    reverbSource,
    debug: { tailStartSec: tailStart * hop / fs, tailAvailSec, floor, lastRegion, speechThresholdDb: speechThreshold },
    snrDb,
    // raw meters, useful in the UI
    metrics: { noiseFloorDb, lufs, peakDb, reverbRt60, sibilanceDb, lowRatioDb },
  };
}

/* ------------------------------------------------------------- verdicts
 * Thresholds live here, next to the measurements, so the page and the tests
 * judge a take the same way. Every status is a word a person can act on:
 * good / watch / fix / unknown, plus the specific fault where it matters.
 */
export const THRESHOLDS = {
  noise: { good: -60, watch: -52 },          // dBFS room floor
  level: { hot: -12, goodLow: -24, quiet: -28 },  // LUFS integrated
  reverb: { good: 0.25, watch: 0.4 },        // seconds, RT60
  sibilance: { medianFix: -11.5, peakFix: -4.5, medianWatch: -11.5, peakWatch: -4.0 },
  /* Distance is a low-end balance measured against the speaker's own voice:
   * the band from below the fundamental up to 3 f0, against 400-1500 Hz.
   * 0 dB is the middle of a normal working distance, so the band is the range
   * a take at a hand's width lands in, not a physical distance.
   *
   * Where the numbers come from: 24 real voice-actor recordings (LibriVox
   * short-poetry readers, eight seconds each) put the middle at -1.0 dB with
   * a spread of +-5.3 dB, and a physically modelled move of the same take
   * from 15 cm to 30 cm moves it 2.6 dB, to 45 cm 3.6 dB. A band of +-6 dB
   * therefore fires only when the take is more than two doublings away from
   * the norm, and a verdict is worth the words. The old fixed band spread
   * 8.1 dB across those same voices and read 21 of 24 as 'too close'. */
  distance: { close: 6, far: -7 },          // dB, voice-referenced low-end balance
};

export function classify(r) {
  if (!r || !r.ok) return null;
  const t = THRESHOLDS;
  const out = {};

  // noise
  out.noise = {
    status: r.noiseFloorDb <= t.noise.good ? 'good' : r.noiseFloorDb <= t.noise.watch ? 'watch' : 'fix',
    value: r.noiseFloorDb,
    unit: 'dBFS',
  };

  // level (clipping outranks loudness)
  const clipped = r.clippedSamples > 100 || r.peakDb > -0.2;
  let levelStatus;
  if (clipped) levelStatus = 'clipping';
  else if (r.lufs == null) levelStatus = 'unknown';
  else if (r.lufs > t.level.hot) levelStatus = 'hot';
  else if (r.lufs >= t.level.goodLow) levelStatus = 'good';
  else if (r.lufs >= t.level.quiet) levelStatus = 'a_little_low';
  else levelStatus = 'low';
  out.level = { status: levelStatus, value: r.lufs, unit: 'LUFS', peakDb: r.peakDb, clipped: r.clippedSamples };

  // reverb
  out.reverb = r.reverbRt60 == null
    ? { status: 'unknown', value: null, unit: 's' }
    : {
        status: r.reverbRt60 < t.reverb.good ? 'good' : r.reverbRt60 < t.reverb.watch ? 'watch' : 'fix',
        value: r.reverbRt60,
        unit: 's',
      };

  // sibilance
  const sibMed = r.sibilanceDb, sibPeak = r.sibilanceWorstDb;
  let sibStatus;
  if (sibMed == null) sibStatus = 'unknown';
  else if (sibMed > t.sibilance.medianFix && sibPeak > t.sibilance.peakFix) sibStatus = 'fix';
  else if (sibMed > t.sibilance.medianWatch || sibPeak > t.sibilance.peakWatch) sibStatus = 'watch';
  else sibStatus = 'good';
  out.sibilance = { status: sibStatus, value: sibMed, peak: sibPeak, unit: 'dB' };

  // distance (proximity balance)
  let distStatus;
  if (r.lowRatioDb == null) distStatus = 'unknown';
  else if (r.lowRatioDb > t.distance.close) distStatus = 'close';
  else if (r.lowRatioDb < t.distance.far) distStatus = 'far';
  else distStatus = 'normal';
  out.distance = { status: distStatus, value: r.lowRatioDb, unit: 'dB' };

  const faults = ['noise', 'level', 'reverb', 'sibilance', 'distance'].filter(
    (k) => ['fix', 'low', 'hot', 'clipping', 'close', 'far'].includes(out[k].status)
  ).length;
  const watches = ['noise', 'level', 'reverb', 'sibilance', 'distance'].filter(
    (k) => ['watch', 'a_little_low'].includes(out[k].status)
  ).length;
  out.overall = { status: faults > 0 ? 'fix' : watches > 0 ? 'watch' : 'clean', faults, watches };
  return out;
}

/* ------------------------------------------------------------- live meter
 * The needle while the visitor is still speaking. Same K-weighting as
 * integratedLoudness(), run frame by frame with state carried between
 * chunks, so the live needle and the final reading sit on one scale.
 * Nothing here decides anything: the reading that is shown at the end always
 * comes from analyse().
 */
export function createLiveMeter(fs) {
  const shelf = highShelf(fs, 1500, Math.SQRT1_2, 4.0);
  const hp = highPass(fs, 38, 0.5);
  const st1 = { x1: 0, x2: 0, y1: 0, y2: 0 };
  const st2 = { x1: 0, x2: 0, y1: 0, y2: 0 };
  const step = (st, co, v) => {
    const [b0, b1, b2, a1, a2] = co;
    const y = b0 * v + b1 * st.x1 + b2 * st.x2 - a1 * st.y1 - a2 * st.y2;
    st.x2 = st.x1; st.x1 = v; st.y2 = st.y1; st.y1 = y;
    return y;
  };

  const win = Math.round(0.4 * fs);
  const ring = new Float32Array(win);
  let i = 0;
  let filled = 0;
  let sum = 0;
  const chunkDb = [];

  return {
    push(chunk) {
      let peak = 0;
      let sq = 0;
      for (let k = 0; k < chunk.length; k++) {
        const v = chunk[k];
        const y = step(st2, hp, step(st1, shelf, v));
        sum += y * y - ring[i] * ring[i];
        ring[i] = y;
        i = (i + 1) % win;
        if (filled < win) filled++;
        const a = Math.abs(v);
        if (a > peak) peak = a;
        sq += v * v;
      }
      const db = sq > 0 ? 10 * Math.log10(sq / chunk.length + 1e-20) : -120;
      chunkDb.push(db);
      if (chunkDb.length > 600) chunkDb.shift();
      return {
        lufs: filled >= win / 2 && sum > 0 ? -0.691 + 10 * Math.log10(sum / filled) : null,
        db,
        peakDb: peak > 0 ? 20 * Math.log10(peak) : -120,
      };
    },
    /* The floor under the voice, taken from the quiet part of the take: the
       tenth percentile of the chunk levels seen so far, the same percentile
       analyse() uses on its frames. */
    floor() {
      if (!chunkDb.length) return null;
      const a = chunkDb.slice().sort((x, y) => x - y);
      const v = a[Math.min(a.length - 1, Math.floor(a.length * 0.1))];
      return Math.max(v, -110);
    },
  };
}
