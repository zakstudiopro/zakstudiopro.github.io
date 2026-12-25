/* GA4 click tracking. No personal data is sent: only the event name, the page, the
   product, its price and version, and where on the page the click happened. Order
   numbers, emails and phone numbers never leave the page. */
(function () {
  var PRODUCTS = {
    'Zak VO Chain':    { version: '1.5.0', price: 23.5 },
    'Zak Vocal Chain': { version: '1.0.4', price: 23.5 },
    'Zak Reverb':      { version: '1.0.0', price: 23.5 },
    'Zak Live Voice':  { version: '1.0.4', price: 9 }
  };
  /* Payhip codes: buy links and trial links, each with the product it belongs to. */
  var PAYHIP = {
    uYP37: { product: 'Zak VO Chain',    event: 'buy_click' },
    '4UE2X': { product: 'Zak Vocal Chain', event: 'buy_click' },
    ef7Jz: { product: 'Zak Reverb',      event: 'buy_click' },
    Dm1uZ: { product: 'Zak VO Chain',    event: 'trial_download' },
    w0Sr7: { product: 'Zak Vocal Chain', event: 'trial_download' },
    Q2Jl4: { product: 'Zak Reverb',      event: 'trial_download' }
  };
  /* Direct order links on this site, in the order they are tested. */
  var DIRECT = [
    { re: /^(\.\.\/|\/)buy\/?$/,                   product: 'Zak VO Chain' },
    { re: /^(\.\.\/|\/)buy\/zak-vocal-chain\/?$/,  product: 'Zak Vocal Chain' },
    { re: /^(\.\.\/|\/)buy\/zak-reverb\/?$/,       product: 'Zak Reverb' },
    { re: /#buy-live$/,                            product: 'Zak Live Voice' }
  ];
  function payload(product, withPrice) {
    var p = PRODUCTS[product] || {}, o = { product: product };
    if (p.version) o.plugin_version = p.version;
    if (withPrice && p.price) { o.value = p.price; o.currency = 'USD'; }
    return o;
  }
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
  function payhipCode(h) {
    var m = h.match(/payhip\.com\/b\/([A-Za-z0-9]+)/);
    return m ? m[1] : '';
  }
  function directProduct(h) {
    for (var i = 0; i < DIRECT.length; i++) if (DIRECT[i].re.test(h)) return DIRECT[i].product;
    return '';
  }
  /* A file under /downloads/ or an installer: which product it belongs to, if any. */
  function downloadProduct(h) {
    if (h.indexOf('/downloads/zak-vo-chain/') > -1) return 'Zak VO Chain';
    if (h.indexOf('/downloads/zak-vocal-chain/') > -1) return 'Zak Vocal Chain';
    if (h.indexOf('/downloads/zak-reverb/') > -1) return 'Zak Reverb';
    if (/ZakLiveVoice/i.test(h)) return 'Zak Live Voice';
    return '';
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) {
      if (e.target.closest && e.target.closest('#zvc-buy summary')) send('buy_options_open', payload('Zak VO Chain'));
      return;
    }
    var h = a.getAttribute('href') || '', loc = where(a);
    var pay = PAYHIP[payhipCode(h)], prod = directProduct(h);
    if (pay) {
      var p = payload(pay.product, pay.event === 'buy_click'); p.link_location = loc;
      if (pay.event === 'buy_click') p.merchant = 'payhip'; else p.method = 'payhip';
      send(pay.event, p);
    }
    else if (h.indexOf('zak-vo-chain-free-30-day-trial') > -1) {
      var t = payload('Zak VO Chain', false); t.method = 'itch'; t.link_location = loc;
      send('trial_download', t);
    }
    else if (prod) {
      var b = payload(prod, true); b.merchant = 'direct_form'; b.link_location = loc;
      send('buy_click', b);
    }
    else if (/#book$/.test(h)) send('book_click', { link_location: loc });
    else if (h.indexOf('api.whatsapp.com') > -1) send('whatsapp_click', { link_location: loc });
    else if (/\.apk(\?|$)/.test(h)) send('app_download', { app: h.split('/').pop().replace(/\.apk.*$/, '') });
    else if (h.indexOf('/downloads/') > -1 || /\.exe(\?|$)/.test(h)) {
      var d = payload(downloadProduct(h), false);
      d.file = h.split('/').pop().split('?')[0]; d.link_location = loc;
      send('file_download_click', d);
    }
    else if (a.classList.contains('dlbtn') || /rate-card.*\.pdf/.test(h)) send('rate_card_download', {});
    else if (/ZSVOPG\/.*\.pdf/.test(h)) send('guide_download', { file: h.split('/').pop() });
  }, true);
  function watch(id, test, fn) {
    var el = document.getElementById(id); if (!el || !window.MutationObserver) return;
    new MutationObserver(function () { if (!el.hidden && test(el)) { fn(); } }).observe(el, { childList: true, attributes: true, characterData: true, subtree: true });
  }
  function formProduct() {
    var f = document.getElementById('buy-form');
    return f ? (f.getAttribute('data-product') || '') : '';
  }
  var lastBuy = '', lastBook = '';
  watch('buy-status', function (el) {
    var t = el.textContent;
    if (/^\s*Order\s+(ZVC|ZRV|ZLV)-/i.test(t) && t !== lastBuy) { lastBuy = t; return true; }
    return false;
  }, function () { send('order_submit', payload(formProduct(), true)); });
  watch('book-status', function (el) { var t = el.textContent; if (el.classList.contains('ok') && t !== lastBook) { lastBook = t; return true; } }, function () { send('booking_submit', {}); });
})();
