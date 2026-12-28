import * as L from './lp2.js';
import { toDots, study, dust, extent, kindOf, STYLES } from './art.js';
import { editPicture, sign } from './edit.js';
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const F = L.FIELD_MM;

// ---- materials. Settings are per kind of artwork, because the laser burns photos and solid shapes differently.
// These are cautious starting guesses, not measured on an LP2. Scrap tests and "How did it come out?" replace them.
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
const LABEL = { photo: 'Photos', solid: 'Logos, lines and words' };
const FONTS = [['Plain', 'sans-serif', 1], ['Classic', "'Playfair Display', serif", 1], ['Roman', "'Cinzel', serif", 1], ['Tall', "'Oswald', sans-serif", 1], ['Script', "'Great Vibes', cursive"], ['Brush', "'Pacifico', cursive"], ['Western', "'Rye', serif"], ['Typewriter', "'Special Elite', monospace"], ['Stencil', "'Stardos Stencil', serif"]];
const ICONS = {
  photo: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5M15.5 9.5h.01', text: 'M5 6V4h14v2M12 4v16M9 20h6', mark: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7.5l1.4 2.9 3.1.4-2.3 2.2.6 3.1-2.8-1.5-2.8 1.5.6-3.1-2.3-2.2 3.1-.4z', sign: 'M3 17c3-9 6-11 7-9s-4 8-2 8 4-6 6-6-1 5 1 5 3-2 6-2M3 21h18',
  ring: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16', box: 'M4 6h16v12H4z', line: 'M4 12h16', heart: 'M12 20S4 15 4 9.5A4.2 4.2 0 0 1 12 7.600a4.200 4.200 0 0 1 8 1.900C20 15 12 20 12 20z', star: 'M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1.100 5.900-5.300-2.900-5.300 2.900 1.100-5.900L3.500 9.700l5.900-.8z',
  add: 'M12 5v14M5 12h14', piece: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M4 12h16M7 10l-3 2 3 2M17 10l3 2-3 2', material: 'M12 3s6 6.500 6 11a6 6 0 0 1-12 0c0-2 1-3.500 2-4.500.500 2 1.500 2.500 2 2.500C10.500 9 11 6 12 3z', designs: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  done: 'M5 12l5 5L20 7', look: 'M12 4a8 8 0 1 0 0 16zM12 4a8 8 0 0 1 0 16', crop: 'M7 2v15h15M2 7h15v15', clean: 'M9 20h11M5 15l9-10 6 5-8 10H9z', size: 'M4 14v6h6M20 10V4h-6M4 20L20 4', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', del: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', words: 'M4 20h4L19 9l-4-4L4 16z', font: 'M4 19L10 5l6 14M6 14h8M18 12a2.500 2.500 0 1 0 0 5M20.500 11.500V17', curve: 'M3 17a9.500 9.500 0 0 1 18 0', undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3', redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h3',
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;

// ---- saved state
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const prefs = { pace: L.SAFE_PACE, rate: 0, turn: false, align: true, plain: false, solidRate: 0, ...load('qb-prefs', {}) };
const tuned = load('qb-mats', {});
const BLANK = { items: [], mat: 'wood', detail: 'normal', passes: 1, shape: 'none', round: 0, pw: 0, ph: 0, back: null };
const opened = d => { const o = { ...BLANK, ...structuredClone(d) }; if (o.round && !d.shape) o.shape = 'round'; return o; }; // designs from the first version have no shape
let doc = { ...BLANK };
const VERSION = '2.0', problems = load('qb-problems', []); // the last few error messages, kept on the phone for the feedback form
const took = load('qb-took', {}); // measured engraving times, by artwork and settings
let sel = null, past = [], future = [], images = new Map(), panel = null, aligning = false;
// Fine detail puts twice as many rows in the same space, so it needs its own, gentler setting.
const slot = (kind, detail = doc.detail) => (detail === 'fine' ? kind + '-fine' : kind);
const setting = kind => { const [p, d] = MATS[doc.mat][kind], fine = doc.detail === 'fine'; return tuned[doc.mat]?.[slot(kind)] ?? { power: fine ? Math.max(20, Math.round(p / 10) * 5) : p, depth: d, from: 'guess' }; };
function remember(kind, power, depth, from) { (tuned[doc.mat] ??= {})[slot(kind)] = { power, depth, from }; save('qb-mats', tuned); }

// Designs live in IndexedDB, since pictures soon outgrow localStorage.
const db = new Promise((ok, no) => { const r = indexedDB.open('quickburn', 1); r.onupgradeneeded = () => r.result.createObjectStore('designs'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); db.catch(() => {});
const store = async (mode, fn) => { const t = (await db).transaction('designs', mode), r = fn(t.objectStore('designs')); return new Promise((ok, no) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); };
const item = () => doc.items.find(i => i.id === sel);
const piece = () => (doc.shape === 'round' && doc.round ? { w: doc.round, h: doc.round, round: true } : doc.shape === 'rect' && doc.pw && doc.ph ? { w: doc.pw, h: doc.ph } : null);

function mark() { const s = JSON.stringify(doc); if (past.at(-1) !== s) { past.push(s); if (past.length > 40) past.shift(); } future = []; }
let saveT; const persist = () => { clearTimeout(saveT); saveT = setTimeout(() => store('readwrite', s => s.put({ doc: structuredClone(doc) }, 'current')).catch(() => note('This phone has no room to keep the design if Chrome closes.')), 250); };

let noteT;
function note(msg, bad = false) { if (msg && bad) { problems.push(`${new Date().toLocaleString()}: ${msg}`); problems.splice(0, problems.length - 12); save('qb-problems', problems); } clearTimeout(noteT); $('note').hidden = !msg; $('note').textContent = msg ?? ''; $('note').classList.toggle('bad', bad); if (msg && !bad) noteT = setTimeout(() => note(), 6000); }
$('note').onclick = () => note();

// ---- artwork to dots
const work = document.createElement('canvas'), wx = work.getContext('2d', { willReadFrequently: true });
const fontOf = it => `${it.bold ? 700 : 400} 100px ${it.font}`, SP = 4; // letters around a curve get a little extra space
function measure(it) {
  wx.setTransform(1, 0, 0, 1, 0, 0); wx.font = fontOf(it); const lines = (it.text || ' ').split('\n');
  return { lines, w: Math.max(10, ...lines.map(l => { const m = wx.measureText(l); return Math.max(m.width, m.actualBoundingBoxRight + Math.max(0, m.actualBoundingBoxLeft)); })), h: lines.length * 118 };
}
/** Letters around a circle, in units of 1/100 of the letter size. it.ls is letter size as a share of the circle's width. */
function bend(it) {
  wx.setTransform(1, 0, 0, 1, 0, 0); wx.font = fontOf(it); const t = (it.text || ' ').replace(/\n/g, ' '), chars = [...t]; let at = 0; const pos = [];
  chars.forEach((c, i) => { const a = wx.measureText(chars.slice(0, i).join('')).width, b = wx.measureText(chars.slice(0, i + 1).join('')).width; pos.push([c, (a + b) / 2 + i * SP]); at = b + i * SP; });
  let ls = it.ls, R; for (;;) { const size = it.w * ls, k = size / 100; R = it.arc === 'top' ? it.w / 2 - size * .72 : it.w / 2 - size * .04; if (at * k / R <= 5.4 || ls < .02) return { pos, len: at, k, R, size }; ls *= .95; } // long text shrinks rather than overlapping itself
}
const fit = it => { if (it.type === 'text') { if (it.arc) it.h = it.w; else { const m = measure(it); it.h = it.w * m.h / m.w; } } else if (it.type === 'shape' && (it.shape === 'line')) it.h = Math.max(it.t, .2); };
function corners(it, pad = 0) { const c = Math.cos(it.r), s = Math.sin(it.r); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const x = a * (it.w / 2 + pad), y = b * (it.h / 2 + pad); return [it.x + x * c - y * s, it.y + x * s + y * c]; }); }
const box = pts => { const x = pts.map(p => p[0]), y = pts.map(p => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
function drawItem(c, it) {
  c.fillStyle = c.strokeStyle = '#000';
  if (it.type === 'photo') {
    const im = images.get(it.src); if (!im) return; c.drawImage(im, -it.w / 2, -it.h / 2, it.w, it.h);
    if (it.soft) { c.save(); c.globalCompositeOperation = 'destination-in'; c.scale(it.w / 2, it.h / 2); const g = c.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(.62, '#000'); g.addColorStop(.82, '#0008'); g.addColorStop(1, '#0000'); c.fillStyle = g; c.fillRect(-1.1, -1.1, 2.2, 2.2); c.restore(); }
    return;
  }
  if (it.type === 'shape') {
    const w = it.w - it.t, h = it.h - it.t; c.lineWidth = it.t; c.lineJoin = 'miter'; c.beginPath();
    if (it.shape === 'ring') { c.ellipse(0, 0, w / 2, h / 2, 0, 0, 7); c.stroke(); } else if (it.shape === 'box') { c.strokeRect(-w / 2, -h / 2, w, h); } else if (it.shape === 'line') c.fillRect(-it.w / 2, -it.t / 2, it.w, it.t);
    else if (it.shape === 'heart') { c.save(); c.scale(it.w, it.h); c.moveTo(0, .5); c.bezierCurveTo(-.62, .08, -.55, -.5, -.25, -.5); c.bezierCurveTo(-.1, -.5, 0, -.38, 0, -.28); c.bezierCurveTo(0, -.38, .1, -.5, .25, -.5); c.bezierCurveTo(.55, -.5, .62, .08, 0, .5); c.fill(); c.restore(); }
    else { for (let i = 0; i < 10; i++) { const r = i % 2 ? .2 : .5, a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(Math.cos(a) * r * it.w, Math.sin(a) * r * it.h); } c.fill(); }
    return;
  }
  c.save(); c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  if (it.arc) { const b = bend(it); c.font = fontOf(it); for (const [ch, p] of b.pos) { const a = (p - b.len / 2) * b.k / b.R; c.save(); c.rotate(it.arc === 'top' ? a : -a); c.translate(0, it.arc === 'top' ? -b.R : b.R); c.scale(b.k, b.k); c.fillText(ch, 0, 0); c.restore(); } }
  else { const m = measure(it), k = it.w / m.w; c.scale(k, k); c.font = fontOf(it); m.lines.forEach((l, i) => c.fillText(l, 0, -m.h / 2 + i * 118 + 90)); }
  c.restore();
}
const kindFor = it => (it.type === 'photo' ? kindOf(it.style) : 'solid');
const cache = new Map();
/** One item as dots on the field grid. */
function dotsOf(it, d, style = it.style) {
  const key = JSON.stringify([it.type, it.x, it.y, it.w, it.h, it.r, style, it.tone, it.inv, it.soft, it.text, it.font, it.bold, it.arc, it.ls, it.shape, it.t, it.rev, it.src?.length, it.id, d.perMm]);
  if (cache.has(key)) return cache.get(key);
  const n = Math.round(F * d.perMm), b = box(corners(it, .3)).map(v => v * d.perMm);
  const x0 = clamp(Math.floor(b[0]), 0, n), y0 = clamp(Math.floor(b[1]), 0, n), w = clamp(Math.ceil(b[2]), 0, n) - x0, h = clamp(Math.ceil(b[3]), 0, n) - y0;
  if (w < 1 || h < 1) return null;
  work.width = w; work.height = h; wx.imageSmoothingQuality = 'high';
  const co = Math.cos(it.r) * d.perMm, si = Math.sin(it.r) * d.perMm, set = () => wx.setTransform(co, si, -si, co, it.x * d.perMm - x0, it.y * d.perMm - y0);
  fit(it); set(); if (it.type === 'text') { it.arc ? bend(it) : measure(it); set(); } drawTo(wx, it, set);
  const dots = toDots(wx.getImageData(0, 0, w, h).data, w, h, d.perMm, it.type === 'photo' ? { ...it, style } : { style: 'solid' }), out = { w, h, x: x0, y: y0, dots };
  if (cache.size > 24) cache.delete(cache.keys().next().value);
  cache.set(key, out); return out;
}
// Measuring text resets the shared canvas's position, so text is drawn with its measurements already taken.
const pen = document.createElement('canvas').getContext('2d');
function drawTo(c, it, set) { if (it.type !== 'text') return drawItem(c, it); pen.canvas.width = work.width; pen.canvas.height = work.height; const t = c.getTransform(); pen.setTransform(t); drawItem(pen, it); set(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(pen.canvas, 0, 0); }

/** Everything of one kind merged and trimmed to what actually burns. */
function maskFor(kind, detail) {
  const d = L.DETAIL[detail], n = F * d.perMm, parts = doc.items.filter(it => kindFor(it) === kind).map(it => dotsOf(it, d)).filter(Boolean); if (!parts.length) return null;
  const all = new Uint8Array(n * n); let x0 = n, y0 = n, x1 = -1, y1 = -1, black = 0;
  for (const m of parts) for (let y = 0, i = 0; y < m.h; y++) for (let x = 0, o = (m.y + y) * n + m.x; x < m.w; x++, i++, o++) if (m.dots[i] && !all[o]) {
    all[o] = 1; black++; const X = m.x + x, Y = m.y + y; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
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
  return { id, file, kind, print: L.fingerprint(file), power: set.power, depth: set.depth, passes, xMm: m.x / d.perMm, yMm: m.y / d.perMm, bitmap: kind === 'photo', black: mask.black };
}

// ---- the piece on screen
const cv = $('field'), cx = cv.getContext('2d'), grains = new Map(), skins = new Map();
let masks = {}, moving = false, S = 1, mid = [0, 0];
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
/** A drawn surface for each material, so the preview looks like the real thing. */
function grain(mat) {
  if (grains.has(mat)) return grains.get(mat);
  const n = 700, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n), [r, g, b] = rgb(MATS[mat].bg), wood = mat === 'wood', rows = Array.from({ length: n + 90 }, () => Math.random() - .5);
  for (let y = 0, i = 0; y < n; y++) for (let q = 0; q < n; q++, i += 4) {
    const v = wood ? (y0 => { const k = Math.floor(y0); return Math.sin(y0 * .075 + 2.2 * Math.sin(q * .0055)) * .045 + (rows[k] * (1 - y0 + k) + rows[k + 1] * (y0 - k)) * .075; })(y + 22 * Math.sin(q * .004 + 1) + 23) + (Math.random() - .5) * .03 : (Math.random() - .5) * (mat === 'metal' ? .03 : mat === 'card' ? .05 : .11);
    im.data[i] = r * (1 + v); im.data[i + 1] = g * (1 + v * 1.15); im.data[i + 2] = b * (1 + v * 1.4); im.data[i + 3] = 255;
  }
  x.putImageData(im, 0, 0); grains.set(mat, c); return c;
}
const tint = (m, col) => { const c = document.createElement('canvas'); c.width = m.w; c.height = m.h; const x = c.getContext('2d'), im = x.createImageData(m.w, m.h), u = new Uint32Array(im.data.buffer), [r, g, b] = rgb(col), v = (255 << 24 | b << 16 | g << 8 | r) >>> 0; for (let i = 0; i < u.length; i++) if (m.dots[i]) u[i] = v; x.putImageData(im, 0, 0); return c; };
/** Each item as it will look burnt, kept as a picture so dragging it is instant. */
function skin(it, d = L.DETAIL[doc.detail]) {
  const m = dotsOf(it, d); if (!m) { skins.delete(it.id); return; } const had = skins.get(it.id); if (had?.m === m && had.mat === doc.mat) return;
  const c = tint(m, MATS[doc.mat].ink), glow = document.createElement('canvas'); glow.width = m.w; glow.height = m.h; const g = glow.getContext('2d'); if ('filter' in g) { g.filter = `blur(${d.perMm * .22}px)`; g.drawImage(c, 0, 0); }
  skins.set(it.id, { m, mat: doc.mat, c, glow, red: null, at: { x: it.x, y: it.y, w: it.w, r: it.r }, k: 1 / d.perMm });
}
function remask() { for (const k of skins.keys()) if (!doc.items.some(i => i.id === k)) skins.delete(k); doc.items.forEach(it => skin(it)); masks = { photo: maskFor('photo', doc.detail), solid: maskFor('solid', doc.detail) }; }
function inkBox() { const f = L.DETAIL[doc.detail].perMm, ms = Object.values(masks).filter(Boolean); if (!ms.length) return null; const x = Math.min(...ms.map(m => m.x)), y = Math.min(...ms.map(m => m.y)); return { x: x / f, y: y / f, w: (Math.max(...ms.map(m => m.x + m.w)) - x) / f, h: (Math.max(...ms.map(m => m.y + m.h)) - y) / f }; }
const outline = (c, p) => { c.beginPath(); if (p.round) c.arc(50, 50, p.w / 2, 0, 7); else c.rect(50 - p.w / 2, 50 - p.h / 2, p.w, p.h); };
/** Draws the piece with everything on it, in millimeters. Used for the screen and for the saved pictures. */
function scene(c, px, view) {
  const p = piece() ?? { w: F, h: F }, back = doc.back && images.get(doc.back.src);
  if (back) { const b = doc.back; c.save(); c.translate(b.x, b.y); c.rotate(b.r); c.drawImage(back, -b.w / 2, -b.h / 2, b.w, b.h); c.restore(); if (!aligning) { c.save(); c.beginPath(); c.rect(...view); if (p.round) c.arc(50, 50, p.w / 2, 0, 7); else c.rect(50 - p.w / 2, 50 - p.h / 2, p.w, p.h); c.fillStyle = '#1d1c2999'; c.fill('evenodd'); c.restore(); } }
  else { c.save(); c.shadowColor = '#000a'; c.shadowBlur = 14 * (devicePixelRatio || 1); c.fillStyle = MATS[doc.mat].bg; outline(c, p); c.fill(); c.restore(); c.save(); outline(c, p); c.clip(); c.drawImage(grain(doc.mat), 0, 0, F, F); if (p.round) { const g = c.createRadialGradient(50, 50, p.w * .4, 50, 50, p.w / 2); g.addColorStop(0, '#0000'); g.addColorStop(.93, '#0000001a'); g.addColorStop(1, '#00000059'); c.fillStyle = g; c.fillRect(0, 0, F, F); } c.restore(); }
  if (aligning) { outline(c, p); c.lineWidth = 3 * px; c.strokeStyle = '#1d1c29'; c.stroke(); c.setLineDash([9 * px, 7 * px]); c.strokeStyle = '#fff'; c.stroke(); c.setLineDash([]); return; }
  const lay = pick => { for (const it of doc.items) { const s = skins.get(it.id); if (!s) continue; c.save(); c.translate(it.x, it.y); c.rotate(it.r - s.at.r); const k = it.w / s.at.w; c.scale(k, k); c.translate(-s.at.x, -s.at.y); pick(s, s.m.x * s.k, s.m.y * s.k, s.m.w * s.k, s.m.h * s.k); c.restore(); } };
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  // Anything off the edge of the piece shows in red, because it would burn the table.
  c.save(); c.beginPath(); c.rect(...view); if (p.round) c.arc(50, 50, p.w / 2, 0, 7); else c.rect(50 - p.w / 2, 50 - p.h / 2, p.w, p.h); c.clip('evenodd'); lay((s, ...a) => c.drawImage(s.red ??= tint(s.m, '#ff4a3d'), ...a)); c.restore();
  c.save(); outline(c, p); c.clip(); c.globalAlpha = .4; lay((s, ...a) => c.drawImage(s.glow, ...a)); c.globalAlpha = .93; lay((s, ...a) => c.drawImage(s.c, ...a)); c.restore();
}
function handles(it) { const o = 24 / S, c = corners(it), t = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2]; return { size: c[2], del: c[0], turn: [t[0] + Math.sin(it.r) * o, t[1] - Math.cos(it.r) * o], top: t }; }
function paint() {
  const r = cv.getBoundingClientRect(), q = devicePixelRatio || 1; if (!r.width || !r.height) return; const W = Math.round(r.width * q), H = Math.round(r.height * q); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const p = piece() ?? { w: F, h: F }; if (!moving) { // the view holds still during a drag
    let v = [50, 50, p.w * 1.1 + 2, p.h * 1.1 + 2]; const it = item();
    if (it && !piece() && !aligning) { const b = box(corners(it)), w = Math.min(100, Math.max(24, (b[2] - b[0]) * 1.3)), h = Math.min(100, Math.max(16, (b[3] - b[1]) * 1.3 + 8)); if (w < 92 && h < 92) v = [clamp((b[0] + b[2]) / 2, w / 2, 100 - w / 2), clamp((b[1] + b[3]) / 2 - 2, h / 2, 100 - h / 2), w, h]; } // with no piece set, zoom in on what's being edited
    S = Math.min(r.width / v[2], r.height / v[3]); mid = [r.width / 2 - (v[0] - 50) * S, r.height / 2 - (v[1] - 50) * S];
  }
  cx.setTransform(q, 0, 0, q, 0, 0); cx.fillStyle = '#2a2838'; cx.fillRect(0, 0, r.width, r.height); cx.translate(...mid); cx.scale(S, S); cx.translate(-50, -50);
  scene(cx, 1 / S, [50 - mid[0] / S, 50 - mid[1] / S, r.width / S, r.height / S]);
  const it = !aligning && !busy && item();
  if (it) {
    if (moving && (it.x === 50 || it.y === 50)) { cx.lineWidth = 1.5 / S; cx.strokeStyle = '#ff8a1f'; cx.beginPath(); if (it.x === 50) { cx.moveTo(50, 50 - p.h / 2); cx.lineTo(50, 50 + p.h / 2); } if (it.y === 50) { cx.moveTo(50 - p.w / 2, 50); cx.lineTo(50 + p.w / 2, 50); } cx.stroke(); }
    const c = corners(it, 3 / S), h = handles(it), path = () => { cx.beginPath(); c.forEach((v, i) => cx[i ? 'lineTo' : 'moveTo'](...v)); cx.closePath(); cx.moveTo(...h.top); cx.lineTo(...h.turn); };
    cx.lineWidth = 3.5 / S; cx.strokeStyle = '#1d1c29aa'; path(); cx.stroke(); cx.lineWidth = 1.5 / S; cx.strokeStyle = '#ff8a1f'; path(); cx.stroke();
    for (const [v, col] of [[h.size, '#ff8a1f'], [h.turn, '#ff8a1f'], [h.del, '#e5322d']]) { cx.beginPath(); cx.arc(...v, 11 / S, 0, 7); cx.fillStyle = col; cx.fill(); cx.lineWidth = 2.5 / S; cx.strokeStyle = '#1d1c29'; cx.stroke(); }
    const u = 4 / S; cx.lineWidth = 2.2 / S; cx.strokeStyle = '#fff'; cx.beginPath(); cx.moveTo(h.del[0] - u, h.del[1] - u); cx.lineTo(h.del[0] + u, h.del[1] + u); cx.moveTo(h.del[0] + u, h.del[1] - u); cx.lineTo(h.del[0] - u, h.del[1] + u); cx.stroke();
    $('size').textContent = `${it.w.toFixed(1)} × ${it.h.toFixed(1)} mm`;
  } else $('size').textContent = piece() && !aligning ? (p.round ? `${p.w} mm round` : `${p.w} × ${p.h} mm`) : '';
}

// ---- tools: the row of buttons follows what is selected
const TOOLS = {
  none: [['add', 'Add'], ['piece', 'Piece'], ['material', 'Material'], ['designs', 'Designs'], ['settings', 'Settings']],
  photo: [['done', 'Done'], ['look', 'Look'], ['crop', 'Crop'], ['clean', 'Clean up'], ['size', 'Size'], ['copy', 'Copy'], ['del', 'Delete']],
  text: [['done', 'Done'], ['words', 'Words'], ['font', 'Font'], ['curve', 'Curve'], ['size', 'Size'], ['copy', 'Copy'], ['del', 'Delete']],
  shape: [['done', 'Done'], ['line', 'Thickness'], ['size', 'Size'], ['copy', 'Copy'], ['del', 'Delete']],
};
let shown = '';
const offer = () => { $('boost').hidden = !laser || !!prefs.rate || busy || !!panel || !!sel; };
function tools() {
  const it = item(), set = it ? it.type : 'none', list = TOOLS[set].filter(([k]) => !(k === 'line' && ['heart', 'star'].includes(it.shape)));
  if (panel && panel !== 'align' && !list.some(([k]) => k === panel)) panel = null;
  const key = set + (it?.shape ?? ''); if (shown !== key) { shown = key; $('tools').replaceChildren(...list.map(([k, t]) => { const b = document.createElement('button'); b.innerHTML = icon(k) + `<span>${t}</span>`; b.dataset.t = k; if (k === 'del') b.className = 'del'; b.onclick = () => act(k); return b; })); $('tools').scrollLeft = 0; }
  for (const b of $('tools').children) b.setAttribute('aria-pressed', b.dataset.t === panel);
  for (const d of $('panel').children) d.hidden = d.dataset.p !== panel;
  offer(); $('ask').hidden = !!piece() || !!panel || !!sel || !doc.items.length;
}
function show(p) { panel = p; tools(); if (p === 'look') looks(); $('panel').scrollTop = 0; paint(); }
const select = (id, p = null) => { sel = id; panel = p; refresh(); };
async function act(k) {
  const it = item();
  if (k === 'done') return select(null);
  if (k === 'del') { mark(); doc.items = doc.items.filter(i => i.id !== sel); return select(null); }
  if (k === 'copy') { mark(); const c = { ...structuredClone(it), id: uid(), x: clamp(it.x + 4, 0, 100), y: clamp(it.y + 4, 0, 100) }; doc.items.push(c); return select(c.id, 'size'); }
  if (k === 'settings') return settings();
  if (k === 'crop' || k === 'clean') return retouch(it, k);
  show(panel === k ? null : k); if (panel === 'words') $('txt').focus();
}
async function retouch(it, mode) {
  const orig = it.orig ?? it.src, r = await editPicture(it.src, orig, mode).catch(() => (note('That picture couldn’t be opened for editing.', true), null)); if (!r || !doc.items.includes(it)) return;
  mark(); await picture(r.src); const big = Math.max(it.w, it.h), k = big / Math.max(r.w, r.h); Object.assign(it, { src: r.src, orig, w: r.w * k, h: r.h * k, lo: r.lo, hi: r.hi, rev: (it.rev ?? 0) + 1 }); select(it.id, 'look');
}

/** The picture in every look, so choosing is a tap instead of a guess. */
let lookT; function looks() {
  clearTimeout(lookT); const it = item(); if (panel !== 'look' || it?.type !== 'photo') return; const box = $('style');
  if (box.dataset.for !== it.id) { box.dataset.for = it.id; box.replaceChildren(...Object.entries(STYLES).map(([k, t]) => { const b = document.createElement('button'), c = document.createElement('canvas'); c.width = c.height = 200; b.dataset.v = k; b.append(c, t); b.onclick = () => { const i = item(); if (i) { mark(); i.style = k; refresh(); } }; return b; })); }
  press('style', it.style); const jobs = [...box.children];
  const next = () => { const b = jobs.shift(); if (!b || item() !== it) return; const big = Math.max(it.w, it.h), per = 200 / Math.min(big, 34), m = dotsOf({ ...it, w: it.w * Math.min(1, 34 / big), h: it.h * Math.min(1, 34 / big), x: 50, y: 50, r: 0 }, { perMm: per }, b.dataset.v), x = b.firstChild.getContext('2d'); x.drawImage(grain(doc.mat), 0, 0, 200, 200); if (m) x.drawImage(tint(m, MATS[doc.mat].ink), (200 - m.w) / 2, (200 - m.h) / 2); lookT = setTimeout(next); }; lookT = setTimeout(next, 60);
}

let refresh = function ({ keepText } = {}) {
  doc.items.forEach(fit); remask(); tools(); paint(); persist(); looks();
  const it = item(), first = !doc.items.length && !doc.back && panel !== 'designs' && panel !== 'piece' && panel !== 'material'; document.body.classList.toggle('start', first); $('start').hidden = !first; $('stage').hidden = $('panel').hidden = $('tools').hidden = first; if (!first) paint();
  $('undo').disabled = $('undo0').disabled = !past.length; $('redo').disabled = $('redo0').disabled = !future.length; $('back').hidden = !past.length && !future.length; // an emptied design can always be brought back
  const val = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
  if (it) { val('wide', +it.w.toFixed(1)); if (it.type === 'photo') { $('tone').value = it.tone; $('inv').checked = it.inv; $('soft').checked = !!it.soft; } if (it.type === 'text') { if (!keepText) $('txt').value = it.text; $('count').checked = !!it.count; $('bold').checked = it.bold; $('bold').parentElement.hidden = !(FONTS.find(f => f[1] === it.font)?.[2] ?? 1); press('font', it.font); press('arc', it.arc ?? ''); $('lsbox').hidden = !it.arc; $('ls').value = (it.ls ?? .1) * 100; } if (it.type === 'shape') $('thick').value = it.t; }
  press('detail', doc.detail); val('passes', doc.passes); press('pshape', doc.shape); val('round', doc.round || ''); val('pw', doc.pw || ''); val('ph', doc.ph || ''); $('roundbox').hidden = doc.shape !== 'round'; $('rectbox').hidden = doc.shape !== 'rect'; $('backdrop').hidden = doc.shape === 'none'; $('backdrop').textContent = doc.back ? 'Adjust the photo of it' : 'Use a photo of it'; $('keep').disabled = !doc.items.length;
  materials(); estimate(); follow();
};
const press = (id, v) => { for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset.v === v); };
const used = () => { const k = ['photo', 'solid'].filter(k => masks[k]); return k.length ? k : ['solid']; };
function materials() {
  for (const b of $('mats').children) b.setAttribute('aria-pressed', b.dataset.v === doc.mat);
  $('burns').replaceChildren(...used().map(kind => {
    const s = setting(kind), el = document.createElement('div'), row = max => `<div class="sl"><span></span><button>−</button><input type="range" min="${max ? 0 : 5}" max="100" ${max ? '' : 'step="5"'}><button>+</button></div>`; el.className = 'burn'; el.innerHTML = `<p><b></b><small></small></p>${row(0)}${row(1)}`;
    const [title, how] = el.firstChild.children, [pl, dl] = el.querySelectorAll('.sl'), pr = pl.children[2], dr = dl.children[2]; pr.setAttribute('aria-label', 'Power'); dr.setAttribute('aria-label', 'Depth');
    const show = () => { const v = setting(kind); how.textContent = { guess: 'Starting guess', test: 'From your scrap test', hand: 'Your setting', learned: 'Learned from your last burn', good: 'Came out just right' }[v.from]; pl.firstChild.textContent = `Power ${v.power}%`; dl.firstChild.textContent = `Depth ${v.depth}`; pr.value = v.power; dr.value = Math.sqrt((v.depth - 1) / 99) * 100; };
    const put = (p, d) => { remember(kind, clamp(p, 5, 100), clamp(d, 1, 100), 'hand'); show(); estimate(); }; title.textContent = LABEL[kind]; // the depth slider is finer at the low end, where most work happens
    pr.oninput = () => put(+pr.value, setting(kind).depth); dr.oninput = () => put(setting(kind).power, Math.round(1 + 99 * (dr.value / 100) ** 2));
    for (const [r, n, a, b] of [[pl, 1, -5, 0], [pl, 3, 5, 0], [dl, 1, 0, -1], [dl, 3, 0, 1]]) { r.children[n].setAttribute('aria-label', `${a ? 'Power' : 'Depth'} ${n === 1 ? 'down' : 'up'}`); r.children[n].onclick = () => { const v = setting(kind); put(v.power + a, v.depth + b); }; }
    show(); return el;
  }));
}

const clock = s => (s < 55 ? `${Math.max(1, Math.round(s / 5)) * 5} sec` : s < 3600 ? `${Math.round(s / 60 * 2) / 2} min` : `${(s / 3600).toFixed(1)} hours`);
const makeJobs = () => ['photo', 'solid'].map(k => { const m = maskFor(k, doc.detail); return m && toJob(m, k, doc.detail, setting(k), doc.passes); }).filter(Boolean);
const runKey = jobs => jobs.map(j => [j.print, j.power, j.depth, j.passes].join('/')).join('+');
let estT; function estimate() { roughly(); clearTimeout(estT); if (doc.items.length && laser && !busy) estT = setTimeout(() => { if (busy || moving || !laser) return; const jobs = makeJobs(); if (!jobs.length) return; const t = took[runKey(jobs)], held = jobs.every(j => laser.known[j.print]); if (held) $('est').textContent = `Already on the laser, so there’s nothing to send.${t ? ` Took ${clock(t)} last time.` : ''}`; }, 350); }
function roughly() {
  offer();
  const k = used()[0], s = setting(k); $('sum').textContent = `${MATS[doc.mat].name}: ${s.power}% power, depth ${s.depth}`;
  if (!masks.photo && !masks.solid) { $('est').textContent = ''; return; }
  const rate = Math.min(prefs.rate || Infinity, 179 / prefs.pace * 1000); let bytes = 0, burn = 0, known = true;
  if (masks.photo) { const m = masks.photo, plain = prefs.plain || (laser && !L.takesPacked(laser.firmware)); bytes += m.w * m.h / (plain ? 1 : 8); burn = L.photoSeconds(m, m.black, setting('photo').depth, doc.passes); }
  if (masks.solid) { bytes += L.runsFile(masks.solid, L.DETAIL[doc.detail], 1).length; const t = setting('solid').depth; if (prefs.solidRate) burn += prefs.solidRate * masks.solid.black * t * doc.passes; else known = false; } // learned from the last solid burn
  $('est').textContent = `${clock(bytes / rate + 3)} to send${burn ? `\n${known ? '' : 'over '}${clock(burn)} to engrave` : ''}`;
}
$('sum').onclick = () => { sel = null; panel = panel === 'material' ? null : 'material'; refresh(); };

// ---- touch
const touch = new Map(); let grab = null;
const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - mid[0]) / S + 50, (e.clientY - r.top - mid[1]) / S + 50]; };
const inside = (it, [x, y]) => {
  const c = Math.cos(-it.r), s = Math.sin(-it.r), dx = x - it.x, dy = y - it.y, X = dx * c - dy * s, Y = dx * s + dy * c, pad = 6 / S;
  if (it.arc || it.shape === 'ring') { const d = Math.hypot(X, Y), b = it.arc ? it.w * it.ls * 1.2 : it.t; return d < it.w / 2 + pad && d > it.w / 2 - b - pad * 1.5 && (!it.arc || (it.arc === 'top') === (Y < 0)); } // the middle of a ring belongs to whatever is in it
  if (it.shape === 'box') { const b = it.t + pad * 1.5; return Math.abs(X) <= it.w / 2 + pad && Math.abs(Y) <= it.h / 2 + pad && (Math.abs(X) > it.w / 2 - b || Math.abs(Y) > it.h / 2 - b); }
  return Math.abs(X) <= it.w / 2 + pad && Math.abs(Y) <= it.h / 2 + pad;
};
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * S < 26;
const snapTurn = r => { const q = Math.PI / 2, n = Math.round(r / q) * q; return Math.abs(r - n) < .07 ? n : r; };
function resize(it, w, max = 100) { const k = it.h / it.w; it.w = clamp(w, 2, max); if (it.shape === 'line') return; it.h = it.w * k; if (it.h > max) { it.h = max; it.w = max / k; } }
const target = () => (aligning ? doc.back : item());
cv.addEventListener('pointerdown', e => {
  if (busy) return; if (document.activeElement?.matches('input,textarea')) document.activeElement.blur(); cv.setPointerCapture(e.pointerId); const p = at(e); touch.set(e.pointerId, p);
  if (touch.size === 2 && target()) { const [a, b] = [...touch.values()], it = target(); if (!grab?.saved) mark(); grab = { how: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]), t: Math.atan2(b[1] - a[1], b[0] - a[0]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], it: { ...it } }; return; }
  if (touch.size > 1) return; let it = target(), how = 'move';
  if (!aligning) {
    const h = it && handles(it);
    if (it && near(p, h.size)) how = 'size'; else if (it && near(p, h.turn)) how = 'turn'; else if (it && near(p, h.del)) { touch.clear(); return act('del'); }
    else { const hit = [...doc.items].reverse().find(i => inside(i, p)); it = it && inside(it, p) ? it : hit; if ((it?.id ?? null) !== sel) select(it?.id ?? null, it ? { photo: 'look', text: 'words', shape: 'size' }[it.type] : null); if (!it) { grab = null; return; } }
  }
  grab = { how, p, it: { ...it }, before: JSON.stringify(doc) };
});
cv.addEventListener('pointermove', e => {
  if (!touch.has(e.pointerId) || !grab) return; const p = at(e), it = target(), o = grab.it, max = aligning ? 600 : 100; touch.set(e.pointerId, p); if (!it) return;
  if (grab.how === 'pinch') { if (touch.size < 2) return; const [a, b] = [...touch.values()], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; it.w = o.w; it.h = o.h; resize(it, o.w * Math.hypot(a[0] - b[0], a[1] - b[1]) / grab.d, max); it.r = snapTurn(o.r + Math.atan2(b[1] - a[1], b[0] - a[0]) - grab.t); it.x = o.x + m[0] - grab.m[0]; it.y = o.y + m[1] - grab.m[1]; }
  else {
    if (!moving && Math.hypot(p[0] - grab.p[0], p[1] - grab.p[1]) * S < 4) return;
    if (grab.before) { past.push(grab.before); future = []; grab.before = null; grab.saved = true; }
    if (grab.how === 'move') { it.x = o.x + p[0] - grab.p[0]; it.y = o.y + p[1] - grab.p[1]; if (!aligning) for (const k of ['x', 'y']) { const snap = Math.abs(it[k] - 50) * S < 7; if (snap) it[k] = 50; if (snap && !grab[k]) navigator.vibrate?.(8); grab[k] = snap; } }
    else if (grab.how === 'size') { it.w = o.w; it.h = o.h; resize(it, o.w * Math.hypot(p[0] - o.x, p[1] - o.y) / Math.hypot(grab.p[0] - o.x, grab.p[1] - o.y)); }
    else it.r = snapTurn(Math.atan2(p[1] - o.y, p[0] - o.x) + Math.PI / 2);
  }
  const far = aligning ? 200 : 0; it.x = clamp(it.x, -far, 100 + far); it.y = clamp(it.y, -far, 100 + far); moving = true; requestAnimationFrame(paint);
});
const lift = e => { if (!touch.delete(e.pointerId)) return; if (grab?.how === 'pinch' && touch.size) return; grab = null; if (moving) { moving = false; refresh(); const b = !aligning && item() && box(corners(item())); if (b && !piece() && (b[0] < -.2 || b[1] < -.2 || b[2] > 100.2 || b[3] > 100.2)) note('Part of this is outside the laser’s area and won’t be engraved.'); } };
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);

// ---- adding things
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const put = (it, p) => { it = { x: 50, y: 50, r: 0, id: uid(), ...it }; doc.items.push(it); return p === undefined ? it : (select(it.id, p), it); };
/** A width that fits the piece: the corners touch a round piece at 85% of its size. */
const roomFor = (w, h, part = .85) => { const p = piece(); if (!p) return 60 * w / Math.max(w, h); return p.round ? p.w * part * w / Math.hypot(w, h) : Math.min(p.w * part, p.h * part * w / h); };
const fonts = () => Promise.all(doc.items.filter(i => i.type === 'text').map(i => document.fonts.load(fontOf(i), i.text || 'A').catch(() => {})));
const picture = src => new Promise((ok, no) => { if (images.has(src)) return ok(images.get(src)); const im = new Image(); im.onload = () => { images.set(src, im); ok(im); }; im.onerror = no; im.src = src; });
let middle = null; // set while a maker's mark waits for its logo
async function add(what) {
  if (what === 'photo') { middle = null; return $('file').click(); }
  if (what === 'mark') return maker();
  if (what === 'sign') { const s = await sign(); if (!s) return; mark(); await picture(s.src); const w = roomFor(s.w, s.h, .7); return put({ type: 'photo', src: s.src, w, h: w * s.h / s.w, lo: 0, hi: 255, tone: 0, inv: false, style: 'solid' }, 'size'); }
  mark(); const p = piece() ?? { w: 60, h: 60 }, D = Math.min(p.w, p.h);
  if (what === 'text') {
    const it = { type: 'text', text: 'Your words', font: FONTS[1][1], bold: true, w: roomFor(5, 1, .8), h: 10 }; await document.fonts.load(fontOf(it)).catch(() => {}); fit(it);
    if (doc.items.length) { const b = inkBox(), low = b ? b.y + b.h + it.h / 2 + 1 : 50, edge = 50 + (piece()?.h ?? 100) / 2; it.y = low + it.h / 2 < edge ? low : 50; } // below what's there, so it can be read
    put(it, 'words'); $('txt').focus(); return $('txt').select();
  }
  const t = what === 'line' ? .5 : .6, w = what === 'ring' ? D * .92 : what === 'box' ? p.w * (p.round ? .64 : .92) : D * .4; put({ type: 'shape', shape: what, t, w, h: what === 'box' ? (p.round ? w : p.h * .92) : what === 'line' ? t : w }, ['heart', 'star'].includes(what) ? 'size' : 'line');
}
document.addEventListener('click', e => { const b = e.target.closest('[data-add]'); if (b && !busy) add(b.dataset.add); });
/** Samsung phones can save photos as HEIC, which Chrome can't open. The reader is only downloaded when one turns up. */
async function openHeic(f) {
  const b = new Uint8Array(await f.arrayBuffer()), tag = String.fromCharCode(...b.subarray(4, 12)); if (!/^ftyp(hei|hev|mif1|msf1)/.test(tag)) throw 0;
  note('Opening a Samsung HEIC photo. The first one takes a few seconds.');
  const lib = await (await import('./heic/libheif-bundle.js')).default(), im = new lib.HeifDecoder().decode(b)[0]; if (!im) throw 0;
  const c = document.createElement('canvas'), w = c.width = im.get_width(), h = c.height = im.get_height(), x = c.getContext('2d'), out = x.createImageData(w, h);
  await new Promise((ok, no) => im.display(out, r => (r ? ok() : no(0)))); x.putImageData(out, 0, 0); im.free?.(); note(); c.naturalWidth = w; c.naturalHeight = h; return c;
}
/** Any picture file as a canvas no bigger than the laser can use. */
async function read(f) {
  const url = URL.createObjectURL(f);
  try {
    const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; }).catch(() => openHeic(f)), svg = f.type === 'image/svg+xml', iw = im.naturalWidth || 1000, ih = im.naturalHeight || 1000, k = svg ? 1600 / Math.max(iw, ih) : Math.min(1, 1600 / Math.max(iw, ih)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(iw * k)); c.height = Math.max(1, Math.round(ih * k)); const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return { c, x, svg };
  } finally { URL.revokeObjectURL(url); }
}
const cant = f => note(/pdf$/i.test(f.name) ? 'This is a PDF, not a picture. Save it as a PNG or JPG, then add that.' : 'That picture couldn’t be opened. Try a JPG, PNG or SVG.', true);
async function bring(f) {
  try {
    const { c, x, svg } = await read(f), pic = x.getImageData(0, 0, c.width, c.height), s = study(pic.data); if (!s.n) throw 0; const flat = s.clear || svg || s.flat;
    if (s.flat && !svg && dust(pic.data, c.width, c.height)) x.putImageData(pic, 0, 0);
    const [l, t, w, h] = extent(pic.data, c.width, c.height), cut = document.createElement('canvas'); cut.width = w; cut.height = h; cut.getContext('2d').drawImage(c, -l, -t); // without empty margins, so the size shown is the artwork's own
    const src = cut.toDataURL(flat ? 'image/png' : 'image/jpeg', .92), from = middle; await picture(src); middle = null; note(); mark(); const W = roomFor(w, h, from ? .62 : .85);
    put({ type: 'photo', src, w: W, h: W * h / w, lo: s.lo, hi: s.hi, tone: 0, inv: false, style: flat ? (s.mid > .3 ? 'drawing' : 'solid') : 'photo' }, 'look');
  } catch { cant(f); }
}
$('file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) await bring(f); };
document.addEventListener('paste', e => { const f = [...e.clipboardData?.files ?? []].find(f => f.type.startsWith('image/')); if (f && !busy) bring(f); });

// ---- maker's mark
async function maker() {
  const was = load('qb-maker', {}), pic = doc.items.find(i => i.type === 'photo'); let mid = was.mid ?? 'photo'; $('mtop').value = was.top ?? ''; $('mbot').value = was.bot ?? ''; $('minit').value = was.init ?? ''; $('mring').checked = was.ring ?? true; $('mwide').value = piece()?.round ? doc.round : was.wide ?? 45;
  const sync = () => { press('mmid', mid); $('minitbox').hidden = mid !== 'text'; }; $('mmid').onclick = e => { if (e.target.dataset.v) { mid = e.target.dataset.v; sync(); } }; sync();
  if (await open($('maker')) !== 'ok') return; const top = $('mtop').value.trim(), bot = $('mbot').value.trim(), init = $('minit').value.trim(), wide = clamp(+$('mwide').value || 45, 10, 100), ring = $('mring').checked; save('qb-maker', { top, bot, init, wide, ring, mid });
  mark(); Object.assign(doc, { shape: 'round', round: wide }); if (doc.back && doc.back.for !== 'round') doc.back = null; doc.items = mid === 'photo' && pic ? [pic] : []; const D = wide * .92, edge = ring ? D - wide * .05 : D, word = { type: 'text', font: FONTS[2][1], bold: true, w: edge, h: edge, ls: .115 };
  if (pic && mid === 'photo') { pic.r = 0; pic.x = pic.y = 50; const w = roomFor(pic.w, pic.h, .62); resize(pic, w); }
  if (ring) put({ type: 'shape', shape: 'ring', w: D, h: D, t: Math.max(.4, wide * .011) }); if (top) put({ ...word, text: top.toUpperCase(), arc: 'top' }); if (bot) put({ ...word, text: bot.toUpperCase(), arc: 'bottom', ls: .095 });
  if (mid === 'text' && init) { const it = { type: 'text', text: init, font: FONTS[1][1], bold: true, w: 10, h: 10 }; await document.fonts.load(fontOf(it)).catch(() => {}); fit(it); it.w = roomFor(it.w, it.h, .52); put(it); }
  await fonts(); cache.clear(); select(null); if (mid === 'photo' && !pic) { middle = true; $('file').click(); note('Now pick your logo for the middle.'); }
}

// ---- editing what's selected
const edit = (id, ev, fn, opt) => $(id).addEventListener(ev, e => { const it = item(); if (it) { fn(it, e.target); refresh(opt); } });
for (const i of ['txt', 'tone', 'wide', 'ls', 'thick']) { $(i).addEventListener('focus', mark); $(i).addEventListener('pointerdown', mark); }
// Typing keeps the letter height, so the text grows sideways instead of shrinking, up to the edge of the piece.
edit('txt', 'input', (it, t) => { if (it.arc) { it.text = t.value; return; } const a = measure(it), k = it.w / a.w; it.text = t.value; it.w = clamp(measure(it).w * k, 2, (piece()?.w ?? 100) * .92); }, { keepText: true });
edit('count', 'change', (it, t) => { mark(); it.count = t.checked; if (t.checked && !/\d/.test(it.text)) { it.text = `${it.text === 'Your words' ? 'No.' : it.text} 001`; } });
$('font').replaceChildren(...FONTS.map(([n, f, b]) => { const e = document.createElement('button'); e.textContent = n; e.dataset.v = f; e.style.fontFamily = f; e.style.fontWeight = b ? 700 : 400; e.onclick = async () => { const it = item(); if (!it) return; mark(); const m = measure(it), hgt = it.w / m.w; it.font = f; if (!b) it.bold = f.includes('Stardos'); else it.bold ??= true; await document.fonts.load(fontOf(it)).catch(() => {}); if (!it.arc) it.w = clamp(measure(it).w * hgt, 2, (piece()?.w ?? 100) * .92); refresh(); }; return e; }));
edit('bold', 'change', (it, t) => { mark(); it.bold = t.checked; }); let toneT, slow = false; $('tone').addEventListener('input', e => { const it = item(); if (!it) return; it.tone = +e.target.value; clearTimeout(toneT); toneT = setTimeout(() => refresh(), 140); requestAnimationFrame(() => { if (item() !== it) return; const t = performance.now(), d = L.DETAIL[doc.detail].perMm; skin(it, slow ? { perMm: d / 2 } : undefined); paint(); if (performance.now() - t > 45) slow = true; }); });
// Only the picture redraws while sliding, and slower phones draw it with fewer dots until the finger stops.
 edit('inv', 'change', (it, t) => { mark(); it.inv = t.checked; }); edit('soft', 'change', (it, t) => { mark(); it.soft = t.checked; });
edit('ls', 'input', (it, t) => { it.ls = t.value / 100; }); edit('thick', 'input', (it, t) => { it.t = +t.value; }); edit('wide', 'input', (it, t) => { if (+t.value >= 1) resize(it, +t.value); }); $('wide').addEventListener('blur', () => refresh());
$('arc').onclick = e => { const v = e.target.dataset.v, it = item(); if (v === undefined || !it) return; mark(); const D = (Math.min(piece()?.w ?? 60, piece()?.h ?? 60)) * .86; if (v && !it.arc) { it.flat = it.w; Object.assign(it, { arc: v, w: D, h: D, x: 50, y: 50, r: 0, ls: it.ls ?? .12 }); } else if (v) it.arc = v; else if (it.arc) { delete it.arc; it.w = it.flat ?? D * .7; } refresh(); };
const step = n => { const it = item(); if (it) { mark(); resize(it, Math.round(it.w) + n); refresh(); } }; $('less').onclick = () => step(-1); $('more1').onclick = () => step(1);
$('fitp').onclick = () => { const it = item(); if (it) { mark(); const w = it.arc || it.shape === 'ring' ? Math.min(piece()?.w ?? 60, piece()?.h ?? 60) * .92 : roomFor(it.w, it.h, .92); it.x = it.y = 50; resize(it, w); refresh(); } };
$('centre').onclick = () => { const it = item(); if (it) { mark(); it.x = it.y = 50; refresh(); } }; $('quarter').onclick = () => { const it = item(); if (it) { mark(); it.r = snapTurn(it.r + Math.PI / 2) % (Math.PI * 2); refresh(); } };
$('detail').onclick = e => { const v = e.target.dataset.v; if (v) { doc.detail = v; refresh(); } };
$('passes').oninput = e => { const v = Math.round(+e.target.value); if (v >= 1 && v <= 20) { doc.passes = v; estimate(); persist(); } }; $('passes').onblur = () => refresh();
$('mats').replaceChildren(...Object.entries(MATS).map(([k, m]) => { const b = document.createElement('button'), i = document.createElement('i'); b.dataset.v = k; i.style.background = m.bg; b.append(i, m.name); b.onclick = () => { doc.mat = k; refresh(); }; return b; }));
const travel = (from, to) => { const s = from.pop(); if (!s) return; to.push(JSON.stringify(doc)); doc = JSON.parse(s); aligning = false; if (!item()) sel = null; cache.clear(); ready().then(() => refresh()); };
$('undo').innerHTML = icon('undo'); $('redo').innerHTML = icon('redo'); $('undo').onclick = $('undo0').onclick = () => travel(past, future); $('redo').onclick = $('redo0').onclick = () => travel(future, past);
for (const i of document.querySelectorAll('i[data-i]')) i.outerHTML = icon(i.dataset.i);

// ---- the piece
$('ask').onclick = () => { panel = 'piece'; refresh(); };
$('pshape').onclick = e => { const v = e.target.dataset.v; if (!v) return; mark(); doc.shape = v; if (v === 'round') doc.round ||= 45; if (v === 'rect') { doc.pw ||= 80; doc.ph ||= 50; } if (v === 'none') doc.back = null; refresh(); if (v !== 'none') { $(v === 'round' ? 'round' : 'pw').focus(); $(v === 'round' ? 'round' : 'pw').select(); } };
for (const [id, k] of [['round', 'round'], ['pw', 'pw'], ['ph', 'ph']]) { $(id).onfocus = mark; $(id).oninput = e => { const v = +e.target.value; if (v >= 5 && v <= 100) { doc[k] = v; paint(); persist(); } }; $(id).onblur = () => { refresh(); if (doc.items.length) fits(); }; }
$('backdrop').onclick = () => { if (doc.back) { aligning = true; sel = null; show('align'); } else $('backfile').click(); };
$('backfile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const { c } = await read(f), src = c.toDataURL('image/jpeg', .85), p = piece(); await picture(src); mark(); const w = Math.max(p.w, p.h * c.width / c.height) * 1.5; doc.back = { src, x: 50, y: 50, w, h: w * c.height / c.width, r: 0, for: doc.shape }; aligning = true; sel = null; panel = 'align'; refresh(); } catch { cant(f); } };
$('backok').onclick = () => { aligning = false; panel = null; refresh(); }; $('backoff').onclick = () => { mark(); doc.back = null; aligning = false; panel = 'piece'; refresh(); };
/** Says so when the artwork pokes out of the piece. */
function fits() { const p = piece(); if (!p) return true; const f = L.DETAIL[doc.detail].perMm, R2 = (p.w / 2 * f + .5) ** 2, c = 50 * f, hw = p.w / 2 * f + .5, hh = p.h / 2 * f + .5; for (const m of Object.values(masks)) if (m) for (let y = 0, i = 0; y < m.h; y++) for (let x = 0; x < m.w; x++, i++) if (m.dots[i]) { const X = m.x + x + .5 - c, Y = m.y + y + .5 - c; if (p.round ? X * X + Y * Y > R2 : Math.abs(X) > hw || Math.abs(Y) > hh) { note('The red parts are off the edge of your piece. Make the design smaller or move it.'); return false; } } return true; }

// ---- saved designs. Everything engraved is kept too, so nothing has to be made twice.
const same = d => { const { back, ...o } = d; return JSON.stringify(o); };
async function keepDesign() {
  const t = document.createElement('canvas'), n = 240, p = piece() ?? { w: F, h: F }, k = n / (Math.max(p.w, p.h) * 1.08), x = t.getContext('2d'); t.width = t.height = n; x.fillStyle = '#2a2838'; x.fillRect(0, 0, n, n); x.setTransform(k, 0, 0, k, n / 2 - 50 * k, n / 2 - 50 * k); const wasBack = doc.back; doc.back = null; try { scene(x, 1 / k, [0, 0, 100, 100]); } finally { doc.back = wasBack; }
  const all = await designs(), me = same(doc), old = all.find(([, v]) => same(opened(v.doc)) === me); if (old) await store('readwrite', s => s.delete(old[0])); await store('readwrite', s => s.put({ doc: structuredClone(doc), thumb: t.toDataURL('image/png') }, 'd' + Date.now())); if (all.length > 60) await store('readwrite', s => s.delete(all.at(-1)[0])); await shelf();
}
$('keep').onclick = async () => { try { await keepDesign(); note('Saved. It keeps the size, position, material and settings.'); } catch { note('This phone has no room to save the design.', true); } };
$('fresh').onclick = () => { mark(); doc = { ...BLANK, mat: doc.mat, detail: doc.detail, shape: doc.shape, round: doc.round, pw: doc.pw, ph: doc.ph }; aligning = false; select(null); };
const designs = async () => { const [keys, vals] = await Promise.all([store('readonly', s => s.getAllKeys()), store('readonly', s => s.getAll())]).catch(() => [[], []]); return keys.map((k, i) => [k, vals[i]]).filter(([k]) => k !== 'current').reverse(); };
async function shelf() {
  const list = await designs(); $('again').hidden = !list.length; $('noshelf').hidden = !!list.length;
  const card = ([k, v]) => {
    const w = document.createElement('div'), b = document.createElement('button'), im = new Image(), x = document.createElement('button'), d = opened(v.doc), t = d.shape === 'round' ? `${d.round} mm round` : d.shape === 'rect' ? `${d.pw} × ${d.ph} mm` : MATS[d.mat].name; im.src = v.thumb; im.alt = ''; b.append(im); b.setAttribute('aria-label', `Open saved design, ${t}`); x.className = 'x'; x.textContent = '×'; x.setAttribute('aria-label', 'Remove saved design');
    b.onclick = async () => { mark(); doc = opened(v.doc); cache.clear(); aligning = false; await ready(); select(null); };
    x.onclick = async () => { if (x.textContent === '×') { x.textContent = 'Sure?'; x.style.width = '64px'; setTimeout(() => { x.textContent = '×'; x.style.width = ''; }, 3000); return; } await store('readwrite', s => s.delete(k)); shelf(); };
    w.append(b, x, t); return w;
  };
  $('shelf').replaceChildren(...list.map(card)); $('shelf0').replaceChildren(...list.slice(0, 12).map(card));
}
const ready = () => Promise.all([fonts(), ...[...doc.items, doc.back].filter(i => i?.src).map(i => picture(i.src).catch(() => {}))]);

// ---- connection
let laser = null, device = null, busy = false, wanted = false;
const connUI = (cls, text) => { $('conn').className = 'pill ' + cls; $('conn').lastElementChild.textContent = text; };
async function link() {
  const srv = await (await device.gatt.connect()).getPrimaryService(L.BLE.service), [wr, nt] = await Promise.all([srv.getCharacteristic(L.BLE.write), srv.getCharacteristic(L.BLE.notify)]);
  const l = new L.Laser({ send: b => wr.writeValueWithoutResponse(b) }, { pace: prefs.pace, known: load('qb-held-' + device.id, {}), onKnown: k => save('qb-held-' + device.id, k) });
  nt.addEventListener('characteristicvaluechanged', e => l.receive(new Uint8Array(e.target.value.buffer, e.target.value.byteOffset, e.target.value.byteLength)));
  await nt.startNotifications();
  const v = await l.hello(); if (!L.isLP2(v)) { device.gatt.disconnect(); throw new L.LaserError(`This isn’t a LaserPecker 2 (firmware ${v}), so Quickburn won’t drive it.`); }
  laser = l; $('fw').textContent = `Laser firmware ${String(v).split('').join('.')}`; connUI('on', 'Ready'); buttons(); estimate();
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
    laser = null; wanted = false; connUI('', 'Connect'); buttons();
    if (e.name === 'NotFoundError') return; // the person closed the list
    device?.gatt?.disconnect(); note(e instanceof L.LaserError && e.kind !== 'silent' ? e.message : 'Couldn’t connect. Close the LaserPecker app, switch the laser off and on, and try again.', true);
  } finally { asking = false; }
}
async function dropped() {
  const was = laser; laser = null; was?.close(); lightOff(); buttons(); if (!wanted) return connUI('', 'Connect');
  connUI('wait', 'Reconnecting');
  for (let i = 0; i < 8 && wanted && !laser; i++) { await new Promise(r => setTimeout(r, 1000 + i * 700)); try { await link(); return; } catch { /* try again */ } }
  if (!laser) { wanted = false; connUI('', 'Connect'); note('Lost the laser. Stand closer, or switch it off and on, then connect again.', true); }
}
$('conn').onclick = () => { if (busy) return; if (laser) { wanted = false; device.gatt.disconnect(); } else if (!wanted) connect(); };
const report = e => note(e?.message && e instanceof L.LaserError ? e.message : `Something went wrong: ${e?.message ?? e}`, true);

// ---- outline: low-power light that follows the design as it is dragged
let lightT, showing = false, aim = 'box';
$('aim').onclick = e => { if (e.target.dataset.v) { aim = e.target.dataset.v; press('aim', aim); follow(); } };
function lightOff() { showing = false; $('aim').hidden = true; $('info').hidden = false; $('outline').setAttribute('aria-pressed', false); $('outline').textContent = 'Show outline'; }
function follow() { if (!showing || !laser || busy) return; clearTimeout(lightT); lightT = setTimeout(() => { let b = inkBox(); if (!b || !showing || !laser || busy) return; if (prefs.turn) b = { ...b, x: F - b.x - b.w, y: F - b.y - b.h }; if (aim === 'dot') b = piece() ? { x: 49.95, y: 49.95, w: .1, h: .1 } : { x: b.x + b.w / 2, y: b.y + b.h / 2, w: .1, h: .1 }; laser.outline(b.x, b.y, b.w, b.h, 2)?.catch(report); }, 150); }
$('outline').onclick = async () => { if (!laser) return; if (showing) { lightOff(); return laser.outlineOff().catch(report); } if (!inkBox() || !await safe()) return; showing = true; press('aim', aim); $('aim').hidden = false; $('info').hidden = true; $('outline').setAttribute('aria-pressed', true); $('outline').textContent = 'Outline is on'; follow(); };

// ---- running jobs
const open = d => new Promise(r => { d.returnValue = ''; d.showModal(); d.onclose = () => r(d.returnValue); });
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { const v = e.target.closest('button[value]')?.value; if (v) d.close(v); });
let checked = false; const safe = async () => checked || (checked = await open($('safe')) === 'yes');
let wake = null; const awake = async on => { try { if (on) wake = await navigator.wakeLock?.request('screen'); else { await wake?.release(); wake = null; } } catch { /* not vital */ } };
document.addEventListener('visibilitychange', () => { if (busy && document.visibilityState === 'visible') awake(true); });
addEventListener('beforeunload', e => { if (busy) e.preventDefault(); });
function buttons() { const any = masks.photo || masks.solid; $('outline').disabled = !laser || !any; $('go').disabled = !!laser && !any; $('go').firstElementChild.textContent = laser ? 'Hold to engrave' : 'Connect to the laser'; $('gridgo').disabled = !laser; $('gridgo').firstElementChild.textContent = laser ? 'Hold to test' : 'Connect the laser first'; $('tune').disabled = !laser; }
function working(on) { busy = on; $('ready').hidden = on; $('busy').hidden = !on; $('conn').disabled = on; for (const i of ['stage', 'panel', 'tools', 'start']) $(i).inert = on; document.body.classList.toggle('burning', on); tools(); paint(); awake(on); if (!on) { $('bar').firstChild.style.width = 0; $('stop').disabled = false; $('stop').textContent = 'Stop'; } }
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
  try { const jobs = make(), key = runKey(jobs), show = progress(); let on = 0, secs = 0; const r = await l.run(jobs, p => { const burning = p.phase === 'burning'; if (burning && !on) on = performance.now(); if (!burning && on) { secs += (performance.now() - on) / 1000; on = 0; } show(p); }); if (on) secs += (performance.now() - on) / 1000; ok = r === 'done'; if (ok) { delete took[key]; took[key] = Math.round(secs); for (const k of Object.keys(took).slice(0, -60)) delete took[k]; save('qb-took', took); if (jobs.length === 1 && jobs[0].kind === 'solid' && secs > 2) { prefs.solidRate = secs / (jobs[0].black * jobs[0].depth * jobs[0].passes); save('qb-prefs', prefs); } } note(ok ? doneText : 'Stopped.'); navigator.vibrate?.(ok ? [200, 100, 200] : 100); }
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
hold($('go'), async () => {
  if (!await safe()) return; if (!fits()) return; const kinds = used(); if (!await runJobs(makeJobs, 'Done. Let it cool before you touch it.')) return;
  keepDesign().catch(() => {}); const how = await open($('after')), f = { light: 1.4, dark: .7 }[how];
  if (how === 'right') for (const k of kinds) { const s = setting(k); remember(k, s.power, s.depth, 'good'); }
  if (f) { for (const k of kinds) { const s = setting(k), d = clamp(f > 1 ? Math.max(s.depth + 1, Math.round(s.depth * f)) : Math.min(s.depth - 1, Math.round(s.depth * f)), 1, 100); remember(k, s.depth === d ? clamp(Math.round(s.power * (f > 1 ? 1.2 : .8) / 5) * 5, 5, 100) : s.power, d, 'learned'); } const s = setting(kinds[0]); note(`Next time: ${s.power}% power, depth ${s.depth}. Try it on scrap.`); }
  // "No. 007" becomes "No. 008", keeping the zeros
  if (doc.items.some(i => i.count)) { mark(); for (const i of doc.items) if (i.count) i.text = i.text.replace(/\d+(?=\D*$)/, n => String(+n + 1).padStart(n.length, '0')); }
  refresh();
});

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
const settings = () => { for (const k of ['turn', 'align', 'plain']) $(k).checked = prefs[k]; paceText(); buttons(); $('help').showModal(); };
for (const k of ['turn', 'align', 'plain']) $(k).onchange = e => { prefs[k] = e.target.checked; save('qb-prefs', prefs); estimate(); follow(); };
$('boost').onclick = () => { settings(); $('tune').click(); };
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
  if (name === 'feedback') details(); if (name === 'engrave') refresh(); scrollTo(0, 0);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) tab(b.dataset.go); });
const fb = load('qb-feedback', { how: '', when: '', text: '', wish: '' }); let shots = [];
function info() {
  const s = k => { const v = setting(k); return `power ${v.power}%, depth ${v.depth}`; }, it = doc.items.map(i => `${i.type === 'photo' ? i.style : i.type} ${i.w.toFixed(0)} × ${i.h.toFixed(0)} mm`).join(', ');
  return [`Quickburn ${VERSION}`, `Laser firmware: ${$('fw').textContent.replace('Laser firmware ', '') || 'not connected'}`, `Phone: ${navigator.userAgentData?.platform ?? ''} ${navigator.userAgent.match(/Chrome\/\d+/)?.[0] ?? navigator.userAgent}`, `Design: ${it || 'none'}`, `Piece: ${piece() ? $('size').textContent || doc.shape : 'not set'}`, `Material: ${MATS[doc.mat].name}, ${doc.detail} detail, ${doc.passes} pass(es)`, `Logos: ${s('solid')}. Photos: ${s('photo')}`, `Sending speed: ${(L.SAFE_PACE / prefs.pace).toFixed(1)}×`, `Recent errors: ${problems.length ? '\n' + problems.map(p => '- ' + p).join('\n') : 'none'}`].join('\n');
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
const rf = refresh; refresh = o => { rf(o); buttons(); };
(async () => {
  try { const s = await store('readonly', s => s.get('current')); if (s?.doc) doc = opened(s.doc); } catch { /* start blank */ }
  await ready(); refresh(); shelf(); buttons(); new ResizeObserver(() => paint()).observe(cv);
  if (!navigator.bluetooth) note('You can design here. To run the laser, open this page in Chrome on an Android phone.');
  if (location.search.includes('shared')) { history.replaceState(null, '', './'); const c = await caches.open('quickburn-shared'), r = await c.match('picture'); if (r) { await c.delete('picture'); await bring(new File([await r.blob()], 'shared', { type: r.headers.get('content-type') ?? '' })); } }
})();
if ('serviceWorker' in navigator && isSecureContext) {
  let old = !!navigator.serviceWorker.controller, used = false; addEventListener('pointerdown', () => { used = true; }, { once: true });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (old && !used && !busy && !laser) location.reload(); old = true; }); // a new version arrived; switch now if nothing has been touched, otherwise next time it opens
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
