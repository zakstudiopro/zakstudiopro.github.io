// The processing guide (/guide/ and /guide/processing/) was removed from the site on
// 12 December 2026, commit 1eeddf1. Cloudflare's edge still answers those exact URLs with a
// stale copy of the deleted files, so this redirects before any asset lookup.
// 26 December 2026: they now 301 to the chain guide that replaced them, so whatever they
// still rank for passes to a live page instead of dying on a 410.
// The guide PDFs that still ship (ZakVOChain-Guide-*, ZakVocalChain-Guide-*,
// ZakStudio-Plugins-Guide) are not affected: anything else under /guide/ falls through.
export async function onRequest(context) {
  const path = new URL(context.request.url).pathname.replace(/\/+$/, '');
  const removed = path === '/guide' || path === '/guide/processing' || path.startsWith('/guide/processing/');
  if (!removed) return context.next();
  return new Response(null, {
    status: 301,
    headers: {
      location: 'https://zakvoice.com/voice-over-chain-guide/',
      'cache-control': 'no-store',
    },
  });
}
