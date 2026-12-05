/* GA4 click tracking. No personal data is sent: only event name, page and button type. */
(function () {
  var V = '1.5.0', PRICE = 23.5;
  function send(name, p) {
    if (typeof gtag !== 'function') return;
    p = p || {}; p.page = location.pathname; p.transport_type = 'beacon';
    gtag('event', name, p);
  }
  function where(a) {
    if (a.closest('.sticky-book')) return 'sticky';
    if (a.closest('header,.mast')) return 'header';
    if (a.closest('footer,.foot')) return 'footer';
    return 'content';
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) {
      if (e.target.closest && e.target.closest('#zvc-buy summary')) send('buy_options_open', { plugin_version: V, value: PRICE, currency: 'USD' });
      return;
    }
    var h = a.getAttribute('href') || '', loc = where(a);
    if (h.indexOf('payhip.com/b/Dm1uZ') > -1) send('trial_download', { method: 'payhip', plugin_version: V, link_location: loc });
    else if (h.indexOf('zak-vo-chain-free-30-day-trial') > -1) send('trial_download', { method: 'itch', plugin_version: V, link_location: loc });
    else if (h.indexOf('payhip.com/b/uYP37') > -1) send('buy_click', { merchant: 'payhip', plugin_version: V, value: PRICE, currency: 'USD', link_location: loc });
    else if (/^(\.\.\/|\/)buy\/?$/.test(h) || h.indexOf('zakvoice.com/buy') > -1) send('buy_click', { merchant: 'direct_form', plugin_version: V, value: PRICE, currency: 'USD', link_location: loc });
    else if (/#book$/.test(h)) send('book_click', { link_location: loc });
    else if (h.indexOf('api.whatsapp.com') > -1) send('whatsapp_click', { link_location: loc });
    else if (/\.apk(\?|$)/.test(h)) send('app_download', { app: h.split('/').pop().replace(/\.apk.*$/, '') });
    else if (a.classList.contains('dlbtn') || /rate-card.*\.pdf/.test(h)) send('rate_card_download', {});
    else if (/ZSVOPG\/.*\.pdf/.test(h)) send('guide_download', { file: h.split('/').pop() });
  }, true);
  function watch(id, test, fn) {
    var el = document.getElementById(id); if (!el || !window.MutationObserver) return;
    new MutationObserver(function () { if (!el.hidden && test(el)) { fn(); } }).observe(el, { childList: true, attributes: true, characterData: true, subtree: true });
  }
  var lastBuy = '', lastBook = '';
  watch('buy-status', function (el) { var t = el.textContent; if (/^Order ZVC/.test(t) && t !== lastBuy) { lastBuy = t; return true; } }, function () { send('order_submit', { plugin_version: V, value: PRICE, currency: 'USD' }); });
  watch('book-status', function (el) { var t = el.textContent; if (el.classList.contains('ok') && t !== lastBook) { lastBook = t; return true; } }, function () { send('booking_submit', {}); });
})();
