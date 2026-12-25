# Callao · Google Street View y pantallas del gemelo

Entrada: https://admira.tv/adcelerate/callao/. La aplicación CallaoCityLights de Win95 conserva las fotos y los enlaces a Unreal y añade esta plaza real.

**PalacioPrensa4D** es una demo independiente en Inicio → Documentos → Demos de Win95. Abre `https://admira.tv/adcelerate/callao/?demo=palacioprensa4d`: sólo las tres caras de la marquesina y las dos taquillas de Palacio de la Prensa. Empieza en la 01, abajo a la izquierda, marcada como principal; selección, recorrido, superposiciones y lecturas de emisión quedan limitados a esas cinco superficies. La entrada sin parámetro conserva la plaza completa de CallaoCityLights. El perfil no asigna contenido ni modifica Stock, playlists o equipos físicos.

**Fnac&Palacio4d** se abre desde Demos de Win95 o `?demo=fnacpalacio4d`. Reúne sólo Fnac y Palacio 01–05, empieza en la principal 01 y añade «Ver Fnac» y «Ver Palacio». Cada superficie mantiene su panorama, calibración y hashtag; Fnac no recibe el contenido común de Palacio. PalacioPrensa4D y la plaza completa conservan sus perfiles.

Reutiliza la navegación por conexiones reales (`demo/best/street-walk.js`), el player local (`screen-player.js`) y el modelo óptico (`demo/js/dooh-surfaces.js`) de CanalKiosk. La homografía de `mapping.js` es el mismo cálculo de cuatro esquinas del renderer de CanalKiosk. No se modifica el circuito de Barcelona.

## Las nueve superficies

| Nº | Superficie del gemelo | Contenido existente |
|---|---|---|
| 01 | El Corte Inglés | #CallaoECI |
| 02 | Fnac · stretch | #FnacCallao |
| 03 | Cines Callao, plaza | #callaoCines |
| 04 | Cines Callao, Gran Vía | #callaoGranVia |
| 05 | Palacio, arriba central (segmento 04) | #palacioPrensaCallao04 |
| 06 | Palacio, arriba lateral izquierdo (segmento 03) | #palacioPrensaCallao03 |
| 07 | Palacio, arriba lateral derecho (segmento 05) | #palacioPrensaCallao05 |
| 08 | Palacio, abajo izquierda, principal (segmento 01) | #palacioPrensaCallao01 |
| 09 | Palacio, abajo derecha (segmento 02) | #palacioPrensaCallao02 |

Los identificadores `callao-*` y `virtual-callao-*` son los del visor. Las caras 06/07 se nombran localmente por su orientación. PalacioPrensa4D ordena su selector y recorrido del 01 al 05 con la numeración de Carlos (21-dic-2026); conserva los IDs, números globales y las calibraciones de la plaza. «Pantalla principal» vuelve a la 01; principal indica la entrada de la demo, no un máster de sincronización. La segmentación es por pantalla, no por público. Los hashtags anteriores callaoPalacioPrensa, callaoTaquillaOeste y callaoTaquillaEste son alias de ese destino; callaoFNAC es alias de FnacCallao. El destino común #palacioPrensaCallao sólo se usa cuando el hashtag específico 01–05 no tiene imágenes o vídeos. Una lectura fallida muestra un error y no activa ese fallback. Las etiquetas numeradas no son alias del grupo ni entre sí. No hace falta reetiquetar las piezas comunes existentes. Las nueve caras de la maqueta no se presentan como nueve contratos, pantallas LED comerciales independientes ni inventario certificado del operador.

La lectura es exclusivamente GET `/api/emision?screen=virtual-callao-…&tag=…`. Sólo se reproduce una decisión de hashtag coincidente. Si falta contenido se muestra ese estado, sin tomar la parrilla de Barcelona ni piezas ajenas del Stock. Refresco cada minuto sin reiniciar una playlist que no haya cambiado. Los destinos específicos tienen players independientes; las pantallas que usan contenido común comparten el mismo player. Al aparecer o retirarse contenido específico se vuelve a resolver sólo su destino. Salir cancela las lecturas y los players; los errores no se reintentan por cada frame. Los vídeos conservan su relación de aspecto. Los controles no envían órdenes, latidos ni cambios de playlist a equipos físicos. No hay audiencia conectada ni se atribuyen afluencias de Gràcia a Callao.

## Calibración y procedencia

**Ajuste de bordes del 21-dic-2026.** Palacio 01–05 conserva las lecturas de r9. Fnac se corrige después de comprobar que una única homografía dejaba franjas del anuncio original visibles en los laterales: la imagen panorámica de esta fachada larga cambia de anchura en dos uniones intermedias. Se usan tres tramos con filas angulares medidas y una única fuente de vídeo; los recortes de origen son contiguos y la playlist no se reinicia ni se multiplica. El marco queda fuera de la emisión.

`measurements.json` guarda las esquinas de Fnac medidas por separado a zoom 4 y los dos bordes intermedios a zoom 3.2, con un visor de 1085 × 1185. Las cuatro esquinas se contrastan en una vista completa y las dos uniones en otra vista girada: el test admite menos de 4 px para las esquinas y menos de 3 px para los puntos intermedios. Son tolerancias visuales de los encuadres registrados, no una certificación topográfica ni del formato de entrega. No se guardan fotografías de Google en el repositorio. Los IDs, hashtags, tamaños de contenido y reproducción conservan sus valores.

El visor espera a que el ID solicitado y la ubicación del panorama realmente renderizado coincidan antes de mostrar la emisión. Abrir la calibración copia el encuadre actual a los campos; al cambiar de panorama, «Aplicar encuadre» espera a la llegada antes de fijar rumbo, inclinación y zoom. Así no se mide con el ID del destino y la fotografía del punto anterior.

Las mediciones originales de ECI y Cines se hicieron en Google Maps el 21-dic-2026; las seis lecturas de Fnac y Palacio se sustituyen por las del visor nativo descritas arriba. `measurements.json` conserva panorama, fecha fotográfica, encuadre, tamaño del visor y píxeles medidos; las medidas del visor de Google se convierten desde su campo vertical observado y se contrastan con el zoom nativo del renderer; `surfaces.js` contiene sus rayos angulares, calculados con `DoohSurfaces.unproject`. Es una calibración visual de demostración, no una medición topográfica. Las superposiciones sólo aparecen en su panorama exacto y desaparecen al caminar a otro. La fecha visible se obtiene del panorama activo, no del documento.

- [Punto norte de la plaza, mayo de 2025](https://www.google.com/maps/@?api=1&map_action=pano&pano=Xp-W2Sg8aqWnAyiw6uV6hA&heading=22&pitch=7&fov=45): ECI, Gran Vía, frente y oeste de Prensa, taquillas.
- [Punto central, mayo de 2025](https://www.google.com/maps/@?api=1&map_action=pano&pano=6WwMpgKoMc6l0kIKtGz76w&heading=165&pitch=20&fov=90): Fnac.
- [Punto sur, mayo de 2025](https://www.google.com/maps/@?api=1&map_action=pano&pano=nRbBW__sXBEelt45n_DouQ&heading=320&pitch=30&fov=90): Cines, fachada de la plaza.
- [Miguel Moya, marzo de 2022](https://www.google.com/maps/@?api=1&map_action=pano&pano=oJNVPM5LsMUEMDU2D7d27A&heading=305&pitch=15&fov=75): lateral este de Prensa. Su fecha diferente se muestra al entrar.

Google sirve las imágenes y su atribución en vivo. No se almacenan fotografías, teselas o capturas de Google en el repositorio. El visor usa la clave de navegador compartida ya existente, sin cambiar sus restricciones. `?cal=1` muestra un panel de medición manual: encuadre visible, cuatro clics TL/TR/BR/BL y rayos resultantes; no escribe en el servidor.

El botón de recorrido cambia explícitamente entre encuadres calibrados y espera la llegada real antes de contar nueve segundos. No representa desplazamientos a pie entre esos puntos. Para caminar se usan las flechas y conexiones nativas de Google. Arrastrar, usar rueda, cambiar pantalla o salir de la pestaña cancela el recorrido. La atribución inferior queda fuera de la capa de emisión.

Referencia sobre las dos fachadas de Cines Callao: [Callao City Lights](https://callaocitylights.es/conoce-callao-city-lights/). El alcance de esta integración es toda la plaza de la demo, incluyendo Fnac, ECI y Prensa; no los quince soportes del circuito comercial de Gran Vía.

El Stock consultado el 21-dic sólo contiene playlists específicas para ECI y Fnac. Al preparar la integración, las siete caras restantes estaban sin contenido. Desde la importación por los nuevos hashtags, cada cara de Palacio recibe su contenido específico o el común cuando falta el específico; si no hay piezas muestran «Sin contenido asignado»; esta integración no crea ni modifica piezas del Stock.

La [plantilla editorial de CallaoCityLight 4D](planificacion/README.md) prepara formatos y un ejemplo de programación para esas siete caras, agrupadas en cinco hashtags. Es un borrador sin activación, coordinado con el catálogo de formatos de Studio; el visor no lo carga.

Pruebas: `node --test adcelerate/callao/tests/*.test.cjs` y las pruebas compartidas de StreetWalk/ScreenPlayer. Verificación visual en admira.tv, 21-dic-2026: las nueve superficies encajan en sus fachadas; las visitas cambian al panorama correcto; el lateral este muestra marzo de 2022 y el resto mayo de 2025; ECI y Fnac reproducen y avanzan sus vídeos (cartela del local → contenido de PortAventura). El dominio local no está autorizado por la clave compartida.

Retornos comprobados dentro del historial de Webmaster: `vuelta-tv-pre-callao-google-maps-20261221` (a3c34cc, admira.tv anterior) y `vuelta-r726-pre-callao-plaza-real-20261221` (a762131, Win95 anterior).

## Importar desde Studio

En la ventana de importar de admira.studio, el campo Etiquetas admite `#palacioPrensaCallao01` a `#palacioPrensaCallao05` para el destino específico, `#palacioPrensaCallao` para el contenido común y `#FnacCallao` para la pantalla stretch de Fnac. Las etiquetas también se conservan cuando están en título o comentario. Se pueden usar ambas para ambos destinos; no cambian la cuenta ni la propiedad de la pieza. El visor lee el Stock y refresca cada minuto, sin copiar ni reasignar manualmente las playlists. Sólo proyecta vídeo e imagen y conserva la relación de aspecto. Los lienzos del gemelo no certifican el formato de entrega del operador.

## Ajuste visual y guardado

El botón **Ajuste** está disponible sin `?cal=1` en los tres perfiles de Callao. Edita la pantalla elegida: cuatro puntos en una cara normal y ocho en los tres tramos de Fnac. Se arrastran sobre la foto; las flechas desplazan un píxel en el encuadre actual, Mayús + flechas diez. El selector de puntos, los botones de paso, ancho/alto, zoom y «Centrar punto» permiten afinar también una esquina fuera del encuadre. La cámara no se arrastra accidentalmente mientras se mueve un punto. Rejilla y transparencia sólo son ayudas temporales del editor.

«Contenido» permite encajar manteniendo proporciones, rellenar recortando o estirar al marco. No cambia la pieza ni sus adaptaciones del Stock. «Deshacer», «Recuperar guardado» y «Restaurar original» previsualizan el resultado; cerrar descarta los cambios que no se hayan guardado.

- **Guardar aquí** conserva el ajuste en `localStorage` de este navegador. Es un ajuste local, no una publicación a otros equipos. Si el navegador bloquea ese almacenamiento se informa del fallo.
- **Guardar proyecto** guarda la geometría y el modo de contenido en `/api/surface-adjustments`, con sesión first-party de admira.tv y rol gestor owner/admin del proyecto raíz. El GET es público porque las pantallas virtuales ya lo son; no publica el editor ni su cuenta. Los visores recargan los ajustes compartidos cada minuto, salvo mientras se está editando.
- Dentro de Win95 la cookie first-party puede no viajar en el iframe. «Abrir ajuste aparte» lleva el borrador en el fragmento de una URL del mismo visor para continuar con la sesión propia de admira.tv. El fragmento se retira al importarlo, para que una recarga no vuelva a imponer un borrador antiguo. Si hace falta entrar, el enlace lleva a la entrada existente de admira.tv; no hay credenciales en el código.
- **Usar compartido** carga el ajuste del proyecto y retira la preferencia local de esa pantalla. Un guardado compartido también retira la preferencia local de la pestaña que lo realiza.

La clave de cada ajuste contiene pantalla y panorama exactos. También se conserva la geometría original que sirvió de base: una recalibración posterior del código deja de aplicar ajustes antiguos incompatibles. Se rechazan puntos no finitos, caras cruzadas, cambios de panorama/ID, filas distintas y movimientos de más de 15° por punto. La geometría guardada se proyecta de nuevo al cambiar zoom, orientación o tamaño del visor; no son coordenadas de una captura.

Al primer guardado autorizado se crea `virtual_surface_adjustments` en la D1 `PROGRAMACION_DB` ya existente. La escritura usa revisión y condición SQL atómica: un borrador con revisión antigua recibe 409 y sigue disponible para guardarlo localmente o recuperar el compartido. Se conserva `previous_payload` con el guardado anterior. No se toca ninguna tabla de playlists, permisos, claves ni equipo físico. Volver a r10 ignora estos ajustes; «Restaurar original» y «Guardar proyecto» recuperan la calibración del código con el editor actual.

Pruebas del editor/modelo/almacenamiento: `node --test adcelerate/callao/tests/*.test.cjs surface-adjustments.test.mjs`. La prueba de API usa SQLite real en memoria para validar la condición de revisión, la conservación del anterior, permisos y ausencia de cuentas editoras en la respuesta pública. El ensayo local de interacción usa un panorama simulado explícitamente identificado, sin imágenes de Google ni escritura en producción.
