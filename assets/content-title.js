// Title metadata is read at display time so older Stock items work too.
(function (global) {
  'use strict';
  const categories = [
    ['música', 'music', 'Música', 'Music'], ['musica', 'music', 'Música', 'Music'],
    ['tutorial', 'tutorial', 'Tutorial', 'Tutorial'], ['deporte', 'sports', 'Deporte', 'Sports'],
    ['publicidad', 'advertising', 'Publicidad', 'Advertising'], ['noticias', 'news', 'Noticias', 'News'],
    ['formación', 'training', 'Formación', 'Training'], ['demo', 'demo', 'Demo', 'Demo']
  ];
  function resolve(item = {}, language = 'both') {
    const tags = Array.isArray(item.tags) ? item.tags.map(t => String(t).trim().replace(/^#+/, '')) : [];
    const comment = String(item.comment || '').trim();
    const names = {};
    const pattern = /(?<![\p{L}\p{N}_])#(t[ií]tulo|title)(?::[ \t]*|=[ \t]*|[ \t]+)([^#\r\n]*)/giu;
    for (const source of [...tags.map(t => '#' + t), comment]) {
      for (const match of source.matchAll(pattern)) {
        const key = match[1].toLowerCase() === 'title' ? 'en' : 'es';
        const value = match[2].trim().replace(/\s+/g, ' ');
        if (value && !names[key]) names[key] = value;
      }
    }
    function localized(es, en) {
      if (!es || !en || es === en) return es || en;
      return language === 'es' ? es : language === 'en' ? en : es + ' / ' + en;
    }
    if (names.es || names.en) return localized(names.es, names.en);
    const line = comment.replace(/#[\p{L}\p{N}_-]+/gu, '').split(/\r?\n/).map(s => s.trim()).find(s => /\p{L}/u.test(s) && !/^https?:\/\//i.test(s));
    if (line) return line;
    const keywords = [...tags, ...Array.from(comment.matchAll(/#([\p{L}\p{N}_-]+)/gu), m => m[1])];
    const category = categories.find(([es,en]) => keywords.some(t => [es,en].includes(t.toLowerCase())));
    if (category) return localized(category[2], category[3]);
    if (item.title && !/^(asset|video|audio|image|vídeo|imagen|capsule|cápsula)(\.\w+)?$/i.test(item.title)) return String(item.title);
    return keywords.find(t => !/^(?:t[ií]tulo|title|corsair.*|galleon|vertical|horizontal|portrait|landscape|par-.+|audio|video|image)$/i.test(t)) || String(item.title || '');
  }
  global.AdmiraContentTitle = resolve;
})(globalThis);
