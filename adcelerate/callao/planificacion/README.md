# CallaoCityLight 4D · plantilla de contenidos y programación

Borrador editorial del 21-dic-2026 para completar las siete superficies vacías de la demo de [la plaza de Callao](https://admira.tv/adcelerate/callao/). No activa emisión: el visor no carga esta carpeta y el JSON no es un cuerpo de importación de la API de playlists. Stock, playlists y equipos físicos conservan su estado.

La ficha editable está en [plantilla.json](plantilla.json). Los identificadores de `stock_por_bloque`, las fechas y la aprobación quedan sin rellenar hasta elegir material con derechos y revisar el resultado.

## Formatos y destinos existentes

Todos los píxeles de esta tabla son los lienzos que utiliza hoy el gemelo, tomados de [surfaces.js](../surfaces.js). Las medidas de Prensa no son una especificación de entrega al operador.

| Nº | Superficie | Pantalla virtual | Hashtag exacto | Lienzo del gemelo | Referencia del Adaptador |
|---|---|---|---|---|---|
| 03 | Cines Callao · plaza | `virtual-callao-cines` | `callaoCines` | 1696 × 1664 | `callao-city-lights-cines-callao-plaza` |
| 04 | Cines Callao · Gran Vía | `virtual-callao-granvia` | `callaoGranVia` | 2144 × 1664 | `callao-city-lights-cines-callao-gran-via` |
| 05 | Palacio de la Prensa · marquesina | `virtual-callao-prensa` | `callaoPalacioPrensa` | 1920 × 360 | Pendiente de ficha propia |
| 06 | Palacio de la Prensa · lateral oeste | `virtual-callao-prensa-oeste` | `callaoPalacioPrensa` | 640 × 360 | Pendiente de ficha propia |
| 07 | Palacio de la Prensa · lateral este | `virtual-callao-prensa-este` | `callaoPalacioPrensa` | 640 × 360 | Pendiente de ficha propia |
| 08 | Palacio de la Prensa · taquilla oeste | `virtual-callao-taquilla-oeste` | `callaoTaquillaOeste` | 1080 × 1200 | Pendiente de ficha propia |
| 09 | Palacio de la Prensa · taquilla este | `virtual-callao-taquilla-este` | `callaoTaquillaEste` | 1080 × 1200 | Pendiente de ficha propia |

Las superficies 01 y 02 quedan fuera: `virtual-callao-eci` / `CallaoECI` y `virtual-callao-fnac` / `callaoFNAC`. No cambiar sus etiquetas, piezas, orden ni duración.

## Coordinación con el trabajo de Neo

Se revisó el [PR #207 de admira-studio](https://github.com/csilvasantin/admira-studio/pull/207), ya fusionado al preparar este borrador. Su catálogo del Circuito Gran Vía resuelve las dos fachadas de Cines Callao y otros cinco archivos de teatros fuera de esta demo. Se reutilizan sus dos identificadores de Cines; no se crea otra ficha del Adaptador ni se repite su trabajo de formatos.

Las siete superficies pendientes de esta plaza **no son** los siete archivos de entrega del circuito comercial. Las cinco de Palacio de la Prensa no figuran en ese catálogo. No aplicarles los cortes, resoluciones, bitrate o condiciones comerciales de Rialto, Lope de Vega o Coliseum. Para una entrega real de Prensa hace falta su ficha vigente, proporcionada por su operador.

## Cinco grupos de contenido para siete superficies

El visor agrupa sus players por hashtag. Las tres caras de la marquesina comparten `callaoPalacioPrensa`: reciben la misma playlist y el mismo medio; no hay tres canales independientes. Los otros cuatro hashtags tienen su propio grupo.

El player conserva la relación de aspecto. Una pieza para la marquesina ancha y sus laterales 16:9 debe revisarse en las tres vistas: puede dejar bandas. Esta plantilla no propone un mural repartido entre caras ni cortes de un atlas. Diseñar una composición sencilla que siga siendo legible en ambos lienzos, o resolver esa adaptación por separado antes de aprobarla.

Propuesta editorial, todavía sin piezas seleccionadas:

| Grupo | Apertura · 10 s | Demostración · 10 s | Cierre · 10 s |
|---|---|---|---|
| Cines · plaza | Identidad Admira / CallaoCityLight 4D | Movimiento y profundidad sobre la fachada | Marca y cierre legible |
| Cines · Gran Vía | Variante de la misma identidad | Composición adaptada a la fachada más ancha | Marca y cierre legible |
| Prensa · tres caras | Identidad con elementos grandes | Motivo sencillo legible en frente y laterales | Marca sin texto pequeño |
| Taquilla oeste | Identidad vertical | Detalle de la propuesta creativa | Marca y llamada breve |
| Taquilla este | Identidad vertical | Variante complementaria del detalle | Marca y llamada breve |

Los tres bloques forman un **ejemplo de bucle de 30 s por grupo**, no una reserva, un horario aprobado ni una orden de emisión. Los offsets del JSON son relativos al ejemplo, no horas. No se garantiza sincronización entre los cinco grupos ni con ECI/Fnac. Preparar versiones sin dependencia del sonido y sin reutilizar piezas de otros anunciantes sin autorización. Ninguno de estos encargos se ha enviado a un generador.

## Revisión antes de activar

1. Elegir las piezas y confirmar sus derechos; rellenar `stock_por_bloque` con sus identificadores reales y las duraciones acordadas. No inventar identificadores ni reetiquetar material de ECI/Fnac.
2. Adaptar Cines con los dos formatos del catálogo de Studio. En Prensa, usar los lienzos del gemelo solo para previsualizar; confirmar las especificaciones por separado si se prepara entrega al operador.
3. Revisar legibilidad, bandas y finales de bucle en las siete vistas. Comprobar especialmente que las tres caras de Prensa funcionan con una sola fuente.
4. Acordar fechas, horas y zona `Europe/Madrid`, quién aprueba y qué pieza va en cada bloque. Hasta entonces, `activar` sigue en `false` y la programación no tiene fechas.
5. Si se autoriza una futura activación, aplicar el cambio mediante el flujo de programación existente, con alcance a estos cinco hashtags y retorno propio. Este documento no ejecuta ese paso. Verificar después que ECI/Fnac conservan su emisión.

Pendiente concreto: seleccionar tres piezas propias de Admira para probar primero las dos fachadas de Cines, aprovechando los formatos de Neo. No se programa una nueva continuación automática.
