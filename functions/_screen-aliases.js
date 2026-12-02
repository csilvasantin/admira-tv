// Philips 86BDL3650Q de la sala Terminator: un solo aparato, dos IDs históricos.
// p7-mupi es la identidad de flota y el emparejamiento con Xtore.
// terminator-philips es el destino de AdmiraDesk (PR 280).
// Canal, emparejamiento, playlist, vista previa y lanzadera tratan ambos como la misma sesión.
export const PHILIPS07_CANONICAL = "p7-mupi";
export const PHILIPS07_ALIASES = Object.freeze(["p7-mupi", "terminator-philips"]);

export function isPhilips07(id) {
  return PHILIPS07_ALIASES.includes(String(id || "").trim().toLowerCase());
}

export function canonicalScreen(id) {
  const screen = String(id || "").trim().toLowerCase();
  return isPhilips07(screen) ? PHILIPS07_CANONICAL : screen;
}

/** Todas las identidades equivalentes, canónica primero. Vacío si no hay id. */
export function screenAliases(id) {
  const screen = String(id || "").trim().toLowerCase();
  if (!screen) return [];
  return isPhilips07(screen) ? [...PHILIPS07_ALIASES] : [screen];
}

/** Lectura de emparejamiento: canónica primero; si está vacía, el resto de alias. */
export async function readAliasedPairing(ns, device) {
  const ids = screenAliases(device);
  let fallback = { source: null, revision: 0 };
  const seen = new Set();
  for (const id of [canonicalScreen(device), ...ids]) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const pairing = await ns.getByName("physical:" + id).readPairing();
    if (pairing && pairing.source) return pairing;
    if (pairing && Number(pairing.revision) > Number(fallback.revision || 0)) fallback = pairing;
  }
  return fallback;
}
