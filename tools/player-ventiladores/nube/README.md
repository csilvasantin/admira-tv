# Stream Deck · supercomputer · #8611

## ES

La cola básica `streamdeck-cola.mjs` ya estaba guardada (commit `00863836`).
Faltaba `streamdeck-nube.mjs`, importado por `worker.mjs`: el árbol no compilaba.
Se recuperó ese módulo del bundle activo por la API autenticada de Cloudflare,
sin modificar el Worker ni consultar los valores de sus secretos. No se encontró
una copia local del módulo faltante en la carpeta indicada.

Comprobación de solo lectura el 2026-12-30T16:06:12.550823+00:00:
versión `aa1b49ba-b277-4b02-b9ec-5b9144193809`, tráfico 100 %.
El bundle reconstruido con Wrangler 4 coincide byte por byte con el descargado.
SHA-256 de ambos: `184d7f6f3d6b6ee1745d09477fb2233cb5beace5b7056f5067283107d5aa67d9`.
Se conservan los estados y textos de protocolo existentes; esta entrega no añade interfaz.
Los ficheros temporales descargados, cachés y credenciales quedan fuera de Git.

Pruebas: `node --test tools/player-ventiladores/nube/*.test.mjs` (16 pasan).
Desde esta carpeta, `./deploy.sh --dry-run` solo compila.
Las pruebas de Pong usan fetch simulado y no accionan dispositivos.
El control del gemelo continúa requiriendo login en Pages y `PROXY_KEY`;
el puente usa `MAQUINA_KEY`, los previos `PREVIO_KEY`.
No se cambia el perímetro existente ni la ruta de salud.

### Despliegue, solo después de aprobación de Carlos

No se ha desplegado. No usar el `deploy.sh` raíz (publica Pages).
Usar el `./deploy.sh` de esta carpeta desde MacStudio, con árbol limpio,
tras revisar que producción sigue en la versión esperada y que los cambios están aprobados.
Crear/conservar antes la etiqueta `rollback/supercomputer-8611-baseline`.
La etiqueta identifica el commit que recupera el código de la versión desplegada;
la referencia operativa de rollback es el UUID del Worker, no un tag de Pages.
Después de aprobación explícita para publicar: `CARLOS_APPROVED=deploy ./deploy.sh deploy`.
La variable confirma una aprobación ya recibida; no la sustituye.
MacMini solo si Studio está apagado, confirmándolo mediante `STUDIO_OFFLINE_CONFIRMED=yes`.
Comprobar después versión activa, login y lectura autenticada; las operaciones físicas requieren autorización.

### Vuelta atrás, también requiere aprobación

`CARLOS_APPROVED=rollback ./deploy.sh rollback` restaura
`aa1b49ba-b277-4b02-b9ec-5b9144193809` mediante Wrangler rollback.
No elimina ni restaura datos del Durable Object, ni revierte secretos.
No modificar binding `SUPERCOMPUTER`, clase `Supercomputer`, identificador interno
`metahuman` ni migración `v1`. Verificar antes que Cloudflare conserva la versión.
Comprobar tráfico 100 % en esa versión después de la operación.
Secretos solo por nombre: `MAQUINA_KEY`, `PROXY_KEY`, `PREVIO_KEY`,
`SUPERCOMPUTER_PROXY_KEY` (Pages). No introducir valores en comandos, notas o capturas.

## EN

The basic queue was already tracked in `00863836`. The missing imported module,
`streamdeck-nube.mjs`, was recovered from the authenticated Cloudflare bundle.
Read-only inspection confirmed baseline `aa1b49ba-b277-4b02-b9ec-5b9144193809`
serving 100% of traffic. The rebuilt bundle matches the active bundle byte for byte;
its SHA-256 is shown above. Existing protocol messages are preserved; no UI is added.
All 16 tests pass; Pong requests are mocked and never operate devices.
Downloads, credentials and caches are excluded from Git. Secrets are referenced by name only.
Existing Pages login and Worker credentials remain required for control routes.

No deployment was performed. Use this folder's `./deploy.sh`, after explicit Carlos
approval, from MacStudio with a clean tree and the rollback tag available.
The root deployment script targets Pages and must not be used for this Worker.
First recheck the active version. Build safely with `./deploy.sh --dry-run`.
After approval: `CARLOS_APPROVED=deploy ./deploy.sh deploy`.
The environment variable records approval already obtained; it does not grant approval.
MacMini is allowed only when Studio is off (`STUDIO_OFFLINE_CONFIRMED=yes`).
Verify active version, login and authenticated reads afterwards.

After separate rollback approval: `CARLOS_APPROVED=rollback ./deploy.sh rollback`.
This restores the baseline Worker version, not Durable Object data or secrets.
Keep the existing binding, class, internal object ID and migration unchanged.
Confirm the baseline version is still retained before rolling back and receives
100% traffic afterwards. The rollback tag maps recovered source to the baseline;
the operational rollback target is the Worker UUID.
