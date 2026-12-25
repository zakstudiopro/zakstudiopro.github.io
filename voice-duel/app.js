/* Zak Studio — Voice Duel
   One line, one take, eight readings, one score, one link.

   The engine is the mic check's, unchanged. The score on top of it lives in
   duel.js, the delivery measurement in delivery.js, the link in duel-link.js.
   Nothing here sends anything anywhere: the take is measured in this tab and
   the link carries four numbers. */

import { analyse } from './miccheck-engine.js';
import { scoreTake } from './duel.js';
import { measureDelivery } from './delivery.js';
import { LINES, byId } from './lines.js';
import { decodeChallenge, challengeUrl } from './duel-link.js';
import { openMicrophone, recordFrom, closeCapture } from './capture.js';

const $ = (s) => document.querySelector(s);
const sheet = $('#sheet');
const lineEl = $('#line');
const tagEl = $('#tag');
const phaseEl = $('#phase');
const meterFill = $('#meterfill');
const hintEl = $('#hint');
const resultsEl = $('#results');
const recBtn = $('#rec');

const MINUS = '\u2212';
const num = (v, d = 0) => MINUS + Math.abs(v).toFixed(d);
const secs = (v) => v.toFixed(2).replace(/0$/, '') + ' s';

const DEBUG = new URLSearchParams(location.search).has('debug');

let lang = 'en';
let lineId = LINES[0].id;
let challenge = null;
let last = null;          // { score, engine, delivery, lineId }
let busy = false;

const L = () => lang;
const pick = (en, ar) => (L() === 'ar' ? ar : en);

/* ------------------------------------------------------------- language */
function setLang(next) {
  lang = next === 'ar' ? 'ar' : 'en';
  document.documentElement.setAttribute('data-lang', lang);
  document.documentElement.setAttribute('lang', lang);
  document.documentElement.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
  document.querySelectorAll('.lang button').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.set === lang));
  });
  renderLine();
  paintPhase();
  if (hintEl.dataset.on === '1') paintHint();
  if (last) renderResults(last);
}

document.querySelectorAll('.lang button').forEach((b) => {
  b.addEventListener('click', () => setLang(b.dataset.set));
});

/* ----------------------------------------------------------------- line */
function renderLine() {
  const line = byId(lineId) || LINES[0];
  tagEl.textContent = line.tag[L()] || line.tag.en;
  lineEl.textContent = line[L()] || line.en;
  if (L() === 'ar') { lineEl.setAttribute('lang', 'ar'); lineEl.setAttribute('dir', 'rtl'); }
  else { lineEl.removeAttribute('lang'); lineEl.removeAttribute('dir'); }
}

/* ---------------------------------------------------------------- phases */
let phaseMsg = { en: 'Press, then say the line.', ar: 'دوس، وبعدين قول السطر.' };
function paintPhase() {
  phaseEl.textContent = phaseMsg[L()] || phaseMsg.en;
  if (L() === 'ar') { phaseEl.setAttribute('lang', 'ar'); phaseEl.setAttribute('dir', 'rtl'); }
  else { phaseEl.removeAttribute('lang'); phaseEl.removeAttribute('dir'); }
}
function say(en, ar) { phaseMsg = { en, ar }; paintPhase(); }

function showHint(en, ar) {
  hintEl.dataset.en = en;
  hintEl.dataset.ar = ar;
  hintEl.dataset.on = '1';
  hintEl.textContent = pick(en, ar);
  hintEl.hidden = false;
  if (L() === 'ar') { hintEl.setAttribute('lang', 'ar'); hintEl.setAttribute('dir', 'rtl'); }
  else { hintEl.removeAttribute('lang'); hintEl.removeAttribute('dir'); }
}
function paintHint() {
  hintEl.textContent = pick(hintEl.dataset.en, hintEl.dataset.ar);
}
function clearHint() { hintEl.hidden = true; hintEl.dataset.on = '0'; }

function setState(s) { sheet.dataset.state = s; }

/* ---------------------------------------------------------------- take */
async function startTake() {
  if (busy) return;
  busy = true;
  clearHint();
  resultsEl.hidden = true;
  last = null;

  let input;
  try {
    input = await openMicrophone();
  } catch (err) {
    busy = false;
    setState('idle');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showHint(
        'This browser will not give the page a microphone, and in-app browsers usually block it. Open this page in Chrome or Safari.',
        'المتصفح ده مش هيدي الصفحة مايك، والمتصفحات جوه التطبيقات بتمنعه عادة. افتح الصفحة في Chrome أو Safari.'
      );
    } else if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) {
      showHint(
        'Your browser blocked the microphone. Allow the mic for this page and press again.',
        'المتصفح منع المايك. اسمح بالوصول للمايك للصفحة دي ودوس تاني.'
      );
    } else {
      showHint('No microphone was found. Check the mic is connected.', 'مفيش مايك. اتأكد إن المايك موصول.');
    }
    return;
  }

  setState('rec');
  say('Quiet for a moment.', 'اصمت لحظة.');

  let take;
  try {
    take = await recordFrom(input, {
      maxSeconds: 10,
      tailSeconds: 1.8,
      onFrame: ({ now, norm, speechAt }) => {
        meterFill.style.width = (norm * 100).toFixed(1) + '%';
        if (now < 1.0) return;
        if (speechAt < 0) say('Now the line, once.', 'دلوقتي السطر، مرة واحدة.');
        else say('Keep going. Stop when the line is done.', 'كمّل. واقف لما السطر يخلص.');
      },
    });
  } finally {
    closeCapture(input);
  }

  meterFill.style.width = '0%';
  setState('busy');
  say('Reading your take…', 'بنقرا تسجيلك…');
  await new Promise((r) => setTimeout(r, 60));

  const line = byId(lineId) || LINES[0];
  let engine;
  try {
    engine = analyse([take.pcm], take.rate);
  } catch (err) {
    console.error('VD-ANALYSE-FAILED', (err && err.stack) || String(err));
    engine = { ok: false, error: 'failed' };
  }

  if (!engine.ok) {
    busy = false;
    setState('idle');
    say('Press, then say the line.', 'دوس، وبعدين قول السطر.');
    if (engine.error === 'no_speech') {
      showHint(
        'We could not hear a voice in that. Press again and say the line at your normal level.',
        'مسمعناش صوت في التسجيل ده. دوس تاني وقول السطر بصوتك العادي.'
      );
    } else {
      showHint('That take was too short to read. Give the line its full length.', 'التسجيل قصير جدًا. خد السطر وقته كامل.');
    }
    return;
  }

  const delivery = measureDelivery(take.pcm, take.rate, engine);
  const score = delivery ? scoreTake(engine, delivery, line, L()) : null;
  if (!score) {
    busy = false;
    setState('idle');
    showHint('That take could not be read. Try once more.', 'مقدرناش نقرا التسجيل ده. جرّب تاني.');
    return;
  }

  busy = false;
  setState('done');
  say('That is your read.', 'دي قراءتك.');
  last = { score, engine, delivery, lineId };
  renderResults(last);
  if (DEBUG) renderDebug(engine, delivery, score, take);
  resultsEl.hidden = false;
  resultsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* --------------------------------------------------------------- copy */
const LABELS = {
  noise: { en: 'Room noise', ar: 'ضجيج الغرفة' },
  level: { en: 'Your level', ar: 'مستوى صوتك' },
  reverb: { en: 'Room echo', ar: 'صدى الأوضة' },
  sibilance: { en: 'Esses', ar: 'حروف السين' },
  distance: { en: 'Distance', ar: 'المسافة' },
  pace: { en: 'Pace', ar: 'السرعة' },
  beats: { en: 'Beats', ar: 'الوقفات' },
  energy: { en: 'Energy', ar: 'الطاقة' },
};

function readingCopy(r, e, d) {
  const st = r.raw || r.status;
  switch (r.id) {
    case 'noise': {
      const v = `${num(r.metric.value)} dBFS`;
      const note = st === 'good'
        ? pick('Quiet enough that nothing sits behind the voice.', 'هادية كفاية إن مفيش حاجة تبان ورا صوتك.')
        : st === 'watch'
          ? pick('A faint hiss. Usually a fan, or a fridge through the wall.', 'فحيح خفيف. غالبًا مروحة أو تلاجة ورا الحيطة.')
          : pick('Close enough to the voice to be heard in every gap.', 'قريبة من صوتك لدرجة إنها بتتسمع في كل سكتة.');
      return { value: v, note };
    }
    case 'level': {
      const v = r.metric.value == null ? pick('not read', 'لم يُقَس') : `${num(r.metric.value)} LUFS`;
      let note;
      if (st === 'good') note = pick('Where a voice should sit, with headroom left.', 'المكان الصح للصوت، وفيه مساحة أمان.');
      else if (st === 'a_little_low') note = pick('On the quiet side. Raise the gain two steps.', 'هادي شوية. ارفع الجين درجتين.');
      else if (st === 'low') note = pick('Too quiet. In a mix it would be pushed up, and the room with it.', 'هادي جدًا. في الميكس هترفعه وترفع الأوضة معاه.');
      else if (st === 'hot') note = pick('Too hot. The loud words are near the ceiling.', 'عالي جدًا. الكلمات العالية قربت من السقف.');
      else if (st === 'clipping') note = pick('Flat-topped. Nothing later puts back what that cuts.', 'الموجة مقصوصة من فوق، ومفيش حاجة بترجّع اللي اتقطع.');
      else note = pick('The level could not be read from this take.', 'مقدرناش نقرا المستوى من التسجيل ده.');
      return { value: v, note };
    }
    case 'reverb': {
      const v = r.metric.value == null ? pick('not read', 'لم يُقَس') : secs(r.metric.value);
      const note = st === 'good'
        ? pick('The sound stops when you stop.', 'الصوت بيقف لما تقف.')
        : st === 'watch'
          ? pick('A short tail: a normal bedroom, slightly audible at the ends of words.', 'ذيل قصير: أوضة عادية، بيتسمع شوية في نهايات الكلمات.')
          : st === 'fix'
            ? pick('The room is answering you. Move to the middle, put something soft behind the mic.', 'الأوضة بترد عليك. اتحرك للنص وحط حاجة طرية ورا المايك.')
            : pick('No tail to measure in this take.', 'مفيش ذيل يتقاس في التسجيل ده.');
      return { value: v, note };
    }
    case 'sibilance': {
      const v = r.metric.value == null ? pick('not read', 'لم يُقَس') : `${num(r.metric.value, 1)} dB`;
      const note = st === 'good'
        ? pick('The esses sit where they belong, under the voice.', 'حروف السين في مكانها، تحت الصوت.')
        : st === 'watch'
          ? pick('A little forward, not a problem yet. Aim at the nose, not the teeth.', 'متقدمة شوية ومش مشكلة بعد. وجّه المايك لأنفك مش لسنانك.')
          : st === 'fix'
            ? pick('Almost as loud as the vowel before them. Aim at the nose and step back a hand.', 'تقريبًا بعُلو الحرف اللي قبلها. وجّه للأنف وابعد مسافة كف.')
            : pick('Not enough speech in that take to judge the esses.', 'مفيش كلام كفاية في التسجيل ده للحكم على السين.');
      return { value: v, note };
    }
    case 'distance': {
      const v = st === 'normal' ? pick('about right', 'طبيعية')
        : st === 'close' ? pick('too close', 'قريبة جدًا')
          : st === 'far' ? pick('too far', 'بعيدة')
            : pick('not read', 'لم تُقَس');
      const note = st === 'normal'
        ? pick('A hand’s width from the capsule.', 'مسافة كف من المايك.')
        : st === 'close'
          ? pick('Heavy low end: the proximity effect. Step back a hand.', 'الترددات المنخفضة تقيلة: تأثير القرب. ابعد مسافة كف.')
          : st === 'far'
            ? pick('Thin low end: the mic is across the desk.', 'الترددات المنخفضة خفيفة: المايك على الناحية التانية من المكتب.')
            : pick('Not enough speech in that take to judge the distance.', 'مفيش كلام كفاية في التسجيل ده لتقدير المسافة.');
      return { value: v, note };
    }
    case 'pace': {
      const m = r.metric;
      const v = `${secs(m.spanSec)} / ${secs(m.target)}`;
      const note = st === 'good'
        ? pick('Right on the read the line deserves.', 'مظبوطة على الوقت اللي السطر يستحقه.')
        : m.ratio > 1
          ? (st === 'watch'
            ? pick('A touch slow. Pick it up a little.', 'بطيئة شوية. زوّد السرعة حاجة بسيطة.')
            : pick('Much slower than the line wants. It stops being a line and becomes a speech.', 'أبطأ من السطر بكتير. بيبقى كلام مش سطر.'))
          : (st === 'watch'
            ? pick('A touch fast. Give it a moment more.', 'سريعة شوية. خدها أهدى لحظة.')
            : pick('Much faster than the line wants. The words arrive before the meaning.', 'أسرع من السطر بكتير. الكلام بيوصل قبل المعنى.'));
      return { value: v, note };
    }
    case 'beats': {
      const m = r.metric;
      const v = m.count === 0 ? pick('no beats', 'بلا وقفات') : `${m.count} ${m.count === 1 ? pick('beat', 'وقفة') : pick('beats', 'وقفات')}`;
      let note;
      if (st === 'good') note = m.count === 0
        ? pick('One clean run, no gap in it. For a line this short that is right.', 'على نفس واحد من غير قطع، وده مظبوط لسطر قصير كده.')
        : pick('Air where it belongs: the line breathes without breaking.', 'النفس في مكانه: السطر بيتنفس من غير ما يتقطّع.');
      else if (m.count === 0) note = pick('Said in one run. One breath after the first thought would carry it.', 'اتقال على نفس واحد. وقفة بعد أول فكرة هتشيله.');
      else if (m.longest > 1.2) note = pick('A hole in the middle. Keep the beats short.', 'في فراغ في النص. خلي الوقفات قصيرة.');
      else note = pick('Chopped into pieces. Fewer, longer beats.', 'مقطّع حتت. وقفات أقل وأطول.');
      return { value: v, note };
    }
    case 'energy': {
      const v = `${r.metric.spreadDb.toFixed(0)} dB`;
      const note = st === 'good'
        ? pick('The level moves with the meaning, from the quiet word to the loud one.', 'المستوى بيتحرك مع المعنى، من الكلمة الهادية للعالية.')
        : r.metric.spreadDb < 8
          ? pick('Flatter than the line wants. Let one word carry the whole sentence.', 'أملس من اللي السطر عايزه. سيب كلمة واحدة تشيل الجملة كلها.')
          : pick('Swings wider than the words. Pull the loud end back.', 'التذبذب أوسع من الكلام. ارجّع الطرف العالي شوية.');
      return { value: v, note };
    }
    default:
      return { value: '', note: '' };
  }
}

function verdictCopy(total) {
  if (total >= 90) return { h: pick('A read worth keeping.', 'قراءة تستاهل تتسجل.'), s: pick('Nothing here is in the way of the voice.', 'مفيش حاجة هنا واقفة قدام الصوت.') };
  if (total >= 80) return { h: pick('Strong. One thing from the top.', 'قوية. حاجة واحدة وتبقى في القمة.'), s: pick('The note below is the one worth your next take.', 'الملاحظة اللي تحت هي اللي تستاهل التسجيل الجاي.') };
  if (total >= 65) return { h: pick('Good bones, a few things to move.', 'أساسها كويس، وكام حاجة تتحرك.'), s: pick('Fix them in the order they are listed.', 'صلّحهم بالترتيب اللي مكتوبين بيه.') };
  if (total >= 50) return { h: pick('Half of this read is the room.', 'نص القراءة دي في الأوضة.'), s: pick('The delivery is doing its part; the setup is holding it back.', 'الأداء شايل دوره، والإعداد هو اللي ماسكه.') };
  return { h: pick('The room is doing the talking.', 'الأوضة هي اللي بتتكلم.'), s: pick('Nothing in the voice to judge until the room is quieter.', 'مفيش صوت يتحكم عليه قبل ما الأوضة تهدى.') };
}

/* -------------------------------------------------------------- render */
function renderResults({ score, engine, delivery }) {
  const ar = L() === 'ar';

  const head = verdictCopy(score.total);
  $('#verdict').textContent = head.h;
  $('#verdict-sub').textContent = head.s;

  $('#score-num').textContent = score.total;

  const box = $('#readings');
  box.innerHTML = '';
  const groups = [
    { key: 'room', label: pick('The room', 'الأوضة والمايك'), value: score.room, max: score.roomMax },
    { key: 'delivery', label: pick('The delivery', 'الأداء'), value: score.delivery, max: score.deliveryMax },
  ];
  let n = 0;
  groups.forEach((g) => {
    const sec = document.createElement('section');
    sec.className = 'group';
    const head = document.createElement('h3');
    head.className = 'group-head';
    const lab = document.createElement('span');
    lab.className = 'group-label';
    lab.textContent = g.label;
    if (ar) lab.setAttribute('lang', 'ar');
    const val = document.createElement('span');
    val.className = 'group-score';
    val.id = g.key === 'room' ? 'room-val' : 'delivery-val';
    val.innerHTML = `${g.value}<span class="half-max"> / ${g.max}</span>`;
    head.append(lab, val);
    sec.appendChild(head);

    score.readings.filter((r) => r.group === g.key).forEach((r) => {
      const c = readingCopy(r, engine, delivery);
      const el = document.createElement('article');
      el.className = 'reading';
      el.dataset.tone = r.status;
      el.style.animationDelay = `${n++ * 55}ms`;
      const hd = document.createElement('div');
      hd.className = 'r-head';
      const rl = document.createElement('span');
      rl.className = 'r-label';
      rl.textContent = LABELS[r.id][ar ? 'ar' : 'en'];
      if (ar) rl.setAttribute('lang', 'ar');
      const rv = document.createElement('span');
      rv.className = 'r-value';
      rv.dir = 'ltr';
      rv.textContent = c.value;
      hd.append(rl, rv);
      const note = document.createElement('p');
      note.className = 'r-note';
      note.textContent = c.note;
      if (ar) note.setAttribute('lang', 'ar');
      el.append(hd, note);
      sec.appendChild(el);
    });
    box.appendChild(sec);
  });

  const duelEl = $('#duel');
  if (challenge) {
    const diff = score.total - challenge.total;
    const verdict = diff > 0
      ? pick(`You win, ${score.total} to ${challenge.total}.`, `انت كسبت، ${score.total} مقابل ${challenge.total}.`)
      : diff < 0
        ? pick(`You lost, ${score.total} to ${challenge.total}.`, `خسرت، ${score.total} مقابل ${challenge.total}.`)
        : pick(`Dead even at ${score.total}.`, `تعادل على ${score.total}.`);
    $('#duel-line').textContent = verdict;
    duelEl.hidden = false;
  } else {
    duelEl.hidden = true;
  }

  const link = challengeUrl({ line: lineId, total: score.total, room: score.room, delivery: score.delivery });
  $('#linkbox').value = link;
  $('#share').hidden = false;
}

/* ---------------------------------------------------------------- debug
   Add ?debug=1 to the address and every take prints what the page heard and
   how it was scored: the engine's numbers, the delivery measurements, the
   points behind each reading, and the duel in the link. This is how a human
   checks that the score is honest rather than plausible. Nothing is sent
   anywhere; it is a panel on the page. */
function renderDebug(engine, delivery, score, take) {
  const f = (v, d = 1) => (v == null ? 'n/a' : Number(v).toFixed(d));
  const line = byId(lineId) || LINES[0];
  const rows = score.readings.map((r) => {
    const m = r.metric;
    let detail = '';
    if (r.id === 'noise') detail = f(m.value, 0) + ' dBFS';
    if (r.id === 'level') detail = f(m.value, 0) + ' LUFS, peak ' + f(m.peakDb, 1) + ', clipped ' + m.clipped;
    if (r.id === 'reverb') detail = f(m.value, 2) + ' s';
    if (r.id === 'sibilance') detail = f(m.value, 1) + ' dB (worst ' + f(m.peak, 1) + ')';
    if (r.id === 'distance') detail = f(m.value, 1) + ' dB low/prox';
    if (r.id === 'pace') detail = f(m.spanSec, 2) + ' s against ' + f(m.target, 2) + ' s, ratio ' + f(m.ratio, 2);
    if (r.id === 'beats') detail = m.count + ' pause(s), longest ' + f(m.longest, 2) + ' s';
    if (r.id === 'energy') detail = f(m.spreadDb, 1) + ' dB spread';
    return (r.group === 'room' ? 'room    ' : 'read    ') + r.id.padEnd(9) + ' ' +
      (r.raw || r.status).padEnd(13) + String(r.points).padStart(5) + ' / ' + r.max + '   ' + detail;
  });
  const text = [
    'VOICE DUEL - take report',
    'line: ' + line.id + '  "' + (lang === 'ar' ? line.ar : line.en) + '"',
    'lang: ' + lang + '   rate: ' + take.rate + ' Hz   captured: ' + f(take.seconds, 2) + ' s',
    'speech: ' + f(engine.speechSeconds, 2) + ' s   span: ' + f(delivery.spanSec, 2) + ' s   regions: ' + engine.regions,
    'noise floor: ' + f(engine.noiseFloorDb, 1) + ' dBFS   LUFS: ' + f(engine.lufs, 1) + '   peak: ' + f(engine.peakDb, 1) + ' dBFS',
    'reverb: ' + f(engine.reverbRt60, 2) + ' s (' + (engine.reverbSource || 'none') + ')   sibilance: ' + f(engine.sibilanceDb, 1) + ' dB',
    '',
    ...rows,
    '',
    'room ' + score.room + '/' + score.roomMax + '   delivery ' + score.delivery + '/' + score.deliveryMax + '   TOTAL ' + score.total + '/100',
    'challenge: ' + (challenge ? 'line ' + challenge.line + ', score ' + challenge.total : 'none'),
  ].join('\n');

  let el = document.getElementById('vd-debug');
  if (!el) {
    el = document.createElement('pre');
    el.id = 'vd-debug';
    el.setAttribute('aria-hidden', 'true');
    Object.assign(el.style, {
      position: 'fixed', left: '0', right: '0', bottom: '0', zIndex: '99',
      margin: '0', padding: '12px 14px', maxHeight: '46vh', overflow: 'auto',
      background: 'rgba(20,20,20,.94)', color: '#e9e1cf',
      font: '11.5px/1.45 ui-monospace, Menlo, Consolas, monospace',
      whiteSpace: 'pre-wrap', borderTop: '2px solid #b3261e',
    });
    document.body.appendChild(el);
  }
  el.textContent = text;
}

/* ------------------------------------------------------------- challenge */
function reasonCopy(reason) {
  if (reason === 'version') {
    return ['That link was made by a newer version of this page, so its score cannot be read here. Here is a fresh line.',
      'اللينك ده اتعمل من نسخة أحدث من الصفحة، فدرجته مش مقروءة هنا. وده سطر جديد.'];
  }
  if (reason === 'line') {
    return ['That link points at a line that is no longer in the deck. Here is a fresh one.',
      'اللينك ده بيشاور على سطر مش موجود في اللعبة خلاص. وده سطر جديد.'];
  }
  return ['That link did not carry a readable score, so here is a fresh line.',
    'اللينك ده مفيهوش درجة مقروءة، فده سطر جديد.'];
}

function readHash() {
  const c = decodeChallenge(location.hash);
  if (!c) return;
  if (!c.ok) { const t = reasonCopy(c.reason); showHint(t[0], t[1]); return; }
  challenge = c;
  lineId = c.line;
  renderLine();
  $('#challenge').hidden = false;
  $('#challenge-score').textContent = c.total;
  $('#challenge-note').textContent = pick(
    'Someone else said this line. Beat it.',
    'حد تاني قال السطر ده قبلك. اكسر الرقم.'
  );
  say('Press, then say the line.', 'دوس، وبعدين قول السطر.');
}

/* ---------------------------------------------------------------- wire */
recBtn.addEventListener('click', () => {
  if (sheet.dataset.state === 'rec' || busy) return;
  startTake();
});

$('#copy').addEventListener('click', async () => {
  const box = $('#linkbox');
  box.select();
  box.setSelectionRange(0, 9999);
  try {
    await navigator.clipboard.writeText(box.value);
  } catch (e) {
    try { document.execCommand('copy'); } catch (e2) {}
  }
  const btn = $('#copy');
  const old = btn.textContent;
  btn.textContent = pick('Copied', 'اتنسخ');
  setTimeout(() => { btn.textContent = old; }, 1600);
});

$('#retry').addEventListener('click', () => {
  resultsEl.hidden = true;
  last = null;
  setState('idle');
  say('Press, then say the line.', 'دوس، وبعدين قول السطر.');
  sheet.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

$('#next').addEventListener('click', () => {
  const i = LINES.findIndex((l) => l.id === lineId);
  lineId = LINES[(i + 1) % LINES.length].id;
  challenge = null;
  last = null;
  resultsEl.hidden = true;
  $('#challenge').hidden = true;
  history.replaceState(null, '', location.pathname);
  renderLine();
  setState('idle');
  say('Press, then say the line.', 'دوس، وبعدين قول السطر.');
  sheet.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

window.addEventListener('beforeunload', () => { busy = false; });

/* ------------------------------------------------------------------ init */
const params = new URLSearchParams(location.search);
setLang(params.get('lang') === 'ar' ? 'ar' : 'en');
readHash();
renderLine();
paintPhase();
