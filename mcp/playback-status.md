# Estado compartido de reproducción / Shared playback status

## Uso / Usage

ES: Inicia sesión en [Estado de reproducción](https://admira.tv/reproduccion/?lang=es).
Las tarjetas muestran reproducción, pausa, atasco, espera, sin conexión o estado sin confirmar.
Una pausa, un atasco o una caída activan la alerta del dispositivo. La recuperación de la
reproducción retira la alerta en la siguiente lectura. El panel se actualiza cada 15 segundos;
Actualizar permite pedir una lectura inmediata. El botón EN/ES cambia todos los rótulos.
La misma vista y la misma regla están disponibles en
[Admira.store](https://www.admira.store/reproduccion/?lang=es).

EN: Sign in to [Playback status](https://admira.tv/reproduccion/?lang=en).
Cards show playing, paused, stalled, waiting, offline or unconfirmed status.
A pause, stall or outage raises the device alert. Playback recovery clears it on the next
read. The panel refreshes every 15 seconds; Refresh requests an immediate read.
The EN/ES button translates every label. The same view and rule are available in
[Admira.store](https://www.admira.store/reproduccion/?lang=en).

## Contrato de lectura / Read contract

`GET /api/reproduccion` requires the existing first-party session and
`digitalsignage-player` read permission. HTML and assets under `/reproduccion/` also
require that session. Responses use `Cache-Control: private, no-store` and `Vary: Cookie`.
Destination parameters are rejected. Only GET is supported; this endpoint never sends player commands.

```json
{
  "ok": true,
  "refreshedAt": 1798048800000,
  "devices": [{
    "id": "d01",
    "label": {"es": "Pantalla de pruebas", "en": "Testing display"},
    "state": "playing",
    "alert": false,
    "lastSeen": 1798048799000,
    "updatedAt": 1798048799000
  }],
  "summary": {"total": 1, "playing": 1, "alerts": 0}
}
```

ES: Se publica una proyección mínima: identificador opaco, etiqueta ES/EN, estado,
alerta y dos marcas de tiempo. No se devuelven identidad de red, direcciones IP,
cuentas, tokens, productores, URLs de medios ni la telemetría original. El inventario
de cuatro destinos vive en el servidor; el navegador no puede seleccionar otros.
El cuarto es un player de verificación del canal en navegador headless de Mac Studio,
con contenido real. No acredita una prueba de hardware iOS ni modifica players físicos.

EN: The minimal projection contains an opaque ID, ES/EN label, status, alert and two
timestamps. Network identity, IP addresses, accounts, tokens, producers, media URLs and
raw telemetry are omitted. The four-destination inventory is server-side; browsers cannot
select other destinations. The fourth is a verification channel player in a headless Mac
Studio browser with real content. It does not certify iOS hardware or modify physical players.

## Regla compartida / Shared rule

ES: `functions/_playback-state.mjs` es idéntico en ambos sitios. Lee el registro de
presencia y el puntero de reproducción existentes, sólo con GET. Un latido reciente
demuestra presencia, pero no demuestra reproducción. Para confirmar un estado se necesita
la observación explícita y reciente del player (`item.playback`) y su estado de salud
coherente. El player mide avance real para audio/vídeo y mantiene la validez del turno para
imágenes; una pausa no se confunde con un latido sano. Los emisores antiguos sin esa
observación quedan sin confirmar.

EN: `functions/_playback-state.mjs` is identical on both sites. It reads the existing
presence registry and playback pointer with GET only. A recent heartbeat proves presence,
not playback. A confirmed state requires a recent explicit player observation
(`item.playback`) consistent with its health status. The player measures actual audio/video
progress and image-slot validity; a pause is not mistaken for healthy playback.
Legacy producers without that observation remain unconfirmed.

ES: La caída requiere más de **330 segundos** sin señal histórica registrada. Esta ventana
cubre el refresco del puntero en KV, que puede tardar cuatro minutos. Un dispositivo nunca
visto queda sin confirmar. Fallos de lectura, relojes inválidos, observaciones caducadas o
estados contradictorios quedan sin confirmar y no generan una falsa caída. Standby
intencionado no activa alerta. Al caducar la sesión, el navegador vacía tarjetas y contadores.

EN: Offline requires more than **330 seconds** since a recorded historical heartbeat.
This covers the KV pointer refresh, which can take four minutes. A never-seen device
remains unconfirmed. Read failures, invalid clocks, expired observations or conflicting
states stay unconfirmed without raising a false outage. Intentional standby does not
raise an alert. When the session expires, the browser clears cards and counters.

## CLI y MCP / CLI and MCP

ES: Lee `/api/reproduccion` usando una sesión ya autorizada, sin incluir cookies ni secretos
en capturas o informes. La API y el panel son de sólo lectura; no hay una orden nueva del
player ni una herramienta MCP remota nueva. Los agentes pueden consultar este contrato
desde la ayuda MCP y conservar la misma distinción entre estado confirmado y desconocido.

EN: Read `/api/reproduccion` with an existing authorized session, keeping cookies and
secrets out of screenshots and reports. The API and panel are read only; there is no new
player command or remote MCP tool. Agents can consult this contract from MCP help and
preserve the distinction between confirmed and unknown status.
