import test from 'node:test';
import assert from 'node:assert/strict';
import {plateLettersToYear, plateYearFromText, ageBucket, pixelColor, dominantColor, speedOf, attitudeFromSpeed, bikeTypeFromSpeed, ageBand, matches, describe} from './depredador-atributos.mjs';

test('la serie de la matrícula da un año aproximado y nunca devuelve el texto', () => {
  assert.equal(plateLettersToYear('BBB'), 2000);
  assert.equal(plateLettersToYear('BDS'), 2001);
  assert.equal(plateLettersToYear('JBY'), 2014);
  assert.equal(plateLettersToYear('JBZ'), 2015);
  assert.equal(plateLettersToYear('LKB'), 2020);
  assert.equal(plateLettersToYear('NKF'), 2026);
  assert.equal(plateLettersToYear('ZZZ'), null);
  assert.equal(plateLettersToYear('AEI'), null);
  assert.equal(plateYearFromText(' 1234-KBM \n'), 2017);
  assert.equal(plateYearFromText('ruido'), null);
  assert.equal(typeof plateYearFromText('1234 KBM'), 'number');
  assert.equal(ageBucket(2024, 2026), 'nuevo');
  assert.equal(ageBucket(2018, 2026), 'medio');
  assert.equal(ageBucket(2010, 2026), 'antiguo');
});

test('color dominante: el tono gana a cristales y asfalto grises', () => {
  assert.equal(pixelColor(200, 20, 20), 'rojo');
  assert.equal(pixelColor(20, 40, 200), 'azul');
  assert.equal(pixelColor(240, 240, 240), 'blanco');
  assert.equal(pixelColor(10, 10, 10), 'negro');
  const px = [];
  for (let i = 0; i < 60; i++) px.push(120, 120, 120, 255);
  for (let i = 0; i < 40; i++) px.push(30, 60, 210, 255);
  assert.equal(dominantColor(new Uint8ClampedArray(px)), 'azul');
});

test('velocidad, actitud y tipo de bici son heurísticas por movimiento', () => {
  const walk = (v) => [0, 250, 500, 750, 1000].map(t => ({t, cx: 0.2 + v * 0.2 * 9 / 16 * t / 1000, cy: 0.5, w: 0.05, h: 0.2}));
  assert.ok(Math.abs(speedOf(walk(1.5)) - 1.5) < 0.01);
  assert.equal(attitudeFromSpeed(speedOf(walk(1.5))), 'prisa');
  assert.equal(attitudeFromSpeed(speedOf(walk(0.1))), 'distraido');
  assert.equal(attitudeFromSpeed(speedOf(walk(0.6))), 'normal');
  assert.equal(speedOf([{t: 0, cx: 0, cy: 0, w: 1, h: 1}]), null);
  assert.equal(bikeTypeFromSpeed(4), 'electrica');
  assert.equal(bikeTypeFromSpeed(1), 'clasica');
  assert.equal(ageBand(22), 'joven'); assert.equal(ageBand(45), 'adulto'); assert.equal(ageBand(70), 'senior');
});

test('los filtros exigen el atributo; sin dato no casa salvo «cualquiera»', () => {
  assert.equal(matches('person', {}, {sexo: 'any'}), true);
  assert.equal(matches('person', {sexo: 'mujer', edad: 'adulto'}, {sexo: 'mujer', edad: 'adulto'}), true);
  assert.equal(matches('person', {sexo: 'mujer'}, {sexo: 'mujer', edad: 'adulto'}), false);
  assert.equal(matches('car', {color: 'rojo', year: 2024}, {color: 'rojo', antiguedad: 'nuevo'}), true);
  assert.equal(matches('car', {color: 'rojo'}, {antiguedad: 'nuevo'}), false);
  assert.equal(matches('bicycle', {tipo: 'clasica'}, {tipo: 'electrica'}), false);
  assert.match(describe('car', {color: 'azul', year: 2017}), /^≈ azul · matr\. 2017 · modelo sin dato$/);
  assert.match(describe('person', {face: 'none', actitud: 'prisa'}), /sin dato.*con prisa/);
});

test('la placa se localiza como franja clara alargada dentro del recorte', async () => {
  const {findPlateRegion} = await import('./depredador-atributos.mjs');
  const W = 120, H = 40, data = new Uint8ClampedArray(W * H * 4);
  for (let p = 0; p < W * H; p++) { data[p * 4] = 30; data[p * 4 + 1] = 70; data[p * 4 + 2] = 170; data[p * 4 + 3] = 255; }
  for (let y = 20; y < 30; y++) for (let x = 40; x < 90; x++) { const i = (y * W + x) * 4; const ink = (x % 7 < 2) && y > 22 && y < 28; data[i] = data[i + 1] = data[i + 2] = ink ? 20 : 240; }
  const r = findPlateRegion({data, width: W, height: H});
  assert.ok(r && Math.abs(r.x - 40) <= 2 && Math.abs(r.y - 20) <= 2 && Math.abs(r.w - 50) <= 3, JSON.stringify(r));
  assert.equal(findPlateRegion({data: new Uint8ClampedArray(W * H * 4), width: W, height: H}), null);
});
