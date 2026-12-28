// A strict stand-in for an LP2: checks every frame itself, counts raw file bytes, and loses pieces sent too fast.
export class FakeLP2 {
  constructor({ minGap = 0, k = 1, sw = 375, usb = 1, passMs = 3000, dead = {} } = {}) {
    Object.assign(this, { minGap, k, sw, usb, passMs, dead });
    this.files = new Map(); this.burns = []; this.log = []; this.raw = null; this.mode = 6; this.sub = 0; this.cur = 0; this.pct = 0; this.last = -1e9; this.dropped = 0; this.out = () => {}; this.err = 0;
  }
  reply(p, late = 5) { const s = p.reduce((a, b) => a + b, 0) & 65535; const f = Uint8Array.from([0xaa, 0xbb, p.length + 2, ...p, s >> 8, s & 255]);
    setTimeout(() => { this.out(f.slice(0, 5)); this.out(f.slice(5)); }, late * this.k); }
  tick() { if (this.mode === 1 && this.sub !== 4) { const e = performance.now() - this.t0; this.pct = Math.min(100, Math.floor(e / (this.passMs * this.k) * 100)); if (this.pct >= 100) { this.mode = 6; this.sub = 255; } } }
  write(b) {
    if (b.length > 179) throw new Error('piece too long');
    const now = performance.now(), gap = now - this.last; this.last = now;
    if (this.raw) {
      if (gap < this.minGap * this.k && this.raw.data.length > 700) { this.dropped++; return; }
      this.raw.data.push(...b);
      if (this.raw.data.length >= this.raw.size) {
        const d = Uint8Array.from(this.raw.data.slice(0, this.raw.size)); this.raw = null;
        const id = ((d[5] << 24) | (d[6] << 16) | (d[7] << 8) | d[8]) >>> 0; if (!this.files.has(id)) this.files.set(id, d); this.sent = (this.sent ?? 0) + 1; // like the real one, keeps the old file
        while (this.files.size > 31) this.files.delete(this.files.keys().next().value);
        this.reply([5, 2, 1, 0, 0, 0, 0]); this.reply([0xff, 1, 0, 0, 0, 0], 6);
      }
      return;
    }
    if (b[0] !== 0xaa || b[1] !== 0xbb || b[2] !== b.length - 3) { this.log.push('noise'); return; }
    const p = [...b.slice(3, -2)], s = p.reduce((a, c) => a + c, 0) & 65535;
    if ((b[b.length - 2] << 8 | b[b.length - 1]) !== s) throw new Error('bad checksum');
    this.tick();
    if (p[0] === 0 && p[1] === 0) { if (this.dead.status) return; const r = Array(22).fill(0); r[1] = this.mode; r[2] = this.sub; r[3] = this.pct; r[6] = this.err; [24, 16, 8, 0].forEach((n, i) => (r[8 + i] = (this.cur >>> n) & 255)); r[15] = 1; r[21] = this.usb; return this.reply(r); }
    if (p[0] === 0 && p[1] === 3) return this.reply([0, this.sw >> 8, this.sw & 255, 1, 0x32, 0x1e, 0x86, 0, 3]);
    if (p[0] === 0 && p[1] === 1) { const r = Array(128).fill(255); r[0] = 0; r[1] = this.files.size; [...this.files.keys()].forEach((id, i) => [24, 16, 8, 0].forEach((n, j) => (r[2 + i * 4 + j] = (id >>> n) & 255))); return this.reply(r); }
    if (p[0] === 0xff) { this.log.push('stop'); if (this.dead.stop) return; if (this.mode !== 6) { this.mode = 6; this.sub = 255; } return this.reply([0xff, 0, 0, 0, 0, 0]); }
    if (p[0] === 5 && p[1] === 1) { this.log.push('announce'); this.raw = { size: (p[2] << 24 | p[3] << 16 | p[4] << 8 | p[5]) >>> 0, data: [] }; return this.reply([5, 1, 1, 0, 0, 0, 0]); }
    if (p[0] === 2 && p[1] === 2) { this.log.push('outline'); this.box = [6, 8, 2, 4].map(i => (p[i] << 8 | p[i + 1]) / 10); this.light = p[12]; this.mode = 2; this.sub = 2; return this.reply([2, 2, 0, 1, 0, 0]); }
    if (p[0] === 1) {
      if (p[1] === 4) { this.sub = 4; this.held = performance.now(); return this.reply([1, 4, 0, 0, 0, 0]); }
      if (p[1] === 2) { this.sub = 2; this.t0 += performance.now() - this.held; return this.reply([1, 2, 0, 0, 0, 0]); }
      const id = ((p[4] << 24) | (p[5] << 16) | (p[6] << 8) | p[7]) >>> 0;
      if (!this.files.has(id)) throw new Error('burn of a file the laser does not have');
      this.log.push('burn'); this.burns.push({ id, power: p[2], depth: 101 - p[3], passes: p[12] << 8 | p[13], file: this.files.get(id) });
      this.mode = 1; this.sub = 1; this.cur = id; this.pct = 0; this.t0 = performance.now(); return this.reply([1, 1, 0, 0, 0, 0]);
    }
    throw new Error('unknown command ' + p);
  }
}
/** Turns a stored file back into dots, by the documented format only. */
export function decode(f) {
  const w = f[1] << 8 | f[2], h = f[3] << 8 | f[4], dots = new Uint8Array(w * h), d = f.slice(64);
  if (f[0] === 0x60) { const st = (w + 7) >> 3; if (d.length !== st * h) throw new Error('length'); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) dots[y * w + x] = d[y * st + (x >> 3)] >> (7 - (x & 7)) & 1 ? 0 : 1; return { w, h, x: f[10] << 8 | f[11], y: f[12] << 8 | f[13], dots }; }
  if (f[0] === 0x10) { for (let i = 0; i < w * h; i++) dots[i] = d[i] ? 0 : 1; return { w, h, x: f[10] << 8 | f[11], y: f[12] << 8 | f[13], dots }; }
  let right = true, row = -1;
  for (let i = 0; i < d.length; i += 6) { const s = d[i] << 8 | d[i + 1], y = d[i + 2] << 8 | d[i + 3], n = d[i + 4] << 8 | d[i + 5]; if (row >= 0 && y !== row) right = !right; row = y; const a = right ? s - 1 : s - 1 - n; for (let x = a; x < a + n; x++) dots[(y - 1) * w + x] = 1; }
  return { w, h, x: f[14] << 8 | f[15], y: f[16] << 8 | f[17], dots };
}
