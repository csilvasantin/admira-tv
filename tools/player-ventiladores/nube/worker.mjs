// Nube de la Supercomputer (supercomputer.admira.store): une el gemelo de admira.store/supercomputer
// con el puente de METAHUMAN, que está detrás de un router y solo puede llamar hacia fuera.
//  · El puente hace POST /maquina cada 3 s con su informe y las miniaturas de los 7 ventiladores, y
//    recibe la escena y la luz deseadas (Bearer MAQUINA_KEY).
//  · El gemelo no llega aquí directamente: pasa por la función de admira.store, que comprueba la
//    sesión de Google y firma con X-Proxy-Key (PROXY_KEY) y X-Usuario.
// Un único Durable Object guarda lo deseado (SQLite, sobrevive) y lo último informado (memoria): sin
// escrituras de KV, que en octubre llegaron al tope diario de la cuenta.
import { DurableObject } from 'cloudflare:workers';
import { normalizarEscena, normalizarLuz } from '../escena.mjs';
import { rutaDemo, resumenDemo, pausaAutomatico } from '../demo-previo.mjs';
import { normalizarReposo } from './streamdeck-reposo.mjs';
import { lanzaderaEstado } from './lanzadera-estado.mjs';
import { normalizarPrevio, guardarPrevio, resumenTodos, PANTALLAS_PREVIO } from './streamdeck-previo.mjs';
import { encolar, recoger, acusar, consultar } from './streamdeck-cola.mjs';
import { guardarCatalogo, puenteEnLinea, vistaNube, hashPagina, ordenNube } from './streamdeck-nube.mjs';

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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/salud') return json({ ok: true, servicio: 'supercomputer' });
    // Previos en vivo de las pantallas (t1319u): solo admira.live, con su secreto propio (PREVIO_KEY). Nada público.
    if (url.pathname.startsWith('/streamdeck/previo')) {
      if (!env.PREVIO_KEY || !igual(request.headers.get('x-previo-key'), env.PREVIO_KEY)) return json({ ok: false, error: 'unauthorized' }, 401);
      const stub = env.SUPERCOMPUTER.get(env.SUPERCOMPUTER.idFromName('metahuman'));
      return stub.fetch(request);
    }
    // Cola del Stream Deck (#8378): el puente recoge (GET /streamdeck/cola) y acusa (POST /streamdeck/cola/ack) con su
    // Bearer; el gemelo encola (POST /streamdeck/cmd) y consulta (GET /streamdeck/cmd/<id>) por la función de Pages.
    const puenteCola = (url.pathname === '/streamdeck/cola' && request.method === 'GET') || (url.pathname === '/streamdeck/cola/ack' && request.method === 'POST');
    const maquina = url.pathname === '/maquina' || (url.pathname === '/streamdeck' && request.method === 'POST') || puenteCola;
    const bearer = igual((request.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), env.MAQUINA_KEY);
    const proxy = igual(request.headers.get('x-proxy-key'), env.PROXY_KEY);
    // AdmiraDesk (26-nov-2026): el estado de la lanzadera lo leen y escriben las dos caras: el plugin del XL
    // (Bearer de la máquina) y el gemelo de control (función de Pages con X-Proxy-Key tras el login).
    const ok = url.pathname.startsWith('/lanzadera/') ? bearer || proxy : maquina ? bearer : proxy;
    if (!ok) return json({ ok: false, error: 'unauthorized' }, 401);
    // 'metahuman' es el id interno del Durable Object (el PC ahora se llama AdmiraNeXT01): no se cambia para no perder el estado.
    const stub = env.SUPERCOMPUTER.get(env.SUPERCOMPUTER.idFromName('metahuman'));
    return stub.fetch(request);
  }
};

export class Supercomputer extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.informe = null; this.visto = 0; this.miniaturas = new Map();
    this.previos = new Map(); // t1319u: último fotograma de cada pantalla (solo memoria, sin historial)
    this.sd = null; // Stream Deck XL: { serial, at, pageId, keyCount, hash, bytes, visto }
  }

  async deseado() { return (await this.ctx.storage.get('deseado')) || null; }

  async fetch(request) {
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
          deseado = { escena: this.informe.escena, luz: this.informe.luz ?? null, revision: Number(this.informe.revision) || 1, por: 'METAHUMAN', at: Date.now() };
          await this.ctx.storage.put('deseado', deseado);
        }
        return json({ ok: true, deseado, ahora: Date.now() });
      }
      if (url.pathname === '/estado' && metodo === 'GET') {
        const ahora = Date.now();
        return json({ ok: true, ahora, deseado: await this.deseado(), informe: this.informe, visto: this.visto,
          enLinea: ahora - this.visto < 15000, miniaturas: [...this.miniaturas.keys()],
          demo: resumenDemo(await this.ctx.storage.get('demo')) });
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
      // Stream Deck XL de AdmiraNeXT01 (antes METAHUMAN): el puente lee el perfil activo de Elgato y sube la cara (atlas 8×4).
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
        // Ficha de las teclas (6-nov-2026): el puente la manda solo cuando cambia la cara. Por tecla «col,fila»:
        // n = nombre de la acción, u = UUID sin el prefijo com.elgato.streamdeck., t = título, s/i = estados y el activo.
        if (body.keys && typeof body.keys === 'object') {
          const texto = (v, n) => String(v ?? '').slice(0, n);
          const keys = {};
          for (const [pos, k] of Object.entries(body.keys).slice(0, 32)) {
            if (!/^[0-7],[0-3]$/.test(pos) || !k || typeof k !== 'object') continue;
            keys[pos] = { n: texto(k.n, 40), u: texto(k.u, 60), t: texto(k.t, 80), s: Number(k.s) || 1, i: Number(k.i) || 0 };
            // #8378: categoría de la acción (a), «solo local» del PC Windows (l) y etiqueta de estado (e: Cenicienta/Trompeta…).
            if (k.a != null) keys[pos].a = texto(k.a, 12);
            if (k.l === true) keys[pos].l = true;
            if (k.e != null && String(k.e).trim()) keys[pos].e = texto(k.e, 24);
          }
          Object.assign(this.sd, { keys, pageName: texto(body.pageName, 60), profileName: texto(body.profileName, 60),
            pages: Number(body.pages) || 0, pageIndex: Number.isInteger(body.pageIndex) ? body.pageIndex : -1, folder: body.folder === true,
            vista: body.vista === 'virtual' ? 'virtual' : 'fisica' });
        }
        // Señal de REPOSO (10-nov-2026): solo cambia si el cuerpo trae el campo; null la borra. Sin campo, todo como antes.
        if (Object.prototype.hasOwnProperty.call(body, 'reposo')) this.sd.reposo = normalizarReposo(body.reposo, Date.now());
        // Catalogo de paginas y ultima cara, guardados para que el gemelo funcione con AdmiraNeXT01 apagado.
        if (body.catalogo) { try { await guardarCatalogo(this.ctx.storage, body.catalogo); } catch (_) {} }
        if (b64 || body.keys) {
          try { await this.ctx.storage.put('sdultimo', { ...this.sd, bytes: Array.from(this.sd.bytes || []) }); } catch (_) {}
        }
        try { await this.ctx.storage.delete('sdvirt'); } catch (_) {}
        return json({ ok: true, hash: this.sd.hash });
      }
      if (url.pathname === '/streamdeck/estado' && metodo === 'GET') {
        if (!this.sd) { const g = await this.ctx.storage.get('sdultimo'); if (g) this.sd = { ...g, bytes: Uint8Array.from(g.bytes || []) }; }
        const sd = this.sd, ahora = Date.now();
        if (sd && !puenteEnLinea(sd, ahora)) {
          const vn = await vistaNube(this.ctx.storage, sd);
          if (vn.pagina && vn.despierto) {
            const p = vn.pagina;
            return json({ ok: true, ahora, enLinea: false, nube: true, visto: sd.visto || 0,
              serial: sd.serial || null, pageId: p.pageId, keyCount: Object.keys(p.keys || {}).length, hash: await hashPagina(p),
              pageName: p.pageName || '', profileName: sd.profileName || '', pages: sd.pages || 0, pageIndex: -1,
              folder: !!p.folder, vista: 'virtual', keys: p.keys || {}, reposo: null });
          }
        }
        return json({ ok: true, ahora, enLinea: !!sd && ahora - sd.visto < 15000, visto: sd?.visto || 0,
          serial: sd?.serial || null, pageId: sd?.pageId || null, keyCount: sd?.keyCount || 0, hash: sd?.hash || null,
          pageName: sd?.pageName || '', profileName: sd?.profileName || '', pages: sd?.pages || 0, pageIndex: sd?.pageIndex ?? -1,
          folder: !!sd?.folder, vista: sd?.vista || 'fisica', keys: sd?.keys || {}, reposo: sd?.reposo || null });
      }
      if (url.pathname === '/streamdeck/face.png' && metodo === 'GET') {
        if (!this.sd) { const g = await this.ctx.storage.get('sdultimo'); if (g) this.sd = { ...g, bytes: Uint8Array.from(g.bytes || []) }; }
        if (this.sd && !puenteEnLinea(this.sd)) {
          const vn = await vistaNube(this.ctx.storage, this.sd);
          if (vn.pagina && vn.despierto) {
            const etagN = '"' + await hashPagina(vn.pagina) + '"';
            const hn = { 'content-type': 'image/png', 'cache-control': 'no-store', etag: etagN, 'x-visto': String(this.sd.visto), 'x-en-linea': '0' };
            if (request.headers.get('if-none-match') === etagN) return new Response(null, { status: 304, headers: hn });
            return new Response(vn.pagina.bytes, { headers: hn });
          }
        }
        const sd = this.sd;
        if (!sd) return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
        const etag = '"' + sd.hash + '"';
        const h = { 'content-type': 'image/png', 'cache-control': 'no-store', etag, 'x-visto': String(sd.visto),
          'x-en-linea': Date.now() - sd.visto < 15000 ? '1' : '0' };
        if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: h });
        return new Response(sd.bytes, { headers: h });
      }
      // Previos EN VIVO (t1319u). El equipo que firma lo pone admira.live (cabecera x-previo-pc tras validar su cookie).
      if (url.pathname === '/streamdeck/previo' && metodo === 'POST') {
        const pc = request.headers.get('x-previo-pc') || '';
        if (!/^0[1-5]$/.test(pc)) return json({ ok: false, error: 'equipo' }, 403);
        const r = normalizarPrevio(await request.json(), Date.now(), pc);
        if (!r.ok) return json(r, r.error === 'too_large' ? 413 : r.error === 'equipo' ? 403 : 400);
        const p = await guardarPrevio(this.previos, r.previo);
        return json({ ok: true, pantalla: p.pantalla, hash: p.imagen?.hash || null });
      }
      if (url.pathname === '/streamdeck/previos' && metodo === 'GET') {
        return json({ ok: true, ahora: Date.now(), pantallas: resumenTodos(this.previos, Date.now()) });
      }
      const previo = /^\/streamdeck\/previo\/([0-9]{2}V?)$/.exec(url.pathname);
      if (previo && metodo === 'GET' && PANTALLAS_PREVIO.includes(previo[1])) {
        const p = this.previos.get(previo[1]);
        if (!p?.imagen) return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
        const etag = '"' + p.imagen.hash + '"';
        const h = { 'content-type': p.imagen.tipo, 'cache-control': 'no-store', etag, 'x-recibido': String(p.imagenRecibida) };
        if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: h });
        return new Response(p.imagen.bytes, { headers: h });
      }
      if (url.pathname === '/streamdeck/cmd' && metodo === 'POST') {
        if (!this.sd) { const g = await this.ctx.storage.get('sdultimo'); if (g) this.sd = { ...g, bytes: Uint8Array.from(g.bytes || []) }; }
        const cuerpoCmd = await request.json().catch(() => null);
        const rn = await ordenNube(this.ctx.storage, this.sd, cuerpoCmd, request.headers.get('x-usuario') || '');
        if (rn) { this.sdvirtActivo = true; return json(rn.cuerpo, rn.status); }
        const r = await encolar(this.ctx.storage, cuerpoCmd, request.headers.get('x-usuario') || '');
        return json(r.cuerpo, r.status);
      }
      const cmd = /^\/streamdeck\/cmd\/([a-z0-9-]{4,40})$/.exec(url.pathname);
      if (cmd && metodo === 'GET') { const r = await consultar(this.ctx.storage, cmd[1]); return json(r.cuerpo, r.status); }
      if (url.pathname === '/streamdeck/cola' && metodo === 'GET') { const r = await recoger(this.ctx.storage); return json(r.cuerpo, r.status); }
      if (url.pathname === '/streamdeck/cola/ack' && metodo === 'POST') {
        const r = await acusar(this.ctx.storage, await request.json().catch(() => null));
        return json(r.cuerpo, r.status);
      }
      if (url.pathname === '/lanzadera/estado') {
        const r = await lanzaderaEstado(this.ctx.storage, metodo, metodo === 'PUT' ? await request.json() : null);
        return json(r.cuerpo, r.status);
      }
      return json({ ok: false, error: 'not_found' }, 404);
    } catch (e) {
      return json({ ok: false, error: String(e.message || e).slice(0, 200) }, 400);
    }
  }
}
