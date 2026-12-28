// Resend delivery webhook. Resend signs every call with Svix; the signing secret lives in the
// Pages secret RESEND_WEBHOOK_SECRET and is never in the repo.
// On bounced / complained the order record in KV is marked and an alert email goes to Zak.
const TO = 'zakstudioassistant@gmail.com';
const CC = ['snake.bdf@gmail.com', 'zakcloud001@gmail.com'];
const FROM = 'Zak Studio site <brief@zakvoice.com>';

function out(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
}

function b64bytes(b64) {
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

// Svix signature: signed content is "<id>.<timestamp>.<raw body>", HMAC-SHA256, base64.
async function validSignature(secret, headers, raw) {
  const id = headers.get('svix-id');
  const ts = headers.get('svix-timestamp');
  const sig = headers.get('svix-signature');
  if (!id || !ts || !sig) return false;
  const age = Math.abs(Date.now() / 1000 - Number(ts));
  if (!isFinite(age) || age > 300) return false;
  const keyBytes = b64bytes(String(secret).replace(/^whsec_/, ''));
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(id + '.' + ts + '.' + raw)));
  let expected = '';
  for (let i = 0; i < mac.length; i++) expected += String.fromCharCode(mac[i]);
  expected = btoa(expected);
  return sig.split(' ').some(function (part) {
    const bits = part.split(',');
    return bits[0] === 'v1' && bits[1] === expected;
  });
}

async function alert(env, rec, type) {
  if (!env.RESEND_API_KEY) return;
  if (rec.kind === 'brief') {
    const bl = [
      type === 'email.complained' ? 'The studio mailbox marked a booking brief as spam.' : 'A booking brief email bounced, so it did not reach the inbox.',
      '',
      'Ref: ' + (rec.ref || ''),
      'Name: ' + (rec.name || ''),
      'Phone: ' + (rec.phone || ''),
      'Language: ' + (rec.language || ''),
      'Type: ' + (rec.type || ''),
      'Deadline: ' + (rec.deadline || ''),
      'Company: ' + (rec.company || ''),
      'Notes: ' + (rec.notes || ''),
      'Received: ' + (rec.at || ''),
      'Resend message id: ' + (rec.resend_id || ''),
      '',
      'The brief is stored under that ref, so nothing is lost: call Zak back on the number above.'
    ];
    try {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ from: FROM, to: [TO], cc: CC, subject: 'BOUNCE: booking brief ' + (rec.ref || '') + ' did not reach the inbox', text: bl.join('\n') })
      });
    } catch (e) { console.log('brief alert send failed: ' + (e && e.message)); }
    return;
  }
  const lines = [
    type === 'email.complained' ? 'A buyer marked this order email as spam.' : 'This order email bounced, so it did not reach the inbox.',
    '',
    'Order: ' + rec.order_no,
    'Product: ' + (rec.product || ''),
    'Price: ' + (rec.price || ''),
    'Email for the key: ' + (rec.email || ''),
    'WhatsApp: ' + (rec.phone || ''),
    'Payment method: ' + (rec.method || ''),
    'Order placed: ' + (rec.at || ''),
    'Resend message id: ' + (rec.resend_id || ''),
    '',
    'Nothing has been sent to the buyer; the buyer\'s WhatsApp number is above.'
  ];
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: FROM, to: [TO], cc: CC,
        subject: 'BOUNCE: order ' + rec.order_no + ' did not reach the inbox',
        text: lines.join('\n')
      })
    });
  } catch (e) {
    console.log('alert send failed: ' + (e && e.message));
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const raw = await request.text();
  if (!env.RESEND_WEBHOOK_SECRET) {
    console.log('RESEND_WEBHOOK_SECRET missing, event rejected');
    return out({ ok: false, error: 'not-configured' }, 503);
  }
  let good = false;
  try { good = await validSignature(env.RESEND_WEBHOOK_SECRET, request.headers, raw); } catch (e) { good = false; }
  if (!good) return out({ ok: false, error: 'signature' }, 401);

  let ev;
  try { ev = JSON.parse(raw); } catch (e) { return out({ ok: false, error: 'bad-request' }, 400); }
  const type = (ev && ev.type) || '';
  const emailId = (ev && ev.data && ev.data.email_id) || '';
  if (!emailId) return out({ ok: true, note: 'no-email-id' });
  if (!env.ORDERS) { console.log('ORDERS binding missing, event dropped'); return out({ ok: true, note: 'no-store' }); }

  let mapped = '';
  try { mapped = await env.ORDERS.get('msg:' + emailId) || ''; } catch (e) {}
  if (!mapped) return out({ ok: true, note: 'not-recorded' });

  // msg:<id> now holds the record key; older rows hold a bare order number.
  const key = mapped.indexOf('brief:') === 0 || mapped.indexOf('order:') === 0 ? mapped : 'order:' + mapped;
  const isBrief = key.indexOf('brief:') === 0;

  let rec = null;
  try { rec = JSON.parse(await env.ORDERS.get(key) || 'null'); } catch (e) {}
  if (!rec) return out({ ok: true, note: 'record-missing' });

  const map = { 'email.sent': 'sent', 'email.delivered': 'delivered', 'email.delivery_delayed': 'delayed', 'email.bounced': 'bounced', 'email.complained': 'complained' };
  const status = map[type];
  if (!status) return out({ ok: true, note: 'ignored', type: type });

  rec.status = status;
  rec.status_at = new Date().toISOString();
  rec.last_event = type;
  try {
    await env.ORDERS.put(key, JSON.stringify(rec));
    if (status === 'bounced' || status === 'complained') {
      await env.ORDERS.put('bounce:' + (isBrief ? rec.ref : rec.order_no), JSON.stringify({
        kind: isBrief ? 'brief' : 'order', ref: isBrief ? rec.ref : rec.order_no,
        order_no: rec.order_no || '', status: status, at: rec.status_at,
        email: rec.email || '', phone: rec.phone || '', name: rec.name || '',
        product: rec.product || '', resend_id: rec.resend_id || ''
      }));
      await alert(env, rec, type);
    }
  } catch (e) {
    console.log('kv update failed: ' + (e && e.message));
    return out({ ok: false, error: 'store' }, 500);
  }
  return out({ ok: true, kind: isBrief ? 'brief' : 'order', ref: isBrief ? rec.ref : rec.order_no, status: status });
}
