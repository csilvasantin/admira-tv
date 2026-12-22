import { loadStock, onRequestGet as readPlaylist } from './playlist.js';
import { stockVariants } from './_playlist-live.js';

const types = new Set(['video', 'animation', 'image', 'digital-twin', 'audio', 'music', 'locucion', 'interactive', 'capsula']);
const tag = value => String(value).trim().replace(/^#+/, '').toLowerCase();
const priority = item => Number.isInteger(item.prioridad) && item.prioridad >= 0 && item.prioridad <= 9 ? item.prioridad : 2;

export function catalogItems(stock, draft) {
  const index = new Map(stock.filter(item => item?.id).map(item => [String(item.id), item]));
  const selected = new Map();
  const variants = stockVariants(stock);
  function add(id, entry = {}) {
    const item = index.get(id);
    if (!item || selected.has(id) || !/^[a-z0-9][a-z0-9-]{2,59}$/i.test(id)) return;
    const num = Number(entry.num || item.num);
    if (!Number.isSafeInteger(num) || num < 1 || !types.has(item.type)) return;
    if (item.type === 'capsula' && (item.mime !== 'text/html' ||
        !new RegExp(`^https://stock\\.admira\\.store/stock/${id}/asset\\.bin(?:\\?v=\\d{1,12})?$`).test(item.url))) return;
    const formats = {};
    for (const key of ['horizontal','vertical']) {
      const alt = variants.choose(item,key);
      if (alt) formats[key] = {id:alt.id, num:alt.num, type:alt.type, url:alt.url, tags:alt.tags,
        thumbnail:alt.thumbnail || alt.poster, mime:alt.mime, size:alt.size, ar:alt.ar};
    }
    selected.set(id, { id, num, type: item.type, title: entry.title || item.title || id, url: item.url,
      ...(Object.keys(formats).length ? {formats} : {}),
      tags: item.tags, thumbnail: item.thumbnail || item.poster, mime: item.mime, size: item.size,
      duration: item.duration, ar: item.ar });
  }
  const direct = stock.filter(item => item && !item.oculto && Array.isArray(item.tags) &&
    item.tags.some(value => tag(value).replace(/[\s_-]+/g, '') === 'streamdeck'));
  direct.sort((a, b) => priority(a) - priority(b) || (String(a.id) < String(b.id) ? 1 : -1));
  for (const item of direct) add(String(item.id));
  for (const entry of draft.items || []) add(String(entry.stockId || entry.id || ''), entry);
  for (const item of stock) {
    if (Array.isArray(item?.tags) && item.tags.some(value => tag(value) === 'portaventuranext')) add(String(item.id));
  }
  return [...selected.values()];
}

export async function onRequestGet({ env, waitUntil }) {
  try {
    const [stock, response] = await Promise.all([loadStock(), readPlaylist({
      request: new Request('https://admira.tv/api/playlist?screen=portaventuranext'), env, waitUntil
    })]);
    if (!response.ok || !stock.length) throw new Error('catalog_unavailable');
    const { draft } = await response.json();
    const items = catalogItems(stock, draft);
    if (!items.length || new Set(items.map(item => item.num)).size !== items.length ||
        items.some(item => typeof item.url !== 'string' || !/^https:\/\//.test(item.url))) throw new Error('invalid_catalog');
    // One revision and one key per programmed item across the entire fleet.
    const bytes = new TextEncoder().encode(JSON.stringify(items.map(item => [item.id, item.num, item.type, item.url,
      ...Object.entries(item.formats || {}).map(([key,v]) => [key,v.id,v.num,v.url])])));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const revision = [...digest].map(n => n.toString(16).padStart(2, '0')).join('');
    return Response.json({ revision, name: draft.name || 'PortAventuraNeXT', items }, {
      headers: { 'Cache-Control': 'public, max-age=30' }
    });
  } catch {
    return Response.json({ error: 'catalog_unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
