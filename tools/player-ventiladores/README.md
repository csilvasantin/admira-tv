# La Supercomputer · player admira.tv en los ventiladores de METAHUMAN

Proyecto dirigido por **Woz** (Consejo AdmiraNext). Arrancado el 4 de noviembre de 2026.
Gemelo digital: **https://www.admira.store/supercomputer/** (con sesión; guía en
`csilvasantin/admira-store` · `admira-xp/docs/supercomputer.md`).

METAHUMAN (Windows) lleva 7 ventiladores **Lian Li UNI FAN TL LCD**, cada uno con una
pantalla redonda de 400×400 (USB `04FC:7393`, una interfaz HID por ventilador) y un anillo RGB,
colgando del controlador UNI FAN TL (`0416:7372`): 3 en el puerto 0, 3 en el 1 y 1 en el 2.
Numeración (`numeracion` en `config.json`, Carlos 16-dic-2026): la misma que AdmiraNeXT05 por posición en la caja. El 1,
donde va el consejero, es el solitario de arriba (puerto 2); 2-3-4 son los del suelo (puerto 1), y 5-6-7 la columna que
sube desde el suelo (puerto 0, cuya cadena va de arriba abajo). Sin `numeracion` el 1 caería arriba de la columna.

## Cómo funciona

Cada pantalla se pinta en un Chrome sin ventana a 400×400 (un Chrome por player: en headless
solo pinta la ventana activa de cada navegador) y cada fotograma del screencast (JPEG) se trocea
en informes HID de 512 bytes y va a su ventilador. Si la página no cambia (una imagen fija, o el negro de un ventilador
que espera turno en secuencia), el puente reenvía el último fotograma cada `mantenerMs` (250 ms): sin señal, la pantalla se
suelta del streaming y enseña lo que tiene guardado (el logo de Lian Li y los vídeos de L-Connect). Pasó en AdmiraNeXT05 el
6-nov-2026: el reenvío antiguo (cada 2 s y solo al llegar un fotograma) dejaba huecos de 3-5 s y salían «fotogramas raros».

| Modo (`escena.modo`) | También | Qué pinta | Pantalla(s) en admira.tv |
|---|---|---|---|
| `independiente` | independent, autónomo | con piezas en `ids`, cada ventilador su lista **desde disco** (pseudostreaming); sin piezas, un canal de admira.tv por ventilador con su playlist | `supercomputer-ventilador-1` … `-7` (solo sin piezas) |
| `repetir` | repeat, espejo | con `piezas`, la lista desde disco en los 7; sin piezas, un solo canal cuyos fotogramas van a los 7 | `supercomputer-ventiladores` |
| `extender` | extend, adaptar, adapt, estirar | una pieza estirada sobre los 7 como un mural (`ajuste` cubrir/estirar/contener, `columnas`, `orden`) | — |
| `sincro` | sync, relevo | la pieza pasa de un ventilador al siguiente cada `paso` s sin reiniciarse; varias piezas = carrusel | — |
| `secuencia` | sequence, secuencial, sequential, cadena, chain | la pieza **entera** en el ventilador 1, luego entera en el 2… hasta el último de `orden`, y vuelta a empezar; los demás en negro. Solo usa la primera pieza | — |
| `identificar` | identify | cada pantalla enseña su número, su puerto y su posición | — |

**Secuencia** (llegó de AdmiraNeXT05, probada allí el 6-nov-2026 con un clip de 23,8 s): cada página de escena
precarga la pieza oculta y en marcha, mide `video.duration` y se la manda al puente (`POST /duracion`), que la
guarda en `escena.duracion` (segundos, ≤ 3600) sin subir la revisión. Mientras no se conoce, el relevo usa `paso`.
Si se vuelve a mandar la misma pieza, la duración medida se conserva. Ejemplo: `{"modo":"secuencia","pieza":"<id>"}`.

**Cambio de ventilador** (`escena.cada`, Carlos 6-nov-2026): `0` = al acabar la pieza (por defecto); `1`–`3600` = segundos
en cada ventilador, que empieza la pieza desde el principio (si dura más se corta, si dura menos vuelve a empezar). Una
imagen, o un vídeo aún sin medir, está 10 s (`SECUENCIA_SIN_FIN`). En `escena.html`, los que esperan dejan la pieza parada al
principio, lista para su turno; el activo y la página que suena siguen el turno en curso (el audio acompaña al que se ve).
Ejemplo: `{"modo":"secuencia","pieza":"<id>","cada":10}`.

Disposición física (confirmada el 4-nov-2026 con `identificar` y una foto): vista desde la ventana
principal, 1-2-3 en columna en el panel de cristal de la derecha (delante, 1 arriba, pantallas hacia dentro),
4-5-6 en el suelo (4 detrás a la izquierda, 6 delante a la derecha) y 7 trasero arriba a la izquierda.

**Pseudostreaming y sin internet** (Carlos, 16-dic-2026: «es muy importante que todo sea pseudostreaming, es decir que se
descargue antes de reproducirlo en los ventiladores, y que si no hay internet funcione igual»). Independiente y repetir con
piezas fijadas, que es lo que mandan las demos de Win95 (Entreno, Consejo, «Consejero Jobs»…), ya no tiran del canal en
directo: `escena.html` pinta la lista de cada ventilador desde `%LOCALAPPDATA%\AdmiraVentiladores\medios` (cada vídeo hasta
el final y el siguiente, una imagen 10 s, una sola pieza en bucle). Al llegar una escena, el puente baja **todas** sus
piezas antes de cambiar y, mientras, sigue la anterior; el informe y las miniaturas siguen llegando al gemelo durante la
descarga (`informe.medios.bajando`). Sin internet vale lo que ya está en disco: el puente arranca con la última escena
(`estado.json`) y sus piezas; si falta alguna se cambia con las que hay y la que falta se salta (log `medios_faltan`) hasta
que se pueda bajar; si no hay ninguna, se queda la escena anterior y se reintenta a los 30 s. Sin piezas fijadas (la
playlist del propio canal) sigue el canal de admira.tv, que necesita red.

Identificar, como extender, sincro y secuencia, lo pinta `escena.html`. Independiente y repetir usan el canal publicado **tal cual** (contrato `mcp/player-contract.md`:
`embed=mupi&clean=1&fit=screen`, `screen`, `circuit`, `machine`, `muted=1`), con su censo, mando y
actualizaciones. Extender, sincro y secuencia los pinta `escena.html`, servida por el propio puente, con un reloj
común (`Date.now()` del PC) y las piezas del Stock bajadas una vez a `%LOCALAPPDATA%\AdmiraVentiladores\medios`.
Circuito `supercomputer`, equipo `METAHUMAN`, UA `AdmiraWindowsPlayer/tl-lcd-2.0`.

**Iluminación** (`luz`): efectos del controlador (apagado, fijo, arcoíris, respirar, ciclo, meteoro,
pista, ola, carrera), `color`, `brillo` 0–4 (o porcentaje), `velocidad` 0–4, `ventiladores` con luz propia
por número y `sigueVideo` (en sincro solo brilla el ventilador que tiene la pieza). «Respirar» es un
efecto de grupo y se aplica al puerto entero. El puente solo envía lo que cambia.

En **secuencia** la luz acompaña siempre al vídeo, sin `sigueVideo`: solo brilla el ventilador que tiene la pieza
y los demás quedan a brillo 0 (se revisa cada 250 ms, como en sincro con `sigueVideo`). Si la luz general es
`apagado` o `respirar` (de grupo: encendería a los vecinos), el activo pasa a `fijo` con su color; sin luz
configurada se usa verde fijo `#00d26a`, brillo 4.

**Otras luces de la caja** (`luz.dispositivos`, AdmiraNeXT05, 6-nov-2026): sin luz propia siguen a la general, como
los ventiladores (no siguen el relevo de sincro/secuencia). `{"efecto":"fijo","color":"#00d26a","dispositivos":{"grafica":{"efecto":"arcoiris"}}}`.

| Clave | Alias | Qué | Cómo |
|---|---|---|---|
| `grafica` | gpu, pcie | cable Strimer Plus de la gráfica | `strimer.mjs`, USB `0CF2:A200`, puertos 6-11 (canal 2) |
| `placa` | atx, 24pin | cable Strimer Plus de 24 pines | mismo Strimer, puertos 0-5 (canal 1) |
| `superiores` | arriba, radiador, techo, top | los ventiladores del radiador (arriba, sin pantalla) | `galahad.mjs`, AIO Galahad II Trinity, USB `0416:7373`, orden `0x85` |
| `bomba` | pump, aio | los aros de la bomba | misma AIO, orden `0x83` (los dos aros) |
| `memoria` | ram, dram | la RAM (en AdmiraNeXT05, 2 × DDR5 Lexar con controlador ENE) | **sin control**: va por SMBus y el puente no tiene driver para ese bus |

Strimer: informe 0xE0; por puerto, `[E0, 0x10|puerto, modo, velocidad, dir, brillo]` por característica y
`[E0, 0x30|puerto, 27 × (R, B, G)]` por salida; luego `[E0, 0x2C, 0x0F, 0xFF]` activa los 12 puertos. 40 ms entre
órdenes. Velocidad y brillo van al revés que en el controlador TL (0 = máximo). Referencia: `strimer_plus.rs` de
[sgtaziz/lian-li-linux](https://github.com/sgtaziz/lian-li-linux) (MIT). Los canales de AdmiraNeXT05 se comprobaron
con la webcam apagando uno cada vez. El informe trae `dispositivos` (`conectado`, `via` y `motivo` si no).

**Ecualizador** (AdmiraNeXT05, 1-dic-2026): `{"dispositivos":{"grafica":{"efecto":"ecualizador"},"placa":{"efecto":"ecualizador"}}}`
(también `eq`, `equalizer`, `vumetro`, `vu`). Solo existe en los dos cables Strimer; en otra luz el efecto se ignora. Cada
cable hace de vúmetro del sonido de la pieza: una banda de frecuencia por tira (6 bandas, 50 Hz–10 kHz en logarítmico),
verde, ámbar y rojo según la altura. El cable queda en `fijo` a oscuras y las barras van por informe de salida
(`Strimer.barras()`), siempre con los últimos niveles (sin cola); sin niveles durante 1,5 s, bajan a cero.
De dónde sale el sonido:
- Modos de `escena.html` (extender, sincro, secuencia…): analiza una sola página, la que suena o, si no suena ninguna,
  la del primer ventilador de `orden`, y manda sus bandas a `POST /niveles` unas 25 veces por segundo. El vídeo pasa
  por WebAudio: el elemento va sin silenciar y la ganancia decide si se oye (volumen) o no (0).
- Modos del canal (repetir, independiente): el vídeo lo pinta admira.tv, así que se inyecta `window.__admiraEq()` en su
  página y el puente la consulta por DevTools cada 40 ms en el player que suena (o el primero). Solo con vídeos del mismo
  origen (`blob:`, la pieza en disco) o con CORS: con uno ajeno WebAudio daría silencio.

En `/estado` (y en la nube) el informe trae `ecualizador` (`cables`, `fan`, `haceMs`, `niveles`, `recibidos`, `pintados`,
`error`, `origen`). `POST /prueba-strimer` `{"clave":"grafica","espera":40,"imagenes":60}` mide cuánto tarda cada imagen
de 6 tiras (`msPorImagen`, `porSegundo`). Sin Strimer no hace nada. Para elegirlo desde el gemelo, el
Worker tiene que desplegarse con esta `escena.mjs`: con una anterior, la nube lo convierte en la luz general.
Comprobado en AdmiraNeXT05 el 2-dic-2026: unas 23 pinturas por segundo en los dos cables.

Galahad II Trinity: informe 0x01 de 64 bytes `[0x01, orden, 0, 0, 0, longitud, datos…]`; radiador `0x85` con 20 bytes (modo,
brillo 0–4, velocidad 0–4, 4 colores RGB, dirección, apagado, origen 0 = la propia AIO, sin sincro con la bomba, 24 LED) y
bomba `0x83` con 19 (los mismos con el ámbito delante, 2 = los dos aros). El saludo `0x81` da las RPM del radiador y de la
bomba (cada 10 s, con las de los ventiladores TL). Solo luz y lectura: nunca cambia velocidades. Referencia:
`galahad2_trinity.rs` de sgtaziz/lian-li-linux (MIT). En AdmiraNeXT05, con `0x85` en rojo se tiñe de rojo el techo de la caja.
La placa de AdmiraNeXT05 (ASRock Polychrome USB `26CE:01A2`) tiene sus zonas en arcoíris, pero apagarla no cambia nada visible:
la memoria no va por ella.

**Audio** (`escena.audio`, AdmiraNeXT05, 6-nov-2026): `{"ventilador": 1, "salida": "", "volumen": 1}`. Como mucho suena
un ventilador (`0` = ninguno, lo de antes; en repetir hay un solo canal y cualquier número es «con sonido»). Solo
su Chrome arranca sin `--mute-audio` (`launchChrome(…, { audio })`), con `muted=0&volume=` en el canal o
`audio=1&volumen=` en `escena.html` (suena la primera pieza; en extender y secuencia es la única). `salida` es el
nombre del dispositivo de Windows, el mismo que enseña Chrome (vacío = el predeterminado): la página lo busca por
nombre y usa `setSinkId`; para eso el puente concede el permiso de micrófono (`Browser.grantPermissions`) solo a
ese Chrome y solo si se pidió una salida concreta. El informe trae `audio.suena` y `audio.salidas` (los puntos de
reproducción de Windows). Cambiar el audio reinicia los dos players afectados. Comprobado en AdmiraNeXT05 con el
micrófono de la webcam: −36 dBFS con el ventilador 1 sonando frente a −47 dBFS silenciado.

La lógica de modos, luz y audio vive en `escena.mjs` (sin APIs de Node: la usan el puente, `escena.html` y la nube).

## Gemelo y nube

Cada 3 s el puente manda su informe (escena, luz, RPM, fps, envíos) y una miniatura de cada pantalla
(captura a tamaño real con calidad 40; una captura con `clip`+`scale` repinta la página a escala y el
screencast la mandaba al ventilador) a `https://www.admira.store/supercomputer/api/maquina` con su clave Bearer
(`~/.admira_supercomputer_key`), y recibe lo deseado por el gemelo. Si la revisión deseada es más nueva
que la aplicada, la aplica. La función de admira.store la reenvía al Worker `supercomputer`
(`nube/`, Durable Object; `npx wrangler@4 deploy` desde esa carpeta), que no usa KV.

`nube/worker.mjs` (y `nube-pc-cocina/worker.mjs`) importan `../escena.mjs`: el Worker solo acepta los modos que
conoce la `escena.mjs` con la que se desplegó (con una vieja, `secuencia` da «modo desconocido»). Si cambia
`escena.mjs`, hay que redesplegar el Worker y comprobarlo con una petición real: en AdmiraNeXT05, el 6-nov, el
Durable Object siguió con el código viejo tras desplegar. Con una `escena.mjs` anterior al 6-nov-2026 (tarde), la
nube descarta además `luz.dispositivos` y `escena.audio`, y un cambio desde el gemelo los apaga.
Comprobarlo en `/estado`, que lo contesta el Durable Object (`/salud` solo prueba el Worker): en AdmiraNeXT05 el DO
siguió con el código viejo las dos veces que se desplegó el 6-nov, y en las dos se pasó a un DO con otro nombre
(`pc-cocina`, luego `pc-cocina-2`); el puente vuelve a sembrar lo deseado en su siguiente aviso.

Luz y contenido van por separado (Carlos, 6-nov-2026): la nube guarda la escena con el reloj a cero (`epoch: 0`) y la
reenvía con cada cambio, también con los de luz; si el contenido es el mismo (`mismoContenido`: modo, piezas, orden, paso,
cada…; no cuentan el reloj, la duración medida ni el audio), el puente conserva su reloj y los vídeos siguen donde iban.
Antes, cambiar el color de la bomba reiniciaba la secuencia.

Manda siempre lo más reciente: lo que llega del gemelo o de la API local se guarda en
`%LOCALAPPDATA%\AdmiraVentiladores\estado.json`; editar `config.json` también cuenta (su fecha es su revisión).

## Uso

```powershell
npm install
.\lconnect.ps1 pausar      # aviso de Windows; L-Connect deja de mandar sus vídeos y su RGB
npm start                  # emite; Ctrl+C para parar
.\lconnect.ps1 reanudar    # vuelven los vídeos, el RGB y las curvas de L-Connect
```

Arranque automático al iniciar sesión (tarea programada «Admira Player Ventiladores», con
privilegios altos para poder pausar L-Connect; log en `%LOCALAPPDATA%\AdmiraVentiladores\logs\player.log`):

```powershell
.\autoarranque.ps1 instalar   # aviso de Windows; arranca ya. Repetirlo reinicia el player
.\autoarranque.ps1 estado
.\autoarranque.ps1 quitar     # para el player, borra la tarea y reanuda L-Connect
```

Si cambia `config.json` o el código, el player sale y `arrancar.ps1` lo relanza en 5 s (sin elevación).
Si un perfil de Chrome sigue tomado por un Chrome que quedó vivo (pasó en AdmiraNeXT05 el 6-nov: el player se reiniciaba
en bucle con «Chrome no abrió el puerto de DevTools»), ese player se abre con el perfil de respaldo `<pantalla>-b`
(`perfil_ocupado` en el log). Los Chrome de un arranque fallido ya no quedan sueltos: `sincronizarPlayers` espera a
que terminen todos antes de dar el fallo.
`npm run dry-run` renderiza sin tocar el USB. `npm test` prueba protocolo, URL, modos, luz, Strimer y audio.

API local (solo `127.0.0.1:4749`):

| Ruta | Qué |
|---|---|
| `GET /health` | fps por pantalla, envíos por ventilador, RPM, estado de la nube |
| `GET /estado` | escena y luz aplicadas, informe completo |
| `POST /escena` | `{"modo":"sincro","pieza":"<id>","paso":3}` · `{"modo":"extend","pieza":"<id>","ajuste":"estirar"}` · `{"modo":"secuencia","pieza":"<id>","audio":{"ventilador":1}}` · … |
| `POST /duracion` | `{"pieza":"<id>","s":23.8}`: la manda `escena.html` en secuencia; solo vale para la pieza de la secuencia en curso |
| `POST /luz` | `{"efecto":"arcoiris","brillo":75}` · `{"efecto":"fijo","color":"#00d26a","ventiladores":{"7":{"color":"#ff0040"}}}` · `{…,"dispositivos":{"grafica":{"efecto":"arcoiris"}}}` |
| `GET /player/<n>.jpg` · `/fan/<n>.jpg` | último fotograma pintado / enviado |

`config.json` (sin secretos, versionado): `escena`, `luz`, `nube` (`{"api": "...", "claveFichero": "~/..."}`),
`screen`, `screenPrefix`, `circuit`, `machine`, `fps` (≤ 30), `quality`, `brightness`, `rotation`
(`{"7": 270}`), `numeros`, `numeracion` y `mantenerMs` (100–2000, 250 por defecto). El formato anterior (`mode` + `ids`) sigue valiendo.

`"numeracion": {"2:0": 7, "2:2": 5}` (AdmiraNeXT05, 6-nov-2026): número lógico por `puerto:posición` (`renumerar` en `core.mjs`).
Sin ella, el número es el orden de la cadena (puerto y posición). En AdmiraNeXT05 la cadena del puerto 2 va de arriba abajo
y la columna tiene que subir desde el suelo (el 5 junto al 4, luego el 6 y el 7 arriba), para que la secuencia y el relevo
no salten del 4 al 7. En METAHUMAN (AdmiraNeXT01, 16-dic-2026) el solitario cuelga del puerto 2 y la columna del 0:
`{"2:0": 1, "1:0": 2, "1:1": 3, "1:2": 4, "0:2": 5, "0:1": 6, "0:0": 7}`, para que cada número caiga en el mismo sitio
que en el 05. Solo se aplica si el resultado es 1..N sin repetir (si no, `numeracion_error` en el log). La luz y
las RPM siguen yendo por puerto y posición. Ojo: editar `config.json` cuenta como revisión nueva y su escena gana a la del
gemelo al arrancar.

`"numeros": true` (desactivado si no está): cada ventilador enseña su número en un círculo encima del vídeo, arriba
y centrado. Se inyecta por CDP antes que los scripts de la página (`numeroEncima` en `player.mjs`,
`Page.addScriptToEvaluateOnNewDocument` vía la opción `encima` de `openPlayerPage` en `cdp.mjs`), así que
sobrevive a las recargas del canal y no toca `canal.html`. Solo en los players del canal con un único ventilador
(modo independiente): en repetir la misma imagen va a los 7, y las páginas de escena las pinta `escena.html`
(en identificar ya enseña el número). Activo en AdmiraNeXT05 desde el 6-nov-2026.

## Relevo con L-Connect

L-Connect 3 emite continuamente a las pantallas (modo sincronizado) y además gobierna el
RGB, la bomba Galahad II Trinity y las curvas de los ventiladores. Si los dos emiten a la vez
se pisan, así que mientras emite admira.tv su servicio queda **pausado** (solo parado: el
tipo de inicio no cambia y vuelve al reiniciar el PC). El player lee cada 10 s las RPM del
controlador y registra `fan_stopped` si algún ventilador marca 0. Nunca fija velocidades.

## Fallos del canal que el puente sortea

Con `?ids=` y arranque en frío, el canal puede quedarse en «DESCARGANDO CONTENIDOS 1/1 · …» con la pieza
ya en disco (no se llama a `maybeResumeCold()`). El puente lo detecta y recarga esa página, como haría
`hardreload`, como mucho una vez por minuto. Reportado en AgoraMatrix; no se parchea `canal.html`.

## Pantallas que se caen del USB (AdmiraNeXT05, 1-dic y 14/15-dic-2026)

Si una pantalla se suelta del USB (WriteFile `0x48F` «el dispositivo no está conectado»; el 1-dic el ventilador 3 de
AdmiraNeXT05 falló 37.000 envíos seguidos), el descriptor abierto ya no sirve aunque la pantalla vuelva. `TlLcd.reabrir()`
lo intenta cada 3 s: primero por su ruta y luego entre las rutas libres, hasta dar con la que contesta con el mismo
puerto·posición. El número del ventilador no cambia y se le vuelven a mandar brillo y giro.

Todos los cierres HID pasan por `cerrar()`: `HIDAsync.close()` es async y, si el dispositivo ya estaba cerrado, rechaza
(«device is already closed»). Con `try { dev.close() } catch {}` esa promesa queda sin atender y Node tumba el puente
(AdmiraNeXT05, 14-dic-2026: tres caídas en una mañana desde `reabrir()`).

Cada racha de fallos deja en el log `fan_error` (ventilador, puerto, posición y el error del primer envío fallido),
`fan_reabierto` si hubo que reabrirlo y `fan_ok` con los fotogramas perdidos cuando vuelve.

## Protocolo

Pantalla: informe HID de salida `0x02`, 512 bytes: `[0x02, cmd, tamaño total 4 BE, nº de paquete 3 BE,
longitud 2 BE]` + 501 bytes. Fotograma = JPEG 400×400 con `cmd 0x46` (streaming sin acuse).
`0x3E` lee serie/puerto/posición; el player nunca reescribe la serie.
Controlador: informe `0x01` de 64 bytes `[0x01, cmd, 0, 0, 0, longitud, datos]`. `0xA1` RPM,
`0xA3` luz por ventilador, `0xAD` grupos y `0xB0` luz de grupo (20 bytes: destino, efecto, brillo,
velocidad, 4 colores, dirección, apagado, nº de colores). Referencia:
[sgtaziz/lian-li-linux](https://github.com/sgtaziz/lian-li-linux) (MIT), `tl_lcd.rs`, `tl_fan` y `lianli-shared/rgb.rs`.

## Inquilinos · PortAventuraNeXT (Carlos, 10-nov-2026)

Modo `inquilinos` (también tenants, ocupación, pan): cada ventilador es la casa de una figura LEGO. Lo manda el
player del show de AdmiraNeXT01/05 desde el mismo PC: `POST /pan` `{ fans: { "2": [[ms, "once"], [ms, null], …] },
encendidos: [1], nombres, caduca }` (instantes en `Date.now()` del PC), `POST /pan/figura?id=` (PNG/WebP/JPEG, ≤ 2 MB,
solo si la página no trae arte propio) y `POST /pan/fin`. Solo esas rutas aceptan CORS, y solo de `cfg.pan.origenes`
(por defecto `https://www.admiranext.com` y `https://admiranext.com`), con `Access-Control-Allow-Private-Network`.
`escena.html` pinta el arte del personaje (`CREEL_IMGS` si la página lo trae, o la figura subida) o el «vacío»; la luz
va en fijo ROJO si está ocupado (o en `encendidos`) y BLANCO si está vacío, revisada cada 250 ms. Al entrar se guarda
la escena y la luz que había (`pan-previo.json`) y se reponen con `/pan/fin` o si el player deja de avisar (`caduca`).

## Automático por tags · AdmiraNeXT05 (1-dic-2026)

Carlos (t148u): «a los ventiladores puede ir todo y directo si tiene el #AdmiraMediaPlayer y superdirecto si es ordenador
#AdmiraNeXT05 #ventilador y un número». Lo hace la nube (`nube-pc-cocina/worker.mjs` + `rutas-tags.mjs`); el puente no cambia.

| Tags de la pieza | Qué pasa |
|---|---|
| `#AdmiraMediaPlayer` | **Directo**: entra en la rotación de los 7 ventiladores (modo independiente, cada uno empieza en una pieza distinta). |
| `#AdmiraNeXT05 #ventilador3` (`#ventilador-3`, `#ventilador_3`, `#ventilador #3`) | **Superdirecto**: se fija al momento en el ventilador 3 y se queda hasta que llegue otra para el 3. |

Mayúsculas y tildes dan igual. Solo vídeo e imagen. Al encender no se dispara lo que ya estaba etiquetado. Dos ventiladores
en la misma pieza = ambigua (se ignora y sale en `/estado` → `automatico.ambiguas`). Si nadie toca nada, la escena no cambia;
si el gemelo o el Win95 cambian la escena, eso pasa a ser lo que vuelve cuando una fija se retira.

Interruptor: variable del Worker `AUTOMATICO_TAGS` (`"1"` encendido, `"0"` apagado; rollback inmediato). Cada 30 s, a remolque
del aviso del puente, lee `https://stock.admira.store/stock/index.json`. `/estado` trae `version`, la marca `tags: 'con-automatico'`
y `automatico` (activo, revisado, fijos, directo, último cambio, error). Pruebas: `rutas-tags.test.mjs` y `nube-pc-cocina/test/`.
Este `worker.mjs` recupera en git lo que estaba desplegado (DO `pc-cocina-4`, versión `2026-11-06.4-cada`, Stream Deck), que no estaba en el repo.

## Demo Ventiladores: la playlist de antes vuelve siempre (2-dic-2026 · t155u)

`POST /demo` (solo la función de admira.store, con el pase «consejo» de la demo del Win95) en los dos Workers:

- `{accion:'activar', escena}` guarda la escena que había (instantánea `demo` en el Durable Object) y pone la de la demo.
  Activar otra vez no pisa la instantánea con la demo ni reinicia los ventiladores.
- `{accion:'desactivar', previo?}` devuelve la instantánea (desde cualquier navegador) y la borra. `previo` solo se usa si el
  servidor no tiene instantánea (demo activada con la versión anterior).
- `/estado` lleva `demo:{activa,desde,conPrevio}` (sin correos). En AdmiraNeXT05 el automático por tags espera mientras la demo esté
  activa (máx. 12 h) y, al desactivar, recoge lo que llegó. Código en `demo-previo.mjs`.
