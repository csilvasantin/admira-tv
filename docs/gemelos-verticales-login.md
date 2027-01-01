# Gemelos verticales detrás del login / Vertical twins behind login (#8622)

ES: Retoma de la PR #425 solo la protección de acceso y la lectura autenticada de órdenes.
`/gemelo-vertical/`, `/canal?screen=virtual-admiranext01-vertical`, `/canal?screen=virtual-admiranext05-vertical`,
`/demo/gemelos-verticales/` y `/api/pong-twin` requieren la misma sesión que los demás paneles de admira.tv.
Las pantallas reales (01V `admiranext01-b`, 05V `admiranext05-b`, Philips 07 `p7-mupi` y `terminator-philips`) conservan su acceso.
No cambia la lógica del Pong ni de los anuncios.

EN: Takes only the access protection and authenticated command reading from PR #425.
The vertical twin pages, their channel views, the demo and the command mirror require the same session as the other admira.tv panels.
Physical screens keep their existing access. Pong and advertising logic are unchanged.

Rollback / Vuelta atrás: admira.tv v.01.01.2027.r38.11:45, etiqueta `retorno/admiratv-pre-r39-20270101`.
