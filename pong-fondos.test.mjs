import test from 'node:test';
import assert from 'node:assert/strict';
import pong from './assets/pong-fondos.js';

test('determinismo: dos motores independientes en el mismo ms dan exactamente la misma posición', () => {
  const e1 = pong.createEngine();
  const e2 = pong.createEngine();
  const base = 1798624800000;
  for (const dt of [0, 37, 512, 2345, 19876, 85432]) {
    const s1 = e1.stateAt(base + dt);
    const s2 = e2.stateAt(base + dt);
    assert.deepEqual(s1, s2);
  }
});

test('la pelota cruza la costura central entre Fondo Norte y Fondo Sur y hay goles', () => {
  const e = pong.createEngine();
  const base = 1798624800000;
  let sawNorte = false, sawSur = false, crossings = 0, lastSide = null;
  for (let ms = 0; ms < 45000; ms += 50) {
    const s = e.stateAt(base + ms);
    const cur = s.bx + 11 < pong.HALF_W ? 'norte' : 'sur';
    if (cur === 'norte') sawNorte = true;
    else sawSur = true;
    if (lastSide && lastSide !== cur) crossings++;
    lastSide = cur;
  }
  const end = e.stateAt(base + 120000);
  assert.ok(sawNorte && sawSur, 'la pelota debe pasar por las dos pantallas');
  assert.ok(crossings >= 8, 'debe cruzar la costura repetidas veces (' + crossings + ')');
  assert.ok(end.scoreNorte + end.scoreSur >= 1, 'debe marcarse al menos un gol en 2 minutos');
});

test('comandos fondonorte, fondosur, sincro-fondos y fondos-off', () => {
  assert.deepEqual(pong.parseCommand('fondonorte', 'admiranext01-b'), { action: 'start', side: 'norte' });
  assert.deepEqual(pong.parseCommand('fondosur', 'admiranext05-b'), { action: 'start', side: 'sur' });
  assert.deepEqual(pong.parseCommand('sincro-fondos', 'admiranext01-b'), { action: 'start', side: 'norte' });
  assert.deepEqual(pong.parseCommand('sincro-fondos', 'admiranext05-b'), { action: 'start', side: 'sur' });
  assert.deepEqual(pong.parseCommand('fondos-off', 'admiranext01-b'), { action: 'stop' });
  assert.deepEqual(pong.parseCommand('pong-off', 'admiranext05-b'), { action: 'stop' });
  assert.equal(pong.parseCommand('tag-Fnac', 'admiranext05-b'), null);
});

test('etiquetas ES y EN completas y espejo de gemelos', () => {
  assert.equal(pong.TEXTS.es.norte, 'FONDO NORTE');
  assert.equal(pong.TEXTS.en.norte, 'NORTH END');
  assert.equal(pong.TEXTS.es.sur, 'FONDO SUR');
  assert.equal(pong.TEXTS.en.sur, 'SOUTH END');
  assert.equal(pong.detectLang('?lang=en'), 'en');
  assert.equal(pong.detectLang('?lang=es'), 'es');
  assert.equal(pong.mirrorSourceFor('virtual-admiranext01-vertical'), 'admiranext01-b');
  assert.equal(pong.mirrorSourceFor('virtual-admiranext05-vertical'), 'admiranext05-b');
});
