// Turns pictures into dots the laser can burn. No page code here, so it can be tested on its own.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const STYLES = { photo: 'Photo', lines: 'Lines', sketch: 'Sketch', drawing: 'Drawing', solid: 'Logo' };
/** Which way the laser burns a style: photos dot by dot, everything else as solid strokes. */
export const kindOf = style => (style === 'photo' ? 'photo' : 'solid');

/** Average of the square around each point. Radius in points. */
export function blur(g, w, h, r) {
  r = Math.max(1, Math.round(r)); const W = w + 1, sum = new Float64Array(W * (h + 1)), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) { row += g[y * w + x]; sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row; }
  for (let y = 0, i = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1); for (let x = 0; x < w; x++, i++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1); out[i] = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((x1 - x0) * (y1 - y0)); } }
  return out;
}
/** Drops dots with almost no neighbours, which only make dirt on wood. */
export function tidy(dots, w, h, min = 3) {
  const was = dots.slice();
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (was[i]) { let n = 0; for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) n += was[b * w + a]; if (n < min) dots[i] = 0; }
  return dots;
}
/** RGBA pixels to dots. o: { style, tone -100..100, inv, lo, hi, pop 0..1 }. Transparent parts never burn. */
export function toDots(px, w, h, perMm, o) {
  const n = w * h, g = new Float32Array(n), al = new Float32Array(n), dots = new Uint8Array(n), tone = o.tone ?? 0, tonal = o.style === 'photo' || o.style === 'lines';
  const lo = tonal ? o.lo ?? 0 : 0, span = tonal ? Math.max(30, (o.hi ?? 255) - lo) : 255;
  for (let i = 0, j = 0; i < n; i++, j += 4) { const a = al[i] = px[j + 3] / 255; let v = a ? clamp((px[j] * .299 + px[j + 1] * .587 + px[j + 2] * .114 - lo) / span, 0, 1) : 1; if (o.inv && a) v = 1 - v; g[i] = v; }
  if (tonal) {
    // Wood shows far fewer grays than a screen, so local contrast and edges are lifted before the picture becomes dots.
    const k = o.pop ?? .6, gam = 2 ** (tone / 60);
    if (k) { const wide = blur(g, w, h, perMm * 2.5), near = blur(g, w, h, perMm * .2); for (let i = 0; i < n; i++) g[i] = clamp(g[i] + k * .7 * (g[i] - wide[i]) + k * 1.1 * (g[i] - near[i]), 0, 1); }
    for (let i = 0; i < n; i++) g[i] = g[i] ** gam;
  }
  for (let i = 0; i < n; i++) g[i] = g[i] * al[i] + 1 - al[i];
  if (o.style === 'photo') {
    for (let y = 0; y < h; y++) { // Floyd-Steinberg, alternating direction so no diagonal streaks build up
      const dir = y & 1 ? -1 : 1;
      for (let k = 0, x = dir > 0 ? 0 : w - 1; k < w; k++, x += dir) {
        const i = y * w + x, on = g[i] < .5 && al[i] > .02, e = g[i] - (on ? 0 : 1); dots[i] = on ? 1 : 0;
        const fwd = x + dir >= 0 && x + dir < w, back = x - dir >= 0 && x - dir < w;
        if (fwd) g[i + dir] += e * 7 / 16;
        if (y + 1 < h) { g[i + w] += e * 5 / 16; if (back) g[i + w - dir] += e * 3 / 16; if (fwd) g[i + w + dir] += e / 16; }
      }
    }
    return dots;
  }
  if (o.style === 'lines') { // like a banknote: level strokes that swell where the picture is dark
    const p = Math.max(5, Math.round(perMm * .6)), order = [...Array(p).keys()].sort((a, b) => Math.abs(a - (p - 1) / 2) - Math.abs(b - (p - 1) / 2)), rank = []; order.forEach((r, i) => (rank[r] = i));
    const s = blur(g, w, h, perMm * .12), mix = [0, 2, 1, 3];
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const dark = 1 - s[i]; dots[i] = dark > .05 && dark * 1.04 > (rank[y % p] + .25 + mix[(x >> 1) & 3] / 6) / p ? 1 : 0; }
    return dots;
  }
  if (o.style === 'sketch') { // keeps only what is darker than its surroundings, so edges become pen strokes
    const b = blur(g, w, h, perMm * .7), near = blur(g, w, h, perMm * .08);
    for (let i = 0; i < n; i++) dots[i] = near[i] / (b[i] + .03) < .86 + tone / 700 ? 1 : 0;
    return tidy(dots, w, h, 4);
  }
  if (o.style === 'drawing') { // shaded pen art: compared with the area around it, so strokes show on light and dark parts alike
    const b = blur(g, w, h, perMm * .8);
    for (let i = 0; i < n; i++) dots[i] = g[i] < clamp(b[i] * .92 - .02, .16, .72) + tone / 400 ? 1 : 0;
    return tidy(dots, w, h);
  }
  for (let i = 0; i < n; i++) dots[i] = g[i] - tone / 250 * al[i] < .5 ? 1 : 0;
  return dots;
}

/** What kind of picture this is, and its darkest and lightest useful grays. */
export function study(d) {
  const hist = new Uint32Array(256); let n = 0, clear = 0, ends = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) { clear++; continue; } hist[Math.round(d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114)]++; n++; }
  for (let i = 0; i < 256; i++) if (i < 45 || i > 210) ends += hist[i];
  const cut = q => { let s = 0, i = 0; while (i < 255 && (s += hist[i]) < n * q) i++; return i; };
  return { n, clear: clear > 0, flat: ends / (n || 1) > .9, mid: n ? (n - ends) / n : 0, lo: cut(.01), hi: cut(.99) };
}
const ink = (d, i) => d[i * 4 + 3] > 127 && d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2] < 690;
/** Clears lone specks of 1 to 3 pixels from flat artwork. One stray pixel off to the side would shift and shrink the whole design. */
export function dust(d, w, h) {
  let n = 0;
  for (let i = 0; i < w * h; i++) if (ink(d, i)) {
    const p = [i];
    for (let k = 0; k < p.length && p.length < 4; k++) { const x = p[k] % w, y = (p[k] - x) / w; for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) { const q = b * w + a; if (ink(d, q) && !p.includes(q)) p.push(q); } }
    if (p.length < 4) { for (const q of p) d[q * 4] = d[q * 4 + 1] = d[q * 4 + 2] = 255; n++; }
  }
  return n;
}
/** The part of a picture that has something in it: [left, top, width, height]. */
export function extent(d, w, h, white = true) {
  let l = w, t = h, r = -1, b = -1;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (white ? ink(d, i) : d[i * 4 + 3] > 20) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
  return r < l ? [0, 0, w, h] : [l, t, r - l + 1, b - t + 1];
}
/** Makes everything joined to the seeds, and close to their color, see-through. Returns how many pixels went. */
export function clearFrom(d, w, h, seeds, tol) {
  const seen = new Uint8Array(w * h), todo = []; let n = 0, r = 0, g = 0, b = 0, c = 0;
  for (const s of seeds) if (d[s * 4 + 3]) { r += d[s * 4]; g += d[s * 4 + 1]; b += d[s * 4 + 2]; c++; }
  if (!c) return 0; r /= c; g /= c; b /= c;
  const far = i => Math.hypot(d[i * 4] - r, d[i * 4 + 1] - g, d[i * 4 + 2] - b), step = (i, j) => Math.hypot(d[i * 4] - d[j * 4], d[i * 4 + 1] - d[j * 4 + 1], d[i * 4 + 2] - d[j * 4 + 2]);
  for (const s of seeds) if (!seen[s] && far(s) <= tol) { seen[s] = 1; todo.push(s); }
  // Lets the color drift a little from pixel to pixel, so a shadow across the paper goes too.
  const go = (i, j) => { if (!seen[j] && (d[j * 4 + 3] === 0 || far(j) <= tol || (far(j) <= tol * 2 && step(i, j) <= tol / 6))) { seen[j] = 1; todo.push(j); } };
  while (todo.length) { const i = todo.pop(), x = i % w; if (d[i * 4 + 3]) { d[i * 4 + 3] = 0; n++; } if (x) go(i, i - 1); if (x < w - 1) go(i, i + 1); if (i >= w) go(i, i - w); if (i < w * (h - 1)) go(i, i + w); }
  return n;
}
/** Clears the thin crumbs left where two colors blended, which would otherwise burn as specks. Anything 3 pixels thick stays. */
export function crumbs(d, w, h) {
  const seen = new Uint8Array(w * h), on = i => d[i * 4 + 3] > 0;
  for (let s = 0; s < w * h; s++) if (!seen[s] && on(s)) {
    const part = [s]; let thick = false; seen[s] = 1;
    for (let k = 0; k < part.length; k++) { const i = part[k], x = i % w, near = [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w < w * h ? i + w : -1]; if (near.every(j => j >= 0 && on(j))) thick = true; for (const j of near) if (j >= 0 && !seen[j] && on(j)) { seen[j] = 1; part.push(j); } }
    if (!thick && part.length < 80) for (const i of part) d[i * 4 + 3] = 0;
  }
}
/** The pixels around the outside that share the most common edge color. */
export function edgeSeeds(d, w, h) {
  const e = []; for (let x = 0; x < w; x++) e.push(x, (h - 1) * w + x); for (let y = 0; y < h; y++) e.push(y * w, y * w + w - 1);
  const live = e.filter(i => d[i * 4 + 3] > 127); if (!live.length) return [];
  const med = k => { const v = live.map(i => d[i * 4 + k]).sort((a, b) => a - b); return v[v.length >> 1]; }, m = [med(0), med(1), med(2)];
  return live.filter(i => Math.hypot(d[i * 4] - m[0], d[i * 4 + 1] - m[1], d[i * 4 + 2] - m[2]) < 60);
}
