# Gemelos verticales en directo / Live vertical twins (#8622)

ES: Los gemelos 01V Palacio (Fondo Sur) y 05V Fnac (Fondo Norte) siguen en solo lectura las órdenes de sus pantallas físicas. La entrada `/gemelo-vertical/`, sus destinos `/canal?screen=virtual-admiranext01-vertical` y `virtual-admiranext05-vertical`, y `/api/pong-twin` requieren sesión first-party viva. El player físico conserva su acceso habitual. No se copian sesiones ni credenciales.

EN: The 01V Palacio (South End) and 05V Fnac (North End) twins follow their physical screens' commands read-only. The twin entry, virtual channel destinations and command mirror require a live first-party session. Physical player access is unchanged. Sessions and credentials are never copied.

ES: El juego, la cartela y el descanso usan el mismo motor y reloj. La selección del anuncio depende del instante del punto y del catálogo ordenado, sin depender del cursor local. Los vídeos ajustan su posición al inicio del descanso con tolerancia de 250 ms. Pantalla y gemelo deben recibir el mismo catálogo/etiqueta. Una avería local puede activar un respaldo diferente; no es una transmisión de píxeles de la pantalla física. El muestreo de negro requiere medios con CORS; sin CORS solo se puede comprobar que hay imagen decodificada. Se mantiene una cartela bajo el anuncio y se supervisan los frames de vídeo donde el navegador lo permite.

EN: The game, point card and break share the engine and clock. Ad selection uses the point timestamp and sorted catalogue, independent of the local cursor. Videos align to the break start with a 250 ms tolerance. Screen and twin must receive the same catalogue/tag. A local failure may activate a different fallback; this is not a pixel stream of the physical screen. Black-frame sampling requires CORS-enabled media; without CORS only decoded image availability can be checked. A backing card remains beneath the ad, with video-frame monitoring where supported.

## Demo Win95

Inicio › Documentos › Demos › Gemelos verticales · Vertical twins opens `/demo/gemelos-verticales/` behind the existing demo login gate. ES/EN controls load the two same-origin private twins on request. The demo sends no screen commands.

## Validación / Validation

22 tests, including browser checks for delayed source resolution, image display, return to Pong and rejection of an initially black image.

```sh
node --test gemelo-vertical.test.mjs pong-fondos.test.mjs pong-lados.test.mjs pong-completo.test.mjs pong-interactivo.test.mjs panel-gate.test.mjs
PLAYWRIGHT_PATH=/path/to/playwright CHROME_PATH=/path/to/chrome node --test gemelo-vertical.e2e.test.mjs
```

ES: Pendiente de aprobación de Carlos, despliegue y comprobación física simultánea de 01V/05V y sus gemelos, con anuncios reales, ES/EN, incorporación durante un descanso y recuperación ante error de medios. No se afirma sincronía física verificada. La captura de Highscore sin sesión muestra la verja de login; no prueba el ranking autenticado.

EN: Carlos's approval, deployment and simultaneous physical validation of 01V/05V and their twins remain pending, using real ads, ES/EN, joining mid-break and recovery from media errors. Physical synchronisation is not yet verified. The unauthenticated Highscore screenshot shows the login gate, not the authenticated ranking.

## Publicación y rollback / Deployment and rollback

Base: `5ad5e50d`. Rollback tag: `rollback/8622-gemelos-base`. Separate branch: `trinity/8622-gemelos-directo`.

ES: No fusionar ni desplegar sin aprobación de Carlos. Publicación solo con `./deploy.sh` en Mac Studio. El PR #424 (programación horaria de Pong) sigue abierto y no forma parte de este cambio; revisar compatibilidad antes de una publicación conjunta. Para revertir, preparar una rama desde la etiqueta y usar el mismo procedimiento autorizado de despliegue. No aplicar un reset al árbol compartido.

EN: Merge/deploy only after Carlos approves. Publish with `./deploy.sh` on Mac Studio. PR #424 (hourly Pong scheduling) remains open and is outside this change; check compatibility before a combined release. To revert, prepare a branch from the rollback tag and follow the same authorised deployment process. Do not reset the shared worktree.
