// Botón «Pasos por horas» junto a Modo Depredador (Carlos, 14-12-2026).
// Abre la página en una VENTANA aparte: si se abriera en otra pestaña de esta misma ventana,
// el analizador quedaría oculto y Chrome pausaría el conteo.
const boton = document.getElementById('horas-open');
boton?.addEventListener('click', () => {
  const ancho = Math.min(1280, screen.availWidth), alto = Math.min(920, screen.availHeight);
  const w = window.open('/videoanalytics/horas/', 'videoanalytics-horas', 'popup=yes,width=' + ancho + ',height=' + alto);
  if (w) { try { w.focus(); } catch {} }
  else { boton.dataset.bloqueada = '1'; boton.title = 'El navegador bloqueó la ventana emergente. Permite ventanas emergentes para admira.tv.'; }
});
