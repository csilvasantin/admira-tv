# Demos y dosieres de las veinte soluciones

Continuación de los encargos #8548 y #8550, misión FLT-103071.

## Cambio preparado

Los veinte dosieres españoles y los veinte ingleses se generan desde las fichas aprobadas de `apps/home-catalog.json`, con Cartelería Digital heredada de `apps/public-catalog.json`. Los nombres y las descripciones se copian sin reescritura. Estos catálogos no contienen hashtags comerciales; el generador conserva literalmente cualquier campo de hashtags que se añada a la fuente, sin inventarlos ni traducirlos.

Los PDF viven en `apps/pdf/`: `<slug>.pdf` para español y `<slug>-en.pdf` para inglés. Se entregan como descargas públicas mediante una lista cerrada de las veinte soluciones. Los documentos antiguos de la lanzadera mantienen su almacenamiento R2 y su lista de acceso. El botón selecciona el documento del idioma activo en cada clic.

La ruta `/en/` reutiliza la portada mediante una reescritura de Pages. La elección explícita de idioma gana a la preferencia guardada. El sello de la portada reutiliza el cargador de versión existente; no atribuye la publicación a un agente distinto del que conste en el release.

## Inventario provisional y bloqueo

`media-inventory-8550.json` contiene una propuesta para cada solución y los metadatos exactos de las piezas seleccionadas del índice recuperado durante #8548. Se descargaron catorce piezas de esa biblioteca para consultar duración y cuatro fotogramas de cada una. Esto no equivale a una revisión de reproducción completa ni valida una cortinilla canónica.

No se ha podido completar el inventario exigido con una sesión autorizada de navegador: tanto la sesión headless local como el contexto headless existente de Mac Studio recibieron 401 y acceso con Google al visitar `admira.studio/stock`. No se copiaron cookies ni credenciales y no se modificaron fichas, comentarios o hashtags de Stock.

El índice recuperado no contiene una demo específica para Admira.app, Dirección de Proyecto, Instalación y Mantenimiento o Gestión de Incidencias. Varias piezas relacionadas muestran sólo salidas creativas o un gemelo con pedidos simulados y sin audio; sus límites figuran en cada asignación. Hace falta comprobar la colección con sesión autorizada y revisar las cortinillas antes de sustituir los vídeos pendientes.

Se mantienen los cuatro vídeos ya publicados. Los dieciséis vídeos pendientes no se presentan como disponibles. Este cambio no satisface todavía el criterio de veinte demos reales y ningún «pronto», y no autoriza a cerrar la misión como hecha.

## Verificación y continuación

```sh
python3 -m venv /tmp/admira-tv-pdf-build
/tmp/admira-tv-pdf-build/bin/python -m pip install -r tools/pdf-requirements.txt
/tmp/admira-tv-pdf-build/bin/python tools/gen-solution-dossiers.py --check
/tmp/admira-tv-pdf-build/bin/python -m unittest discover -s tools -p test_solution_dossiers.py
python3 tools/gen-apps-grid.py --check
node --test public-showcase.test.mjs pilares.test.mjs portada-idioma.test.mjs solution-dossiers.test.mjs sella-versiones.test.mjs version-watch.test.mjs en-antena-login.test.mjs auth-redirect.test.mjs release-preflight.test.mjs
```

Antes de publicar: completar el inventario autorizado, reemplazar las demos pendientes, revisar la rama y su PR, crear un tag de rollback sobre el commit que realmente sirva producción, sellar el release y ejecutar `deploy.sh` desde Mac Studio o, si no está disponible, desde Mac Mini. Verificar en producción ES/EN, las cuarenta descargas, los vídeos, el acceso a paneles y el sello. Registrar las capturas y el informe en Yokup antes del acuse de cierre.
