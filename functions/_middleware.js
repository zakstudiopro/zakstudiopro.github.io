// Cloudflare Pages does not apply the /about/ rule in _redirects (measured: the page
// 404s once about/index.html is gone). This makes the redirect real.
// Same finding for the retired IVR pages, so they are redirected here too. IVR is no
// longer a service Zak Studio offers (Khaled, 22 Dec 2026); the pages are deleted.
// Same again for /zakstudiocard/, the old rate-card address: it is not a page on this
// site, the interactive rate card lives at /rates/.
const RETIRED = {
  '/about': '/khaled-zaki/',
  '/ivr-voice-over': '/english-commercial-voice-over/',
  '/arabic-ivr-voice-over': '/arabic-voice-over/',
  '/zakstudiocard': '/rates/',
  // Two buy addresses that never had a page of their own. Nothing on the site links to
  // them; old links and bookmarks land on the nearest live page instead of a 404.
  '/buy/zak-vo-chain': '/buy/',
  '/buy/zak-live-voice': '/products/zak-live-voice/'
};

// www.zakvoice.com is an alias of the apex on this Pages project. Khaled asked for it
// to forward (D4, 24 Dec 2026): one 301 hop, path and query kept, apex untouched.
const HOST = 'zakvoice.com';

export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.hostname !== HOST && url.hostname.endsWith('.' + HOST)) {
    const to = new URL(url.toString());
    to.hostname = HOST;
    return Response.redirect(to.toString(), 301);
  }
  const path = url.pathname.replace(/\/+$/, '');
  const to = RETIRED[path];
  if (to) {
    return Response.redirect(new URL(to, url).toString(), 301);
  }
  const res = await context.next();
  // API endpoints are not pages. _headers cannot reach them because a Pages Function's own
  // response bypasses the static header rules, so the tag is set here instead. GET on these
  // paths answers 4xx by design, and Google was reporting them as pages in the Pages report.
  if (path === '/api' || path.startsWith('/api/')) {
    const tagged = new Response(res.body, res);
    tagged.headers.set('X-Robots-Tag', 'noindex');
    return tagged;
  }
  return res;
}
