/* Service worker del player web en modo APARATO (fold.html?device=1; Samsung Galaxy Fold y cualquier Android/Chrome).
 * Ámbito /fold: no toca el canal ni el resto de admira.tv (sw.js sigue con lo suyo en /).
 *  1) SHELL: fold.html y sus módulos, red-primero con rescate desde caché → la web app arranca sin internet.
 *  2) PSEUDOSTREAMING: la página manda {type:'admira:prefetch', urls} con las piezas de su playlist; se bajan enteras a la
 *     caché 'admira-fold-media' (una cada vez) y, desde entonces, cada petición de vídeo/imagen del Stock se sirve desde
 *     el disco del teléfono, con rangos (206) para que <video> pueda buscar. Lo que sale de la playlist se purga.
 *  3) Todo lo demás (APIs, telemetría) va a la red.
 * DeepAgent Neo, 22-nov-2026. */
const SHELL_CACHE = 'admira-fold-shell-v1';
const MEDIA_CACHE = 'admira-fold-media';
const SHELL = ['/fold.html', '/assets/apple-watch-player.mjs', '/assets/device-mode.mjs', '/assets/device-logic.mjs', '/assets/galleon-schedule.mjs',
  '/assets/galleon-layout.mjs', '/assets/apple-watch-sync.mjs', '/assets/apple-watch-layout.mjs'];
const MEDIA_HOSTS = new Set(['stock.admira.store', 'api.admira.store', 'pub-9c3c3b9d8f4a4d0c9f4c1f5a3b6d7e8f.r2.dev']);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL_CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('admira-fold-shell-') && key !== SHELL_CACHE) await caches.delete(key);
    await self.clients.claim();
    await report();
  })());
});

const isMedia = url => MEDIA_HOSTS.has(url.hostname) && /\.(mp4|m4v|mov|webm|jpg|jpeg|png|gif|webp)(\?|$)/i.test(url.pathname + url.search);
const mediaKey = url => url.origin + url.pathname + url.search;

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin === location.origin && (SHELL.includes(url.pathname) || url.pathname === '/fold')) {
    event.respondWith(shell(event.request, url));
    return;
  }
  if (isMedia(url) && event.request.method === 'GET') {
    event.respondWith(media(event.request, url));
  }
});

async function shell(request, url) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh.ok) await cache.put(url.pathname, fresh.clone());
    return fresh;
  } catch {
    return (await cache.match(url.pathname)) || Response.error();
  }
}

async function media(request, url) {
  const cache = await caches.open(MEDIA_CACHE);
  const cached = await cache.match(mediaKey(url));
  if (!cached) return fetch(request);
  const range = request.headers.get('range');
  if (!range) return cached;
  const blob = await cached.blob();
  const match = /bytes=(\d+)-(\d*)/.exec(range);
  const start = match ? Number(match[1]) : 0;
  const end = match && match[2] ? Math.min(Number(match[2]), blob.size - 1) : blob.size - 1;
  if (start >= blob.size) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + blob.size } });
  return new Response(blob.slice(start, end + 1), { status: 206, headers: {
    'Content-Type': cached.headers.get('Content-Type') || 'application/octet-stream', 'Content-Range': 'bytes ' + start + '-' + end + '/' + blob.size,
    'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' } });
}

// ── Descarga previa de la playlist ──
let queue = [];
let wanted = new Set();
let downloading = null;
self.addEventListener('message', event => {
  if (event.data?.type !== 'admira:prefetch' || !Array.isArray(event.data.urls)) return;
  wanted = new Set(event.data.urls.map(u => { try { return mediaKey(new URL(u)); } catch { return ''; } }).filter(Boolean));
  queue = [...wanted];
  event.waitUntil(pump());
});

async function pump() {
  const cache = await caches.open(MEDIA_CACHE);
  for (const key of await cache.keys()) if (!wanted.has(key.url)) await cache.delete(key); // purga lo que ya no está en la playlist
  await report();
  if (downloading) return;
  while (queue.length) {
    const key = queue.shift();
    if (await cache.match(key)) continue;
    downloading = key;
    try {
      const response = await fetch(key, { mode: 'cors', cache: 'no-store' });
      if (response.ok && response.status === 200) await cache.put(key, response);
    } catch { /* sin red ahora: la próxima lista lo reintenta */ }
    downloading = null;
    await report();
  }
}

async function report() {
  const cache = await caches.open(MEDIA_CACHE);
  const keys = (await cache.keys()).map(request => request.url).filter(url => wanted.size ? wanted.has(url) : true);
  const pending = queue.length + (downloading ? 1 : 0);
  for (const client of await self.clients.matchAll({ includeUncontrolled: true })) client.postMessage({ type: 'admira:cache', local: keys.length, pending, keys });
}
