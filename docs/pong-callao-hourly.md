# Pong Callao horario · #8604

ES: Pieza programada sobre la playlist convencional: cada hora, en el minuto elegido,
01V Palacio muestra Fondo Sur, 05V Fnac Fondo Norte y Philips 07 la partida completa.
Por defecto está desactivada, minuto 0, duración 180 segundos de reloj (incluye anuncios).
La capa se retira al terminar; la playlist de debajo sigue su curso. La Philips conserva
su fuente actual: no se emiten cambios HDMI, emparejamientos ni órdenes físicas.
Requiere que las tres pantallas estén ejecutando canal.html de esta entrega; si Philips
está en una entrada externa sin ese player, esta entrega no la cambia de entrada.

EN: Scheduled piece over the conventional playlist, every hour at the chosen minute.
01V Palacio displays South End, 05V Fnac North End and Philips 07 the full match.
Defaults: disabled, minute 0, 180 wall-clock seconds including point ads. The layer is
removed on expiry and the underlying playlist continues. No physical input switching
or source pairing is performed. All three screens must run this channel version;
a Philips on an external input without this player cannot be switched by this feature.

## Gestión / Management

- `/playlists/` → `Pong Callao · Horario / Schedule` → `/playlists/pong-callao/`.
- Login y permiso de administración para guardar o autorizar un player. La sesión
  de lectura no puede consultar esta configuración ni escribirla. API sin CORS público,
  con comprobación Origin en POST, respuestas privadas no almacenables.
- Login and management permission are required for writes/enrolment. Read-only visitor
  sessions cannot read or edit this schedule. No public CORS; POST checks Origin.
- En el navegador de cada pantalla: entrar como administrador, escoger su pantalla,
  pulsar «Autorizar este navegador», volver a su canal y cerrar la sesión humana si
  procede. Cookie HttpOnly/Secure de lectura limitada a esa pantalla, válida 30 días.
  Renovar antes de caducar; la cookie no cambia configuración. No se crean secretos
  en URL, JS o repositorio. Activar la programación después de autorizar los tres.
- On each screen browser, sign in as an administrator, choose its screen and enrol.
  Return to the channel; the human session can be closed. The read-only screen-scoped
  HttpOnly/Secure cookie lasts 30 days and must be renewed before expiry.
- Configurar con al menos dos minutos de antelación (propagación KV). Las pantallas
  consultan cada 15 s. La reproducción usa el reloj sincronizado del canal y un plazo
  independiente cada 100 ms / frame. Precisión visual sujeta a reloj, frames y suspensión
  del navegador. La ventana es [inicio, fin); no se reproduce una partida ya vencida.
- Configure at least two minutes ahead for KV propagation. Polling is every 15 seconds;
  the channel clock determines start/end, with independent 100ms/frame expiry checks.
  Suspended browsers finish immediately when execution resumes. Reboots join the
  remaining window, never replay an expired match.
- Si falla la red durante una partida, acaba al plazo conocido. Una configuración
  de más de 90 s no puede arrancar otra partida. 401/403 o desactivar retiran la capa
  en la siguiente consulta. Una orden manual de Pong cancela esta ventana horaria.
- If the network fails mid-match, the known deadline still applies. Config older than
  90 seconds cannot start a match. Disabling / 401 / 403 stops on the next poll. Manual
  Pong commands cancel the current scheduled window. No active scheduled mode is
  persisted; a command fence prevents old mirror commands restarting it after reload.
- Cada partida horaria empieza a cero en su propio epoch; conserva pausas y cartelas
  de anuncios por punto. Las partidas programadas son automáticas (sin QR / entradas
  humanas del partido manual de 10 minutos). El modo manual existente no cambia.
- Each hourly match starts from zero with its own epoch. Existing point ads/cards and
  pauses remain. Scheduled matches use automatic paddles; manual-match QR timelines
  are not mixed into this match. The existing manual mode remains available.

## Demo y revisión / Demo and review

`/demo/pong-callao/` está protegida por login en servidor, con textos ES/EN, fuera del
sitemap. Arranca sola tras tres segundos simulados, muestra 180 segundos a velocidad
12× y retorna a las tres playlists. Usa el motor real y el programador; no consulta
red ni manda órdenes a dispositivos. Acceso Win95: Inicio → Documentos → Demos →
«Pong Callao · cada hora / hourly» (PR complementario de admira.live).

The demo requires login, has ES/EN text, and is excluded from sitemaps. It uses the
real engine and scheduler with a 12× local timeline, never sending device commands.
The Win95 shortcut is included in the companion admira.live PR.

Validación CLI: programador, controlador real con DOM simulado para las tres pantallas,
180 s, fin, recarga, cruce de hora, cancelación, epoch y anuncios deterministas, login,
permisos, enrolamiento por pantalla, origen y compilación completa de Pages Functions.
No se han probado pantallas físicas ni conmutación HDMI y no se ha desplegado.

## Publicación y rollback / Release and rollback

Entrega en rama `trinity/8604-pong-hourly`, basada en `5ad5e50d`.
Tag previo `rollback/8604-pong-hourly-before` → `5ad5e50d`.
Win95: rama `trinity/8604-pong-hourly-demo`, tag
`rollback/8604-win95-demo-before` → `47aed7f2`.

Sin aprobación de Carlos no fusionar, desplegar ni activar en producción. Tras aprobación,
revisar cambios posteriores de main, preparar firma y versión propias del release y usar
únicamente `./deploy.sh` en Mac Studio (Mac Mini solo si Studio apagado). La publicación
Win95 también requiere su procedimiento aprobado. Después autorizar los tres players,
guardar la configuración con antelación y observar una partida física completa de 180 s.
Antes de publicar crear además el tag de rollback sobre el HEAD real de producción si
ha cambiado desde esta entrega. Rollback de código desde ese punto con `./deploy.sh`,
siempre aprobado; desactivar la configuración primero para retirar ventanas futuras.
El código anterior ignora la nueva clave KV; no se han modificado playlists guardadas.
