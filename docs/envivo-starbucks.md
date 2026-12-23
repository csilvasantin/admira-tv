# Playlist en vivo de Starbucks

Encargo #8368 · FLT-103041 · continuación de #7090.

`/envivo/?lang=es` y `/envivo/?lang=en` consultan `/api/envivo` cada 15 segundos con la sesión first-party de Admira TV y permiso `digitalsignage-player`. Pages protege el árbol completo, incluidos sus scripts y los alias de índice. Tanto el panel como la API llevan `private, no-store` y `Vary: Cookie`. Una sesión caducada elimina la información mostrada y detiene las consultas hasta volver a entrar.

La fuente es la asociación activa D1 de `starbucks / alsea-sbux-021 / music`, compartida con la playlist por Xpacio de Admira Store. Se combinan sus piezas manuales con las automáticas del mismo canal, respetando exclusiones y un vacío deliberado. Esta vista no crea ni modifica playlists, asociaciones, etiquetas o emisión. Tampoco reanima la antigua cola temporal `/hilomusical/next`.

La pista actual solo aparece si `/signage/now` informa de una pieza de esa playlist con un latido de como máximo cinco minutos. Se reconocen los IDs `default:<stockId>` del player. El orden de la playlist nunca se usa para inventar una pista en emisión. Sin confirmación, se muestra la primera pieza como planificación pendiente de emisión; una señal desconocida, una retirada y una cola vacía mantienen sus estados explícitos.

La proyección contiene títulos, portadas permitidas, duraciones y orden. No devuelve medios de reproducción, actores, correos, direcciones IP, destino físico ni telemetría completa. Las portadas admiten únicamente orígenes HTTPS de Stock, sin credenciales ni consultas firmadas. Las piezas sin portada conservan un marcador musical. El reloj local de música de Store no constituye una señal remota.

Validación: `node --test envivo*.test.mjs auth-redirect.test.mjs auth-gate-bucle-401.test.mjs`; compilación Pages y comprobación HTTP sin sesión de `/envivo`, `/envivo/`, `/envivo/index`, `/envivo/index.html`, `/envivo/envivo.js` y `/api/envivo`; navegador headless ES/EN, vista de 390 px, intervalo de 15 segundos, error temporal y caducidad de sesión.

La publicación de este encargo se realiza con `./deploy.sh cf` desde un checkout aislado del Mac Studio, con tag de rollback previo. El merge lleva `[skip ci]` para evitar que la publicación automática de GitHub se adelante a ese despliegue. El sello de la copia publicada se genera con `tools/sellar-release.py`; `version.json` identifica el commit servido. Las capturas de producción y el informe se adjuntan en Yokup.
