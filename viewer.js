import * as pdfjsLib from './lib/pdf.min.js';
(() => {
'use strict';
pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';

const $ = (s) => document.querySelector(s);
const DPR = Math.max(1, window.devicePixelRatio || 1);
// ألوان القلم والأشكال (منفصلة تماماً عن ألوان الماركر)
const PEN_COLORS = ['#111111', '#e11d48', '#2563eb', '#16a34a', '#f59e0b', '#9333ea', '#ffffff'];
// ألوان الماركر (الهايلايتر)
const HL_COLORS = ['#ffeb3b', '#a3e635', '#ff80ab', '#ffa726', '#4dd0e1', '#b388ff'];
const SHAPES = ['line', 'arrow', 'rect', 'ellipse', 'tri', 'rtri', 'diamond', 'pent', 'hex', 'star'];
const SQUARE_SHAPES = ['rect', 'ellipse', 'tri', 'rtri', 'diamond', 'pent', 'hex', 'star'];

const S = {
  pdf: null, name: 'document.pdf', scale: 1.2,
  tool: 'pen', palette: 'pen', penColor: '#e11d48', hlColor: '#ffeb3b', penSize: 3, hlSize: 3, size: 3, fill: false, laserColor: '#ff1a1a', penOnly: true, drawing: false, fontMode: 'paths', raw: null, eraserMode: 'part', laserHold: 3000,
  pages: [], undo: [], redo: []
};

const scroller = $('#scroller');
const pagesEl = $('#pages');

// ارتفاع الشريط العلوي متغيّر (يلتفّ على الشاشات الضيقة): نحدّث المسافة فوق الصفحات تلقائياً
const barEl = $('#bar');
const syncBar = () => document.documentElement.style.setProperty('--barH', barEl.offsetHeight + 'px');
new ResizeObserver(syncBar).observe(barEl); syncBar();

// الهاتف: الأدوات والأشكال تنتقل إلى الصف الأول والخيارات وحدها في الصف الثاني
const phoneMQ = matchMedia('(max-width:700px)');
const barRows = barEl.querySelectorAll(':scope > .row');
const toolsGrp = barEl.querySelector('.tools'), shapesGrp = barEl.querySelector('.shapes');
function arrangeBar() {
  const target = phoneMQ.matches ? barRows[0] : barRows[1];
  target.prepend(shapesGrp); target.prepend(toolsGrp);
}
arrangeBar();
phoneMQ.addEventListener('change', arrangeBar);

// الشريط السفلي (التنقل بين الصفحات) يظهر على الأجهزة اللوحية والهواتف
const utilEl = barEl.querySelector('.util');
const syncUtil = () => {
  const fixed = getComputedStyle(utilEl).position === 'fixed';
  document.documentElement.style.setProperty('--utilH', fixed ? utilEl.offsetHeight + 'px' : '0px');
};
new ResizeObserver(syncUtil).observe(utilEl); window.addEventListener('resize', syncUtil); syncUtil();

/* ---------- الأدوات والألوان ---------- */
function setTool(t) {
  S.tool = t;
  document.body.dataset.tool = t;
  document.body.dataset.kind = SHAPES.includes(t) ? 'shape' : t;   // يحدد الخيارات الظاهرة في الصف الثاني
  // اللوحة تتبدّل مع الأداة: الماركر له ألوانه، والقلم والأشكال لهما ألوانهما
  const pal = t === 'hl' ? 'hl' : (t === 'pen' || SHAPES.includes(t)) ? 'pen' : S.palette;
  if (pal !== S.palette) { S.palette = pal; renderPalette(); }
  if (SHAPES.includes(t)) {   // زر الأشكال يعرض آخر شكل استُخدم
    const src = document.querySelector('#shapePop .tool[data-tool="' + t + '"]'), sb = $('#shapeBtn');
    sb.dataset.tool = t;
    if (src) { sb.textContent = src.textContent; sb.title = src.title; }
  }
  document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
    if (t !== 'eraser') laser.eh = null;
}
document.querySelectorAll('.tool').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));

// القوائم المنبثقة (الأشكال والإعدادات)
let popOpenedAt = 0;
function openPop(pop, btn) {
  popOpenedAt = performance.now();
  pop.hidden = false;
  pop.style.position = 'fixed'; pop.style.marginTop = '0';
  pop.style.right = 'auto'; pop.style.insetInlineStart = 'auto'; pop.style.insetInlineEnd = 'auto';
  const r = btn.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left = pop.classList.contains('p-start') ? r.right - pw : r.left;
  left = Math.max(8, Math.min(innerWidth - pw - 8, left));
  let top = r.bottom + 8;
  if (top + ph > innerHeight - 8) top = Math.max(8, r.top - ph - 8);
  pop.style.left = left + 'px'; pop.style.top = top + 'px';
}
function closePops(except) { document.querySelectorAll('.pop').forEach((p) => { if (p !== except) p.hidden = true; }); }
[['#shapeMore', '#shapePop'], ['#setBtn', '#setPop']].forEach(([b, p]) => {
  $(b).addEventListener('click', () => { const el = $(p), show = el.hidden; closePops(); if (show) openPop(el, $(b)); });
});
$('#shapePop').addEventListener('click', (e) => { if (e.target.closest('.tool')) closePops(); });
$('#shapeBtn').addEventListener('click', () => closePops());
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.pop-wrap')) closePops(); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePops(); });
barEl.addEventListener('scroll', () => { if (performance.now() - popOpenedAt > 350) closePops(); }, true);   // التمرير يغلق القائمة (ما لم يكن تمريراً تلقائياً لحظة الفتح)
window.addEventListener('resize', () => closePops());

const swBox = $('#swatches');
function renderPalette() {
  const hl = S.palette === 'hl';
  document.body.dataset.palette = S.palette;
  swBox.innerHTML = '';
  (hl ? HL_COLORS : PEN_COLORS).forEach((c) => {
    const b = document.createElement('button');
    b.className = 'sw'; b.style.background = c; b.dataset.c = c;
    b.title = hl ? 'لون الماركر' : 'لون القلم';
    b.addEventListener('click', () => setColor(c));
    swBox.appendChild(b);
  });
  $('#colorPick').title = hl ? 'لون مخصص للماركر' : 'لون مخصص للقلم والأشكال';
  S.size = hl ? S.hlSize : S.penSize;   // الشريط يعرض سماكة الأداة الحالية
  $('#size').value = S.size;
  $('#size').parentElement.title = hl ? 'سماكة الماركر' : 'سماكة القلم والأشكال';
  setColor(hl ? S.hlColor : S.penColor);
}
function setColor(c) {
  if (S.palette === 'hl') S.hlColor = c; else S.penColor = c;
  $('#colorPick').value = c;
  swBox.querySelectorAll('.sw').forEach((b) => b.classList.toggle('on', b.dataset.c === c));
}
$('#colorPick').addEventListener('input', (e) => setColor(e.target.value));
$('#size').addEventListener('input', (e) => {
  S.size = +e.target.value;
  if (S.palette === 'hl') S.hlSize = S.size; else S.penSize = S.size;
});
$('#fillChk').addEventListener('change', (e) => (S.fill = e.target.checked));
(function () {
  let saved = null; try { saved = localStorage.getItem('penOnly'); } catch (e) {}
  const def = !matchMedia('(max-width:700px) and (pointer:coarse)').matches;
  S.penOnly = saved === null ? def : saved === '1';
  $('#penOnly').checked = S.penOnly;
})();
$('#penOnly').addEventListener('change', (e) => {
  S.penOnly = e.target.checked;
  try { localStorage.setItem('penOnly', S.penOnly ? '1' : '0'); } catch (err) {}
});
$('#eraserMode').addEventListener('change', (e) => { S.eraserMode = e.target.value; setTool('eraser'); });
$('#laserColor').addEventListener('change', (e) => { S.laserColor = e.target.value; setTool('laser'); });
$('#laserHold').addEventListener('change', (e) => { S.laserHold = +e.target.value; setTool('laser'); });
renderPalette();

/* ---------- الهندسة ---------- */
function regular(n, x1, y1, x2, y2, star) {
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2;
  const pts = [], total = star ? n * 2 : n;
  for (let i = 0; i < total; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / total;
    const k = star && i % 2 ? 0.4 : 1;
    pts.push([cx + rx * k * Math.cos(a), cy + ry * k * Math.sin(a)]);
  }
  return pts;
}
function shapePolys(o) {
  const { x1, y1, x2, y2 } = o, mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  switch (o.t) {
    case 'line': return [{ pts: [[x1, y1], [x2, y2]] }];
    case 'arrow': {
      const a = Math.atan2(y2 - y1, x2 - x1), hl = Math.max(12, o.size * 4);
      const h = (d) => [x2 - hl * Math.cos(a + d), y2 - hl * Math.sin(a + d)];
      return [{ pts: [[x1, y1], [x2, y2]] }, { pts: [h(0.45), [x2, y2], h(-0.45)] }];
    }
    case 'rect': return [{ pts: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]], closed: true }];
    case 'ellipse': return [{ pts: regular(64, x1, y1, x2, y2), closed: true }];
    case 'tri': return [{ pts: [[mx, y1], [x2, y2], [x1, y2]], closed: true }];
    case 'rtri': return [{ pts: [[x1, y1], [x1, y2], [x2, y2]], closed: true }];
    case 'diamond': return [{ pts: [[mx, y1], [x2, my], [mx, y2], [x1, my]], closed: true }];
    case 'pent': return [{ pts: regular(5, x1, y1, x2, y2), closed: true }];
    case 'hex': return [{ pts: regular(6, x1, y1, x2, y2), closed: true }];
    case 'star': return [{ pts: regular(5, x1, y1, x2, y2, true), closed: true }];
  }
  return [];
}
function drawObj(ctx, o) {
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = o.color; ctx.fillStyle = o.color; ctx.lineWidth = o.size;
  if (o.t === 'pen' || o.t === 'hl') {
    if (o.t === 'hl') { ctx.globalAlpha = 0.35; ctx.lineWidth = o.size * 5; ctx.lineCap = 'butt'; }
    const p = o.pts;
    ctx.beginPath();
    if (p.length === 1) {
      ctx.arc(p[0][0], p[0][1], ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length - 1; i++) {
        ctx.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
      }
      ctx.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
      ctx.stroke();
    }
  } else {
    for (const poly of shapePolys(o)) {
      ctx.beginPath();
      poly.pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
      if (poly.closed) {
        ctx.closePath();
        if (o.fill) { ctx.globalAlpha = 0.2; ctx.fill(); ctx.globalAlpha = 1; }
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}
function segDist(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - a[0]) * dx + (py - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}
function hits(o, x, y, extra) {
  const polys = o.t === 'pen' || o.t === 'hl' ? [{ pts: o.pts, closed: false }] : shapePolys(o);
  const tol = (o.t === 'hl' ? o.size * 5 : o.size) / 2 + (extra === undefined ? 8 / S.scale : extra);
  for (const poly of polys) {
    const p = poly.pts;
    if (p.length === 1 && Math.hypot(x - p[0][0], y - p[0][1]) <= tol) return true;
    for (let i = 1; i < p.length; i++) if (segDist(x, y, p[i - 1], p[i]) <= tol) return true;
    if (poly.closed && segDist(x, y, p[p.length - 1], p[0]) <= tol) return true;
  }
  return false;
}

/* ---------- الصفحات ---------- */
const io = new IntersectionObserver((entries) => {
  entries.forEach((en) => {
    if (!en.isIntersecting) return;
    const p = S.pages[+en.target.dataset.i];
    if (p && !p.rendered && !p.queued) { p.queued = true; renderPage(p); }
  });
}, { root: scroller, rootMargin: '900px 0px' });

function layout(p) {
  const w = p.w * S.scale, h = p.h * S.scale;
  p.el.style.width = w + 'px'; p.el.style.height = h + 'px';
  p.ink.width = Math.floor(w * DPR); p.ink.height = Math.floor(h * DPR);
  p.rendered = false; p.queued = false;
  redraw(p);
}
async function renderPage(p) {
  const tok = ++p.tok;
  if (p.task) { try { p.task.cancel(); } catch (e) {} }
  const vp = p.page.getViewport({ scale: S.scale * DPR });
  p.pdfCanvas.width = Math.floor(vp.width); p.pdfCanvas.height = Math.floor(vp.height);
  const task = p.page.render({ canvasContext: p.pdfCanvas.getContext('2d'), viewport: vp });
  p.task = task;
  try { await task.promise; } catch (e) { return; }
  if (tok === p.tok) p.rendered = true;
}
function redraw(p, extra) {
  const ctx = p.ink.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, p.ink.width, p.ink.height);
  ctx.setTransform(DPR * S.scale, 0, 0, DPR * S.scale, 0, 0);
  p.objs.forEach((o) => drawObj(ctx, o));
  if (extra) drawObj(ctx, extra);
  if (p.th && !thumbsEl.hidden) schedThumb(p);
}

async function loadPdf(data, name, keep) {
  try {
    S.raw = data.slice();
    const opts = {
      data,
      cMapUrl: 'lib/cmaps/', cMapPacked: true,
      standardFontDataUrl: 'lib/standard_fonts/'
    };
    // وضع «مسارات»: يرسم الحروف كأشكال من ملف الخط نفسه ويتجاوز تحميل الخط في المتصفح (أدق للعربية)
    if (S.fontMode === 'paths') { opts.disableFontFace = true; opts.useSystemFonts = false; }
    const doc = await pdfjsLib.getDocument(opts).promise;
    S.pdf = doc; S.name = name || 'document.pdf';
    // عنوان التبويب = اسم الملف (وإن لم يكن للرابط اسم واضح نستخدم عنوان الملف المضمّن فيه)
    let tabTitle = S.name;
    if (!/\.pdf$/i.test(tabTitle)) {
      try { const t = ((await doc.getMetadata()).info || {}).Title; if (t) tabTitle = t; } catch (e) {}
    }
    document.title = tabTitle;
    S.pages = []; S.undo = []; S.redo = [];
    pagesEl.innerHTML = ''; inkCancels.clear();
    $('#empty').hidden = true;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const el = document.createElement('div');
      el.className = 'page'; el.dataset.i = n - 1;
      const pdfCanvas = document.createElement('canvas');
      const ink = document.createElement('canvas'); ink.className = 'ink';
      el.append(pdfCanvas, ink);
      pagesEl.appendChild(el);
      const p = { n, page, w: vp.width, h: vp.height, el, pdfCanvas, ink, objs: [], tok: 0, rendered: false, queued: false };
      if (keep && keep[n - 1]) p.objs = keep[n - 1];
      S.pages.push(p);
      bindInk(p);
      layout(p);
      io.observe(el);
    }
    buildThumbs();
    fitMode = innerWidth < 1000;   // على الشاشات الصغيرة تُفتح الصفحة بعرض الشاشة
    if (fitMode) fitWidth();
    updateLabels();
  } catch (err) {
    alert('تعذّر فتح الملف: ' + err.message);
  }
}

/* ---------- الرسم ---------- */
function pos(e, p) {
  const r = p.ink.getBoundingClientRect();
  return [(e.clientX - r.left) / S.scale, (e.clientY - r.top) / S.scale];
}
function commit(p, before) {
  S.undo.push({ p, before, after: p.objs.slice() });
  S.redo = [];
  updateLabels();
}
const inkCancels = new Set(); // دوال تُلغي أي رسم جارٍ عند بدء التكبير بإصبعين
function bindInk(p) {
  let cur = null, erasing = null;
  const ink = p.ink;

  ink.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const t = S.tool;
    if (t === 'hand') return;
    e.preventDefault();
    // اللمس: التمرير بإصبع والتكبير بإصبعين يتولاهما متحكّم اللمس (أسفل الملف).
    // وضع «القلم فقط»: الإصبع/الكف لا يكتب أبداً.
    if (e.pointerType === 'touch' && (S.penOnly || pinch.active)) return;
    S.drawing = true; S.drawingType = e.pointerType;
    ink.setPointerCapture(e.pointerId);
    if (t === 'laser') {
      laser.cur = { pts: [{ x: e.clientX, y: e.clientY }], end: null };
      laser.strokes.push(laser.cur);
      return;
    }
    const [x, y] = pos(e, p);
    if (t === 'eraser') { erasing = { before: p.objs.slice(), last: [x, y], changed: false }; eraseAt(p, x, y, erasing); redraw(p); return; }
    if (t === 'pen' || t === 'hl') {
      cur = { t, color: t === 'hl' ? S.hlColor : S.penColor, size: t === 'hl' ? S.hlSize : S.penSize, pts: [[x, y]] };
    } else if (SHAPES.includes(t)) {
      cur = { t, color: S.penColor, size: S.penSize, fill: S.fill, x1: x, y1: y, x2: x, y2: y };
    }
    if (cur) redraw(p, cur);
  });

  ink.addEventListener('pointermove', (e) => {
    if (pinch.active || (e.pointerType === 'touch' && S.penOnly)) return;
    if (laser.cur) { laser.cur.pts.push({ x: e.clientX, y: e.clientY }); return; }
    const [x, y] = pos(e, p);
    if (erasing) {
      const l = erasing.last, r = eraserRadius();
      const n = Math.max(1, Math.ceil(Math.hypot(x - l[0], y - l[1]) / (r / 2)));
      for (let i = 1; i <= n; i++) eraseAt(p, l[0] + ((x - l[0]) * i) / n, l[1] + ((y - l[1]) * i) / n, erasing);
      erasing.last = [x, y];
      redraw(p); return;
    }
    if (!cur) return;
    if (cur.pts) {
      const l = cur.pts[cur.pts.length - 1];
      if (Math.hypot(x - l[0], y - l[1]) > 0.4) cur.pts.push([x, y]);
    } else {
      let x2 = x, y2 = y;
      if (e.shiftKey) {
        const dx = x - cur.x1, dy = y - cur.y1;
        if (SQUARE_SHAPES.includes(cur.t)) {
          const m = Math.max(Math.abs(dx), Math.abs(dy));
          x2 = cur.x1 + Math.sign(dx || 1) * m; y2 = cur.y1 + Math.sign(dy || 1) * m;
        } else {
          const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), l = Math.hypot(dx, dy);
          x2 = cur.x1 + l * Math.cos(a); y2 = cur.y1 + l * Math.sin(a);
        }
      }
      cur.x2 = x2; cur.y2 = y2;
    }
    redraw(p, cur);
  });

  const end = (e) => {
    if (e.pointerType === 'touch' && S.penOnly) return;
    S.drawing = false;
    if (laser.cur) { laser.cur.end = performance.now(); laser.cur = null; return; }
    if (erasing) {
      if (erasing.changed) commit(p, erasing.before);
      erasing = null; return;
    }
    if (!cur) return;
    const tiny = !cur.pts && Math.hypot(cur.x2 - cur.x1, cur.y2 - cur.y1) < 2;
    if (!tiny) { const before = p.objs.slice(); p.objs.push(cur); commit(p, before); }
    cur = null; redraw(p);
  };
  ink.addEventListener('pointerup', end);
  ink.addEventListener('pointercancel', end);
  inkCancels.add(() => {
    if (erasing) { if (erasing.changed) commit(p, erasing.before); erasing = null; }
    if (laser.cur) { laser.cur.end = performance.now(); laser.cur = null; }
    if (cur) { cur = null; redraw(p); }
    S.drawing = false;
  });
}
function eraserRadius() { return (10 + S.size * 1.5) / S.scale; }
function densify(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.ceil(d / step);
    for (let k = 1; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    out.push(b);
  }
  return out;
}
// الأشكال تتحوّل إلى خطوط عند أول مسح جزئي (وتفقد التعبئة)
function toStrokes(o) {
  if (o.t === 'pen' || o.t === 'hl') return [o];
  return shapePolys(o).map((poly) => ({
    t: 'pen', color: o.color, size: o.size,
    pts: poly.closed ? poly.pts.concat([poly.pts[0]]) : poly.pts
  }));
}
function cut(s, x, y, r) {
  const pts = s.pts.length > 1 ? densify(s.pts, Math.max(0.5, r / 3)) : s.pts;
  const out = []; let run = [];
  const flush = () => {
    if (run.length > 1) out.push({ t: s.t, color: s.color, size: s.size, pts: run });
    run = [];
  };
  for (const q of pts) {
    if (Math.hypot(q[0] - x, q[1] - y) <= r) flush(); else run.push(q);
  }
  flush();
  return out;
}
function eraseAt(p, x, y, st) {
  if (S.eraserMode === 'object') {
    const kept = p.objs.filter((o) => !hits(o, x, y));
    if (kept.length !== p.objs.length) { p.objs = kept; st.changed = true; }
    return;
  }
  const r = eraserRadius(), out = [];
  let changed = false;
  for (const o of p.objs) {
    if (!hits(o, x, y, r)) { out.push(o); continue; }
    changed = true;
    for (const s of toStrokes(o)) out.push(...cut(s, x, y, r));
  }
  if (changed) { p.objs = out; st.changed = true; }
}

/* ---------- تراجع / إعادة / مسح ---------- */
function doUndo() {
  const a = S.undo.pop(); if (!a) return;
  a.p.objs = a.before.slice(); S.redo.push(a); redraw(a.p); updateLabels();
}
function doRedo() {
  const a = S.redo.pop(); if (!a) return;
  a.p.objs = a.after.slice(); S.undo.push(a); redraw(a.p); updateLabels();
}
$('#undoBtn').addEventListener('click', doUndo);
$('#redoBtn').addEventListener('click', doRedo);
function currentPage() {
  const mid = barEl.offsetHeight + (scroller.clientHeight - barEl.offsetHeight) / 2;
  let best = null, bd = Infinity;
  for (const p of S.pages) {
    const r = p.el.getBoundingClientRect();
    const d = mid >= r.top && mid <= r.bottom ? 0 : Math.min(Math.abs(mid - r.top), Math.abs(mid - r.bottom));
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
$('#clearBtn').addEventListener('click', () => {
  const p = currentPage();
  if (!p || !p.objs.length) return;
  if (!confirm('مسح كل الكتابة في الصفحة ' + p.n + '؟')) return;
  const before = p.objs.slice(); p.objs = []; commit(p, before); redraw(p);
});

/* ---------- التكبير ---------- */
function setScale(s) {
  s = Math.max(0.4, Math.min(4, s));
  if (!S.pages.length) { S.scale = s; updateLabels(); return; }
  const ratio = scroller.scrollTop / Math.max(1, scroller.scrollHeight);
  S.scale = s;
  S.pages.forEach((p) => { layout(p); io.unobserve(p.el); io.observe(p.el); });
  scroller.scrollTop = ratio * scroller.scrollHeight;
  updateLabels();
}
// وضع «ملاءمة العرض»: يبقى عرض الصفحة مناسباً للشاشة عند تدوير الجهاز أو تغيير حجم النافذة، حتى تكبّر أنت يدوياً
let fitMode = false, lastFitW = 0;
function fitWidth() {
  if (!S.pages.length) return;
  const cs = getComputedStyle(scroller);
  const avail = scroller.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  lastFitW = scroller.clientWidth;
  setScale(avail / Math.max(...S.pages.map((p) => p.w)));
}
$('#zoomIn').addEventListener('click', () => { fitMode = false; setScale(S.scale + 0.15); });
$('#zoomOut').addEventListener('click', () => { fitMode = false; setScale(S.scale - 0.15); });
$('#fitBtn').addEventListener('click', () => { fitMode = true; fitWidth(); });
let fitTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(fitTimer);
  fitTimer = setTimeout(() => { if (fitMode && scroller.clientWidth !== lastFitW) fitWidth(); }, 200);
});
$('#fsBtn').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen();
});
let lastCurPage = null;
function updateLabels() {
  $('#zoomLbl').textContent = Math.round(S.scale * 100) + '%';
  const p = S.pages.length ? currentPage() : null;
  if (p && p !== lastCurPage) {
    if (lastCurPage && lastCurPage.th) lastCurPage.th.el.classList.remove('cur');
    lastCurPage = p;
    if (p.th) { p.th.el.classList.add('cur'); if (!thumbsEl.hidden) p.th.el.scrollIntoView({ block: 'nearest' }); }
  }
  const pi = $('#pageIn');
  if (p && document.activeElement !== pi) pi.value = p.n;     // لا نغيّر الرقم أثناء كتابتك
  pi.max = S.pages.length || '';
  $('#pageTot').textContent = '/ ' + (S.pages.length || '–');
  $('#undoBtn').disabled = !S.undo.length; $('#redoBtn').disabled = !S.redo.length;
}
scroller.addEventListener('scroll', updateLabels, { passive: true });

/* ---------- الصور المصغّرة للصفحات ---------- */
const thumbsEl = $('#thumbs');
let thumbIO = null, thumbQueue = Promise.resolve();
const thDirty = new Set(); let thRaf = 0;
function buildThumbs() {
  thumbsEl.innerHTML = ''; lastCurPage = null;
  if (thumbIO) thumbIO.disconnect();
  thumbIO = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const p = S.pages[+en.target.dataset.i];
      if (p && !p.thDone && !p.thQueued) { p.thQueued = true; thumbQueue = thumbQueue.then(() => renderThumb(p)).catch(() => {}); }
    });
  }, { root: thumbsEl, rootMargin: '400px 0px' });
  S.pages.forEach((p, i) => {
    const w = 92, h = Math.round(w * p.h / p.w);
    const d = document.createElement('div'); d.className = 'th'; d.dataset.i = i;
    const mk = (cls) => {
      const cv = document.createElement('canvas'); if (cls) cv.className = cls;
      cv.width = Math.floor(w * DPR); cv.height = Math.floor(h * DPR);
      cv.style.width = w + 'px'; cv.style.height = h + 'px';
      return cv;
    };
    const c = mk(''), o = mk('thi');
    const num = document.createElement('div'); num.className = 'thn'; num.textContent = p.n;
    d.append(c, o, num);
    d.addEventListener('click', () => { goToPage(p.n); if (phoneMQ.matches) toggleThumbs(false); });
    thumbsEl.appendChild(d);
    p.th = { el: d, c, o }; p.thDone = false; p.thQueued = false;
    thumbIO.observe(d);
  });
}
async function renderThumb(p) {
  const vp = p.page.getViewport({ scale: p.th.c.width / p.w });
  try { await p.page.render({ canvasContext: p.th.c.getContext('2d'), viewport: vp }).promise; p.thDone = true; } catch (e) {}
  drawThumbInk(p);
}
function drawThumbInk(p) {
  if (!p.th) return;
  const o = p.th.o, ctx = o.getContext('2d'), k = o.width / p.w;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, o.width, o.height);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  p.objs.forEach((obj) => drawObj(ctx, obj));
  p.th.el.classList.toggle('has', p.objs.length > 0);
}
function schedThumb(p) {
  thDirty.add(p);
  if (thRaf) return;
  thRaf = requestAnimationFrame(() => { thRaf = 0; thDirty.forEach(drawThumbInk); thDirty.clear(); });
}
function toggleThumbs(show) {
  const open = show === undefined ? thumbsEl.hidden : show;
  thumbsEl.hidden = !open;
  document.body.classList.toggle('thumbs-open', open);
  $('#thumbBtn').classList.toggle('active', open);
  try { localStorage.setItem('thumbsOpen', open ? '1' : '0'); } catch (e) {}
  if (open) {
    S.pages.forEach(drawThumbInk);
    const p = S.pages.length ? currentPage() : null;
    if (p && p.th) p.th.el.scrollIntoView({ block: 'center' });
  }
  if (fitMode) fitWidth();
  updateLabels();
}
$('#thumbBtn').addEventListener('click', () => toggleThumbs());
try { if (localStorage.getItem('thumbsOpen') === '1') toggleThumbs(true); } catch (e) {}

/* ---------- الانتقال السريع لصفحة ---------- */
function goToPage(n) {
  if (!S.pages.length) return;
  n = Math.max(1, Math.min(S.pages.length, Math.round(n) || 1));
  const p = S.pages[n - 1];
  scroller.scrollTop += p.el.getBoundingClientRect().top - (barEl.offsetHeight + 10);
  updateLabels();
}
const pageIn = $('#pageIn');
pageIn.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { goToPage(parseInt(pageIn.value, 10)); pageIn.blur(); }
  else if (e.key === 'Escape') { pageIn.blur(); updateLabels(); }
});
pageIn.addEventListener('focus', () => pageIn.select());
pageIn.addEventListener('blur', updateLabels);
$('#prevPg').addEventListener('click', () => { const p = currentPage(); if (p) goToPage(p.n - 1); });
$('#nextPg').addEventListener('click', () => { const p = currentPage(); if (p) goToPage(p.n + 1); });
scroller.addEventListener('wheel', (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault(); fitMode = false; setScale(S.scale + (e.deltaY < 0 ? 0.1 : -0.1));
}, { passive: false });

/* ---------- اللمس: تكبير/تصغير بإصبعين + تمرير بإصبع (مع زخم) ---------- */
const touches = new Map();   // pointerId -> {x, y}
const pinch = { active: false };
let pan = null, glide = 0;
const clampScale = (v) => Math.max(0.4, Math.min(4, v));
const touchPanAllowed = () => S.tool === 'hand' || S.penOnly;
const penBusy = () => S.drawing && S.drawingType !== 'touch';   // القلم يكتب الآن: نتجاهل الكف

// الصفحة الأقرب لنقطة معيّنة + موضع النقطة نسبةً إلى الصفحة (يثبّت المنطقة تحت الإصبعين أثناء التكبير)
function anchorAt(cx, cy) {
  let best = null, bd = Infinity;
  for (const p of S.pages) {
    const r = p.el.getBoundingClientRect();
    const d = cy < r.top ? r.top - cy : cy > r.bottom ? cy - r.bottom : 0;
    if (d < bd) { bd = d; best = { p, r }; if (d === 0) break; }
  }
  if (!best) return null;
  const { p, r } = best;
  return { p, fx: (cx - r.left) / r.width, fy: (cy - r.top) / r.height };
}
function applyScale(v, a, cx, cy) {
  fitMode = false;
  S.scale = clampScale(v);
  S.pages.forEach((p) => { layout(p); io.unobserve(p.el); io.observe(p.el); });
  if (a) {
    const r = a.p.el.getBoundingClientRect();
    scroller.scrollLeft += r.left + a.fx * r.width - cx;
    scroller.scrollTop += r.top + a.fy * r.height - cy;
  }
  updateLabels();
}

function startPinch() {
  const e2 = [...touches.entries()].slice(0, 2);
  const A = e2[0][1], B = e2[1][1];
  const cx = (A.x + B.x) / 2, cy = (A.y + B.y) / 2;
  Object.assign(pinch, {
    active: true, ids: [e2[0][0], e2[1][0]],
    d0: Math.max(10, Math.hypot(A.x - B.x, A.y - B.y)), s0: S.scale, k: 1,
    c0x: cx, c0y: cy, cx, cy, r0: pagesEl.getBoundingClientRect(), anchor: anchorAt(cx, cy)
  });
  pagesEl.style.transformOrigin = '0 0';
  pagesEl.style.willChange = 'transform';
  inkCancels.forEach((f) => f());          // نلغي أي خط بدأ بالإصبع الأول
  pan = null; cancelAnimationFrame(glide);
  try { e2.forEach(([id]) => scroller.setPointerCapture(id)); } catch (err) {}
}
function movePinch() {
  const A = touches.get(pinch.ids[0]), B = touches.get(pinch.ids[1]);
  if (!A || !B) return;
  const cx = (A.x + B.x) / 2, cy = (A.y + B.y) / 2;
  const v = clampScale(pinch.s0 * Math.hypot(A.x - B.x, A.y - B.y) / pinch.d0);
  const k = v / pinch.s0;
  // معاينة سلسة بالتحويل البصري؛ إعادة رسم الصفحات تتم مرة واحدة عند رفع الإصبعين
  const tx = cx - pinch.r0.left - k * (pinch.c0x - pinch.r0.left);
  const ty = cy - pinch.r0.top - k * (pinch.c0y - pinch.r0.top);
  pagesEl.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + k + ')';
  pinch.k = k; pinch.cx = cx; pinch.cy = cy;
  $('#zoomLbl').textContent = Math.round(v * 100) + '%';
}
function endPinch() {
  if (!pinch.active) return;
  pinch.active = false;
  pagesEl.style.transform = ''; pagesEl.style.transformOrigin = ''; pagesEl.style.willChange = '';
  if (Math.abs(pinch.k - 1) > 0.005) applyScale(pinch.s0 * pinch.k, pinch.anchor, pinch.cx, pinch.cy);
  else updateLabels();
  // إن بقي إصبع واحد على الشاشة نكمل التمرير به
  const rest = [...touches.entries()][0];
  if (rest && touchPanAllowed() && !S.drawing) {
    pan = { id: rest[0], x: rest[1].x, y: rest[1].y, t: performance.now(), vx: 0, vy: 0 };
  }
}
function startGlide(vx, vy) {
  cancelAnimationFrame(glide);
  let last = performance.now();
  const step = (now) => {
    const dt = Math.min(50, now - last); last = now;
    scroller.scrollBy(vx * dt, vy * dt);
    const f = Math.pow(0.95, dt / 16);
    vx *= f; vy *= f;
    if (Math.hypot(vx, vy) > 0.02) glide = requestAnimationFrame(step);
  };
  glide = requestAnimationFrame(step);
}

let sawPen = false, penTipShown = false;
window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'pen') sawPen = true; }, true);
scroller.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch' || penBusy()) return;
  cancelAnimationFrame(glide);
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  // تلميح لمن لا يملك قلماً: الإصبع لا يكتب في وضع «القلم فقط»
  if (touches.size === 1 && S.penOnly && !sawPen && !penTipShown && S.tool !== 'hand') {
    penTipShown = true;
    const msg = 'وضع «القلم فقط» مفعّل: الإصبع يمرّر الصفحة ولا يكتب. أزل علامة «القلم فقط» من قائمة ⚙️ إعدادات للكتابة بإصبعك.';
    status(msg);
    setTimeout(() => { if ($('#status').textContent === msg) status(''); }, 7000);
  }
  if (touches.size === 2 && !pinch.active) startPinch();
  else if (touches.size === 1 && touchPanAllowed() && !S.drawing) {
    pan = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), vx: 0, vy: 0 };
    try { scroller.setPointerCapture(e.pointerId); } catch (err) {}
  }
}, true);
scroller.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'touch' || !touches.has(e.pointerId)) return;
  const t = touches.get(e.pointerId); t.x = e.clientX; t.y = e.clientY;
  if (pinch.active) { movePinch(); return; }
  if (pan && pan.id === e.pointerId) {
    if (penBusy()) { pan = null; return; }
    const now = performance.now(), dt = Math.max(1, now - pan.t);
    const dx = pan.x - e.clientX, dy = pan.y - e.clientY;
    scroller.scrollBy(dx, dy);
    pan.vx = 0.7 * (dx / dt) + 0.3 * pan.vx; pan.vy = 0.7 * (dy / dt) + 0.3 * pan.vy;
    pan.x = e.clientX; pan.y = e.clientY; pan.t = now;
  }
}, true);
function touchEnd(e) {
  if (e.pointerType !== 'touch') return;
  touches.delete(e.pointerId);
  if (pinch.active && pinch.ids.includes(e.pointerId)) endPinch();
  if (pan && pan.id === e.pointerId) {
    if (e.type === 'pointerup' && performance.now() - pan.t < 80 && Math.hypot(pan.vx, pan.vy) > 0.1) startGlide(pan.vx, pan.vy);
    pan = null;
  }
}
window.addEventListener('pointerup', touchEnd, true);
window.addEventListener('pointercancel', touchEnd, true);
window.addEventListener('blur', () => { touches.clear(); pan = null; endPinch(); });

$('#fontMode').addEventListener('change', (e) => {
  S.fontMode = e.target.value;
  if (!S.raw) return;
  const keep = S.pages.map((p) => p.objs);   // نحتفظ بالكتابة عند إعادة التحميل
  loadPdf(S.raw, S.name, keep);
});

/* ---------- فتح الملفات ---------- */
async function openFile(file) {
  if (!file) return;
  const buf = new Uint8Array(await file.arrayBuffer());
  loadPdf(buf, file.name);
}
$('#openBtn').addEventListener('click', () => $('#fileInput').click());
$('#openBtn2').addEventListener('click', () => $('#fileInput').click());
$('#fileInput').addEventListener('change', (e) => { openFile(e.target.files[0]); e.target.value = ''; });
['dragenter', 'dragover'].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); document.body.classList.add('dragover'); }));
['dragleave', 'drop'].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); document.body.classList.remove('dragover'); }));

// منع قائمة المتصفح («حفظ الصورة باسم…») التي تظهر عند الضغط المطوّل أو زر القلم الجانبي فوق الصفحة
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest && e.target.closest('#scroller, #laser, #thumbs')) e.preventDefault();
});
document.addEventListener('dragstart', (e) => {
  if (e.target.closest && e.target.closest('#scroller, #thumbs')) e.preventDefault();
});
document.addEventListener('drop', (e) => openFile(e.dataTransfer.files[0]));

(async function initFromUrl() {
  const f = new URLSearchParams(location.search).get('file');
  if (!f) return;
  try {
    const res = await fetch(f, { credentials: 'include' });
    if (!res.ok) throw new Error(res.status);
    let name = f.split('/').pop().split('?')[0].split('#')[0];
    try { name = decodeURIComponent(name); } catch (e) {}
    name = name || 'document.pdf';
    document.title = name; // يظهر الاسم في التبويب فور الفتح، قبل اكتمال التحميل
    loadPdf(new Uint8Array(await res.arrayBuffer()), name);
  } catch (e) {
    alert('تعذّر تحميل الملف تلقائياً. إن كان ملفاً محلياً فعّل خيار «السماح بالوصول إلى عناوين URL للملفات» من صفحة إدارة الإضافات، أو افتحه بزر «فتح».');
  }
})();

/* ---------- الحفظ كملف PDF ---------- */
function status(msg) { const s = $('#status'); s.textContent = msg; s.hidden = !msg; }
$('#saveBtn').addEventListener('click', async () => {
  if (!S.pages.length) return;
  try {
    const EX = 2, doc = await PDFLib.PDFDocument.create();
    for (const p of S.pages) {
      status('جاري التجهيز… صفحة ' + p.n + ' / ' + S.pages.length);
      const vp = p.page.getViewport({ scale: EX });
      const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      await p.page.render({ canvasContext: ctx, viewport: vp }).promise;
      ctx.setTransform(EX, 0, 0, EX, 0, 0);
      p.objs.forEach((o) => drawObj(ctx, o));
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
      const img = await doc.embedJpg(await blob.arrayBuffer());
      doc.addPage([p.w, p.h]).drawImage(img, { x: 0, y: 0, width: p.w, height: p.h });
    }
    const bytes = await doc.save();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    a.download = S.name.replace(/\.pdf$/i, '') + '-annotated.pdf';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (e) {
    alert('تعذّر الحفظ: ' + e.message);
  }
  status('');
});

/* ---------- قلم الليزر: خط مضيء يبقى مدة ثم يتلاشى ---------- */
const laser = { cur: null, strokes: [], eh: null };
const lc = $('#laser'), lg = lc.getContext('2d');
const FADE = 600; // مدة التلاشي الأخير بالمللي ثانية
function sizeLaser() {
  lc.width = innerWidth * DPR; lc.height = innerHeight * DPR;
  lg.setTransform(DPR, 0, 0, DPR, 0, 0);
}
sizeLaser(); addEventListener('resize', sizeLaser);
// حلقة الممحاة الجزئية
function eraserRing(e) {
  if (S.tool === 'eraser') laser.eh = { x: e.clientX, y: e.clientY };
}
scroller.addEventListener('pointermove', eraserRing);
scroller.addEventListener('pointerdown', eraserRing);
scroller.addEventListener('pointerleave', () => { laser.eh = null; });
function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}
function strokePath(pts) {
  lg.beginPath();
  lg.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    lg.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
  }
  const l = pts[pts.length - 1];
  lg.lineTo(l.x, l.y);
}
function laserLoop() {
  lg.clearRect(0, 0, innerWidth, innerHeight);
  const now = performance.now();
  lg.lineCap = 'round'; lg.lineJoin = 'round';
  laser.strokes = laser.strokes.filter((s) => {
    const age = s.end ? now - s.end : 0;
    const fade = Math.min(FADE, Math.max(150, S.laserHold * 0.4)); // تلاشٍ أقصر مع المدد القصيرة
    s.a = age <= S.laserHold ? 1 : 1 - (age - S.laserHold) / fade;
    return s.a > 0;
  });
  for (const s of laser.strokes) {
    const col = s.col || (s.col = S.laserColor);
    if (s.pts.length > 1) {
      lg.shadowColor = col; lg.shadowBlur = 14 * s.a;
      lg.strokeStyle = rgba(col, s.a * 0.9); lg.lineWidth = 6;
      strokePath(s.pts); lg.stroke();
      lg.shadowBlur = 0;
      lg.strokeStyle = 'rgba(255,255,255,' + s.a * 0.85 + ')'; lg.lineWidth = 2;
      strokePath(s.pts); lg.stroke();
    }
    if (!s.end) {   // نقطة مضيئة عند رأس الخط أثناء الرسم
      const q = s.pts[s.pts.length - 1];
      const g = lg.createRadialGradient(q.x, q.y, 0, q.x, q.y, 16);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, rgba(col, 1)); g.addColorStop(1, rgba(col, 0));
      lg.fillStyle = g; lg.beginPath(); lg.arc(q.x, q.y, 16, 0, Math.PI * 2); lg.fill();
    }
  }
  if (S.tool === 'eraser' && S.eraserMode === 'part' && laser.eh) {
    lg.strokeStyle = 'rgba(30,30,30,.85)'; lg.lineWidth = 1.5; lg.setLineDash([4, 3]);
    lg.beginPath(); lg.arc(laser.eh.x, laser.eh.y, 10 + S.size * 1.5, 0, Math.PI * 2); lg.stroke(); lg.setLineDash([]);
  }
  requestAnimationFrame(laserLoop);
}
laserLoop();

/* ---------- اختصارات لوحة المفاتيح ---------- */
document.addEventListener('keydown', (e) => {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'checkbox' && e.target.type !== 'range') return;
  if (e.ctrlKey || e.metaKey) {
    const k = e.key.toLowerCase();
    if (k === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
    else if (k === 'y') { e.preventDefault(); doRedo(); }
    return;
  }
  if (e.key.toLowerCase() === 'c') { toggleCalc(); return; }
  if (e.key.toLowerCase() === 'f') { toggleThumbs(); return; }
  if (e.key.toLowerCase() === 'g') { e.preventDefault(); pageIn.focus(); return; }
  const map = { v: 'hand', p: 'pen', h: 'hl', e: 'eraser', l: 'laser', r: 'rect', o: 'ellipse', t: 'tri', a: 'arrow', s: 'star', d: 'diamond', i: 'line' };
  const t = map[e.key.toLowerCase()];
  if (t) setTool(t);
});


/* ---------- الحاسبة العلمية ---------- */
const calcEl = $('#calc'), calcIn = $('#calcIn'), calcOut = $('#calcOut'), calcHist = $('#calcHist');
let calcDeg = true, calcAns = 0, calcFresh = false, calcHistory = [];
try { calcDeg = localStorage.getItem('calcDeg') !== '0'; } catch (e) {}

// محلّل تعبيرات آمن (بدون eval): + − × ÷ ^ % ( ) والدوال والثوابت والضرب الضمني مثل 2π و3(4+5)
function calcEval(src) {
  const s = src.replace(/\s+/g, '').replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/');
  const toks = [];
  const NUM = /^(\d+\.?\d*|\.\d+)(E[+-]?\d+)?/, ID = /^(asin|acos|atan|sin|cos|tan|sqrt|ln|log|exp|abs|Ans|pi|π|e)/;
  for (let i = 0; i < s.length;) {
    const r = s.slice(i); let m;
    if ((m = r.match(NUM))) { toks.push({ t: 'n', v: parseFloat(m[0]) }); i += m[0].length; }
    else if ((m = r.match(ID))) { toks.push({ t: 'i', v: m[0] }); i += m[0].length; }
    else if ('+-*/^()%√'.includes(r[0])) { toks.push({ t: 'o', v: r[0] }); i++; }
    else throw new Error('bad');
  }
  const R = (x) => (calcDeg ? x * Math.PI / 180 : x), D = (x) => (calcDeg ? x * 180 / Math.PI : x);
  const clean = (x) => (Math.abs(x) < 1e-12 ? 0 : x);
  const F = {
    sin: (x) => clean(Math.sin(R(x))), cos: (x) => clean(Math.cos(R(x))),
    tan: (x) => ((calcDeg && Math.abs((x - 90) % 180) < 1e-9) ? NaN : clean(Math.tan(R(x)))),
    asin: (x) => D(Math.asin(x)), acos: (x) => D(Math.acos(x)), atan: (x) => D(Math.atan(x)),
    sqrt: Math.sqrt, ln: Math.log, log: Math.log10, exp: Math.exp, abs: Math.abs
  };
  let p = 0;
  const peek = () => toks[p], isOp = (t, v) => t && t.t === 'o' && t.v === v;
  const startsOperand = (t) => t && (t.t === 'n' || t.t === 'i' || isOp(t, '(') || isOp(t, '√'));
  function expr() {
    let v = term();
    while (isOp(peek(), '+') || isOp(peek(), '-')) { const o = toks[p++].v; const r = term(); v = o === '+' ? v + r : v - r; }
    return v;
  }
  function term() {
    let v = unary();
    for (;;) {
      const t = peek();
      if (isOp(t, '*') || isOp(t, '/')) { p++; const r = unary(); v = t.v === '*' ? v * r : v / r; }
      else if (startsOperand(t)) v = v * unary();   // ضرب ضمني
      else return v;
    }
  }
  function unary() {
    const t = peek();
    if (isOp(t, '-') || isOp(t, '+')) { p++; const v = unary(); return t.v === '-' ? -v : v; }
    return power();
  }
  function power() {
    const b = postfix();
    if (isOp(peek(), '^')) { p++; return Math.pow(b, unary()); }
    return b;
  }
  function postfix() {
    let v = primary();
    while (isOp(peek(), '%')) { p++; v /= 100; }
    return v;
  }
  function primary() {
    const t = toks[p++];
    if (!t) throw new Error('end');
    if (t.t === 'n') return t.v;
    if (isOp(t, '(')) { const v = expr(); if (isOp(peek(), ')')) p++; return v; }   // القوس الناقص يُغلق تلقائياً
    if (isOp(t, '√')) return Math.sqrt(primary());
    if (t.t === 'i') {
      if (t.v === 'pi' || t.v === 'π') return Math.PI;
      if (t.v === 'e') return Math.E;
      if (t.v === 'Ans') return calcAns;
      if (!isOp(peek(), '(')) throw new Error('fn');
      p++; const v = expr(); if (isOp(peek(), ')')) p++;
      return F[t.v](v);
    }
    throw new Error('bad');
  }
  const v = expr();
  if (p < toks.length || !isFinite(v)) throw new Error('bad');
  return Number(v.toPrecision(12));
}
function calcFmt(v) {
  if (v !== 0 && (Math.abs(v) >= 1e12 || Math.abs(v) < 1e-6)) return v.toExponential().replace('e+', '×10^').replace('e-', '×10^-');
  return String(v);
}
const CALC_KEYS = [
  ['sin', 'sin(', 'fn'], ['cos', 'cos(', 'fn'], ['tan', 'tan(', 'fn'], ['ln', 'ln(', 'fn'], ['log', 'log(', 'fn'],
  ['sin⁻¹', 'asin(', 'fn'], ['cos⁻¹', 'acos(', 'fn'], ['tan⁻¹', 'atan(', 'fn'], ['√', '√(', 'fn'], ['x²', '^2', 'fn'],
  ['π', 'π', 'fn'], ['e', 'e', 'fn'], ['(', '(', 'op'], [')', ')', 'op'], ['⌫', 'back', 'clr'],
  ['7', '7'], ['8', '8'], ['9', '9'], ['÷', '÷', 'op'], ['C', 'clear', 'clr'],
  ['4', '4'], ['5', '5'], ['6', '6'], ['×', '×', 'op'], ['xʸ', '^', 'op'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['−', '−', 'op'], ['Ans', 'Ans', 'fn'],
  ['0', '0'], ['.', '.'], ['×10ˣ', '×10^', 'op'], ['+', '+', 'op'], ['=', 'eq', 'eq']
];
function calcPreview() {
  calcOut.className = '';
  const src = calcIn.value.trim();
  if (!src) { calcOut.textContent = ''; return; }
  try { const v = calcEval(src); calcOut.textContent = /^[\d.]+$/.test(src) ? '' : '= ' + calcFmt(v); } catch (e) { calcOut.textContent = ''; }
}
function calcInsert(text) {
  if (text === 'back') {
    const a = calcIn.selectionStart, b = calcIn.selectionEnd, val = calcIn.value;
    if (a !== b) { calcIn.value = val.slice(0, a) + val.slice(b); calcIn.setSelectionRange(a, a); }
    else if (a > 0) {
      const m = val.slice(0, a).match(/(asin\(|acos\(|atan\(|sin\(|cos\(|tan\(|ln\(|log\(|exp\(|abs\(|sqrt\(|Ans)$/);
      const n = m ? m[0].length : 1;
      calcIn.value = val.slice(0, a - n) + val.slice(a); calcIn.setSelectionRange(a - n, a - n);
    }
  } else if (text === 'clear') { calcIn.value = ''; calcOut.textContent = ''; calcOut.className = ''; }
  else if (text === 'eq') { calcEquals(); return; }
  else {
    const pre = (calcFresh && !calcIn.value && /^[+−×÷^%]/.test(text)) ? 'Ans' : '';   // متابعة الحساب من النتيجة السابقة
    const a = calcIn.selectionStart, b = calcIn.selectionEnd;
    calcIn.value = pre + calcIn.value.slice(0, a) + text + calcIn.value.slice(b);
    const pos = pre.length + a + text.length;
    calcIn.setSelectionRange(pos, pos);
  }
  calcFresh = false;
  calcIn.focus({ preventScroll: true });
  calcPreview();
}
function calcRenderHist() {
  calcHist.innerHTML = '';
  calcHistory.forEach((h) => {
    const d = document.createElement('div');
    d.textContent = h.e + ' = ' + h.r; d.title = 'اضغط لإدراج النتيجة';
    d.addEventListener('click', () => calcInsert(h.r));
    calcHist.appendChild(d);
  });
}
function calcEquals() {
  const src = calcIn.value.trim();
  if (!src) return;
  try {
    const v = calcEval(src), r = calcFmt(v);
    calcAns = v; calcHistory.unshift({ e: src, r, v }); calcHistory = calcHistory.slice(0, 4); calcRenderHist();
    calcIn.value = ''; calcFresh = true;
    calcOut.textContent = r; calcOut.className = 'final';
  } catch (e) {
    calcOut.textContent = 'خطأ في الصيغة'; calcOut.className = 'err';
  }
  calcIn.focus({ preventScroll: true });
}
function toggleCalc(show) {
  const open = show === undefined ? calcEl.hidden : show;
  calcEl.hidden = !open;
  if (open) calcIn.focus({ preventScroll: true });
}
const calcGrid = $('#calcGrid');
CALC_KEYS.forEach(([label, ins, cls]) => {
  const b = document.createElement('button');
  b.textContent = label; if (cls) b.className = cls;
  b.addEventListener('mousedown', (e) => e.preventDefault());     // لا نسرق التركيز من خانة الإدخال
  b.addEventListener('click', () => calcInsert(ins));
  calcGrid.appendChild(b);
});
const angleBtn = $('#calcAngle');
const syncAngle = () => { angleBtn.textContent = calcDeg ? 'DEG' : 'RAD'; };
angleBtn.addEventListener('click', () => {
  calcDeg = !calcDeg; syncAngle();
  try { localStorage.setItem('calcDeg', calcDeg ? '1' : '0'); } catch (e) {}
  calcPreview(); calcIn.focus({ preventScroll: true });
});
syncAngle();
$('#calcClose').addEventListener('click', () => toggleCalc(false));
$('#calcBtn').addEventListener('click', () => toggleCalc());
calcIn.addEventListener('input', () => { calcFresh = false; calcPreview(); });
calcIn.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); calcEquals(); }
  else if (e.key === 'Escape') toggleCalc(false);
  else if (e.key === 'ArrowUp' && calcHistory.length) { e.preventDefault(); calcIn.value = calcHistory[0].e; calcPreview(); }
});
// سحب النافذة من شريطها العلوي (ماوس أو لمس)
(function () {
  const head = $('#calcHead'); let d = null;
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = calcEl.getBoundingClientRect();
    d = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    head.setPointerCapture(e.pointerId);
  });
  head.addEventListener('pointermove', (e) => {
    if (!d) return;
    const x = Math.max(0, Math.min(innerWidth - 60, e.clientX - d.dx));
    const y = Math.max(0, Math.min(innerHeight - 40, e.clientY - d.dy));
    calcEl.style.left = x + 'px'; calcEl.style.top = y + 'px'; calcEl.style.bottom = 'auto';
  });
  const stop = () => { d = null; };
  head.addEventListener('pointerup', stop); head.addEventListener('pointercancel', stop);
})();

updateLabels();
window.__qalamReady = true;
})();
