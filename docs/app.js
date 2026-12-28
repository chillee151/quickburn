import * as L from './lp2.js';
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const F = L.FIELD_MM;

// ---- materials. Settings are per kind of artwork, because the laser burns photos and solid shapes differently.
// These are cautious starting guesses, not measured on an LP2. The scrap test replaces them.
const MATS = {
  wood: { name: 'Wood', bg: '#d9ae74', ink: '#3b1d0a', photo: [100, 25], solid: [60, 20], grid: { power: [80, 60, 40], depth: [70, 40, 20, 10] } }, // an LP2 owner's usual setting for logos on wooden bowls is 60 and 70; this starts lower
  card: { name: 'Cardboard', bg: '#c99a63', ink: '#40210d', photo: [100, 10], solid: [50, 1] },
  leather: { name: 'Leather', bg: '#a8683c', ink: '#2a1207', photo: [100, 15], solid: [70, 1] },
  cork: { name: 'Cork', bg: '#c79663', ink: '#3a1c0b', photo: [100, 15], solid: [100, 1] },
  slate: { name: 'Slate', bg: '#454a50', ink: '#dcdfe1', photo: [100, 50], solid: [100, 5] },
  metal: { name: 'Painted metal', bg: '#22242a', ink: '#e8e8e8', photo: [100, 50], solid: [100, 5] },
  other: { name: 'Something else', bg: '#e9e2d4', ink: '#2b211a', photo: [100, 15], solid: [50, 1] },
};
const GRID = { photo: { power: [100, 70, 40], depth: [60, 30, 15, 5] }, solid: { power: [100, 60, 30], depth: [10, 5, 2, 1] } };
const gridFor = () => (kind === 'solid' && MATS[doc.mat].grid) || GRID[kind];
const LABEL = { photo: 'Photos', solid: 'Logos and text' };

// ---- saved state
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const prefs = { pace: L.SAFE_PACE, rate: 0, turn: false, align: true, plain: false, ...load('qb-prefs', {}) };
const tuned = load('qb-mats', {});
const BLANK = { items: [], mat: 'wood', detail: 'normal', passes: 1, round: 0 };
let doc = { ...BLANK };
const VERSION = '1.1', problems = load('qb-problems', []); // the last few error messages, kept on the phone for the feedback form
const took = load('qb-took', {}); // measured engraving times, by artwork and settings
let sel = null, history = [], images = new Map();
// Fine detail puts twice as many rows in the same space, so it needs its own, gentler setting.
const slot = (kind, detail = doc.detail) => (detail === 'fine' ? kind + '-fine' : kind);
const setting = kind => { const [p, d] = MATS[doc.mat][kind], fine = doc.detail === 'fine'; return tuned[doc.mat]?.[slot(kind)] ?? { power: fine ? Math.max(20, Math.round(p / 10) * 5) : p, depth: d, from: 'guess' }; };

// Designs live in IndexedDB, since pictures soon outgrow localStorage.
const db = new Promise((ok, no) => { const r = indexedDB.open('quickburn', 1); r.onupgradeneeded = () => r.result.createObjectStore('designs'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); db.catch(() => {});
const store = async (mode, fn) => { const t = (await db).transaction('designs', mode), r = fn(t.objectStore('designs')); return new Promise((ok, no) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); };
const item = () => doc.items.find(i => i.id === sel);

function mark() { const s = JSON.stringify(doc); if (history.at(-1) !== s) { history.push(s); if (history.length > 40) history.shift(); } }
let saveT; const persist = () => { clearTimeout(saveT); saveT = setTimeout(() => store('readwrite', s => s.put({ doc: structuredClone(doc) }, 'current')).catch(() => note('This phone has no room to keep the design if Chrome closes.')), 250); };

let noteT;
function note(msg, bad = false) { if (msg && bad) { problems.push(`${new Date().toLocaleString()}: ${msg}`); problems.splice(0, problems.length - 12); save('qb-problems', problems); } clearTimeout(noteT); $('note').hidden = !msg; $('note').textContent = msg ?? ''; $('note').classList.toggle('bad', bad); if (msg) scrollTo({ top: 0 }); if (msg && !bad) noteT = setTimeout(() => note(), 7000); }

// ---- artwork to dots
const work = document.createElement('canvas'), wx = work.getContext('2d', { willReadFrequently: true });
function measure(it) {
  wx.setTransform(1, 0, 0, 1, 0, 0); wx.font = `${it.bold ? 700 : 400} 100px ${it.font}`;
  const lines = (it.text || ' ').split('\n');
  return { lines, w: Math.max(10, ...lines.map(l => { const m = wx.measureText(l); return Math.max(m.width, m.actualBoundingBoxRight + Math.max(0, m.actualBoundingBoxLeft)); })), h: lines.length * 118 };
}
const fit = it => { if (it.type === 'text') { const m = measure(it); it.h = it.w * m.h / m.w; } };
function corners(it) { const c = Math.cos(it.r), s = Math.sin(it.r); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const x = a * it.w / 2, y = b * it.h / 2; return [it.x + x * c - y * s, it.y + x * s + y * c]; }); }
const box = pts => { const x = pts.map(p => p[0]), y = pts.map(p => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
function drawItem(c, it) {
  if (it.type === 'photo') { const im = images.get(it.src); if (im) c.drawImage(im, -it.w / 2, -it.h / 2, it.w, it.h); return; }
  const m = measure(it), k = it.w / m.w;
  c.save(); c.scale(k, k); c.font = `${it.bold ? 700 : 400} 100px ${it.font}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = '#000';
  m.lines.forEach((l, i) => c.fillText(l, 0, -m.h / 2 + i * 118 + 90)); c.restore();
}
const styleOf = it => (it.type === 'photo' && it.style === 'photo' ? 'photo' : 'solid'); // a drawing burns the same way as a logo
const cache = new Map();
/** Shaded pen drawings: each dot is compared with the area around it, so strokes show up on dark and light parts alike. */
function inkLines(g, dots, w, h, perMm, tone) {
  const r = Math.round(perMm * .8), W = w + 1, sum = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) { row += g[y * w + x]; sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row; }
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
    dots[i] = g[i] < clamp(mean * .92 - .02, .16, .72) + tone / 400 ? 1 : 0;
  }
  const was = dots.slice(); // drop lone specks, which only make dirt on wood
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (was[i]) { let n = 0; for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) n += was[b * w + a]; if (n < 3) dots[i] = 0; }
}
/** One item as dots on the field grid. */
function dotsOf(it, d) {
  const key = JSON.stringify([it.type, it.x, it.y, it.w, it.h, it.r, it.style, it.tone, it.inv, it.text, it.font, it.bold, it.src?.length, it.id, d.px]);
  if (cache.has(key)) return cache.get(key);
  const n = F * d.perMm, b = box(corners(it)).map(v => v * d.perMm);
  const x0 = clamp(Math.floor(b[0]), 0, n), y0 = clamp(Math.floor(b[1]), 0, n), w = clamp(Math.ceil(b[2]), 0, n) - x0, h = clamp(Math.ceil(b[3]), 0, n) - y0;
  if (w < 1 || h < 1) return null;
  work.width = w; work.height = h;
  // In steps, because one big shrink of a phone photo looks rough.
  wx.setTransform(1, 0, 0, 1, 0, 0); wx.imageSmoothingQuality = 'high';
  const co = Math.cos(it.r) * d.perMm, si = Math.sin(it.r) * d.perMm;
  wx.setTransform(co, si, -si, co, it.x * d.perMm - x0, it.y * d.perMm - y0);
  drawItem(wx, it);
  const px = wx.getImageData(0, 0, w, h).data, g = new Float32Array(w * h), photo = styleOf(it) === 'photo';
  const lo = photo ? it.lo : 0, span = photo ? Math.max(30, it.hi - it.lo) : 255, gam = 2 ** (-(it.tone ?? 0) / 60);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) {
    const a = px[j + 3] / 255; if (!a) { g[i] = 1; continue; }
    let v = clamp(((px[j] * .299 + px[j + 1] * .587 + px[j + 2] * .114) - lo) / span, 0, 1);
    if (it.inv) v = 1 - v;
    v = photo ? v ** (1 / gam) : v - (it.tone ?? 0) / 250;
    g[i] = v * a + (1 - a);
  }
  const dots = new Uint8Array(w * h);
  if (it.style === 'drawing') inkLines(g, dots, w, h, d.perMm, it.tone ?? 0);
  else if (!photo) for (let i = 0; i < g.length; i++) dots[i] = g[i] < .5 ? 1 : 0;
  else for (let y = 0; y < h; y++) { // Floyd-Steinberg, alternating direction so no diagonal streaks build up
    const dir = y & 1 ? -1 : 1;
    for (let k = 0, x = dir > 0 ? 0 : w - 1; k < w; k++, x += dir) {
      const i = y * w + x, on = g[i] < .5, e = g[i] - (on ? 0 : 1); dots[i] = on ? 1 : 0;
      const fwd = x + dir >= 0 && x + dir < w, back = x - dir >= 0 && x - dir < w;
      if (fwd) g[i + dir] += e * 7 / 16;
      if (y + 1 < h) { g[i + w] += e * 5 / 16; if (back) g[i + w - dir] += e * 3 / 16; if (fwd) g[i + w + dir] += e / 16; }
    }
  }
  const out = { w, h, x: x0, y: y0, dots };
  if (cache.size > 12) cache.delete(cache.keys().next().value);
  cache.set(key, out); return out;
}
/** Everything of one kind merged and trimmed to what actually burns. */
function maskFor(kind, detail) {
  const d = L.DETAIL[detail], n = F * d.perMm, all = new Uint8Array(n * n);
  let x0 = n, y0 = n, x1 = -1, y1 = -1, black = 0;
  for (const it of doc.items) {
    if (styleOf(it) !== kind) continue;
    const m = dotsOf(it, d); if (!m) continue;
    for (let y = 0, i = 0; y < m.h; y++) for (let x = 0, o = (m.y + y) * n + m.x; x < m.w; x++, i++, o++) if (m.dots[i] && !all[o]) {
      all[o] = 1; black++; const X = m.x + x, Y = m.y + y; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
    }
  }
  if (!black) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, dots = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) dots.set(all.subarray((y0 + y) * n + x0, (y0 + y) * n + x1 + 1), y * w);
  return { w, h, x: x0, y: y0, dots, black };
}
const turned = (m, d) => (prefs.turn ? { ...m, x: F * d.perMm - m.x - m.w, y: F * d.perMm - m.y - m.h, dots: m.dots.slice().reverse() } : m);
function toJob(mask, kind, detail, set, passes) {
  const d = L.DETAIL[detail], id = L.newId(); let m = turned(mask, d), file;
  if (kind === 'solid') file = L.runsFile(m, d, id);
  else { const packed = !prefs.plain && (!laser || L.takesPacked(laser.firmware)); if (packed && prefs.align) m = L.alignRows(m, d); file = L.imageFile(m, d, id, packed); }
  return { id, file, kind, print: L.fingerprint(file), power: set.power, depth: set.depth, passes, xMm: m.x / d.perMm, yMm: m.y / d.perMm, bitmap: kind === 'photo' };
}

// ---- the field
const cv = $('field'), cx = cv.getContext('2d'), layer = document.createElement('canvas');
let masks = {}, moving = false, S = 0, light = null;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function remask() {
  masks = { photo: maskFor('photo', 'normal'), solid: maskFor('solid', 'normal') };
  layer.width = layer.height = 1000; const lx = layer.getContext('2d'), im = lx.createImageData(1000, 1000), [r, g, b] = rgb(MATS[doc.mat].ink);
  for (const m of Object.values(masks)) if (m) for (let y = 0, i = 0; y < m.h; y++) for (let x = 0; x < m.w; x++, i++) if (m.dots[i]) im.data.set([r, g, b, 255], ((m.y + y) * 1000 + m.x + x) * 4);
  lx.putImageData(im, 0, 0);
}
function inkBox() { const ms = Object.values(masks).filter(Boolean); if (!ms.length) return null; const x = Math.min(...ms.map(m => m.x)), y = Math.min(...ms.map(m => m.y)); return { x: x / 10, y: y / 10, w: (Math.max(...ms.map(m => m.x + m.w)) - x) / 10, h: (Math.max(...ms.map(m => m.y + m.h)) - y) / 10 }; }
function handles(it) { const c = corners(it), top = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2], o = 24 / S; return { size: c[2], turn: [top[0] + Math.sin(it.r) * o, top[1] - Math.cos(it.r) * o], top }; }
function paint() {
  const r = cv.getBoundingClientRect(), q = devicePixelRatio || 1; if (cv.width !== Math.round(r.width * q)) { cv.width = Math.round(r.width * q); cv.height = Math.round(r.height * q); }
  S = Math.min(r.width, r.height) / F; const M = MATS[doc.mat], ox = (r.width - F * S) / 2;
  cx.setTransform(q, 0, 0, q, 0, 0); cx.fillStyle = M.bg; cx.fillRect(0, 0, r.width, r.height);
  cx.translate(ox, 0); cx.scale(S, S); cx.lineWidth = .6 / S; cx.strokeStyle = M.ink;
  cx.globalAlpha = .13; cx.beginPath(); for (let i = 0; i <= 100; i += 10) { cx.moveTo(i, 0); cx.lineTo(i, 100); cx.moveTo(0, i); cx.lineTo(100, i); } cx.stroke(); cx.globalAlpha = 1;
  if (moving) for (const it of doc.items) { cx.save(); cx.translate(it.x, it.y); cx.rotate(it.r); cx.globalAlpha = .75; drawItem(cx, it); cx.restore(); }
  else { cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high'; cx.drawImage(layer, 0, 0, 100, 100); }
  if (doc.round) { cx.beginPath(); cx.arc(50, 50, doc.round / 2, 0, 7); cx.lineWidth = 2 / S; cx.strokeStyle = M.ink; cx.setLineDash([7 / S, 5 / S]); cx.stroke(); cx.setLineDash([]); cx.beginPath(); cx.moveTo(48.5, 50); cx.lineTo(51.5, 50); cx.moveTo(50, 48.5); cx.lineTo(50, 51.5); cx.lineWidth = 1 / S; cx.stroke(); }
  const it = item();
  if (it) {
    const c = corners(it), h = handles(it), path = () => { cx.beginPath(); c.forEach((p, i) => cx[i ? 'lineTo' : 'moveTo'](...p)); cx.closePath(); cx.moveTo(...h.top); cx.lineTo(...h.turn); };
    cx.lineWidth = 4 / S; cx.strokeStyle = '#1d1c29'; path(); cx.stroke(); cx.lineWidth = 2 / S; cx.strokeStyle = '#ff8a1f'; path(); cx.stroke();
    for (const p of [h.size, h.turn]) { cx.beginPath(); cx.arc(...p, 10 / S, 0, 7); cx.fillStyle = '#ff8a1f'; cx.fill(); cx.lineWidth = 2.5 / S; cx.strokeStyle = '#1d1c29'; cx.stroke(); }
    if (moving && (it.x === 50 || it.y === 50)) { cx.lineWidth = 1.5 / S; cx.strokeStyle = '#ff8a1f'; cx.beginPath(); if (it.x === 50) { cx.moveTo(50, 0); cx.lineTo(50, 100); } if (it.y === 50) { cx.moveTo(0, 50); cx.lineTo(100, 50); } cx.stroke(); }
    $('size').textContent = `${it.w.toFixed(1)} × ${it.h.toFixed(1)} mm`;
  } else $('size').textContent = '';
}

let refresh = function ({ keepText } = {}) {
  doc.items.forEach(fit); remask(); paint(); persist();
  const it = item(), ph = it?.type === 'photo';
  $('empty').hidden = !!doc.items.length; $('item').hidden = !it; $('textbox').hidden = ph; $('photobox').hidden = !ph;
  $('undo').disabled = !history.length; $('del').disabled = $('centre').disabled = !it;
  if (it) { if (document.activeElement !== $('wide')) $('wide').value = +it.w.toFixed(1); if (ph) { press('style', it.style); $('tone').value = it.tone; $('inv').checked = it.inv; } else { if (!keepText) $('txt').value = it.text; $('font').value = it.font; $('bold').checked = it.bold; } }
  press('detail', doc.detail); if (document.activeElement !== $('passes')) $('passes').value = doc.passes;
  if (document.activeElement !== $('round')) $('round').value = doc.round || ''; $('keep').disabled = !doc.items.length;
  materials(); estimate(); follow();
}
const press = (id, v) => { for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset.v === v); };
function materials() {
  for (const b of $('mats').children) b.setAttribute('aria-pressed', b.dataset.v === doc.mat);
  const kinds = ['photo', 'solid'].filter(k => masks[k] || (!masks.photo && !masks.solid && k === 'photo'));
  $('burns').replaceChildren(...kinds.map(kind => {
    const s = setting(kind), el = document.createElement('div'); el.className = 'burn';
    el.innerHTML = `<p><b></b><small></small></p><label class="sl"><span></span><input type="range" min="5" max="100" step="5"></label><label class="sl"><span></span><input type="range" min="0" max="100"></label>`;
    const [title, how] = el.firstChild.children, [pl, dl] = el.querySelectorAll('.sl');
    const show = () => { const v = setting(kind); how.textContent = { guess: 'Starting guess. Test on scrap first.', test: 'From your scrap test', hand: 'Your own setting' }[v.from]; pl.firstChild.textContent = `Power ${v.power}%`; dl.firstChild.textContent = `Depth ${v.depth}`; };
    title.textContent = LABEL[kind]; // the depth slider is finer at the low end, where most work happens
    pl.lastChild.value = s.power; dl.lastChild.value = Math.sqrt((s.depth - 1) / 99) * 100;
    pl.lastChild.oninput = dl.lastChild.oninput = () => { remember(kind, +pl.lastChild.value, Math.round(1 + 99 * (dl.lastChild.value / 100) ** 2), 'hand'); show(); estimate(); };
    show(); return el;
  }));
}
function remember(kind, power, depth, from) { (tuned[doc.mat] ??= {})[slot(kind)] = { power, depth, from }; save('qb-mats', tuned); }

const clock = s => (s < 55 ? `${Math.max(1, Math.round(s / 5) * 5)} sec` : s < 3600 ? `${Math.round(s / 60 * 2) / 2} min` : `${(s / 3600).toFixed(1)} hours`);
const makeJobs = () => ['photo', 'solid'].map(k => { const m = maskFor(k, doc.detail); return m && toJob(m, k, doc.detail, setting(k), doc.passes); }).filter(Boolean);
const runKey = jobs => jobs.map(j => [j.print, j.power, j.depth, j.passes].join('/')).join('+');
let estT; function estimate() { roughly(); clearTimeout(estT); if (doc.items.length && laser && !busy) estT = setTimeout(() => { if (busy || moving || !laser) return; const jobs = makeJobs(); if (!jobs.length) return; const t = took[runKey(jobs)], held = jobs.every(j => laser.known[j.print]); if (held) $('est').textContent = `Already on the laser, so there’s nothing to send.${t ? ` Took ${clock(t)} last time.` : ''}`; }, 350); }
function roughly() {
  if (!masks.photo && !masks.solid) { $('est').textContent = laser ? 'Add something to engrave.' : ''; return; }
  const f = L.DETAIL[doc.detail].perMm / 10, rate = Math.min(prefs.rate || Infinity, 179 / prefs.pace * 1000); let bytes = 0, burn = 0;
  if (masks.photo) { const m = masks.photo, plain = prefs.plain || (laser && !L.takesPacked(laser.firmware)); bytes += m.w * m.h * f * f / (plain ? 1 : 8); burn = L.photoSeconds({ w: m.w * f, h: m.h * f }, m.black * f * f, setting('photo').depth, doc.passes); }
  if (masks.solid) bytes += (L.runsFile(masks.solid, L.DETAIL.normal, 1).length) * f;
  $('est').textContent = `About ${clock(bytes / rate + 3)} to send` + (masks.solid ? (burn ? `, ${clock(burn)} for the photo plus the solid parts.` : '. Engraving time shows once it starts.') : `, ${clock(burn)} to engrave.`);
}

// ---- touch
const touch = new Map(); let grab = null;
const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - (r.width - F * S) / 2) / S, (e.clientY - r.top) / S]; };
const inside = (it, [x, y]) => { const c = Math.cos(-it.r), s = Math.sin(-it.r), dx = x - it.x, dy = y - it.y, pad = 6 / S; return Math.abs(dx * c - dy * s) <= it.w / 2 + pad && Math.abs(dx * s + dy * c) <= it.h / 2 + pad; };
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * S < 26;
const snapTurn = r => { const q = Math.PI / 2, n = Math.round(r / q) * q; return Math.abs(r - n) < .07 ? n : r; };
function resize(it, w) { const k = it.h / it.w; it.w = clamp(w, 2, 100); it.h = it.w * k; if (it.h > 100) { it.h = 100; it.w = 100 / k; } }
cv.addEventListener('pointerdown', e => {
  if (busy) return; cv.setPointerCapture(e.pointerId); const p = at(e); touch.set(e.pointerId, p);
  if (touch.size === 2 && item()) { const [a, b] = [...touch.values()], it = item(); mark(); grab = { how: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]), t: Math.atan2(b[1] - a[1], b[0] - a[0]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], it: { ...it } }; return; }
  if (touch.size > 1) return;
  let it = item(), how = 'move';
  if (it && near(p, handles(it).size)) how = 'size'; else if (it && near(p, handles(it).turn)) how = 'turn';
  else { it = it && inside(it, p) ? it : [...doc.items].reverse().find(i => inside(i, p)); if ((it?.id ?? null) !== sel) { sel = it?.id ?? null; refresh(); } if (!it) { grab = null; return; } }
  grab = { how, p, it: { ...it }, before: JSON.stringify(doc) };
});
cv.addEventListener('pointermove', e => {
  if (!touch.has(e.pointerId) || !grab) return; const p = at(e), it = item(), o = grab.it; touch.set(e.pointerId, p); if (!it) return;
  if (grab.how === 'pinch') { if (touch.size < 2) return; const [a, b] = [...touch.values()], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; it.w = o.w; it.h = o.h; resize(it, o.w * Math.hypot(a[0] - b[0], a[1] - b[1]) / grab.d); it.r = snapTurn(o.r + Math.atan2(b[1] - a[1], b[0] - a[0]) - grab.t); it.x = o.x + m[0] - grab.m[0]; it.y = o.y + m[1] - grab.m[1]; }
  else {
    if (!moving && Math.hypot(p[0] - grab.p[0], p[1] - grab.p[1]) * S < 4) return;
    if (grab.before) { history.push(grab.before); grab.before = null; }
    if (grab.how === 'move') { it.x = o.x + p[0] - grab.p[0]; it.y = o.y + p[1] - grab.p[1]; for (const k of ['x', 'y']) if (Math.abs(it[k] - 50) < 1.2) it[k] = 50; }
    else if (grab.how === 'size') { it.w = o.w; it.h = o.h; resize(it, o.w * Math.hypot(p[0] - o.x, p[1] - o.y) / Math.hypot(grab.p[0] - o.x, grab.p[1] - o.y)); }
    else it.r = snapTurn(Math.atan2(p[1] - o.y, p[0] - o.x) + Math.PI / 2);
  }
  it.x = clamp(it.x, 0, 100); it.y = clamp(it.y, 0, 100); moving = true; requestAnimationFrame(paint);
});
const lift = e => { if (!touch.delete(e.pointerId)) return; if (grab?.how === 'pinch' && touch.size) return; grab = null; if (moving) { moving = false; refresh(); const b = item() && box(corners(item())); if (b && (b[0] < -.2 || b[1] < -.2 || b[2] > 100.2 || b[3] > 100.2)) note('Part of this is outside the laser’s area and won’t be engraved.'); } };
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);

// ---- adding and editing
const put = it => { mark(); it.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5); doc.items.push(it); sel = it.id; refresh(); };
function add(what) { if (what === 'photo') return $('file').click(); put({ type: 'text', text: 'Your text', font: 'sans-serif', bold: true, x: 50, y: 50, w: 50, h: 12, r: 0 }); $('txt').focus(); $('txt').select(); }
document.addEventListener('click', e => { const b = e.target.closest('[data-add]'); if (b && !busy) add(b.dataset.add); });
const picture = src => new Promise((ok, no) => { if (images.has(src)) return ok(images.get(src)); const im = new Image(); im.onload = () => { images.set(src, im); ok(im); }; im.onerror = no; im.src = src; });
/** Clears lone specks of 1 to 3 pixels from flat artwork. One stray pixel off to the side would shift and shrink the whole design. */
function dust(d, w, h) {
  const ink = i => d[i * 4 + 3] > 127 && d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2] < 690; let n = 0;
  for (let i = 0; i < w * h; i++) if (ink(i)) {
    const p = [i];
    for (let k = 0; k < p.length && p.length < 4; k++) { const x = p[k] % w, y = (p[k] - x) / w; for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) { const q = b * w + a; if (ink(q) && !p.includes(q)) p.push(q); } }
    if (p.length < 4) { for (const q of p) d[q * 4] = d[q * 4 + 1] = d[q * 4 + 2] = 255; n++; }
  }
  return n;
}
/** Samsung phones can save photos as HEIC, which Chrome can't open. The reader is only downloaded when one turns up. */
async function openHeic(f) {
  const b = new Uint8Array(await f.arrayBuffer()), tag = String.fromCharCode(...b.subarray(4, 12)); if (!/^ftyp(hei|hev|mif1|msf1)/.test(tag)) throw 0;
  note('Opening a Samsung HEIC photo. The first one takes a few seconds.');
  const lib = await (await import('./heic/libheif-bundle.js')).default(), im = new lib.HeifDecoder().decode(b)[0]; if (!im) throw 0;
  const c = document.createElement('canvas'), w = c.width = im.get_width(), h = c.height = im.get_height(), x = c.getContext('2d'), out = x.createImageData(w, h);
  await new Promise((ok, no) => im.display(out, r => (r ? ok() : no(0)))); x.putImageData(out, 0, 0); im.free?.(); note(); c.naturalWidth = w; c.naturalHeight = h; return c;
}
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; const url = URL.createObjectURL(f);
  try {
    const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; }).catch(() => openHeic(f));
    // 2000 dots is the most the laser can use, so a bigger photo only wastes memory.
    const iw = im.naturalWidth || 1000, ih = im.naturalHeight || 1000, svg = f.type === 'image/svg+xml', k = svg ? 1600 / Math.max(iw, ih) : Math.min(1, 1600 / Math.max(iw, ih)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(iw * k)); c.height = Math.max(1, Math.round(ih * k)); const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
    const pic = x.getImageData(0, 0, c.width, c.height), d = pic.data, hist = new Uint32Array(256); let n = 0, clear = false;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) { clear = true; continue; } hist[Math.round(d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114)]++; n++; }
    if (!n) throw 0;
    let ends = 0; for (let i = 0; i < 256; i++) if (i < 45 || i > 210) ends += hist[i];
    if (ends / n > .9 && !svg && dust(d, c.width, c.height)) x.putImageData(pic, 0, 0);
    // Trim empty margins, so the size shown is the size of the artwork itself.
    let l = c.width, t = c.height, r = -1, b = -1; for (let y = 0, i = 0; y < c.height; y++) for (let q = 0; q < c.width; q++, i += 4) if (d[i + 3] > 127 && d[i] + d[i + 1] + d[i + 2] < 690) { if (q < l) l = q; if (q > r) r = q; if (y < t) t = y; if (y > b) b = y; }
    if (r < l) { l = t = 0; r = c.width - 1; b = c.height - 1; } const cw = r - l + 1, ch = b - t + 1, cut2 = document.createElement('canvas'); cut2.width = cw; cut2.height = ch; cut2.getContext('2d').drawImage(c, -l, -t);
    const cut = q => { let s = 0, i = 0; while (i < 255 && (s += hist[i]) < n * q) i++; return i; };
    const src = clear || svg || ends / n > .9 ? cut2.toDataURL('image/png') : cut2.toDataURL('image/jpeg', .9); await picture(src);
    // Start at a size that fits the piece: the corners of the picture touch a round piece at 85% of its width.
    const room = doc.round ? doc.round * .85 : 60 * Math.hypot(cw, ch) / Math.max(cw, ch), w = room * cw / Math.hypot(cw, ch);
    put({ type: 'photo', src, x: 50, y: 50, w, h: w * ch / cw, r: 0, lo: cut(.01), hi: cut(.99), tone: 0, inv: false, style: clear || svg || ends / n > .9 ? ((n - ends) / n > .3 ? 'drawing' : 'solid') : 'photo' });
  } catch { note(/pdf$/i.test(f.name) ? 'This is a PDF, not a picture. Save it as a PNG or JPG, then add that.' : 'That picture couldn’t be opened. Try a JPG, PNG or SVG.', true); } finally { URL.revokeObjectURL(url); }
};
const edit = (id, ev, fn, opt) => $(id).addEventListener(ev, e => { const it = item(); if (it) { fn(it, e.target); refresh(opt); } });
$('txt').addEventListener('focus', mark); for (const i of ['tone', 'wide']) $(i).addEventListener('focus', mark);
$('tone').addEventListener('pointerdown', mark);
// Typing keeps the letter height, so the text grows sideways instead of shrinking.
edit('txt', 'input', (it, t) => { const a = measure(it), k = it.w / a.w; it.text = t.value; it.w = clamp(measure(it).w * k, 2, 100); }, { keepText: true });
edit('font', 'change', (it, t) => { mark(); it.font = t.value; }); edit('bold', 'change', (it, t) => { mark(); it.bold = t.checked; });
edit('tone', 'input', (it, t) => { it.tone = +t.value; }); edit('inv', 'change', (it, t) => { mark(); it.inv = t.checked; });
edit('wide', 'input', (it, t) => { if (+t.value >= 1) resize(it, +t.value); }); $('wide').addEventListener('blur', () => refresh());
$('style').onclick = e => { const v = e.target.dataset.v, it = item(); if (v && it) { mark(); it.style = v; refresh(); } };
$('detail').onclick = e => { const v = e.target.dataset.v; if (v) { doc.detail = v; refresh(); } };
$('passes').oninput = e => { const v = Math.round(+e.target.value); if (v >= 1 && v <= 20) { doc.passes = v; estimate(); persist(); } }; $('passes').onblur = () => refresh();
$('centre').onclick = () => { const it = item(); if (it) { mark(); it.x = it.y = 50; refresh(); } };
$('round').onfocus = mark; $('round').oninput = e => { const v = +e.target.value; doc.round = v >= 5 && v <= 100 ? v : 0; paint(); persist(); }; $('round').onblur = () => { refresh(); fits(); };
/** Says so when the artwork pokes out of a round piece. */
function fits() { if (!doc.round) return true; const R2 = (doc.round * 5) ** 2; for (const m of Object.values(masks)) if (m) for (let y = 0, i = 0; y < m.h; y++) for (let x = 0; x < m.w; x++, i++) if (m.dots[i] && (m.x + x - 500) ** 2 + (m.y + y - 500) ** 2 > R2) { note(`The design is bigger than the ${doc.round} mm piece. Make it smaller or center it.`); return false; } return true; }
$('keep').onclick = async () => { sel = null; refresh(); try { const t = document.createElement('canvas'); t.width = t.height = 208; const b = inkBox() ?? { x: 0, y: 0, w: 100, h: 100 }, n = Math.max(b.w, b.h) * 1.15, x = t.getContext('2d'); x.fillStyle = MATS[doc.mat].bg; x.fillRect(0, 0, 208, 208); x.imageSmoothingQuality = 'high'; const k = 208 / n; x.drawImage(layer, (n / 2 - b.x - b.w / 2) * k, (n / 2 - b.y - b.h / 2) * k, 100 * k, 100 * k); await store('readwrite', s => s.put({ doc: structuredClone(doc), thumb: t.toDataURL('image/png') }, 'd' + Date.now())); await shelf(); note('Saved. It keeps the size, position, material and settings.'); } catch { note('This phone has no room to save the design.', true); } };
async function shelf() {
  const [keys, vals] = await Promise.all([store('readonly', s => s.getAllKeys()), store('readonly', s => s.getAll())]).catch(() => [[], []]), list = keys.map((k, i) => [k, vals[i]]).filter(([k]) => k !== 'current').reverse(); $('mine').hidden = !list.length;
  $('shelf').replaceChildren(...list.map(([k, v]) => { const w = document.createElement('div'), b = document.createElement('button'), im = new Image(), x = document.createElement('button'); im.src = v.thumb; im.alt = ''; b.append(im); b.setAttribute('aria-label', `Open saved design, ${MATS[v.doc.mat].name}`); x.className = 'x'; x.textContent = '×'; x.setAttribute('aria-label', 'Remove saved design');
    b.onclick = async () => { mark(); doc = { ...BLANK, ...structuredClone(v.doc) }; sel = null; await ready(); refresh(); scrollTo({ top: 0, behavior: 'smooth' }); };
    x.onclick = async () => { if (x.textContent === '×') { x.textContent = 'Sure?'; x.style.width = '64px'; setTimeout(() => { x.textContent = '×'; x.style.width = ''; }, 3000); return; } await store('readwrite', s => s.delete(k)); shelf(); };
    w.append(b, x); return w; }));
}
const ready = () => Promise.all(doc.items.filter(i => i.src).map(i => picture(i.src).catch(() => {})));
$('del').onclick = () => { if (item()) { mark(); doc.items = doc.items.filter(i => i.id !== sel); sel = null; refresh(); } };
$('undo').onclick = () => { const s = history.pop(); if (s) { doc = JSON.parse(s); if (!item()) sel = null; refresh(); } };
$('mats').replaceChildren(...Object.entries(MATS).map(([k, m]) => { const b = document.createElement('button'), i = document.createElement('i'); b.dataset.v = k; i.style.background = m.bg; b.append(i, m.name); b.onclick = () => { doc.mat = k; refresh(); }; return b; }));

// ---- connection
let laser = null, device = null, busy = false, wanted = false;
const connUI = (cls, text) => { $('conn').className = 'pill ' + cls; $('conn').lastElementChild.textContent = text; };
async function link() {
  const srv = await (await device.gatt.connect()).getPrimaryService(L.BLE.service), [wr, nt] = await Promise.all([srv.getCharacteristic(L.BLE.write), srv.getCharacteristic(L.BLE.notify)]);
  const l = new L.Laser({ send: b => wr.writeValueWithoutResponse(b) }, { pace: prefs.pace, known: load('qb-held-' + device.id, {}), onKnown: k => save('qb-held-' + device.id, k) });
  nt.addEventListener('characteristicvaluechanged', e => l.receive(new Uint8Array(e.target.value.buffer, e.target.value.byteOffset, e.target.value.byteLength)));
  await nt.startNotifications();
  const v = await l.hello(); if (!L.isLP2(v)) { device.gatt.disconnect(); throw new L.LaserError(`This isn’t a LaserPecker 2 (firmware ${v}), so Quickburn won’t drive it.`); }
  laser = l; $('fw').textContent = `Laser firmware ${String(v).split('').join('.')}`; connUI('on', 'Laser ready'); buttons(); estimate();
  if ((await l.status()).active) watch(l);
}
// Fast repeat taps count as one, so tapping Connect twice can't connect and then disconnect. Stop is never held back.
const taps = {};
document.addEventListener('click', e => { const id = e.target.closest('button')?.id; if (!['conn', 'outline', 'pause'].includes(id)) return; const t = performance.now(), quick = t - (taps[id] ?? -1e9) < 600; taps[id] = t; if (quick) { e.stopPropagation(); e.preventDefault(); } }, true);
let asking = false;
async function connect() {
  if (!navigator.bluetooth) return note('This browser can’t use Bluetooth. Open this page in Chrome on an Android phone or a computer.', true);
  if (asking) return; asking = true;
  try {
    device = await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'LaserPecker' }, { namePrefix: 'LP2' }], optionalServices: [L.BLE.service] });
    device.addEventListener('gattserverdisconnected', dropped); wanted = true; connUI('wait', 'Connecting'); await link(); note();
  } catch (e) {
    laser = null; wanted = false; connUI('', 'Connect laser'); buttons();
    if (e.name === 'NotFoundError') return; // the person closed the list
    device?.gatt?.disconnect(); note(e instanceof L.LaserError && e.kind !== 'silent' ? e.message : 'Couldn’t connect. Close the LaserPecker app, switch the laser off and on, and try again.', true);
  } finally { asking = false; }
}
async function dropped() {
  const was = laser; laser = null; was?.close(); lightOff(); buttons(); if (!wanted) return connUI('', 'Connect laser');
  connUI('wait', 'Reconnecting');
  for (let i = 0; i < 8 && wanted && !laser; i++) { await new Promise(r => setTimeout(r, 1000 + i * 700)); try { await link(); return; } catch { /* try again */ } }
  if (!laser) { wanted = false; connUI('', 'Connect laser'); note('Lost the laser. Stand closer, or switch it off and on, then connect again.', true); }
}
$('conn').onclick = () => { if (busy) return; if (laser) { wanted = false; device.gatt.disconnect(); } else if (!wanted) connect(); };
const report = e => note(e?.message && e instanceof L.LaserError ? e.message : `Something went wrong: ${e?.message ?? e}`, true);

// ---- outline: low-power light that follows the design as it is dragged
let lightT, showing = false, aim = 'box';
$('aim').onclick = e => { if (e.target.dataset.v) { aim = e.target.dataset.v; press('aim', aim); follow(); } };
function lightOff() { showing = false; $('aim').hidden = true; $('outline').setAttribute('aria-pressed', false); $('outline').textContent = 'Show outline'; }
function follow() { if (!showing || !laser || busy) return; clearTimeout(lightT); lightT = setTimeout(() => { let b = inkBox(); if (!b || !showing || !laser || busy) return; if (prefs.turn) b = { ...b, x: F - b.x - b.w, y: F - b.y - b.h }; if (aim === 'dot') b = doc.round ? { x: 49.95, y: 49.95, w: .1, h: .1 } : { x: b.x + b.w / 2, y: b.y + b.h / 2, w: .1, h: .1 }; laser.outline(b.x, b.y, b.w, b.h, 2)?.catch(report); }, 150); }
$('outline').onclick = async () => { if (!laser) return; if (showing) { lightOff(); return laser.outlineOff().catch(report); } if (!inkBox() || !await safe()) return; showing = true; press('aim', aim); $('aim').hidden = false; $('outline').setAttribute('aria-pressed', true); $('outline').textContent = 'Outline is on'; follow(); };

// ---- running jobs
const open = d => new Promise(r => { d.returnValue = ''; d.showModal(); d.onclose = () => r(d.returnValue); });
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { const v = e.target.closest('button[value]')?.value; if (v) d.close(v); });
let checked = false; const safe = async () => checked || (checked = await open($('safe')) === 'yes');
let wake = null; const awake = async on => { try { if (on) wake = await navigator.wakeLock?.request('screen'); else { await wake?.release(); wake = null; } } catch { /* not vital */ } };
document.addEventListener('visibilitychange', () => { if (busy && document.visibilityState === 'visible') awake(true); });
addEventListener('beforeunload', e => { if (busy) e.preventDefault(); });
function buttons() { const any = masks.photo || masks.solid; $('outline').disabled = !laser || !any; $('go').disabled = !!laser && !any; $('go').firstElementChild.textContent = laser ? 'Hold to engrave' : 'Connect laser'; $('gridgo').disabled = !laser; $('gridgo').firstElementChild.textContent = laser ? 'Hold to test' : 'Connect the laser first'; $('tune').disabled = !laser; }
function working(on) { busy = on; $('ready').hidden = on; $('busy').hidden = !on; $('conn').disabled = on; document.querySelector('main').inert = on; awake(on); if (!on) { $('bar').firstChild.style.width = 0; $('stop').disabled = false; $('stop').textContent = 'Stop'; } }
let paused = false;
function progress(started) {
  let from = 0, was = '', slept = 0;
  return p => {
    const key = p.job + p.phase; if (key !== was) { if (p.phase === 'burning' && !was.endsWith('paused')) from = performance.now(); if (p.phase === 'paused') slept = performance.now(); if (was.endsWith('paused')) from += performance.now() - slept; was = key; }
    const many = p.jobs > 1 ? ` (${p.job + 1} of ${p.jobs})` : ''; paused = p.phase === 'paused'; $('pause').textContent = paused ? 'Carry on' : 'Pause'; $('pause').disabled = p.phase === 'sending';
    if (p.part !== undefined) $('bar').firstChild.style.width = p.part * 100 + '%';
    const gone = (performance.now() - from) / 1000, left = p.part > .03 && gone > 3 ? `, about ${clock(gone / p.part - gone)} left` : '';
    $('phase').textContent = p.phase === 'sending' ? `Sending${many}. Not firing yet.` : p.phase === 'paused' ? 'Paused' : `Engraving${many}: ${Math.round(p.part * 100)}%${left}`;
  };
}
async function runJobs(make, doneText) {
  if (!laser || busy) return false; const l = laser; lightOff(); working(true); note(); let ok = false;
  $('phase').textContent = 'Getting ready'; await new Promise(r => setTimeout(r, 30));
  try { const jobs = make(), key = runKey(jobs), show = progress(); let on = 0, secs = 0; const r = await l.run(jobs, p => { const burning = p.phase === 'burning'; if (burning && !on) on = performance.now(); if (!burning && on) { secs += (performance.now() - on) / 1000; on = 0; } show(p); }); if (on) secs += (performance.now() - on) / 1000; ok = r === 'done'; if (ok) { delete took[key]; took[key] = Math.round(secs); for (const k of Object.keys(took).slice(0, -60)) delete took[k]; save('qb-took', took); } note(ok ? doneText : 'Stopped.'); navigator.vibrate?.(ok ? [200, 100, 200] : 100); }
  catch (e) { note(e.kind === 'lost' ? 'Lost the connection. If the laser is still firing, stay with it. Reconnecting so you can stop it.' : e.message, true); navigator.vibrate?.(600); }
  if (l.pace !== prefs.pace) { prefs.pace = l.pace; prefs.rate = 0; save('qb-prefs', prefs); estimate(); }
  working(false); buttons(); estimate(); if (laser && laser !== l) laser.status().then(s => s.active && watch(laser), () => {}); return ok;
}
/** Picks up a burn that is already going, for example after the connection dropped. */
async function watch(l) {
  if (busy) return; working(true); const show = progress(); note('The laser is still working. You can stop it here.');
  try { for (;;) { const s = await l.status(); if (!s.active && !s.paused) break; show({ job: 0, jobs: 1, phase: s.paused ? 'paused' : 'burning', part: s.progress / 100 }); await new Promise(r => setTimeout(r, 800)); } note('The laser is finished.'); } catch (e) { report(e); }
  working(false); buttons();
}
$('stop').onclick = async () => { if (!laser) return note('Not connected to the laser. Switch it off at the plug.', true); $('stop').disabled = true; $('stop').textContent = 'Stopping'; if (laser.uploading) $('phase').textContent = 'Cancelled. Nothing will burn. Finishing the send so the laser isn’t left waiting.'; try { await laser.stop(); } catch (e) { report(e); $('stop').disabled = false; $('stop').textContent = 'Stop'; } };
$('pause').onclick = () => { if (laser) (paused ? laser.resume() : laser.pause()).catch(() => note('The laser didn’t answer. Use Stop if you need it to stop.', true)); };

function hold(b, act) {
  const s = document.createElement('span'); s.textContent = b.textContent.trim(); b.replaceChildren(s); b.classList.add('hold'); let t;
  const down = () => { if (b.disabled || t) return; if (!laser) return connect(); b.classList.add('down'); t = setTimeout(() => { up(); act(); }, 900); }, up = () => { clearTimeout(t); t = null; b.classList.remove('down'); };
  b.addEventListener('pointerdown', down); for (const e of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) b.addEventListener(e, up);
  b.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) down(); }); b.addEventListener('keyup', up); b.addEventListener('contextmenu', e => e.preventDefault());
}
hold($('go'), async () => { if (!await safe()) return; if (!fits()) return; runJobs(makeJobs, 'Done. Let it cool before you touch it.'); });

// ---- scrap test
let kind = 'photo', choice = null;
function grid() {
  const g = gridFor(), s = setting(kind), M = MATS[doc.mat], el = $('grid'); press('kind', kind); el.replaceChildren();
  const cell = t => { const d = document.createElement('span'); d.textContent = t; el.append(d); }; cell(''); g.depth.forEach(d => cell(`Depth ${d}`));
  const top = g.power[0] * g.depth[0];
  for (const p of g.power) { cell(`${p}%`); for (const d of g.depth) { const b = document.createElement('button'); b.style.background = `color-mix(in oklab, ${M.ink} ${Math.round(20 + 80 * Math.sqrt(p * d / top))}%, ${M.bg})`; b.setAttribute('aria-label', `Power ${p}%, depth ${d}`); if (s.power === p && s.depth === d && s.from === 'test') b.className = 'pick'; b.onclick = () => { remember(kind, p, d, 'test'); grid(); materials(); estimate(); choice = [p, d]; }; el.append(b); } }
}
const testJobs = () => { const g = gridFor(), f = doc.detail === 'fine' ? 2 : 1, n = 60 * f, out = []; g.power.forEach((power, r) => g.depth.forEach((depth, c) => { const dots = new Uint8Array(n * n).fill(1); if (!r && !c) for (let y = 0; y < 17 * f; y++) for (let x = 0; x < 17 * f - y; x++) dots[y * n + x] = 0; out.push(toJob({ w: n, h: n, x: (350 + c * 80) * f, y: (390 + r * 80) * f, dots }, kind, doc.detail, { power, depth }, 1)); })); return out; };
$('test').onclick = () => { kind = masks.solid && !masks.photo ? 'solid' : 'photo'; grid(); $('tester').showModal(); };
$('kind').onclick = e => { if (e.target.dataset.v) { kind = e.target.dataset.v; grid(); } };
hold($('gridgo'), async () => { $('tester').close(); if (!await safe()) return; if (await runJobs(testJobs, 'Test done. Tap the square that looks best.')) { grid(); $('tester').showModal(); } });

// ---- settings
const paceText = () => { $('pace').textContent = prefs.pace >= L.SAFE_PACE ? 'Using the same cautious speed as LaserPecker’s own software.' : `Sending about ${(L.SAFE_PACE / prefs.pace).toFixed(1)}× faster than LaserPecker’s own software.`; };
$('more').onclick = () => { for (const k of ['turn', 'align', 'plain']) $(k).checked = prefs[k]; paceText(); buttons(); $('help').showModal(); };
for (const k of ['turn', 'align', 'plain']) $(k).onchange = e => { prefs[k] = e.target.checked; save('qb-prefs', prefs); estimate(); follow(); };
$('tune').onclick = async () => {
  if (!laser || busy) return; const l = laser, b = $('tune'); busy = true; b.disabled = true; lightOff(); awake(true);
  try { await l.outlineOff(); const r = await l.tune(p => { $('pace').textContent = `Sending blank test files, nothing fires. Trying ${(L.SAFE_PACE / p).toFixed(1)}×.`; }); Object.assign(prefs, { pace: r.pace, rate: r.rate }); save('qb-prefs', prefs); paceText(); }
  catch (e) { $('pace').textContent = e.message; } finally { busy = false; b.disabled = !laser; awake(false); estimate(); }
};

// ---- tabs and feedback
function tab(name) {
  if (showing && name !== 'engrave') { lightOff(); laser?.outlineOff().catch(report); } // its off switch is on the Engrave tab
  document.body.dataset.tab = name; for (const n of ['engrave', 'howto', 'feedback']) $(n).hidden = n !== name;
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.go === name);
  if (name === 'feedback') details(); if (name === 'engrave') paint(); scrollTo(0, 0);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) tab(b.dataset.go); });
const fb = load('qb-feedback', { how: '', when: '', text: '', wish: '' }); let shots = [];
function info() {
  const s = k => { const v = setting(k); return `power ${v.power}%, depth ${v.depth}`; }, it = doc.items.map(i => `${i.type === 'text' ? 'text' : i.style} ${i.w.toFixed(0)} × ${i.h.toFixed(0)} mm`).join(', ');
  return [`Quickburn ${VERSION}`, `Laser firmware: ${$('fw').textContent.replace('Laser firmware ', '') || 'not connected'}`, `Phone: ${navigator.userAgentData?.platform ?? ''} ${navigator.userAgent.match(/Chrome\/\d+/)?.[0] ?? navigator.userAgent}`, `Design: ${it || 'none'}`, `Material: ${MATS[doc.mat].name}, ${doc.detail} detail, ${doc.passes} pass(es)`, `Logos: ${s('solid')}. Photos: ${s('photo')}`, `Sending speed: ${(L.SAFE_PACE / prefs.pace).toFixed(1)}×`, `Recent errors: ${problems.length ? '\n' + problems.map(p => '- ' + p).join('\n') : 'none'}`].join('\n');
}
function details() { $('fbshow').textContent = info(); press('fbhow', fb.how); $('fbwhen').value = fb.when; $('fbtext').value = fb.text; $('fbwish').value = fb.wish; }
$('fbhow').onclick = e => { if (e.target.dataset.v) { fb.how = e.target.dataset.v; press('fbhow', fb.how); save('qb-feedback', fb); } };
for (const [id, k] of [['fbwhen', 'when'], ['fbtext', 'text'], ['fbwish', 'wish']]) $(id).oninput = e => { fb[k] = e.target.value; save('qb-feedback', fb); };
$('fbadd').onclick = () => $('fbfile').click();
$('fbfile').onchange = e => { shots = [...e.target.files].slice(0, 6); $('fbfiles').hidden = !shots.length; $('fbfiles').textContent = shots.length === 1 ? '1 picture added.' : `${shots.length} pictures added.`; };
$('feedback').onsubmit = async e => {
  e.preventDefault(); if (!fb.how && !fb.text.trim()) return note('Pick how it went, or write a few words first.', false);
  const text = ['Quickburn feedback', fb.how && `How it went: ${fb.how}`, fb.when && `Doing: ${fb.when}`, fb.text.trim() && `What happened: ${fb.text.trim()}`, fb.wish.trim() && `Would make it better: ${fb.wish.trim()}`, $('fbinfo').checked && `\n${info()}`].filter(Boolean).join('\n');
  const copied = await Promise.resolve(navigator.clipboard?.writeText(text)).then(() => !!navigator.clipboard, () => false), clear = () => { Object.assign(fb, { how: '', when: '', text: '', wish: '' }); save('qb-feedback', fb); shots = []; $('fbfile').value = ''; $('fbfiles').hidden = true; details(); };
  const data = shots.length && navigator.canShare?.({ files: shots }) ? { text, files: shots } : { text };
  if (!navigator.share) return note(copied ? 'Copied. Paste it into a text or email.' : 'This browser can’t share. Take a screenshot of this page instead.');
  try { await navigator.share(data); clear(); note(copied ? 'Thanks! If your words didn’t show up in the message, paste them in. They’re copied.' : 'Thanks for the feedback!'); }
  catch (err) { if (err.name !== 'AbortError') note(copied ? 'Sharing didn’t work, but your feedback is copied. Paste it into a text or email.' : 'Sharing didn’t work. Take a screenshot of this page instead.'); }
};

// ---- start
document.body.dataset.tab = 'engrave';
const rf = refresh; refresh = o => { rf(o); buttons(); };
(async () => { try { const s = await store('readonly', s => s.get('current')); if (s?.doc) doc = { ...BLANK, ...s.doc }; } catch { /* start blank */ } await ready(); refresh(); shelf(); buttons(); new ResizeObserver(() => paint()).observe(cv); if (!navigator.bluetooth) note('To run the laser, open this page in Chrome on an Android phone or a computer. You can still design here.', true); })();
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
