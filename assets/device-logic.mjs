// Lógica pura del modo aparato (probada en node: device-mode.test.mjs): gestos y telemetría del latido.
// Mismo contrato que las apps nativas del reloj y del iPhone (tools/apple-watch-player, PlayerClient.beat).

/** Deslizar: a la derecha siguiente, a la izquierda anterior; en vertical, arriba siguiente y abajo anterior. Mínimos: nada. */
export function swipeAction(deltaX, deltaY, minimum = 40) {
  const x = Number(deltaX) || 0, y = Number(deltaY) || 0;
  if (Math.max(Math.abs(x), Math.abs(y)) < minimum) return null;
  return Math.abs(x) > Math.abs(y) ? (x > 0 ? 'next' : 'prev') : (y < 0 ? 'next' : 'prev');
}

/** Cuerpo del latido a /api/device-state (→ /signage/now): lo que la flota y el gemelo esperan de un aparato físico. */
export function telemetry({ screen, device, snapshot, ack = null, battery = null, cache = null, display = null, now = Date.now(), ua = typeof navigator === 'object' ? navigator.userAgent : '' }) {
  const air = snapshot?.onAir || {};
  const item = air.id ? {
    id: air.id, title: air.title || '', type: 'video',
    playback: { paused: Boolean(snapshot.paused), at: now, seconds: Math.max(0, (Number(snapshot.positionMs) || 0) / 1000) },
    playlist: { name: snapshot.playlistName || '', index: Number.isInteger(air.index) ? air.index + 1 : 0, total: Number(air.total) || 0, source: air.source || 'playlist', paired: Boolean(air.paired) },
  } : null;
  const width = Number(display?.width) || 0, height = Number(display?.height) || 0;
  return {
    screen, producer: device?.producer || 'device-web', role: device?.role || 'android', version: 'web-device-1', item, standby: !item, ack,
    device: {
      display: { width, height, cssWidth: Number(display?.innerWidth) || width, cssHeight: Number(display?.innerHeight) || height, devicePixelRatio: Number(display?.dpr) || 1, orientation: height >= width ? 'portrait' : 'landscape' },
      system: { os: /Android/i.test(ua) ? 'Android' : 'Web', platform: ua.slice(0, 120), language: typeof navigator === 'object' ? navigator.language : '', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      hardware: { dedicated: true, model: device?.label?.replace(' físico', '') || screen, name: screen },
      software: { player: 'Admira TV · web app', playerVersion: 'web-device-1', engine: 'Chrome' },
      battery: battery ? { level: Math.min(1, Math.max(0, Number(battery.level) || 0)), state: battery.charging ? 2 : 1 } : null,
      audio: { muted: !snapshot?.sound, volume: snapshot?.sound ? 1 : 0, playing: Boolean(snapshot?.sound && snapshot?.playing) },
    },
    health: { source: 'live', ready: Boolean(item), output: 'screen', paused: Boolean(snapshot?.paused), jump: false, cache: cache || null },
    loc: screen, locName: device?.label?.replace(' físico', '') || screen, machine: 'Android',
  };
}
