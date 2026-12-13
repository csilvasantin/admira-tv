# Conector IoT de admira.tv · cualquier objeto que escucha lo que suena

> Carlos (13-dic-2026): «dejar el MCP del player de admira.tv perfecto así como el help para que cualquiera pueda crear un
> conector IoT con cualquier objeto». Ejemplo de referencia: **Admirito** en el Win95 de admira.live.

Un **conector IoT** es un objeto —taza con pantalla, tinta electrónica, asistente con cara, lámpara, juguete, una web—
que **escucha** lo que emite un player de admira.tv y **reacciona**: pinta la cartela, dice el título, baila, cambia de color.
Solo lee: no necesita claves ni cámara ni micro.

## Dónde preguntar

| Vía | Petición | Para quién |
|---|---|---|
| MCP | `now_playing {screen}` en `https://mcp-tv.admira.store/mcp` | agentes (Claude, Codex, Grok…) |
| MCP | `help {topic: "iot"}` · resource `admiratv://help/iot` | agentes que empiezan |
| HTTP | `GET https://mcp-tv.admira.store/now/<screen>` | objetos, webs, microcontroladores |
| HTTP | `GET https://mcp-tv.admira.store/now?screens=a,b,c` | varios players a la vez (≤ 10) |
| HTTP | `GET https://mcp-tv.admira.store/help/iot` | esta guía en markdown |

CORS abierto (`*`) y `Cache-Control: no-store`. Ids de pantalla: `GET https://api.admira.store/signage/screens`.

## Qué devuelve now_playing

```json
{ "ok": true, "screens": [ {
  "screen": "iphone-duo", "online": true, "age_s": 7,
  "playing": { "title": "BEST SONGS OF 1996", "title_raw": "BEST SONGS OF 1996 #90smusic", "kind": "video",
               "duration_s": 644.2, "elapsed_s": 283.1, "remaining_s": 361.1, "muted": false, "volume": 64,
               "url": "https://stock.admira.store/…/asset.mp4", "started_at": "2026-12-13T12:20:04.454Z" },
  "etag": "iphone-duo@default:…@1797164404454@BEST SONGS OF 1996",
  "changed": true, "next_poll_s": 15 } ] }
```

- `title` viene limpio (sin #hashtags ni emojis): listo para decirlo en voz alta o pintarlo en una tinta.
- `kind`: `audio` · `video` · `image` · `web`.
- `online`: el player dio latido hace menos de 170 s. **Si es false, el objeto no inventa**: dice «sin datos de <pantalla> desde HH:MM».
- `playing` es el último latido del player, no prueba que alguien lo esté oyendo.
- `?playlist=1` (o `include_playlist:true`) añade la playlist de esa pantalla.

## Crear un conector en 5 pasos

1. **Elige la pantalla** a la que escucha el objeto (`iphone-duo`, `macstudio`, `virtual-win95`…).
2. **Lee qué suena**: `GET /now/<screen>`.
3. **Sondea sin ruido**: guarda `etag` y vuelve con `?since=<etag>` cada `next_poll_s` segundos (3–30). Solo reacciona con `changed: true`.
4. **Reacciona** en el objeto. Respeta `muted`: si el player está en silencio, el objeto no canta.
5. **Sé honesto**: con `online: false`, estado gris «sin datos», nunca un falso positivo.

### Plantilla JS (navegador o Node 18+)

```js
let etag = "";
async function tick() {
  const q = etag ? "?since=" + encodeURIComponent(etag) : "";
  const s = (await (await fetch("https://mcp-tv.admira.store/now/iphone-duo" + q)).json()).screens[0];
  if (s.changed && s.online && s.playing) reaccionar(s.playing);   // ← tu objeto
  if (!s.online) sinDatos(s.screen);
  etag = s.etag;
  setTimeout(tick, s.next_poll_s * 1000);
}
tick();
```

### curl

```sh
curl -s https://mcp-tv.admira.store/now/iphone-duo | jq -r '.screens[0].playing.title'
curl -s https://mcp-tv.admira.store/mcp -H 'Content-Type: application/json' -H 'Accept: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"now_playing","arguments":{"screen":"iphone-duo"}}}'
```

### MicroPython (ESP32 con pantalla o LED)

```python
import urequests, time
etag = ""
while True:
    url = "https://mcp-tv.admira.store/now/iphone-duo" + ("?since=" + etag.replace("@", "%40").replace(" ", "%20") if etag else "")
    s = urequests.get(url).json()["screens"][0]
    if s["changed"] and s["online"] and s["playing"]:
        pintar(s["playing"]["title"])        # ← tu objeto
    etag = s["etag"]
    time.sleep(s["next_poll_s"])
```

## Ejemplo de referencia · Admirito (Win95 / XpaceOS)

Admirito, el asistente con cara de nube de https://www.admira.live/win95/ (y /xpaceos/), es el conector IoT de referencia:

- **Interactuar** (pulsado por defecto, en el sitio de «Otro consejo»): Admirito responde al entorno.
- **Escucha**: se conecta a lo que suena — Winamp y Admira Media Player del propio Win95 y, por este MCP,
  `now_playing` de la pantalla elegida (Ejecutar → `admirito escucha <screen>`; por defecto `iphone-duo`).
- Cuando empieza una pieza dice «♪ Suena: <título>» y **baila** mientras suena; al parar, deja de bailar.
- Si nadie toca nada y no suena nada: **un consejo cada 5 minutos**.
- Si hay una app con foco (Winamp, Napster, Netscape, ICQGram, Correo, Media Player…), **comenta esa app**.
- Con Interactuar apagado vuelve a «Otro consejo» como siempre.

Código: `win95-admirito-iot-lib.mjs` (decisión pura, con tests) y `windows95/index.html` (cableado) en
csilvasantin/32.-ConsejoAdmiraNextGame. Help para personas: https://admira.tv/help/#conector-iot

## Objetos conectados hoy

- Taza PIXELMUG → sigue al iPhone Duo y pinta el título.
- Tinta electrónica SY11 → cartela de la pieza del Fold (filtra cambios de variante: cada repintado tarda ~78 s).
- Admirito → dice el título y baila.

## Reglas

- Solo lectura en el objeto. Si un objeto tuviera que escribir en admira.tv, la clave de flota va en un servidor, nunca en el dispositivo.
- Sin cámara, sin micro, sin claves en pantalla.
- Un latido no es una entrega: el objeto refleja lo que reporta el player, no lo que se oye en la sala.

## EN · summary

IoT connector for admira.tv: any object (mug, e-ink, avatar, lamp) can follow what a player is playing. Read-only and
keyless: MCP tool `now_playing` or `GET https://mcp-tv.admira.store/now/<screen>` returns a clean title, media kind,
timing, mute state, an `etag` and `next_poll_s` for cheap polling (`?since=<etag>` → `changed:false`). `help {topic:"iot"}`
explains it step by step. Reference example: Admirito in the admira.live Win95 (Interact + Listen modes).
