import assert from 'node:assert/strict';
import test from 'node:test';
import { composeMirrorSlots } from './assets/galleon-schedule.mjs';
import {
  LEAD_FRESH_MS, LEAD_SEEK_TOLERANCE_S,
  followingLead, leadIsFresh, leadSeenAt, slotForLeadItem, slotIds, leadTrack,
  leadPositionSeconds, shouldSeek, leadFromDeviceState, mergeLeadDocs,
} from './assets/galleon-lead.mjs';

const landscape1985 = { id: '1794501557972-tiftm4', stockId: '1794501557972-tiftm4', title: 'Así Sonaba 1985… Cuando los 80s No Tenían Competencia · Adaptación · 16:9 · Admira', seconds: 183, asset: 'https://stock.admira.store/stock/1794501557972-tiftm4/asset.mp4', assetType: 'video', tags: ['horizontal', 'landscape', 'par-1794420054070-qsvrm2'] };
const portrait1985 = { id: '1794420054070-qsvrm2', stockId: '1794420054070-qsvrm2', title: 'Así Sonaba 1985… Cuando los 80s No Tenían Competencia', seconds: 183, asset: 'https://stock.admira.store/stock/1794420054070-qsvrm2/asset.mp4', assetType: 'video', tags: ['vertical', 'portrait', 'par-1794420054070-qsvrm2'] };
const y1992 = { id: '1795372429348-2m7iq7', stockId: '1795372429348-2m7iq7', title: 'Top 10 de 1992 en 1 Minuto Vol.2', seconds: 45, asset: 'https://stock.admira.store/stock/1795372429348-2m7iq7/asset.mp4', assetType: 'video', tags: ['vertical', 'portrait'] };
const slots = composeMirrorSlots([landscape1985, portrait1985, y1992], 'portrait');

test('sólo se sigue al líder en modo sync cuando la pantalla efectiva no es la propia', () => {
  assert.equal(followingLead('sync', 'iphone-pro-max', 'corsair-galleon-100'), true);
  assert.equal(followingLead('sync', 'corsair-galleon-100', 'corsair-galleon-100'), false);
  assert.equal(followingLead('own', 'iphone-pro-max', 'corsair-galleon-100'), false);
  assert.equal(followingLead('extended', 'iphone-pro-max', 'corsair-galleon-100'), false);
  assert.equal(followingLead('sync', '', 'corsair-galleon-100'), false);
});

test('el líder está vivo si trae item.id y el latido no cumple 20 s', () => {
  const now = 1_800_000_000_000;
  const fresh = { item: { id: portrait1985.id, playback: { at: now - 4_000, seconds: 7.5, paused: false } }, lastSeen: now - 4_000 };
  assert.equal(leadSeenAt(fresh), now - 4_000);
  assert.equal(leadIsFresh(fresh, now), true);
  assert.equal(leadIsFresh(fresh, now, 3_000), false);
  assert.equal(leadIsFresh({ item: { id: 'x' }, lastSeen: now - (LEAD_FRESH_MS + 1) }, now), false);
  assert.equal(leadIsFresh({ item: { title: 'sin id' }, lastSeen: now }, now), false);
  assert.equal(leadIsFresh(null, now), false);
  assert.equal(leadIsFresh({ item: { id: 'x' } }, now), false);
  // lastSeen vale si no hay playback.at
  assert.equal(leadIsFresh({ item: { id: 'x' }, lastSeen: now - 1_000 }, now), true);
});

test('el turno del líder se encuentra por id de portrait, landscape o stockId, y si no por familia', () => {
  assert.deepEqual(slotIds(slots[0]), new Set([landscape1985.id, portrait1985.id]));
  const byPortrait = slotForLeadItem(slots, { id: portrait1985.id, title: portrait1985.title });
  assert.equal(byPortrait.index, 0);
  assert.equal(byPortrait.match, 'id');
  assert.equal(leadTrack(byPortrait.slot).id, landscape1985.id);
  const byLandscape = slotForLeadItem(slots, { id: landscape1985.id });
  assert.equal(byLandscape.index, 0);
  const byStock = slotForLeadItem(slots, { stockId: y1992.stockId, id: y1992.id });
  assert.equal(byStock.index, 1);
  assert.equal(leadTrack(byStock.slot).id, y1992.id);
  // Título de familia: el iPhone anuncia el vertical, el slot tiene la adaptación 16:9 con sufijo de formato.
  const byTitle = slotForLeadItem(slots, { id: 'id-desconocido', title: 'Así Sonaba 1985… Cuando los 80s No Tenían Competencia' });
  assert.equal(byTitle.index, 0);
  assert.equal(byTitle.match, 'title');
  assert.equal(slotForLeadItem(slots, { id: 'no-esta', title: 'ROCKY music compilation for training' }), null);
  assert.equal(slotForLeadItem([], { id: portrait1985.id }), null);
  assert.equal(slotForLeadItem(slots, null), null);
});

test('la posición del líder suma el tiempo transcurrido si no está en pausa, y shouldSeek usa 1,5 s de margen', () => {
  const at = 1_800_000_000_000;
  assert.equal(leadPositionSeconds({ seconds: 7.5, at, paused: false }, at + 2_500), 10);
  assert.equal(leadPositionSeconds({ seconds: 7.5, at, paused: true }, at + 2_500), 7.5);
  assert.equal(leadPositionSeconds({ seconds: 7.5, at, paused: false }, at + 2_500, true), 7.5);
  assert.equal(leadPositionSeconds({ seconds: 3 }, at), 3);
  assert.equal(leadPositionSeconds({}, at), null);
  assert.equal(shouldSeek(10, 10.4), false);
  assert.equal(shouldSeek(10, 10 + LEAD_SEEK_TOLERANCE_S + 0.01), true);
  assert.equal(shouldSeek(undefined, 4), true);
  assert.equal(shouldSeek(4, undefined), false);
});

test('si el líder se queda mudo más de 20 s el seguimiento no aplica (cae al reloj de servidor)', () => {
  const now = 1_800_000_000_000;
  const stale = { item: { id: y1992.id, playback: { at: now - 25_000, seconds: 12, paused: false } }, lastSeen: now - 25_000 };
  assert.equal(leadIsFresh(stale, now), false);
  // Con el líder fresco sí habría slot; el player sólo lo usa si leadIsFresh es verdadero.
  assert.equal(slotForLeadItem(slots, stale.item).index, 1);
});

test('si /signage/now se queda atrás, se sigue el device-state fresco del iPhone', () => {
  const now = 1_800_000_100_000;
  const staleNow = { item: { id: '1992', title: '1992', playback: { at: now - 60_000, seconds: 3.8, paused: false } }, lastSeen: now - 60_000 };
  const state = { state: { received: now - 800, at: now - 820, id: '1993', title: '1993', index: 2, total: 5, paused: false } };
  assert.equal(leadIsFresh(staleNow, now), false);
  assert.equal(leadFromDeviceState(state).item.id, '1993');
  assert.equal(leadIsFresh(leadFromDeviceState(state), now), true);
  const merged = mergeLeadDocs(staleNow, state, now);
  assert.equal(merged.item.id, '1993');
  assert.equal(merged.source, 'device-state');
});

test('si now y device-state coinciden en la pieza, se conservan los seconds del now', () => {
  const now = 1_800_000_100_000;
  const freshNow = { item: { id: '1992', title: '1992', playback: { at: now - 3_000, seconds: 8, paused: false } }, lastSeen: now - 3_000 };
  const state = { state: { received: now - 400, at: now - 420, id: '1992', title: '1992', index: 1, total: 5, paused: false } };
  const merged = mergeLeadDocs(freshNow, state, now);
  assert.equal(merged.item.id, '1992');
  assert.equal(merged.item.playback.seconds, 8);
  assert.equal(merged.source, 'now+state');
  assert.equal(leadPositionSeconds(merged.item.playback, now), 11);
  assert.equal(mergeLeadDocs(freshNow, { state: {} }, now).source, 'now');
  assert.equal(mergeLeadDocs({ item: {} }, {}, now), null);
});

test('aunque /signage/now lleve más de 20 s, si es la misma pieza se extrapolan sus seconds', () => {
  const now = 1_800_000_100_000;
  const staleNow = { item: { id: '1993', title: '1993', playback: { at: now - 60_000, seconds: 3.8, paused: false } }, lastSeen: now - 60_000 };
  const state = { state: { received: now - 500, at: now - 520, id: '1993', title: '1993', index: 2, total: 5, paused: false } };
  assert.equal(leadIsFresh(staleNow, now), false);
  const merged = mergeLeadDocs(staleNow, state, now);
  assert.equal(merged.source, 'now+state');
  assert.equal(merged.item.id, '1993');
  assert.equal(merged.item.playback.seconds, 3.8);
  assert.ok(leadIsFresh(merged, now));
  assert.ok(Math.abs(leadPositionSeconds(merged.item.playback, now) - 63.8) < 0.01);
});
