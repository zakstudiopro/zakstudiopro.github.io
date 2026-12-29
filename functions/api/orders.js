// Read-only view of recorded orders, for checking bounces without opening the Cloudflare dashboard.
// Disabled unless the Pages secret ORDERS_TOKEN exists; call it as /api/orders?token=<token>.
function out(obj, status) {
  return new Response(JSON.stringify(obj, null, 2), {
    status: status || 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.ORDERS_TOKEN) return out({ ok: false, error: 'not-configured' }, 403);
  const url = new URL(request.url);
  const token = url.searchParams.get('token') || '';
  if (token !== env.ORDERS_TOKEN) return out({ ok: false, error: 'token' }, 403);
  if (!env.ORDERS) return out({ ok: false, error: 'no-store' }, 503);

  const wantStatus = url.searchParams.get('status') || '';
  const kind = url.searchParams.get('kind') || '';
  const prefix = kind === 'brief' ? 'brief:' : (kind === 'reject' ? 'reject:' : (wantStatus === 'bounced' ? 'bounce:' : 'order:'));
  const list = await env.ORDERS.list({ prefix: prefix, limit: 200 });
  const rows = [];
  for (const k of list.keys) {
    const v = await env.ORDERS.get(k.name);
    if (!v) continue;
    try { rows.push(JSON.parse(v)); } catch (e) {}
  }
  rows.sort(function (a, b) { return String(b.at || b.status_at || '').localeCompare(String(a.at || a.status_at || '')); });
  return out({ ok: true, kind: kind || 'order', count: rows.length, truncated: !list.list_complete, orders: rows });
}
