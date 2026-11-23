// Apple Watch Ultra como player de admira.tv: contrato con el gemelo 3D y alta en /players.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const player = read('./assets/apple-watch-player.mjs');
const page = read('./apple-watch.html');
const players = read('./players.html');

test('el player emite en autónomo desde la playlist del reloj (vertical en la esfera) y cede al playout', () => {
  assert.match(player, /from '\.\/galleon-schedule\.mjs'/);
  assert.match(player, /\/api\/playlist\?screen=' \+ effectiveScreen\(\)/, 'en pared, la playlist compartida');
  assert.match(player, /slotAt\(playlist\.slots, serverNow\(\) \+ jump\.ms\)/);
  assert.match(player, /if \(\(plan\.variants \|\| plan\.item\) && !\(isMirrorGroup\(\) && plan\.screen && plan\.screen !== effectiveScreen\(\)\)\)/);
  assert.match(player, /plan\.variants\?\.portrait \|\| plan\.variants\?\.landscape \|\| plan\.item/);
  assert.match(player, /trackOf\(pickFor\(at\.slot\)\)/, "la vertical en la esfera; en pared extendida, la horizontal");
  assert.match(player, /title: piece\?\.title \|\| at\.slot\.title/, 'el rótulo es el de la pieza vertical en antena');
  assert.match(player, /adoptClock\(Number\(next\.serverNow\), Date\.now\(\) - start\)/, 'reloj de servidor a lo NTP: manda la muestra de menor latencia');
  assert.match(page, /<canvas id="watch-face" width="410" height="502"/);
});

test('el gemelo se suscribe por postMessage, recibe fotogramas 410×502 y manda toggle/next/prev; no hay latido aquí', () => {
  assert.match(player, /'https:\/\/www\.ainimation\.studio'/);
  assert.match(player, /admira:watch:subscribe/);
  assert.match(player, /admira:watch:control/);
  assert.match(player, /type: 'admira:watch:frame', frame, playing, paused: pausedAt !== null, onAir/);
  assert.match(player, /if \(transport\(event\.data\.action\)\) void sendCommand\(event\.data\.action\)/);
  assert.doesNotMatch(player, /signage\/now/, 'late el reloj físico, no la página');
});

test('la orden sólo viaja al reloj físico si está en línea, y la telemetría se sigue sin orden pendiente', () => {
  assert.match(player, /if \(DEVICE_MODE \|\| !physicalOnline\(physical\)\) return;/);
  assert.match(player, /mirrorDecision\(\{ local: \{ source: onAir\.source, index: onAir\.index, total: onAir\.total, ids: playlist\.ids, paused: pausedAt !== null \}, physical, pending \}\)/);
  assert.match(player, /const STATE_API = '\/api\/device-state\?screen=' \+ SCREEN/);
});

test('el mismo player sirve al iPhone Pro Max: la pantalla la dice el lienzo y el tamaño DEVICES', () => {
  const iphone = read('./iphone.html');
  assert.match(iphone, /<canvas id="watch-face" data-screen="iphone-pro-max" width="440" height="956"/);
  assert.match(iphone, /\/assets\/apple-watch-player\.mjs/);
  assert.match(player, /const wanted = face\?\.dataset\.screen \|\| params\.get\('screen'\) \|\| ''/);
  assert.match(player, /let SIZE = deviceScreen\(SCREEN\)/);
  assert.match(player, /screen: SCREEN, width: SIZE\.width, height: SIZE\.height/, 'el fotograma dice de qué pantalla es');
  assert.match(player, /JSON\.stringify\(\{ screen: SCREEN, action \}\)/);
  assert.match(players, /\{screen:'iphone-pro-max',name:'iPhone Pro Max'\}/);
});

test('/players da de alta el Apple Watch Ultra aunque el reloj no esté emitiendo', () => {
  assert.match(players, /\{screen:'apple-watch-ultra',name:'Apple Watch Ultra'\}/);
  assert.match(players, /'apple-watch-ultra':'Apple Watch Ultra'/);
});

test('pared: el player consulta /api/wall, cambia de playlist al entrar en sync y recorta su trozo en extendido', () => {
  assert.match(player, /const wall = \{ group: wallOf\(SCREEN\), mode: defaultWallMode\(wallOf\(SCREEN\)\) \}/);
  assert.match(player, /composeMirrorSlots\(items, leadOrientation\(\)\)/);
  assert.match(player, /fetch\(API \+ '\/api\/wall\?screen=' \+ SCREEN/);
  assert.match(player, /wall\.group = next\.group/);
  assert.match(player, /admira:watch:wall/, 'la escena manda el modo por postMessage y el player lo escribe en /api/wall');
  assert.match(player, /sliceFor\(WALLS\[wall\.group\], SCREEN, sourceW, sourceH\)/);
  assert.match(read('./assets/apple-watch-layout.mjs'), /slice\.x \* sourceWidth, slice\.y \* sourceHeight, slice\.w \* sourceWidth, slice\.h \* sourceHeight, 0, 0, width, height/);
});
