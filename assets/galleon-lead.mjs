// Seguimiento del líder en un espejo (grupo iphone-galleon, modo sync, 23-nov-2026).
// Si el latido de la pantalla efectiva (iphone-pro-max) es reciente, el Galleon pinta el mismo turno y el mismo
// segundo. Si el líder deja de latir (>20 s) se vuelve al reloj de servidor (slotAt). Las duraciones aprendidas
// en local no deben desfasar el espejo.

import { familyKey, trackOf } from './galleon-schedule.mjs';

export const LEAD_FRESH_MS = 20_000;
export const LEAD_SEEK_TOLERANCE_S = 1.5;
export const LEAD_POLL_MS = 2_000;
export const LEAD_OVERRIDE_MS = 8_000;

/** El teclado sigue a otra pantalla (p. ej. corsair-galleon-100 → iphone-pro-max). */
export function followingLead(wallMode, effectiveScreen, screen) {
  return wallMode === 'sync' && Boolean(effectiveScreen) && effectiveScreen !== screen;
}

/** Instante del latido: playback.at, si no lastSeen. */
export function leadSeenAt(nowDoc) {
  const at = Number(nowDoc?.item?.playback?.at ?? nowDoc?.lastSeen);
  return Number.isFinite(at) ? at : null;
}

/** El líder está vivo, trae item.id y el latido no tiene más de maxAgeMs. */
export function leadIsFresh(nowDoc, nowMs, maxAgeMs = LEAD_FRESH_MS) {
  if (!nowDoc?.item?.id || !Number.isFinite(Number(nowMs))) return false;
  const seen = leadSeenAt(nowDoc);
  if (!Number.isFinite(seen)) return false;
  const age = Number(nowMs) - seen;
  return age <= maxAgeMs && age >= -5_000;
}

function idsOf(piece) {
  const ids = new Set();
  for (const value of [piece?.id, piece?.stockId]) if (value) ids.add(String(value));
  return ids;
}

export function slotIds(slot) {
  return new Set([...idsOf(slot?.landscape), ...idsOf(slot?.portrait)]);
}

/**
 * Turno de la playlist del Galleon que corresponde a la pieza en antena del líder.
 * Primero por id/stockId (portrait o landscape), si no por título de familia (1985 vertical ↔ adaptación 16:9).
 */
export function slotForLeadItem(slots, item) {
  if (!item || !Array.isArray(slots) || !slots.length) return null;
  const id = String(item.id || item.stockId || '');
  if (id) {
    const index = slots.findIndex(slot => slotIds(slot).has(id));
    if (index >= 0) return { index, slot: slots[index], total: slots.length, match: 'id' };
  }
  const title = familyKey(item);
  if (!title) return null;
  const index = slots.findIndex(slot => [slot?.landscape, slot?.portrait, { title: slot?.title }].some(piece => familyKey(piece) === title));
  return index >= 0 ? { index, slot: slots[index], total: slots.length, match: 'title' } : null;
}

/** Pista que pinta el Galleon: la landscape si hay, si no la única disponible. */
export function leadTrack(slot) {
  return trackOf(slot?.landscape) || trackOf(slot?.portrait) || null;
}

/**
 * Segundo de reproducción del líder en este instante: seconds + (now − at) si no está en pausa.
 * pausedOverride permite respetar una pausa local.
 */
export function leadPositionSeconds(playback, nowMs, pausedOverride) {
  const seconds = Number(playback?.seconds);
  if (!Number.isFinite(seconds)) return null;
  const paused = pausedOverride ?? playback?.paused;
  const at = Number(playback?.at);
  if (paused || !Number.isFinite(at) || !Number.isFinite(Number(nowMs))) return Math.max(0, seconds);
  return Math.max(0, seconds + Math.max(0, (Number(nowMs) - at) / 1000));
}

export function shouldSeek(currentSeconds, targetSeconds, tolerance = LEAD_SEEK_TOLERANCE_S) {
  if (!Number.isFinite(targetSeconds)) return false;
  if (!Number.isFinite(currentSeconds)) return true;
  return Math.abs(currentSeconds - targetSeconds) > tolerance;
}
