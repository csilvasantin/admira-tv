// Capa de precio (JEN-6, 24-nov-2026): datos que el player pinta ENCIMA del vídeo (precio y unidades),
// para cambiar el precio en segundos sin generar un clip nuevo. Solo números y dos etiquetas cortas.
export function cleanOverlay(raw) {
  if (!raw || typeof raw !== "object") return null;
  const precio = Number(raw.precio), unidades = Number(raw.unidades);
  if (!Number.isFinite(precio) || precio < 0 || precio > 1e9) return null;
  if (!Number.isFinite(unidades) || unidades < 0 || unidades > 1e9) return null;
  const txt = (v, d) => String(v == null ? d : v).replace(/[<>]/g, "").trim().slice(0, 40) || d;
  return { plantilla: "precio-unidades", precio: Math.round(precio * 100) / 100, unidades: Math.round(unidades),
    etiquetaPrecio: txt(raw.etiquetaPrecio, "Tesla Model 3"), etiquetaUnidades: txt(raw.etiquetaUnidades, "Número de vehículos") };
}
