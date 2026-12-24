/* Zak Studio — Mic Check
   Records in the page or reads a file the visitor already has, measures it
   with miccheck-engine.js, and says what to change. Nothing leaves the page. */

import { analyse, classify } from './miccheck-engine.js';
import { drawCard, ensureFonts } from './card.js?v=6';

const $ = (sel) => document.querySelector(sel);
const dial = $('#rec');
const consoleEl = $('#console');
const phaseEl = $('#phase');
const meterFill = $('#meterfill');
const hintEl = $('#hint');
const resultsEl = $('#results');
const findingsEl = $('#findings');
const verdictEl = $('#verdict');
const footnoteEl = $('#footnote');
const fileInput = $('#file');

const RECORD_SECONDS = 10;
const QUIET_IN = 2;
const QUIET_OUT = 8;

const MINUS = '\u2212';
const db = (v, d = 0) => MINUS + Math.abs(v).toFixed(d);
const lufs = (v) => MINUS + Math.abs(v).toFixed(0);
const secs = (v) => (v < 0.15 ? null : v.toFixed(2).replace(/0$/, '') + ' s');

let state = 'idle';
let audioCtx = null;
let stream = null;
let chunks = [];
let raf = 0;
let stopTimer = 0;

/* ------------------------------------------------------------- language */
const langButtons = document.querySelectorAll('.lang button');
function setLang(lang) {
  document.documentElement.setAttribute('data-lang', lang);
  langButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.set === lang)));
  try { paintPhase(); paintHint(); } catch (e) {}
}
langButtons.forEach((b) => b.addEventListener('click', () => setLang(b.dataset.set)));
const L = () => document.documentElement.getAttribute('data-lang') || 'en';

/* --------------------------------------------------------------- states */
function setState(next) {
  state = next;
  consoleEl.dataset.state = next;
}

let phaseMsg = { en: 'Press to start the check.', ar: 'اضغط لبدء الفحص.' };
let hintMsg = null;

function paintPhase() {
  phaseEl.innerHTML = L() === 'ar'
    ? `<span lang="ar" dir="rtl">${phaseMsg.ar}</span>`
    : `<span>${phaseMsg.en}</span>`;
}
function paintHint() {
  if (!hintMsg) { hintEl.hidden = true; return; }
  hintEl.innerHTML = L() === 'ar'
    ? `<span lang="ar" dir="rtl">${hintMsg.ar}</span>`
    : `<span>${hintMsg.en}</span>`;
  hintEl.hidden = false;
}
function say(en, ar) {
  if (phaseMsg.en === en && phaseMsg.ar === ar) return;
  phaseMsg = { en, ar };
  paintPhase();
}
function showHint(en, ar) {
  hintMsg = { en, ar };
  paintHint();
}
function clearHint() { hintMsg = null; paintHint(); }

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

function levelToWidth(chunk) {
  let sum = 0;
  for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
  const d = 10 * Math.log10(sum / chunk.length + 1e-12);
  const norm = Math.min(1, Math.max(0, (d + 62) / 62));
  return norm;
}

async function startRecording() {
  if (state === 'rec' || state === 'busy') return;
  clearHint();
  resultsEl.hidden = true;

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

  const sink = audioCtx.createGain();
  sink.gain.value = 0;
  sink.connect(audioCtx.destination);

  const onChunk = (chunk) => {
    chunks.push(chunk);
    meterFill.style.width = (levelToWidth(chunk) * 100).toFixed(1) + '%';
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
  // Time the take by the audio clock, not the wall clock: that is the audio
  // we actually captured, and on some machines the two drift apart.
  const t0 = audioCtx.currentTime;

  const tick = () => {
    const t = audioCtx.currentTime - t0;
    if (t < QUIET_IN) {
      say('Quiet, please. Let the room speak for a moment.', 'اصمت قليلًا. دع الغرفة تُسمع لحظة.');
    } else if (t < QUIET_OUT) {
      if (t < QUIET_IN + 0.05) say('Now speak — say anything, the way you would to a client.', 'الآن تكلّم — أي شيء، بنفس طريقتك مع العميل.');
      else if (phaseEl.dataset.part !== 'speak') {
        say('Keep talking, at your normal level.', 'واصل الكلام، بمستواك الطبيعي.');
        phaseEl.dataset.part = 'speak';
      }
    } else {
      if (phaseEl.dataset.part !== 'stop') {
        say('Stop talking. Stay quiet for two seconds.', 'توقف عن الكلام. ابقَ صامتًا ثانيتين.');
        phaseEl.dataset.part = 'stop';
      }
    }
    if (t >= RECORD_SECONDS) { finishRecording(rate); return; }
    raf = requestAnimationFrame(tick);
  };
  phaseEl.dataset.part = '';
  raf = requestAnimationFrame(tick);
  // Backstop in case the audio clock stalls entirely.
  stopTimer = setTimeout(() => finishRecording(rate), 16000);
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

  meterFill.style.width = '0%';
  finishing = false;
  run([pcm], rate, null);
}

/* --------------------------------------------------------------- file path */
fileInput.addEventListener('change', async () => {
  const file = fileInput.files && fileInput.files[0];
  if (!file) return;
  if (state === 'rec' || state === 'busy') return;
  clearHint();
  resultsEl.hidden = true;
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
    say('Press, then do what the page says.', 'اضغط، ثم اتبع ما تقوله الصفحة.');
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

  let result, verdicts;
  try {
    result = analyse(channels, rate);
    verdicts = classify(result);
  } catch (err) {
    console.error('MC-ANALYSE-FAILED', (err && err.stack) || String(err));
    setState('idle');
    say('Press to start the check.', 'اضغط لبدء الفحص.');
    showHint(
      'That take could not be measured. Try again, or check a file instead.',
      'لم نتمكن من قياس هذا التسجيل. حاول مرة أخرى، أو افحص ملفًا بدلًا من ذلك.'
    );
    return;
  }

  setState('done');
  say('Here is what we heard.', 'هذا ما سمعناه.');
  meterFill.style.width = '0%';

  if (!result.ok) {
    resultsEl.hidden = true;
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

  render(result, verdicts, trimmed, fileName);
  resultsEl.hidden = false;
  resultsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------------------------------------------------------------- copy */
function findingsFor(r, v) {
  const n = v.noise, l = v.level, rv = v.reverb, s = v.sibilance, d = v.distance;
  const list = [];

  // 1. room noise
  {
    const val = `${db(n.value)} dBFS`;
    let en, ar;
    if (n.status === 'good') {
      en = { reason: `Your room sits at ${db(n.value)} dB. That is quiet enough that nothing behind your voice will be heard.`, fix: 'Nothing to change.' };
      ar = { reason: `غرفتك عند ${db(n.value)} dB، وهذا هادئ بما يكفي ألا يُسمع شيء خلف صوتك.`, fix: 'لا شيء يحتاج تغييرًا.' };
    } else if (n.status === 'watch') {
      en = { reason: `There is a faint hiss at ${db(n.value)} dB. That is usually a computer fan, or a fridge through the wall.`, fix: 'Move the mic a metre away from the computer for the next take.' };
      ar = { reason: `يوجد فحيح خفيف عند ${db(n.value)} dB، وغالبًا مصدره مروحة الكمبيوتر أو ثلاجة خلف الجدار.`, fix: 'ابعد المايك مترًا عن الكمبيوتر في التسجيل القادم.' };
    } else {
      en = { reason: `Room noise is at ${db(n.value)} dB — close enough to your voice to be heard in every gap. Usually a fan or an air conditioner; sometimes a preamp turned up too high.`, fix: 'Switch the fan or the AC off and say one line. If the number barely moves, the noise is your interface or a cable, not the room.' };
      ar = { reason: `ضوضاء الغرفة عند ${db(n.value)} dB، قريبة من صوتك بما يكفي لتُسمع في كل سكتة. غالبًا مروحة أو تكييف، وأحيانًا مكبّر صوت مرفوع أكثر من اللازم.`, fix: 'أطفئ المروحة أو التكييف وقل سطرًا واحدًا. إن لم يتغير الرقم كثيرًا فالضوضاء من كارت الصوت أو الكابل، لا من الغرفة.' };
    }
    list.push({ id: 'noise', tone: n.status, labelEn: 'Room noise', labelAr: 'ضوضاء الغرفة', value: val, en, ar });
  }

  // 2. level
  {
    const val = `${lufs(l.value)} LUFS`;
    let en, ar;
    if (l.status === 'good') {
      en = { reason: `Your voice sits at ${lufs(l.value)} LUFS: loud enough to work with, with headroom left.`, fix: 'Nothing to change.' };
      ar = { reason: `صوتك عند ${lufs(l.value)} LUFS: عالٍ بما يكفي للعمل، مع مساحة أمان.`, fix: 'لا شيء يحتاج تغييرًا.' };
    } else if (l.status === 'a_little_low') {
      en = { reason: `${lufs(l.value)} LUFS is on the quiet side. Nothing is wrong with the voice; the gain is simply low.`, fix: 'Raise the interface gain two or three steps and check again.' };
      ar = { reason: `${lufs(l.value)} LUFS هادئ نسبيًا. لا عيب في الصوت، الكسب منخفض فقط.`, fix: 'ارفع كسب كارت الصوت درجتين أو ثلاثًا وأعد الفحص.' };
    } else if (l.status === 'low') {
      en = { reason: `${lufs(l.value)} LUFS is too quiet: in a mix you would push it up, and the room would come up with it.`, fix: 'Raise the gain until the loudest word peaks near −9 dB, then say the same line again.' };
      ar = { reason: `${lufs(l.value)} LUFS هادئ جدًا؛ في الميكس سترفعه وترتفع معه الغرفة.`, fix: 'ارفع الكسب حتى يصل أعلى مقطع إلى حوالي −9 dB، ثم قل نفس السطر مرة أخرى.' };
    } else if (l.status === 'hot') {
      en = { reason: `${lufs(l.value)} LUFS is too hot. The loud words are close to the ceiling, and that is where the crunch comes from.`, fix: 'Drop the gain 6 dB and say the line again.' };
      ar = { reason: `${lufs(l.value)} LUFS عالٍ جدًا؛ الكلمات العالية تقترب من السقف، ومن هناك يأتي التشويه.`, fix: 'اخفض الكسب ٦ ديسيبل وقل السطر مرة أخرى.' };
    } else if (l.status === 'clipping') {
      const places = l.clipped > 0 ? l.clipped.toLocaleString('en-US') : 'many';
      en = { reason: `The waveform is flat-topped in ${places} places. That is clipping, and nothing later can put back what it cuts off.`, fix: 'Drop the gain 6 dB, or move a hand’s width back, and record again.' };
      ar = { reason: `الموجة مسطّحة في ${places} موضعًا. هذا قطع في القمة، ولا شيء لاحقًا يعيد ما فُقد.`, fix: 'اخفض الكسب ٦ ديسيبل أو ابعد مسافة كف، وسجّل مرة أخرى.' };
    } else {
      en = { reason: 'The level could not be read from this take.', fix: 'Record ten seconds with speech in the middle.' };
      ar = { reason: 'لم نتمكن من قراءة المستوى من هذا التسجيل.', fix: 'سجّل عشر ثوانٍ مع كلام في المنتصف.' };
    }
    list.push({ id: 'level', tone: l.status === 'good' ? 'good' : l.status === 'a_little_low' ? 'watch' : 'fix', labelEn: 'Your level', labelAr: 'مستوى صوتك', value: val, en, ar });
  }

  // 3. room echo
  {
    const t = secs(rv.value);
    const val = rv.value == null ? (L() === 'ar' ? 'لم يُقَس' : 'not measured') : t || (L() === 'ar' ? 'بلا ذيل' : 'dry');
    let en, ar;
    if (rv.status === 'good') {
      en = { reason: 'The sound stops when you stop. The room adds nothing measurable.', fix: 'Nothing to change.' };
      ar = { reason: 'الصوت يتوقف عندما تتوقف، والغرفة لا تضيف شيئًا يُقاس.', fix: 'لا شيء يحتاج تغييرًا.' };
    } else if (rv.status === 'watch') {
      en = { reason: `There is a short tail of about ${t}: a normal bedroom, slightly audible at the ends of words.`, fix: 'Hang a duvet behind you and speak towards the softest wall.' };
      ar = { reason: `يوجد ذيل قصير حوالي ${t}: غرفة نوم عادية، يُسمع قليلًا في نهايات الكلمات.`, fix: 'علّق بطانية خلفك وتكلّم في اتجاه أطرى حائط.' };
    } else if (rv.status === 'fix') {
      en = { reason: `The tail runs about ${t}. The room is answering you: hard walls, a bare floor, or a corner.`, fix: 'Move to the middle of the room, put a bed or a wardrobe behind the mic, and check again.' };
      ar = { reason: `الذيل يمتد حوالي ${t}. الغرفة ترد عليك: حوائط صلبة أو أرضية مكشوفة أو ركن.`, fix: 'انتقل إلى منتصف الغرفة وضع سريرًا أو دولابًا خلف المايك وأعد الفحص.' };
    } else {
      en = { reason: 'We could not hear a tail: the take ends with your voice, or the room is so dry there is nothing to measure.', fix: 'Record again and stay silent for two seconds after your last word.' };
      ar = { reason: 'لم نتمكن من قياس الذيل: التسجيل ينتهي مع صوتك، أو أن الغرفة جافة تمامًا.', fix: 'سجّل مرة أخرى والتزم الصمت ثانيتين بعد آخر كلمة.' };
    }
    list.push({ id: 'reverb', tone: rv.status, labelEn: 'Room echo', labelAr: 'صدى الغرفة', value: val, en, ar });
  }

  // 4. sibilance
  {
    const val = s.value == null ? (L() === 'ar' ? 'لم يُقَس' : 'not measured') : `${db(s.value, 1)} dB`;
    let en, ar;
    if (s.status === 'good') {
      en = { reason: `The esses sit ${db(s.value, 1)} dB under the voice, which is where they belong.`, fix: 'Nothing to change.' };
      ar = { reason: `حروف السين أقل من الصوت بـ ${db(s.value, 1)} dB، وهذا مكانها الصحيح.`, fix: 'لا شيء يحتاج تغييرًا.' };
    } else if (s.status === 'watch') {
      en = { reason: `The esses sit ${db(s.value, 1)} dB under the voice — a little forward, but not a problem yet.`, fix: 'Aim the mic at your nose instead of your mouth on the next take.' };
      ar = { reason: `حروف السين أقل من الصوت بـ ${db(s.value, 1)} dB — متقدمة قليلًا، لكنها ليست مشكلة بعد.`, fix: 'وجّه المايك إلى أنفك بدلًا من فمك في التسجيل القادم.' };
    } else if (s.status === 'fix') {
      en = { reason: `The esses come within ${db(s.value, 1)} dB of the voice: almost as loud as the vowel before them. That is a bright mic pointed at your teeth, close in.`, fix: 'Aim the mic at your nose and step back a hand’s width, then say a line with three or four esses.' };
      ar = { reason: `حروف السين تصل إلى ${db(s.value, 1)} dB مقابل الصوت: تقارب علو الحرف الذي قبلها. هذا مايك لامع موجّه إلى أسنانك من مسافة قريبة.`, fix: 'وجّه المايك إلى أنفك وابعد مسافة كف، ثم قل سطرًا فيه ثلاثة أو أربعة حروف سين.' };
    } else {
      en = { reason: 'There was not enough speech to judge the esses.', fix: 'Record again and speak for the full six seconds.' };
      ar = { reason: 'لم يكن هناك كلام كافٍ للحكم على حروف السين.', fix: 'سجّل مرة أخرى وتكلّم للست ثوانٍ كاملة.' };
    }
    list.push({ id: 'sibilance', tone: s.status, labelEn: 'Esses', labelAr: 'حروف السين', value: val, en, ar });
  }

  // 5. distance
  {
    let val, en, ar;
    if (d.status === 'normal') {
      val = L() === 'ar' ? 'طبيعية' : 'about right';
      en = { reason: 'The balance of low end to voice reads like a normal speaking distance, roughly a hand’s width from the capsule.', fix: 'Nothing to change.' };
      ar = { reason: 'توازن الترددات المنخفضة إلى الصوت يشبه مسافة كلام عادية، حوالي كف من الكبسولة.', fix: 'لا شيء يحتاج تغييرًا.' };
    } else if (d.status === 'close') {
      val = L() === 'ar' ? 'قريبة جدًا' : 'too close';
      en = { reason: 'The low end is heavy. That is the proximity effect: you are close enough to the capsule to lift your chest. A naturally deep voice on a condenser reads the same way.', fix: 'Move back a hand’s width and say the line again. If the low end thins out, it was distance.' };
      ar = { reason: 'الترددات المنخفضة ثقيلة. هذا تأثير القرب: أنت قريب من الكبسولة بما يكفي لرفع صوت الصدر. والصوت العميق على مايك مكثّف يُقرأ بنفس الطريقة.', fix: 'ابعد مسافة كف وقل السطر مرة أخرى. إن خفّت الترددات المنخفضة فالمسافة هي السبب.' };
    } else if (d.status === 'far') {
      val = L() === 'ar' ? 'بعيدة' : 'too far';
      en = { reason: 'The low end is thin, which is what a mic on the other side of the desk sounds like.', fix: 'Come in to a hand’s width from the capsule.' };
      ar = { reason: 'الترددات المنخفضة خفيفة، وهذا ما يبدو عليه مايك على الجانب الآخر من المكتب.', fix: 'اقترب إلى مسافة كف من الكبسولة.' };
    } else {
      val = L() === 'ar' ? 'لم تُقَس' : 'not measured';
      en = { reason: 'There was not enough speech to judge the distance.', fix: 'Record again and speak for the full six seconds.' };
      ar = { reason: 'لم يكن هناك كلام كافٍ لتقدير المسافة.', fix: 'سجّل مرة أخرى وتكلّم للست ثوانٍ كاملة.' };
    }
    list.push({ id: 'distance', tone: d.status === 'normal' ? 'good' : d.status === 'unknown' ? 'unknown' : 'fix', labelEn: 'Distance from the mic', labelAr: 'المسافة من المايك', value: val, en, ar });
  }

  return list;
}

function verdictCopy(v) {
  if (v.overall.status === 'clean') {
    return {
      en: 'Your setup is clean.',
      ar: 'إعدادك سليم.',
      subEn: 'Nothing here needs fixing. Record whenever you are ready.',
      subAr: 'لا شيء هنا يحتاج إصلاحًا. سجّل متى شئت.',
    };
  }
  if (v.overall.status === 'watch') {
    return {
      en: 'Close. One small thing to look at.',
      ar: 'قريب. شيء صغير واحد يستحق النظر.',
      subEn: 'Your setup works as it is; the note below is worth a minute before a paid take.',
      subAr: 'إعدادك يعمل كما هو، والملاحظة أدناه تستحق دقيقة قبل تسجيل مدفوع.',
    };
  }
  const n = v.overall.faults;
  return {
    en: n === 1 ? 'One thing to fix before you record.' : `${n} things to fix before you record.`,
    ar: n === 1 ? 'شيء واحد يحتاج إصلاحًا قبل التسجيل.' : `${n} أشياء تحتاج إصلاحًا قبل التسجيل.`,
    subEn: 'Each one has a single action next to it. Fix them in that order and check again.',
    subAr: 'لكل واحدة إجراء واحد بجانبها. أصلحها بهذا الترتيب ثم افحص مرة أخرى.',
  };
}

/* -------------------------------------------------------------- render */
/* A number and its unit stay on one line inside an Arabic sentence, and read
   left-to-right, so "−88 dB" never breaks after the minus sign. */
const arNum = (s) => String(s).replace(
  /([\u2212-]?\d[\d.,]*)\s*(dBFS|dB|LUFS|ms|s|سم|ثانية|ث)\b/g,
  '<span class="num">$1&nbsp;$2</span>'
);

function render(r, v, trimmed, fileName) {
  const vc = verdictCopy(v);
  const ar = L() === 'ar';
  verdictEl.innerHTML = `
    <h2${ar ? ' dir="rtl" lang="ar"' : ''}>${ar ? vc.ar : vc.en}</h2>
    <p${ar ? ' dir="rtl" lang="ar"' : ''}>${ar ? vc.subAr : vc.subEn}</p>
  `;

  const list = findingsFor(r, v);
  mountShare(vc, list, ar);
  findingsEl.innerHTML = '';
  list.forEach((f, i) => {
    const el = document.createElement('article');
    el.className = 'finding';
    el.dataset.tone = f.tone === 'good' || f.tone === 'normal' ? 'good' : f.tone;
    el.style.animationDelay = `${i * 90}ms`;
    el.innerHTML = `
      <div class="f-head">
        <span class="f-label"${ar ? ' dir="rtl" lang="ar"' : ''}>${ar ? f.labelAr : f.labelEn}</span>
        <span class="f-value">${f.value}</span>
      </div>
      <div class="f-body">
        <div class="f-en">
          <p>${f.en.reason}</p>
          <p class="f-fix">${f.en.fix}</p>
        </div>
        <div class="f-ar" dir="rtl" lang="ar">
          <p>${arNum(f.ar.reason)}</p>
          <p class="f-fix">${arNum(f.ar.fix)}</p>
        </div>
      </div>
    `;
    findingsEl.appendChild(el);
  });

  const spoken = r.speechSeconds.toFixed(1);
  const bits = [];
  bits.push(ar
    ? `قياس على ${spoken} ثانية من الكلام، على هذا الجهاز.`
    : `Measured on ${spoken} s of speech, on this device.`);
  // A file name is whatever the visitor's disk gave us: always text, never markup.
  if (fileName) bits.push(ar ? `الملف: ${fileName}.` : `File: ${fileName}.`);
  if (trimmed) bits.push(ar ? 'قيس منتصف الملف.' : 'The middle half-minute of a long file was measured.');
  bits.push(ar
    ? 'المستوى بـ LUFS وهو نفس المقياس الذي يعرضه البلاجن. الصدى هو زمن سقوط الغرفة إلى الصمت. حروف السين نسبة إلى الصوت. المسافة من توازن الترددات المنخفضة.'
    : 'Level is LUFS, the same scale the plugin’s meter shows. Echo is how long the room takes to fall silent. Esses are measured against the voice. Distance comes from the balance of low end to voice.');
  footnoteEl.textContent = bits.join(' ');
}


/* ------------------------------------------------------------------ share
 * Everything here is local: the card is drawn on a canvas from the numbers
 * already on screen, and the only network traffic is a page the visitor
 * chooses to open. No analytics, no image upload, no third party.
 */
const PAGE_URL = location.origin + location.pathname;

function cardRows(list, ar) {
  return list.map((f) => ({
    label: ar ? f.labelAr : f.labelEn,
    value: f.value,
    tone: f.tone === 'good' || f.tone === 'normal' ? 'good' : f.tone,
  }));
}

async function cardBlob(w, h, vc, list, ar) {
  await ensureFonts();
  const canvas = document.createElement('canvas');
  drawCard(canvas, {
    w,
    h,
    lang: ar ? 'ar' : 'en',
    verdict: ar ? vc.ar : vc.en,
    sub: ar ? vc.subAr : vc.subEn,
    rows: cardRows(list, ar),
    url: 'zakvoice.com' + location.pathname.replace(/index\.html$/, ''),
  });
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

/* Fixed for everyone. A share intent or a URL is not the place for a result:
   the verdict and the numbers only ever travel inside the card image the
   visitor chooses to send. */
function shareLine(ar) {
  return ar
    ? 'فحص مايك مجاني في المتصفح: ثماني ثوانٍ، ولا شيء يُرفع.'
    : 'A free mic check in the browser: eight seconds, nothing uploaded.';
}

function note(text) {
  const el = document.getElementById('sharenote');
  if (!el) return;
  el.textContent = text;
  el.hidden = false;
}

async function mountShare(vc, list, ar) {
  verdictEl.querySelectorAll('.share-row, .share-panel, .share-note').forEach((n) => n.remove());

  const row = document.createElement('div');
  row.className = 'share-row';

  const again = document.createElement('button');
  again.type = 'button';
  again.className = 'quiet-btn';
  again.textContent = ar ? 'افحص مرة أخرى' : 'Check again';
  again.addEventListener('click', () => { if (state !== 'rec' && state !== 'busy') startRecording(); });

  const share = document.createElement('button');
  share.type = 'button';
  share.className = 'quiet-btn';
  share.textContent = ar ? 'شارك النتيجة' : 'Share result';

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
  dl.textContent = ar ? 'نزّل البطاقة ٤:٥' : 'Download 4:5';

  const dlSquare = document.createElement('button');
  dlSquare.type = 'button';
  dlSquare.className = 'quiet-btn';
  dlSquare.textContent = ar ? 'نزّل المربّع ١:١' : 'Download 1:1';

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
  verdictEl.append(row, noteEl, panel);

  const text = shareLine(ar);
  x.href = 'https://x.com/intent/post?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(PAGE_URL);
  wa.href = 'https://wa.me/?text=' + encodeURIComponent(text + ' ' + PAGE_URL);

  const download = async (w, h, name) => {
    const blob = await cardBlob(w, h, vc, list, ar);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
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
    try { file = new File([await cardBlob(1080, 1350, vc, list, ar)], 'zak-studio-mic-check.png', { type: 'image/png' }); } catch (e) {}

    // 1. a phone that can share a file: the card and one line
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], text }); } catch (e) {}
      keepPanel();
      return;
    }
    // 2. a phone that shares without files: the page and one line
    if (navigator.share) {
      try { await navigator.share({ title: 'Zak Studio — mic check', text, url: PAGE_URL }); } catch (e) {}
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
      ? (ar ? 'تم نسخ الرابط. البطاقة تحت، مع أزرار X وواتساب.' : 'Link copied. The card is below, with buttons for X and WhatsApp.')
      : (ar ? 'الرابط في شريط العنوان. البطاقة تحت.' : 'The link is in the address bar. The card is below.'));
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
