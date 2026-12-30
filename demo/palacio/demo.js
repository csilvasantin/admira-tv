'use strict';
const $ = id => document.getElementById(id);
const copy = {
  es: { empty: 'Stock vacío', content: 'Añadir pieza de prueba', twin: 'Gemelo vertical', note: 'Simulación local: no modifica Stock ni pantallas. Usa el mismo selector y cartela que el player.', sample: 'PIEZA DE PRUEBA' },
  en: { empty: 'Empty Stock', content: 'Add sample content', twin: 'Vertical twin', note: 'Local simulation: does not modify Stock or screens. Uses the same selector and brand card as the player.', sample: 'SAMPLE CONTENT' }
};
let filled = false;
$('lang').value = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'es';
function render() {
  const lang = $('lang').value, t = copy[lang]; document.documentElement.lang = lang;
  for (const id of ['empty', 'content', 'note']) $(id).textContent = t[id];
  $('twinLabel').textContent = t.twin;
  const sample = '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><rect width="1080" height="1920" fill="#153e38"/><text x="540" y="960" fill="white" text-anchor="middle" font-size="62" font-family="sans-serif">' + t.sample + '</text></svg>';
  const stock = filled ? [{ id: 'local-sample', type: 'image', title: t.sample, url: 'data:image/svg+xml,' + encodeURIComponent(sample), tags: ['palacioPrensa'] }] : [];
  for (const [id, screen] of [['physical', 'admiranext01-b'], ['twin', 'virtual-admiranext01-vertical']]) {
    const piece = window.AdmiraPalacio.select(screen, stock, lang)[0], im = new Image();
    im.src = piece.url; im.alt = piece.title; im.dataset.piece = piece.id; $(id).replaceChildren(im);
  }
  $('status').textContent = window.AdmiraPalacio.text(lang)[filled ? 'content' : 'empty'];
}
$('empty').onclick = () => { filled = false; render(); };
$('content').onclick = () => { filled = true; render(); };
$('lang').onchange = render; render();
