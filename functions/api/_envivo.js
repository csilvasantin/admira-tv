import { projectPlayback, PLAYBACK_TTL_MS } from '../_playback-state.mjs';
// A read-only view of the existing venue playlist. The browser never supplies a screen.
export const ENVIVO_SCOPE = Object.freeze({ projectId: 'starbucks', venueId: 'alsea-sbux-021', channelId: 'music' });
export const SIGNAL_MAX_AGE_MS = PLAYBACK_TTL_MS;

export const envivoHeaders = (extra = {}) => ({
  'Cache-Control': 'private, no-store',
  'Vary': 'Cookie',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  ...extra,
});

// The shared automatic resolver may rebuild auxiliary indexes while reading a
// playlist. Give it only KV read methods so this view cannot write even those
// caches. D1 resolution itself uses the existing SELECT-only read helpers.
export function readEnvironment(env) {
  const access = env.ACCESS;
  return { ...env, ACCESS: access && Object.fromEntries(['get', 'getWithMetadata', 'list']
    .filter(method => typeof access[method] === 'function')
    .map(method => [method, (...args) => access[method](...args)])) };
}

// Artwork is the only external URL returned. Keep only the public Stock origins,
// known Stock paths and a numeric cache version; credentials and signed queries
// are never carried to the browser.
export function safeCover(value) {
  try {
    const url = new URL(String(value || ''));
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
    if (!['stock.admira.store', 'api.admira.store'].includes(url.hostname)) return '';
    if (!url.pathname.startsWith('/stock/')) return '';
    const version = url.searchParams.get('v');
    url.search = '';
    url.hash = '';
    if (version && /^\d{1,20}$/.test(version)) url.searchParams.set('v', version);
    return url.href;
  } catch { return ''; }
}

function title(value) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '')
    .replace(/\s+/g, ' ').trim().slice(0, 240) || '—';
}
const timestamp = value => {
  const number = typeof value === 'string' && !/^\d+(?:\.\d+)?$/.test(value) ? Date.parse(value) : Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
};
const itemId = item => String(item?.id || item?.stockId || '');
// canal.html publishes draft items as default:<stockId>; both identifiers refer
// to this same authoritative association, never to an arbitrary signal title.
const matches = (item, id) => id && [String(item?.id || ''), String(item?.stockId || '')]
  .some(candidate => candidate && (id === candidate || id === 'default:' + candidate));

function track(item, extra = {}, signal = null) {
  const covers = [item.cover, item.poster, item.thumbnail, item.thumb,
    extra.cover, extra.poster, extra.thumbnail, extra.thumb, signal?.poster, signal?.thumbnail];
  const seconds = Number(item.seconds) || 0;
  return {
    id: itemId(item),
    title: title(item.title || extra.title),
    cover: covers.map(safeCover).find(Boolean) || '',
    seconds: Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 86400) : 0,
  };
}

export function projectEnvivo(read, signal, stock = [], now = Date.now(), signalAvailable = true) {
  const items = Array.isArray(read.effectiveItems) ? read.effectiveItems : [];
  const catalog = new Map((Array.isArray(stock) ? stock : []).map(item => [String(item.id || item.stockId || ''), item]));
  const metadata = item => catalog.get(String(item.stockId || item.id || '')) || {};
  const seen = Math.max(timestamp(signal?.lastSeen), timestamp(signal?.item?.ts));
  const fresh = seen > 0 && seen <= now + 30_000 && now - seen <= SIGNAL_MAX_AGE_MS;
  const reportedId = String(signal?.item?.id || '');
  const index = fresh ? items.findIndex(item => matches(item, reportedId)) : -1;
  const playback = projectPlayback({ id: 'selected', label: { es: '', en: '' } }, signal, null, now, signalAvailable);
  const live = index >= 0 && playback.state === 'playing';
  const current = live ? { ...track(items[index], metadata(items[index]), signal.item), startedAt: timestamp(signal.item.startedAt) } : null;
  const nextIndex = live ? (items.length > 1 ? (index + 1) % items.length : -1) : (items.length ? 0 : -1);
  return {
    ok: true,
    xpacio: 'Starbucks',
    channel: 'music',
    refreshedAt: now,
    revision: Number(read.playlist?.rev) || 0,
    trackCount: items.length,
    estado: !items.length ? 'empty' : live ? 'live' : playback.state,
    playback: { state: playback.state, alert: playback.alert },
    current,
    next: nextIndex >= 0 ? track(items[nextIndex], metadata(items[nextIndex])) : null,
    upcoming: items.slice(0, 200).map(item => track(item, metadata(item))),
  };
}
