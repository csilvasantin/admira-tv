# Puente de la tinta electrónica SY11-ab

Player `eink-sy11-ab` de admira.tv en el MacStudio. Convierte el previo (póster) a 480×800 BWRY y lo envía a la pantalla por BLE a través de `AdmiraEinkBridge`.

## Instalación (MacStudio)

El código vivo está en `~/.admira-eink/`. Los agentes `tv.admira.eink.player` y `tv.admira.eink.ble` arrancan al iniciar sesión.

```bash
cp tools/eink-bridge/eink_bridge.py ~/.admira-eink/eink_bridge.py
cp tools/eink-bridge/eink_encode.py ~/.admira-eink/eink_encode.py
launchctl kickstart -k "gui/$(id -u)/tv.admira.eink.player"
```

No hace falta tocar `tv.admira.eink.ble` si ya está en marcha: es la única pieza que habla por Bluetooth.

## r13 (23-nov-2026, t1378u)

Por defecto la tinta sigue el espejo `iphone-galleon` (modo `sync`): el previo del elemento en antena de la playlist `iphone-pro-max`, anclado al reloj del servidor. Solo se repinta cuando cambia la pieza, no en cada segundo del vídeo (el envío ronda los 80 s y desgasta el panel).

Órdenes de la cola `/locations/cmd`:

- `follow` / `follow-iphone` — seguir el espejo
- `follow-galleon` — comportamiento anterior (solo piezas nuevas del Corsair o `#eink`)
- `follow-off` — dejar de seguir y permitir una pieza fijada (`content-<N>`)
- `content-<N>`, `content-clear`, `refresh`, `standby`, `resume`

El gemelo 3D vive en [ainimation.studio/digital-twins/eink-sy11-ab](https://www.ainimation.studio/digital-twins/eink-sy11-ab/) y pinta el mismo previo que late la pantalla física.
