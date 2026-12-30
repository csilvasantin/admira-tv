import test from 'node:test';
import assert from 'node:assert/strict';
import { getOrCreateIdea, getIdeaByIdOrMinute, formatMadridTime } from './_lib.js';
import { renderIdeaPng, WIDTH, HEIGHT } from './_render.js';

function makeKv() {
  const map = new Map();
  return {
    async get(k, opts) {
      if (!map.has(k)) return null;
      const v = map.get(k);
      return opts?.type === 'json' ? JSON.parse(v) : v;
    },
    async put(k, v) { map.set(k, String(v)); },
  };
}

test('formatMadridTime returns CET/CEST and HH:MM', () => {
  const m = formatMadridTime(new Date('2026-12-30T11:30:00Z'));
  assert.equal(m.horaMadrid, '12:30');
  assert.equal(m.fechaMadrid, '30/12/2026');
  assert.equal(m.zonaMadrid, 'CET');
});

test('getOrCreateIdea caches within same minute and rotates to a distinct idea next minute', async () => {
  const env = { ACCESS: makeKv() };
  const a1 = await getOrCreateIdea(env, { nowMs: 1798630200000 });
  const a2 = await getOrCreateIdea(env, { nowMs: 1798630230000 });
  assert.equal(a1.id, a2.id);
  assert.equal(a1.titulo, a2.titulo);

  const b = await getOrCreateIdea(env, { nowMs: 1798630260000 });
  assert.notEqual(a1.id, b.id);
  assert.notEqual(a1.titulo, b.titulo);
  assert.equal(b.numero, a1.numero + 1);
});

test('getOrCreateIdea uses Grok when XAI_API_KEY is configured', async () => {
  const env = { ACCESS: makeKv(), XAI_API_KEY: 'test-key' };
  const fakeFetch = async () => ({
    ok: true,
    async json() {
      return {
        output: [{
          type: 'message',
          content: [{
            type: 'output_text',
            text: JSON.stringify({
              categoria: 'STORYTELLING',
              cliente: 'Cafeterías Admira',
              titulo: 'La taza que te cuenta un cuento breve',
              idea: 'Mientras preparan tu café, la pantalla muestra una microhistoria ilustrada de 30 segundos sobre el origen del grano y el barrio.',
              impacto: 'Bucle creativo activado en hora punta desde admira.tv.',
            }),
          }],
        }],
      };
    },
  });
  const idea = await getOrCreateIdea(env, { nowMs: 1798630200000, fetchImpl: fakeFetch });
  assert.equal(idea.fuente, 'grok');
  assert.equal(idea.titulo, 'La taza que te cuenta un cuento breve');
});

test('renderIdeaPng outputs a valid 480x800 2-bit indexed PNG', async () => {
  const idea = await getIdeaByIdOrMinute({ ACCESS: makeKv() }, { nowMs: 1798630200000 });
  const png = await renderIdeaPng(idea);
  assert.equal(png[0], 137);
  assert.equal(png[1], 80); // P
  assert.equal(png[2], 78); // N
  assert.equal(png[3], 71); // G
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
  assert.equal(dv.getUint32(16, false), WIDTH);
  assert.equal(dv.getUint32(20, false), HEIGHT);
  assert.equal(png[24], 2); // 2-bit depth
  assert.equal(png[25], 3); // indexed color
});
