# Contrato común de player móvil admira.tv

Estado: **borrador de contrato v1** · 12-dic-2026 · Consejo de Silicio (Lucas) · sólo documento, sin cambios de código en ningún player.

Este documento fija **lo que debe hacer cualquier player móvil de admira.tv** (iPad, iPhone, Android, Watch) y **mide a cada
motor actual contra ese contrato**. La base es el contrato del player nativo de iPad
([`admira-player-ipad/docs/contrato-player.md`](https://github.com/csilvasantin/admira-player-ipad/blob/main/docs/contrato-player.md)),
que a su vez replica `canal.html`. Cada afirmación de esta página se ha comprobado contra el código de cada repo; donde un motor
**no** cumple, se marca como **divergencia**.

## 0. Qué se ha leído (versiones exactas)

| Motor | Repo · ruta | Revisión leída | Id de paquete |
|---|---|---|---|
| iPad (referencia) | `csilvasantin/admira-player-ipad` (SwiftUI + AVPlayer; `Sources/AdmiraPlayerCore` + `App/`) | `edbbe35` (24-nov-2026), v2.0.0 | `tv.admira.player.ipad` (universal iPhone+iPad, `TARGETED_DEVICE_FAMILY "1,2"`) |
| iPhone | `csilvasantin/admira-tv` · `tools/apple-watch-player/`, target `AdmiraPhonePlayer` | `67a69a41` (main), «Admira TV» 1.0 | `tv.admira.tv` (antes `com.admira.tv.phoneplayer`, equipo personal) |
| Watch | mismo directorio, target `AdmiraWatchPlayer` (mismo código, `#if os(watchOS)`) | `67a69a41` | `com.admira.tv.watchplayer` (instalación de desarrollo) |
| Android nativo | `csilvasantin/admira-player-android` (Kotlin + Media3 + Compose) | `7bc5bd0` = punta de `jensen/fold-wifi-dns` (PR #3, v1.1.4; incluye PR #1 y #2). `main` sólo tenía el esqueleto cuando se leyó | `tv.admira.player` (minSdk 26, targetSdk 35) |
| Legado | `admiranext-player-ios`, `admira-player/android`, `admira-signage-app`, `admira.tv/fold.html`, `admira-watch-player` | ver §10 | ver §10 |

Backend común (producción): `https://admira.tv/api/playlist`, `/api/playout`, `/api/wall`, `/api/device-state`;
`https://api.admira.store/` (`/stock/list`, `/grid/day`, `/locations/cmd`, `/locations/mode`, `/signage/now`, `/signage/shot`, `/screen/cache`, `/emit`);
`https://brain.digitalavatar.ai/` (`/locations/cmd`, `/control/cmds`, `/control/ack`, `/control/playlist`, `/sync/state`);
`https://stock.admira.store/stock/index.json`; `https://xpl.admira.store/playlists`.

Leyenda de la tabla de paridad: **sí** = hecho como el contrato · **parcial** = hecho de otra forma o a medias · **no** = no existe.

---

## 1. Identidad de la pantalla

| Dato | Contrato | Divergencias |
|---|---|---|
| `screen` | id `^[a-z0-9][a-z0-9-]{1,79}$` (`cleanScreen` de `functions/api/playlist.js`) | Android la limpia con `[^a-z0-9-]` y sólo exige ≥ 2 caracteres (`Motor.cambiarPantalla`); el Watch es fija (`Device.swift`: `apple-watch-ultra`) |
| `circuit` | `?circuit=`; si falta, la pantalla sin `-mupi`. Se manda a `/api/playlist` sólo si difiere de la pantalla | **Sólo el iPad lo implementa** (`Configuracion.circuitoPorDefecto`). iPhone, Watch y Android no tienen circuito |
| `name` / `locName` | nombre legible; vacío → circuito | iPad: ajuste; iPhone/Watch: `Device.model` fijo; Android: no informa |
| `machine` | `?machine=` / `-admira.maquina` | iPad: sí; iPhone: fijo `iPhone`; Watch: fijo `AppleWatch`; Android: no |
| `producer` | `p-<uuid>` persistente | iPad: `admira.productor`; iPhone/Watch: fijos `iphone-native` / `apple-watch-native`; Android: no |
| Cómo se fija | argumento de lanzamiento, MDM, ajuste local | iPad: `-admira.pantalla`, config. gestionada MDM `pantalla`, o lo guardado (`App/Ajustes.swift`); iPhone: `-admira.screen` o hoja «Vincular pantalla» (`Pairing.swift`); Android: extra `admira.pantalla` (por defecto `fold-carlos-pruebas`) o panel de servicio |

**Regla del contrato:** un player **nunca** debe presentarse como la pantalla de una persona. Sin identidad vinculada arranca en **modo demo**
(§8). Una pantalla de la flota la elige un operador, no el binario.

## 2. Lecturas (endpoints, ritmo y parámetros)

| Qué | Contrato (referencia iPad = canal.html) | iPhone / Watch | Android |
|---|---|---|---|
| «Por defecto» | `GET admira.tv/api/playlist?screen=&[circuit=]&w=&h=&lang=&player=1&_=` cada **30 s**; conserva lo último bueno si falla | `?screen=` **a secas**, cada **12 s** (`PlayerClient.refreshPlaylist`): no manda `w`, `h`, `lang` ni `player=1` | `screen,w,h,lang=es,player=1,_` cada 30 s; sin `circuit`; `lang` fijo `es` (`Modelos.kt`, `Motor.leer`) |
| Parrilla | `GET api.admira.store/grid/day?screen=` cada 60 s | **no** | **no** |
| Stock | `GET api.admira.store/stock/list?limit=300` cada 30 s | `stock.admira.store/stock/index.json` cada 60 s, sólo para piezas dirigidas por etiqueta (`refreshStock`) | `stock.admira.store/stock/index.json` sólo como respaldo si «Por defecto» está vacío y para `tag-` |
| Playout | `GET admira.tv/api/playout?screen=` cada 12 s (+ `/locations/mode`) | `api/playout` cada **2,5 s**; sólo usa `power`, `item`, `variants`; **no** usa `mode`, `group`, `tile` ni `/locations/mode` | **no** |
| Pared | (el mural llega por `/api/playout` `extended`) | `GET admira.tv/api/wall?screen=` cada 5 s (grupos `trio`, `iphone-galleon` **cableados en `Wall.swift`**) | **no** |
| Sincro | `brain.digitalavatar.ai/sync/state` + `/control/playlist` cada 30 s | reloj de servidor (`serverNow` de `/api/playout` con la muestra de menor RTT) | NTP `time.google.com` cada 5 min + `dur` de las playlists de `xpl.admira.store` |
| Playlists xpl | — | — | `GET xpl.admira.store/playlists` (extra `admira.playlist`) |

Formas de respuesta, como en el contrato del iPad §2: `/api/playlist` → `{ok, draft:{items,rev,…}, auto:[…]}`; cada pieza
`{id, stockId, title, lane, seconds 2…600, asset, assetType:"video"|"audio"|"image", tags}`; pantalla mal formada → `400 bad_screen`.
Una pantalla bien formada pero desconocida devuelve borrador vacío (comprobado en vivo con `admira-tv-demo`: `ok:true`, borrador con nombre «Admira TV · demo (App Store)»).

## 3. Orden de emisión (capas)

El contrato son las **siete capas** de `rebuild()` (Xtore › mural › hashtag del mando › «Por defecto» › sincro › Stock con parrilla), con la
decisión de `functions/api/_emision.js` (`decide()`). Sólo el iPad las implementa (`OrdenDeEmision.swift`, comprobado con 38 escenarios en `Tests/…/ParidadTests.swift`).

| Motor | Qué hace de verdad |
|---|---|
| iPad | las 7 capas + parrilla entrelazada cada 4 piezas (o 50/50 sola) |
| iPhone / Watch | **calendario propio**: port de `assets/galleon-schedule.mjs` (`Schedule.swift`): playlist propia + `auto` + piezas del Stock etiquetadas para la pantalla (`#iphone`, `#applewatch`…), emparejadas H·V (`pairPlaylist`) sobre el reloj de servidor. Sin parrilla, sin Xtore, sin capas |
| Android | «Por defecto» (+`auto`) o playlist xpl; si está vacío, Stock (#default › resto, **sin** el cortafuegos por procedencia del contrato y sin límite de 50); `tag-<lista>` filtra el Stock; sincro propia (§4) |

## 4. Sincronía entre pantallas

Contrato: línea de tiempo común `pos = (ahora + desfase) mod total`, con el **máster de brain** (`/sync/state`, ranura 20 s) y tema/líder
(`/control/playlist`). **Hay tres relojes distintos** y no son intercambiables:

| Motor | Fuente del reloj | Fuente de la lista | Fichero |
|---|---|---|---|
| iPad | `serverNow` de brain (`/sync/state`) | máster global › tema `<pantalla>-tema` › lista del líder | `LineaDeSincro.swift`, `Orquestacion.swift` |
| iPhone / Watch | `serverNow` de `/api/playout` (NTP de menor RTT, caduca a 10 min) | su calendario (§3) | `PlayerClient.adoptClock` |
| Android | NTP `time.google.com` (mediana; persistido; corrección ±15 ms) | playlist xpl con `dur` redondeado arriba | `RelojComun.kt`, `Motor.puntoSincro` |

**Divergencia crítica:** un iPad y un Android sobre «la misma playlist» **no** emiten lo mismo en el mismo instante, porque no comparten reloj
ni lista. Para que dos aparatos distintos queden sincronizados hay que fijar **un solo** reloj y **una sola** fuente de lista (propuesta en §11).

## 5. Comandos y acuses

### 5.1 Transporte

| Cola | Contrato | iPad | iPhone / Watch | Android |
|---|---|---|---|---|
| `/locations/cmd?id=&since=` | dos colas (circuito y pantalla), 3 s (10 s tras ~2 min), primer sondeo sólo fija `since`, hosts `api.admira.store` y `brain.digitalavatar.ai` | sí (`Mando.swift`, `MandoDelPlayer.swift`) | **no** | **parcial**: sólo la cola `id=<pantalla>`, cada 1,5 s, dos hosts; el primer sondeo **sí ejecuta la última orden vigente** (en silencio si tiene más de 10 s); el contrato dice que lo encolado antes de arrancar no se ejecuta |
| `/control/cmds` (mando por pantalla, con alta `Device <cred>`) | 2,5 s; acuse `POST /control/ack`; credencial en llavero | sí | **no** | **no** |
| `/api/device-state` | (no es parte del contrato de flota: puente de gemelo) | no | sí: `GET` cada 2 s + latido `POST` cada 10 s; órdenes del gemelo `toggle`/`next`/`prev` con `nonce` | no |

Acuse de la cola: `POST …/locations/cmd/ack {id, screen, cid, action, status:"executed"|"failed", queuedAt}`. El iPad lo persiste y reintenta;
Android lo envía una vez y no lo reintenta (`Motor.acusarCola`); `ignored` no se envía en ninguno.

### 5.2 Catálogo de órdenes

| Orden | iPad | iPhone / Watch | Android |
|---|---|---|---|
| `standby`, `blackout`, `apagar`, `stop`, `off`; `resume`, `wake`, `encender`… | sí, **standby guardado** tras reinicio | no (sólo `power:"off"` de `/api/playout`) | sí (+ `pantalla-off`/`pantalla-on`); **no** se guarda |
| `next` `prev` `first` `last` `goto-<n>` `pause` `play` `seek-<s>` | sí | sólo `toggle`, `next`, `prev` y sólo desde el gemelo | **no** (sólo gestos táctiles locales) |
| `mute` `unmute` `volume` `audioon`… | sí | no | parcial: `sonido-on/off` (alias `audioon`, `audiooff`), persistido |
| `tag-<lista>` / `tag-` | sí, guardado, no caduca | no | sí (+ alias `creel-` ⇒ `personaje:`); guardado en `liveTag`; usa `index.json`, no `/stock/list` |
| `reload`, `hardreload`, `info`, `hud`, `fit-*` | sí | no | no |
| `modo <m>`, `sincro`, `local`… | sí | no | no |
| `<orden>@<epochMs>` (arranque programado) | no | no | **sí** (`Ordenes.partir`, extensión Android: arranque simultáneo con reloj NTP) |

Orden desconocida: el contrato dice acusar `failed` por la cola e `ignored` por `/control/cmds`. Android devuelve `ignored` y **no acusa**.

## 6. Informes y telemetría

| Informe | Contrato | iPad | iPhone / Watch | Android |
|---|---|---|---|---|
| Ahora en antena | `POST api.admira.store/signage/now` al empezar cada pieza + latido 60 s; `standby:true` apagada | sí | **parcial**: `POST admira.tv/api/device-state` cada **10 s**, que el servidor reenvía a `/signage/now` | **no** |
| Playlist efectiva | `POST brain/control/playlist` si cambia la firma | sí | no | no |
| Inventario de caché | `POST /screen/cache` | sí | no (sólo `health.cache {local,pending,playingLocal}` en el latido) | no |
| Proof-of-play | `POST /emit` | sí | no | no |
| Captura | `POST /signage/shot` (JPEG 640 px, ≤150 KB, cada 25 s) | sí | no | no |
| `device.software.player` + User-Agent | `AdmiraNeXT iPad Player (nativo)` + `AdmiraNeXTiPadPlayer/<v>` | sí | `Admira TV · <modelo>`; User-Agent por defecto de URLSession | sólo User-Agent `AdmiraPlayer-Android/<v>` en HTTP; sin informe |

**Hallazgo verificado (código y consulta en vivo de sólo lectura):** `functions/api/device-state.js` sólo acepta las pantallas del catálogo
`DEVICES` de `assets/apple-watch-sync.mjs` (`apple-watch-ultra`, `iphone-pro-max`, `samsung-fold`). Cualquier otra responde `404 {"error":"screen"}`
(`GET /api/device-state?screen=<desconocida>` → 404; `?screen=iphone-pro-max` → 200). Por tanto, un «Admira TV» de tienda **vinculado a cualquier pantalla de cliente
no emite latido ni recibe órdenes** aunque el código lo intente. Hoy el iPhone de tienda sólo está completo para la pantalla `iphone-pro-max`.

Cuerpo de `/signage/now` y demás: igual que en §6 del contrato del iPad (sin cambios).

## 7. Caché sin red y códecs

| Punto | Contrato | iPad | iPhone / Watch | Android |
|---|---|---|---|---|
| Disco primero | pieza **entera** antes de emitir; salta a la siguiente que esté; arranque en frío «DESCARGANDO CONTENIDOS» | sí (`CacheDeMedios.swift`, LRU 4 GiB, reanuda) | **parcial**: baja de a una a `Library/Caches/admira-media`, pero emite desde la red mientras baja; purga lo que sale de la playlist; sin LRU ni reanudación (`MediaCache.swift`) | **parcial**: de a una, la más pequeña primero (`Range: bytes=0-0`), reanuda con Range, LRU 4 GiB; **en frío emite en streaming** mientras baja (`Cache.kt`) |
| Sin red | lo último bueno en disco | sí | sí: `admira-player-state.json` (playlist, plan, desfase) | sí: `cola.json`, última pieza, reloj NTP persistido, extra `admira.simularsinred` para probar |
| Respuesta de `/stock/asset/<id>` | siempre 206 y 404 a HEAD: tratar como descarga completa | sí | descarga con `URLSession.download`; exige 200 (**un 206 se rechaza**: `guard code == 200`) | acepta 200..299 y reanuda con 206 |
| H.264 / AV1 / WebM | variante `asset-h264.mp4` (HEAD en `stock.admira.store`), descarte informado (`lastReason`) | sí | **no**: el error del vídeo se enseña sobre el póster | **no** (ExoPlayer decide) |
| Interactivos | la v1 los salta | los salta | sólo `video`/`image` | los salta (`emitible`) |
| Duración de imagen | 9 s (o la ranura) | sí | ranura de la playlist | `seconds` o 10 s |

Hallazgo: `MediaCache.next()` del iPhone rechaza todo lo que no sea `200`. El contrato del iPad (§5) documenta que `api.admira.store/stock/asset/<id>`
responde **siempre 206**; las piezas del feed `/stock/list` **no** se descargarían en el iPhone. Hoy el iPhone sólo usa URLs `asset` de la playlist y
`stock.admira.store`, por eso no se ha notado; si se unifica con el feed, hay que aceptar 206.

## 8. Orientación, kiosko, demo y vínculo

| Punto | Contrato | iPad | iPhone | Watch | Android |
|---|---|---|---|---|---|
| Orientación | la pieza se muestra `contain` sin recortar; el giro es del sistema | Portrait+Landscape (iPad: las 4); no elige variante H/V | **sólo Portrait** (`Info-iOS.plist`); elige la variante por pareja H·V | esfera 410×502 | `fullSensor`; **elige la variante** vertical/horizontal por etiquetas o tamaño medido (`Motor.clase`), y corta si es la contraria |
| Pantalla siempre encendida | sí | `isIdleTimerDisabled` | `isIdleTimerDisabled` (`AdmiraWatchPlayerApp.swift`) | Always-On (`WKSupportsAlwaysOnDisplay`) | `showWhenLocked`/`turnScreenOn`, inmersivo, `startLockTask` si el MDM lo permite |
| PIN de servicio | PIN 4–8 cifras (SHA-256 con sal; 5 fallos ⇒ 5 min, hasta 1 h) | sí (`CerrojoDeServicio.swift`, `docs/kiosko.md`) | **no**: pulsar 1 s abre «Vincular» sin PIN | no aplica | **no**: mantener laterales 1,5 s abre el panel (cambiar pantalla) sin PIN |
| Acceso guiado / app única | documentado | sí (restricción propia «Panel de servicio de Admira», ASAM) | sólo manual (README: Acceso guiado) | no existe | `startLockTask` si MDM |
| Demo sin cuenta | requisito de App Store 2.1 | no | **sí**: sin vincular emite `admira-tv-demo`, no late ni obedece | no | no |
| Vincular pantalla | por MDM, argumento, o primer arranque con validación en `/grid/screens` | sí | **sí**: código de pantalla, `Pairing.clean` | fija | cambio manual de pantalla |
| Modos de negocio propios | — | cola Starbucks (`gestorColas`, opt-in) | — | — | **kiosco ecommerce** Casas (tienda WebView, inactividad 60 s, pasarelas) |

## 9. Telemetría de dispositivo y privacidad

- Ningún motor lleva secretos en el binario salvo la credencial de `/control/device/enroll` del iPad, que va en el **llavero** (nunca en UserDefaults ni en el latido).
- El iPhone declara en el latido: pantalla, modelo, versión del sistema, idioma, zona horaria, batería, estado de caché (etiquetas «Diagnóstico» y «Interacción con el producto», sin vincular a la persona: `appstore/app_privacy_details.json`). En modo demo no sale nada.
- `ITSAppUsesNonExemptEncryption = false` (sólo HTTPS del sistema). Android: `usesCleartextTraffic="false"`, sólo permisos `INTERNET` y `ACCESS_NETWORK_STATE`.
- Android liga el proceso a la Wi-Fi/datos y no a la VPN (`RedDirecta.kt`), para evitar el fallo de DNS de MagicDNS: **solución propia de Android sin equivalente en iOS**.

## 10. Legado (qué es y qué se hace con él)

| Repo | Qué es (comprobado) | Destino |
|---|---|---|
| `admiranext-player-ios` | envoltorio WKWebView de `canal.html`; mismo id `tv.admira.player.ipad` que el nativo (el nativo lo sustituye en el dispositivo) | congelado; no tocar |
| `admira-player` (iOS `AdmiraApple`, `android/`) | WKWebView; `android/` = `tv.admira.signage` (Kotlin con WebView sobre `canal.html?embed=mupi`; versión `AdmiraNeXTv.2026.15.08.r16`) | congelado; sólo para equipos sin player nativo |
| `admira-signage-app` | Android WebView DOOH `com.admira.signage` (cámara, geolocalización, guardia nativa) | congelado |
| `admira.tv/fold.html` | web app instalable del Samsung Fold (`samsung-fold`) con service worker (pseudostreaming, offline) sobre `apple-watch-player.mjs` | se retira cuando el Android nativo cumpla el contrato |
| `admira-watch-player` | primer reloj (12-nov): mando del show PortAventuraNeXT + `xpl.admira.store`; **no** es el player de flota | congelado; el Watch vivo es `tools/apple-watch-player` |
| Admirito (`csilvasantin/tool`, `android/`, `ios/`) | app de incidencias para técnicos (Yokup); **no contiene reproductor** (sin ExoPlayer ni AVPlayer) | fuera del contrato |

## 11. Contrato común: lo que TODO player móvil debe cumplir

Niveles: **M** = mínimo para estar en la flota · **R** = requerido para llamarse «player oficial» · **O** = opcional.

| # | Requisito | Nivel | Base |
|---|---|---|---|
| 1 | Identidad `screen`/`circuit`/`machine`/`producer` persistente; sin vincular = demo | M | §1, §8 |
| 2 | `GET /api/playlist` con `screen`, `circuit` (si difiere), `w`, `h`, `lang`, `player=1`; conservar lo último bueno | M | §2 |
| 3 | Orden de emisión: al menos «Por defecto» + `auto` + Stock con el cortafuegos; ideal las 7 capas | M (2 capas) / R (7) | §3 |
| 4 | `/grid/day` entrelazada | R | §3 |
| 5 | `/api/playout` + `/locations/mode` cada 12 s | R | §2 |
| 6 | **Un solo reloj de sincro** (brain `serverNow`) y **una sola lista** (máster › tema › líder) | R | §4 |
| 7 | `/locations/cmd` (circuito + pantalla), cursor, dos hosts, acuse persistido | M | §5 |
| 8 | `/control/cmds` con credencial de llavero | R | §5 |
| 9 | Catálogo mínimo de órdenes: standby/resume, next/prev/goto, pause/play, mute/volume, tag-/tag, reload, info, hud | M (standby/resume/tag) / R (resto) | §5.2 |
| 10 | `POST /signage/now` (pieza + latido 60 s, standby) con `device.software.player` y User-Agent propios | **M** | §6 |
| 11 | `/control/playlist`, `/screen/cache`, `/emit` | R | §6 |
| 12 | `/signage/shot` | R | §6 |
| 13 | Disco primero entero, LRU, reanudación, **aceptar 206**, arranque en frío con progreso | R | §7 |
| 14 | Variante H.264 y descarte informado de AV1/WebM | R | §7 |
| 15 | PIN de servicio y pantalla siempre encendida | R | §8 |
| 16 | Modo demo sin identidad (obligatorio si la app es pública en una tienda) | M en tienda | §8 |
| 17 | Cada release lleva el sello `v.DD.MM.AAAA.rN.HH:MM` además de la versión numérica | R | `docs/despliegue.md` del iPad |
| 18 | Pruebas de conformidad contra los **mismos fixtures** (`Tests/AdmiraPlayerCoreTests/Fixtures/` del iPad) | R | §12 |

## 12. Tabla de paridad (funciones × motores)

Referencias abreviadas: **iPad** = `admira-player-ipad` · **iPhone/Watch** = `admira-tv/tools/apple-watch-player/AdmiraWatchPlayer/` · **Android** = `admira-player-android/app/src/main/java/tv/admira/player/` (rev. `7bc5bd0`).

| Función | iPad | iPhone (tv.admira.tv) | Android nativo | Watch |
|---|---|---|---|---|
| Identidad screen/circuit/machine/producer | **sí** · `Configuracion.swift`, `App/Ajustes.swift` | parcial · `Pairing.swift`, `Device.swift` (sin circuito; machine/producer fijos) | parcial · `Motor.kt` (sólo screen) | parcial · `Device.swift` (todo fijo) |
| Vínculo / alta de pantalla | **sí** · reto `/control/device/enroll`, `ValidadorDePantalla.swift` | parcial · código manual `Pairing.link` | parcial · panel de servicio, sin validar | no |
| Modo demo sin vincular | no | **sí** · `Pairing.swift`, `LinkView` | no | no |
| `/api/playlist` con `w,h,lang,player,circuit` | **sí** · `Configuracion.peticionPlaylist` | parcial · sólo `screen` (`PlayerClient.swift`) | parcial · sin `circuit` (`Modelos.kt`) | parcial (= iPhone) |
| `/grid/day` + parrilla entrelazada | **sí** · `OrdenDeEmision.swift` | no | no | no |
| Stock `/stock/list` + cortafuegos | **sí** | no (sólo etiquetadas, `index.json`) | parcial (`index.json`, sin cortafuegos ni tope 50) | no |
| `/api/playout` + `/locations/mode` | **sí** · `Orquestacion.swift` | parcial · sólo `power`/`item`/`variants` | no | parcial (= iPhone) |
| Las 7 capas de `rebuild()` | **sí** · 38 escenarios en `ParidadTests` | no · calendario propio `Schedule.swift` | parcial · 2 capas + xpl | no |
| Sincro con reloj común | **sí** · brain `/sync/state` | parcial · `serverNow` + `/api/wall` | parcial · NTP + xpl (`RelojComun.kt`) | parcial (= iPhone) |
| Mural extendido (tesela) | **sí** · `/api/playout` `extended` | parcial · `Wall.swift` cableado (`trio`, `iphone-galleon`) | no | parcial (= iPhone) |
| Elige variante H/V | no (giro de iPadOS) | parcial · `pairPlaylist`, sólo vertical | **sí** · `Motor.clase` | parcial |
| `/locations/cmd` + acuse | **sí** · `Mando.swift` | no | parcial · `Motor.sondearCola` (1 cola, sin reintento) | no |
| `/control/cmds` + credencial | **sí** | no | no | no |
| Órdenes de transporte remotas | **sí** · `Ordenes.swift` | parcial · `toggle/next/prev` por `/api/device-state` | parcial · standby, sonido, `tag-` | parcial (= iPhone) |
| Hashtag del mando (`tag-`) | **sí** | no | **sí** (+ alias `creel-`) | no |
| Arranque programado `@epochMs` | no | no | **sí** · `Ordenes.kt` | no |
| Latido `/signage/now` | **sí** · `Informe.swift` (60 s) | parcial · vía `/api/device-state` (10 s, sólo 3 pantallas) | **no** | parcial (= iPhone, sólo `apple-watch-ultra`) |
| `/control/playlist`, `/screen/cache`, `/emit` | **sí** | no | no | no |
| `/signage/shot` | **sí** · `Captura.swift` | no | no | no |
| Disco primero + LRU + reanuda | **sí** · `CacheDeMedios.swift` | parcial · `MediaCache.swift` | parcial · `Cache.kt` (streaming en frío) | parcial (= iPhone) |
| Funciona sin red | **sí** | **sí** · `admira-player-state.json` | **sí** · `cola.json`, reloj persistido | **sí** |
| Acepta 206 de `/stock/asset` | **sí** | **no** (exige 200) | sí | no |
| Variante H.264 / descarte AV1-WebM | **sí** · `FormatoDeMedio.swift` | no | no | no |
| PIN de servicio | **sí** · `CerrojoDeServicio.swift` | no | no | no aplica |
| Siempre encendida / modo cartelera | **sí** · `Kiosco.swift` | sí · `isIdleTimerDisabled` | sí · `MainActivity.kt` | parcial (Always-On) |
| Sonido configurable | **sí** | no (latido `muted:true` fijo) | sí · `silencio` persistido | no |
| Modo kiosco ecommerce | no | no | **sí** · `TiendaEnKiosco.kt`, `Kiosco.kt` | no |
| Cola Starbucks (`gestorColas`) | **sí** (opt-in) | no | no | no |
| Pruebas automáticas | **sí** · 19 ficheros en `Tests/AdmiraPlayerCoreTests` | no hay carpeta de pruebas | parcial · 3 ficheros (`Etiquetas`, `Kiosco`, `Ordenes`) | no |
| Distribución actual | TestFlight/desarrollo · `docs/despliegue.md` | App Store pública «Admira TV» 1.0; **404 en la UE** (DSA rechazado, `appstore/unlisted.md`) | APK de depuración; sin ficha en Google Play | instalación de desarrollo (caduca) |

## 13. Los cinco huecos de paridad (resumen)

1. **Android no informa de nada** (ni `/signage/now`, ni `/screen/cache`, ni `/emit`, ni `/signage/shot`): no aparece en «Qué emite» ni deja proof-of-play.
2. **Tres relojes de sincro incompatibles** (brain en iPad, `serverNow` en iPhone/Watch, NTP+xpl en Android): dos tipos de aparato no pueden quedar en sincro entre sí.
3. **El iPhone de tienda sólo habla con 3 pantallas**: `/api/device-state` rechaza (404) cualquier otra; sin `/locations/cmd`, sin acuses y sin `tag-`, una pantalla de cliente no se puede controlar.
4. **Sólo el iPad tiene las siete capas** (parrilla, playout, modo remoto, Xtore, mural); iPhone/Watch tienen calendario propio y Android dos capas.
5. **Seguridad y robustez móvil**: sólo el iPad tiene PIN, captura, H.264 de respaldo y suite de conformidad; iPhone y Android abren el panel de servicio sin PIN y no aceptan/descartan AV1-WebM.

## 14. Recomendación: qué app de iPhone es la oficial

| Opción | A favor | En contra |
|---|---|---|
| **A · «Admira TV» (`tv.admira.tv`, tienda)** | Ya está en App Store (id 6840447851), con ficha ES/EN, demo y vínculo; privacidad y capturas listas | **404 en la UE** hasta verificar comerciante (DSA); sólo iPhone; motor distinto (calendario propio); sin PIN, sin `/locations/cmd`, sin captura, sin H.264; `/api/device-state` sólo sirve a 3 pantallas |
| **B · player nativo universal (`tv.admira.player.ipad`)** | Cumple el contrato completo; **universal**: ya corre en iPhone; mismo registro de App Store Connect y el mismo equipo; ya lo usan los iPhone de flota `iphone-mupi` e `iphone17-mupi`; PIN, mando, telemetría, captura, pruebas | No tiene modo demo ni «Vincular» sin MDM (necesarios si se publica abierto); distribución actual por TestFlight (las builds **caducan a los 90 días**) o desarrollo; orientación libre, no el «solo vertical» del iPhone |
| **C · build de desarrollo (`com.admira.tv.phoneplayer`)** | Útil para probar en cable | Equipo personal (firma de 7 días), no distribuible; descartar como oficial |

**Recomendación: B como motor oficial** (único contrato, una sola base de código y de pruebas), **sin mover la ficha de A**.

Razonamiento: el trabajo pendiente de B es pequeño y conocido (demo + vincular + validación de pantalla), mientras que el de A es todo el contrato
(§13, huecos 1–5). Además A no puede llegar al cliente europeo mientras el comerciante siga sin verificar, y eso bloquea a **cualquier** app pública del equipo, también a B si se publica abierta.

### Plan de migración para «igualar los teléfonos» (sólo cuando Carlos dé la orden)

0. **Ahora, sin tocar aparatos:** este contrato, inventario de teléfonos por pantalla (`iphone-mupi`, `iphone17-mupi`, `iphone-pro-max`, `fold-carlos-pruebas`…) y qué app lleva cada uno. **Decisión de Carlos:** verificar el comerciante (DSA) en App Store Connect; confirmar que B es la oficial.
1. **Código (rama aparte, sin publicar):** llevar a B el modo demo y «Vincular pantalla» de A (`Pairing.swift`, `LinkView`) y la playlist `admira-tv-demo`; aceptar 206 también donde falte; fijar los fixtures del iPad como suite de conformidad.
2. **Servidor (admira-tv):** dejar `/api/device-state` sólo para los gemelos; el latido de flota ya va a `/signage/now` desde B. Alternativa a estudiar: generalizar el catálogo `DEVICES` si se quiere gemelo para más teléfonos.
3. **TestFlight interno** de B (build con sello) y prueba con **un** teléfono elegido por Carlos y con su orden explícita. Evidencia: captura real de `/emision/` con la pantalla viva, `standby`/`resume` acusados y `tag-`.
4. **Resto de iPhone:** instalar B sobre el mismo id (sustituye al envoltorio y conserva la pantalla por MDM o `-admira.pantalla`); avisar de que TestFlight caduca a los 90 días; decidir canal permanente (App Store pública tras DSA, Unlisted o MDM).
5. **Android:** llevar el nativo a `main`, firmar y cerrar los huecos 1, 2 y 5 (telemetría, reloj de brain, PIN) con las pruebas de conformidad; después retirar `fold.html`.
6. **«Admira TV» 1.0 (A):** mantener como app de demostración y enlace público hasta que B esté en tienda; después, o se reconvierte en 1.1 con el núcleo de B (misma ficha), o se retira. **No** borrar nada sin la orden de Carlos.

Riesgos: (a) la DSA bloquea cualquier publicación en la UE; (b) TestFlight caduca; (c) `tv.admira.player.ipad` sustituye el envoltorio en el aparato y borra su configuración, por eso se prueba con un teléfono antes de hacerlo en flota.

## 15. Cómo se ha comprobado

- Lectura del código de cada repo en la revisión de la tabla §0 (sin cambios en ninguno).
- Consultas **sólo de lectura** a producción: `/api/device-state?screen=<desconocida>` (404 `screen`) y `?screen=iphone-pro-max` (200); `/api/playout?screen=admira-tv-demo` (200, `autonomous`); `/api/playlist?screen=admira-tv-demo&player=1` (200); `/locations/cmd?id=<desconocida>&since=0` (200, sin órdenes); `/api/wall?screen=iphone-pro-max` (200, grupo `iphone-galleon`, modo `sync`).
- No se ha instalado, abierto ni controlado ningún aparato ni ordenador; no se ha ejecutado ninguna orden contra la flota.
- Lo que **no** se ha podido comprobar sin aparato: comportamiento real de reproducción en cada motor, y si TestFlight está afectado por la DSA.
