# En antena ahora

Encargo #8391, reasignación de #8377 · FLT-103055.

La portada incorpora `/#en-antena-ahora`. Sin sesión muestra únicamente el acceso. `/en-antena/` usa el login first-party y el permiso `digitalsignage-player`, y devuelve al bloque con el idioma elegido. `/api/en-antena` autoriza antes de leer la red; rechaza parámetros de destino y métodos de escritura. Todas sus respuestas son `private, no-store` con `Vary: Cookie`.

El inventario real de `/signage/screens` selecciona canales, tinta electrónica y Galleon con presencia reciente. Descarta previos virtuales, identificadores inválidos y registros de más de 330 segundos. Lee como máximo 24 canales con seis consultas simultáneas. Si falla el inventario devuelve 503; si falla una señal individual, ese canal queda sin confirmar.

Cada tarjeta usa el estado compartido de reproducción: solo hay emisión confirmada con progreso reciente, observación coherente y estado `playing`. La presencia o el orden de una playlist no bastan. Una pausa, una detención o una señal desconocida no muestran un título como actual. El bloque no inicia players ni modifica playlists o telemetría.

La proyección incluye nombres y títulos saneados, identificadores opacos, estado y hora. No entrega destinos físicos, identidades de equipos, direcciones IP, correos, secretos ni URLs de reproducción. Las portadas admiten imágenes HTTPS de Stock, sin credenciales ni consultas firmadas. Los datos se insertan como texto.

La interfaz consulta cada 20 segundos en una pestaña visible. Un fallo o una sesión caducada elimina las tarjetas; 401/403 detienen el sondeo. Al salir, ocultar la pestaña o volver desde historial cancela lecturas anteriores y exige una lectura nueva. Español e inglés comparten el mismo snapshot.

Validación: `node --test en-antena*.test.mjs playback-snapshot.test.mjs reproduccion-api.test.mjs public-showcase.test.mjs pilares.test.mjs portada-idioma.test.mjs`; comprobación visual en navegador headless con API real, sesión válida y vista de 390 px. El sello vivo debe identificar el commit publicado.

Publicación: rama propia y PR, tag de retorno previo, merge con `[skip ci]` para reservar la publicación a `./deploy.sh` desde un checkout aislado del Mac Studio. La firma de release identifica a SubTrinityMBP16 y MacStudio. Capturas de producto y highscore al inicio/cierre se adjuntan al informe de Yokup antes del cierre del encargo.
