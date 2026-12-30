import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getOrCreateIdea,
  getIdeaByIdOrMinute,
  formatMadridTime,
  cleanTextWordSafe,
  buildStylePrompt,
  pickConsejero,
  RATINGS_KEY,
} from './_lib.js';
import { renderIdeaPng, Canvas, WIDTH, HEIGHT } from './_render.js';
import { onRequestGet as getRatings, onRequestPost as postRating } from './ratings.js';
import { createSession, sessionCookie } from '../../_auth-session.js';

function makeKv() {
  const map = new Map();
  return {
    async get(k, opts) {
      if (!map.has(k)) return null;
      const v = map.get(k);
      return opts?.type === 'json' ? JSON.parse(v) : v;
    },
    async put(k, v) { map.set(k, String(v)); },
    async delete(k) { map.delete(k); },
  };
}

test('formatMadridTime returns CET/CEST and HH:MM', () => {
  const m = formatMadridTime(new Date('2026-12-30T11:30:00Z'));
  assert.equal(m.horaMadrid, '12:30');
  assert.equal(m.fechaMadrid, '30/12/2026');
  assert.equal(m.zonaMadrid, 'CET');
});

test('cleanTextWordSafe never cuts a word mid-way', () => {
  const long = 'Cuando alguien entra con gesto idéntico al avatar animado en el escaparate luminoso de la tienda';
  const cleaned = cleanTextWordSafe(long, 38);
  assert.ok(cleaned.length <= 38);
  assert.ok(!cleaned.endsWith('idénti'));
  // Every word in cleaned must be a full word from the original text
  const origWords = new Set(long.split(/\s+/));
  for (const w of cleaned.split(/\s+/)) {
    assert.ok(origWords.has(w), 'word cut mid-way: ' + w);
  }
});

test('Canvas.wrapText and fitText step down font or trim at word boundaries without mid-word cuts', () => {
  const cv = new Canvas(WIDTH, HEIGHT);
  const longIdea = 'Una pantalla en el escaparate reacciona a la lluvia real convirtiendo cada gota en una pincelada amarilla cálida que acompaña al visitante mientras entra a descubrir el café de temporada en tienda.';
  const fit = cv.fitText(
    longIdea,
    [{ font: 'body', maxLines: 5, lineStep: 29 }, { font: 'meta', maxLines: 9, lineStep: 22 }],
    WIDTH - 56
  );
  assert.equal(fit.font, 'meta');
  assert.equal(fit.truncated, false);

  // Force truncation and confirm no mid-word cut
  const forced = cv.wrapText(longIdea, 'body', WIDTH - 56, 2);
  assert.equal(forced.truncated, true);
  assert.equal(forced.lines.length, 2);
  const lastLine = forced.lines[1];
  assert.ok(lastLine.endsWith('...'));
  const origWords = new Set(longIdea.replace(/[.,]/g, '').split(/\s+/));
  const lastWord = lastLine.slice(0, -3).trim().split(/\s+/).pop().replace(/[.,]/g, '');
  assert.ok(origWords.has(lastWord), 'last word before ellipsis was cut mid-word: ' + lastWord);
});

test('buildStylePrompt injects councillor guide, 👍 examples and 👎 patterns to avoid', () => {
  const c = pickConsejero(0, 'john-lasseter');
  const prompt = buildStylePrompt({
    consejero: c,
    guia: {
      version: 3,
      tono: 'Cálido y cinematográfico',
      ritmo: 'Tres tiempos claros',
      siHacer: ['Abrir con un gesto humano'],
      noHacer: ['No usar jerga fría'],
      leccionesRecientes: [{ leccion: 'Titulares de menos de 45 caracteres' }],
    },
    ratings: {
      ups: [{ titulo: 'El espejo de lluvia', nota: 'Muy visual' }],
      downs: [{ titulo: 'Tabla de KPIs', nota: 'Demasiado corporativo' }],
    },
    angle: 'escaparate interactivo',
    recentTitles: ['Idea anterior'],
  });
  assert.match(prompt, /John Lasseter/);
  assert.match(prompt, /guía v3/);
  assert.match(prompt, /Cálido y cinematográfico/);
  assert.match(prompt, /Titulares de menos de 45 caracteres/);
  assert.match(prompt, /El espejo de lluvia/);
  assert.match(prompt, /Tabla de KPIs/);
});

test('getOrCreateIdea caches within same minute, signs with councillor, and rotates next minute', async () => {
  const env = { ACCESS: makeKv() };
  const offlineFetch = async () => ({ ok: false });
  const a1 = await getOrCreateIdea(env, { nowMs: 1798630200000, fetchImpl: offlineFetch });
  const a2 = await getOrCreateIdea(env, { nowMs: 1798630230000, fetchImpl: offlineFetch });
  assert.equal(a1.id, a2.id);
  assert.ok(a1.consejero && a1.consejero.slug);

  const b = await getOrCreateIdea(env, { nowMs: 1798630260000, fetchImpl: offlineFetch });
  assert.notEqual(a1.id, b.id);
  assert.equal(b.numero, a1.numero + 1);
  assert.ok(b.consejero && b.consejero.slug);
});

test('getOrCreateIdea fetches live style guide and calls Grok when XAI_API_KEY is configured', async () => {
  const kv = makeKv();
  await kv.put(RATINGS_KEY, JSON.stringify([
    { ideaId: 'old-1', voto: 'up', nota: 'Genial el toque poético', consejeroSlug: 'john-lasseter', titulo: 'Nube cálida' },
  ]));
  const env = { ACCESS: kv, XAI_API_KEY: 'test-key' };
  let capturedPrompt = '';
  const fakeFetch = async (url, init) => {
    if (String(url).includes('/api/consejeros/estilo')) {
      return Response.json({
        ok: true,
        guia: {
          slug: 'john-lasseter',
          persona: 'John Lasseter',
          version: 4,
          tono: 'Cinematográfico y entrañable',
          leccionesRecientes: [{ leccion: 'Cerrar con gesto emotivo.' }],
        },
      });
    }
    const body = JSON.parse(init.body);
    capturedPrompt = body.input[1].content[0].text;
    return Response.json({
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
    });
  };
  const idea = await getOrCreateIdea(env, { nowMs: 1798630200000, consejeroSlug: 'john-lasseter', fetchImpl: fakeFetch });
  assert.equal(idea.fuente, 'grok');
  assert.equal(idea.consejero.slug, 'john-lasseter');
  assert.equal(idea.consejero.versionEstilo, 4);
  assert.match(capturedPrompt, /Cinematográfico y entrañable/);
  assert.match(capturedPrompt, /Genial el toque poético/);
});

test('renderIdeaPng outputs a valid 480x800 2-bit indexed PNG with councillor signature', async () => {
  const idea = await getIdeaByIdOrMinute({ ACCESS: makeKv() }, { nowMs: 1798630200000, fetchImpl: async () => ({ ok: false }) });
  const png = await renderIdeaPng(idea);
  assert.equal(png[0], 137);
  assert.equal(png[1], 80);
  assert.equal(png[2], 78);
  assert.equal(png[3], 71);
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
  assert.equal(dv.getUint32(16, false), WIDTH);
  assert.equal(dv.getUint32(20, false), HEIGHT);
  assert.equal(png[24], 2);
  assert.equal(png[25], 3);
});

test('ratings API protects POST with admira-tv SSO session and persists votes', async () => {
  const kv = makeKv();
  const env = { ACCESS: kv };

  // Unauthenticated POST -> 401
  const rUnauth = await postRating({
    request: new Request('https://admira.tv/api/admirito-eink/ratings', {
      method: 'POST',
      headers: { Origin: 'https://admira.tv', 'Content-Type': 'application/json' },
      body: JSON.stringify({ ideaId: 'adm-1', voto: 'up' }),
    }),
    env,
  });
  assert.equal(rUnauth.status, 401);

  // Authenticated owner session -> 201
  const token = await createSession(env, { email: 'csilva@admira.com' });
  const cookie = sessionCookie(token).split(';')[0];
  const rOk = await postRating({
    request: new Request('https://admira.tv/api/admirito-eink/ratings', {
      method: 'POST',
      headers: { Origin: 'https://admira.tv', 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        ideaId: 'adm-1',
        voto: 'up',
        nota: 'Muy buen ritmo visual',
        consejeroSlug: 'john-lasseter',
        titulo: 'La taza cuentacuentos',
      }),
    }),
    env,
  });
  assert.equal(rOk.status, 201);
  const dOk = await rOk.json();
  assert.equal(dOk.ok, true);
  assert.equal(dOk.rating.voto, 'up');

  // GET filtered by slug
  const rGet = await getRatings({
    request: new Request('https://admira.tv/api/admirito-eink/ratings?slug=john-lasseter'),
    env,
  });
  assert.equal(rGet.status, 200);
  const dGet = await rGet.json();
  assert.equal(dGet.total, 1);
  assert.equal(dGet.ratings[0].nota, 'Muy buen ritmo visual');
});

test('cleanTextWordSafe prefers complete sentence boundary when over maxLen', () => {
  const twoSent = 'Cada compra emite un ticket con un dato del barrio traduciendo lo cotidiano en relato visual. Un panel a pie de calle';
  const res = cleanTextWordSafe(twoSent, 108);
  assert.equal(res, 'Cada compra emite un ticket con un dato del barrio traduciendo lo cotidiano en relato visual.');
});
