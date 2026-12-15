// Copia independiente para PC-COCINA / AdmiraNeXT05 (Carlos, 4-nov-2026). No comparte Durable Object, claves ni nombre con el de METAHUMAN.
// Nube de la Supercomputer: une el gemelo de admira.store/supercomputer/pc-cocina con el puente de AdmiraNeXT05,
// que está detrás de un router y solo puede llamar hacia fuera.
//  · El puente hace POST /maquina cada 3 s con su informe y las miniaturas de los 7 ventiladores, y
//    recibe la escena y la luz deseadas (Bearer MAQUINA_KEY).
//  · El gemelo no llega aquí directamente: pasa por la función de admira.store, que comprueba la
//    sesión de Google y firma con X-Proxy-Key (PROXY_KEY) y X-Usuario.
// Un único Durable Object guarda lo deseado (SQLite, sobrevive) y lo último informado (memoria): sin
// escrituras de KV, que en octubre llegaron al tope diario de la cuenta.
//
// 1-dic-2026: este fichero recupera en git lo que estaba desplegado (versión 2026-11-06.4-cada, DO «pc-cocina-4»,
// Stream Deck y reinicio del DO por versión), que no estaba en el repositorio, y añade el AUTOMÁTICO POR TAGS
// (rutas-tags.mjs): con la variable AUTOMATICO_TAGS="1", cada AUTOMATICO_MS el DO lee el índice del Stock y aplica
// #AdmiraMediaPlayer (directo) y #AdmiraNeXT05 #ventiladorN (superdirecto). Se apaga poniendo la variable a "0".
import { DurableObject } from 'cloudflare:workers';
import { normalizarEscena, normalizarLuz } from '../escena.mjs';
import { rutaDemo, resumenDemo, pausaAutomatico } from '../demo-previo.mjs';
import { planificar } from '../rutas-tags.mjs';

const json = (v, status = 200) => new Response(JSON.stringify(v), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
});

// Comparación en tiempo constante (no revela cuántos caracteres coinciden).
function igual(a, b) {
  const x = new TextEncoder().encode(String(a ?? '')), y = new TextEncoder().encode(String(b ?? ''));
  if (!x.length || x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

// Sube con cada despliegue: el Worker se la pasa al DO y el DO se reinicia solo si la suya es más vieja
// (tras desplegar, el DO de PC-COCINA siguió dos veces con el código viejo el 6-nov-2026).
export const VERSION = '2026-12-15.1-ecualizador';
export const INDICE = 'https://stock.admira.store/stock/index.json';
export const AUTOMATICO_MS = 30000;
const MARCAS = { modos: 'con-secuencia', luces: 'con-galahad', secuencia: 'con-cada', tags: 'con-automatico', demo: 'con-previo' };
export const automaticoActivo = env => String(env?.AUTOMATICO_TAGS ?? '').trim() === '1';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/salud') return json({ ok: true, servicio: 'supercomputer-pc-cocina', ...MARCAS, version: VERSION, automatico: automaticoActivo(env) });
    // 14-dic-2026 (Carlos): ojos remotos del 05 = su webcam mirando los ventiladores. La sube el propio 05 (POST /ojos, Bearer MAQUINA_KEY).
    const maquina = url.pathname === '/maquina' || (url.pathname === '/streamdeck' && request.method === 'POST')
      || (url.pathname === '/ojos' && request.method === 'POST');
    const ok = maquina
      ? igual((request.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), env.MAQUINA_KEY)
      : igual(request.headers.get('x-proxy-key'), env.PROXY_KEY);
    if (!ok) return json({ ok: false, error: 'unauthorized' }, 401);
    const stub = env.SUPERCOMPUTER.get(env.SUPERCOMPUTER.idFromName('pc-cocina-4'));
    const cabeceras = new Headers(request.headers);
    cabeceras.set('x-supercomputer-version', VERSION);
    return stub.fetch(new Request(request, { headers: cabeceras }));
  }
};

export class Supercomputer extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.informe = null; this.visto = 0; this.miniaturas = new Map(); this.sd = null; this.ojos = null;
    this.revisado = 0; this.revisando = null; this.error = '';
  }

  async deseado() { return (await this.ctx.storage.get('deseado')) || null; }

  // Automático por tags. Va a remolque del aviso del puente (cada 3 s): sin puente no hay nada que mandar.
  // Nunca bloquea /maquina: la escena nueva sale en el aviso siguiente.
  revisarTags(ahora = Date.now()) {
    if (!automaticoActivo(this.env) || this.revisando || ahora - this.revisado < AUTOMATICO_MS) return null;
    this.revisado = ahora;
    this.revisando = (async () => {
      try {
        const r = await fetch(INDICE, { headers: { accept: 'application/json' }, cf: { cacheTtl: 20, cacheEverything: true }, signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error('índice ' + r.status);
        const indice = await r.json();
        const items = Array.isArray(indice?.items) ? indice.items : [];
        if (!items.length) throw new Error('índice vacío');
        // Con la demo del Win95 activa, el automático espera: no pisa los retratos ni la instantánea de «lo de antes».
        if (pausaAutomatico(await this.ctx.storage.get('demo'), ahora)) { this.error = ''; return; }
        const actual = (await this.deseado()) || {};
        const previo = (await this.ctx.storage.get('automatico')) || null;
        const { estado, escena } = planificar(previo, actual.escena || null, items, { fans: 7, ahora });
        if (escena) {
          const revision = Math.max(Date.now(), (Number(actual.revision) || 0) + 1, (Number(this.informe?.revision) || 0) + 1);
          await this.ctx.storage.put('deseado', { ...actual, escena: { ...normalizarEscena(escena, 7), epoch: 0 }, revision, por: 'automatico-tags', at: Date.now() });
        }
        await this.ctx.storage.put('automatico', { ...estado, indice: indice.builtAt || null, revisado: ahora });
        this.error = '';
      } catch (e) {
        this.error = String(e?.message || e).slice(0, 200);
      } finally { this.revisando = null; }
    })();
    return this.revisando;
  }

  async resumenAutomatico() {
    const a = (await this.ctx.storage.get('automatico')) || null;
    return { activo: automaticoActivo(this.env), cadaMs: AUTOMATICO_MS, error: this.error || null,
      revisado: a?.revisado || 0, indice: a?.indice || null, iniciado: a?.iniciado || 0, fijos: a?.fijos || {},
      directo: a?.firma ? a.firma.split(',').length : 0, cambios: a?.cambios || 0, ultimo: a?.ultimo || null, ambiguas: a?.ambiguas || [] };
  }

  async fetch(request) {
    const pedida = request.headers.get('x-supercomputer-version') || '';
    if (pedida > VERSION) {
      this.ctx.abort(`versión ${pedida} > ${VERSION}`);
      return json({ ok: false, error: 'reiniciando' }, 503);
    }
    const url = new URL(request.url), metodo = request.method;
    const usuario = (request.headers.get('x-usuario') || 'desconocido').slice(0, 120);
    try {
      if (url.pathname === '/maquina' && metodo === 'POST') {
        const body = await request.json();
        this.informe = body.informe || null; this.visto = Date.now();
        this.miniaturas = new Map(Object.entries(body.miniaturas || {})
          .filter(([n, b]) => /^[1-9]$/.test(n) && typeof b === 'string' && b.length < 200000)
          .map(([n, b]) => [n, b]));
        let deseado = await this.deseado();
        // Primera vez: lo que ya emite la máquina pasa a ser lo deseado (el gemelo arranca de ahí).
        if (!deseado && this.informe?.escena) {
          deseado = { escena: this.informe.escena, luz: this.informe.luz ?? null, revision: Number(this.informe.revision) || 1, por: 'PC-COCINA', at: Date.now() };
          await this.ctx.storage.put('deseado', deseado);
        }
        const tarea = this.revisarTags();
        if (tarea) this.ctx.waitUntil?.(tarea);
        return json({ ok: true, deseado, ahora: Date.now() });
      }
      if (url.pathname === '/estado' && metodo === 'GET') {
        const ahora = Date.now();
        return json({ ok: true, ahora, deseado: await this.deseado(), informe: this.informe, visto: this.visto,
          enLinea: ahora - this.visto < 15000, miniaturas: [...this.miniaturas.keys()], ...MARCAS, version: VERSION,
          automatico: await this.resumenAutomatico(), demo: resumenDemo(await this.ctx.storage.get('demo')) });
      }
      // Ojos remotos del 05 (webcam Creative del PC-Cocina mirando los ventiladores): solo el último fotograma, en memoria.
      if (url.pathname === '/ojos' && metodo === 'POST') {
        const buf = new Uint8Array(await request.arrayBuffer());
        if (!buf.byteLength) return json({ ok: false, error: 'vacio' }, 400);
        if (buf.byteLength > 900000) return json({ ok: false, error: 'too_large' }, 413);
        if (!(buf[0] === 0xff && buf[1] === 0xd8)) return json({ ok: false, error: 'no_jpeg' }, 415);
        this.ojos = { bytes: buf, at: Date.now() };
        return json({ ok: true, bytes: buf.byteLength, at: this.ojos.at });
      }
      if (url.pathname === '/ojos.jpg' && metodo === 'GET') {
        const o = this.ojos;
        if (!o) return json({ ok: false, error: 'sin_imagen' }, 404);
        return new Response(o.bytes, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store', 'x-ojos-at': String(o.at), 'x-ojos-edad': String(Date.now() - o.at) } });
      }
      if (url.pathname === '/ojos' && metodo === 'GET') {
        const o = this.ojos;
        return json({ ok: true, hayFrame: !!o, at: o ? o.at : null, edadMs: o ? Date.now() - o.at : null, ahora: Date.now() });
      }
      const mini = /^\/miniatura\/([1-9])\.jpg$/.exec(url.pathname);
      if (mini && metodo === 'GET') {
        const b64 = this.miniaturas.get(mini[1]);
        if (!b64) return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
        const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
        return new Response(bytes, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store' } });
      }
      if ((url.pathname === '/escena' || url.pathname === '/luz') && metodo === 'POST') {
        const body = await request.json();
        const actual = (await this.deseado()) || {};
        const cambio = url.pathname === '/escena'
          ? { escena: { ...normalizarEscena(body, 7), epoch: 0 } }   // el puente pone el reloj al aplicarla
          : { luz: body === null ? null : normalizarLuz(body) };
        // La revisión gana siempre a la última que informó la máquina: su reloj no es el nuestro
        // (METAHUMAN iba 48 s adelantado el 4-nov-2026) y un cambio del gemelo no puede quedar «viejo».
        const revision = Math.max(Date.now(), (Number(actual.revision) || 0) + 1, (Number(this.informe?.revision) || 0) + 1);
        const deseado = { ...actual, ...cambio, revision, por: usuario, at: Date.now() };
        await this.ctx.storage.put('deseado', deseado);
        return json({ ok: true, deseado });
      }
      // Demo Ventiladores del Win95 (2-dic-2026 · t155u): la instantánea de «lo que sonaba antes» vive aquí, no en el navegador.
      if (url.pathname === '/demo' && metodo === 'POST') {
        const r = await rutaDemo(this.ctx.storage, await request.json(), { normalizarEscena, informe: this.informe, usuario });
        return json(r.cuerpo, r.status);
      }
      // Stream Deck (lo que ya estaba desplegado): el puente sube la cara (atlas 8×4) y la ficha de las teclas.
      if (url.pathname === '/streamdeck' && metodo === 'POST') {
        const body = await request.json();
        const b64 = String(body.facePngBase64 || '');
        const sdPrev = this.sd;
        if (b64) {
          if (b64.length > 1600000) return json({ ok: false, error: 'too_large' }, 413);
          const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
          const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
          const hash = [...h.slice(0, 8)].map(x => x.toString(16).padStart(2, '0')).join('');
          this.sd = { bytes, hash };
        } else if (!sdPrev) return json({ ok: false, error: 'no_face' }, 400);
        Object.assign(this.sd, { serial: String(body.serial || '').slice(0, 40), at: Number(body.at) || 0,
          pageId: String(body.pageId || '').slice(0, 60), keyCount: Number(body.keyCount) || 0, visto: Date.now() });
        if (body.keys && typeof body.keys === 'object') {
          const texto = (v, n) => String(v ?? '').slice(0, n);
          const keys = {};
          for (const [pos, k] of Object.entries(body.keys).slice(0, 32)) {
            if (!/^[0-7],[0-3]$/.test(pos) || !k || typeof k !== 'object') continue;
            keys[pos] = { n: texto(k.n, 40), u: texto(k.u, 60), t: texto(k.t, 80), s: Number(k.s) || 1, i: Number(k.i) || 0 };
          }
          Object.assign(this.sd, { keys, pageName: texto(body.pageName, 60), profileName: texto(body.profileName, 60),
            pages: Number(body.pages) || 0, pageIndex: Number.isInteger(body.pageIndex) ? body.pageIndex : -1, folder: body.folder === true });
        }
        return json({ ok: true, hash: this.sd.hash });
      }
      if (url.pathname === '/streamdeck/estado' && metodo === 'GET') {
        const sd = this.sd, ahora = Date.now();
        return json({ ok: true, ahora, enLinea: !!sd && ahora - sd.visto < 15000, visto: sd?.visto || 0,
          serial: sd?.serial || null, pageId: sd?.pageId || null, keyCount: sd?.keyCount || 0, hash: sd?.hash || null,
          pageName: sd?.pageName || '', profileName: sd?.profileName || '', pages: sd?.pages || 0, pageIndex: sd?.pageIndex ?? -1,
          folder: !!sd?.folder, keys: sd?.keys || {} });
      }
      if (url.pathname === '/streamdeck/face.png' && metodo === 'GET') {
        const sd = this.sd;
        if (!sd) return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
        const etag = '"' + sd.hash + '"';
        const h = { 'content-type': 'image/png', 'cache-control': 'no-store', etag, 'x-visto': String(sd.visto),
          'x-en-linea': Date.now() - sd.visto < 15000 ? '1' : '0' };
        if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: h });
        return new Response(sd.bytes, { headers: h });
      }
      return json({ ok: false, error: 'not_found' }, 404);
    } catch (e) {
      return json({ ok: false, error: String(e.message || e).slice(0, 200) }, 400);
    }
  }
}
