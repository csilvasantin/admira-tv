import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { guardaPanel } from './functions/_panel-gate.js';
const api = createRequire(import.meta.url)('./assets/palacio-respaldo.js');
const screens = ['admiranext01-b', 'virtual-admiranext01-vertical'];
const piece = (id, tag, type = 'image') => ({ id, tags: [tag], type, url: 'https://example.test/' + id });
test('empty Stock gives the same black Palacio brand card to 01V and twin', () => {
  for (const screen of screens) {
    const [card] = api.select(screen, [], 'es'); assert.equal(card.title, 'Palacio de la Prensa');
    assert.equal(card._palacioFallback, true); assert.match(decodeURIComponent(card.url), /fill="black"/);
  }
  assert.deepEqual(api.select(screens[0], []), api.select(screens[1], []));
});
test('pieces replace the fallback and its return needs no mutation or reload', () => {
  const stock = [piece('a', 'palacioPrensa'), piece('b', '#palacioPrensa', 'video')];
  const before = JSON.stringify(stock);
  for (const screen of screens) {
    assert.equal(api.select(screen, [])[0]._palacioFallback, true);
    assert.deepEqual(api.select(screen, stock).map(x => x.id), ['a', 'b']);
    assert.equal(api.select(screen, [])[0]._palacioFallback, true);
  }
  assert.equal(JSON.stringify(stock), before);
});
test('exact tag, visible playable media and de-duplication, no cross-surface leakage', () => {
  const a = piece('a', 'palacioPrensa');
  const items = [piece('fnac', 'FnacCallao'), piece('other', 'palacioPrensaCallao'),
    piece('document', 'palacioPrensa', 'document'), { ...piece('hidden', 'palacioPrensa'), oculto: true }, a, a];
  assert.deepEqual(api.select(screens[0], items), [a]);
  for (const screen of ['admiranext05-b', 'virtual-admiranext05-vertical', 'p7-mupi', 'admiranext03-b'])
    assert.equal(api.select(screen, items), null);
});
test('ES/EN metadata and demo HTML/JS require a server session', async () => {
  assert.match(api.text('es').empty, /Cartela/); assert.match(api.text('en').empty, /Brand card/);
  for (const path of ['/demo/palacio/', '/demo/palacio/demo.js']) {
    const response = await guardaPanel(new Request('https://admira.tv' + path), {});
    assert.equal(response.status, 401); assert.match(response.headers.get('Cache-Control'), /no-store/);
  }
});
