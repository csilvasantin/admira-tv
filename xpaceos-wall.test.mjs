import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onRequestGet, onRequestPost, describeXpaceos } from './functions/api/wall.js';
import {
  detectarPantalla,
  buscarZona,
  piezaActualEnReloj,
  calcularGeometriaCapa,
  esperaConsulta
} from './assets/xpaceos-wall-client.mjs';

function fakeDb() {
  const rows = new Map();
  return {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes('SELECT payload')) {
                const v = rows.get(args[0]);
                return v ? { payload: v } : null;
              }
              return null;
            },
            _sql: sql,
            _args: args,
          };
        },
        _sql: sql,
      };
    },
    async batch(stmts) {
      for (const s of stmts) {
        if (s._sql?.includes('INSERT OR REPLACE')) {
          rows.set(s._args[0], s._args[2]);
        }
      }
      return [];
    },
  };
}

const TOKEN = 'w'.repeat(40);
const env = () => ({ PROGRAMACION_DB: fakeDb(), VOLCADO_WIN95_TOKEN: TOKEN });
const basePayload = {
  group: 'xpaceos',
  mode: 'extended',
  plano: { w: 3966, h: 2504 },
  zonas: {
    iphone14: { x: 0, y: 0, w: 430, h: 932, rot: 0 },
    'iphone-duo': { x: 430, y: 0, w: 1280, h: 800, rot: 0 },
    'samsung-galaxy-fold-8-mupi': { x: 1710, y: 0, w: 2256, h: 2504, rot: 0 },
    'samsung-fold': { x: 1710, y: 0, w: 2256, h: 2504, rot: 0 },
  },
  media: {
    kind: 'iot',
    lista: ['piece1', 'piece2'],
    tiempos: [10000, 20000],
    avance: 0,
  },
};

test('/api/wall group=xpaceos: exige Bearer válido y guarda/sirve estado para los 3 teléfonos', async () => {
  const e = env();
  const sinAuth = await onRequestPost({
    request: new Request('https://admira.tv/api/wall', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(basePayload),
    }),
    env: e,
  });
  assert.equal(sinAuth.status, 403);

  const malToken = await onRequestPost({
    request: new Request('https://admira.tv/api/wall', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + 'x'.repeat(40) },
      body: JSON.stringify(basePayload),
    }),
    env: e,
  });
  assert.equal(malToken.status, 403);

  const ok = await onRequestPost({
    request: new Request('https://admira.tv/api/wall', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + TOKEN },
      body: JSON.stringify(basePayload),
    }),
    env: e,
  });
  assert.equal(ok.status, 202);

  for (const [screen, expW] of [
    ['iphone14', 430],
    ['iphone-duo', 1280],
    ['samsung-galaxy-fold-8-mupi', 2256],
    ['samsung-fold', 2256],
  ]) {
    const r = await onRequestGet({ request: new Request('https://admira.tv/api/wall?group=xpaceos&screen=' + screen), env: e });
    assert.equal(r.status, 200);
    const d = await r.json();
    assert.equal(d.active, true);
    assert.equal(d.mode, 'extended');
    assert.equal(d.zona.w, expW, screen);
  }

  // Volver a Individual limpia el estado
  const fin = await onRequestPost({
    request: new Request('https://admira.tv/api/wall', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + TOKEN },
      body: JSON.stringify({ group: 'xpaceos', mode: 'individual' }),
    }),
    env: e,
  });
  assert.equal(fin.status, 202);
  const trasFin = await (await onRequestGet({ request: new Request('https://admira.tv/api/wall?group=xpaceos&screen=iphone14'), env: e })).json();
  assert.equal(trasFin.active, false);
  assert.equal(trasFin.mode, 'own');
});

test('/api/wall group=xpaceos rechaza URLs de media ajenas y caduca tras expiresAt', async () => {
  const e = env();
  const malo = await onRequestPost({
    request: new Request('https://admira.tv/api/wall', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + TOKEN },
      body: JSON.stringify({ ...basePayload, media: { kind: 'single', url: 'https://evil.test/a.mp4', tipo: 'video' } }),
    }),
    env: e,
  });
  assert.equal(malo.status, 400);

  const caducado = describeXpaceos({ ...basePayload, active: true, expiresAt: 1000, updatedAt: 500 }, 'iphone14', 2000);
  assert.equal(caducado.active, false);
  assert.equal(caducado.mode, 'own');
});

test('xpaceos-wall-client: detección de pantalla, reloj común y recorte Sincro/Extendido', () => {
  assert.equal(detectarPantalla(null, { search: '?screen=iphone14&solo=1' }), 'iphone14');
  assert.equal(detectarPantalla({ querySelector: () => ({ getAttribute: () => 'samsung-fold' }) }, { search: '' }), 'samsung-fold');
  assert.deepEqual(buscarZona({ 'samsung-galaxy-fold-8-mupi': { x: 1, y: 2, w: 3, h: 4 } }, 'samsung-fold'), { x: 1, y: 2, w: 3, h: 4 });

  const p1 = piezaActualEnReloj(basePayload.media, 5000);
  assert.equal(p1.url, 'https://stock.admira.store/stock/piece1/asset.mp4');
  assert.equal(p1.offsetSec, 5);
  const p2 = piezaActualEnReloj(basePayload.media, 15000);
  assert.equal(p2.url, 'https://stock.admira.store/stock/piece2/asset.mp4');
  assert.equal(p2.offsetSec, 5);

  const sync = calcularGeometriaCapa('sync', basePayload.plano, basePayload.zonas.iphone14, 430, 932, 1920, 1080);
  assert.equal(sync.stage.width, 430);
  assert.equal(sync.stage.height, 932);
  assert.ok(sync.media.widthPct <= 100.01);

  const ext = calcularGeometriaCapa('extended', basePayload.plano, basePayload.zonas.iphone14, 430, 932, 1920, 1080);
  assert.ok(ext.media.widthPct > 100, 'en extendido el vídeo cubre todo el plano');
});

test('los 5 players de teléfonos cargan xpaceos-wall-client.mjs', () => {
  for (const f of ['fold.html', 'iphone.html', 'canal.html', 'mando.html', 'remotecontrol/index.html']) {
    const content = readFileSync(new URL('./' + f, import.meta.url), 'utf8');
    assert.match(content, /xpaceos-wall-client.mjs/, f);
  }
});

test('xpaceos-wall-client: sin ?screen= usa la pantalla guardada del canal (app del iPhone Duo)', () => {
  const antes = globalThis.localStorage;
  try {
    globalThis.localStorage = { getItem: (k) => (k === 'adtv_screen' ? 'iPhone-Duo' : null) };
    assert.equal(detectarPantalla({ querySelector: () => null }, { search: '' }), 'iphone-duo');
    assert.equal(detectarPantalla({ querySelector: () => null }, { search: '?screen=samsung-fold' }), 'samsung-fold');
    globalThis.localStorage = { getItem: () => '<malo>' };
    assert.equal(detectarPantalla({ querySelector: () => null }, { search: '' }), '');
  } finally {
    if (antes === undefined) delete globalThis.localStorage; else globalThis.localStorage = antes;
  }
});

test('xpaceos-wall-client: sin red espera cada vez más, hasta 30 s', () => {
  assert.equal(esperaConsulta(0), 1800);
  assert.equal(esperaConsulta(1), 3600);
  assert.equal(esperaConsulta(4), 28800);
  assert.equal(esperaConsulta(5), 30000);
  assert.equal(esperaConsulta(40), 30000);
});
