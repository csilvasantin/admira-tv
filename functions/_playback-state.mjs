// Shared, read-only projection used byte-for-byte by admira.tv and admira.store.
// Device identities are server-side routing data; browsers receive opaque IDs only.
export const PLAYBACK_TTL_MS = 330_000;
export const PLAYBACK_STATES = Object.freeze(['playing', 'paused', 'stalled', 'offline', 'standby', 'waiting', 'unknown']);
const REPORTED = new Set(PLAYBACK_STATES.filter(state => state !== 'offline'));
const ALERTS = new Set(['paused', 'stalled', 'offline']);
export const PLAYBACK_DEVICES = Object.freeze([
  { id: 'd01', screen: 'macbookpro16', label: { es: 'Pantalla de pruebas', en: 'Testing display' } },
  { id: 'd02', screen: 'macbookpronegro14', label: { es: 'Pantalla principal', en: 'Main display' } },
  { id: 'd03', screen: 'iphone17-mupi', label: { es: 'Música del establecimiento', en: 'Venue music' } },
  { id: 'd04', screen: 'macstudio-playback', label: { es: 'Player de verificación', en: 'Verification player' } },
]);
const BASE = 'https://api.admira.store/signage/';
const stamp = (value, now) => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= now + 30_000 ? value : null;

/** A recent heartbeat proves presence, never playback. Missing data stays unknown. */
export function projectPlayback(device, signal, presence, now = Date.now(), sourcesAvailable = true) {
  const lastSeen = Math.max(stamp(signal?.lastSeen, now) || 0, stamp(presence?.last_seen ?? presence?.lastSeen, now) || 0) || null;
  const observed = stamp(signal?.item?.playback?.observedAt, now);
  const reported = String(signal?.health?.status || signal?.item?.playback?.state || '');
  const snapshot = signal?.item?.playback;
  const progress = stamp(snapshot?.progressAt, now);
  const measured = reported !== 'playing' || (progress && observed && progress <= observed && now - progress <= PLAYBACK_TTL_MS);
  let state = 'unknown';
  // Failures in the reader are not evidence of a failed device. Both upstream
  // reads must succeed before a silence can become an offline alert.
  if (sourcesAvailable && lastSeen) {
    if (now - lastSeen > PLAYBACK_TTL_MS) state = 'offline';
    else if (signal?.standby === true || reported === 'standby') state = 'standby';
    else if (REPORTED.has(reported) && observed && now - observed <= PLAYBACK_TTL_MS && observed <= lastSeen + 30_000 &&
      (!snapshot?.state || snapshot.state === reported) && measured) state = reported;
  }
  return {
    id: device.id,
    label: { es: device.label.es, en: device.label.en },
    state,
    alert: ALERTS.has(state),
    lastSeen,
    updatedAt: observed && lastSeen && observed <= lastSeen + 30_000 ? observed : null,
  };
}

async function getJSON(fetcher, url) {
  try {
    const response = await fetcher(url, { method: 'GET', cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4500) });
    return response.ok ? await response.json() : null;
  } catch { return null; }
}

export async function fetchPlaybackSnapshot(fetcher = fetch, now = Date.now()) {
  const [inventory, signals] = await Promise.all([
    getJSON(fetcher, BASE + 'screens'),
    Promise.all(PLAYBACK_DEVICES.map(device => getJSON(fetcher, BASE + 'now?screen=' + encodeURIComponent(device.screen)))),
  ]);
  const rows = Array.isArray(inventory?.screens) ? inventory.screens : null;
  const devices = PLAYBACK_DEVICES.map((device, index) => {
    const signal = signals[index]?.ok === true ? signals[index] : null;
    return projectPlayback(device, signal, rows?.find(row => row?.screen === device.screen), now, Boolean(rows && signal));
  });
  return {
    ok: true,
    refreshedAt: now,
    devices,
    summary: { total: devices.length, playing: devices.filter(device => device.state === 'playing').length, alerts: devices.filter(device => device.alert).length },
  };
}
