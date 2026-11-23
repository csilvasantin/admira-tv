// Corsair Galleon 100 SD como player (encargo #7569, Neo, 13-nov-2026): alta en /players y mando, señal al adaptador USB.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const player = read('./assets/galleon-player.mjs');
const players = read('./players.html');
const mando = read('./mando.html');
const usb = read('./tools/galleon-player/galleon-usb.cjs');
const launcher = read('./tools/galleon-player/macos-galleon.command');
const platformJs = read('./tools/galleon-player/galleon-platform.cjs');
const windows = read('./tools/galleon-player/admiranext-galleon.ps1');

test('el player emite en autónomo desde su playlist propia y cede al playout (Custom · Dual H·V / extendido)', () => {
  assert.match(player, /from '\.\/galleon-schedule\.mjs'/);
  assert.match(player, /\/api\/playlist\?screen=' \+ effectiveScreen\(\)/);
  assert.match(player, /defaultWallMode\(wallOf\(SCREEN\)\)/);
  assert.match(player, /composeMirrorSlots\(items, leadOrientation\(\)\)/);
  assert.match(player, /\/api\/playout\?screen=' \+ \(isMirrorGroup\(\) \? effectiveScreen\(\) : SCREEN\)/);
  assert.match(player, /jump = \{ ms: mirroring \? 0/);
  assert.match(player, /from '\.\/galleon-lead\.mjs'/);
  assert.match(player, /NOW_API \+ '\?screen=' \+ screen/);
  assert.match(player, /followingLead\(wall\.mode, effectiveScreen\(\), SCREEN\) && leadIsFresh\(leadNow, serverNow\(\)\)/);
  assert.match(player, /slotForLeadItem\(playlist\.slots, leadNow\.item\)/);
  assert.match(player, /leadPositionSeconds\(playback, serverNow\(\), playback\.paused\)/);
  assert.match(player, /shouldSeek\(media\.currentTime, target\)/);
  assert.match(player, /void refreshLead\(\)/);
  assert.match(player, /leadOverrideUntil = serverNow\(\) \+ LEAD_OVERRIDE_MS/);
  assert.match(player, /mergeLeadDocs\(nowDoc, stateDoc, serverNow\(\)\)/);
  assert.match(player, /\/api\/device-state\?screen=' \+ screen/);



  assert.match(player, /\/api\/wall\?screen=' \+ SCREEN/);
  assert.match(player, /from '\.\/wall\.mjs'/);
  assert.match(player, /slotAt\(playlist\.slots, serverNow\(\) \+ jump\.ms\)/);
  assert.match(player, /if \(\(plan\.variants \|\| plan\.item\) && !\(isMirrorGroup\(\) && plan\.screen && plan\.screen !== effectiveScreen\(\)\)\)/);
  assert.match(player, /plan\.power === 'off'/);
  assert.match(player, /clockOffset = Number\(next\.serverNow\)/);
});

test('el gemelo puede volver a la señal real y el adaptador USB lee los fotogramas y late sólo con ?native=1', () => {
  assert.match(player, /admira:galleon:live/);
  assert.match(player, /window\.admiraGalleonFrames = sinceKeys =>/);
  assert.match(player, /window\.admiraGalleonOutput/);
  const native = player.indexOf('if (NATIVE) {');
  assert.ok(native > 0);
  assert.ok(player.indexOf('fetch(NOW_API,options)') > native, 'el latido vive dentro del bloque nativo');
  assert.ok(player.indexOf('window.admiraGalleonFrames = ') > native, 'el gancho de fotogramas sólo existe en modo nativo');
  assert.match(player, /standby: !\(playing && output\.connected\)/);
  // 23-nov-2026: el equipo lo manda el adaptador (ya no 'MacStudio' fijo) y sin teclado enchufado aquí no se late.
  assert.match(player, /locName: 'Corsair Galleon 100 SD', machine: machineOf\(output\)/);
  assert.doesNotMatch(player, /machine: 'MacStudio'/);
  assert.match(player, /if \(output\.present === false\) return;/);
  assert.ok(player.indexOf('if (output.present === false) return;') < player.indexOf('const options = { method: \'POST\''), 'el corte va antes de construir el latido');
  assert.match(player, /const producer = 'galleon-usb-' \+ SCREEN;/);
  assert.doesNotMatch(player, /adtv_galleon_producer/);
});

test('/players y el mando dan de alta el Galleon aunque el adaptador USB no esté emitiendo', () => {
  assert.match(players, /'corsair-galleon-100':'Corsair Galleon 100 SD'/);
  assert.match(players, /const DECLARED=\[\{screen:'corsair-galleon-100',name:'Corsair Galleon 100 SD'\},\{screen:'hotel-creel',name:'Hotel Creel · LED \(PortAventura\)'\},\{screen:'apple-watch-ultra',name:'Apple Watch Ultra'\},\{screen:'iphone-pro-max',name:'iPhone Pro Max'\},\{screen:'samsung-fold',name:'Samsung Galaxy Fold'\}\]/);
  assert.match(players, /for\(const d of DECLARED\)/);
  assert.match(players, /<section id="galleon" class="panel"><div class="ph"><h2>Corsair Galleon 100 SD<\/h2>/);
  assert.match(players, /data-galleon="\/mando\.html\?screen=corsair-galleon-100"/);
  assert.match(players, /data-galleon="https:\/\/www\.admira\.store\/objeto\/galleon-100\/"/);
  assert.match(players, /function renderGalleon\(\)/);
  assert.match(players, /renderInk\(\);renderGalleon\(\);\}\);/);
  assert.match(mando, /add\('corsair-galleon-100','Corsair Galleon 100 SD','corsair'\);/);
  assert.match(mando, /add\('hotel-creel','Hotel Creel · LED \(PortAventura\)','portaventura'\);/); // la pantalla LED del Hotel Creel también está en el mando
});

test('el adaptador USB cede el teclado, no roba el foco y sólo relaja la seguridad web en pruebas locales', () => {
  execFileSync(process.execPath, ['--check', new URL('./tools/galleon-player/galleon-usb.cjs', import.meta.url).pathname]);
  assert.match(platformJs, /model === 'galleon-k100'/);
  assert.match(usb, /headless: true/);
  assert.match(platformJs, /Elgato Stream Deck/);
  assert.match(platformJs, /streamdeck\.exe/);
  assert.match(platformJs, /icue\.exe/);
  assert.match(usb, /windowsHide: true/);
  assert.match(platformJs, /AdmiraCorsair\/fullscreen\/ready\.json/);
  assert.match(usb, /createExitGesture\(\(\) => void returnToElgato\(\), \{ onTap: index => void jumpTo\(index\) \}\)/);
  assert.match(usb, /ADMIRA_GALLEON_INSECURE === '1' && \/\^http:\\\/\\\/\(127\\\.0\\\.0\\\.1\|localhost\)/);
  assert.match(usb, /last-lcd\.png/);
  assert.match(usb, /last-keys\.png/);
  assert.match(launcher, /tv\.admira\.galleon\.player/);
  assert.match(launcher, /SuccessfulExit<\/key><false\/>/);
  assert.match(launcher, /captura\)/);
});

test('el player suena por el Mac Studio (sólo la pista horizontal) y la rueda izquierda del Galleon es el volumen', () => {
  assert.doesNotMatch(usb, /'--mute-audio'/); // no lo pasamos nosotros…
  assert.match(usb, /ignoreDefaultArgs: \['--' \+ 'mute-audio'\]/); // …y puppeteer tampoco (lo añade a todo headless)
  assert.match(usb, /if \(!volumeControl\('rotate', control, value\)\) transportControl\('rotate', control, value\)/); // izquierda volumen, derecha transporte
  assert.match(usb, /if \(!gesture\('down', control\) && !taps\('down', control\) && !volumeControl\('down', control\)\) transportControl\('down', control\)/); // la tecla 12 sigue siendo la salida
  assert.match(usb, /createVolumeControl\(state => \{/);
  assert.match(usb, /setEncoderRingColors\(0, ringColors\(audio\)\)/);
  assert.match(usb, /volume\.json/);
  assert.match(usb, /volume: audio\.volume, muted: audio\.muted/);
  assert.match(player, /function applyAudio\(\)/);
  assert.match(player, /const sounds = orientation === 'landscape' && !audio\.muted;/);
  assert.match(player, /audio = \{ muted: !output\?\.connected \|\| output\.muted === true \|\| volume === 0, volume \};/);
  assert.match(player, /audio: \{ muted: audio\.muted, volume: audio\.volume, playing: playing && !audio\.muted && pausedAt === null \}/);
  assert.match(player, /const output = NATIVE && window\.admiraGalleonOutput/); // fuera del adaptador la página va muda
});

test('el adaptador usa su Chrome for Testing (otro bundle id) para no dejar «abierto» el Chrome de Carlos sin ventana', () => {
  assert.match(platformJs, /function chromeForTesting\(runtime/);
  assert.match(usb, /process\.env\.ADMIRA_GALLEON_CHROME \|\| platform\.chromeForTesting\(RUNTIME, /);
  assert.match(platformJs, /platform === 'darwin' \? '\/Applications\/Google Chrome\.app/); // en Windows no hay Chrome de reserva
  assert.match(windows, /chrome@stable --path \(Join-Path \$Runtime 'browsers'\)/);
  assert.match(launcher, /browsers install chrome@stable --path "\$RUNTIME\/browsers"/);
  assert.match(launcher, /ADMIRA_GALLEON_CHROME<\/key><string>\$chrome<\/string>/);
  assert.match(launcher, /navegador\) navegador ;;/);
  assert.doesNotMatch(launcher, /falta Google Chrome en \/Applications/);
});

test('el mando enseña «📺 Pantallas» solo para hotel-creel y manda pantallas-on/off por la cola confirmada', () => {
  assert.match(mando, /<button id="pantallas" hidden title="Pantalla LED del Hotel Creel/);
  assert.match(mando, /function pantallasScreen\(\)\{ return !!\(T&&T\.screen==='hotel-creel'\); \}/);
  assert.match(mando, /sendRemote\(desired\?'pantallas-on':'pantallas-off',pb\)/);
  assert.match(mando, /paintPantallas\(\);\n    \}/);
});

test('las 12 teclas son el navegador de la playlist por páginas ordenadas de 12 y un toque salta; la LCD lleva sola el player (Carlos, 16-nov-2026)', () => {
  assert.match(player, /import \{ paintLcd, paintKeys \} from '\.\/galleon-layout\.mjs'/);
  assert.match(player, /navigatorWindow\(total, onAir\.index\)/);
  assert.match(player, /active: index === onAir.index/);
  assert.match(player, /const tracks = \{ landscape: null \};/); // ya no se decodifica la pista vertical
  assert.doesNotMatch(player, /setTrack\('portrait'/);
  assert.match(player, /paintLcd\(lcd, landscape\);/);
  assert.match(player, /if \(jump\.rev !== playlist\.rev\) jump = \{ ms: 0, rev: playlist\.rev \};/); // el salto se olvida con otra playlist
  assert.match(player, /window\.admiraGalleonJump = key => jumpToKey\(Number\(key\)\);/);
  assert.match(player, /if \(onAir\.source !== 'playlist' \|\| twinSelection !== null \|\| !Number\.isInteger\(index\)/); // con playout mandando no hay salto
  assert.match(player, /if \(keypad\.painted && keypad\.rev !== sinceKeys\) frames\.keys = mosaic\.toDataURL/); // teclas sólo si cambiaron
  assert.match(player, /function previewOf\(item\)/);
  assert.doesNotMatch(player, /\blet navigator\b/); // sombrearía window.navigator
  assert.match(usb, /createKeyTaps\(index => void jumpTo\(index\)\)/);
  assert.match(usb, /window\.admiraGalleonJump\(key\)/);
  assert.match(usb, /window\.admiraGalleonFrames\(since\) : null, lastKeys\)/);
  assert.match(usb, /if \(frames\.frame === lastFrame\) return Boolean\(keysJpeg\);/); // la LCD a cada fotograma; las teclas, al cambiar
});

test('la rueda derecha es el transporte: pulsar pausa o reanuda (anillo ámbar/azul), girar pasa a la siguiente o a la anterior pieza (Carlos, 16-nov-2026)', () => {
  assert.match(usb, /createTransportControl\(action => enqueueWheel\(\(\) => transportAction\(action\)\)\)/);
  assert.match(usb, /setEncoderRingColors\(1, transportRing\(\{ paused \}\)\)/);
  assert.match(usb, /window\.admiraGalleonTransport\(a\)/);
  assert.match(player, /window\.admiraGalleonTransport = action => transport\(String\(action\)\);/);
  assert.match(player, /if \(twinSelection !== null \|\| !plan \|\| pausedAt !== null\) return;/); // en pausa el programa no toca nada
  assert.match(player, /jump = \{ ms: jump\.ms - \(serverNow\(\) - pausedAt\), rev: playlist\.rev \};/); // al reanudar sigue por donde iba
  assert.match(player, /jumpToSlot\(\(\(\(onAir\.index \+ \(action === 'next' \? 1 : -1\)\) % total\) \+ total\) % total\);/);
  assert.match(player, /paused: pausedAt !== null, ready: readiness\(\)/);
});

test('las piezas del Stock etiquetadas corsair-galleon-100 (índice del Stock o lista auto de la API) se emiten detrás de la manual y el vídeo enseña su duración real (Carlos, 16-nov-2026)', () => {
  assert.match(player, /const STOCK_INDEX = 'https:\/\/stock\.admira\.store\/stock\/index\.json';/);
  assert.match(player, /taggedForScreen\(rows, effectiveScreen\(\)\)/);
  assert.match(player, /for \(const item of \[\.\.\.sources\.auto, \.\.\.sources\.tagged\]\)/); // detrás de la manual, sin repetir
  assert.match(player, /const baseItems = \(mirroring \? \[\.\.\.draft\.items, \.\.\.extra\] : \[\.\.\.draft\.items, \.\.\.extra\]\.filter\(item => !exclusions\.has\(item\)\)\)/);
  assert.match(player, /const mirroring = Boolean\(isMirrorGroup\(\)\)/);
  assert.match(player, /mirroring \? '\|mirror:' \+ leadOrientation\(\) : '\|excluded:' \+ exclusions\.revision\(\)/); // cambia al entrar o salir una
  assert.match(player, /learnDuration\(at\.slot, tracks\.landscape, at\);/);
  assert.match(player, /slot\.seconds = Math\.max\(2, Math\.ceil\(duration\)\);/);
  assert.match(player, /void refreshStock\(\);/);
});

test('con lametric.json en el Mac Studio, el adaptador enseña en el reloj LaMetric el título en antena y lo retira al ceder el teclado; la clave nunca va al registro', () => {
  assert.match(usb, /const LAMETRIC_FILE = path\.join\(RUNTIME, 'lametric\.json'\);/);
  assert.match(usb, /lametricShow\(lametricText\(frames\.onAir, \{ paused, connected: true \}\)\);/);
  assert.match(usb, /device = null;\n  lametricShow\(''\);/); // al soltar el teclado, el reloj vuelve a su hora
  assert.match(usb, /\{ priority: 'info', icon_type: 'none', model: \{ cycles: 0, frames: \[\{ text \}\] \} \}/); // sin lifetime (el reloj lo rechaza); se queda hasta sustituir o retirar
  assert.match(usb, /lametricRetryAt = Date\.now\(\) \+ 30000;/); // tras un error no se insiste a cada fotograma
  assert.match(usb, /lametricRequest\('DELETE', '\/device\/notifications\/'/);
  assert.doesNotMatch(usb, /log\([^)]*lametric\.key/); // la clave no se registra
  assert.match(usb, /lametric: lametric \? \{ host: lametric\.host, shown: lametricShown \} : null/); // status.json sin la clave
});

test('cuando entra una pieza nueva en la playlist suena un jingle de recreativa y los anillos de las dos ruedas parpadean (Carlos, 16-nov-2026)', () => {
  assert.match(player, /pieces: playlist\.ids, keysRev: keypad\.rev/); // la página cuenta qué piezas hay
  assert.match(player, /ids: \[\.\.\.new Set\(items\.map\(item => String\(item\.stockId \|\| item\.id \|\| ''\)\)\.filter\(Boolean\)\)\]/);
  assert.match(usb, /const added = newPieces\(knownPieces, frames\.pieces\);/); // la primera lectura es la base: no celebra
  assert.match(usb, /if \(added\.length\) void celebrate\(added\.length\);/);
  assert.match(usb, /fs\.writeFileSync\(ARCADE_FILE, arcadeJingle\(\)\)/);
  assert.match(usb, /if \(!audio\.muted && audio\.volume > 0\) playJingle\(Math\.max\(0\.2, audio\.volume\)\);/);
  assert.match(usb, /execFile\('\/usr\/bin\/afplay', \['-v', String\(volume\), ARCADE_FILE\]/); // macOS; en Windows por Chrome
  assert.match(usb, /device\.setEncoderRingColors\(index, colors\)/);
  assert.match(usb, /if \(!target \|\| celebrating\) return;/); // el volumen no pisa el parpadeo
});

test('al recomponer la playlist o aprender una duración, la pieza en antena no salta: se rebasa el reloj (16-nov-2026)', () => {
  assert.match(player, /const before = onAir\.source === 'playlist' && pausedAt === null && !mirroring \? slotAt\(playlist\.slots, serverNow\(\) \+ jump\.ms\) : null;/);
  assert.match(player, /jump = \{ ms: mirroring \? 0 : \(keep >= 0 \? rebaseMs\(slots, keep, before\.offsetMs, serverNow\(\)\) : 0\), rev \};/);
  assert.match(player, /if \(at && !\(followingLead\(wall\.mode, effectiveScreen\(\), SCREEN\) && leadIsFresh\(leadNow, serverNow\(\)\)\)\) jump = \{ ms: rebaseMs\(playlist\.slots, at\.index, at\.offsetMs, serverNow\(\)\), rev: playlist\.rev \};/);
  assert.match(player, /learnDuration\(at\.slot, tracks\.landscape, at\);/);
});

test('portátil (23-nov-2026): instalador de Windows sin admin, oculto, con parada limpia; el de Mac sirve para cualquier Mac', () => {
  assert.match(windows, /ValidateSet\('instalar', 'navegador', 'arrancar', 'parar', 'estado', 'captura'\)/);
  assert.match(windows, /Join-Path \$env:USERPROFILE '\.admira-galleon'/);
  assert.match(windows, /New-ScheduledTaskTrigger -AtLogOn -User \$user/);
  assert.match(windows, /New-ScheduledTaskSettingsSet -Hidden/);
  assert.match(windows, /-RunLevel Limited/);
  assert.match(windows, /SHASUMS256/); // Node portable comprobado
  assert.match(windows, /, 0, False/); // wscript: ventana oculta
  assert.match(windows, /stop\.flag/);
  assert.doesNotMatch(windows, /RunLevel Highest|Start-Process[^\n]*-Verb RunAs/);
  assert.match(launcher, /galleon-platform\.cjs/);
  assert.match(read('./tools/galleon-player/macstudio-galleon.command'), /exec .*macos-galleon\.command/); // nombre antiguo
  const usbState = read('./functions/api/galleon-usb-state.js');
  assert.doesNotMatch(usbState, /body\.machine !== 'MacStudio'/);
  assert.match(usbState, /validMachine\(body\.machine\)/);
  assert.match(players, /const where=p\.machine\?' en '\+p\.machine:''/);
});
