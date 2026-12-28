// Instant quotation email for /rates/.
// The page sends the job's choices; this function prices them itself from the published
// rate card and emails the quotation to the address the visitor typed, then sends the
// studio its own copy so the lead is on record. Nothing here trusts a price from the page.
const TO_STUDIO = 'zakstudioassistant@gmail.com';
const BCC_STUDIO = ['snake.bdf@gmail.com'];
const REPLY_TO = 'khaledzaki@zakvoice.com';
const FROM = 'Zak Studio <quotes@zakvoice.com>';
const LIMIT_PER_HOUR = 6;

// ---- the published card, in one place ----
const RATE = { egyptian: { usd: 120, egp: 6500 }, english: { usd: 140, egp: 7500 }, msa: { usd: 140, egp: 7500 } };
const PROJ = {
  commercial: { kind: 'min' }, corporate: { kind: 'min' }, social: { kind: 'min' },
  elearning: { kind: 'min', note: 'elearn' }, documentary: { kind: 'min', note: 'doc' },
  audiobook: { kind: 'hour', usd: 400, egp: 21600 },
  character: { kind: 'min', mult: 0.20 }, promo: { kind: 'min', mult: 0.25 },
  podcast: { kind: 'flat', usd: 120, egp: 6500 },
  other: { kind: 'byquote' }
};
const FIXED = { priority: { usd: 30, egp: 1600 }, source: { usd: 12, egp: 650 }, proof: { usd: 7, egp: 400 }, formats: { usd: 6, egp: 300 } };
const DIRECTED = { usd: 24, egp: 1300 };
const LIC_PCT = [0, 25, 50, 100, 150];

const L = {
  en: {
    dir: 'ltr', doc: 'Quotation', no: 'Quotation no.', date: 'Date', for: 'Prepared for',
    desc: 'Description', qty: 'Qty', rate: 'Rate', amount: 'Amount', total: 'Total', terms: 'Terms that apply',
    rec: 'Recording fee', audiobook: 'Audiobook narration · per finished hour',
    podcast: 'Podcast intro / outro · flat rate, under 30 sec',
    mod: 'Character work · +20%', modP: 'Promo / trailer · +25%',
    lic: 'Usage licence', licPct: 'of the recording fee',
    excl: 'Category exclusivity · 30% per licence year', year: 'year', years: 'years',
    rev: 'Extra revision · 20% of the session fee', round: 'round', rounds: 'rounds',
    dirS: 'Online directed session', hr: 'hr', hrs: 'hrs',
    priority: 'Priority / same-day delivery', source: 'Source file / raw audio',
    proof: 'Script proofreading & timing', formats: 'Multiple format delivery',
    billed: 'billed as one full minute',
    minNote: 'Anything under one minute is billed as one full minute.',
    elearnNote: 'Modules over five minutes get volume pricing on request; the total uses the published per-minute rate.',
    docNote: 'Long-form narration: timelines and scope are confirmed at booking.',
    broadcastNote: 'TV and radio use needs a Regional Broadcast licence or above; Basic Digital covers digital only.',
    adaptNote: 'Translated script adaptation is quoted separately and is not part of the total.',
    t1: '50% on approval of the final script, 50% on delivery.',
    t2: 'Delivery within 48 hours of script approval and the down payment, Sunday to Thursday.',
    t3: 'One free revision, up to 20% of the script; further rounds are 20% of the session fee.',
    t4: 'Copyright stays with Zak Studio until final payment; the usage licence starts on the delivery date.',
    t5: 'AI training on the delivered audio is prohibited under every licence tier.',
    t6: 'Rates are subject to change; a confirmed booking is honoured at the rate quoted at the time of agreement. VAT or taxes may apply where Egyptian law requires.',
    subject: 'Zak Studio quotation', intro: 'Here is your quotation from Zak Studio. Reply to this email to book or to ask a question.',
    foot: 'zakvoice.com · @zak_voice · khaledzaki@zakvoice.com'
  },
  ar: {
    dir: 'rtl', doc: 'عرض سعر', no: 'رقم العرض', date: 'التاريخ', for: 'مُعد لـ',
    desc: 'الوصف', qty: 'الكمية', rate: 'السعر', amount: 'الإجمالي', total: 'الإجمالي', terms: 'الشروط المنطبقة',
    rec: 'أجر التسجيل', audiobook: 'سرد كتاب صوتي · بالساعة النهائية',
    podcast: 'مقدمة أو خاتمة بودكاست · سعر ثابت، أقل من 30 ثانية',
    mod: 'شخصية في لعبة أو أنيميشن · +20%', modP: 'برومو أو تريلر · +25%',
    lic: 'ترخيص الاستخدام', licPct: 'من أجر التسجيل',
    excl: 'حصرية الفئة · 30% لكل سنة ترخيص', year: 'سنة', years: 'سنوات',
    rev: 'مراجعة إضافية · 20% من أجر الجلسة', round: 'جولة', rounds: 'جولات',
    dirS: 'جلسة توجيه مباشر', hr: 'ساعة', hrs: 'ساعات',
    priority: 'تسليم أولوية / نفس اليوم', source: 'الملف المصدري / الصوت الخام',
    proof: 'تدقيق النص وضبط التوقيت', formats: 'التسليم بصيغ متعددة',
    billed: 'محسوبة دقيقة كاملة',
    minNote: 'أي مدة أقل من دقيقة تُحسب دقيقة كاملة.',
    elearnNote: 'المحتوى اللي فوق 5 دقايق ليه سعر كمية بالاتفاق؛ الإجمالي محسوب بسعر الدقيقة المنشور.',
    docNote: 'السرد الطويل: المواعيد والنطاق بيتأكدوا عند الحجز.',
    broadcastNote: 'الاستخدام التلفزيوني والإذاعي محتاج ترخيص إذاعي إقليمي أو أعلى؛ الرقمي الأساسي بيغطي الرقمي بس.',
    adaptNote: 'تكييف أو تعريب النص يُسعَّر على حدة ومش داخل الإجمالي.',
    t1: '50% عند اعتماد النص النهائي، و50% عند التسليم.',
    t2: 'التسليم خلال 48 ساعة من اعتماد النص واستلام الدفعة المقدمة، من الأحد للخميس.',
    t3: 'مراجعة مجانية واحدة تغطي حتى 20% من النص؛ وأي جولة زيادة بـ20% من أجر الجلسة.',
    t4: 'حقوق النشر تفضل لـ Zak Studio لحد استلام الدفعة النهائية؛ والترخيص بيبدأ من تاريخ التسليم.',
    t5: 'استخدام الصوت المسلَّم في تدريب الذكاء الاصطناعي محظور تحت كل فئات التراخيص.',
    t6: 'الأسعار قابلة للتغيير؛ والحجز المؤكد بيتحاسب بسعر العرض وقت الاتفاق. الضرائب أو الـVAT قد تنطبق حسب ما يقتضيه القانون المصري.',
    subject: 'عرض سعر من Zak Studio', intro: 'ده عرض السعر من Zak Studio. رد على الإيميل ده للحجز أو لأي سؤال.',
    foot: 'zakvoice.com · @zak_voice · khaledzaki@zakvoice.com'
  }
};
const VOICE = { en: { egyptian: 'Egyptian Arabic', english: 'English', msa: 'MSA' }, ar: { egyptian: 'مصري', english: 'إنجليزي', msa: 'عربي فصيح' } };
const LICNAME = {
  en: { 0: 'Basic Digital', 25: 'Regional Broadcast', 50: 'Global Standard', 100: 'Global Perpetual', 150: 'In-Perpetuity Buyout' },
  ar: { 0: 'رقمي أساسي', 25: 'إذاعي إقليمي', 50: 'عالمي قياسي', 100: 'عالمي دائم', 150: 'شراء كامل دائم' }
};

const s = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
// Anything a visitor types can reach an email. Escape it for HTML, and strip what a header must not carry.
const escHtml = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const hdrSafe = v => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
const pad = n => (n < 10 ? '0' : '') + n;
function money(v, cur) {
  const n = Math.round(v * 100) / 100;
  const str = n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  return '\u2066' + (cur === 'egp' ? str + ' L.E.' : '$' + str) + '\u2069';
}
function cairoDate(lang) {
  const d = new Date();
  try {
    return d.toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
      { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' });
  } catch (e) {
    return d.toISOString().slice(0, 10);
  }
}
function priceQuote(d, cur, lang) {
  const U = lang === 'ar' ? { min: 'دقيقة', hr: 'ساعة' } : { min: 'min', hr: 'hr' };
  const p = PROJ[d.project];
  const out = { rows: [], total: 0, notes: [] };
  let rec = 0;
  if (p.kind === 'hour') {
    const h = Math.max(1, d.length);
    rec = p[cur] * h;
    out.rows.push({ key: 'audiobook', qty: h + ' ' + U.hr, rate: p[cur], amt: rec });
  } else if (p.kind === 'flat') {
    rec = p[cur];
    out.rows.push({ key: 'podcast', qty: '1', rate: p[cur], amt: rec });
  } else {
    const mins = Math.max(1, d.length);
    rec = RATE[d.voice][cur] * mins;
    out.rows.push({ key: 'rec', qty: mins + ' ' + U.min, rate: RATE[d.voice][cur], amt: rec, min: d.length < 1, voice: d.voice });
    if (d.length < 1) out.notes.push('minNote');
  }
  if (p.mult) out.rows.push({ key: d.project === 'promo' ? 'modP' : 'mod', qty: '+' + Math.round(p.mult * 100) + '%', amt: rec * p.mult });
  if (d.lic > 0) out.rows.push({ key: 'lic', qty: '+' + d.lic + '%', amt: rec * d.lic / 100, lic: d.lic });
  if (d.excl) out.rows.push({ key: 'excl', qty: '30% × ' + d.exyears, amt: rec * 0.30 * d.exyears, n: d.exyears });
  if (d.revision) out.rows.push({ key: 'rev', qty: '20% × ' + d.rounds, amt: rec * 0.20 * d.rounds, n: d.rounds });
  if (d.directed) out.rows.push({ key: 'dirS', qty: d.dirhours + ' ' + U.hr, rate: DIRECTED[cur], amt: DIRECTED[cur] * d.dirhours, n: d.dirhours });
  ['priority', 'source', 'proof', 'formats'].forEach(k => { if (d[k]) out.rows.push({ key: k, qty: '1', rate: FIXED[k][cur], amt: FIXED[k][cur] }); });
  out.rows.forEach(r => { out.total += r.amt; });
  if (p.note) out.notes.push(p.note === 'elearn' ? 'elearnNote' : 'docNote');
  if (d.project === 'commercial' && d.lic === 0) out.notes.push('broadcastNote');
  if (d.adapt) out.notes.push('adaptNote');
  return out;
}
function desc(r, t, lang, cur) {
  const yrs = n => n + ' ' + (n > 1 ? t.years : t.year);
  switch (r.key) {
    case 'rec': return t.rec + ' · ' + VOICE[lang][r.voice] + (r.min ? ' (' + t.billed + ')' : '');
    case 'audiobook': return t.audiobook;
    case 'podcast': return t.podcast;
    case 'mod': return t.mod;
    case 'modP': return t.modP;
    case 'lic': return t.lic + ' · ' + LICNAME[lang][r.lic] + ' (' + t.licPct + ')';
    case 'excl': return t.excl + ' · ' + yrs(r.n);
    case 'rev': return t.rev + ' · ' + r.n + ' ' + (r.n > 1 ? t.rounds : t.round);
    case 'dirS': return t.dirS + ' · ' + r.n + ' ' + (r.n > 1 ? t.hrs : t.hr);
    default: return t[r.key] || '';
  }
}
function buildEmail(d, q, qno, lang, cur) {
  const t = L[lang], date = cairoDate(lang);
  const esc = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const ink = '#141414', paper = '#e9e1cf', red = '#b3261e', blue = '#1f3f8a';
  const rowsHtml = q.rows.map(r =>
    '<tr><td style="padding:7px 6px;border-bottom:1px solid #cbbfa6;font-size:14px;color:' + ink + '">' + esc(desc(r, t, lang, cur)) +
    '</td><td style="padding:7px 6px;border-bottom:1px solid #cbbfa6;font-size:14px;text-align:end;white-space:nowrap;color:' + ink + '">' + esc(r.qty || '') +
    '</td><td style="padding:7px 6px;border-bottom:1px solid #cbbfa6;font-size:14px;text-align:end;white-space:nowrap;color:' + ink + '">' + (r.rate != null ? money(r.rate, cur) : '') +
    '</td><td style="padding:7px 6px;border-bottom:1px solid #cbbfa6;font-size:14px;text-align:end;white-space:nowrap;color:' + ink + '">' + money(r.amt, cur) + '</td></tr>'
  ).join('');
  const notesHtml = q.notes.length ? '<p style="margin:12px 0 0;font-size:12.5px;line-height:1.55;color:#4a4438">' + q.notes.map(k => esc(t[k])).join(' ') + '</p>' : '';
  const terms = [t.t1, t.t2, t.t3, t.t4, t.t5, t.t6].map(x => '<li style="margin-bottom:5px">' + esc(x) + '</li>').join('');
  const html =
    '<div dir="' + t.dir + '" style="background:' + paper + ';padding:22px;font-family:Georgia,\'Times New Roman\',serif;color:' + ink + '">' +
      '<div style="max-width:640px;margin:0 auto;background:#fff;border:2px solid ' + ink + ';padding:26px 24px">' +
        '<table role="presentation" width="100%" style="border-collapse:collapse;border-bottom:5px solid ' + ink + '"><tr>' +
          '<td style="padding-bottom:12px;vertical-align:bottom"><div style="font-size:20px;font-weight:700;letter-spacing:.04em;color:' + ink + '">ZAK STUDIO</div>' +
          '<div style="font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:' + blue + ';margin-top:3px">Pro Audio Services</div></td>' +
          '<td style="padding-bottom:12px;text-align:end;vertical-align:bottom"><div style="font-size:18px;font-weight:700;color:' + red + '">' + esc(t.doc) + '</div>' +
          '<div style="font-size:13px;color:' + ink + '">' + esc(t.no) + ' ' + qno + '</div>' +
          '<div style="font-size:13px;color:#5a5346">' + esc(date) + '</div></td>' +
        '</tr></table>' +
        (d.name ? '<p style="font-size:14px;margin:14px 0 0;color:' + ink + '">' + esc(t.for) + ': <b>' + esc(d.name) + '</b></p>' : '') +
        '<p style="font-size:14px;margin:12px 0 14px;color:#4a4438">' + esc(t.intro) + '</p>' +
        '<table role="presentation" width="100%" style="border-collapse:collapse"><thead><tr>' +
          '<th style="text-align:start;font-size:10px;letter-spacing:.12em;text-transform:uppercase;padding:0 6px 6px;border-bottom:2px solid ' + ink + ';color:' + ink + '">' + esc(t.desc) + '</th>' +
          '<th style="text-align:end;font-size:10px;letter-spacing:.12em;text-transform:uppercase;padding:0 6px 6px;border-bottom:2px solid ' + ink + ';color:' + ink + '">' + esc(t.qty) + '</th>' +
          '<th style="text-align:end;font-size:10px;letter-spacing:.12em;text-transform:uppercase;padding:0 6px 6px;border-bottom:2px solid ' + ink + ';color:' + ink + '">' + esc(t.rate) + '</th>' +
          '<th style="text-align:end;font-size:10px;letter-spacing:.12em;text-transform:uppercase;padding:0 6px 6px;border-bottom:2px solid ' + ink + ';color:' + ink + '">' + esc(t.amount) + '</th>' +
        '</tr></thead><tbody>' + rowsHtml + '</tbody></table>' +
        '<table role="presentation" width="100%" style="border-collapse:collapse;border-top:5px solid ' + ink + ';margin-top:14px"><tr>' +
          '<td style="padding-top:12px;font-size:14px;font-weight:700;color:' + ink + '">' + esc(t.total) + '</td>' +
          '<td style="padding-top:12px;text-align:end;font-size:22px;font-weight:700;color:' + red + '">' + money(q.total, cur) + '</td>' +
        '</tr></table>' + notesHtml +
        '<div style="border-top:1px solid ' + ink + ';margin-top:18px;padding-top:12px">' +
          '<div style="font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:' + blue + ';margin-bottom:8px">' + esc(t.terms) + '</div>' +
          '<ul style="margin:0;padding-inline-start:18px;font-size:12.5px;line-height:1.55;color:#3c372d">' + terms + '</ul>' +
        '</div>' +
        '<div style="border-top:1px solid ' + ink + ';margin-top:16px;padding-top:10px;font-size:11px;color:#5a5346">' + esc(t.foot) + ' · ' + qno + '</div>' +
      '</div>' +
    '</div>';
  const text = [
    'ZAK STUDIO', t.doc, t.no + ' ' + qno, date, d.name ? t.for + ': ' + d.name : '', '',
    ...q.rows.map(r => '- ' + desc(r, t, lang, cur) + ' | ' + (r.qty || '') + ' | ' + (r.rate != null ? money(r.rate, cur) : '') + ' | ' + money(r.amt, cur)),
    '', t.total + ': ' + money(q.total, cur), '',
    ...q.notes.map(k => t[k]), '', t.terms + ':', '- ' + t.t1, '- ' + t.t2, '- ' + t.t3, '- ' + t.t4, '- ' + t.t5, '- ' + t.t6, '', t.foot
  ].filter(Boolean).join('\n');
  return { html, text, subject: t.subject + ' ' + qno };
}
function out(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
}
export async function onRequestGet() { return out({ ok: false, error: 'post-only' }, 405); }
// One send, one result. Callers decide what a mixed result means.
async function sendMail(env, msg) {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify(Object.assign({ from: FROM, reply_to: REPLY_TO }, msg))
    });
    if (!res.ok) {
      // Log the outcome and a code only: provider text can carry the recipient's address.
      console.log('send failed: provider status ' + res.status);
      return { ok: false, id: '' };
    }
    let id = '';
    try { const j = await res.json(); id = (j && j.id) || ''; } catch (e) {}
    return { ok: true, id: id };
  } catch (e) {
    console.log('send failed: network error');
    return { ok: false, id: '' };
  }
}
export async function onRequestPost(context) {
  const { request, env } = context;
  let d;
  try { d = await request.json(); } catch (e) { return out({ ok: false, error: 'bad-request' }, 400); }

  // honeypot: a field no person and no autofill reaches. A caught post is told the truth.
  if (s(d.zx_q7, 40) || s(d.company, 40)) return out({ ok: false, error: 'blocked' }, 400);

  const lang = d.lang === 'ar' ? 'ar' : 'en';
  const email = s(d.email, 160);
  if (!/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(email)) return out({ ok: false, error: 'email' }, 400);
  if (!RATE[d.voice] || !PROJ[d.project]) return out({ ok: false, error: 'job' }, 400);
  // A job quoted individually has no price to send. It can still be sent to the studio as an
  // enquiry, which carries no price and no quotation number.
  const byQuote = PROJ[d.project].kind === 'byquote';
  const enquiry = byQuote && !!d.enquiry;
  if (byQuote && !enquiry) return out({ ok: false, error: 'by-quote' }, 400);

  const len = Number(d.length);
  if (!enquiry && (!isFinite(len) || len <= 0 || len > 600)) return out({ ok: false, error: 'length' }, 400);
  const lic = LIC_PCT.indexOf(Number(d.lic)) >= 0 ? Number(d.lic) : 0;
  const int = (v, max) => { const n = Math.round(Number(v)); return isFinite(n) && n >= 1 ? Math.min(n, max) : 1; };
  const job = {
    voice: d.voice, project: d.project, length: len, lic,
    priority: !!d.priority, source: !!d.source, proof: !!d.proof, formats: !!d.formats,
    directed: !!d.directed, dirhours: int(d.dirhours, 12), revision: !!d.revision, rounds: int(d.rounds, 10),
    excl: !!d.excl, exyears: int(d.exyears, 10), adapt: !!d.adapt, name: s(d.name, 80), email
  };

  // a public page must not become a mail relay: cap sends per address and per client
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const hourKey = 'qrate:' + ip + ':' + new Date().toISOString().slice(0, 13);
  if (env && env.ORDERS) {
    try {
      const seen = parseInt((await env.ORDERS.get(hourKey)) || '0', 10) || 0;
      if (seen >= LIMIT_PER_HOUR) return out({ ok: false, error: 'rate' }, 429);
      await env.ORDERS.put(hourKey, String(seen + 1), { expirationTtl: 3600 });
    } catch (e) { console.log('rate limit skipped'); }
  }

  if (enquiry) {
    const opts = [];
    if (job.priority) opts.push('priority / same-day');
    if (job.source) opts.push('source file');
    if (job.proof) opts.push('script proofreading');
    if (job.formats) opts.push('multiple formats');
    if (job.directed) opts.push('directed session (' + job.dirhours + 'h)');
    if (job.revision) opts.push('extra revisions (' + job.rounds + ')');
    if (job.excl) opts.push('exclusivity (' + job.exyears + 'y)');
    if (job.adapt) opts.push('script adaptation');
    const lines = [
      'Quote enquiry from the rates page.', '',
      'Name: ' + (hdrSafe(job.name) || '(not given)'),
      'Email: ' + hdrSafe(email),
      'Page language: ' + lang,
      'Voice: ' + job.voice,
      'Project: ' + job.project,
      'Length given: ' + (isFinite(len) && len > 0 ? len : '(not given)'),
      'Usage licence: ' + (lic ? lic + '%' : 'none'),
      'Options: ' + (opts.length ? opts.join(', ') : 'none'), '',
      'This job is quoted individually. No price was generated and no quotation was sent to the visitor.'
    ];
    const sent = await sendMail(env, {
      to: [TO_STUDIO],
      subject: 'Quote enquiry · ' + hdrSafe(job.name || 'no name') + ' · ' + hdrSafe(email),
      text: lines.join('\n')
    });
    if (!sent.ok) return out({ ok: false, error: 'send' }, 502);
    return out({ ok: true, enquiry: true });
  }

  const qno = /^ZS-\d{6}-[A-Z0-9]{4}$/.test(String(d.quote_no || '')) ? String(d.quote_no) : 'ZS-' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  const cur = d.cur === 'usd' ? 'usd' : 'egp';
  const q = priceQuote(job, cur, lang);
  const mail = buildEmail(job, q, qno, lang, cur);

  // The visitor's copy and the studio's copy are two sends, so each has its own result.
  const visitor = await sendMail(env, { to: [email], subject: mail.subject, html: mail.html, text: mail.text });
  const studio = await sendMail(env, {
    to: [TO_STUDIO], bcc: BCC_STUDIO,
    subject: 'Quote ' + qno + ' · ' + hdrSafe(job.name || 'no name') + ' · ' + hdrSafe(email),
    html: '<div style="font:13px system-ui,sans-serif;padding:0 0 10px;border-bottom:1px solid #ccc">Prepared for ' +
      escHtml(email) + ' · visitor copy: ' + (visitor.ok ? 'sent (provider accepted)' : 'not sent (our send failed)') + '</div>' + mail.html,
    text: mail.text + '\n\nVisitor email: ' + email + '\nVisitor copy: ' + (visitor.ok ? 'sent (provider accepted)' : 'not sent (our send failed)')
  });

  if (visitor.ok && studio.ok) {
    if (env && env.ORDERS) {
      try {
        await env.ORDERS.put('quote:' + qno, JSON.stringify({ quote_no: qno, email, name: job.name, project: job.project, voice: job.voice, length: len, lic, total: q.total, cur, at: new Date().toISOString(), resend_id: visitor.id }));
      } catch (e) { console.log('kv write failed'); }
    }
    return out({ ok: true, quote_no: qno });
  }
  if (!visitor.ok && studio.ok) return out({ ok: false, error: 'visitor', quote_no: qno }, 502);
  if (visitor.ok && !studio.ok) return out({ ok: false, error: 'studio', quote_no: qno }, 502);
  return out({ ok: false, error: 'send' }, 502);
}
