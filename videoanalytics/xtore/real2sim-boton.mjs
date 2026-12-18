// Botón «Real 2 Sim» (Carlos, 16-12-2026, t220u; automático por defecto, t224u):
// «Real 2 Sim por defecto esta siempre activado y cuando el modo depredador "caza un target" se notifica en el parque de
// PortAventuraNeXT…». Interruptor ENCENDIDO en cada carga; pulsarlo lo apaga o lo enciende (no se guarda).
// Encendido: cada presa NUEVA del Depredador (evento xtore-depredador-cazado de ventanas-modos.mjs, una vez por pista)
// se envía sola al parque. Reglas:
//  - una vez por presa: la pista queda marcada; si ya se envió a mano con este botón, no se repite;
//  - se espera 2 s tras la caza para que el color o la franja de antigüedad se hayan estimado;
//  - como mucho un envío cada 6 s: las presas que lleguen mientras tanto esperan en cola (máx. 3) y salen en orden;
//    si la cola está llena o una espera más de 60 s, se descarta la más antigua;
//  - si el servidor pide esperar (429), se reintenta una vez a los 6 s.
// Solo viaja la categoría y atributos aproximados. Nunca la matrícula, su año, sexo, edad, caras, imágenes ni cajas.
const API = '/videoanalytics/api/real2sim';
const MAPA = 'https://www.portaventuranext.com/dmz/3d/visor/?modo=interactivo';
const NOMBRE = {car: 'coche', motorcycle: 'moto', bicycle: 'bici', person: 'persona'};
const COLOR = {blanco: 'blanco', negro: 'negro', gris: 'gris', rojo: 'rojo', naranja: 'naranja', amarillo: 'amarillo', verde: 'verde', azul: 'azul', marron: 'marrón'};
const ESPERA_ATRIBUTOS_MS = 2000;
const ENTRE_ENVIOS_MS = 6000;
const COLA_MAX = 3;
const CADUCA_MS = 60000;
// Traspaso evidente (Carlos, 16-12-2026, t228u): cada envío que LLEGA al servidor hace parpadear el botón «Real 2 Sim»
// 20 s y deja una nota bien visible «Enviado al parque: <categoría>» en la fila de botones (nunca encima del player).
// Con Objetivo «Todo» las cazas son frecuentes: como mucho un aviso visible cada 10 s; los envíos siguen sus reglas.
const PARPADEO_MS = 20000;
const AVISO_MIN_MS = 10000;
const FOTO_MAX = 120000;
const FOTO_RE = /^data:image\/(?:jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

export function payloadDe(cazado) {
  if (!cazado || !NOMBRE[cazado.kind]) return null;
  const a = cazado.attrs || {}, out = {kind: cazado.kind};
  if ((cazado.kind === 'car' || cazado.kind === 'motorcycle')) { if (COLOR[a.color]) out.color = a.color; if (['nuevo', 'medio', 'antiguo'].includes(a.antiguedad)) out.antiguedad = a.antiguedad; }
  if (cazado.kind === 'bicycle' && ['electrica', 'clasica'].includes(a.tipo)) out.tipo = a.tipo;
  if (cazado.kind === 'person' && ['distraido', 'prisa'].includes(a.actitud)) out.actitud = a.actitud;
  if (typeof cazado.foto === 'string' && cazado.foto.length <= FOTO_MAX && FOTO_RE.test(cazado.foto)) out.foto = cazado.foto;
  return out;
}
export function textoDe(p) {
  return NOMBRE[p.kind] + (p.color ? ' ' + COLOR[p.color] : '') + (p.tipo ? (p.tipo === 'electrica' ? ' eléctrica' : ' clásica') : '') + (p.actitud ? (p.actitud === 'prisa' ? ' con prisa' : ' distraída') : '');
}

const boton = typeof document !== 'undefined' ? document.getElementById('real2sim-send') : null;
const estado = typeof document !== 'undefined' ? document.getElementById('real2sim-status') : null;
let activo = true; // por defecto siempre activado en cada carga
let limpiar = 0;
const enviadas = new Set(); // ids de presa ya enviados (manual o automático)
const cola = [];
let ultimoEnvio = -Infinity, temporizador = 0, enviando = false;

function decir(texto, enlace) {
  if (!estado) return;
  estado.textContent = texto;
  if (enlace) { const a = document.createElement('a'); a.href = MAPA; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = ' Ver en el parque ↗'; estado.append(a); }
  clearTimeout(limpiar); limpiar = setTimeout(() => { estado.textContent = ''; }, 12000);
}
let parpadeoHasta = 0, ultimoAviso = -Infinity, avisoTimer = 0;
function avisarEnvio(p) {
  if (!boton) return;
  const ahora = Date.now();
  parpadeoHasta = ahora + PARPADEO_MS;
  boton.classList.add('real2sim-enviado');
  clearTimeout(avisoTimer); avisoTimer = setTimeout(() => boton.classList.remove('real2sim-enviado'), PARPADEO_MS);
  if (ahora - ultimoAviso < AVISO_MIN_MS || !estado) return;
  ultimoAviso = ahora;
  estado.textContent = '➤ Enviado al parque: ' + textoDe(p);
  estado.classList.add('real2sim-nota-envio');
  const a = document.createElement('a'); a.href = MAPA; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = ' Ver en el parque ↗'; estado.append(a);
  clearTimeout(limpiar); limpiar = setTimeout(() => { estado.textContent = ''; estado.classList.remove('real2sim-nota-envio'); }, PARPADEO_MS);
}
function pintar() {
  if (!boton) return;
  boton.setAttribute('aria-pressed', String(activo));
  boton.title = activo
    ? 'Encendido: cada presa que caza el Modo Depredador se envía sola al parque de PortAventuraNeXT (dorado, con flecha «from Real 2 Sim»). Púlsalo para apagarlo.'
    : 'Apagado: las presas del Depredador no se envían al parque. Púlsalo para encenderlo.';
}
async function post(p) {
  try {
    const r = await fetch(API, {method: 'POST', credentials: 'same-origin', headers: {'content-type': 'application/json'}, body: JSON.stringify(p), signal: AbortSignal.timeout(6000)});
    return r.status;
  } catch { return 0; }
}
const mayus = t => t.replace(/^./, c => c.toUpperCase());
function avisoFallo(texto) {
  decir(texto);
  estado?.classList.add('real2sim-nota-fallo');
  setTimeout(() => estado?.classList.remove('real2sim-nota-fallo'), 12000);
}

// ---- Envío automático ----
function programar(ms) {
  clearTimeout(temporizador);
  temporizador = setTimeout(procesar, Math.max(0, ms));
}
async function procesar() {
  temporizador = 0;
  if (enviando || !cola.length) return;
  if (!activo) { cola.length = 0; return; }
  const ahora = Date.now();
  while (cola.length && ahora - cola[0].at > CADUCA_MS) cola.shift();
  if (!cola.length) return;
  const item = cola[0];
  const listo = Math.max(item.at + ESPERA_ATRIBUTOS_MS, ultimoEnvio + ENTRE_ENVIOS_MS);
  if (ahora < listo) { programar(listo - ahora); return; }
  cola.shift();
  const vm = globalThis.xtoreVentanasModos;
  const c = vm?.cazadoDe?.bind(vm);
  const cazado = c ? c(item.id) : null;
  const base = cazado && cazado.kind === item.kind ? cazado : {kind: item.kind, attrs: {}};
  const p = payloadDe(base.foto ? base : {...base, foto: item.foto || null});
  if (!p || enviadas.has(item.id)) { if (cola.length) programar(0); return; }
  enviando = true; boton?.classList.add('enviando');
  let status = await post(p);
  if (status === 429 && activo) { await new Promise(r => setTimeout(r, ENTRE_ENVIOS_MS)); if (activo) status = await post(p); }
  ultimoEnvio = Date.now();
  enviando = false; boton?.classList.remove('enviando');
  if (status >= 200 && status < 300) { enviadas.add(item.id); decir('✓ Real 2 Sim: ' + textoDe(p) + (p.kind === 'person' ? ' cazada' : ' cazado') + ' → enviado al parque (dorado, con flecha «from Real 2 Sim»).', true); avisarEnvio(p); }
  else if (status === 401 || status === 403) avisoFallo('⚠ Real 2 Sim: el servidor no acepta el envío (sin sesión de admira.tv ni credencial del dispositivo analizador); la presa no se ha enviado.');
  else if (!(status >= 200 && status < 300)) avisoFallo('⚠ Real 2 Sim: no se ha podido enviar la presa al parque' + (status ? ' (' + status + ')' : ' (sin conexión)') + '.');
  if (cola.length) programar(0);
}
if (typeof document !== 'undefined') document.addEventListener('xtore-depredador-cazado', ev => {
  if (!activo) return;
  const d = ev.detail || {};
  if (!NOMBRE[d.kind] || d.id == null || enviadas.has(d.id) || cola.some(x => x.id === d.id)) return;
  cola.push({id: d.id, kind: d.kind, foto: d.foto || null, at: Date.now()});
  while (cola.length > COLA_MAX) cola.shift();
  if (!temporizador && !enviando) programar(ESPERA_ATRIBUTOS_MS);
});

boton?.addEventListener('click', async () => {
  activo = !activo;
  pintar();
  if (!activo) { cola.length = 0; clearTimeout(temporizador); temporizador = 0; decir('Real 2 Sim apagado: las presas del Depredador no se envían al parque.'); return; }
  // Al encenderlo, si hay una presa cazada hace poco que aún no se ha enviado, se envía.
  const vm = globalThis.xtoreVentanasModos;
  const cazado = vm?.cazado?.();
  if (cazado && cazado.id != null && !enviadas.has(cazado.id)) {
    cola.push({id: cazado.id, kind: cazado.kind, foto: cazado.foto || null, at: Date.now() - ESPERA_ATRIBUTOS_MS});
    decir('Real 2 Sim encendido: cada presa nueva del Depredador se envía sola al parque.');
    if (!temporizador && !enviando) programar(0);
  } else decir(vm?.depredadorEncendido?.() ? 'Real 2 Sim encendido: cada presa nueva del Depredador se envía sola al parque.'
    : 'Real 2 Sim encendido: enciende el Modo Depredador; cada presa que cace se enviará sola al parque.');
});
pintar();
globalThis.xtoreReal2Sim = {get activo() { return activo; }, cola: () => cola.map(x => ({...x})), enviadas: () => [...enviadas]};
