/* Zak Studio — Mic Check
   Records in the page or reads a file the visitor already has, measures it
   with miccheck-engine.js, and puts one thing in front of the visitor: where
   the take landed against the sweet spot, one message that says what to do
   about it, and the four readings underneath. Nothing leaves the page. */

import { analyse, createLiveMeter, THRESHOLDS } from './miccheck-engine.js?v=2';
import { drawCard, ensureFonts } from './card.js?v=6';

const $ = (sel) => document.querySelector(sel);
const dial = $('#rec');
const consoleEl = $('#console');
const sayEl = $('#say');
const saySubEl = $('#saySub');
const bandEl = $('#sweetBand');
const gapEl = $('#sweetGap');
const needleEl = $('#sweetNeedle');
const readEl = $('#sweetRead');
const gaugesEl = $('#gauges');
const hintEl = $('#hint');
const footnoteEl = $('#footnote');
const shareSlot = $('#share');
const fileInput = $('#file');

const RECORD_SECONDS = 10;
const QUIET_IN = 2;
const QUIET_OUT = 8;

const MINUS = '\u2212';
const db = (v, d = 0) => MINUS + Math.abs(v).toFixed(d);
const lufs = (v) => MINUS + Math.abs(v).toFixed(0);
const secs = (v) => v.toFixed(2).replace(/0$/, '') + ' s';

/* ------------------------------------------------------------------ targets
 * The sweet spot is a range, not a feeling, so every range is written here
 * once and the meters only read from this table.
 *
 * Four of them are the engine's own THRESHOLDS, the same numbers its verdicts
 * use, so the page cannot say one thing and draw another. The level band is
 * this page's published advice, three questions further down: "raise the
 * interface gain until the loudest word peaks near −9 dBFS; that lands speech
 * around −20 LUFS". Four LU either side of −20 is the band, and a needle
 * outside it is told how many dB away it is.
 *
 * `scale` is the span the meter draws, so a value's position on a track is
 * just that value mapped onto it.
 */
const TARGETS = {
  level:    { min: -24, max: -16, scale: [-36, -4], unit: 'LUFS' },
  noise:    { max: THRESHOLDS.noise.good,          scale: [-80, -30], unit: 'dBFS' },
  echo:     { max: THRESHOLDS.reverb.good,         scale: [0, 0.8],   unit: 's' },
  esses:    { max: THRESHOLDS.sibilance.medianFix, scale: [-40, -2],  unit: 'dB' },
  distance: { min: THRESHOLDS.distance.far, max: THRESHOLDS.distance.close, scale: [-14, 8], unit: 'dB' },
};

const GAUGES = ['noise', 'echo', 'esses', 'distance'];

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pos = (value, [lo, hi]) => clamp(((value - lo) / (hi - lo)) * 100, 0, 100);

/* A number and its unit stay on one line inside an Arabic sentence, and read
   left-to-right, so "−88 dB" never breaks after the minus sign. */
const arNum = (s) => String(s).replace(
  /([\u2212-]?\d[\d.,]*)\s*(dBFS|dB|LUFS|LU|s|ثانية)\b/g,
  '<span class="num">$1&nbsp;$2</span>'
);

let state = 'idle';
let audioCtx = null;
let stream = null;
let chunks = [];
let raf = 0;
let stopTimer = 0;
let live = null;

/* ------------------------------------------------------------- language */
const langButtons = document.querySelectorAll('.lang button');
function setLang(lang) {
  document.documentElement.setAttribute('data-lang', lang);
  langButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.set === lang)));
  try { paintSay(); paintRead(); paintGauges(); } catch (e) {}
}
langButtons.forEach((b) => b.addEventListener('click', () => setLang(b.dataset.set)));
const L = () => document.documentElement.getAttribute('data-lang') || 'en';
const ar = () => L() === 'ar';

/* --------------------------------------------------------------- states */
function setState(next) {
  state = next;
  consoleEl.dataset.state = next;
}

/* The one message on the page. During the take it is the instruction the page
   already gave; afterwards it is the answer, and the only sentence in front of
   the visitor. */
let msg = {
  en: 'Press the dial, then say “mic check, one two”.',
  ar: 'دوس على الدايرة وقول «مايك تشيك، وان تو».',
};
let subMsg = null;

function paintSay() {
  const a = ar();
  sayEl.innerHTML = a
    ? `<span lang="ar" dir="rtl">${arNum(msg.ar)}</span>`
    : `<span>${msg.en}</span>`;
  if (!subMsg) { saySubEl.hidden = true; return; }
  saySubEl.innerHTML = a
    ? `<span lang="ar" dir="rtl">${arNum(subMsg.ar)}</span>`
    : `<span>${subMsg.en}</span>`;
  saySubEl.hidden = false;
}

function say(en, arText, subEn = null, subAr = null) {
  msg = { en, ar: arText };
  subMsg = subEn ? { en: subEn, ar: subAr } : null;
  paintSay();
}

function paintHint() {
  if (!hintMsg) { hintEl.hidden = true; return; }
  hintEl.innerHTML = ar()
    ? `<span lang="ar" dir="rtl">${hintMsg.ar}</span>`
    : `<span>${hintMsg.en}</span>`;
  hintEl.hidden = false;
}
let hintMsg = null;
function showHint(en, arText) { hintMsg = { en, ar: arText }; paintHint(); }
function clearHint() { hintMsg = null; paintHint(); }

/* ------------------------------------------------------------ the meters */
function paintBands() {
  const t = TARGETS.level;
  const lo = pos(t.min, t.scale);
  bandEl.style.left = lo + '%';
  bandEl.style.width = (pos(t.max, t.scale) - lo) + '%';

  for (const k of GAUGES) {
    const b = TARGETS[k];
    const el = gaugesEl.querySelector(`[data-k="${k}"] .g-band`);
    if (!el) continue;
    if (b.min != null) {
      const l = pos(b.min, b.scale);
      el.style.left = l + '%';
      el.style.width = (pos(b.max, b.scale) - l) + '%';
    } else {
      el.style.left = '0%';
      el.style.width = pos(b.max, b.scale) + '%';
    }
  }
}

/* Where the take landed, and how far it is from the band when it missed:
   the red segment runs from the near edge of the sweet spot to the needle. */
function setNeedle(value) {
  const t = TARGETS.level;
  const p = pos(value, t.scale);
  needleEl.hidden = false;
  needleEl.style.left = p + '%';
  const lo = pos(t.min, t.scale);
  const hi = pos(t.max, t.scale);
  if (p < lo) {
    gapEl.hidden = false;
    gapEl.style.left = p + '%';
    gapEl.style.width = (lo - p) + '%';
  } else if (p > hi) {
    gapEl.hidden = false;
    gapEl.style.left = hi + '%';
    gapEl.style.width = (p - hi) + '%';
  } else {
    gapEl.hidden = true;
  }
}

let readState = 'idle';
let readValue = null;

function paintRead() {
  const a = ar();
  if (readState === 'idle') {
    readEl.innerHTML = a
      ? '<span lang="ar" dir="rtl">المستوى، بالـLUFS</span>'
      : '<span>level, in LUFS</span>';
    return;
  }
  if (readValue == null) {
    readEl.innerHTML = a
      ? '<span lang="ar" dir="rtl">المستوى، بالـLUFS</span>'
      : '<span>level, in LUFS</span>';
    return;
  }
  const value = `<span class="num">${lufs(readValue)}&nbsp;LUFS</span>`;
  let tail = '';
  // The unit keeps its own case inside the small-caps line: "7 dB low", never "7 DB LOW".
  if (readState === 'in') tail = a ? ' · في المكان المظبوط' : ' · in the sweet spot';
  else if (readState === 'low') tail = a ? ` · أقل بـ <span class="num">${readOff}&nbsp;dB</span>` : ` · <span class="num">${readOff}&nbsp;dB</span> low`;
  else if (readState === 'hot') tail = a ? ` · أعلى بـ <span class="num">${readOff}&nbsp;dB</span>` : ` · <span class="num">${readOff}&nbsp;dB</span> high`;
  readEl.innerHTML = a
    ? `<span lang="ar" dir="rtl">${value}${tail}</span>`
    : `<span>${value}${tail}</span>`;
}
let readOff = 0;

const lastGauges = {};

function paintGauges() {
  for (const k of GAUGES) {
    const row = gaugesEl.querySelector(`[data-k="${k}"]`);
    if (!row) continue;
    const v = row.querySelector('.g-value');
    const n = row.querySelector('.g-needle');
    const g = lastGauges[k];
    if (!g) {
      v.textContent = '…';
      row.dataset.tone = 'wait';
      n.hidden = true;
      continue;
    }
    // A number keeps its own order inside the Arabic sentence: "−75 dBFS"
    // must not come out as "dBFS 75−".
    v.innerHTML = ar()
      ? `<span lang="ar" dir="rtl">${arNum(g.ar)}</span>`
      : `<span>${g.en}</span>`;
    row.dataset.tone = g.tone;
    if (g.value == null) { n.hidden = true; continue; }
    n.hidden = false;
    n.style.left = pos(g.value, TARGETS[k].scale) + '%';
  }
}

function setGauge(k, value, tone, en, arText) {
  lastGauges[k] = { value, tone, en, ar: arText };
  paintGauges();
}

/* ------------------------------------------------------------------ judge */
/* One table of answers, from the numbers analyse() returned. Every state is a
   word the message below can act on. */
function judge(r) {
  const t = TARGETS;
  const m = {};

  const clipped = r.clippedSamples > 100 || r.peakDb > -0.2;
  if (r.lufs == null) m.level = { state: 'unknown' };
  else if (clipped) m.level = { state: 'clipped', value: r.lufs, off: 0 };
  else if (r.lufs < t.level.min) m.level = { state: 'low', value: r.lufs, off: t.level.min - r.lufs };
  else if (r.lufs > t.level.max) m.level = { state: 'hot', value: r.lufs, off: r.lufs - t.level.max };
  else m.level = { state: 'in', value: r.lufs, off: 0 };

  m.noise = r.noiseFloorDb <= t.noise.max
    ? { state: 'in', value: r.noiseFloorDb }
    : { state: 'off', value: r.noiseFloorDb, off: r.noiseFloorDb - t.noise.max };

  if (r.reverbRt60 == null) m.echo = { state: 'unknown' };
  else m.echo = r.reverbRt60 < t.echo.max
    ? { state: 'in', value: r.reverbRt60 }
    : { state: 'off', value: r.reverbRt60 };

  if (r.sibilanceDb == null) m.esses = { state: 'unknown' };
  else m.esses = r.sibilanceDb <= t.esses.max
    ? { state: 'in', value: r.sibilanceDb }
    : { state: 'off', value: r.sibilanceDb };

  if (r.lowRatioDb == null) m.distance = { state: 'unknown' };
  else if (r.lowRatioDb > t.distance.max) m.distance = { state: 'close', value: r.lowRatioDb };
  else if (r.lowRatioDb < t.distance.min) m.distance = { state: 'far', value: r.lowRatioDb };
  else m.distance = { state: 'in', value: r.lowRatioDb };

  return m;
}

/* The order in front of the visitor when more than one thing is off: the
   signal first, then the things they can change in a minute. */
function message(m) {
  const n = (v) => Math.max(1, Math.round(v));
  const L_ = m.level;

  if (L_.state === 'clipped') {
    return {
      en: 'The signal is clipping. Drop the gain, then say it again.',
      ar: 'الصوت بيقص. نزّل الكسب وقول تاني.',
    };
  }
  if (L_.state === 'low') {
    const d = n(L_.off);
    return {
      en: `You are ${d} dB under the sweet spot. Raise the gain, then say it again.`,
      ar: `إنت أقل من المكان المظبوط بـ ${d} dB. ارفع الكسب وقول تاني.`,
    };
  }
  if (L_.state === 'hot') {
    const d = n(L_.off);
    return {
      en: `You are ${d} dB over the sweet spot. Drop the gain, then say it again.`,
      ar: `إنت أعلى من المكان المظبوط بـ ${d} dB. نزّل الكسب وقول تاني.`,
    };
  }
  if (m.noise.state === 'off') {
    return {
      en: 'The room is too loud for a take. Switch off the fan, then say it again.',
      ar: 'الأوضة فيها دوشة أكتر من اللازم للتسجيل. اقفل المروحة وقول تاني.',
    };
  }
  if (m.echo.state === 'off') {
    return {
      en: 'The room is answering you. Move to the middle of the room, then say it again.',
      ar: 'الأوضة بترد عليك. اتحرك في نص الأوضة وقول تاني.',
    };
  }
  if (m.esses.state === 'off') {
    return {
      en: 'The esses are sharp. Aim the mic at your nose, then say it again.',
      ar: 'حروف السين حادة. وجّه المايك لأنفك وقول تاني.',
    };
  }
  if (m.distance.state === 'close') {
    return {
      en: 'The low end is heavy: the mic is close. Move back a hand’s width, then say it again.',
      ar: 'البيس تقيل: المايك قريب. ابعد مسافة كف وقول تاني.',
    };
  }
  if (m.distance.state === 'far') {
    return {
      en: 'The low end is thin: you are far from the mic. Come in a hand’s width, then say it again.',
      ar: 'البيس خفيف: إنت بعيد عن المايك. اقرب مسافة كف وقول تاني.',
    };
  }
  if (L_.state === 'unknown') {
    return {
      en: 'We could not read a level there. Say a line, then stop talking for two seconds.',
      ar: 'مقدرناش نقرا مستوى في التسجيل ده. قول سطر، وبعدين اسكت ثانيتين.',
    };
  }
  return {
    en: 'You are in the sweet spot.',
    ar: 'إنت في المكان المظبوط.',
    subEn: 'Nothing to change. Say your line whenever you are ready.',
    subAr: 'مفيش حاجة تتغير. قول سطرك وقت ما تحب.',
  };
}

/* ------------------------------------------------------------- recording */
const workletSource = `
class Recorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(2048);
    this.i = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let k = 0; k < ch.length; k++) {
      this.buf[this.i++] = ch[k];
      if (this.i === this.buf.length) {
        const out = this.buf;
        this.buf = new Float32Array(2048);
        this.i = 0;
        this.port.postMessage(out, [out.buffer]);
      }
    }
    return true;
  }
}
registerProcessor('recorder', Recorder);
`;

async function startRecording() {
  if (state === 'rec' || state === 'busy') return;
  clearHint();
  shareSlot.innerHTML = '';
  lastGaugesClear();
  gaugesEl.hidden = true;

  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') await audioCtx.resume();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
    });
  } catch (err) {
    console.error('MC-ANALYSE-FAILED', (err && err.stack) || String(err));
    setState('idle');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showHint(
        'This browser will not give the page a microphone, and in-app browsers usually block it. Open this page in Safari or Chrome, or check a file instead.',
        'هذا المتصفح لا يمنح الصفحة ميكروفونًا، والمتصفحات داخل التطبيقات تمنعه عادة. افتح هذه الصفحة في Safari أو Chrome، أو افحص ملفًا بدلًا من ذلك.'
      );
    } else if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) {
      showHint(
        'Your browser blocked the microphone. Allow the mic for this page and press again — or check a file instead.',
        'المتصفح منع الميكروفون. اسمح بالوصول للمايك لهذه الصفحة واضغط مرة أخرى، أو افحص ملفًا بدلًا من ذلك.'
      );
    } else {
      showHint(
        'No microphone was found. Check the mic is connected, or use a file instead.',
        'لم نجد ميكروفونًا. تأكد من توصيل المايك، أو استخدم ملفًا بدلًا من ذلك.'
      );
    }
    return;
  }

  const rate = audioCtx.sampleRate;
  const source = audioCtx.createMediaStreamSource(stream);
  chunks = [];
  live = createLiveMeter(rate);

  const sink = audioCtx.createGain();
  sink.gain.value = 0;
  sink.connect(audioCtx.destination);

  const onChunk = (chunk) => {
    chunks.push(chunk);
    if (!live) return;
    const s = live.push(chunk);
    // The needle moves while the visitor speaks: momentary loudness on the
    // same K-weighting the final reading uses.
    if (s.lufs != null) {
      readState = 'live';
      readValue = s.lufs;
      readOff = 0;
      paintRead();
      setNeedle(s.lufs);
    }
    if (phaseName === 'quiet') {
      // The floor under the voice, live, while the page is asking for quiet.
      const f = live.floor();
      if (f != null) {
        const ok = f <= TARGETS.noise.max;
        setGauge('noise', f, ok ? 'in' : 'off', `${db(f)} dBFS`, `${db(f)} dBFS`);
      }
    }
  };

  try {
    const url = URL.createObjectURL(new Blob([workletSource], { type: 'application/javascript' }));
    await audioCtx.audioWorklet.addModule(url);
    const node = new AudioWorkletNode(audioCtx, 'recorder', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
    });
    node.port.onmessage = (e) => onChunk(e.data);
    source.connect(node);
    node.connect(sink);
  } catch (err) {
    // Older Safari without AudioWorklet: same job with a script processor.
    const node = audioCtx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (e) => onChunk(new Float32Array(e.inputBuffer.getChannelData(0)));
    source.connect(node);
    node.connect(sink);
  }

  setState('rec');
  gaugesEl.hidden = false;
  readState = 'live';
  readValue = null;
  paintRead();
  // Time the take by the audio clock, not the wall clock: that is the audio
  // we actually captured, and on some machines the two drift apart.
  const t0 = audioCtx.currentTime;

  const tick = () => {
    const t = audioCtx.currentTime - t0;
    if (t < QUIET_IN) {
      phaseName = 'quiet';
      say('Quiet, please. Let the room speak for a moment.', 'اصمت قليلًا. دع الغرفة تُسمع لحظة.');
    } else if (t < QUIET_OUT) {
      if (t < QUIET_IN + 0.05) say('Now speak — say anything, the way you would to a client.', 'الآن تكلّم — أي شيء، بنفس طريقتك مع العميل.');
      else if (sayEl.dataset.part !== 'speak') {
        say('Keep talking, at your normal level.', 'واصل الكلام، بمستواك الطبيعي.');
        sayEl.dataset.part = 'speak';
      }
      phaseName = 'speak';
    } else {
      if (sayEl.dataset.part !== 'stop') {
        say('Stop talking. Stay quiet for two seconds.', 'توقف عن الكلام. ابقَ صامتًا ثانيتين.');
        sayEl.dataset.part = 'stop';
      }
      phaseName = 'stop';
    }
    if (t >= RECORD_SECONDS) { finishRecording(rate); return; }
    raf = requestAnimationFrame(tick);
  };
  sayEl.dataset.part = '';
  raf = requestAnimationFrame(tick);
  // Backstop in case the audio clock stalls entirely.
  stopTimer = setTimeout(() => finishRecording(rate), 16000);
}

let phaseName = 'idle';

function lastGaugesClear() {
  for (const k of GAUGES) delete lastGauges[k];
}

let finishing = false;
async function finishRecording(rate) {
  if (finishing) return;
  finishing = true;
  cancelAnimationFrame(raf);
  clearTimeout(stopTimer);
  setState('busy');
  say('Reading your take…', 'جارٍ قراءة تسجيلك…');

  try { stream && stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
  try { await audioCtx.close(); } catch (e) {}

  const total = chunks.reduce((n, c) => n + c.length, 0);
  const pcm = new Float32Array(total);
  let off = 0;
  for (const c of chunks) { pcm.set(c, off); off += c.length; }

  finishing = false;
  live = null;
  run([pcm], rate, null);
}

/* --------------------------------------------------------------- file path */
fileInput.addEventListener('change', async () => {
  const file = fileInput.files && fileInput.files[0];
  if (!file) return;
  if (state === 'rec' || state === 'busy') return;
  clearHint();
  shareSlot.innerHTML = '';
  lastGaugesClear();
  gaugesEl.hidden = true;
  setState('busy');
  say('Reading your file…', 'جارٍ قراءة ملفك…');

  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const buffer = await ac.decodeAudioData(await file.arrayBuffer());
    const rate = buffer.sampleRate;
    const channels = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
    try { await ac.close(); } catch (e) {}
    run(channels, rate, file.name);
  } catch (err) {
    console.error('MC-ANALYSE-FAILED', (err && err.stack) || String(err));
    setState('idle');
    say('Press the dial, then say “mic check, one two”.', 'دوس على الدايرة وقول «مايك تشيك، وان تو».');
    showHint(
      'That file could not be read. WAV, MP3, M4A and OGG from a phone or a DAW all work — try another one.',
      'لم نستطع قراءة هذا الملف. WAV و MP3 و M4A و OGG من الهاتف أو برنامج التسجيل كلها تعمل — جرّب ملفًا آخر.'
    );
  } finally {
    fileInput.value = '';
  }
});

/* ------------------------------------------------------------------ run */
function run(channels, rate, fileName) {
  // A long file: measure the middle half minute, and say so.
  let trimmed = false;
  const dur = channels[0].length / rate;
  if (dur > 45) {
    const start = Math.floor(channels[0].length * 0.2);
    const len = Math.floor(30 * rate);
    channels = channels.map((c) => c.subarray(start, start + len));
    trimmed = true;
  }

  let result;
  try {
    result = analyse(channels, rate);
  } catch (err) {
    console.error('MC-ANALYSE-FAILED', (err && err.stack) || String(err));
    setState('idle');
    say('Press the dial, then say “mic check, one two”.', 'دوس على الدايرة وقول «مايك تشيك، وان تو».');
    showHint(
      'That take could not be measured. Try again, or check a file instead.',
      'لم نتمكن من قياس هذا التسجيل. حاول مرة أخرى، أو افحص ملفًا بدلًا من ذلك.'
    );
    return;
  }

  if (!result.ok) {
    setState('idle');
    gaugesEl.hidden = true;
    if (result.error === 'no_speech') {
      showHint(
        'We could not hear speech in that. Try again and talk through the middle of the recording, at your normal level.',
        'لم نسمع كلامًا في هذا التسجيل. حاول مرة أخرى وتحدّث في منتصف المدة بمستواك الطبيعي.'
      );
    } else {
      showHint(
        'That recording is too short to measure. Ten seconds with a pause at each end is enough.',
        'هذا التسجيل قصير جدًا للقياس. عشر ثوانٍ مع سكتة في البداية والنهاية تكفي.'
      );
    }
    return;
  }

  render(result, trimmed, fileName);
}

/* -------------------------------------------------------------- render */
function render(r, trimmed, fileName) {
  const m = judge(r);
  setState('done');
  gaugesEl.hidden = false;

  // the one message
  const text = message(m);
  say(text.en, text.ar, text.subEn, text.subAr);

  // the big meter
  if (m.level.value != null) {
    setNeedle(m.level.value);
    readValue = m.level.value;
    readState = m.level.state === 'in' ? 'in' : m.level.state === 'low' ? 'low' : m.level.state === 'hot' ? 'hot' : 'live';
    readOff = Math.max(1, Math.round(m.level.off));
    paintRead();
  } else {
    needleEl.hidden = true;
    gapEl.hidden = true;
  }

  // the four underneath
  const noiseOk = m.noise.state === 'in';
  setGauge('noise', m.noise.value, noiseOk ? 'in' : 'off',
    `${db(m.noise.value)} dBFS`, `${db(m.noise.value)} dBFS`);

  const echoState = m.echo.state;
  setGauge('echo', m.echo.value, echoState === 'in' ? 'in' : echoState === 'off' ? 'off' : 'unknown',
    echoState === 'unknown' ? 'not measured' : echoState === 'in' ? 'dry' : secs(m.echo.value),
    echoState === 'unknown' ? 'لم يُقَس' : echoState === 'in' ? 'بلا ذيل' : secs(m.echo.value));

  const essState = m.esses.state;
  setGauge('esses', m.esses.value, essState === 'in' ? 'in' : essState === 'off' ? 'off' : 'unknown',
    essState === 'unknown' ? 'not measured' : `${db(m.esses.value, 1)} dB`,
    essState === 'unknown' ? 'لم تُقَس' : `${db(m.esses.value, 1)} dB`);

  const dState = m.distance.state;
  setGauge('distance', m.distance.value, dState === 'in' ? 'in' : dState === 'unknown' ? 'unknown' : 'off',
    dState === 'in' ? 'about right' : dState === 'close' ? 'close to mic' : dState === 'far' ? 'far from mic' : 'not measured',
    dState === 'in' ? 'طبيعية' : dState === 'close' ? 'قريبة' : dState === 'far' ? 'بعيدة' : 'لم تُقَس');

  // the line under the meters: what the numbers were measured on
  const spoken = r.speechSeconds.toFixed(1);
  const bits = [];
  bits.push(ar()
    ? `قياس على ${spoken} ثانية من الكلام، على هذا الجهاز.`
    : `Measured on ${spoken} s of speech, on this device.`);
  if (fileName) bits.push(ar() ? `الملف: ${fileName}.` : `File: ${fileName}.`);
  if (trimmed) bits.push(ar() ? 'قيس منتصف الملف.' : 'The middle half-minute of a long file was measured.');
  footnoteEl.textContent = bits.join(' ');

  mountShare(m, text);
}

/* ------------------------------------------------------------------ share
 * Everything here is local: the card is drawn on a canvas from the numbers
 * already on screen, and the only network traffic is a page the visitor
 * chooses to open. No analytics, no image upload, no third party.
 */
const PAGE_URL = location.origin + location.pathname;

function cardRows(m) {
  const a = ar();
  return [
    { label: a ? 'المستوى' : 'Level', value: m.level.value == null ? '—' : `${lufs(m.level.value)} LUFS`, tone: m.level.state === 'in' ? 'good' : m.level.state === 'unknown' ? 'unknown' : 'fix' },
    { label: a ? 'ضجيج الغرفة' : 'Room noise', value: `${db(m.noise.value)} dBFS`, tone: m.noise.state === 'in' ? 'good' : 'fix' },
    { label: a ? 'الصدى' : 'Echo', value: m.echo.value == null ? '—' : (m.echo.state === 'in' ? (a ? 'بلا ذيل' : 'dry') : secs(m.echo.value)), tone: m.echo.state === 'in' ? 'good' : m.echo.state === 'unknown' ? 'unknown' : 'fix' },
    { label: a ? 'حروف السين' : 'Esses', value: m.esses.value == null ? '—' : `${db(m.esses.value, 1)} dB`, tone: m.esses.state === 'in' ? 'good' : m.esses.state === 'unknown' ? 'unknown' : 'fix' },
    { label: a ? 'المسافة' : 'Distance', value: m.distance.state === 'in' ? (a ? 'طبيعية' : 'about right') : m.distance.state === 'close' ? (a ? 'قريبة' : 'close') : m.distance.state === 'far' ? (a ? 'بعيدة' : 'far') : '—', tone: m.distance.state === 'in' ? 'good' : m.distance.state === 'unknown' ? 'unknown' : 'fix' },
  ];
}

/* The card carries the short answer, not the instruction: a share is a
   picture of where the take landed. */
function cardVerdict(m) {
  const a = ar();
  const n = (v) => Math.max(1, Math.round(v));
  if (m.level.state === 'clipped') return { verdict: a ? 'الصوت بيقص' : 'Clipping', sub: '' };
  if (m.level.state === 'low') return { verdict: a ? `أقل بـ ${n(m.level.off)} dB` : `${n(m.level.off)} dB under`, sub: a ? 'المكان المظبوط قريب' : 'the sweet spot is close' };
  if (m.level.state === 'hot') return { verdict: a ? `أعلى بـ ${n(m.level.off)} dB` : `${n(m.level.off)} dB over`, sub: a ? 'المكان المظبوط قريب' : 'the sweet spot is close' };
  if (m.noise.state === 'off') return { verdict: a ? 'الأوضة فيها دوشة' : 'The room is loud', sub: '' };
  if (m.echo.state === 'off') return { verdict: a ? 'الأوضة فيها صدى' : 'The room is live', sub: '' };
  if (m.esses.state === 'off') return { verdict: a ? 'حروف السين حادة' : 'Sharp esses', sub: '' };
  if (m.distance.state === 'close') return { verdict: a ? 'قريب من المايك' : 'Close to the mic', sub: '' };
  if (m.distance.state === 'far') return { verdict: a ? 'بعيد عن المايك' : 'Far from the mic', sub: '' };
  return { verdict: a ? 'في المكان المظبوط' : 'In the sweet spot', sub: a ? 'مفيش حاجة تتغير' : 'nothing to change' };
}

async function cardBlob(w, h, m) {
  await ensureFonts();
  const canvas = document.createElement('canvas');
  const v = cardVerdict(m);
  drawCard(canvas, {
    w,
    h,
    lang: ar() ? 'ar' : 'en',
    verdict: v.verdict,
    sub: v.sub,
    rows: cardRows(m),
    url: 'zakvoice.com' + location.pathname.replace(/index\.html$/, ''),
  });
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

/* Fixed for everyone. A share intent or a URL is not the place for a result:
   the verdict and the numbers only ever travel inside the card image the
   visitor chooses to send. */
function shareLine(a) {
  return a
    ? 'فحص مايك مجاني في المتصفح: ثماني ثوانٍ، ولا شيء يُرفع.'
    : 'A free mic check in the browser: eight seconds, nothing uploaded.';
}

function note(text) {
  const el = document.getElementById('sharenote');
  if (!el) return;
  el.textContent = text;
  el.hidden = false;
}

function mountShare(m, text) {
  shareSlot.innerHTML = '';
  const a = ar();

  const row = document.createElement('div');
  row.className = 'share-row';

  const again = document.createElement('button');
  again.type = 'button';
  again.className = 'quiet-btn';
  again.textContent = a ? 'افحص مرة أخرى' : 'Check again';
  again.addEventListener('click', () => { if (state !== 'rec' && state !== 'busy') startRecording(); });

  const share = document.createElement('button');
  share.type = 'button';
  share.className = 'quiet-btn';
  share.textContent = a ? 'شارك النتيجة' : 'Share result';

  const panel = document.createElement('div');
  panel.className = 'share-panel';
  panel.hidden = true;

  const noteEl = document.createElement('p');
  noteEl.className = 'share-note';
  noteEl.id = 'sharenote';
  noteEl.hidden = true;

  const dl = document.createElement('button');
  dl.type = 'button';
  dl.className = 'quiet-btn';
  dl.textContent = a ? 'نزّل البطاقة ٤:٥' : 'Download 4:5';

  const dlSquare = document.createElement('button');
  dlSquare.type = 'button';
  dlSquare.className = 'quiet-btn';
  dlSquare.textContent = a ? 'نزّل المربّع ١:١' : 'Download 1:1';

  const x = document.createElement('a');
  x.className = 'quiet-btn';
  x.target = '_blank';
  x.rel = 'noopener';
  x.textContent = 'X';

  const wa = document.createElement('a');
  wa.className = 'quiet-btn';
  wa.target = '_blank';
  wa.rel = 'noopener';
  wa.textContent = 'WhatsApp';

  panel.append(dl, dlSquare, x, wa);
  row.append(again, share);
  shareSlot.append(row, noteEl, panel);

  const line = shareLine(a);
  x.href = 'https://x.com/intent/post?text=' + encodeURIComponent(line) + '&url=' + encodeURIComponent(PAGE_URL);
  wa.href = 'https://wa.me/?text=' + encodeURIComponent(line + ' ' + PAGE_URL);

  const download = async (w, h, name) => {
    const blob = await cardBlob(w, h, m);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 20000);
  };
  dl.addEventListener('click', () => download(1080, 1350, 'zak-studio-mic-check.png'));
  dlSquare.addEventListener('click', () => download(1080, 1080, 'zak-studio-mic-check-square.png'));

  // A phone is a device whose primary pointer is coarse and which has no fine
  // pointer at all. A touchscreen laptop with a mouse is a desktop, however
  // many fingers its screen accepts, and keeps the panel.
  const mq = (q) => (window.matchMedia ? window.matchMedia(q).matches : false);
  const phone = mq('(pointer: coarse)') && !mq('(any-pointer: fine)');
  const keepPanel = () => { if (!phone) panel.hidden = false; };

  share.addEventListener('click', async () => {
    noteEl.hidden = true;
    let file = null;
    try { file = new File([await cardBlob(1080, 1350, m)], 'zak-studio-mic-check.png', { type: 'image/png' }); } catch (e) {}

    // 1. a phone that can share a file: the card and one line
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], text: line }); } catch (e) {}
      keepPanel();
      return;
    }
    // 2. a phone that shares without files: the page and one line
    if (navigator.share) {
      try { await navigator.share({ title: 'Zak Studio — mic check', text: line, url: PAGE_URL }); } catch (e) {}
      keepPanel();
      return;
    }
    // 3. a desktop: copy the link, offer the card and the two sites
    let copied = false;
    try { await navigator.clipboard.writeText(PAGE_URL); copied = true; } catch (e) {}
    if (!copied) {
      // older browsers without the clipboard API
      try {
        const ta = document.createElement('textarea');
        ta.value = PAGE_URL;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        ta.remove();
      } catch (e) {}
    }
    note(copied
      ? (a ? 'تم نسخ الرابط. البطاقة تحت، مع أزرار X وواتساب.' : 'Link copied. The card is below, with buttons for X and WhatsApp.')
      : (a ? 'الرابط في شريط العنوان. البطاقة تحت.' : 'The link is in the address bar. The card is below.'));
    panel.hidden = false;
  });
}

/* ---------------------------------------------------------------- wire */
dial.addEventListener('click', () => {
  if (state === 'rec' || state === 'busy') return;
  startRecording();
});

window.addEventListener('beforeunload', () => {
  try { stream && stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
});

/* ---------------------------------------------------------------- start */
paintBands();
paintSay();
paintRead();
paintGauges();
