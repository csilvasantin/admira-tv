import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

const demos = JSON.parse(readFileSync(new URL('./demos.json', import.meta.url)));
const settings = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
const { port, key, browser, profile, idleMs } = settings;
const origin = `http://127.0.0.1:${port}`;
const playlistUrl = 'https://admira.tv/api/playlist?screen=admira-tv-streamdeck&player=1';
const page = readFileSync(new URL('./player.html', import.meta.url));
const script = readFileSync(new URL('./playback.js', import.meta.url));
const clients = new Set();
let state = { revision: Date.now(), demo: null };
let idleTimer, heartbeat, windowStartingUntil = 0;
let playlist, playlistAt = 0, fetching;

function select(demo) {
  clearTimeout(idleTimer);
  state = { revision: state.revision + 1, demo };
  if (demo) idleTimer = setTimeout(() => select(null), idleMs);
  for (const client of clients) client.write(`data: ${JSON.stringify(state)}\n\n`);
}

function openPlayer() {
  if (clients.size || !browser || Date.now() < windowStartingUntil) return;
  windowStartingUntil = Date.now() + 8000;
  const child = spawn(browser, [
    `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required', `--app=${origin}/`
  ], { detached: true, stdio: 'ignore' });
  child.on('error', error => console.error('No se pudo abrir el player:', error.message));
  child.unref();
}

async function music() {
  if (playlist && Date.now() - playlistAt < 60_000) return playlist;
  if (!fetching) {
    fetching = (async () => {
      const response = await fetch(playlistUrl, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw Error(`Playlist HTTP ${response.status}`);
      const { draft } = await response.json();
      const items = draft?.items?.filter(item => item.assetType === 'video' && item.asset?.startsWith('https://'));
      if (!items?.length) throw Error('La playlist StreamDeck está vacía');
      playlistAt = Date.now();
      playlist = { name: draft.name, items };
      return playlist;
    })().catch(error => {
      if (playlist) return playlist;
      throw error;
    }).finally(() => { fetching = null; });
  }
  return fetching;
}

const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; media-src https:; style-src 'unsafe-inline'; frame-ancestors 'none'");
  if (req.headers.host !== `127.0.0.1:${port}`) return res.writeHead(403).end();
  if (!req.url.startsWith('/')) return res.writeHead(400).end();
  const url = new URL(origin + req.url);
  if (req.method === 'POST' && url.pathname === '/finished') {
    if (req.headers.origin !== origin) return res.writeHead(403).end();
    if (state.demo && url.searchParams.get('revision') === String(state.revision)) select(null);
    return res.writeHead(204).end();
  }
  if (req.method !== 'GET') return res.writeHead(405).end();
  if (url.pathname === '/') return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page);
  if (url.pathname === '/playback.js') return res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(script);
  if (url.pathname === '/state') {
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(state));
  }
  if (url.pathname === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify(state)}\n\n`);
    clients.add(res);
    res.on('close', () => clients.delete(res));
    return;
  }
  if (url.pathname === '/music') {
    try {
      const body = await music();
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    } catch (error) {
      console.error(error.message);
      return res.writeHead(503).end();
    }
  }
  if (url.pathname.startsWith('/key/')) {
    const hdrTok = req.headers['x-admira-token'] || ((req.headers['authorization'] || '').startsWith('Bearer ') ? req.headers['authorization'].slice(7) : '');
    if (hdrTok !== key && url.searchParams.get('token') !== key) return res.writeHead(403).end();
    const id = url.pathname.slice('/key/'.length);
    const demo = demos.find(item => item.id === id);
    if (id !== 'musica' && !demo) return res.writeHead(404).end();
    select(demo ?? null);
    openPlayer();
    return res.writeHead(204).end();
  }
  return res.writeHead(404).end();
});

server.listen(port, '127.0.0.1', () => {
  heartbeat = setInterval(() => {
    for (const client of clients) client.write(': heartbeat\n\n');
  }, 15_000);
  // Sin ventana al arrancar. Solo si una tecla lo pide, o ADMIRA_PLAYER_AUTOOPEN=1.
  if (process.env.ADMIRA_PLAYER_AUTOOPEN === '1') openPlayer();
});
server.on('close', () => clearInterval(heartbeat));
