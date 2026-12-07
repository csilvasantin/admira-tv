// Conteo EN VIVO · Santa Rosa 19: el histórico Xtore reenvía a PortAventura NeXT solo pasos nuevos de persona/coche.
import assert from 'node:assert/strict';
import {panBridge} from './history.js';
const env = {PAN_CONTEO_URL:'https://www.portaventuranext.com/api/conteo-vivo/ingest', PAN_CONTEO_TOKEN:'t'};
const ev = (kind, source = 'detector') => ({id:crypto.randomUUID(), kind, at:Date.now(), source});
const events = [ev('person'), ev('car'), ev('bicycle'), ev('person', 'manual'), ev('person')];
const results = [1, 1, 1, 1, 0].map(changes => ({meta:{changes}}));
const b = panBridge(env, events, results);
assert.ok(b);
const sent = JSON.parse(b.init.body).events;
assert.deepEqual(sent.map(e => e.kind), ['person', 'car'], 'solo nuevos, del detector, persona/coche');
assert.deepEqual(Object.keys(sent[0]).sort(), ['at', 'id', 'kind', 'source']);
assert.equal(b.init.headers.Authorization, 'Bearer t');
assert.equal(panBridge({}, events, results), null, 'sin secretos no reenvía');
assert.equal(panBridge({...env, PAN_CONTEO_URL:'https://evil.example/api/conteo-vivo/ingest'}, events, results), null, 'solo el host de la demo');
assert.equal(panBridge({...env, PAN_CONTEO_URL:'http://www.portaventuranext.com/api/conteo-vivo/ingest'}, events, results), null, 'solo https');
assert.equal(panBridge(env, [ev('car')], [{meta:{changes:0}}]), null, 'reintento duplicado: nada');
console.log('PASS: puente Xtore → PortAventura NeXT (solo pasos nuevos de persona/coche, host fijo, sin secretos no hace nada).');
