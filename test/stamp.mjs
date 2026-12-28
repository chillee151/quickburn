// Gives the offline copy a new name whenever a file in docs/ changes, so phones pick up the whole new version together.
import { createHash } from 'node:crypto'; import { readFileSync, writeFileSync } from 'node:fs';
const at = f => new URL('../docs/' + f, import.meta.url), plain = f => readFileSync(at(f), f.endsWith('.html') ? 'utf8' : undefined);
export function stamp(write) {
  const sw = readFileSync(at('sw.js'), 'utf8'), page = plain('index.html'), bare = page.replace(/\?v=\w+/g, ''), h = createHash('sha256').update(sw.replace(/quickburn-\w+', FILES/, '')).update(bare);
  for (const f of [...sw.match(/FILES = \[(.*?)\]/s)[1].matchAll(/'([^']+)'/g)].map(m => m[1]).filter(f => f !== './' && f !== 'index.html')) h.update(plain(f));
  const v = h.digest('hex').slice(0, 10), sw2 = sw.replace(/'quickburn-\w+', FILES/, `'quickburn-${v}', FILES`), page2 = bare.replace('href="style.css"', `href="style.css?v=${v}"`).replace('src="app.js"', `src="app.js?v=${v}"`);
  if (write) { writeFileSync(at('sw.js'), sw2); writeFileSync(at('index.html'), page2); } return { v, current: sw === sw2 && page === page2 };
}
if (process.argv[1]?.endsWith('stamp.mjs')) console.log('version', stamp(true).v);
