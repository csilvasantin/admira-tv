import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogItems } from './functions/api/terminator-catalog.js';
import './assets/terminator-catalog.js';

const origin = 'https://admira.tv';
globalThis.location = { href: origin + '/canal' };
const app = globalThis.AdmiraTerminatorCatalog;
const revision = 'a'.repeat(64);
const video = { id: 'item-video', num: 7, type: 'video', url: 'https://stock.admira.store/stock/item-video/asset.bin' };
const capsule = { id: 'item-html', num: 8, type: 'capsula', mime: 'text/html', url: 'https://stock.admira.store/stock/item-html/asset.bin' };

test('el catálogo aplica el orden de las teclas y conserva los IDs de Stock', () => {
  const first = { ...capsule, tags: ['#Stream Deck'], prioridad: 1 };
  const second = { ...video, tags: ['stream_deck'] };
  const third = { ...video, id: 'item-manual', num: 9 };
  const fourth = { ...video, id: 'item-zona', num: 10, tags: ['#PortAventuraNeXT'] };
  const bad = { ...capsule, id: 'item-otro', num: 11, tags: ['#PortAventuraNeXT'] };
  const result = catalogItems([fourth, third, second, first, bad], { items: [{ stockId: third.id }, { stockId: fourth.id }] });
  assert.deepEqual(result.map(item => item.num), [8, 7, 9, 10]);
});

test('descarga una pieza cada vez y reintenta sin autorizar un catálogo parcial', async () => {
  const blobs = new Map();
  const disk = {
    async match(url) { return blobs.get(url)?.clone(); },
    async put(url, response) { blobs.set(url, new Response(await response.arrayBuffer())); },
    async keys() { return [...blobs.keys()].map(url => ({ url })); },
    async delete(url) { blobs.delete(url); },
  };
  const caches = { async open() { return disk; } };
  let canDownloadCapsule = false, offline = false;
  const received = [], markers = [];
  const fetch = async path => {
    if (offline) throw new Error('offline');
    if (path.startsWith('/')) return Response.json({ revision, items: [video, capsule] });
    received.push(path);
    if (path === capsule.url) {
      assert.equal(blobs.has(video.url), true);
      return canDownloadCapsule ? new Response('<!doctype html><h1>Hawkins</h1>') : new Response(null, { status: 503 });
    }
    return new Response('video');
  };
  assert.equal(app.isTarget('macbookpro16'), true);
  assert.equal(app.isTarget('un-player-ajeno'), false);
  const catalog = app.create({ fetch, caches, onProgress: () => markers.push(catalog.marker()) });
  await Promise.all([catalog.refresh(), catalog.refresh()]);
  assert.deepEqual(received, [video.url, capsule.url]);
  assert.equal(catalog.marker(), `terminator-${revision}-1`);
  assert.equal(await catalog.resolve(7, revision), null);
  canDownloadCapsule = true;
  await catalog.refresh();
  assert.deepEqual(received, [video.url, capsule.url, capsule.url]);
  assert.equal(catalog.marker(), `terminator-${revision}-2`);
  assert.equal(await catalog.resolve(8, 'b'.repeat(64)), null);
  const page = await catalog.resolve(8, revision);
  assert.match(page._terminatorDocument, /default-src 'none'.*Hawkins/);
  assert.equal(page._stockPresentation, true);
  assert.equal(await (await catalog.media(await catalog.resolve(7, revision))).text(), 'video');
  offline = true;
  const afterRestart = app.create({ fetch, caches, onProgress() {} });
  await afterRestart.refresh();
  assert.equal((await afterRestart.resolve(8, revision)).id, capsule.id);
  blobs.delete(video.url);
  assert.equal(await afterRestart.resolve(7, revision), null);
  assert.equal(afterRestart.marker(), `terminator-${revision}-1`);
  assert.deepEqual(markers, [0, 1, 2].map(n => `terminator-${revision}-${n}`));
});
