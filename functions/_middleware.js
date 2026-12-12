// Cloudflare Pages does not apply the /about/ rule in _redirects (measured: the page
// 404s once about/index.html is gone). This makes the redirect real.
export async function onRequest(context) {
  const url = new URL(context.request.url);
  const path = url.pathname.replace(/\/+$/, '');
  if (path === '/about') {
    return Response.redirect(new URL('/khaled-zaki/', url).toString(), 301);
  }
  return context.next();
}
