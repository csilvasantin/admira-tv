(function (root) {
  'use strict';
  const screens = new Set(['admiranext01-b', 'virtual-admiranext01-vertical']);
  const norm = tag => String(tag || '').trim().replace(/^#/, '').toLowerCase();
  const isTarget = screen => screens.has(String(screen || '').toLowerCase());
  const text = lang => lang === 'en'
    ? { empty: 'Brand card · waiting for #palacioPrensa content', content: 'Stock · #palacioPrensa' }
    : { empty: 'Cartela de marca · esperando contenido #palacioPrensa', content: 'Stock · #palacioPrensa' };
  function card(lang) {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">' +
      '<title>Palacio de la Prensa</title><rect width="1080" height="1920" fill="black"/>' +
      '<path d="M448 758H632M448 1162H632" stroke="#bcae91" stroke-width="2"/>' +
      '<g fill="#f2eee5" text-anchor="middle" font-family="Georgia,serif">' +
      '<text x="540" y="916" font-size="96" letter-spacing="7">PALACIO</text>' +
      '<text x="540" y="996" font-size="38" letter-spacing="6">DE LA</text>' +
      '<text x="540" y="1090" font-size="96" letter-spacing="7">PRENSA</text></g></svg>';
    return { id: 'palacio-brand-card', type: 'image', title: 'Palacio de la Prensa',
      url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), tags: [],
      _palacioFallback: true, _dur: 15, description: text(lang).empty };
  }
  function select(screen, items, lang) {
    if (!isTarget(screen)) return null;
    const seen = new Set();
    const pieces = (items || []).filter(it => it && it.id && it.url && !it.oculto &&
      ['video', 'animation', 'image', 'digital-twin', 'audio', 'music', 'locucion', 'interactive'].includes(it.type) && Array.isArray(it.tags) &&
      it.tags.some(tag => norm(tag) === 'palacioprensa') && !seen.has(String(it.id)) && seen.add(String(it.id)));
    return pieces.length ? pieces : [card(lang)];
  }
  const api = Object.freeze({ isTarget, select, card, text, isTag: tag => norm(tag) === 'palacioprensa' });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AdmiraPalacio = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
