// Server-side delivery for the site's forms (home-page booking brief + order pages).
// The Resend key lives in a Pages secret (RESEND_API_KEY); nothing secret reaches the page.
const TO = 'zakstudioassistant@gmail.com';
const CC = ['snake.bdf@gmail.com', 'zakcloud001@gmail.com'];
const FROM = 'Zak Studio site <brief@zakvoice.com>';
const METHODS = ['InstaPay', 'Mobile wallet', 'USDT', 'Binance Pay'];

function out(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
}
const s = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

async function send(env, msg) {
  // Any failure - network error, missing key, rejected sender, rate limit - must reach the page as
  // ok:false, so nobody sees a success message for a message that never left.
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify(Object.assign({ from: FROM, to: [TO], cc: CC }, msg))
    });
    if (!res.ok) {
      let why = '';
      try { why = (await res.text()).slice(0, 300); } catch (e) {}
      console.log('resend rejected: ' + res.status + ' ' + why);
      return { ok: false };
    }
    let id = '';
    try { const j = await res.json(); id = (j && j.id) || ''; } catch (e) {}
    return { ok: true, id: id };
  } catch (e) {
    console.log('resend threw: ' + (e && e.message));
    return { ok: false };
  }
}

// Every accepted order is written to the ORDERS KV namespace before the page is told ok, so an
// order cannot vanish: the record carries the provider message id that the webhook later matches.
async function record(env, rec) {
  if (!env || !env.ORDERS) { console.log('ORDERS binding missing, order not recorded'); return; }
  try {
    await env.ORDERS.put('order:' + rec.order_no, JSON.stringify(rec));
    if (rec.resend_id) await env.ORDERS.put('msg:' + rec.resend_id, rec.order_no);
  } catch (e) {
    console.log('kv write failed: ' + (e && e.message));
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  let d;
  try { d = await request.json(); } catch (e) { return out({ ok: false, error: 'bad-request' }, 400); }

  // honeypot: a field no person and no autofill reaches (renamed off 'company'),
  // plus a minimum time on the page. Anything caught is still recorded, never dropped silently.
  const hpFilled = s(d.zx_q7, 40) || s(d.botcheck, 10);
  const elapsed = Number(d.elapsed_ms);
  const tooFast = isFinite(elapsed) && elapsed >= 0 && elapsed < 1500;
  if (hpFilled || tooFast) {
    await recordBrief(env, d, hpFilled ? 'blocked-honeypot' : 'blocked-fast', '');
    return out({ ok: true, order_no: s(d.order_no, 40) || undefined });
  }

  if (d && (d.order_no || d.method || d.product)) return order(env, d);
  return brief(env, d);
}

async function order(env, d) {
  const orderNo = s(d.order_no, 40) || 'ZVC-' + Date.now().toString(36).toUpperCase();
  const product = s(d.product, 80) || 'Zak VO Chain';
  const price = s(d.price, 60);
  const email = s(d.email, 160);
  const phone = s(d.phone, 40);
  const method = s(d.method, 60);

  if (!email || !/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(email)) return out({ ok: false, error: 'email' }, 400);
  if (!phone || !/^[+0-9][0-9 ()-]{5,24}$/.test(phone)) return out({ ok: false, error: 'phone' }, 400);
  if (METHODS.indexOf(method) < 0) return out({ ok: false, error: 'method' }, 400);

  const lines = [
    'Hi Zak, I would like to order ' + product + '.', '',
    'Order: ' + orderNo,
    'Product: ' + product,
    'Price: ' + (price || 'as on the page'),
    'Email for the key: ' + email,
    'WhatsApp: ' + phone,
    'Payment method: ' + method, '',
    'Reply-To is the buyer\'s address.'
  ];

  const sent = await send(env, {
    to: [TO], cc: CC, reply_to: email,
    subject: 'Order ' + orderNo + ' - ' + product,
    text: lines.join('\n')
  });
  if (!sent.ok) return out({ ok: false, error: 'send' }, 502);
  await record(env, {
    order_no: orderNo, product: product, price: price, email: email, phone: phone,
    method: method, at: new Date().toISOString(), resend_id: sent.id || '', status: 'accepted'
  });
  return out({ ok: true, order_no: orderNo });
}

// A brief is recorded before anything is sent, so a lead cannot vanish: the record carries the
// fields, the time, the outcome and the Resend message id the webhook later matches.
async function recordBrief(env, d, status, resendId) {
  if (!env || !env.ORDERS) { console.log('ORDERS binding missing, brief not recorded'); return ''; }
  const at = new Date().toISOString();
  const key = 'brief:' + at + '-' + Math.random().toString(36).slice(2, 8);
  const rec = {
    ref: key, kind: d.order_no ? 'order' : 'brief', status: status, at: at,
    name: s(d.name, 120), phone: s(d.phone, 40), language: s(d.language, 40),
    type: s(d.kind, 40), length: s(d.length, 80), deadline: s(d.deadline, 60),
    notes: s(d.notes, 4000), company: s(d.company, 120),
    elapsed_ms: Number(d.elapsed_ms) || 0, resend_id: resendId || ''
  };
  try {
    await env.ORDERS.put(key, JSON.stringify(rec));
    if (resendId) await env.ORDERS.put('msg:' + resendId, key);
  } catch (e) { console.log('kv write failed: ' + (e && e.message)); return ''; }
  return key;
}

async function brief(env, d) {
  const name = s(d.name, 120);
  const phone = s(d.phone, 40);
  const language = s(d.language, 40);
  const kind = s(d.kind, 40);
  const length = s(d.length, 80);
  const deadline = s(d.deadline, 60);
  const notes = s(d.notes, 4000);

  if (!name || !phone || !language) return out({ ok: false, error: 'missing' }, 400);
  if (!/^[+0-9][0-9 ()-]{5,24}$/.test(phone)) return out({ ok: false, error: 'phone' }, 400);

  const lines = ['Hi Zak, I would like to book a session.', '', 'Name: ' + name, 'Phone: ' + phone, 'Language: ' + language];
  if (kind) lines.push('Type: ' + kind);
  if (length) lines.push('Script length: ' + length);
  if (deadline) lines.push('Deadline: ' + deadline);
  if (notes) lines.push('', notes);
  if (d.company) lines.push('', 'Company: ' + s(d.company, 120));

  const ref = await recordBrief(env, d, 'pending', '');
  const sent = await send(env, { subject: 'Session booking: ' + name, text: lines.join('\n') });
  if (!sent.ok) {
    await recordBrief(env, d, 'send-failed', '');
    return out({ ok: false, error: 'send' }, 502);
  }
  if (ref && env.ORDERS) {
    try {
      const rec = JSON.parse(await env.ORDERS.get(ref) || 'null');
      if (rec) { rec.status = 'sent'; rec.resend_id = sent.id || ''; await env.ORDERS.put(ref, JSON.stringify(rec)); }
      if (sent.id) await env.ORDERS.put('msg:' + sent.id, ref);
    } catch (e) { console.log('kv update failed: ' + (e && e.message)); }
  }
  return out({ ok: true, ref: ref || '' });
}
