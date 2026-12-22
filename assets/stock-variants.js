// One selector for the Pages playlist API, the web player and the emission preview.
(function (root) {
  'use strict';
  const clean = value => String(value || '').trim().toLowerCase().replace(/^#+/, '');
  const tags = item => Array.isArray(item?.tags) ? item.tags.map(clean) : [];
  const label = v => /^(vertical|portrait|9:16)$/.test(clean(v)) ? 'vertical'
    : /^(horizontal|landscape|16:9)$/.test(clean(v)) ? 'horizontal' : '';
  function display(w, h, override, rotation = 0) {
    if (label(override)) return label(override);
    if (!(+w > 0 && +h > 0) || +w === +h) return '';
    const turn = Math.abs(+rotation % 180) === 90;
    return (+w > +h) !== turn ? 'horizontal' : 'vertical';
  }
  function dimensions(it) {
    for (const [w, h] of [[it._dim?.w, it._dim?.h], [it.ancho, it.alto], [it.width, it.height],
      [it.dimensions?.width, it.dimensions?.height], [it.validacion?.ancho, it.validacion?.alto]]) {
      if (+w > 0 && +h > 0 && Number.isFinite(+w + +h)) return {w:+w, h:+h};
    }
  }
  function orientation(it) {
    const d = dimensions(it);
    if (d) return display(d.w, d.h) || 'cuadrada';
    const declared = clean(it.orientacion || it.orientation || it.aspectRatio);
    if (/^(square|cuadrad[oa]|1:1)$/.test(declared)) return 'cuadrada';
    if (label(declared)) return label(declared);
    const labels = new Set(tags(it).map(label).filter(Boolean));
    return labels.size === 1 ? [...labels][0] : '';
  }
  function assetId(url) {
    const match = /^https:\/\/(?:stock\.admira\.store\/stock\/([\w-]+)\/asset(?:-h264)?\.[a-z0-9]+|api\.admira\.store\/stock\/asset\/([\w-]+))(?:\?[^#]*)?$/i.exec(String(url || ''));
    return match ? match[1] || match[2] : '';
  }
  function eligible(it, now) {
    if (!it || it.oculto || !['image','video'].includes(it.type) || !it.id || assetId(it.url) !== it.id) return false;
    if (Date.parse(it.catalogo?.desde) > now || Date.parse(it.catalogo?.hasta) + 86399000 < now) return false;
    if ([it.presentationFormat,it.displayFormat].some(f => f && !label(f) && f !== it.type)) return false;
    return !tags(it).some(t => /^(?:.*-retirada|retirad[oa]|callao-sprite|sprite-.+|anam[oó]rfico|anamorphic|(?:format|formato):(?!(?:portrait|vertical|landscape|horizontal)$).+)$/.test(t));
  }
  const language = it => tags(it).find(t => /^content-language:/.test(t)) || '';
  const auto = it => tags(it).includes('formato-alterno');
  // Historical renders must not crowd the originals out of the recent feed,
  // become "new" campaigns or enter a rotation as a second independent piece.
  function feed(recent, full = []) {
    const result = recent.filter(it => it && !auto(it) && !it.oculto);
    if (result.length === recent.length || !full.length) return result;
    const seen = new Set(recent.map(it => it?.id));
    for (const it of full) {
      if (result.length >= recent.length) break;
      if (!it?.id || seen.has(it.id) || it.oculto || auto(it)) continue;
      result.push(it);
      seen.add(it.id);
    }
    return result;
  }
  const opposite = key => key === 'vertical' ? 'horizontal' : 'vertical';
  function index(stock, now = Date.now()) {
    const byId = new Map(), families = new Map();
    for (const it of stock || []) if (it?.id) byId.set(it.id, it);
    for (const copy of byId.values()) {
      const ts = tags(copy), generated = ts.includes('formato-alterno');
      // externalRef alone also links dubbing, subtitles, edits and campaign revisions.
      if (!generated && !(copy.motor === 'adaptador' && ts.some(t => /^(adaptaci[oó]n|adaptation)$/.test(t)))) continue;
      const refs = ts.filter(t => t.startsWith('par-')).map(t => t.slice(4));
      const id = copy.externalRef || refs[0], source = byId.get(id);
      if (!source || id === copy.id || refs.some(ref => ref !== id) || source.type !== copy.type ||
          !eligible(source,now) || !eligible(copy,now) || language(source) !== language(copy) || auto(source)) continue;
      const target = orientation(copy), original = orientation(source);
      if (!label(target) || original === 'cuadrada' || (generated && original === target)) continue;
      // The public index may publish the render a few minutes before the original's tags.
      const known = original || (generated ? opposite(target) : '');
      let family = families.get(id);
      if (!family) {
        family = {source, versions:new Map()};
        families.set(id, family);
      }
      if (known) family.versions.set(known,source);
      const prev = family.versions.get(target);
      if (!prev || (prev !== source && Number(copy.num) > Number(prev.num))) family.versions.set(target,copy);
      families.set(copy.id, family);
    }
    function choose(it, wanted) {
      const key = label(wanted), id = assetId(it?.asset || it?.url);
      if (!key || !id || it.stockId && it.stockId !== id || it.kind === 'url' || it._stockPresentation) return;
      const family = families.get(id), source = byId.get(id);
      if (!family || (it.assetType || it.type) !== source.type || orientation(source) === key) return;
      const next = family.versions.get(key);
      if (next && next.id !== id) return next;
    }
    function ruleTags(it,wanted) {
      const sourceTags = Array.isArray(it.tags) ? it.tags : [];
      const next = choose(it,wanted);
      if (!next) return sourceTags;
      const technical = tags(next).filter(t => label(t) === label(wanted));
      return [...sourceTags, ...technical, ...(label(wanted) === 'vertical' ? ['vertical','portrait'] : ['horizontal','landscape'])];
    }
    function slot(it, wanted) {
      const next = choose(it, wanted);
      if (!next) return it;
      const id = assetId(it.asset || it.url);
      const labels = label(wanted) === 'vertical' ? ['vertical','portrait'] : ['horizontal','landscape'];
      const kept = (Array.isArray(it.tags) ? it.tags : []).filter(t => !label(t) &&
        !/^(?:\d+:\d+|formato-alterno|par-.+|formato-original|original-format)$/.test(clean(t)));
      const selected = {...it, sourceStockId:it.sourceStockId || id, stockId:next.id,
        tags:[...kept, ...labels], num:next.num, thumbnail:next.thumbnail || next.poster || ''};
      if (it.asset) {
        selected.asset = next.url;
        if (it.id === 'stock-' + id) selected.id = 'stock-' + next.id;
        return selected;
      }
      // Each rendition has its own cache, measurements and proof of play. A scheduled
      // slot keeps its original timing, lane, overlay, sync flags and editorial title.
      const prefix = it._grid || it._preview ? it.id + ':' : String(it.id).startsWith('default:') ? 'default:' : '';
      return {...selected, id:prefix + next.id, url:next.url, _num:next.num, _dim:dimensions(next),
        poster:next.poster, thumb:next.thumb, mime:next.mime, size:next.size,
        _fromCache:false, _fmtDone:false};
    }
    function unique(items) {
      const seen = new Set();
      return items.filter(it => {
        const family = families.get(assetId(it?.asset || it?.url));
        if (!family) return true;
        if (seen.has(family)) return false;
        seen.add(family);
        return true;
      });
    }
    return {choose, slot, unique, ruleTags, family:id => families.get(id)?.source.id || id};
  }
  root.AdmiraStockVariants = {display, orientation, assetId, auto, feed, index};
})(globalThis);
