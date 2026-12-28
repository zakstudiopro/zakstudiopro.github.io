/* Zak Studio — gig bill behaviour. No dependencies. */
(function () {
  'use strict';

  /* ---- contact settings ---- */
  var WHATSAPP = '201016081474';
  var EMAIL = 'zakstudioassistant@gmail.com';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };

  /* ---- wood type fills the measure ---- */
  var fits = $$('[data-fit]');
  function fit() {
    fits.forEach(function (el) {
      var box = el.clientWidth;
      if (!box) return;
      var cs = getComputedStyle(el);
      var pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
      el.style.fontSize = '100px';
      var w = el.scrollWidth - pad;
      // measure the text itself, not the block
      var r = document.createRange(); r.selectNodeContents(el);
      var tw = r.getBoundingClientRect().width || w;
      el.style.fontSize = (100 * (box - pad) / tw).toFixed(2) + 'px';
    });
  }
  fit();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  window.addEventListener('load', fit);
  var rt, lastW = window.innerWidth;
  // Only refit when the width changes. Opening the phone keyboard only changes the height,
  // and refitting then reflowed the whole page and made it jump while typing.
  window.addEventListener('resize', function () {
    if (window.innerWidth === lastW) return;
    lastW = window.innerWidth;
    clearTimeout(rt); rt = setTimeout(function () { var y = window.scrollY; fit(); window.scrollTo(0, y); }, 80);
  });

  /* ---- headliner demo: English / Arabic cut ---- */
  var demo = $('#demo-video');
  var demoCuts = {
    en: { src: 'demo-video.mp4', poster: 'demo-video-poster.jpg' },
    ar: { src: 'demo-video-ar.mp4', poster: 'demo-video-ar-poster.jpg' }
  };
  function setDemo(l) {
    var cut = demoCuts[l];
    if (!cut) return;
    $$('[data-demo]').forEach(function (x) { x.setAttribute('aria-pressed', String(x.dataset.demo === l)); });
    if (demo.getAttribute('src') === cut.src) return;
    demo.pause(); demo.poster = cut.poster; demo.src = cut.src; demo.load();
  }
  $$('[data-demo]').forEach(function (b) {
    b.addEventListener('click', function () {
      setDemo(b.dataset.demo);
    });
  });
  $$('[data-play-demo]').forEach(function (b) {
    b.addEventListener('click', function (e) {
      e.preventDefault();
      closeAct();
      $('#headliner').scrollIntoView({ block: 'start' });
      var p = demo.play(); if (p && p.catch) p.catch(function () {});
      demo.focus({ preventScroll: true });
    });
  });
  demo.addEventListener('play', closeAct);
  var demoWrap = demo.parentNode, demoLoad = document.createElement('div');
  demoLoad.className = 'demo-load'; demoLoad.hidden = true;
  demoLoad.innerHTML = '<img class="zk-load" src="zak-sticker.webp?v=1798272000" alt="" width="120" height="120">';
  demoWrap.appendChild(demoLoad);
  function demoBusy(on) { demoLoad.hidden = !on; }
  ['loadstart','waiting','seeking'].forEach(function (n) { demo.addEventListener(n, function () { if (n === 'loadstart' && demo.paused) return; demoBusy(true); }); });
  ['canplay','playing','pause','error','seeked','emptied'].forEach(function (n) { demo.addEventListener(n, function () { demoBusy(false); }); });

  /* ---- the bill: one act on stage at a time ---- */
  var IG_RATIO = { DJHWj2TN3BQ: 1.25, DJJxirhNwAm: 0.5625, DJj5vxdt1I2: 0.5625, DR8QenGDd4p: 1, DTqd1r1DSDQ: 0.5625, DZpg5oJtBTg: 1.25, DZqSMrCzXY4: 0.5625, Dfrfv4htGsg: 1.25 };
  var FB_RATIO = { '904160188903078': 0.5625, '1473520836958609': 1.3333, '1333381635379383': 1.3333, '4567077016942580': 0.5625 };
  var open = null;
  var audio = null;

  function fmt(t) { if (!isFinite(t)) return '0:00'; t = Math.max(0, Math.round(t)); return Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2); }

  function closeAct() {
    if (!open) return;
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); audio = null; }
    var stage = $('.act-stage', open); if (stage) stage.remove();
    open.classList.remove('is-open');
    $('.act-row', open).setAttribute('aria-expanded', 'false');
    $('.act-row .vh', open).textContent = 'Play';
    open = null;
  }

  function buildEmbed(href) {
    var box = document.createElement('div'); box.className = 'embed';
    var f = document.createElement('iframe');
    var ig = href.match(/instagram\.com\/(?:[^\/]+\/)?reel\/([^\/?#]+)/);
    var wait = document.createElement('div'); wait.className = 'embed-wait'; wait.innerHTML = '<img class="zk-load" src="zak-sticker.webp?v=1798272000" alt="" width="120" height="120"><span class="vh">Loading the reel</span>';
    box.appendChild(wait);
    f.title = 'Reel player';
    f.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
    f.setAttribute('allowfullscreen', '');
    f.setAttribute('scrolling', 'no');
    f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    f.addEventListener('load', function () { wait.remove(); });
    box.appendChild(f);
    // size after it is in the document
    box._size = function () {
      var w = box.clientWidth;
      if (ig) {
        var ratio = IG_RATIO[ig[1]] || 1.7778;
        if (ratio < 1) box.classList.add('wide');
        w = box.clientWidth;
        var h = Math.round(w * ratio);
        box.style.height = h + 'px';
        f.style.top = '-54px'; f.style.height = (h + 54 + 220) + 'px';
        f.src = 'https://www.instagram.com/reel/' + ig[1] + '/embed/';
      } else {
        var id = (href.match(/(?:reel|videos)\/(\d+)/) || [])[1];
        var fr = FB_RATIO[id] || 1.7778;
        if (fr < 1) box.classList.add('wide');
        w = box.clientWidth;
        var fh = Math.min(Math.round(w * fr), Math.round(window.innerHeight * 0.78));
        box.style.height = fh + 'px';
        f.style.top = '0'; f.style.height = fh + 'px';
        f.src = 'https://www.facebook.com/plugins/video.php?href=' + encodeURIComponent(href) + '&show_text=false&autoplay=false&width=' + w + '&height=' + fh;
      }
    };
    return box;
  }

  function buildPlayer(src) {
    var p = document.createElement('div'); p.className = 'player';
    p.innerHTML =
      '<button type="button" class="player-btn" aria-label="Play"><svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg><svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg></button>' +
      '<input type="range" min="0" max="1000" value="0" step="1" aria-label="Seek">' +
      '<img class="zk-load zk-load-sm" src="zak-sticker.webp?v=1798272000" alt="" width="56" height="56">' +
      '<span class="player-time"><span data-cur>0:00</span> / <span data-dur>0:00</span></span>';
    var btn = $('.player-btn', p), seek = $('input', p), cur = $('[data-cur]', p), dur = $('[data-dur]', p);
    audio = new Audio(); audio.preload = 'metadata'; audio.src = src;
    var a = audio;
    p.classList.add('is-loading');
    ['loadstart','waiting','seeking'].forEach(function (n) { a.addEventListener(n, function () { p.classList.add('is-loading'); }); });
    ['canplay','playing','error','seeked'].forEach(function (n) { a.addEventListener(n, function () { p.classList.remove('is-loading'); }); });
    function sync() {
      var d = a.duration || 0;
      cur.textContent = fmt(a.currentTime); dur.textContent = fmt(d);
      var v = d ? (a.currentTime / d) * 1000 : 0;
      seek.value = v; seek.style.setProperty('--p', (v / 10) + '%');
    }
    a.addEventListener('loadedmetadata', sync);
    a.addEventListener('timeupdate', sync);
    a.addEventListener('play', function () { p.classList.add('is-playing'); btn.setAttribute('aria-label', 'Pause'); });
    a.addEventListener('pause', function () { p.classList.remove('is-playing'); btn.setAttribute('aria-label', 'Play'); });
    a.addEventListener('ended', function () { a.currentTime = 0; sync(); });
    a.addEventListener('error', function () {
      if (!a.getAttribute('src')) return;
      var e = document.createElement('p'); e.className = 'player-err';
      e.innerHTML = 'This sample did not load. <a href="' + src + '">Open the audio file</a> instead.';
      if (!$('.player-err', p)) p.appendChild(e);
    });
    btn.addEventListener('click', function () { if (a.paused) { var pr = a.play(); if (pr && pr.catch) pr.catch(function () {}); } else a.pause(); });
    seek.addEventListener('input', function () { if (a.duration) { a.currentTime = (seek.value / 1000) * a.duration; sync(); } });
    var pr = a.play(); if (pr && pr.catch) pr.catch(function () {});
    return p;
  }

  function openAct(li) {
    closeAct();
    demo.pause();
    var row = $('.act-row', li);
    var stage = document.createElement('div'); stage.className = 'act-stage';
    var links = document.createElement('div'); links.className = 'stage-links';
    if (li.dataset.href) {
      var where = /instagram/.test(li.dataset.href) ? 'Instagram' : 'Facebook';
      var box = buildEmbed(li.dataset.href);
      stage.appendChild(box);
      links.innerHTML = '<a class="btn on-dark line" target="_blank" rel="noreferrer" href="' + li.dataset.href + '">Open on ' + where + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h12v12h-3V10.1L6.6 19.5 4.5 17.4 13.9 8H7z"/></svg></a>';
      li.appendChild(stage);
      box._size();
    } else if (li.dataset.video) {
      var vid = document.createElement('video');
      vid.className = 'act-video';
      vid.controls = true; vid.preload = 'none'; vid.playsInline = true;
      vid.width = 1280; vid.height = 720;
      if (li.dataset.poster) vid.poster = li.dataset.poster;
      vid.src = li.dataset.video;
      stage.appendChild(vid);
      if (li.dataset.reel) links.innerHTML = '<a class="btn on-dark line" target="_blank" rel="noreferrer" href="' + li.dataset.reel + '">Open on Instagram<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h12v12h-3V10.1L6.6 19.5 4.5 17.4 13.9 8H7z"/></svg></a>';
      li.appendChild(stage);
    } else {
      stage.appendChild(buildPlayer(li.dataset.audio));
      li.appendChild(stage);
    }
    links.insertAdjacentHTML('beforeend', '<a class="btn on-dark" href="#book" data-book-act>Book this voice</a>');
    stage.appendChild(links);
    li.classList.add('is-open');
    row.setAttribute('aria-expanded', 'true');
    $('.vh', row).textContent = 'Stop';
    open = li;
    var mast = $('.mast').offsetHeight + ($('.bill-tools') ? $('.bill-tools').offsetHeight : 0) + 8;
    var top = li.getBoundingClientRect().top;
    if (top < mast || top > window.innerHeight * 0.45) window.scrollTo({ top: window.scrollY + top - mast, behavior: 'auto' });
  }

  $$('.act-row').forEach(function (row) {
    row.addEventListener('click', function () {
      var li = row.closest('.act');
      if (li === open) closeAct(); else openAct(li);
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && open) { var r = $('.act-row', open); closeAct(); r.focus(); }
  });

  /* ---- bill filters ---- */
  var filt = { lang: 'all', kind: 'all' };
  var count = $('#bill-count'), empty = $('#bill-empty');
  function applyFilter() {
    var shown = 0;
    $$('.act').forEach(function (li) {
      var ok = (filt.lang === 'all' || li.dataset.lang === filt.lang) && (filt.kind === 'all' || li.dataset.kind === filt.kind);
      if (!ok && li === open) closeAct();
      li.hidden = !ok; if (ok) shown++;
    });
    $$('.bill-group').forEach(function (g) { g.hidden = !$$('.act', g).some(function (li) { return !li.hidden; }); });
    count.textContent = shown + (shown === 1 ? ' act' : ' acts') + ' on the bill';
    empty.hidden = shown !== 0;
  }
  $$('[data-filter]').forEach(function (b) {
    b.addEventListener('click', function () {
      var k = b.dataset.filter, v = b.dataset.value;
      filt[k] = v;
      $$('[data-filter="' + k + '"]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      applyFilter();
    });
  });
  $$('[data-jump]').forEach(function (a) {
    a.addEventListener('click', function () {
      var b = $('[data-filter="lang"][data-value="' + a.dataset.jump + '"]'); if (b) b.click();
    });
  });
  applyFilter();
  if (/^#(ar|en)$/.test(location.hash)) { var hb = $('[data-filter="lang"][data-value="' + location.hash.slice(1) + '"]'); if (hb) hb.click(); }

  /* ---- deep link: index.html#act-26 opens that act ---- */
  var linked = /^#act-/.test(location.hash) && document.getElementById(location.hash.slice(1));
  if (linked) window.addEventListener('load', function () { openAct(linked); });

  /* ---- booking coupon -> WhatsApp / email ---- */
  var form = $('#book-form');
  var emailBtn = $('#book-email');
  if (EMAIL) emailBtn.hidden = false;
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-book-act]');
    if (!b || !open) return;
    var notes = form.elements.notes, title = $('.act-en', open).textContent.trim();
    var line = 'Reference: ' + title;
    if (notes.value.indexOf(line) === -1) notes.value = (notes.value ? notes.value + '\n' : '') + line;
  });

  function setErr(input, msg) {
    var field = input.closest('.field'), err = $('.err', field);
    var target = input.type === 'radio' ? field : input;
    if (msg) {
      if (!err) { err = document.createElement('p'); err.className = 'err'; err.id = 'err-' + input.name; field.appendChild(err); }
      err.textContent = msg;
      if (input.type !== 'radio') { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', err.id); }
    } else {
      if (err) err.remove();
      target.removeAttribute && input.removeAttribute('aria-invalid');
    }
  }
  function brief() {
    var f = form.elements, ok = true, first = null;
    var name = f.name.value.trim();
    if (!name) { setErr(f.name, 'Add your name so Zak knows who is writing.'); ok = false; first = first || f.name; } else setErr(f.name, '');
    var phone = f.phone.value.trim();
    if (!/\d{6,}/.test(phone.replace(/[\s()+.-]/g, ''))) { setErr(f.phone, 'Add a phone number so Zak can reach you.'); ok = false; first = first || f.phone; } else setErr(f.phone, '');
    var lang = form.querySelector('input[name="language"]:checked');
    var anyLang = form.querySelector('input[name="language"]');
    if (!lang) { setErr(anyLang, 'Pick a language for the session.'); ok = false; first = first || anyLang; } else setErr(anyLang, '');
    if (!ok) { first.focus(); return null; }
    var kind = form.querySelector('input[name="kind"]:checked');
    var lines = ['Hi Zak, I would like to book a session.', '', 'Name: ' + name];
    lines.push('Phone: ' + f.phone.value.trim());
    lines.push('Language: ' + lang.value);
    if (kind) lines.push('Type: ' + kind.value);
    var len = f.namedItem('length'); /* f.length is the element count, not the field */
    if (len && len.value.trim()) lines.push('Script length: ' + len.value.trim());
    if (f.deadline.value) lines.push('Deadline: ' + f.deadline.value);
    if (f.notes.value.trim()) lines.push('', f.notes.value.trim());
    return lines.join('\n');
  }
  var statusEl = $('#book-status');
  function say(kind, html) {
    statusEl.hidden = false;
    statusEl.className = 'coupon-status ' + kind;
    statusEl.innerHTML = html;
    statusEl.focus({ preventScroll: true });
    if (statusEl.scrollIntoView) statusEl.scrollIntoView({ block: 'nearest' });
  }
  /* the brief goes to Zak from the site's own server, so nobody has to open a mail app */
  var sendBtn = document.getElementById('book-email');
  function sendBrief() {
    var text = brief(); if (!text) return false;
    var el = form.elements;
    var hp = el.namedItem('zx_q7') || el.namedItem('company');
    if (hp && hp.name !== 'zx_q7') hp.name = 'zx_q7';
    var pick = function (n) { var x = form.querySelector('input[name="' + n + '"]:checked'); return x ? x.value : ''; };
    if (sendBtn) sendBtn.disabled = true;
    say('note', 'Sending your brief\u2026');
    fetch('/api/brief', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: el.namedItem('name').value.trim(),
        phone: el.namedItem('phone').value.trim(),
        language: pick('language'),
        kind: pick('kind'),
        length: (el.namedItem('length') || { value: '' }).value.trim(),
        deadline: el.namedItem('deadline').value,
        notes: el.namedItem('notes').value.trim(),
        zx_q7: hp ? hp.value : '',
        elapsed_ms: Math.round(performance.now())
      })
    }).then(function (r) {
      return r.json().catch(function () { return { ok: false }; }).then(function (j) {
        if (!r.ok || !j.ok) throw new Error('send');
        return j;
      });
    }).then(function () {
      form.reset();
      if (sendBtn) sendBtn.disabled = false;
      say('ok', 'Your brief was received. Zak writes back to you on the number you gave.');
    }).catch(function () {
      if (sendBtn) sendBtn.disabled = false;
      say('err', 'The brief did not send. Please try again, or write to <a href="mailto:' + EMAIL + '">' + EMAIL + '</a>.');
    });
    return true;
  }
  form.addEventListener('submit', function (e) { e.preventDefault(); sendBrief(); });
  emailBtn.addEventListener('click', function () { sendBrief(); });
  form.addEventListener('input', function (e) { if (e.target.name === 'name' && e.target.value.trim()) setErr(e.target, ''); });
  form.addEventListener('change', function (e) { if (e.target.name === 'language') setErr(e.target, ''); });
  var dl = form.elements.deadline; if (dl) dl.min = new Date().toISOString().slice(0, 10);
})();
