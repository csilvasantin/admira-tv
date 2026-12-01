import test from 'node:test';
import assert from 'node:assert/strict';
import { tagsDePieza, ventiladorDe, clasificar, planificar, construir } from './rutas-tags.mjs';
import { normalizarEscena } from './escena.mjs';

let n = 0;
const pieza = (tags, extra = {}) => ({ id: `179${++n}-abc`, type: 'video', url: 'https://stock.admira.store/a.mp4',
  createdAt: new Date(Date.UTC(2026, 11, 1, 10, n)).toISOString(), tags, ...extra });

test('sintaxis de ventilador: pegado, con guion, con espacio y con el número suelto', () => {
  for (const tags of [['AdmiraNeXT05', 'ventilador3'], ['#AdmiraNeXT05 #Ventilador-3'], ['admiranext05', 'ventilador_3'],
    ['admiranext05', 'ventilador', '3'], ['#AdmiraNeXT05 #ventilador 3']]) {
    assert.equal(ventiladorDe(tagsDePieza({ tags })), 3, JSON.stringify(tags));
  }
  assert.equal(ventiladorDe(tagsDePieza({ tags: ['x'], comment: 'Para #AdmiraNeXT05 #ventilador 5' })), 5);
  assert.equal(ventiladorDe(tagsDePieza({ tags: ['admiranext05', 'ventilador', '90'] })), 0, 'un año o un 90 no es un ventilador');
  assert.equal(ventiladorDe(tagsDePieza({ tags: ['ventilador2', 'ventilador4'] })), -1, 'dos ventiladores = ambiguo');
  assert.equal(ventiladorDe(tagsDePieza({ tags: ['ventilador9'] })), 0);
});

test('clasificar: directo solo visual, superdirecto exige #AdmiraNeXT05', () => {
  const audio = pieza(['AdmiraMediaPlayer', 'winamp'], { type: 'audio' });
  const vid = pieza(['#AdmiraMediaPlayer']);
  const sinMaquina = pieza(['ventilador2']);
  const sup = pieza(['AdmiraNeXT05', 'ventilador2'], { type: 'image' });
  const c = clasificar([audio, vid, sinMaquina, sup]);
  assert.deepEqual(c.directo, [vid.id]);
  assert.deepEqual(c.superdirecto.map(s => [s.id, s.fan]), [[sup.id, 2]]);
});

test('encender no dispara lo que ya estaba etiquetado y sin directo no cambia la escena', () => {
  const vieja = pieza(['AdmiraNeXT05', 'ventilador4']);
  const r = planificar(null, { modo: 'secuencia', piezas: ['1788881198640-0u7en4'] }, [vieja]);
  assert.equal(r.escena, null);
  assert.equal(r.estado.vistos[vieja.id], 4);
});

test('superdirecto fija la pieza en su ventilador y conserva lo demás; otra la sustituye', () => {
  const antes = { modo: 'secuencia', piezas: ['1788881198640-0u7en4'], audio: { ventilador: 1, salida: '', volumen: 0 } };
  let { estado } = planificar(null, antes, []);
  const a = pieza(['AdmiraNeXT05', 'ventilador3']);
  let r = planificar(estado, antes, [a]);
  assert.equal(r.escena.modo, 'independiente');
  assert.deepEqual(r.escena.ids['3'], [a.id]);
  assert.deepEqual(r.escena.ids['1'], ['1788881198640-0u7en4']);
  assert.deepEqual(r.escena.audio, antes.audio);
  assert.doesNotThrow(() => normalizarEscena(r.escena, 7), 'la nube acepta la escena');
  // Mismo índice otra vez: nada nuevo.
  const r2 = planificar(r.estado, r.escena, [a]);
  assert.equal(r2.escena, null);
  // Llega otra para el 3: la sustituye. La anterior sigue en el Stock pero ya no manda.
  const b = pieza(['admiranext05', 'ventilador', '3']);
  const r3 = planificar(r2.estado, r.escena, [a, b]);
  assert.deepEqual(r3.escena.ids['3'], [b.id]);
  assert.match(r3.estado.ultimo.motivo, /superdirecto 3:/);
});

test('directo reparte la lista girada por ventilador y respeta las fijas', () => {
  const d1 = pieza(['AdmiraMediaPlayer']), d2 = pieza(['AdmiraMediaPlayer']);
  let { estado } = planificar(null, { modo: 'secuencia', piezas: [] }, []);
  const s = pieza(['AdmiraNeXT05', 'ventilador7']);
  const r = planificar(estado, { modo: 'secuencia', piezas: [] }, [d1, d2, s]);
  assert.deepEqual(r.escena.ids['1'], [d2.id, d1.id]);
  assert.deepEqual(r.escena.ids['2'], [d1.id, d2.id]);
  assert.deepEqual(r.escena.ids['7'], [s.id]);
});

test('una fija retirada del Stock suelta su ventilador', () => {
  const a = pieza(['AdmiraNeXT05', 'ventilador1']);
  let { estado } = planificar(null, { modo: 'secuencia', piezas: ['p-1'] }, []);
  const r = planificar(estado, { modo: 'secuencia', piezas: ['p-1'] }, [a]);
  const r2 = planificar(r.estado, r.escena, []);
  assert.deepEqual(r2.escena.ids['1'], ['p-1'], 'vuelve lo que tenía antes, no la pieza retirada');
  assert.equal(r2.estado.fijos['1'], undefined);
});

test('construir no inventa ids', () => {
  assert.deepEqual(construir({ modo: 'identificar' }, [], {}, 7), { modo: 'independiente', ids: {} });
});

test('un cambio a mano en el gemelo pasa a ser la base', () => {
  const a = pieza(['AdmiraNeXT05', 'ventilador2']);
  let { estado } = planificar(null, { modo: 'secuencia', piezas: ['p-1'] }, []);
  const r = planificar(estado, { modo: 'secuencia', piezas: ['p-1'] }, [a]);
  const mano = { modo: 'secuencia', piezas: ['p-9'] };
  const b = pieza(['AdmiraNeXT05', 'ventilador5']);
  const r2 = planificar(r.estado, mano, [a, b]);
  assert.deepEqual(r2.escena.ids['1'], ['p-9']);
  assert.deepEqual(r2.escena.ids['2'], [a.id]);
  assert.deepEqual(r2.escena.ids['5'], [b.id]);
});
