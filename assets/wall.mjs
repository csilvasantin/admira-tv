// Paredes de aparatos:
//   · «trio» (misión «Apple Watch Ultra Digital Twin», 22-nov-2026): Apple Watch Ultra, iPhone Pro Max y Samsung
//     Galaxy Fold sobre la mesa, con sus pantallas medidas en milímetros reales.
//   · «iphone-galleon» (Carlos, 23-nov-2026, t1377u): el iPhone Pro Max y el Corsair Galleon en espejo. No es un
//     mural: «sync» (por defecto) emite la playlist del iPhone (`iphone-pro-max`) en los dos, anclada al reloj del
//     servidor. Sin geometría de recorte; no se usa «extended». El iPhone sigue figurando en «trio» para que el
//     trozo del Fold no cambie, pero si este grupo está en «sync» manda sobre el mural.
// Modos: «sync» = misma playlist y mismo elemento a la vez; «extended» = una composición recortada; «own» = cada
// uno con su playlist. Misma matemática en la app nativa (tools/apple-watch-player/AdmiraWatchPlayer/Wall.swift).
export const WALL_MODES = Object.freeze(['own', 'sync', 'extended']);

/** Pantallas en mm (x, y desde la esquina superior izquierda de la pared; w, h del área visible), alineadas por abajo. */
export const WALLS = Object.freeze({
  trio: Object.freeze({
    screen: 'trio',
    devices: Object.freeze({
      'apple-watch-ultra': Object.freeze({ x: 0, y: 109, w: 35, h: 43 }),
      'iphone-pro-max': Object.freeze({ x: 55, y: 0, w: 70, h: 152 }),
      'samsung-fold': Object.freeze({ x: 145, y: 0, w: 143, h: 152 }),
    }),
  }),
  // Membresía de espejo, no mural: las medidas no se usan para recortar (el modo por defecto es sync).
  'iphone-galleon': Object.freeze({
    screen: 'iphone-pro-max',
    devices: Object.freeze({
      'iphone-pro-max': Object.freeze({ x: 0, y: 0, w: 70, h: 152 }),
      'corsair-galleon-100': Object.freeze({ x: 80, y: 0, w: 1, h: 1 }),
    }),
  }),
});

/** Modo si el grupo aún no tiene estado en /api/wall. El espejo iPhone·Galleon nace en sync. */
export function defaultWallMode(group) {
  return group === 'iphone-galleon' ? 'sync' : 'own';
}

/** Caja que envuelve todas las pantallas de la pared (mm). */
export function wallBox(wall) {
  const rects = Object.values(wall?.devices || {});
  if (!rects.length) return { w: 0, h: 0 };
  return { w: Math.max(...rects.map(r => r.x + r.w)), h: Math.max(...rects.map(r => r.y + r.h)) };
}

/** Todas las paredes de las que forma parte una pantalla, en el orden de WALLS. */
export function wallsOf(screen) {
  return Object.keys(WALLS).filter(group => Object.hasOwn(WALLS[group].devices, screen));
}

/** La primera pared de la que forma parte una pantalla, si alguna. */
export function wallOf(screen) {
  return wallsOf(screen)[0] || null;
}

/**
 * Qué pared manda para una pantalla: si alguna está en «sync» (espejo), esa; si no, una en «extended»;
 * si no, la primera en «own». Así el iPhone puede espejar al Galleon sin sacar su hueco del mural del Fold.
 */
export function resolveWall(screen, modeOf = defaultWallMode) {
  const groups = wallsOf(screen);
  if (!groups.length) return null;
  const mode = group => {
    const value = modeOf(group);
    return validWallMode(value) ? value : defaultWallMode(group);
  };
  const sync = groups.find(group => mode(group) === 'sync');
  if (sync) return { group: sync, mode: 'sync' };
  const extended = groups.find(group => mode(group) === 'extended');
  if (extended) return { group: extended, mode: 'extended' };
  const group = groups[0];
  return { group, mode: mode(group) };
}

/**
 * Trozo de la composición (vídeo o imagen de sourceW × sourceH) que pinta un aparato en modo extendido: la composición
 * cubre la caja de la pared (cover, centrada) y el trozo es el rectángulo de su pantalla, en fracciones 0..1 del original.
 * Puede salirse de 0..1 si la pantalla queda fuera de la composición (no pasa con cover).
 */
export function sliceFor(wall, screen, sourceW, sourceH) {
  const rect = wall?.devices?.[screen];
  const box = wallBox(wall);
  if (!rect || !(sourceW > 0) || !(sourceH > 0) || !(box.w > 0) || !(box.h > 0)) return null;
  const scale = Math.max(box.w / sourceW, box.h / sourceH); // mm por píxel de la composición
  const drawnW = sourceW * scale, drawnH = sourceH * scale;
  const offsetX = (box.w - drawnW) / 2, offsetY = (box.h - drawnH) / 2;
  return { x: (rect.x - offsetX) / drawnW, y: (rect.y - offsetY) / drawnH, w: rect.w / drawnW, h: rect.h / drawnH };
}

/** Rectángulo (en píxeles de la vista) donde hay que pintar la composición ENTERA para que la vista enseñe su trozo. */
export function layerFrame(slice, viewW, viewH) {
  if (!slice || !(slice.w > 0) || !(slice.h > 0)) return { x: 0, y: 0, w: viewW, h: viewH };
  const w = viewW / slice.w, h = viewH / slice.h;
  return { x: -slice.x * w, y: -slice.y * h, w, h };
}

/** Rectángulo de origen en píxeles de la composición (para drawImage con recorte). */
export function sourceRect(slice, sourceW, sourceH) {
  if (!slice) return { x: 0, y: 0, w: sourceW, h: sourceH };
  return { x: slice.x * sourceW, y: slice.y * sourceH, w: slice.w * sourceW, h: slice.h * sourceH };
}

/** Estado válido de la pared que guarda /api/wall. */
export function validWallMode(mode) {
  return WALL_MODES.includes(mode);
}
