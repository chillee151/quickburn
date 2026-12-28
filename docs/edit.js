// The full-screen picture editor (crop, turn, clean up) and the signature pad.
import { clearFrom, crumbs, edgeSeeds, extent, study } from './art.js';
const $ = id => document.getElementById(id), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const copy = c => { const n = canvas(c.width, c.height); n.getContext('2d').drawImage(c, 0, 0); return n; };
const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

/** Opens the editor. Resolves { src, w, h, ...study } or null if the person backs out. */
export async function editPicture(src, original, mode) {
  const im = await load(src), dlg = $('editor'), cv = $('ecv'), cx = cv.getContext('2d'); let pic = canvas(im.width, im.height); pic.getContext('2d').drawImage(im, 0, 0);
  let past = [], crop, shape = 'free', tool = 'tap', tol = 40, base = null, view = null, S = 1, ox = 0, oy = 0, dirty = false; const touch = new Map(); let grab = null;
  const all = () => ({ x: 0, y: 0, w: pic.width, h: pic.height });
  const push = () => { past.push({ pic: copy(pic), crop: { ...crop }, shape }); if (past.length > 8) past.shift(); dirty = true; sync(); };
  const place = () => { const r = cv.getBoundingClientRect(), q = devicePixelRatio || 1, pad = 26; cv.width = Math.round(r.width * q); cv.height = Math.round(r.height * q); const s = Math.min((r.width - pad * 2) / pic.width, (r.height - pad * 2) / pic.height); view ??= { k: 1, x: 0, y: 0 }; S = s * view.k; ox = (r.width - pic.width * S) / 2 + view.x; oy = (r.height - pic.height * S) / 2 + view.y; return [r, q]; };
  function draw() {
    const [r, q] = place(); cx.setTransform(q, 0, 0, q, 0, 0); cx.fillStyle = '#15141d'; cx.fillRect(0, 0, r.width, r.height); cx.save(); cx.beginPath(); cx.rect(ox, oy, pic.width * S, pic.height * S); cx.clip();
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, r.width, r.height); cx.fillStyle = '#e9e7f0'; for (let y = 0; y < r.height; y += 12) for (let x = y / 12 % 2 * 12; x < r.width; x += 24) cx.fillRect(x, y, 12, 12); cx.restore();
    cx.imageSmoothingQuality = 'high'; cx.drawImage(pic, ox, oy, pic.width * S, pic.height * S);
    if (mode !== 'crop') return; const c = [ox + crop.x * S, oy + crop.y * S, crop.w * S, crop.h * S];
    cx.beginPath(); cx.rect(0, 0, r.width, r.height); if (shape === 'circle') cx.ellipse(c[0] + c[2] / 2, c[1] + c[3] / 2, c[2] / 2, c[3] / 2, 0, 0, 7); else cx.rect(...c); cx.fillStyle = '#0b0a12b8'; cx.fill('evenodd');
    cx.lineWidth = 2; cx.strokeStyle = '#fff'; cx.strokeRect(...c); cx.globalAlpha = .45; cx.lineWidth = 1; cx.beginPath(); for (const t of [1 / 3, 2 / 3]) { cx.moveTo(c[0] + c[2] * t, c[1]); cx.lineTo(c[0] + c[2] * t, c[1] + c[3]); cx.moveTo(c[0], c[1] + c[3] * t); cx.lineTo(c[0] + c[2], c[1] + c[3] * t); } cx.stroke(); cx.globalAlpha = 1;
    cx.fillStyle = '#ff8a1f'; cx.strokeStyle = '#1d1c29'; cx.lineWidth = 2.5; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { cx.beginPath(); cx.arc(c[0] + c[2] * a, c[1] + c[3] * b, 11, 0, 7); cx.fill(); cx.stroke(); }
  }
  const press = (id, v) => { for (const b of $(id).children) if (b.dataset.v) b.setAttribute('aria-pressed', b.dataset.v === v); };
  function sync() {
    press('emode', mode); press('eshape', shape); press('etool', tool); $('ecrop').hidden = mode !== 'crop'; $('eclean').hidden = mode === 'crop'; $('eundo').disabled = !past.length; $('ereset').disabled = !dirty && src === original;
    $('ehint').textContent = mode === 'crop' ? 'Drag the orange corners. Drag inside to move the frame.' : tool === 'tap' ? 'Tap any area you don’t want, and it disappears.' : 'Rub out what you don’t want. Pinch to zoom in.';
    $('etol').parentElement.hidden = !base || tool === 'brush'; $('esize').parentElement.hidden = tool !== 'brush'; draw();
  }
  const square = () => { const n = Math.min(crop.w, crop.h); crop = { x: crop.x + (crop.w - n) / 2, y: crop.y + (crop.h - n) / 2, w: n, h: n }; };
  const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - ox) / S, (e.clientY - r.top - oy) / S]; };
  const wipe = (from, seeds) => { pic = copy(from); const x = pic.getContext('2d', { willReadFrequently: true }), d = x.getImageData(0, 0, pic.width, pic.height), n = clearFrom(d.data, pic.width, pic.height, seeds, tol); if (n) crumbs(d.data, pic.width, pic.height); x.putImageData(d, 0, 0); return n; };
  function rub(a, b) { const x = pic.getContext('2d'); x.save(); x.globalCompositeOperation = 'destination-out'; x.lineCap = 'round'; x.lineWidth = $('esize').value / S; x.beginPath(); x.moveTo(...a); x.lineTo(b[0] + .01, b[1]); x.stroke(); x.restore(); }
  const down = e => {
    cv.setPointerCapture(e.pointerId); const p = at(e); touch.set(e.pointerId, [e.clientX, e.clientY]);
    if (touch.size === 2) { if (grab?.how === 'rub' && past.length) { pic = past.pop().pic; } const [a, b] = [...touch.values()]; grab = { how: 'zoom', d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], v: { ...view } }; return; }
    if (touch.size > 2) return;
    if (mode === 'crop') {
      const near = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => ({ a, b, d: Math.hypot(p[0] - crop.x - crop.w * a, p[1] - crop.y - crop.h * b) * S })).sort((m, n) => m.d - n.d)[0];
      grab = near.d < 40 ? { how: 'corner', a: near.a, b: near.b, c: { ...crop }, p } : { how: 'frame', c: { ...crop }, p }; grab.fresh = true;
    } else if (tool === 'brush') { push(); grab = { how: 'rub', p }; rub(p, p); draw(); } else grab = { how: 'tap', p, c: [e.clientX, e.clientY] };
  };
  const move = e => {
    if (!touch.has(e.pointerId) || !grab) return; touch.set(e.pointerId, [e.clientX, e.clientY]); const p = at(e);
    if (grab.how === 'zoom') { if (touch.size < 2) return; const [a, b] = [...touch.values()], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; view = { k: clamp(grab.v.k * Math.hypot(a[0] - b[0], a[1] - b[1]) / grab.d, 1, 8), x: grab.v.x + m[0] - grab.m[0], y: grab.v.y + m[1] - grab.m[1] }; if (view.k === 1) view.x = view.y = 0; return draw(); }
    if (grab.how === 'rub') { rub(grab.p, p); grab.p = p; return draw(); }
    if (grab.how === 'tap') return; if (grab.fresh) { push(); grab.fresh = false; }
    const c = grab.c, dx = p[0] - grab.p[0], dy = p[1] - grab.p[1], min = 24 / S;
    if (grab.how === 'frame') crop = { ...c, x: clamp(c.x + dx, 0, pic.width - c.w), y: clamp(c.y + dy, 0, pic.height - c.h) };
    else {
      const fx = grab.a ? c.x : c.x + c.w, fy = grab.b ? c.y : c.y + c.h; let w = clamp(grab.a ? c.w + dx : c.w - dx, min, grab.a ? pic.width - fx : fx), h = clamp(grab.b ? c.h + dy : c.h - dy, min, grab.b ? pic.height - fy : fy);
      if (shape !== 'free') w = h = Math.min(Math.max(w, h), grab.a ? pic.width - fx : fx, grab.b ? pic.height - fy : fy);
      crop = { x: grab.a ? fx : fx - w, y: grab.b ? fy : fy - h, w, h };
    }
    draw();
  };
  const up = e => {
    if (!touch.delete(e.pointerId)) return; const g = grab; if (touch.size) return; grab = null;
    if (g?.how === 'tap' && Math.hypot(e.clientX - g.c[0], e.clientY - g.c[1]) < 12) { const x = Math.floor(g.p[0]), y = Math.floor(g.p[1]); if (x < 0 || y < 0 || x >= pic.width || y >= pic.height) return; push(); base = { pic: copy(pic), seeds: [y * pic.width + x] }; if (!wipe(base.pic, base.seeds)) { past.pop(); base = null; } }
    sync();
  };
  const turn = flip => { push(); const w = pic.width, h = pic.height, n = flip ? canvas(w, h) : canvas(h, w), x = n.getContext('2d'); if (flip) { x.translate(w, 0); x.scale(-1, 1); crop = { ...crop, x: w - crop.x - crop.w }; } else { x.translate(h, 0); x.rotate(Math.PI / 2); crop = { x: h - crop.y - crop.h, y: crop.x, w: crop.h, h: crop.w }; } x.drawImage(pic, 0, 0); pic = n; base = null; sync(); };
  crop = all(); cv.onpointerdown = down; cv.onpointermove = move; cv.onpointerup = cv.onpointercancel = up;
  $('emode').onclick = e => { if (e.target.dataset.v) { mode = e.target.dataset.v; view = null; sync(); } };
  $('eshape').onclick = e => { const v = e.target.dataset.v; if (v) { push(); shape = v; if (v !== 'free') square(); sync(); } };
  $('etool').onclick = e => { if (e.target.dataset.v) { tool = e.target.dataset.v; sync(); } };
  $('eturn').onclick = () => turn(false); $('eflip').onclick = () => turn(true);
  $('ebg').onclick = () => { push(); base = { pic: copy(pic), seeds: edgeSeeds(pic.getContext('2d').getImageData(0, 0, pic.width, pic.height).data, pic.width, pic.height) }; if (!wipe(base.pic, base.seeds)) { past.pop(); base = null; } tool = 'tap'; sync(); };
  $('etol').value = tol; $('etol').oninput = e => { tol = +e.target.value; if (base) { wipe(base.pic, base.seeds); draw(); } };
  $('eundo').onclick = () => { const s = past.pop(); if (s) { ({ pic, crop, shape } = s); base = null; view = null; sync(); } };
  $('ereset').onclick = async () => { const o = await load(original); push(); pic = canvas(o.width, o.height); pic.getContext('2d').drawImage(o, 0, 0); crop = all(); shape = 'free'; base = null; view = null; sync(); };
  dlg.returnValue = ''; dlg.showModal(); sync(); const ro = new ResizeObserver(draw); ro.observe(cv);
  const how = await new Promise(r => { dlg.onclose = () => r(dlg.returnValue); }); ro.disconnect();
  if (how !== 'ok') return null;
  const c = Object.fromEntries(Object.entries(crop).map(([k, v]) => [k, Math.round(v)])), cut = canvas(c.w, c.h), x = cut.getContext('2d', { willReadFrequently: true });
  if (shape === 'circle') { x.beginPath(); x.ellipse(c.w / 2, c.h / 2, c.w / 2, c.h / 2, 0, 0, 7); x.clip(); } x.drawImage(pic, -c.x, -c.y);
  let d = x.getImageData(0, 0, cut.width, cut.height); const [l, t, w, h] = shape === 'circle' ? [0, 0, cut.width, cut.height] : extent(d.data, cut.width, cut.height, false), out = canvas(w, h); out.getContext('2d').drawImage(cut, -l, -t);
  d = out.getContext('2d').getImageData(0, 0, w, h); const s = study(d.data); if (!s.n) return null;
  return { src: out.toDataURL(s.clear || s.flat ? 'image/png' : 'image/jpeg', .92), w, h, ...s };
}

/** A pad to sign with a finger. Resolves a picture, or null. */
export async function sign() {
  const dlg = $('signer'), cv = $('scv'), strokes = []; let cur = null, q = 1;
  const paint = () => {
    const r = cv.getBoundingClientRect(); q = 3; cv.width = r.width * q; cv.height = r.height * q; const x = cv.getContext('2d'); x.scale(q, q); x.lineCap = x.lineJoin = 'round'; x.strokeStyle = x.fillStyle = '#000'; const t = +$('spen').value;
    for (const s of strokes) { x.lineWidth = t; x.beginPath(); x.moveTo(...s[0]); if (s.length < 3) { x.lineTo(s[0][0] + .1, s[0][1]); } else { for (let i = 1; i < s.length - 1; i++) x.quadraticCurveTo(...s[i], (s[i][0] + s[i + 1][0]) / 2, (s[i][1] + s[i + 1][1]) / 2); x.lineTo(...s.at(-1)); } x.stroke(); }
    $('sok').disabled = $('sundo').disabled = !strokes.length; $('shint').hidden = !!strokes.length;
  };
  const at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); if (cur) return; cur = [at(e)]; strokes.push(cur); paint(); };
  cv.onpointermove = e => { if (!cur) return; for (const v of e.getCoalescedEvents?.() ?? [e]) cur.push(at(v)); paint(); }; cv.onpointerup = cv.onpointercancel = () => { cur = null; };
  $('spen').oninput = paint; $('sundo').onclick = () => { strokes.pop(); paint(); }; dlg.returnValue = ''; dlg.showModal(); paint();
  const how = await new Promise(r => { dlg.onclose = () => r(dlg.returnValue); }); if (how !== 'ok' || !strokes.length) return null;
  const [l, t, w, h] = extent(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, false), out = canvas(w, h); out.getContext('2d').drawImage(cv, -l, -t); return { src: out.toDataURL(), w, h };
}
