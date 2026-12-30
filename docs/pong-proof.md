# Pong Callao · proof-of-play / impresiones

ES: Preparación del encargo de impresiones Pong. **Sin publicar**. Informe privado en
`/pong-proof/`; demo en la misma ruta con `?demo=1&lang=es` o `lang=en` y en
Win95 › Inicio › Documentos › Demos › Pong Callao · Impresiones / Impressions.
La simulación solo modifica memoria del navegador; nunca escribe impresiones.

EN: Prepared delivery, **not deployed**. Private report at `/pong-proof/`, with
an ES/EN local sample mode at `?demo=1`. Win95 embeds a same-origin sample; the private Studio report opens in a separate tab
so its login does not depend on third-party cookies.
Sample buttons never send receipts to production.

## Registro / Receipt

`POST /api/pong-proof` accepts only authenticated physical screen writers from
the two production admira.tv origins. Configure the Pages **secret**
`PONG_PLAYER_KEYS_JSON` as a JSON mapping from canonical screen to a different
random key of at least 32 characters. Supported screens: `admiranext01-b`
(01V Palacio), `admiranext05-b` (05V Fnac), `p7-mupi` (Philips 07).
Each authorized physical player holds **only its own key** in the local storage
entry `adtv_pong_proof_key:<canonical screen>`. Provision through the authorized
device channel; never put keys in URLs, Git, screenshots, logs or chat. This
delivery does not create, copy or expose credentials or assume devices paired.
Missing pairing returns 503 and the player retains its offline queue.

El registro exige vídeo visible y avanzando durante al menos un segundo,
con al menos dos observaciones de avance. Una selección, `loadeddata`, una imagen,
un vídeo parado, un previo, un gemelo y el canvas de respaldo no cuentan.
El ID del punto es el inicio determinista de la pausa del motor, redondeado a ms;
se guardan ganador y marcador. Un vídeo de sustitución que sí se ve cuenta como
su pieza real. Philips en partida completa, sin vídeo de anuncio, no produce
impresiones: no se confunde su cartela con publicidad emitida.

The player retries a bounded seven-day local queue (256 receipts) on reconnect
and every 15 seconds. Original emission time remains unchanged. D1 table
`pong_impressions` uses `PRIMARY KEY(screen, point_id, piece_id)` and
`ON CONFLICT DO NOTHING`, so concurrent/reloaded retries cannot increment a
counter. Different videos actually shown in one break remain distinct.
The existing Studio `AUTH_DB` binding stores this separate table, created lazily
on first authorized access. No remote schema operation was run during preparation.

`GET /api/pong-proof` requires the existing Studio session; screen keys cannot
read. Returns latest 500 records, optionally `?screen=...`, ordered by emission
time. Times display in Europe/Madrid. The report and its JavaScript require login
and use private/no-store caching. No media URLs, network identifiers, account
data or credentials are recorded. Receipts attest player-reported playback,
not human attention or an independent physical camera verification.

## Validación y publicación / Validation and release

- Studio: `node --test test/pong-proof.test.mjs` (actual SQLite + signed session).
- TV: `node --test pong-proof.test.mjs pong-fondos.test.mjs pong-lados.test.mjs pong-completo.test.mjs`.
- Win95: `node --test win95-pong-proof.test.mjs win95-documentos-demos.test.mjs`.
- Browser: ES/EN, three sample screens, duplicate retry and fallback omission;
  actual video playback versus failed video in the isolated player layer.
- Pending: pair physical players, authenticated production test after several
  points, and Carlos's explicit production approval.

Deploy only after approval with `./deploy.sh` from Mac Studio; use Mac Mini only
if Studio is off. Never merge TV before approval: its main branch auto-deploys.
The pre-change `rollback/8623-pong-impressions` tag exists locally in each repo;
Git authentication currently prevents pushing tags. The PR links the immutable
base commit as the reviewable rollback anchor. Revert the delivery commit through
an approved PR on main, then run the authorized deploy; do not bypass the deploy
script branch check by publishing a detached tag.
Rollback code does not delete the additive receipts table.

The own paths are listed in `marca.json` so Pixeria sync preserves the report.
The one-line API middleware exception is also preserved with Studio's existing
own middleware. No other Pixeria source is changed.

Local verification: 31 targeted tests pass across the three repositories; TV and
Studio Functions compile. Browser checks use actual silent generated video: one
receipt on visible progress, zero for failed/black video. A separate inherited
Win95 documentos-demos source-regex test also fails on unchanged origin/main.
