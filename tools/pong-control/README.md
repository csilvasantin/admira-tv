# Pong QR daily ranking / Ranking diario Pong QR · #8612

ES: Cada sesión QR es un participante independiente. Alias opcional de 0–20 caracteres: letras Unicode, números, espacios, `_` y `-`; se normaliza a NFC y no se permiten etiquetas HTML, correos ni saltos de línea. Sin alias se muestra «Jugador N» («Player N» en inglés). El número identifica una sesión, no una persona. No se guarda la identidad de login junto al ranking.

Los goles salen exclusivamente de `breaks` del motor autoritativo durante la sesión activa. Los goles de IA y los envíos de puntuaciones desde el cliente no cuentan. El servidor liquida antes de expirar o liberar una pala; alarma cada segundo mientras hay control. Cursor y puntuaciones se guardan en un único lote atómico. Las claves `ranking:YYYY-MM-DD` usan `Europe/Madrid`, incluidos verano y cambios de hora; el día nuevo empieza vacío sin borrar los anteriores. Lectura limitada a los 100 primeros, con empate por orden de entrada. El histórico no tiene borrado automático.

Todas las rutas de este Worker exigen login real validado contra `/auth/session`; la lectura de marcador usa su sesión de admira.live validada contra `/puerta/estado`. La cookie se verifica en servidor, no se acepta por su mera presencia ni por Origin. No se almacena ni se devuelve la cookie. Las lecturas de ranking no devuelven tokens de sesión QR. El marcador usa proxy del mismo origen para ranking y estado, evitando cookies de terceros.

**Integración pendiente antes de producción:** comprobar con sesiones reales que las pantallas, gemelos y móvil están autenticados y que reciben el mismo registro. Clientes antiguos que leían estado sin login recibirán 401; no desplegar solo el Worker a ciegas. Probar también el móvil real y el cambio de día de extremo a extremo. No se han activado ventanas ni modificado players durante la entrega.

Origen del Worker: recuperado del directorio local `pong-control-worker`, que no estaba versionado. Su motor es idéntico byte a byte a `assets/pong-fondos.js` de la base `5ad5e50d`. Los PR #426 y #1103 del mando Fold estaban abiertos al empezar: esta rama no incorpora ni publica sus cambios. Antes de desplegar, contrastar el Worker recuperado con la versión activa y coordinar ambas entregas.

EN: One QR control session is one participant. Optional normalized aliases allow up to 20 letters, digits, spaces, underscores and hyphens. Anonymous sessions render as Player N. Only server-engine goals during active control count; no client scores are accepted. Daily buckets follow Europe/Madrid and retain history. Every Worker route validates the existing login. Before production, verify authenticated phones, displays and twins together, coordinate the pending Fold PRs and compare the recovered Worker baseline with the active version. No production deployment has been performed.

## Validation / Validación

From the repository root:

```sh
node --test tools/pong-control/ranking.test.mjs pong-interactivo.test.mjs pong-completo.test.mjs pong-lados.test.mjs
(cd tools/pong-control && npx --no-install wrangler deploy --dry-run)
```

Also run `node --test pong-ranking-proxy.test.mjs` in the companion admira.live repository. Total: 24 passing tests across both repositories.

## Release and rollback / Publicación y vuelta atrás

Requires Carlos's explicit approval. Use Mac Studio and only the repository `./deploy.sh`; never publish this task automatically. Capture the active Worker deployment version immediately before release and record it with the release. Publish the compatible Pages changes and Worker as a coordinated release. The entry point `./deploy.sh pong-control` builds/deploys this Worker and checks the physical machine; normal `./deploy.sh` publishes admira.tv Pages. The companion repository's `./deploy.sh` publishes the scoreboard. Release signature environment variables remain mandatory.

Tags `rollback/8612-pong-ranking-base` (admira.tv) and `rollback/8612-marcador-base` (admira.live) identify the original repository trees. Tag `rollback/8612-worker-source` preserves the recovered pre-change Worker source. To revert the Worker source, restore `tools/pong-control/worker.mjs` from that tag into the release branch and publish via `./deploy.sh pong-control` after approval. Revert Pages changes through the normal reviewed release process and `./deploy.sh`. Retain the Durable Object and its storage: do not delete the namespace or daily history. The old Worker ignores the added state fields.
