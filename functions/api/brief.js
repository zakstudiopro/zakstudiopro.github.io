// Server-side delivery for the site's forms (home-page booking brief + order pages).
// The Resend key lives in a Pages secret (RESEND_API_KEY); nothing secret reaches the page.
const TO = 'zakstudioassistant@gmail.com';
const CC = ['snake.bdf@gmail.com', 'zakcloud001@gmail.com'];
const FROM = 'Zak Studio site <brief@zakvoice.com>';
const METHODS = ['InstaPay', 'Mobile wallet', 'USDT', 'Binance Pay'];
const MAX_BODY = 100000;   // a form body is a few KB; anything bigger is not one of ours
const RAW_KEEP = 400;      // characters of an unreadable body kept for the alert
const PROBE_HEADER = 'x-zs-probe'; // a request carrying this header is the uptime probe; see badRequest()

function out(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
}
const s = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
// Anything taken off the request goes into an email, so keep it to one printable line.
const oneLine = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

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
      return { ok: false, status: res.status };
    }
    let id = '';
    try { const j = await res.json(); id = (j && j.id) || ''; } catch (e) {}
    return { ok: true, id: id };
  } catch (e) {
    console.log('resend threw: ' + (e && e.message));
    return { ok: false, status: 0 };
  }
}

// Owner alert for an attempt that did not become an order email. Each caller passes exactly what it
// knows: a rejected order or brief carries the fields the visitor typed, an unreadable body carries
// only what the request itself shows. Throttled per reason so a burst of junk submissions cannot
// flood the inbox; the attempt itself is recorded in the store before this is called.
async function alert(env, reason, subject, lines) {
  const bucket = 'alert:' + reason + ':' + Math.floor(Date.now() / 900000);
  try {
    if (env && env.ORDERS) {
      const seen = await env.ORDERS.get(bucket);
      if (seen) return;
      await env.ORDERS.put(bucket, '1', { expirationTtl: 3600 });
    }
  } catch (e) { console.log('alert bucket failed: ' + (e && e.message)); }
  const body = ['A form submission on zakvoice.com did not go through.', '', 'Reason: ' + reason]
    .concat(lines)
    .concat(['', 'Time: ' + new Date().toISOString()]);
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [TO], cc: CC, subject: subject, text: body.join('\n') })
    });
    if (!res.ok) console.log('alert rejected: ' + res.status);
  } catch (e) { console.log('alert threw: ' + (e && e.message)); }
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

// A rejected order is stored and the owner is told, so a failed attempt never dies silently.
// Kept under reject: (30 days) so junk attempts never crowd the real orders in /api/orders.
async function rejectOrder(env, o, code, reason) {
  if (env && env.ORDERS) {
    try {
      await env.ORDERS.put('reject:' + o.orderNo, JSON.stringify({
        order_no: o.orderNo, product: o.product, method: o.method,
        email: o.email, phone: o.phone,
        at: new Date().toISOString(), status: 'rejected', reason: code
      }), { expirationTtl: 2592000 });
    } catch (e) { console.log('kv reject write failed: ' + (e && e.message)); }
  }
  await alert(env, 'rejected-' + code, 'ALERT: order attempt rejected - ' + reason, [
    'Form: order page',
    'Product: ' + o.product,
    'Order number: ' + o.orderNo,
    'Payment method: ' + (o.method || '(none)'),
    'Buyer email: ' + (o.email || '(none given)'),
    'Buyer WhatsApp: ' + (o.phone || '(none given)'),
    'Rejected before any email was sent: ' + reason
  ]);
  return out({ ok: false, error: code }, 400);
}

// A body we could not turn into fields. Nothing was written as an order or a brief, so the alert
// carries the request itself: without that the email says nothing anyone can act on.
async function badRequest(env, request, raw, ct) {
  const path = new URL(request.url).pathname;
  const ua = oneLine(request.headers.get('user-agent'), 200);
  const referer = oneLine(request.headers.get('referer'), 200);
  const ray = oneLine(request.headers.get('cf-ray'), 60);
  const country = oneLine(request.headers.get('cf-ipcountry'), 8);
  const len = oneLine(request.headers.get('content-length'), 20) || String(raw ? raw.length : 0);
  const sample = oneLine(raw, RAW_KEEP);
  const at = new Date().toISOString();

  // The uptime heartbeat is the site's own traffic: it proves the endpoint answers, and once it says
  // so with this header it stops putting an ALERT in the inbox every morning. Everything else is
  // reported, including a probe that has not been changed yet.
  if (oneLine(request.headers.get(PROBE_HEADER), 10) === '1') {
    console.log('probe suppressed: bad-request, ' + len + ' bytes');
    return out({ ok: false, error: 'bad-request' }, 400);
  }

  // Recorded before the alert, so an attempt the email throttles away is still in the store.
  if (env && env.ORDERS) {
    try {
      await env.ORDERS.put('badreq:' + at + '-' + Math.random().toString(36).slice(2, 8), JSON.stringify({
        at: at, path: path, method: request.method, content_type: ct, content_length: len,
        user_agent: ua, referer: referer, cf_ray: ray, country: country, raw: sample
      }), { expirationTtl: 2592000 });
    } catch (e) { console.log('badreq kv write failed: ' + (e && e.message)); }
  }

  await alert(env, 'bad-request', 'ALERT: a form submission could not be read', [
    'Form: ' + path + ' - the body could not be read as JSON or as a form, so no field was recovered',
    'Content type: ' + (ct || '(none sent)'),
    'Content length: ' + len + ' bytes',
    'User agent: ' + (ua || '(none sent)'),
    'Referer: ' + (referer || '(none sent)'),
    'Request id: ' + (ray || '(none)') + (country ? ', country ' + country : ''),
    'Raw body, first ' + RAW_KEEP + ' characters: ' + (sample || '(empty body)'),
    'Nothing reached the order store as an order or a brief, and there are no contact details to give.'
  ]);
  return out({ ok: false, error: 'bad-request' }, 400);
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const ct = (request.headers.get('content-type') || '').toLowerCase();
  let raw = '';
  try { raw = await request.text(); } catch (e) { raw = ''; }
  if (raw.length > MAX_BODY) raw = raw.slice(0, MAX_BODY);
  const trimmed = raw.trim();

  let d = null;
  if (trimmed) {
    try { d = JSON.parse(trimmed); } catch (e) { d = null; }
    // A browser that posts the form natively, with no JavaScript to send JSON, sends the same
    // fields urlencoded. That is a real submission, so read it rather than call it unreadable.
    if (!d && (ct.indexOf('application/x-www-form-urlencoded') >= 0 || /^[^=&\s]+=[^&]*(&|$)/.test(trimmed))) {
      try {
        const p = new URLSearchParams(trimmed);
        const o = {};
        let n = 0;
        p.forEach(function (v, k) { if (!(k in o)) { o[k] = v; n++; } });
        if (n) d = o;
      } catch (e) { d = null; }
    }
  }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return badRequest(env, request, raw, ct);

  // honeypot: a field no person and no autofill reaches (renamed off 'company'),
  // plus a minimum time on the page. Anything caught is still recorded, never dropped silently.
  // No email for these: they are bots, and alerting on each one would flood the inbox.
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
  const o = { orderNo: orderNo, product: product, price: price, method: method, email: email, phone: phone };

  if (!email || !/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(email)) return rejectOrder(env, o, 'email', 'buyer email missing or not valid');
  if (!phone || !/^[+0-9][0-9 ()-]{5,24}$/.test(phone)) return rejectOrder(env, o, 'phone', 'WhatsApp number missing or not valid');
  if (METHODS.indexOf(method) < 0) return rejectOrder(env, o, 'method', 'payment method not one we accept');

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

  // Recorded before sending, so an order that never leaves still leaves a trace.
  await record(env, {
    order_no: orderNo, product: product, price: price, email: email, phone: phone,
    method: method, at: new Date().toISOString(), resend_id: '', status: 'pending'
  });

  const sent = await send(env, {
    to: [TO], cc: CC, reply_to: email,
    subject: 'Order ' + orderNo + ' - ' + product,
    text: lines.join('\n')
  });
  if (!sent.ok) {
    await record(env, {
      order_no: orderNo, product: product, price: price, email: email, phone: phone,
      method: method, at: new Date().toISOString(), resend_id: '', status: 'send-failed'
    });
    await alert(env, 'order-send-failed', 'ALERT: order ' + orderNo + ' did not reach the inbox', [
      'Form: order page',
      'Product: ' + product,
      'Order number: ' + orderNo,
      'Payment method: ' + method,
      'Buyer email: ' + (email || '(none given)'),
      'Buyer WhatsApp: ' + (phone || '(none given)'),
      'The order email could not be sent (Resend status ' + (sent.status || 'network error') + ').',
      'The buyer saw the failure message on the page, not a confirmation.'
    ]);
    return out({ ok: false, error: 'send' }, 502);
  }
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

  if (!name || !phone || !language) {
    await recordBrief(env, d, 'rejected-missing', '');
    await alert(env, 'brief-rejected', 'ALERT: booking brief rejected - missing fields', [
      'Form: booking brief',
      'Name: ' + (name || '(none given)'),
      'Phone: ' + (phone || '(none given)'),
      'Rejected before any email was sent: name, phone or language missing'
    ]);
    return out({ ok: false, error: 'missing' }, 400);
  }
  if (!/^[+0-9][0-9 ()-]{5,24}$/.test(phone)) {
    await recordBrief(env, d, 'rejected-phone', '');
    await alert(env, 'brief-rejected-phone', 'ALERT: booking brief rejected - phone not valid', [
      'Form: booking brief',
      'Name: ' + (name || '(none given)'),
      'Phone: ' + (phone || '(none given)'),
      'Rejected before any email was sent: phone number not valid'
    ]);
    return out({ ok: false, error: 'phone' }, 400);
  }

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
    await alert(env, 'brief-send-failed', 'ALERT: a booking brief did not reach the inbox', [
      'Form: booking brief',
      'Name: ' + name,
      'Phone: ' + phone,
      'The brief email could not be sent (Resend status ' + (sent.status || 'network error') + ').',
      'The visitor saw the failure message on the page, not a confirmation.'
    ]);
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
