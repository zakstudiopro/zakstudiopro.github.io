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
  '/zakstudiocard': '/rates/'
};

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const to = RETIRED[path];
  if (to) {
    return Response.redirect(new URL(to, url).toString(), 301);
  }
  return context.next();
}
