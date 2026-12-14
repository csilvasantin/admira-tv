// Botón «Pasos por horas» junto a Modo Depredador (Carlos, 14-12-2026).
// Intenta abrir una VENTANA aparte. Si el navegador la abre como pestaña o bloquea la ventana emergente,
// no pasa nada: desde el 14-12-2026 el analizador sigue contando aunque su pestaña quede oculta.
const boton = document.getElementById('horas-open');
boton?.addEventListener('click', () => {
  const ancho = Math.min(1280, screen.availWidth), alto = Math.min(920, screen.availHeight);
  const izquierda = Math.max(0, (screen.availWidth - ancho) / 2), arriba = Math.max(0, (screen.availHeight - alto) / 2);
  const rasgos = 'popup=yes,width=' + ancho + ',height=' + alto + ',left=' + Math.round(izquierda) + ',top=' + Math.round(arriba);
  let w = window.open('/videoanalytics/horas/', 'videoanalytics-horas', rasgos);
  if (!w) w = window.open('/videoanalytics/horas/', '_blank');
  if (w) { try { w.focus(); } catch {} }
});
