# Palacio de la Prensa · Cartela / Brand card

## ES

En la emisión local de `admiranext01-b` (01V) y `virtual-admiranext01-vertical`,
el selector lee las piezas visibles del catálogo reciente y del índice completo
que llevan el hashtag existente `#palacioPrensa`. No modifica etiquetas ni Stock.
Sin piezas reproducibles, muestra una cartela negra con «Palacio de la Prensa».
Al actualizarse Stock, sustituye la cartela por las piezas; al retirarlas vuelve
a la marca. El índice completo se refresca con el ciclo de catálogo, con caché
de diez segundos en estos dos destinos. Las órdenes explícitas de sincro, mural,
previo, directo, otro hashtag o pieza forzada conservan su prioridad.

El respaldo de anuncios del Pong usa la misma marca en estos dos destinos y
detecta piezas nuevas también durante el anuncio. La otra vertical conserva su
respaldo actual.

Demo privada: `/demo/palacio/`, con Stock simulado, sin tráfico a equipos ni
escrituras en Stock. Permite vacío → pieza → vacío y ES/EN. El segundo PR añade
el acceso en Win95 › Inicio › Documentos › Demos.

Validación: `node --test palacio-respaldo.test.mjs pong-lados.test.mjs emision-stock-por-tag-8088.test.mjs`.
Con Playwright y Chrome instalados: `node tools/check-palacio-browser.cjs` prueba
el HTML real del player, ambas verticales, transición de anuncios y demo. Toda
la red de esa prueba está interceptada con datos locales.

Rollback: etiqueta `rollback/8620-palacio-cartela-base`. Publicar solo tras
aprobación expresa de Carlos con `./deploy.sh` en Mac Studio (Mac Mini únicamente
si Studio está apagado). La prueba física y el despliegue no forman parte de
las comprobaciones locales. No fusionar el PR antes de aprobar: main tiene un
workflow que publica automáticamente desde GitHub Actions y esta entrega exige
publicación desde el Mac autorizado.

## EN

Local playback on 01V and its vertical twin selects visible playable Stock
items carrying the existing `#palacioPrensa` tag, without changing tags or Stock.
An empty selection shows the black Palacio de la Prensa brand card. Stock
refresh replaces it with content automatically and restores it when empty.
The full index refreshes with the feed, with a ten-second cache on these targets.
Explicit sync, wall, preview, live, other-tag and forced-item commands keep
their priority. The Pong ad fallback uses the same card on Palacio, including
content changes during an ad.

The private `/demo/palacio/` simulator supports empty/content states and both
languages. It sends no device commands or Stock writes. Win95 Demos receives
its own entry in the companion PR. Browser checks use local fixtures; physical
verification remains pending. Rollback and deployment restrictions above apply.
