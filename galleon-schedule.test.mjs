import assert from 'node:assert/strict';
import test from 'node:test';
import { composeMirrorSlots, cycleMs, familyKey, jumpOffsetMs, linked, navigatorWindow, orientationOf, pairPlaylist, rebaseMs, screenTagKeys, slotAt, taggedForScreen, trackOf, SCREEN_ALIASES } from './assets/galleon-schedule.mjs';

const H = { id: '1794501557972-tiftm4', stockId: '1794501557972-tiftm4', title: 'Así Sonaba 1985… Cuando los 80s No Tenían Competencia · Adaptación · 16:9 · Admira', seconds: 183, asset: 'https://api.admira.store/stock/asset/1794501557972-tiftm4?v=51154428', assetType: 'video', tags: ['horizontal', 'good'] };
const V = { id: '1794427190641-t7e6p3', stockId: '1794427190641-t7e6p3', title: 'Así Sonaba 1985… Cuando los 80s No Tenían Competencia · 16:9 · subtítulos ES · 9:16', seconds: 179, asset: 'https://api.admira.store/stock/asset/1794427190641-t7e6p3?v=76206571', assetType: 'video', tags: ['vertical', 'formato-alterno'] };
const ZOO_H = { id: 'zoo-h', title: 'Me at the zoo · Locución ES · 16:9 · Admira', seconds: 23, asset: 'https://api.admira.store/stock/asset/zoo-h', assetType: 'video', tags: ['horizontal', 'par-zoo-v'] };
const ZOO_V = { id: 'zoo-v', title: 'Me at the zoo · Locución ES · 9:16 · Admira', seconds: 23, asset: 'https://api.admira.store/stock/asset/zoo-v', assetType: 'video', tags: ['vertical'] };

test('la orientación sale de las etiquetas, del campo o de las medidas', () => {
  assert.equal(orientationOf(H), 'landscape');
  assert.equal(orientationOf(V), 'portrait');
  assert.equal(orientationOf({ orientacion: 'Vertical' }), 'portrait');
  assert.equal(orientationOf({ ancho: 1920, alto: 1080 }), 'landscape');
  assert.equal(orientationOf({ width: 1080, height: 1080 }), '');
  assert.equal(orientationOf(null), '');
});

test('la familia es el título sin los sufijos de formato', () => {
  assert.equal(familyKey(H), 'así sonaba 1985… cuando los 80s no tenían competencia');
  assert.equal(familyKey(V), familyKey(H));
  assert.equal(familyKey(ZOO_V), familyKey(ZOO_H));
  assert.equal(familyKey({ title: 'Café de la mañana' }), 'café de la mañana');
});

test('dos piezas están enlazadas por par-<id> o externalRef en cualquier sentido', () => {
  assert.equal(linked(ZOO_H, ZOO_V), true);
  assert.equal(linked(ZOO_V, ZOO_H), true);
  assert.equal(linked({ id: 'a', externalRef: 'b' }, { id: 'b' }), true);
  assert.equal(linked(H, ZOO_V), false);
});

test('la playlist se empareja H·V por enlace o por familia; sin pareja la pieza ocupa las dos superficies', () => {
  const solo = { id: 'solo', title: 'Pieza sola', seconds: 10, asset: 'https://stock.admira.store/stock/solo/asset.mp4', assetType: 'video', tags: ['vertical'] };
  const vecinoH = { id: 'vh', title: 'Vecino horizontal', seconds: 8, asset: 'https://stock.admira.store/stock/vh/asset.mp4', assetType: 'video', tags: ['horizontal'] };
  const vecinoV = { id: 'vv', title: 'Otro título', seconds: 12, asset: 'https://stock.admira.store/stock/vv/asset.mp4', assetType: 'video', tags: ['vertical'] };
  const slots = pairPlaylist([V, ZOO_V, H, solo, ZOO_H, vecinoH, vecinoV]);
  assert.deepEqual(slots.map(slot => [slot.landscape.id, slot.portrait.id, slot.paired, slot.seconds]), [
    [H.id, V.id, true, 183],
    [ZOO_H.id, ZOO_V.id, true, 23],
    ['solo', 'solo', false, 10],
    ['vh', 'vh', false, 8],
    ['vv', 'vv', false, 12],
  ]);
  assert.equal(slots[0].title, V.title);
  // El emparejado por vecindad (títulos distintos, sin par-) queda opt-in: era el que unía 1985 con ROCKY.
  const legacy = pairPlaylist([V, ZOO_V, H, solo, ZOO_H, vecinoH, vecinoV], { allowNeighbor: true });
  assert.deepEqual(legacy.map(slot => [slot.landscape.id, slot.portrait.id, slot.paired, slot.seconds]), [
    [H.id, V.id, true, 183],
    [ZOO_H.id, ZOO_V.id, true, 23],
    ['solo', 'solo', false, 10],
    ['vh', 'vv', true, 12],
  ]);
  assert.deepEqual(pairPlaylist([]), []);
  assert.deepEqual(pairPlaylist(null), []);
});

test('en espejo el Galleon no emite ROCKY en el turno de Así Sonaba 1985 (t1380u)', () => {
  const landscape1985 = { id: '1794501557972-tiftm4', title: 'Así Sonaba 1985… Cuando los 80s No Tenían Competencia · Adaptación · 16:9 · Admira', seconds: 183, asset: 'https://stock.admira.store/stock/1794501557972-tiftm4/asset.mp4', assetType: 'video', tags: ['horizontal', 'landscape', 'par-1794420054070-qsvrm2', '1985'] };
  const portrait1985 = { id: '1794420054070-qsvrm2', title: 'Así Sonaba 1985… Cuando los 80s No Tenían Competencia', seconds: 183, asset: 'https://stock.admira.store/stock/1794420054070-qsvrm2/asset.mp4', assetType: 'video', tags: ['vertical', 'portrait', 'par-1794420054070-qsvrm2', '1985'] };
  const rocky = { id: '1795370751141-pg7txq', title: 'ROCKY music compilation for training', seconds: 10, secondsGuessed: true, asset: 'https://stock.admira.store/stock/1795370751141-pg7txq/asset.mp4', assetType: 'video', tags: ['horizontal', 'iphone'] };
  const year = (id, title) => ({ id, title, seconds: 10, secondsGuessed: true, asset: 'https://stock.admira.store/stock/' + id + '/asset.mp4', assetType: 'video', tags: ['vertical', 'portrait', 'iphone'] });
  const y1992 = year('1795372429348-2m7iq7', 'Top 10 de 1992 en 1 Minuto Vol.2');
  const y1993 = year('1795372650940-zwinsa', 'Top 10 de 1993 en 1 Minuto Vol.3');
  const y1994 = year('1795372941814-o6h6dv', 'Top 10 best songs of 1994');
  const y1995 = year('1795373105833-4upjam', 'Top 10 best songs of 1995');
  const idsOf = slots => slots.map(slot => [slot.landscape.id, slot.portrait.id, slot.seconds, slot.paired]);

  // El emparejado antiguo por vecindad, si faltaba la adaptación 16:9, clavaba ROCKY en el turno 1 con el título de 1985.
  const hijack = pairPlaylist([portrait1985, rocky, y1992, y1993, y1994, y1995], { allowNeighbor: true });
  assert.equal(hijack[0].landscape.id, rocky.id);
  assert.equal(hijack[0].portrait.id, portrait1985.id);
  assert.equal(hijack[0].title, portrait1985.title);
  assert.equal(hijack.length, 5);

  const full = composeMirrorSlots([landscape1985, portrait1985, rocky, y1992, y1993, y1994, y1995], 'portrait');
  assert.deepEqual(idsOf(full), [
    [landscape1985.id, portrait1985.id, 183, true],
    [y1992.id, y1992.id, 10, false],
    [y1993.id, y1993.id, 10, false],
    [y1994.id, y1994.id, 10, false],
    [y1995.id, y1995.id, 10, false],
  ]);
  assert.equal(full.some(slot => slot.landscape.id === rocky.id || slot.portrait.id === rocky.id), false);

  // Aunque falte la rendición 16:9, el espejo sigue en 1985 (vertical) 183 s y no arrastra a ROCKY.
  const partial = composeMirrorSlots([portrait1985, rocky, y1992, y1993, y1994, y1995], 'portrait');
  assert.deepEqual(idsOf(partial), [
    [portrait1985.id, portrait1985.id, 183, false],
    [y1992.id, y1992.id, 10, false],
    [y1993.id, y1993.id, 10, false],
    [y1994.id, y1994.id, 10, false],
    [y1995.id, y1995.id, 10, false],
  ]);
});

test('el turno en antena se calcula desde la época del servidor: dos players con el mismo reloj coinciden', () => {
  const slots = pairPlaylist([H, V, ZOO_H, ZOO_V]);
  assert.equal(cycleMs(slots), 206000);
  const physical = slotAt(slots, 1794595597981), twin = slotAt(slots, 1794595597981);
  assert.deepEqual(physical, twin);
  assert.deepEqual(slotAt(slots, 0), { index: 0, slot: slots[0], offsetMs: 0, total: 2 });
  assert.deepEqual(slotAt(slots, 183000 + 5000), { index: 1, slot: slots[1], offsetMs: 5000, total: 2 });
  assert.equal(slotAt(slots, 206000).index, 0);
  assert.deepEqual([slotAt(slots, -1000).index, slotAt(slots, -1000).offsetMs], [1, 22000]);
  assert.equal(slotAt([], 1), null);
});

test('una pieza de playlist se vuelve pista con la forma del playout', () => {
  assert.deepEqual(trackOf(H), { id: H.id, type: 'video', url: H.asset, title: H.title });
  assert.deepEqual(trackOf({ id: 'img', url: 'https://stock.admira.store/stock/img/asset.jpg', type: 'image' }), { id: 'img', type: 'image', url: 'https://stock.admira.store/stock/img/asset.jpg', title: '' });
  assert.equal(trackOf({ id: 'x', asset: 'http://inseguro', assetType: 'video' }), null);
  assert.equal(trackOf({ id: 'x', asset: 'https://a/b', assetType: 'audio' }), null);
  assert.equal(trackOf(null), null);
});

test('las teclas muestran páginas ordenadas e incluyen el contenido actual', () => {
  assert.deepEqual(navigatorWindow(20, 10), Array.from({length:12}, (_, i) => i));
  assert.deepEqual(navigatorWindow(20, 12), [...Array.from({length:8}, (_, i) => i + 12), null, null, null, null]);
  assert.deepEqual(navigatorWindow(12, 11), navigatorWindow(12, 0));
  assert.deepEqual(navigatorWindow(13, 12), [12, ...Array(11).fill(null)]);
  assert.deepEqual(navigatorWindow(1, 0), [0, ...Array(11).fill(null)]);
  assert.deepEqual(navigatorWindow(0, -1), Array(12).fill(null));
});

test('el salto por tecla desplaza el reloj para que el turno elegido empiece ahora mismo', () => {
  const slots = pairPlaylist([H, V, ZOO_H, ZOO_V]); // 183 s + 23 s
  const now = 1_700_000_000_000;
  for (const index of [0, 1]) {
    const at = slotAt(slots, now + jumpOffsetMs(slots, index, now));
    assert.equal(at.index, index);
    assert.equal(at.offsetMs, 0);
  }
  assert.equal(jumpOffsetMs(slots, 7, now), 0);
  assert.equal(jumpOffsetMs([], 0, now), 0);
});

test('una pieza dirigida por etiqueta (auto, 10 s fijos) deja el turno marcado para aprender la duración real', () => {
  const auto = { ...ZOO_H, id: 'stock-zoo-h', stockId: 'zoo-h', seconds: 10, secondsGuessed: true, tags: ['horizontal'] };
  const slots = pairPlaylist([H, V, auto]);
  assert.deepEqual(slots.map(s => [s.seconds, s.guessed]), [[183, false], [10, true]]);
});

test('del índice del Stock salen las piezas etiquetadas con el nombre de la pantalla, con cualquier otra etiqueta libre, como piezas de playlist', () => {
  const stock = [
    { id: '1794862042758-1631g8', type: 'video', title: 'Best Songs Of 1986 #oldsong', url: 'https://stock.admira.store/stock/1794862042758-1631g8/asset.mp4?v=3194', tags: ['oldsong', '80smusic', 'vertical', '#corsair-galleon-100'] },
    { id: '1794000000000-aaaaaa', type: 'image', title: 'Cartel', url: 'https://stock.admira.store/stock/1794000000000-aaaaaa/asset.jpg', tags: ['pantalla:Corsair-Galleon-100'], seconds: 15 },
    { id: 'oculta', type: 'video', title: 'Oculta', url: 'https://stock.admira.store/x.mp4', tags: ['corsair-galleon-100'], oculto: true },
    { id: 'otra', type: 'video', title: 'Otra pantalla', url: 'https://stock.admira.store/y.mp4', tags: ['hotel-creel'] },
    { id: 'interactiva', type: 'interactive', title: 'No es vídeo', url: 'https://stock.admira.store/z', tags: ['corsair-galleon-100'] },
    { id: 'http', type: 'video', title: 'Sin https', url: 'http://stock.admira.store/w.mp4', tags: ['corsair-galleon-100'] },
  ];
  const items = taggedForScreen(stock, 'corsair-galleon-100');
  assert.deepEqual(items.map(i => [i.stockId, i.assetType, i.seconds, i.secondsGuessed]), [['1794000000000-aaaaaa', 'image', 15, false], ['1794862042758-1631g8', 'video', 10, true]]);
  assert.equal(orientationOf(items[1]), 'portrait');
  assert.equal(trackOf(items[1]).url, 'https://stock.admira.store/stock/1794862042758-1631g8/asset.mp4?v=3194');
  assert.deepEqual(taggedForScreen(stock, ''), []);
  assert.deepEqual(taggedForScreen(null, 'corsair-galleon-100'), []);
});

test('etiquetas de destino: #iphone va al Pro Max, #applewatch al reloj y #corsair al Galleon; sin alias, sólo el nombre', () => {
  const v = (id, tags) => ({ id, type: 'video', title: id, url: 'https://stock.admira.store/stock/' + id + '/asset.mp4', tags });
  const stock = [v('1794000000001-a', ['#iphone']), v('1794000000002-b', ['#AppleWatch', 'vertical']), v('1794000000003-c', ['Corsair']), v('1794000000004-d', ['pantalla:iphone-pro-max']), v('1794000000005-e', ['reloj'])];
  assert.deepEqual(taggedForScreen(stock, 'iphone-pro-max').map(i => i.stockId), ['1794000000001-a', '1794000000004-d']);
  assert.deepEqual(taggedForScreen(stock, 'apple-watch-ultra').map(i => i.stockId), ['1794000000002-b', '1794000000005-e']);
  assert.deepEqual(taggedForScreen(stock, 'corsair-galleon-100').map(i => i.stockId), ['1794000000003-c']);
  assert.deepEqual(taggedForScreen(stock, 'macstudio-1'), []);
  assert.deepEqual(screenTagKeys('#iPhone-Pro-Max'), ['iphone-pro-max', ...SCREEN_ALIASES['iphone-pro-max']]);
  assert.deepEqual(screenTagKeys(''), []);
});

test('la cola del teclado respeta #prioridadN: sin prioridad = 2 y por llegada; lo nuevo al final, prioridad 1 delante', () => {
  const v = (id, extra = {}) => ({ id, type: 'video', title: id, url: 'https://stock.admira.store/stock/' + id + '/asset.mp4', tags: ['corsair'], ...extra });
  const stock = [v('1794000000003-nueva', { prioridad: 2 }), v('1794000000001-vieja'), v('1794000000002-media', { prioridad: 2 }), v('1794000000009-urgente', { prioridad: 1 })];
  assert.deepEqual(taggedForScreen(stock, 'corsair-galleon-100').map(i => i.stockId), ['1794000000009-urgente', '1794000000001-vieja', '1794000000002-media', '1794000000003-nueva']);
});

test('al cambiar la playlist o una duración, la pieza en antena sigue por donde iba (rebaseMs)', () => {
  const now = 1_700_000_000_000;
  const slots = pairPlaylist([H, V, ZOO_H, ZOO_V]);
  let at = slotAt(slots, now + rebaseMs(slots, 1, 12_000, now));
  assert.deepEqual([at.index, at.offsetMs], [1, 12_000]);
  const bigger = pairPlaylist([H, V, ZOO_H, ZOO_V, { id: 'x', title: 'Nueva', seconds: 10, asset: 'https://stock.admira.store/x.mp4', assetType: 'video', tags: ['horizontal'] }]);
  at = slotAt(bigger, now + rebaseMs(bigger, 1, 12_000, now)); // la misma pieza (índice 1) con la misma posición, en el ciclo nuevo
  assert.deepEqual([at.index, at.offsetMs, at.total], [1, 12_000, 3]);
  at = slotAt(slots, now + rebaseMs(slots, 1, 99_000, now)); // una posición más allá del turno se recorta al final
  assert.deepEqual([at.index, at.offsetMs], [1, 22_999]);
  assert.equal(rebaseMs([], 0, 5, now), 0);
});

test('cada página incluye el actual, sin duplicados y con huecos sólo al final', () => {
  for (let total = 1; total <= 40; total++) for (let index = 0; index < total; index++) {
    const keys = navigatorWindow(total, index);
    const visible = keys.filter(n => n !== null);
    assert.equal(keys.length, 12);
    assert.equal(visible.length, Math.min(12, total - Math.floor(index / 12) * 12));
    assert.equal(new Set(visible).size, visible.length);
    assert.ok(visible.includes(index));
    assert.deepEqual(visible, [...visible].sort((a,b) => a-b));
  }
  const keys = navigatorWindow(8, 4);
  assert.equal(keys.filter(n => n === null).length, 4);
});
