export const PUBLIC_MEDIA_SLUGS = new Set([
  "dashboard", "digitalsignage", "contentcatalogue", "support", "pushnotifications",
  "virtualassistant", "gamification", "iotmanager", "videoanalytics", "radioanalytics",
  "socialwifi", "queuemanager", "roombooking", "audiobranding", "olfactorymarketing",
  "virtualreality", "augmentedreality", "xpaceos", "yarig", "xtore-recuperar-encuadres", "xtore-analizar-solo-camara", "xtore-preparar-detector", "xtore-audiencia-sesion", "xtanco-demo-pantallas", "xtore-camara-arranque", "xtore-id-pasos", "xtanco-resetaudiencia", "xtanco-visitas-con-objetivo", "xtore-dooh-dia-hora", "xtore-conectar-pestanas", "xtanco-categorias-interactivas"
]);

export function publicMediaFile(file, extension) {
  const match = new RegExp("^([a-z0-9_-]+)\\." + extension + "$", "i").exec(String(file || ""));
  return match && PUBLIC_MEDIA_SLUGS.has(match[1].toLowerCase()) ? match[0] : "";
}

// Los dosieres de la portada se publican junto al HTML, en ES y EN. Esta lista
// no amplía la de vídeos ni concede acceso a ficheros arbitrarios del proyecto.
export const HOME_PDF_SLUGS = new Set([
  "admira-studio", "locuciones-musica", "imagenes-videos", "adaptador-formatos",
  "admira-store", "circuitos", "inventario-espacios", "xperiencias",
  "admira-tv", "digitalsignage", "hilo-musical", "turnos",
  "admira-app", "direccion-proyecto", "instalacion-mantenimiento", "incidencias",
  "admira-biz", "dooh", "retail-media", "venta-asistida"
]);

export function homePdfFile(file) {
  const match = /^([a-z0-9-]+)\.pdf$/.exec(String(file || ""));
  if (!match) return "";
  return HOME_PDF_SLUGS.has(match[1].replace(/-en$/, "")) ? match[0] : "";
}
