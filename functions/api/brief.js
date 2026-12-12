// Server-side delivery for the home-page booking brief.
// The Resend key lives in a Pages secret (RESEND_API_KEY); nothing secret reaches the page.
const TO = 'zakstudioassistant@gmail.com';
const CC = 'snake.bdf@gmail.com';
const FROM = 'Zak Studio site <brief@zakvoice.com>';

function out(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
}
const s = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

export async function onRequestPost(context) {
  const { request, env } = context;
  let d;
  try { d = await request.json(); } catch (e) { return out({ ok: false, error: 'bad-request' }, 400); }

  const name = s(d.name, 120);
  const phone = s(d.phone, 40);
  const language = s(d.language, 40);
  const kind = s(d.kind, 40);
  const length = s(d.length, 80);
  const deadline = s(d.deadline, 60);
  const notes = s(d.notes, 4000);

  if (!name || !phone || !language) return out({ ok: false, error: 'missing' }, 400);
  if (!/^[+0-9][0-9 ()-]{5,24}$/.test(phone)) return out({ ok: false, error: 'phone' }, 400);
  if (s(d.company, 40)) return out({ ok: true }); // honeypot: accept and drop

  const lines = ['Hi Zak, I would like to book a session.', '', 'Name: ' + name, 'Phone: ' + phone, 'Language: ' + language];
  if (kind) lines.push('Type: ' + kind);
  if (length) lines.push('Script length: ' + length);
  if (deadline) lines.push('Deadline: ' + deadline);
  if (notes) lines.push('', notes);

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: FROM, to: [TO], cc: [CC],
      subject: 'Session booking: ' + name,
      text: lines.join('\n')
    })
  });
  if (!res.ok) return out({ ok: false, error: 'send' }, 502);
  return out({ ok: true });
}
