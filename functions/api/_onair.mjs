import { projectPlayback, PLAYBACK_TTL_MS } from '../_playback-state.mjs';
import { safeCover } from './_envivo.js';

const BASE = 'https://api.admira.store/signage/';
export const ONAIR_LIMIT = 24;
export const ONAIR_CONCURRENCY = 6;
const ROLES = new Set(['canal', 'eink', 'galleon']);
const TYPES = new Set(['audio', 'video', 'image', 'html']);
const stamp = (value, now) => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= now + 30_000 ? value : null;
const recent = (value, now) => stamp(value, now) !== null && now - value <= PLAYBACK_TTL_MS;
const escapeRE = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Display text never carries network identities, credential-shaped strings or URLs. */
export function safeOnAirText(value, identities = []) {
  let text = typeof value === 'string' ? value : '';
  text = text.replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '')
    .replace(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '')
    .replace(/\b(?:[a-f0-9]{0,4}:){2,}[a-f0-9:]{0,39}\b/gi, '')
    .replace(/\b(?:token|secret|password|passwd|authorization|api[_-]?key)\s*[:=]\s*\S+/gi, '')
    .replace(/\b(?:Bearer\s+)?[A-Za-z0-9_=-]{32,}(?:\.[A-Za-z0-9_=-]+)*\b/gi, '');
  for (const identity of identities.filter(value => typeof value === 'string' && value.length > 2)) {
    text = text.replace(new RegExp(escapeRE(identity), 'gi'), '');
  }
  return text.replace(/\s+/g, ' ').replace(/^[\s·|:—-]+|[\s·|:—-]+$/g, '').trim().slice(0, 160);
}

async function opaqueId(screen) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('admira-tv:onair:' + screen)));
  return 'ch-' + Array.from(digest.slice(0, 12), byte => byte.toString(16).padStart(2, '0')).join('');
}

function cover(item) {
  for (const value of [item.cover, item.poster, item.thumbnail, item.thumb]) {
    const url = safeCover(value);
    // Artwork must stay artwork: do not expose a playable media URL under a poster key.
    if (url && /\.(?:avif|gif|jpe?g|png|webp)(?:\?|$)/i.test(url)) return url;
  }
  return '';
}

export async function projectOnAir(row, signal, now, index = 0) {
  const id = await opaqueId(row.screen);
  const playback = projectPlayback({ id, label: { es: '', en: '' } }, signal, row, now, Boolean(signal));
  const item = signal?.item && typeof signal.item === 'object' && !Array.isArray(signal.item) ? signal.item : null;
  const identities = [row.screen, row.machine, signal?.screen, signal?.producer];
  const location = safeOnAirText(row.locName, identities);
  const playlist = safeOnAirText(item?.playlist?.name, identities);
  const label = [location, playlist && playlist !== location ? playlist : ''].filter(Boolean).join(' · ').slice(0, 160) || 'Canal ' + (index + 1);
  let current = null;
  if (playback.state === 'playing' && item) {
    const seconds = Number(item.dur ?? item.seconds);
    current = {
      title: safeOnAirText(item.title, identities) || '—',
      cover: cover(item),
      type: TYPES.has(item.type) ? item.type : 'content',
      seconds: Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 86400) : 0,
      startedAt: stamp(item.startedAt, now),
    };
  }
  return { id, label, state: playback.state, current, updatedAt: playback.updatedAt };
}

async function readJSON(fetcher, path) {
  const response = await fetcher(BASE + path, {
    method: 'GET', cache: 'no-store',
    headers: { Accept: 'application/json', 'User-Agent': 'AdmiraOnAir/1.0' },
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) throw Error('source_unavailable');
  const value = await response.json();
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('source_unavailable');
  return value;
}

/** The live census decides destinations; requests cannot select a screen or write telemetry. */
export async function fetchOnAir(fetcher = fetch, now = Date.now()) {
  const inventory = await readJSON(fetcher, 'screens');
  if (!Array.isArray(inventory.screens)) throw Error('source_unavailable');
  const seen = new Set();
  const rows = inventory.screens.filter(row => {
    if (!row || typeof row.screen !== 'string' || !/^[a-z0-9_-]{1,60}$/i.test(row.screen) ||
        /^virtual-/i.test(row.screen) || !ROLES.has(row.role) || !recent(row.last_seen, now) || seen.has(row.screen)) return false;
    seen.add(row.screen);
    return true;
  }).sort((a, b) => b.last_seen - a.last_seen || a.screen.localeCompare(b.screen)).slice(0, ONAIR_LIMIT);
  const channels = new Array(rows.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(ONAIR_CONCURRENCY, rows.length) }, async () => {
    while (next < rows.length) {
      const index = next++;
      const row = rows[index];
      let signal = null;
      try {
        const value = await readJSON(fetcher, 'now?screen=' + encodeURIComponent(row.screen));
        if (value.ok === true && (!value.screen || value.screen === row.screen)) signal = value;
      } catch { /* A reader error is unknown, never proof that the channel is offline. */ }
      channels[index] = await projectOnAir(row, signal, now, index);
    }
  }));
  channels.sort((a, b) => Number(b.state === 'playing') - Number(a.state === 'playing') || a.label.localeCompare(b.label));
  return { ok: true, refreshedAt: now, channels, summary: { total: channels.length, live: channels.filter(channel => channel.state === 'playing' && channel.current).length } };
}
