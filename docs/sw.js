// Keeps one complete copy of the app on the phone, so it opens at once with no signal and never mixes two versions.
// NAME changes whenever a file does: run `npm run stamp` before publishing.
const NAME = 'quickburn-9c1e9125e2', FILES = ['./', 'index.html', 'style.css', 'app.js', 'lp2.js', 'art.js', 'edit.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'fonts/cinzel-400.woff2', 'fonts/cinzel-700.woff2', 'fonts/great-vibes-400.woff2', 'fonts/oswald-400.woff2', 'fonts/oswald-700.woff2', 'fonts/pacifico-400.woff2', 'fonts/playfair-display-400.woff2', 'fonts/playfair-display-700.woff2', 'fonts/rye-400.woff2', 'fonts/special-elite-400.woff2', 'fonts/stardos-stencil-700.woff2'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))).then(() => { c.add('heic/libheif-bundle.js').catch(() => {}); }))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== NAME && n !== 'quickburn-shared').map(n => caches.delete(n)))).then(() => self.clients.claim())));
// A picture sent from the gallery's Share menu arrives here. It stays on the phone.
const shared = async r => { const f = (await r.formData()).get('picture'); if (f) await (await caches.open('quickburn-shared')).put('picture', new Response(f, { headers: { 'content-type': f.type } })); return Response.redirect('./?shared', 303); };
const kept = async r => { const c = await caches.open(NAME), had = await c.match(r, { ignoreSearch: true }); if (had) return had; const got = await fetch(r); if (got.ok) c.put(r, got.clone()); return got; };
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (u.origin !== location.origin) return;
  if (e.request.method === 'POST' && u.pathname.endsWith('/share')) e.respondWith(shared(e.request)); else if (e.request.method === 'GET') e.respondWith(kept(e.request));
});
