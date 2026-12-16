// Botón «Real 2 Sim» (Carlos, 16-12-2026, t220u): sustituye a «Pasos por horas». Envía el objetivo que el Modo
// Depredador acaba de cazar al parque de PortAventuraNeXT: entra en dorado por la carretera, aparca en P. Admira y
// lleva la cartela «Real Client». Solo viaja la categoría y atributos aproximados (color, franja de antigüedad, tipo de
// bici, actitud). Nunca la matrícula, su año, sexo, edad, caras, imágenes ni cajas. Sin presa, lo dice y no envía.
const API = '/videoanalytics/api/real2sim';
const MAPA = 'https://www.portaventuranext.com/dmz/3d/visor/?modo=interactivo';
const NOMBRE = {car: 'coche', motorcycle: 'moto', bicycle: 'bici', person: 'persona'};
const COLOR = {blanco: 'blanco', negro: 'negro', gris: 'gris', rojo: 'rojo', naranja: 'naranja', amarillo: 'amarillo', verde: 'verde', azul: 'azul', marron: 'marrón'};

export function payloadDe(cazado) {
  if (!cazado || !NOMBRE[cazado.kind]) return null;
  const a = cazado.attrs || {}, out = {kind: cazado.kind};
  if ((cazado.kind === 'car' || cazado.kind === 'motorcycle')) { if (COLOR[a.color]) out.color = a.color; if (['nuevo', 'medio', 'antiguo'].includes(a.antiguedad)) out.antiguedad = a.antiguedad; }
  if (cazado.kind === 'bicycle' && ['electrica', 'clasica'].includes(a.tipo)) out.tipo = a.tipo;
  if (cazado.kind === 'person' && ['distraido', 'prisa'].includes(a.actitud)) out.actitud = a.actitud;
  return out;
}
export function textoDe(p) {
  return NOMBRE[p.kind] + (p.color ? ' ' + COLOR[p.color] : '') + (p.tipo ? (p.tipo === 'electrica' ? ' eléctrica' : ' clásica') : '') + (p.actitud ? (p.actitud === 'prisa' ? ' con prisa' : ' distraída') : '');
}

const boton = typeof document !== 'undefined' ? document.getElementById('real2sim-send') : null;
const estado = typeof document !== 'undefined' ? document.getElementById('real2sim-status') : null;
let ocupado = false, limpiar = 0;
function decir(texto, enlace) {
  if (!estado) return;
  estado.textContent = texto;
  if (enlace) { const a = document.createElement('a'); a.href = MAPA; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = ' Ver en el parque ↗'; estado.append(a); }
  clearTimeout(limpiar); limpiar = setTimeout(() => { estado.textContent = ''; }, 12000);
}
boton?.addEventListener('click', async () => {
  if (ocupado) return;
  const vm = globalThis.xtoreVentanasModos;
  const cazado = vm?.cazado?.();
  const p = payloadDe(cazado);
  if (!p) {
    decir(vm?.depredadorEncendido?.() ? 'Todavía no hay ninguna presa cazada: cuando el Depredador fije un objetivo, pulsa Real 2 Sim.'
      : 'Enciende el Modo Depredador y caza un objetivo; luego pulsa Real 2 Sim.');
    return;
  }
  ocupado = true; boton.classList.add('enviando');
  try {
    const r = await fetch(API, {method: 'POST', credentials: 'same-origin', headers: {'content-type': 'application/json'}, body: JSON.stringify(p), signal: AbortSignal.timeout(6000)});
    if (r.ok) decir('✓ ' + textoDe(p).replace(/^./, c => c.toUpperCase()) + ' enviado al parque: entra en dorado y aparca en P. Admira como «Real Client».', true);
    else if (r.status === 401) decir('Tu sesión de admira.tv ha caducado: vuelve a entrar y pulsa otra vez.');
    else if (r.status === 429) decir('Acabas de enviar uno: espera unos segundos.');
    else decir('No se pudo enviar al parque ahora mismo. Inténtalo de nuevo.');
  } catch { decir('No se pudo enviar al parque ahora mismo. Inténtalo de nuevo.'); }
  finally { setTimeout(() => boton.classList.remove('enviando'), 900); ocupado = false; }
});
