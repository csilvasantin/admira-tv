import assert from 'node:assert/strict';
import test from 'node:test';
import { composeMirrorSlots } from './assets/galleon-schedule.mjs';
import {
  LEAD_FRESH_MS, LEAD_SEEK_TOLERANCE_S,
  followingLead, leadIsFresh, leadSeenAt, slotForLeadItem, slotIds, leadTrack,
  leadPositionSeconds, shouldSeek,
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
