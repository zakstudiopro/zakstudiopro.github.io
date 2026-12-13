// The processing guide (/guide/ and /guide/processing/) was removed from the site on
// 12 December 2026, commit 1eeddf1. Cloudflare's edge still answers those exact URLs with a
// stale copy of the deleted files, so this returns 410 Gone before any asset lookup.
// The guide PDFs that still ship (ZakVOChain-Guide-*, ZakVocalChain-Guide-*,
// ZakStudio-Plugins-Guide) are not affected: anything else under /guide/ falls through.
export async function onRequest(context) {
  const path = new URL(context.request.url).pathname.replace(/\/+$/, '');
  const removed = path === '/guide' || path === '/guide/processing' || path.startsWith('/guide/processing/');
  if (!removed) return context.next();
  return new Response('410 Gone — this page has been removed.\n', {
    status: 410,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex',
    },
  });
}
