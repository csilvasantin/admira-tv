# Corsair Galleon 100 SD · player de admira.tv (encargo #7569)

El teclado Corsair Galleon 100 SD es un player más de la flota, **en el Mac o PC AdmiraNeXT donde se enchufe**
(desde el 23-nov-2026; antes sólo en el Mac Studio): la **LCD superior** (720×384) emite el
contenido **horizontal** y las **12 teclas-pantalla** (3 columnas × 4 filas, 160×160) son el **navegador de la playlist**
(desde el 16-nov-2026): las dos filas de arriba enseñan el previo, título y posición de las **6 piezas anteriores**
(−6 … −1) y las dos de abajo las **6 siguientes** (+1 … +6); **tocar una tecla salta** a esa pieza. Pantalla: `corsair-galleon-100`.

| Pieza | Dónde | Qué hace |
|---|---|---|
| `/galleon` (`galleon.html` + `assets/galleon-player.mjs`) | admira.tv | Pinta las dos superficies desde la señal de la flota. Playout (Custom · Dual H·V / extendido) manda; si `/api/wall?screen=corsair-galleon-100` resuelve el grupo `iphone-galleon` en `sync`, emite la playlist del iPhone Pro Max anclada al mismo reloj de servidor (espejo, no mural); en autónomo usa la playlist propia del teclado emparejada H·V (`assets/galleon-schedule.mjs`) y anclada al reloj del servidor. |
| `galleon-platform.cjs` | este directorio → `~/.admira-galleon` | Lo que cambia entre macOS y Windows: quién tiene el USB (Elgato, iCUE), lista de procesos (`ps` / `tasklist`), Chrome for Testing propio, nombre del equipo, jingle, flechas. |
| `galleon-supervisor.cjs` | Windows | Vigilante: relanza el adaptador si cae (lo que hace launchd en macOS); una salida limpia lo termina. |
| `galleon-usb.cjs` | este directorio → `~/.admira-galleon` | Adaptador USB: un **Chrome for Testing propio, sin ventana** carga `/galleon?native=1`, lee los fotogramas (`window.admiraGalleonFrames()`) y los vuelca al teclado con `@elgato-stream-deck/node`. Guarda `last-lcd.png` y `last-keys.png` (lo que salió por USB) y el volumen en `volume.json`. |
| `macos-galleon.command` | cualquier Mac | `instalar · navegador · arrancar · parar · estado · captura`. Servicio de usuario `tv.admira.galleon.player` (launchd). `macstudio-galleon.command` queda como alias. |
| `admiranext-galleon.ps1` | PCs Windows AdmiraNeXT01…05 | `instalar · navegador · arrancar · parar · estado · captura`. Tarea programada de usuario `AdmiraGalleonPlayer`, oculta, sin admin. |
| Gemelo 3D | https://www.admira.store/objeto/galleon-100/ | Misma página `/galleon` dentro del gemelo: por defecto enseña la señal real; la «playlist de prueba» es opcional. |
| Mando | https://admira.tv/mando.html?screen=corsair-galleon-100 | Playlist propia del teclado (Importar #ID). Importa la versión horizontal y la vertical: se emparejan solas (enlace `par-`, mismo título o vecindad). |
| Etiqueta | Stock | Una pieza etiquetada `corsair-galleon-100` (da igual qué otras etiquetas lleve) entra sola en la playlist del teclado: la página lee el índice público del Stock cada minuto y la emite detrás de la lista manual, aprendiendo la duración real del vídeo (16-nov-2026). Las que la API dirige en `auto` también cuentan. |

## Navegador en las teclas (16-nov-2026)
- Sólo se decodifica una pista de vídeo (la horizontal, en la LCD): la versión vertical ya no se reproduce, lo que
  descarga la CPU de Chrome y del adaptador. Las teclas se pintan una vez por cambio de pieza (previo = un fotograma
  de la pieza, título en dos líneas, desplazamiento «−3»/«+2» y posición «4/12») y sólo entonces se vuelcan por USB.
- Un toque corto en una tecla salta a su pieza: la página desplaza el reloj de la playlist para que ese turno empiece
  ahora y sigue en orden desde ahí; el salto se olvida al cambiar la playlist. La tecla 12 mantenida un segundo sigue
  devolviendo el teclado a Elgato; un toque corto en ella salta a +6. Con el playout (Custom · Dual H·V) mandando no
  hay salto. Tras un salto, el gemelo 3D de admira.store (que calcula por reloj) ya no coincide con el teclado.

## Pieza nueva en la playlist (16-nov-2026)
- Cuando entra una pieza nueva (etiquetada en el Stock o importada en el mando) suena un **jingle de recreativa de los 80**
  por los altavoces (sintetizado por el adaptador en `~/.admira-galleon/arcade.wav`, `afplay` al volumen del player; en
  silencio del player no suena) y los **anillos de las dos ruedas parpadean** de colores dos segundos. La primera lectura
  tras arrancar es la base: no celebra lo que ya había.

## Sonido y ruedas de volumen (16-nov-2026)
- El player **suena por los altavoces del equipo donde está enchufado**: sólo la pista horizontal (la LCD); la vertical es la misma pieza y
  doblaría el audio. Suena únicamente cuando el teclado recibe la señal (si cede el USB, calla) y sólo en el adaptador: en el
  gemelo 3D la página va muda.
- La **rueda izquierda** es el volumen: girar sube o baja a saltos de 5 %, **pulsar** silencia o devuelve el sonido, girar en
  silencio lo recupera. Su anillo de LEDs enseña el nivel (verde) o el silencio (rojo tenue). El nivel se recuerda entre
  arranques (`~/.admira-galleon/volume.json`, 50 % de inicio) y el latido lo cuenta (`device.audio`).
- La **rueda derecha** es el transporte (16-nov-2026): **pulsar** pausa o reanuda el vídeo (al reanudar sigue por donde iba),
  **girar a la derecha** pasa a la pieza siguiente y **a la izquierda** a la anterior (una orden por giro). Su anillo va en
  azul en marcha y en ámbar en pausa. Con el playout mandando, pulsar pausa pero no hay siguiente/anterior.
- Ojo con puppeteer: a todo Chrome sin ventana le añade por su cuenta el interruptor de silencio (`mute-audio`); el adaptador lo
  excluye con `ignoreDefaultArgs`. Si CoreAudio ve el flujo de Chrome pero no se oye nada, mira `chrome://version` del player.

## Normas de Carlos que respeta
- Nada encima de sus monitores ni robo de foco: Chrome headless, sin ventana, sin dock. Es un **Chrome for Testing propio**
  (`~/.admira-galleon/browsers`, bundle id distinto): con el Google Chrome de /Applications lanzado sin ventana, macOS lo daba
  por «ya abierto» y el Dock, Spotlight y los enlaces dejaban de abrir el Chrome de Carlos (16-nov-2026).
- **Cede el teclado**: si Elgato Stream Deck o el controlador Starbucks (`AdmiraCorsair/fullscreen`) tienen el USB, espera.
  Mantener la **tecla 12 un segundo** devuelve el teclado a Elgato (Menú Corsair). Un toque breve no hace nada.
- Latido honesto: sólo el adaptador late en `/signage/now`, y marca `standby` cuando el teclado no recibe la señal.
- Sin secretos: no usa ninguna clave.

## Varios equipos (23-nov-2026)
- El adaptador puede estar instalado en todos los PCs AdmiraNeXT y en los Mac a la vez. **Detección en caliente**: el
  servicio corre siempre; sin Galleon en el USB no abre Chrome ni late (`status.json` → `standby: "sin teclado"`). Al
  enchufarlo lo toma en ~2 s; al desenchufarlo suelta el USB, la página deja de latir al instante (`present: false`) y a
  los 30 s cierra su Chrome. Así **sólo late el equipo que tiene el teclado**: un reposo de otro equipo pisaría el «en
  antena» del bueno, porque todos usan el mismo productor `galleon-usb-corsair-galleon-100`.
- El latido lleva el equipo real en `machine`: `ADMIRANEXT01` → `AdmiraNeXT01` (… 05), `MacStudio`, `MacMini`, `MBP16`,
  `MBP14` o el hostname limpio. Se fuerza con `ADMIRA_GALLEON_MACHINE` o con `machine.txt` en la carpeta del adaptador
  (`-Maquina` en Windows). /players lo enseña («enchufado en AdmiraNeXT03»). Un adaptador antiguo (`usb-10`) no lo
  manda y la página pone `MacStudio`, que es donde estaba.
- Si Elgato Stream Deck (`StreamDeck.exe` / `Stream Deck.app`) o **Corsair iCUE** (`iCUE.exe` / `iCUE`) están abiertos,
  cede el teclado y espera: en Windows el HID no es exclusivo y los dos pintarían la LCD a la vez. Con iCUE abierto
  siempre, `ADMIRA_GALLEON_ICUE=compartir` lo ignora (bajo tu riesgo: parpadeos si iCUE pinta las teclas-pantalla).

## Qué funciona en cada sistema
| | macOS | Windows |
|---|---|---|
| LCD + 12 teclas (navegador, toque = salto) | sí | sí |
| Sonido del vídeo | Chrome headless → altavoz por defecto | igual (Chrome headless, `mute-audio` excluido) |
| Rueda izquierda (volumen/silencio) y derecha (transporte), anillos | sí | sí (van por el mismo HID del Stream Deck) |
| Jingle de pieza nueva | `afplay` | por el propio Chrome headless (sin procesos ni ventanas) |
| Ctrl + flechas del teclado (primera/última/anterior/siguiente) | sí (helper IOKit, permiso de Monitorización de entrada) | **no**: el HID de teclado es del sistema; usa la rueda derecha |
| Tecla 12 mantenida → devolver a Elgato | sí | sí, si Elgato está instalado (`--runinbk`, en segundo plano) |
| LaMetric (`lametric.json`) | sí | sí (HTTP local) |

## Puesta en marcha · Mac (cualquiera)
```bash
tools/galleon-player/macos-galleon.command instalar
tools/galleon-player/macos-galleon.command estado
tools/galleon-player/macos-galleon.command captura   # PNG de lo último volcado por USB
ADMIRA_GALLEON_MACHINE=MacMini tools/galleon-player/macos-galleon.command arrancar   # forzar el nombre
```
Requisitos: Node ≥ 20 (`~/.local/node/bin/node` o en el PATH), npm, las herramientas de Xcode para las flechas (si no,
se instala sin ellas).

## Puesta en marcha · PC Windows AdmiraNeXT01…05 (Planeta 7)
En PowerShell **del usuario** (`csilv`), sin administrador. Desde un clon del repo:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\galleon-player\admiranext-galleon.ps1 instalar
```
O sin clonar (repo público; baja los ficheros de `main`):
```powershell
$f="$env:TEMP\admiranext-galleon.ps1"; iwr https://raw.githubusercontent.com/csilvasantin/admira-tv/main/tools/galleon-player/admiranext-galleon.ps1 -OutFile $f -UseBasicParsing; powershell -NoProfile -ExecutionPolicy Bypass -File $f instalar
```
Luego `estado`, `captura`, `parar`, `arrancar` igual. Qué hace `instalar`:
1. Node: usa el del sistema si es ≥ 20; si no, baja la LTS 24 oficial en zip a `%USERPROFILE%\.admira-galleon\node`
   (comprobada con `SHASUMS256.txt`, sin instalador ni admin).
2. `npm install` de `@elgato-stream-deck/node` (node-hid con binarios para win32-x64/arm64), `puppeteer-core` y `sharp`.
3. Chrome for Testing propio en `%USERPROFILE%\.admira-galleon\browsers` (nunca el Chrome del usuario).
4. Tarea programada `AdmiraGalleonPlayer`: al iniciar sesión del usuario, nivel normal, oculta, lanzada con `wscript`
   (ventana 0: nada en los monitores, sin robar el foco; `conhost --headless` si VBScript no está). Si la directiva del
   equipo no deja crear tareas, acceso directo en la carpeta Inicio del usuario, también oculto.
5. Arranca. `parar` deja `stop.flag`: el adaptador suelta el teclado, cierra Chrome y el vigilante no lo relanza.

USB en Windows: el Galleon 100 SD (Corsair `1b1c:2b18`, interfaz 0) es un HID estándar con el driver de clase de Windows:
**no hace falta WinUSB ni Zadig** (y no hay que ponerlo: rompería Elgato e iCUE). hidapi da una entrada por colección
HID; el adaptador prueba cada candidato hasta que uno abre.

## Pruebas
`node --test galleon-*.test.mjs tools/galleon-player/*.test.mjs`. `galleon-usb.test.mjs` arranca el adaptador real con
USB, Chrome y sharp falsos (`test-fakes/`): enchufar/desenchufar en caliente, cesión a Elgato, dos equipos (sólo emite el
que tiene el teclado), segunda copia, jingle por Chrome y parada limpia. El USB real sólo se prueba con el teclado.
