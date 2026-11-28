# Apple Watch Ultra · player de admira.tv (misión «Apple Watch Ultra Digital Twin», 22-nov-2026)

El Apple Watch Ultra de Carlos es un player más de la flota: pantalla **`apple-watch-ultra`** (esfera 410 × 502). Emite su
playlist propia anclada al reloj del servidor, **la misma que pinta el gemelo 3D** de
<https://www.ainimation.studio/digital-twins/apple-watch-ultra/>, así que el reloj real y el virtual van a la par sin hablarse.
Entre ellos sólo cruzan **órdenes** (gemelo → reloj) y **telemetría** (reloj → gemelo) por `/api/apple-watch-state`.

| Pieza | Dónde | Qué hace |
|---|---|---|
| `/apple-watch` (`apple-watch.html` + `assets/apple-watch-player.mjs`) | admira.tv | Player web de la esfera: playout manda; en autónomo, playlist propia + etiquetadas `apple-watch-ultra` + dirigidas por la API (`assets/galleon-schedule.mjs`), vertical en la esfera. Se suscribe el gemelo por postMessage (`admira:watch:subscribe` / `control` → `frame`). |
| `functions/api/apple-watch-state.js` | admira.tv (D1 `PROGRAMACION_DB`) | `GET` telemetría (< 30 s) y orden vigente; `POST` orden del gemelo (mismo origen + sesión con permiso de reproductor, 202 + nonce, 30 s); `POST` telemetría del reloj (`role: apple-watch`): se reenvía a `api.admira.store/signage/now` (latido en la flota, concesión de productor) y, sólo si la flota la acepta, se guarda. La respuesta trae la orden pendiente. |
| Esta app (`AdmiraWatchPlayer`) | reloj físico | Mismo horario que el player web (`Schedule.swift` es el port de `galleon-schedule.mjs`), late cada 10 s, lee órdenes cada 2 s y las aplica con háptica; toque = pausa/reanuda, Digital Crown = anterior/siguiente; cada gesto late al instante para que el gemelo lo siga. |
| Gemelo 3D | ainimation.studio | Modelo GLB de Blender (correa Ocean azul, puck USB-C), esfera con los fotogramas del player, corona/pantalla = pausa, rueda sobre la corona o botones = anterior/siguiente; la pieza se ilumina ámbar/verde según el eco del reloj. |
| Mando | https://admira.tv/mando.html?screen=apple-watch-ultra | Playlist propia del reloj (Importar #ID). Una pieza etiquetada `apple-watch-ultra` en el Stock entra sola. |

## Lo que puede y no puede el USB-C
El Apple Watch **no tiene puerto de datos**: el cable USB-C del Mac Studio sólo alimenta el puck de carga (así está en el
gemelo). El «puente» real es esta app: red Wi-Fi/LTE del reloj → admira.tv. Para instalarla, Xcode llega al reloj a través
del iPhone emparejado (cable al Mac o misma red), no por el USB-C del reloj.

## Compilar (Mac Studio, Xcode 27 · watchOS 10+)
1. `brew install xcodegen` (una vez).
2. `cd tools/apple-watch-player && xcodegen generate && open AdmiraWatchPlayer.xcodeproj`
3. Target **AdmiraWatchPlayer** → Signing & Capabilities: equipo **Admira**, «Automatically manage signing». Si quieres dejarlo
   fijo, copia `Config/Secrets.xcconfig.example` a `Config/Secrets.xcconfig` (ignorado) con tu `ADMIRA_TEAM_ID`.
4. Simulador: esquema AdmiraWatchPlayer → *Apple Watch Ultra 4 (49mm)* → ⌘R. Sin ventana ni foco:
   `xcodebuild -scheme AdmiraWatchPlayer -destination 'platform=watchOS Simulator,name=Apple Watch Ultra 4 (49mm)' CODE_SIGNING_ALLOWED=NO build`

## Instalar en el Apple Watch Ultra de Carlos (nada a tiendas)
1. En el reloj: Ajustes → Privacidad y seguridad → **Modo desarrollador** (reinicia el reloj).
2. iPhone emparejado conectado al Mac (cable o misma red): Xcode → Window → Devices and Simulators lista el reloj.
3. Destino = el Apple Watch → ⌘R. App **solo de reloj** (`WKWatchOnly`), sin app de iPhone. Firma de desarrollo: caduca a los 7 días
   (cuenta personal) o a la del perfil del equipo.
4. Para que la esfera se quede: Ajustes del reloj → General → Despertar pantalla → «Volver al reloj» tras 1 hora.
5. Desde el Mac sin Xcode abierto (reloj con Modo desarrollador y en la misma Wi-Fi): `xcodebuild -scheme AdmiraWatchPlayer
   -destination 'generic/platform=watchOS' -allowProvisioningUpdates -allowProvisioningDeviceRegistration DEVELOPMENT_TEAM=… build`,
   luego `xcrun devicectl device install app --device <UDID> …/AdmiraWatchPlayer.app` y `xcrun devicectl device process launch
   --device <UDID> com.admira.tv.watchplayer`. El túnel con el reloj sólo vive mientras tiene la pantalla encendida.

## El mismo player en el iPhone (target **AdmiraPhonePlayer**, iOS 17+)
Mismo código (`AdmiraWatchPlayer/`), bundle `com.admira.tv.phoneplayer`, pantalla `iphone-pro-max`. Navega deslizando
(derecha siguiente, izquierda anterior) y pausa con un toque. Consulta `/api/wall?screen=iphone-pro-max`: si el grupo
`iphone-galleon` está en `sync` (por defecto), emite su propia playlist a la vez que el Corsair Galleon, sin recortar
(Carlos, 23-nov-2026, t1377u: «sincronizados, no extendido»). El mural `trio` (reloj + iPhone + Fold) sigue existiendo
para el Fold; el espejo manda sobre ese mural en el iPhone. Lo que es de WatchKit vive tras `#if os(watchOS)`
(Device.swift, Navigation en ContentView). La primera vez, en el iPhone: Ajustes → General → VPN y gestión de
dispositivos → el perfil de desarrollador → **Confiar**. Hay que reinstalar la app para que deje de consultar sólo
`group=trio`.

**Vínculo (App Store, 28-nov-2026).** El iPhone ya no es `iphone-pro-max` por defecto: sin vincular arranca en **modo demo**
(playlist `admira-tv-demo`, sin latido ni órdenes del gemelo). La primera vez pregunta «Ver la demo» o «Vincular pantalla»;
después, mantener pulsado 1 s abre la misma hoja. Para el iPhone de Carlos: escribir `iphone-pro-max` en la hoja, o lanzar
con `xcrun devicectl device process launch --device <UDID> com.admira.tv.phoneplayer -admira.screen iphone-pro-max` (o el
mismo argumento en el esquema de Xcode). Publicación: [`appstore/README.md`](appstore/README.md).

## Pseudostreaming y sin internet (Carlos, 22-nov-2026)
- **Descarga previa**: cada pieza de la playlist se baja a `Library/Caches/admira-media` del aparato (`MediaCache.swift`,
  una descarga cada vez, lo que está en antena primero) y el player la reproduce desde el fichero local. La primera vez que
  una pieza aún no está bajada se emite desde la red mientras baja (en la esfera sale ⇣ en naranja); desde la siguiente
  vuelta va del disco. Lo que sale de la playlist se purga. El latido lleva `health.cache` {local, pending, playingLocal}.
- **Sin internet**: la app guarda en `Application Support/admira-player-state.json` la última playlist (propia, dirigidas y
  etiquetadas), el último plan del playout y el desfase del reloj de servidor; al arrancar sin red restaura eso y emite
  desde la caché con el reloj del propio aparato. Sin nada guardado y sin red, queda en autónomo con la playlist vacía.
- Comprobación desde el Mac: `xcrun devicectl device info files --device <UDID> --domain-type appDataContainer
  --domain-identifier com.admira.tv.phoneplayer --subdirectory Library/Caches/admira-media`.

## Etiquetas de destino (Carlos, 22-nov-2026)
Una pieza del Stock etiquetada `#applewatch` (o `apple-watch-ultra`, `#reloj`) entra en la playlist del reloj; `#iphone`
(o `iphone-pro-max`, `#maxpro18`) en la del iPhone; `#corsair` en la del Galleon; `#samsungfold8` (o `#fold`) en la del Samsung Fold. Misma tabla en `assets/galleon-schedule.mjs`
(`SCREEN_ALIASES`) y en `Schedule.swift` (`screenAliases`); la leen el player web y la app nativa del índice del Stock.

## Modo cartelera: el player por encima de todo (Carlos, 22-nov-2026)
- **iPhone**: la app desactiva el apagado automático de pantalla mientras está delante. Para que ningún aviso ni gesto la
  quite de en medio, como en una pantalla publicitaria: Ajustes → Accesibilidad → **Acceso guiado** (activar y poner código);
  con Admira TV abierta, pulsa tres veces el botón lateral → Iniciar. Eso bloquea notificaciones, botón de inicio y salida.
  Para salir: tres veces el botón lateral y el código. Además, un modo de concentración «No molestar» silencia los avisos.
- **Reloj**: la app declara `WKSupportsAlwaysOnDisplay`, así que al bajar la muñeca se queda delante atenuada (en ese
  estado watchOS congela el vídeo; vuelve al levantar la muñeca o tocar). Para que no vuelva a la esfera: Ajustes del reloj
  → General → Despertar pantalla → **Volver al reloj: tras 1 hora** (o «Siempre» para Admira TV en la lista de apps de esa
  misma pantalla). Los avisos los corta el modo «No molestar» del reloj (o el del iPhone, que se refleja). watchOS no deja a
  una app bloquear notificaciones ni quedarse en primer plano por sí misma; no hay Acceso guiado en el reloj.

## Límites conocidos
- Vídeo: en el reloj va en un `VideoPlayer` de AVKit dentro de la esfera (el toque es la pausa; en pausa se retira, porque
  saca sus controles, y queda el póster del Stock con el símbolo de pausa: watchOS no deja copiar el fotograma), y en el iPhone
  en un `AVPlayerLayer`. Si el aparato no decodifica el vídeo, la esfera enseña el error sobre el póster del Stock. Las
  imágenes van nativas.
- Sin secretos: el reloj no lleva clave. Quien tenga el reloj desbloqueado puede mover su playlist (igual que la rueda del Corsair).
- Un gesto en el reloj tarda hasta un ciclo de sondeo del player (2,5 s) en verse en el gemelo; una orden del gemelo, hasta 2 s en el reloj.
