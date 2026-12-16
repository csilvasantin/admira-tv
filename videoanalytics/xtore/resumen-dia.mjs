// Contador de Xtore = resumen del día de la cartela de la Philips07 (Carlos, 16-12-2026, t226u):
// «este dato tiene que ser igual que la cartela de la philips07 que muestra un resumen del dia».
// Lee la MISMA fuente pública que la cartela del canal (/videoanalytics/api/pasos-hoy, día desde la medianoche de
// Europe/Madrid) cada 15 s y con las mismas reglas de texto: «N personas · N coches · N bicis · N motos» (las motos solo
// si hay alguna), mismo formato de miles. Los recuentos de la sesión (personas que han pasado, entran, salen…) siguen
// calculándose y quedan en el tooltip de la línea.
const LINEA = 'camera-passage-count';
const API = '/videoanalytics/api/pasos-hoy';
const number = new Intl.NumberFormat('es-ES', {useGrouping: 'always'});
const keys = ['persona', 'coche', 'bici', 'moto'];

export function textoResumenDia(data) {
  if (!data || data.ok !== true || !keys.every(k => Number.isSafeInteger(data[k]) && data[k] >= 0)) return null;
  return 'EN LA CALLE · HOY: ' + keys.filter(k => k !== 'moto' || data.moto > 0)
    .map(k => number.format(data[k]) + ' ' + k + (data[k] === 1 ? '' : 's')).join(' · ');
}

const el = typeof document !== 'undefined' ? document.getElementById(LINEA) : null;
if (el) {
  let texto = null, sesion = el.textContent, aplicando = false;
  const pintar = () => {
    if (!texto) return;
    aplicando = true;
    if (el.textContent !== texto) el.textContent = texto;
    el.dataset.resumenDia = '1';
    el.title = 'Mismo resumen del día que la cartela de la Philips07 (desde las 00:00, hora de Madrid)' + (sesion ? ' · Esta sesión: ' + sesion : '');
    aplicando = false;
  };
  // xtore.mjs reescribe la línea con los recuentos de la sesión; se vuelve a poner el resumen del día.
  new MutationObserver(() => {
    if (aplicando) return;
    if (el.textContent !== texto && !el.textContent.startsWith('EN LA CALLE · HOY')) sesion = el.textContent;
    if (texto && el.textContent !== texto) pintar();
  }).observe(el, {childList: true, characterData: true, subtree: true});
  let pending = false;
  async function refresh() {
    if (pending || document.hidden) return;
    pending = true;
    try {
      const r = await fetch(API, {credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(4000)});
      if (r.ok) {
        const t = textoResumenDia(await r.json());
        if (t) {
          texto = t; // Igual que la cartela: se conserva el último resumen válido si falla.
          pintar();
        }
      }
    } catch { /* se conserva el último resumen válido */ }
    pending = false;
  }
  refresh();
  setInterval(refresh, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
}
