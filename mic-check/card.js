/* Zak Studio — Mic Check result card.
 *
 * Draws, in the browser, a card of the result that is already on screen.
 * No network, no fonts fetched here: the page has already loaded them.
 * Everything printed comes from the findings the page itself rendered.
 */

const PAPER = '#e9e1cf';
const INK = '#141414';
const RED = '#b3261e';

const GOTHIC = '"League Gothic", "Rakkas", sans-serif';
const SLAB = '"Alfa Slab One", "Rakkas", serif';
const TEXT = '"Zilla Slab", "Alexandria", Georgia, serif';
const AR_DISPLAY = '"Rakkas", serif';
const AR_TEXT = '"Alexandria", sans-serif';

/* Canvas falls back to a system serif unless the page's own faces are really
   loaded. Ask for them by the exact family and weight the card draws with. */
export async function ensureFonts() {
  if (!document.fonts || !document.fonts.load) return;
  const families = ['"Alfa Slab One"', '"League Gothic"', '"Zilla Slab"', '"Rakkas"', '"Alexandria"'];
  const jobs = [];
  for (const f of families) {
    jobs.push(document.fonts.load(`400 64px ${f}`).catch(() => {}));
    jobs.push(document.fonts.load(`700 33px ${f}`).catch(() => {}));
  }
  await Promise.all(jobs);
  try { await document.fonts.ready; } catch (e) {}
}

function tracking(ctx, px) {
  // letterSpacing is widely supported in Chromium/Safari 17+; ignored elsewhere.
  try { ctx.letterSpacing = px + 'px'; } catch (e) {}
}

function wrap(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? line + ' ' + w : w;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} o
 * @param {number} o.w  o.h        pixel size
 * @param {'en'|'ar'} o.lang
 * @param {string} o.verdict       the verdict headline the page decided
 * @param {string} o.sub           its second line
 * @param {{label:string,value:string,tone:string}[]} o.rows  the five readings as rendered
 * @param {string} o.url
 * @param {string} [o.label]   a small caption under the masthead, e.g. "Example result"
 * @param {boolean} [o.showMark]  the footer wordmark (default true)
 */
export function drawCard(canvas, o) {
  const { w, h, lang } = o;
  const ar = lang === 'ar';
  const compact = h < 800;

  const dpr = 1; // canvas is authored at final pixel size
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.textBaseline = 'alphabetic';
  if (ar) ctx.direction = 'rtl';

  const m = compact ? 64 : Math.round(w * 0.089);
  const right = w - m;

  // paper
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);

  // a single ink rule at the top, like the site's masthead
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, w, compact ? 6 : 10);

  // ---- masthead
  ctx.fillStyle = INK;
  ctx.textAlign = ar ? 'right' : 'left';
  const headX = ar ? right : m;
  ctx.font = `400 ${compact ? 22 : 28}px ${ar ? AR_DISPLAY : GOTHIC}`;
  tracking(ctx, ar ? 0 : compact ? 2.6 : 3.4);
  ctx.fillText(ar ? 'فحص المايك' : 'MIC CHECK', headX, compact ? 62 : 108);
  tracking(ctx, 0);

  ctx.textAlign = ar ? 'left' : 'right';
  ctx.font = `400 ${compact ? 20 : 26}px ${GOTHIC}`;
  tracking(ctx, compact ? 2.6 : 3.4);
  ctx.fillText('ZAK STUDIO', ar ? m : right, compact ? 62 : 108);
  tracking(ctx, 0);

  // A caption, when the card is an illustration rather than someone's own result.
  if (o.label) {
    ctx.font = `400 ${compact ? 15 : 19}px ${ar ? AR_TEXT : GOTHIC}`;
    tracking(ctx, ar ? 0 : compact ? 2 : 2.6);
    ctx.fillStyle = 'rgba(20,20,20,.5)';
    ctx.textAlign = ar ? 'right' : 'left';
    ctx.fillText(o.label, ar ? right : m, compact ? 92 : 146);
    tracking(ctx, 0);
  }

  // ---- verdict
  const verdictFont = ar
    ? `400 ${compact ? 44 : 64}px ${AR_DISPLAY}`
    : `400 ${compact ? 46 : 64}px ${SLAB}`;
  ctx.font = verdictFont;
  ctx.textAlign = ar ? 'right' : 'left';
  ctx.fillStyle = INK;
  const vx = ar ? right : m;
  const vMax = w - m * 2;
  const vLines = wrap(ctx, o.verdict, vMax);
  const vLineH = compact ? (ar ? 58 : 46) : (ar ? 86 : 74);
  let y = compact ? (o.label ? 152 : 132) : 232;
  for (const line of vLines) {
    ctx.fillText(line, vx, y);
    y += vLineH;
  }

  // ---- sub line
  if (o.sub) {
    ctx.font = `500 ${compact ? 18 : 25}px ${ar ? AR_TEXT : TEXT}`;
    ctx.fillStyle = 'rgba(20,20,20,.62)';
    const sLines = wrap(ctx, o.sub, vMax);
    y += compact ? 2 : 6;
    for (const line of sLines) {
      ctx.fillText(line, vx, y);
      y += compact ? 26 : 36;
    }
  }

  // ---- readings
  const rowsTop = compact ? 216 : (y + (ar ? 40 : 46));
  const footSpace = compact ? 92 : 170;
  const rowH = Math.min(compact ? 108 : 158, (h - rowsTop - footSpace) / 5);
  const labelSize = compact ? 17 : 23;
  const valueSize = compact ? 24 : 33;

  o.rows.forEach((r, i) => {
    const ry = rowsTop + i * rowH;
    const base = ry + rowH * 0.62;

    // hairline above every row except the first
    if (i > 0) {
      ctx.fillStyle = 'rgba(20,20,20,.16)';
      ctx.fillRect(m, ry, w - m * 2, 1);
    }

    // red dot only where the page already said something needs fixing
    const dotX = ar ? right : m;
    if (r.tone === 'fix') {
      ctx.beginPath();
      ctx.arc(dotX + (ar ? -3 : 3), base - (compact ? 6 : 8), compact ? 3.5 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = RED;
      ctx.fill();
    }

    ctx.font = `400 ${labelSize}px ${GOTHIC}`;
    tracking(ctx, compact ? 1.6 : 2.2);
    ctx.fillStyle = INK;
    ctx.textAlign = ar ? 'right' : 'left';
    ctx.fillText(r.label, dotX + (ar ? -18 : 18), base);
    tracking(ctx, 0);

    ctx.save();
    ctx.direction = 'ltr';                       // a number keeps its own order
    ctx.font = `700 ${valueSize}px ${ar ? AR_TEXT : TEXT}`;
    ctx.textAlign = ar ? 'left' : 'right';
    ctx.fillStyle = 'rgba(20,20,20,.86)';
    ctx.fillText(r.value, ar ? m : right, base);
    ctx.restore();
  });

  // ---- footer
  const footY = h - (compact ? 34 : 62);
  ctx.fillStyle = 'rgba(20,20,20,.18)';
  ctx.fillRect(m, footY - (compact ? 26 : 44), w - m * 2, 1);

  ctx.save();
  ctx.direction = 'ltr';                        // a URL keeps its own order
  ctx.font = `500 ${compact ? 17 : 23}px ${TEXT}`;
  ctx.textAlign = ar ? 'right' : 'left';
  ctx.fillStyle = 'rgba(20,20,20,.62)';
  ctx.fillText(o.url, ar ? right : m, footY);
  ctx.restore();

  if (o.showMark !== false) {
    ctx.font = `400 ${compact ? 17 : 23}px ${ar ? AR_DISPLAY : GOTHIC}`;
    tracking(ctx, ar ? 0 : 2.2);
    ctx.textAlign = ar ? 'left' : 'right';
    ctx.fillText(ar ? 'زاك ستوديو' : 'ZAK STUDIO', ar ? m : right, footY);
    tracking(ctx, 0);
  }

  return canvas;
}
