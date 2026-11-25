import test from 'node:test';
import assert from 'node:assert/strict';
import {deviceRoutingIndex} from './functions/api/_device-routing.js';
import {addressedContent, deduceScreenTags} from './functions/api/_playlist-live.js';
import {forgetMemo, onRequestGet} from './functions/api/playlist.js';

const profile = (screen, tags, extra = {}) => ({screen, element: {player: screen, manufacturer: 'Samsung', routingTags: tags, ...extra}, location: {id: 'lab'}});
const catalog = {devices: [
  profile('fold-carlos-pruebas', ['samsung', 'samsungFold', 'samsungFold5'], {family: 'Galaxy Fold', model: 'Galaxy Z Fold5', aliases: ['fold-carlos-antiguo']}),
  profile('samsung-galaxy-fold-8-mupi', ['samsung', 'samsungFold', 'samsungFold8']),
  profile('samsung-fold', ['samsung', 'samsungFold', 'samsungFold8']),
  profile('samsung-galaxy-tab-a11-mupi', ['samsung', 'samsungTab', 'samsungTabA11']),
  profile('otro-dispositivo', ['otraMarca'], {manufacturer: 'Otra marca'}),
]};
const directory = deviceRoutingIndex(catalog);
const facts = screen => ({screen, ...directory.profiles.get(screen), knownRoutingTags: directory.known});
const content = (tags, extra = {}) => ({id: 'pieza', type: 'video', url: 'https://stock.admira.store/stock/test/asset.mp4', tags, ...extra});
const targets = tags => catalog.devices.filter(d => addressedContent([content(tags)], facts(d.screen)).length).map(d => d.screen);

test('grupos registrados: fabricante, familia y modelo sin deducirlos de los IDs', () => {
  assert.deepEqual(targets(['#samsung']), catalog.devices.slice(0, 4).map(d => d.screen));
  assert.deepEqual(targets(['#SamsungFold']), catalog.devices.slice(0, 3).map(d => d.screen));
  assert.deepEqual(targets(['#SAMSUNGFOLD5']), ['fold-carlos-pruebas']);
  assert.deepEqual(targets(['#samsungFold8']), ['samsung-galaxy-fold-8-mupi', 'samsung-fold']);
  assert.deepEqual(targets(['#samsung', '#samsungFold5', 'música']), ['fold-carlos-pruebas']);
  assert.deepEqual(targets(['#samsungFold5', '#samsungFold8']), []);
  assert.equal(addressedContent([content(['samsung'])], {screen: 'samsung-sin-clasificar'}).length, 0);
});

test('las direcciones exactas y aliases conservan IDs; otro grupo no se amplía por el destino legacy', () => {
  assert.deepEqual(targets(['fold-carlos-pruebas']), ['fold-carlos-pruebas']);
  assert.deepEqual(targets(['fold-carlos-pruebas', 'samsungFold8']), []);
  assert.deepEqual(targets(['samsung', 'fold-carlos-pruebas']), ['fold-carlos-pruebas']);
  const alias = facts('fold-carlos-antiguo');
  assert.equal(addressedContent([content(['samsungFold5'])], alias).length, 1);
  assert.equal(directory.profiles.get('fold-carlos-antiguo').screen, 'fold-carlos-pruebas');
  const clash = deviceRoutingIndex({devices: [catalog.devices[0], profile('otro-player', ['otra'], {aliases: ['fold-carlos-antiguo']})]});
  assert.equal(clash.profiles.get('fold-carlos-antiguo'), null);
});

test('la dirección es explícita: no se toma la inferencia de búsqueda, ni contenido oculto o caducado', () => {
  const f = facts('fold-carlos-pruebas');
  for (const extra of [{routingTags: []}, {oculto: true}, {catalogo: {hasta: '2020-01-01'}}, {url: 'http://inseguro/asset.mp4'}]) {
    assert.equal(addressedContent([content(['samsungFold5'], extra)], f).length, 0);
  }
  assert.equal(addressedContent([content(['samsungFold5'], {type: 'music', url: 'https://stock.admira.store/test.mp3'})], f).length, 1);
  assert.ok(deduceScreenTags(f).includes('fabricante:samsung'));
  assert.ok(deduceScreenTags(f).includes('grupo:samsungfold5'));
});

test('GET playlist enriquece desde el inventario central, expone routingTags y conserva la lista manual', async t => {
  forgetMemo();
  const store = new Map([['admira-tv:playlist:default:v1:fold-carlos-pruebas', JSON.stringify({screen: 'fold-carlos-pruebas', items: [{id: 'manual', stockId: 'manual'}], rev: 7})]]);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async input => {
    const url = String(input); calls.push(url);
    if (url.endsWith('/locations/devices')) return Response.json(catalog);
    if (url.includes('/stock/index.json')) return Response.json({items: [content(['samsungFold5']), content(['samsungFold8'], {id: 'ajena'})]});
    if (url.includes('/grid/config')) return Response.json({config: {}});
    if (url.includes('/grid/projects')) return Response.json({projects: []});
    return new Response('', {status: 404});
  });
  const env = {ACCESS: {get: async key => store.get(key) || null}};
  const read = async screen => (await onRequestGet({request: new Request('https://admira.tv/api/playlist?screen=' + screen), env})).json();
  const out = await read('fold-carlos-pruebas');
  assert.deepEqual(out.routingTags, ['samsung', 'samsungfold', 'samsungfold5']);
  assert.ok(out.screenTags.includes('pantalla:fold-carlos-pruebas'));
  assert.ok(out.screenTags.includes('grupo:samsungfold5'));
  assert.equal(out.draft.rev, 7); assert.equal(out.draft.items[0].id, 'manual');
  assert.deepEqual(out.auto.map(p => p.stockId), ['pieza']);
  await read('samsung-galaxy-fold-8-mupi');
  assert.equal(calls.filter(url => url.endsWith('/locations/devices')).length, 1, 'directorio compacto compartido entre players');
});
