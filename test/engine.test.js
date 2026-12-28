import test from 'node:test'; import assert from 'node:assert/strict'; import { existsSync, readFileSync } from 'node:fs';
import * as L from '../docs/lp2.js'; import { FakeLP2, decode } from './fake-lp2.js';
const hex = b => Buffer.from(b).toString('hex'), un = s => Uint8Array.from(Buffer.from(s, 'hex'));
const K = 0.05;
function rig(o = {}, lo = {}) { const f = new FakeLP2({ k: K, ...o }); const l = new L.Laser({ send: async b => f.write(b) }, { wait: K, ...lo }); f.out = b => l.receive(b); return { f, l }; }
const mask = (w, h, x = 0, y = 0, fn = () => 1) => ({ w, h, x, y, dots: Uint8Array.from({ length: w * h }, (_, i) => fn(i % w, (i / w) | 0) ? 1 : 0) });
const job = (m, o = {}) => { const id = L.newId(); return { id, file: L.imageFile(m, L.DETAIL.normal, id), power: 50, depth: 20, passes: 1, xMm: 0, yMm: 0, bitmap: true, ...o }; };

test('commands match captured vendor frames', () => {
  assert.equal(hex(L.cmd.status()), 'aabb080000000000000000');
  assert.equal(hex(L.cmd.stop()), 'aabb08ff000000000000ff');
  assert.equal(hex(L.cmd.pause()), 'aabb190104006500000000000000000000000000000000000001006b');
  assert.equal(hex(L.cmd.resume()), 'aabb1901020065000000000000000000000000000000000000010069');
  assert.equal(hex(L.cmd.announce(0x4f6)), 'aabb090501000004f6000100');
  assert.equal(hex(L.cmd.outline(39.6, 39.8 + .2, 10.2, 9.9, 1)).slice(0, 10), 'aabb110202');
  assert.equal(hex(L.cmd.outline(39.6, 39.6, 10.2, 9.9, 1)), 'aabb11020200660063018c018c00040107d002c3');
});
// The captures belong to another project, so they are read from its clone and not copied here.
const cap = process.env.LP2_CAPTURES;
test('files and burn commands match captured vendor jobs', { skip: !cap || !existsSync(cap) }, () => {
  let runs = 0, burns = 0;
  for (const j of JSON.parse(readFileSync(cap)).jobs) {
    const f = un(j.file), e = j.engrave, id = (f[5] << 24 | f[6] << 16 | f[7] << 8 | f[8]) >>> 0;
    assert.equal(hex(L.cmd.burn({ id, power: e.power, depth: e.depth, passes: e.passes, xMm: e.x, yMm: e.y, bitmap: e.dithered })), e.hex, j.capture); burns++;
    const d = f[0] === 0x40 ? (f[13] === 4 ? L.DETAIL.normal : L.DETAIL.fine) : L.DETAIL.normal;
    const strip = b => { const c = Buffer.from(b); c.fill(0, 34, 64); return c.toString('hex'); };
    if (f[0] === 0x40) { assert.equal(strip(L.runsFile(decode(f), d, id)), strip(f), j.capture); runs++; }
    if (f[0] === 0x10 && e.dithered) { assert.equal(strip(L.imageFile(decode(f), d, id, false)), strip(f), j.capture); runs++; }
  }
  console.log(`# vendor files rebuilt: ${runs}, burn commands: ${burns}`); assert.ok(runs >= 4 && burns >= 13);
});
test('1-bit header matches the vendor function', () => {
  const f = L.imageFile(mask(13, 2, 10, 20), L.DETAIL.normal, 0x12345678);
  assert.equal(hex(f.slice(0, 34)), '60000d00021234567804000a001400fe000000000000000000000000000000000000'); assert.equal(f.length, 64 + 4); assert.equal(hex(f.slice(64)), '00070007');
});
test('artwork survives encode and decode in every format', () => {
  const m = mask(97, 41, 30, 12, (x, y) => (x * 7 + y * 13) % 5 < 2 || x === y);
  for (const f of [L.runsFile(m, L.DETAIL.normal, 5), L.imageFile(m, L.DETAIL.normal, 5), L.imageFile(m, L.DETAIL.normal, 5, false)]) { const r = decode(f); assert.deepEqual([r.w, r.h, r.x, r.y], [97, 41, 30, 12]); assert.deepEqual(r.dots, m.dots); }
});
test('row alignment shifts odd rows only', () => { const a = L.alignRows(mask(3, 2, 5, 5), L.DETAIL.normal); assert.equal(a.x, 4); assert.deepEqual([...a.dots], [1, 1, 1, 0, 0, 1, 1, 1]); });
test('nothing outside the field, no silly settings', () => {
  assert.throws(() => L.imageFile(mask(20, 5, 990, 0), L.DETAIL.normal, 1)); assert.throws(() => L.runsFile(mask(5, 20, 0, 990), L.DETAIL.normal, 1));
  for (const bad of [{ power: 0 }, { power: 101 }, { depth: 0 }, { depth: 1.5 }, { passes: 21 }, { power: NaN }]) assert.throws(() => L.cmd.burn({ id: 1, power: 5, depth: 5, passes: 1, xMm: 0, yMm: 0, ...bad }));
});
test('replies split, joined or noisy still parse', () => { const r = new L.FrameReader(), a = L.frame([0xff, 0, 0]), n = [...[1, 0xaa, 9], ...a, ...a]; let got = 0; for (const b of n) got += r.push([b]).length; assert.equal(got, 2); assert.equal(new L.FrameReader().push(n).length, 2); });
test('a real 3.7.6 reply parses', () => { const { l } = rig(); let s; l.onStatus = v => (s = v); l.receive(un('aabb18000600000000000000000000000000000000000000020008')); assert.equal(s.mode, 6); assert.equal(s.usb, true); });

test('full job: sent, confirmed, burned once, finishes', async () => {
  const { f, l } = rig(); assert.equal(await l.hello(), 375); const seen = new Set();
  assert.equal(await l.run([job(mask(200, 60)), job(mask(50, 50))], p => seen.add(p.phase)), 'done');
  assert.equal(f.burns.length, 2); assert.equal(f.burns[0].depth, 20); assert.deepEqual([...seen], ['sending', 'burning']);
});
test('stop during a burn', async () => { const { f, l } = rig({ passMs: 1e6 }); const r = l.run([job(mask(20, 20)), job(mask(20, 20))]); while (!f.burns.length) await new Promise(r => setTimeout(r, 5)); assert.equal(await l.stop(), true); assert.equal(await r, 'stopped'); assert.equal(f.mode, 6); assert.equal(f.burns.length, 1); });
test('stop while sending never fires', async () => { const { f, l } = rig(); const r = l.run([job(mask(400, 200))]); while (!f.raw) await new Promise(r => setTimeout(r, 2)); await l.stop(); assert.equal(await r, 'stopped'); assert.equal(f.burns.length, 0); assert.equal(f.raw, null); });
test('stop in the gap between sending and burning never fires', async () => { const { f, l } = rig(); const r = l.run([job(mask(40, 20))]); while (!f.files.size) await new Promise(r => setTimeout(r, 1)); await new Promise(r => setTimeout(r, 15)); await l.stop(); assert.equal(await r, 'stopped'); assert.equal(f.burns.length, 0); });
test('unconfirmed stop is reported as danger', async () => { const { f, l } = rig({ passMs: 1e6, dead: {} }); const r = l.run([job(mask(20, 20))]).catch(e => e); while (!f.burns.length) await new Promise(r => setTimeout(r, 5)); f.dead.stop = true; await assert.rejects(l.stop(), e => e.kind === 'danger'); l.close(); await r; });
test('lost pieces: file is not burned, laser is freed, resent at the safe speed', async () => { const { f, l } = rig({ minGap: 40, k: 1 }, { wait: 1, pace: 8 }); f.passMs = 100; assert.equal(await l.run([job(mask(300, 100))]), 'done'); assert.ok(f.dropped > 0); assert.equal(l.pace, L.SAFE_PACE); assert.equal(f.burns.length, 1); assert.equal(decode(f.burns[0].file).dots.every(v => v === 1), true); });
test('speed test settles above the laser’s limit and burns nothing', async () => { const { f, l } = rig({ minGap: 25, k: 1 }, { wait: 1 }); const r = await l.tune(); assert.ok(r.pace >= 30 && r.pace < 60, String(r.pace)); assert.equal(f.burns.length, 0); assert.equal(f.raw, null); });
test('usb plugged in, laser error, silence and disconnect are all explained', async () => {
  await assert.rejects(rig({ usb: 2 }).l.run([job(mask(9, 9))]), /USB/);
  const h = rig(); h.f.err = 3; await assert.rejects(h.l.run([job(mask(9, 9))]), /hot/);
  const d = rig({ passMs: 1e6 }); const r = d.l.run([job(mask(20, 20))]).catch(e => e); while (!d.f.burns.length) await new Promise(r => setTimeout(r, 5)); d.f.dead.status = true; assert.equal((await r).kind, 'danger');
  const c = rig(); const q = c.l.run([job(mask(400, 300))]).catch(e => e); while (!c.f.raw) await new Promise(r => setTimeout(r, 2)); c.l.close(); assert.equal((await q).kind, 'lost'); assert.equal(c.f.burns.length, 0);
});

test('the same artwork again is burned without sending; new artwork is sent', async () => {
  const { f, l } = rig({ passMs: 200 }), a = () => job(mask(60, 20)); await l.run([a()]); await l.run([a()]); assert.equal(f.sent, 1); assert.equal(f.burns.length, 2); assert.equal(f.burns[0].id, f.burns[1].id);
  await l.run([job(mask(60, 21))]); assert.equal(f.sent, 2); f.files.clear(); await l.run([a()]); assert.equal(f.sent, 3); assert.equal(f.burns.length, 4);
});
