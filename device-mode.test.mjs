// Modo aparato del player web (Samsung Galaxy Fold): gestos, latido y lo que la página y el service worker prometen.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { swipeAction, telemetry } from './assets/device-logic.mjs';
import { DEVICES, telemetryOf } from './assets/apple-watch-sync.mjs';
import { taggedForScreen } from './assets/galleon-schedule.mjs';

const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8');

test('deslizar a la derecha = siguiente, a la izquierda = anterior; corto = nada', () => {
  assert.equal(swipeAction(80, 5), 'next');
  assert.equal(swipeAction(-80, 5), 'prev');
  assert.equal(swipeAction(3, -90), 'next');
  assert.equal(swipeAction(3, 90), 'prev');
  assert.equal(swipeAction(10, 10), null);
});

test('el latido del Fold vale como telemetría de samsung-fold (rol android) y lleva pieza, posición, batería y caché', () => {
  const now = 1_800_000_000_000;
  const body = telemetry({ screen: 'samsung-fold', device: DEVICES['samsung-fold'], now, ack: 'n-1', battery: { level: 0.6, charging: true },
    cache: { local: 3, pending: 1, playingLocal: true }, display: { width: 1080, height: 960, dpr: 2, innerWidth: 1000, innerHeight: 900 },
    snapshot: { onAir: { id: 'p1', title: 'Pieza', index: 1, total: 3, source: 'playlist' }, paused: true, positionMs: 12500, playlistName: 'Fold' }, ua: 'Mozilla/5.0 (Linux; Android 16; SM-F9999)' });
  const state = telemetryOf(body, now, 'samsung-fold');
  assert.equal(state.id, 'p1');
  assert.equal(state.index, 1);
  assert.equal(state.total, 3);
  assert.equal(state.paused, true);
  assert.equal(state.ack, 'n-1');
  assert.equal(state.battery, 0.6);
  assert.equal(body.role, 'android');
  assert.equal(body.device.system.os, 'Android');
  assert.deepEqual(body.device.audio, { muted: true, volume: 0, playing: false }, 'sin sonido declarado, mudo');
  assert.deepEqual(telemetry({ screen: 'samsung-fold', device: DEVICES['samsung-fold'], snapshot: { onAir: { id: 'p' }, sound: true, playing: true } }).device.audio, { muted: false, volume: 1, playing: true });
  assert.deepEqual(body.health.cache, { local: 3, pending: 1, playingLocal: true });
  assert.equal(telemetryOf(body, now, 'apple-watch-ultra'), null, 'un latido del Fold no vale como reloj');
  assert.equal(telemetry({ screen: 'samsung-fold', device: DEVICES['samsung-fold'], snapshot: { onAir: {} } }).standby, true);
});

test('#samsungfold8 (y los alias #fold, #samsung) dirigen piezas del Stock al Fold', () => {
  const v = (id, tags) => ({ id, type: 'video', title: id, url: 'https://stock.admira.store/stock/' + id + '/asset.mp4', tags });
  assert.deepEqual(taggedForScreen([v('0', ['#SamsungFold8']), v('1', ['#fold']), v('2', ['#Samsung']), v('3', ['#iphone'])], 'samsung-fold').map(i => i.stockId), ['0', '1', '2']);
});

test('fold.html es el mismo player con la pantalla del Fold; con ?device=1 late, obedece, baja al disco y arranca sin red', () => {
  const page = read('./fold.html');
  assert.match(page, /<canvas id="watch-face" data-screen="samsung-fold" width="1080" height="960"/);
  assert.match(page, /rel="manifest" href="\/fold\.webmanifest"/);
  const manifest = JSON.parse(read('./fold.webmanifest'));
  assert.equal(manifest.start_url, '/fold?device=1', 'sin redirección 308 por medio: Chrome lo exige para ofrecer Instalar');
  assert.equal(manifest.id, '/fold?device=1');
  assert.equal(manifest.display, 'fullscreen');
  const player = read('./assets/apple-watch-player.mjs');
  assert.match(player, /const DEVICE_MODE = params\.get\('device'\) === '1'/);
  assert.match(player, /import\('\.\/device-mode\.mjs'\)/);
  assert.match(player, /localStorage\.setItem\(STORE_KEY/, 'sin internet: lo último conocido queda en el teléfono');
  assert.match(player, /if \(DEVICE_MODE\) return; \/\/ el aparato no se sigue a sí mismo/);
  assert.match(player, /counter: DEVICE_MODE \? '' : counter, clock: DEVICE_MODE \? '' : clockText\(\)/, 'pantalla limpia: sin hora ni contador en el aparato');
  assert.match(player, /window\.addEventListener\('resize', fitViewport\)/, 'el lienzo sigue a la pantalla real al plegar o girar');
  assert.match(player, /media\.muted = !sound\.on/, 'el aparato suena; la señal del gemelo sigue muda');
  const mode = read('./assets/device-mode.mjs');
  assert.match(mode, /setSound\(true\)/, 'el primer gesto desbloquea el sonido');
  assert.doesNotMatch(mode, /device-hud|device-cache/, 'nada encima de la pieza');
  assert.match(mode, /navigator\.serviceWorker\.register\('\/fold-sw\.js', \{ scope: '\/fold' \}\)/);
  assert.match(mode, /navigator\.wakeLock\?\.request\('screen'\)/);
  assert.match(mode, /requestFullscreen\(\{ navigationUI: 'hide' \}\)/, 'pantalla completa de Android sin barras, también desde Chrome o un acceso directo');
  const sw = read('./fold-sw.js');
  assert.match(sw, /'admira-fold-media'/);
  assert.match(sw, /status: 206/, 'rangos para que <video> busque dentro del fichero en disco');
  assert.match(sw, /admira:prefetch/);
  assert.match(read('./players.html'), /\{screen:'samsung-fold',name:'Samsung Galaxy Fold'\}/);
});
