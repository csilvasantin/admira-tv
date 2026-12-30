# Mando Pong Callao en plegables · encargo #8618

## Uso ES

1. Inicia sesión en admira.tv y escanea el QR vigente de la pala. Se conserva `/pong-control/?p=norte|sur&t=<token-del-QR>`; no hay otro turno ni un permiso nuevo para Fold.
2. Pulsa JUGAR, arrastra la pista o mantén ▲ ▼. Usa Pantalla completa si el navegador lo admite. El diseño compacto/amplio responde al tamaño disponible, sin detectar un modelo de teléfono.
3. El servidor sigue decidiendo el minuto. Durante el anuncio, el contador queda congelado y los controles en pausa. Al plegar/desplegar se conserva la sesión mientras el navegador no recargue la pestaña.
4. NFC es opcional: con una app compatible, graba **la misma URL del QR vigente** como URI NDEF. El sistema del teléfono abre esa URL; la web no solicita Web NFC ni escribe etiquetas. El token conserva su caducidad: una etiqueta antigua requiere volver a escanear el QR actual, no concede un acceso permanente.

## Use EN

Sign in to admira.tv, scan the current paddle QR, then press PLAY. Drag or hold ▲ ▼; use Full screen when supported. Compact/wide layouts follow viewport size. The existing server controls the minute and ad pause. Resizing keeps the session while the tab remains loaded.

Optionally write the **same current QR URL** to an NFC tag as an NDEF URI using a compatible app. The phone OS opens it. The web page does not use Web NFC or write tags. An expired token still requires scanning the new QR; the tag grants no permanent access.

## Demo y comprobación / Demo and verification

Win95 → Inicio → Documentos → Demos → Pong Callao · Fold. Requires this admira.tv PR plus its companion Win95 PR. The `demo=1` controller uses an isolated local transport and the existing Pong engine. It never calls real control APIs. A simulated ad starts at 6 seconds and lasts 5 seconds. Sample viewports 360×780 and 720×780 are **not certified Fold 8 dimensions**. Physical Samsung/NFC acceptance remains with Carlos.

With Playwright installed and available to Node:

```sh
node --test pong-fold.test.mjs pong-interactivo.test.mjs pong-fondos.test.mjs pong-completo.test.mjs pong-lados.test.mjs panel-gate.test.mjs
PONG_CHROME_CHANNEL=chrome node --test pong-fold.browser.cjs
```

Omit `PONG_CHROME_CHANNEL` for Playwright's installed Chromium. `PONG_SCREENSHOT_DIR` optionally saves real browser screenshots. Browser tests use an HTTP fixture matching the existing QR API, replay its input events into the real Pong engine, and check session retention, input coalescing, ad pause, bilingual UI, fullscreen and expiry. This is simulated development acceptance, not a physical Callao test or a live server deployment check.

## Publicación y rollback / Release and rollback

Branch `oraculo/8618-pong-fold`, base `5ad5e50d` (Pong ad card timing). Return point: tag `rollback/8618-pong-fold-before-20261230`.

**Pending Carlos approval.** Do not merge while awaiting approval: main has a publication workflow. Publish only with `./deploy.sh` from Mac Studio, or Mac Mini if Studio is off. Keep secrets local. Coordinate the companion Win95 demo release after the controller. After approval, integrate/review against the latest main, prepare the normal release signature and run the prescribed deployment. Validate login, real QR claim and ad pause; Carlos validates NFC and folding.

To undo, revert this PR's commit on the current release branch, preserving other merged work, then publish using the same approved `./deploy.sh` process. The rollback tag records the exact pre-change tree; do not reset shared main to that old tree.
