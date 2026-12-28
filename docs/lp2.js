// LaserPecker 2 protocol and job engine. No page code in here, so it can be tested on its own.
// Numbers on the wire are big-endian. A frame is: aa bb, length, payload, 16-bit sum of the payload.

export const BLE = {
  service: '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  write: '49535343-8841-43f4-a8d4-ecbe34729bb3',
  notify: '49535343-1e4d-4bd9-ba61-23c647249616',
};
export const FIELD_MM = 100;
// px is the dot pitch in 1/40 mm.
export const DETAIL = { normal: { px: 4, dpi: 254, perMm: 10 }, fine: { px: 2, dpi: 508, perMm: 20 } };
export const SAFE_PACE = 115; // ms between 179-byte pieces, as LaserPecker's own software does it
const PIECE = 179;

const u16 = n => [(n >> 8) & 255, n & 255];
const u32 = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const sum = p => { let s = 0; for (const b of p) s += b; return s & 0xffff; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

export const frame = p => Uint8Array.from([0xaa, 0xbb, p.length + 2, ...p, ...u16(sum(p))]);

/** Cuts whole valid frames out of a byte stream that can arrive in any sized pieces. */
export class FrameReader {
  buf = [];
  push(bytes) {
    this.buf.push(...bytes);
    const out = [];
    for (;;) {
      while (this.buf.length > 1 && !(this.buf[0] === 0xaa && this.buf[1] === 0xbb)) this.buf.shift();
      if (this.buf.length < 3) return out;
      const end = this.buf[2] + 3;
      if (this.buf.length < end) return out;
      const p = this.buf.slice(3, end - 2);
      if (this.buf[2] > 2 && sum(p) === ((this.buf[end - 2] << 8) | this.buf[end - 1])) { out.push(p); this.buf.splice(0, end); }
      else this.buf.splice(0, 2);
    }
  }
}

export const cmd = {
  status: () => frame([0, 0, 0, 0, 0, 0]),
  version: () => frame([0, 3, 0, 0, 0, 0]),
  files: () => frame([0, 1, 0, 0, 0, 0]),
  stop: () => frame([0xff, 0, 0, 0, 0, 0]),
  announce: size => frame([5, 1, ...u32(size), 0]),
  pause: () => frame([1, 4, 0, 0x65, ...Array(18).fill(0), 1]),
  resume: () => frame([1, 2, 0, 0x65, ...Array(18).fill(0), 1]),
  /** Low-power light tracing a box until stop. Millimetres in, tenths on the wire. */
  outline: (x, y, w, h, light) => frame([2, 2, ...[w, h, x, y].flatMap(v => u16(Math.max(0, Math.round(v * 10)))), 0, 4, light, 7, 0xd0]),
  /** depth is 1-100 as people see it (100 = longest burn). It goes out as 101 - depth. */
  burn: ({ id, power, depth, passes, xMm, yMm, bitmap }) => {
    for (const [n, v, hi] of [['power', power, 100], ['depth', depth, 100], ['passes', passes, 20]])
      if (!Number.isInteger(v) || v < 1 || v > hi) throw new Error(`Bad ${n}: ${v}`);
    return frame([1, 1, power, 101 - depth, ...u32(id), ...u16(Math.floor(xMm)), ...u16(Math.floor(yMm)), ...u16(passes), 0, 7, 0xd0, 1, bitmap ? 0 : 255, 60, 0, 0, 1]);
  },
};

export function parseStatus(p) {
  if (p[0] !== 0 || p.length < 15 || p.length > 40) return null;
  return {
    mode: p[1], sub: p[2], progress: p[3], error: p[6],
    id: ((p[8] << 24) | (p[9] << 16) | (p[10] << 8) | p[11]) >>> 0,
    pass: p[15] ?? 0, usb: p[21] === 2,
    active: p[1] === 1 && p[2] !== 3,
    paused: p[1] === 1 && p[2] === 4 || p[1] === 6 && p[2] === 4,
  };
}
export const ERRORS = {
  2: 'The design goes outside the laser’s area.', 3: 'The laser is too hot. Let it cool down.',
  4: 'The laser was moved while engraving.', 5: 'Something is blocking the laser.',
  6: 'The laser could not read the job.', 8: 'The tilt sensor failed its check.', 9: 'The laser’s memory failed its check.',
  10: 'The design goes outside the laser’s area.', 11: 'Flame alarm.', 12: 'The laser’s storage is full.',
};
// Firmware numbers that belong to the LP2, and those LaserPecker lists as taking 1-bit images.
const within = (v, ranges) => ranges.some(([a, b]) => v >= a && v <= b);
export const isLP2 = v => within(v, [[300, 399], [3000, 3099], [3500, 3599], [3700, 3799]]);
export const takesPacked = v => within(v, [[315, 349], [359, 369], [374, 399]]);

// ---- files. mask = { w, h, x, y, dots } : dots is 1 = burn, x/y the corner on the field, all in dots.

function header(start, name = 'Quickburn') {
  const h = new Uint8Array(64);
  h.set(start);
  h.set([...name].slice(0, 29).map(c => c.charCodeAt(0) & 127), 34);
  return h;
}
const join = (a, b) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
function check(m, d) {
  const max = FIELD_MM * d.perMm;
  if (m.w < 1 || m.h < 1 || m.x < 0 || m.y < 0 || m.x + m.w > max || m.y + m.h > max) throw new Error('The design goes outside the laser’s area.');
}

/** Solid artwork: one (start, row, length) triple per run of burned dots, alternating direction by row. */
export function runsFile(m, d, id) {
  check(m, d);
  const data = [];
  let right = true, count = 0;
  for (let y = 0; y < m.h; y++) {
    const spans = [];
    for (let x = 0, r = y * m.w; x < m.w; x++) if (m.dots[r + x]) { const s = x; while (x < m.w && m.dots[r + x]) x++; spans.push([s, x - s]); }
    if (!spans.length) continue;
    if (!right) spans.reverse();
    for (const [s, n] of spans) { data.push(...u16(right ? s + 1 : s + n + 1), ...u16(y + 1), ...u16(n)); count++; }
    right = !right;
  }
  return join(header([0x40, ...u16(m.w), ...u16(m.h), ...u32(id), ...u32(count), d.px, ...u16(m.x), ...u16(m.y), ...u16(d.dpi)]), Uint8Array.from(data));
}

/**
 * The 1-bit scanner lands rows travelling right one dot further over than rows travelling left.
 * Shifting the odd rows by one dot (with one spare column) lines them up again.
 */
export function alignRows(m, d) {
  const x = Math.max(0, m.x - 1), w = m.w + 1;
  if (x + w > FIELD_MM * d.perMm) return m;
  const dots = new Uint8Array(w * m.h);
  for (let y = 0; y < m.h; y++) dots.set(m.dots.subarray(y * m.w, (y + 1) * m.w), y * w + (y & 1));
  return { ...m, x, w, dots };
}

/** Photos: one bit per dot (0 = burn), each row padded to a whole byte. Or one byte per dot for older firmware. */
export function imageFile(m, d, id, packed = true) {
  check(m, d);
  const start = [packed ? 0x60 : 0x10, ...u16(m.w), ...u16(m.h), ...u32(id), d.px, ...u16(m.x), ...u16(m.y), ...u16(d.dpi)];
  if (!packed) return join(header(start), Uint8Array.from(m.dots, v => (v ? 0 : 255)));
  const stride = (m.w + 7) >> 3, data = new Uint8Array(stride * m.h).fill(255);
  for (let y = 0, i = 0; y < m.h; y++) for (let x = 0; x < m.w; x++, i++) if (m.dots[i]) data[y * stride + (x >> 3)] &= ~(128 >> (x & 7));
  return join(header(start), data);
}

export const newId = () => { for (;;) { const id = crypto.getRandomValues(new Uint32Array(1))[0]; if (id && id !== 0xffffffff) return id; } };

/** Names a file by its contents, whatever its ID, so a repeat can be recognised. */
export function fingerprint(f) { let a = 0x811c9dc5, b = 5381; for (let i = 0; i < f.length; i++) { const v = i > 4 && i < 9 ? 0 : f[i]; a = Math.imul(a ^ v, 0x01000193); b = (Math.imul(b, 33) + v) | 0; } return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${f.length}`; }

/** Seconds to engrave a photo, from timings published for firmware 3.7.6. Every dot costs time, blank or not. */
export const photoSeconds = (m, black, depth, passes) => passes * ((m.w * m.h * 0.65 + black * (0.5 + depth * 0.02)) / 1000 + m.h * 0.01);

export class LaserError extends Error { constructor(msg, kind = 'error') { super(msg); this.kind = kind; } }

/**
 * Runs the laser. link.send(bytes) writes one piece; call receive(bytes) with whatever comes back.
 * Rules it keeps: a burn is only started on a file the laser confirmed whole, a burn is never
 * restarted by itself, and Stop never waits behind anything else.
 */
export class Laser {
  constructor(link, { pace = SAFE_PACE, onStatus = () => {}, wait = 1, known = {}, onKnown = () => {} } = {}) {
    Object.assign(this, { link, pace, onStatus, k: wait, known, onKnown }); // known: fingerprint -> ID of files the laser confirmed whole
    this.reader = new FrameReader(); this.waiters = new Set(); this.writing = Promise.resolve();
    this.closed = false; this.uploading = false; this.stopping = false; this.running = false; this.firmware = 0; this.usb = false;
  }
  receive(bytes) {
    for (const p of this.reader.push(bytes)) {
      const s = parseStatus(p);
      if (s) { this.usb = s.usb; this.onStatus(s); }
      for (const w of this.waiters) if (w.match(p)) { w.done(p); break; }
    }
  }
  close() { this.closed = true; for (const w of [...this.waiters]) w.fail(new LaserError('The laser disconnected.', 'lost')); }
  send(bytes) {
    const go = () => { if (this.closed) throw new LaserError('The laser disconnected.', 'lost'); return this.link.send(bytes); };
    const p = this.writing.then(go);
    this.writing = p.catch(() => {});
    return p;
  }
  expect(match, ms, what) {
    let w;
    const p = new Promise((res, rej) => {
      const t = setTimeout(() => w.fail(new LaserError(`The laser didn’t answer (${what}).`, 'silent')), ms * this.k);
      const end = f => v => { clearTimeout(t); this.waiters.delete(w); f(v); };
      w = { match, done: end(res), fail: end(rej) };
      if (this.closed) w.fail(new LaserError('The laser disconnected.', 'lost')); else this.waiters.add(w);
    });
    p.catch(() => {});
    return p;
  }
  async ask(bytes, match, ms, what) { const r = this.expect(match, ms, what); await this.send(bytes); return r; }

  async hello() {
    const p = await this.ask(cmd.version(), p => p[0] === 0 && p.length >= 7 && p.length < 15, 4000, 'version');
    this.firmware = (p[1] << 8) | p[2];
    await this.status();
    return this.firmware;
  }
  async status() { return parseStatus(await this.ask(cmd.status(), p => !!parseStatus(p), 2500, 'status')); }
  /** IDs of the files the laser is holding. It keeps the last few dozen. */
  async stored() {
    const p = await this.ask(cmd.files(), p => p[0] === 0 && p.length > 100, 2500, 'files'), ids = new Set();
    for (let i = 2; i + 4 <= p.length && ids.size < p[1]; i += 4) ids.add(((p[i] << 24) | (p[i + 1] << 16) | (p[i + 2] << 8) | p[i + 3]) >>> 0);
    return ids;
  }
  /** Gives a job a new ID. The laser never replaces a file it already holds under an ID, damaged or not. */
  rename(job) { job.id = newId(); job.file.set(u32(job.id), 5); }
  exit(ms = 4000) { return this.ask(cmd.stop(), p => p[0] === 0xff && p[1] === 0, ms, 'stop'); }

  outline(x, y, w, h, light) { if (this.uploading || this.running) return; this.outlining = true; return this.send(cmd.outline(x, y, w, h, light)); }
  async outlineOff() { this.outlining = false; try { await this.exit(); } catch (e) { if (e.kind !== 'silent') throw e; await this.exit(10000); } }

  /** Stops a burn now. While a file is still going over, nothing is firing: the send finishes and the burn is skipped. */
  async stop() {
    this.stopping = true;
    if (this.uploading) return true;
    for (let i = 0; i < 4; i++) {
      try { await this.exit(1500); const s = await this.status(); if (!s.active && s.mode !== 2) return true; }
      catch (e) { if (e.kind === 'lost') throw e; }
    }
    throw new LaserError('The laser has not confirmed the stop. Switch it off at the plug now.', 'danger');
  }
  pause() { return this.ask(cmd.pause(), p => p[0] === 1 && p[1] === 4, 3000, 'pause'); }
  resume() { return this.ask(cmd.resume(), p => p[0] === 1 && p[1] === 2, 3000, 'resume'); }

  async upload(file, onSent = () => {}, pace = this.pace) {
    this.uploading = true;
    const isFile = n => p => p[0] === 5 && p[1] === n;
    try {
      const ok = await this.ask(cmd.announce(file.length), p => isFile(1)(p) || (p[0] === 0xff && p[1] === 1), 30000, 'getting ready for a file');
      if (ok[0] === 0xff) throw new LaserError('The laser is refusing files. Switch it off and on, then connect again.', 'stuck');
      if (ok[2] !== 1) throw new LaserError('The laser has no room for this job.');
      let got = null;
      const received = this.expect(isFile(2), 600000, 'file').then(p => (got = p));
      received.catch(() => {});
      const put = async (bytes, gap) => {
        const t = performance.now();
        await this.send(bytes);
        const left = gap * this.k - (performance.now() - t);
        if (left > 0) await sleep(left);
      };
      for (let i = 0; i < file.length; i += PIECE) { await put(file.slice(i, i + PIECE), pace); onSent(Math.min(i + PIECE, file.length), file.length); }
      const until = async ms => { for (let t = 0; t < ms && !got && !this.closed; t += 50) await sleep(50 * this.k); };
      await until(4000);
      if (!got) {
        // Pieces went missing, so the laser is still counting. Fill the gap with blanks so it stops waiting; this file is never burned.
        const blank = new Uint8Array(PIECE).fill(255);
        for (let i = 0; i < file.length + PIECE && !got && !this.closed; i += PIECE) await put(blank, SAFE_PACE);
        await until(2000);
        if (this.closed) throw new LaserError('The laser disconnected.', 'lost');
        throw got ? new LaserError('Part of the job was lost on the way.', 'dropped')
          : new LaserError('The laser is stuck waiting for a file. Switch it off and on, then connect again.', 'stuck');
      }
      if (got[2] !== 1) throw new LaserError('The laser rejected the file.', 'dropped');
    } finally { this.uploading = false; }
  }

  /** jobs: [{ file, id, power, depth, passes, xMm, yMm, bitmap }]. Resolves 'done' or 'stopped'. */
  async run(jobs, onProgress = () => {}) {
    if (this.running) throw new LaserError('The laser is already working.');
    this.running = true; this.stopping = false;
    try {
      for (const [i, job] of jobs.entries()) {
        const at = { job: i, jobs: jobs.length };
        onProgress({ ...at, phase: 'sending', part: 0 });
        await this.outlineOff();
        const s = await this.status();
        if (s.usb) throw new LaserError('Unplug the USB cable from the laser. It ignores Bluetooth jobs while USB is connected.');
        if (s.active) throw new LaserError('The laser is already engraving. Press Stop first.');
        if (s.error > 1) throw new LaserError(ERRORS[s.error] ?? `The laser reports error ${s.error}.`);
        if (this.stopping) return 'stopped';
        const sent = (n, all) => onProgress({ ...at, phase: 'sending', part: n / all });
        const print = fingerprint(job.file), held = this.known[print];
        if (held && (await this.stored().catch(() => new Set())).has(held)) {
          job.id = held; // same artwork in the same place, already on the laser
          if (this.stopping) return 'stopped';
          if (await this.burn(job, at, onProgress) === 'stopped') return 'stopped';
          continue;
        }
        try { await this.upload(job.file, sent); }
        catch (e) {
          if (e.kind !== 'dropped' || this.pace >= SAFE_PACE || this.stopping) throw e;
          this.pace = SAFE_PACE; // nothing has fired; go back to the proven speed and send it again
          await this.exit();
          this.rename(job);
          await this.upload(job.file, sent);
        }
        delete this.known[print]; this.known[print] = job.id;
        for (const k of Object.keys(this.known).slice(0, -30)) delete this.known[k];
        this.onKnown(this.known);
        await sleep(1100 * this.k);
        if (this.stopping) return 'stopped';
        if (await this.burn(job, at, onProgress) === 'stopped') return 'stopped';
      }
      return 'done';
    } finally { this.running = false; }
  }

  async burn(job, at, onProgress) {
    onProgress({ ...at, phase: 'burning', part: 0 });
    // If this answer is lost the laser may still be firing, so go on to watch its status either way.
    await this.ask(cmd.burn(job), p => p[0] === 1 && p[1] === 1, 5000, 'start').catch(e => { if (e.kind === 'lost') throw e; });
    if (this.stopping) { await this.stop(); return 'stopped'; }
    let seen = false, quiet = 0, idle = 0;
    const began = performance.now();
    for (;;) {
      await sleep(700 * this.k);
      let s;
      try { s = await this.status(); quiet = 0; }
      catch (e) { if (e.kind === 'lost') throw e; if (++quiet >= 4) throw new LaserError('The laser stopped answering and may still be firing. Watch it, and switch it off at the plug if needed.', 'danger'); continue; }
      if (s.error > 1 || s.mode === 5) { await this.stop(); throw new LaserError(ERRORS[s.error] ?? `The laser reports error ${s.error}.`); }
      if (s.active) {
        seen = true; idle = 0;
        const pass = Math.min(Math.max(s.pass, 1), job.passes);
        onProgress({ ...at, phase: s.paused ? 'paused' : 'burning', part: Math.min(1, (pass - 1 + s.progress / 100) / job.passes) });
      } else if (s.paused) onProgress({ ...at, phase: 'paused' });
      else if (this.stopping) return 'stopped';
      else if (seen || s.id === job.id) { if (++idle >= 2) { onProgress({ ...at, phase: 'burning', part: 1 }); return 'done'; } }
      else if (performance.now() - began > 15000 * this.k) { await this.stop(); throw new LaserError('The laser didn’t start the job.'); }
    }
  }

  /** Finds how fast this phone can send, using blank files that are never burned. */
  async tune(onStep = () => {}) {
    if (this.running || this.uploading) throw new LaserError('Wait until the laser is free.');
    this.running = true;
    let best = null;
    try {
      const blank = { w: 800, h: 80, x: 0, y: 0, dots: new Uint8Array(64000) };
      for (const pace of [SAFE_PACE, 60, 30, 15, 8]) {
        onStep(pace);
        await this.exit();
        const file = imageFile(blank, DETAIL.normal, newId()), t = performance.now();
        try { await this.upload(file, undefined, pace); }
        catch (e) { if (e.kind !== 'dropped' || best === null) throw e; break; }
        best = { pace, rate: file.length / ((performance.now() - t) / 1000) };
        await sleep(400 * this.k);
      }
      this.pace = best.pace === SAFE_PACE ? SAFE_PACE : Math.ceil(best.pace * 1.25); // a little slack
      return { ...best, pace: this.pace };
    } finally { this.running = false; }
  }
}
