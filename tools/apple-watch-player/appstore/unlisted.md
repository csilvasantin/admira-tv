# Solicitud de distribución Unlisted · Admira TV (OK de Carlos, 28-nov-2026)

Formulario: <https://developer.apple.com/contact/request/unlisted-app/> (cuenta del equipo Admira con rol Account Holder o Admin).

| Campo | Valor |
|---|---|
| App name | Admira TV |
| Apple ID | 6840447851 |
| Bundle ID | tv.admira.tv |
| Team | Admira Digital Networks S.L. (JTVR8HASG7) |

## Why unlisted
Admira TV is the iPhone player for Admira's own digital signage network. It is not a consumer app: it is installed only on the iPhones that Admira and its business customers (retail venues, franchisees and partners operating Admira signage screens) use as dedicated displays. Each device is linked by the network operator with a screen code and then plays, full screen, the playlist scheduled for that screen on admira.tv, synced to the server clock and cached for offline playback.

The app has no value for the general public and should not appear in App Store search, charts or categories. We will distribute it only to our operators and customers through a direct App Store link. For App Review, the app includes a demo mode that needs no account, so it can be reviewed without credentials.

## Estado (29-nov-2026) · ENVIADO

- 29-nov 10:42: derechos de contenido fijados (sin contenido de terceros), China continental retirada de la
  disponibilidad (Apple exige evaluación de seguridad y declaración de IA para distribuir allí) y versión 1.0
  **enviada a App Review** (build 202611282220), estado «Pendiente de revisión», publicación manual.
- 29-nov 10:45: **solicitud Unlisted enviada** en el formulario de Apple (Business, Admira TV, 6840447851,
  enviada a revisión = Yes, uso interno y externo, categoría punto de venta/retail, dispositivos gestionados y
  no gestionados, todas las regiones menos China continental). Apple responde «Thank you for your submission».
- Pendiente de Carlos: la disponibilidad en España marca `TRADER_STATUS_VERIFICATION_FAILED`; hay que
  verificar el estado de comerciante (DSA) en App Store Connect › Business › Agreements para que la app se
  pueda ofrecer en la UE.

## Estado anterior (28-nov-2026)
Probado por DeepAgent Neo con la sesión de Carlos: el formulario **exige que la app ya esté enviada a App Review**. Al
contestar «No» no deja continuar: *«Before you request unlisted app distribution, your app must be ready for final
distribution and submitted to App Review»*. No se envió nada.

Campos ya probados: categoría **Business**, nombre **Admira TV**, Apple ID **6840447851**, ¿enviada a App Review? **Yes**
(cuando lo esté).

## Orden real
1. Playlist `admira-tv-demo` con contenido con derechos de Admira (admira.tv/mando.html?screen=admira-tv-demo).
2. Datos de contacto del revisor en `metadata/review_information/` (nombre, teléfono, correo).
3. Merge del PR #298 (publica admira.tv/tv/ y /tv/privacidad/, que la ficha enlaza).
4. Enviar a revisión con el OK de Carlos, con **publicación manual** («Publicar manualmente esta versión»): así, si Apple
   aprueba antes de conceder Unlisted, la app no sale pública sola.
5. Pedir Unlisted con este formulario y el texto de arriba. Cuando Apple lo conceda, publicar la versión a mano.
