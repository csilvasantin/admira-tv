# Telemetría Pong / Pong telemetry

ES: El canal informa a `/api/pong-telemetry` al cargar, al cambiar el modo visible (sondeo cada segundo) y cada 30 segundos. Philips 07 (`p7-mupi` y `terminator-philips`) comparte registro canónico. 05V (`admiranext05-b`) y 01V están preparados; cada virtual y cada previo tienen registros separados. No se envían URL, UA, órdenes, errores libres, imágenes ni datos personales. POST es preferente; GET solo respalda un POST fallido, incluso en previo. Nunca envía órdenes al player.

EN: The channel reports on load, visible-mode changes (one-second polling), and every 30 seconds. Both Philips 07 aliases share one canonical record. 05V and 01V are supported; virtuals and previews use separate records. Reports contain no URLs, user agents, commands, free-form errors, images or personal data. POST is preferred, GET is only a fallback after a failed POST. Telemetry never sends playback commands.

ES: Los modos son playlist, previo, Pong parcial, Pong partida completa, cartela y anuncio. La capa de anuncio distingue respaldo de media ya visible; el Pong expone su cartela de pausa de forma solo lectura. KV `ACCESS` almacena únicamente el último registro por pantalla/fuente durante siete días; no depende del centro de datos de lectura. La recepción asigna la hora del servidor. KV es de consistencia eventual: una escritura puede tardar en verse desde otro centro de datos. «Reciente» significa menos de 90 segundos, no confirmación óptica ni autenticación del hardware. Es un autoinforme; el ingreso compatible con el navegador interno no autentica dispositivos. Un previo no sustituye al registro del player y se presenta por separado.

EN: Modes cover playlist, preview, partial Pong, full-match Pong, brand card and advertisement. Visible ad media takes precedence over fallback cards; the Pong controller exposes its break-card state without changing playback. Existing ACCESS KV keeps the latest record per screen/source for seven days; receipt uses server time. KV is eventually consistent across locations. Recent means under 90 seconds, not optical verification or device authentication. This is self-reported software telemetry; compatible ingestion does not authenticate hardware. Previews never replace the player record.

ES: La lectura exige sesión first-party y permiso `digitalsignage-player`, o visor de lectura vivo. `/demo/pong-telemetry/` está protegido por el middleware de demos y devuelve 401 sin sesión. Vista y simulación en ES/EN; la simulación no escribe a la API, está rotulada y no confirma equipos. Win95: Inicio › Documentos › Demos › Philips 07 · Telemetría / Telemetry. Si el navegador bloquea cookies del iframe, abrir el enlace a admira.tv e iniciar sesión allí.

EN: Reads require an authorized first-party session or a live read-only session. The demo tree is server-gated and returns 401 without a session. The ES/EN simulation is clearly labelled and never writes to the telemetry API. Win95 has a Demos entry and a standalone link for browsers that restrict iframe cookies.

## Validación / Validation

- `node --test pong-telemetry.test.mjs canal-previo-publico.test.mjs pong-completo.test.mjs pong-fondos.test.mjs panel-gate.test.mjs`: 30 passed.
- Browser: ES/EN, recent/stale data, labelled simulation and return to API; test fixtures, not real devices.
- Existing unrelated `canal-telemetry-owner.test.mjs` standby regex fails on the unchanged base as well. This delivery does not change general signage producer telemetry.
- Win95 telemetry entry and catalog tests: seven passed after updating the catalog count for the new entry. An older Documentos menu test has a stale markup expectation on the unchanged base.

## Publicación y vuelta / Release and rollback

Entrega sin publicar. Requiere aprobación explícita de Carlos, luego integración y sellado del release desde main actual. Publicar exclusivamente con `./deploy.sh` en Mac Studio (Mac Mini solo si está apagado). El merge en main activa publicación por GitHub Actions: no fusionar antes de cumplir la autorización y la ruta de despliegue exigida.

Rollback tags: `rollback/8621-tv-before-telemetry` and `rollback/8621-win95-before-telemetry`. La vuelta se prepara desde esas etiquetas, se sella como release nuevo y se publica mediante el mismo procedimiento autorizado. Los registros v2 caducan solos; no borrar ni modificar claves de sesión. El endpoint anterior vuelve a exponer lectura pública: valorar esa limitación antes de volver.

Pendiente de aceptación física tras aprobación: cargar la nueva versión en el navegador de Philips 07 sin alterar el layout, observar registro reciente desde la vista autenticada y comprobar cambios reales de modo; repetir en 05V. No se han enviado informes simulados a producción ni abierto ventanas en equipos de señalética.
