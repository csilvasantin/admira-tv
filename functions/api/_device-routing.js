// Inventario externo: la pertenencia se registra en AdmiraNeXT, no se deduce del nombre del player.
const id = value => String(value || '').trim().toLowerCase();
export const routingKey = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
export function routingTags(value) {
  return [...new Set((Array.isArray(value) ? value : []).filter(t => typeof t === 'string')
    .map(t => t.trim().replace(/^#+/, '').toLowerCase()).filter(t => /^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,79}$/u.test(t)))].slice(0, 32);
}
export function deviceRoutingIndex(doc) {
  const profiles = new Map(), known = new Set();
  for (const entry of Array.isArray(doc && doc.devices) ? doc.devices : []) {
    if (!entry || !entry.element) continue;
    const element = entry.element, screen = id(entry.screen || element.player);
    if (!/^[a-z0-9][a-z0-9-]{1,79}$/.test(screen)) continue;
    const tags = routingTags(element.routingTags);
    const profile = { screen, idIoT: String(element.idIoT || ''), location: entry.location || {},
      manufacturer: String(element.manufacturer || '').slice(0, 80), family: String(element.family || '').slice(0, 80), model: String(element.model || '').slice(0, 80), routingTags: tags };
    for (const tag of tags) known.add(routingKey(tag));
    for (const alias of new Set([screen, ...(Array.isArray(element.aliases) ? element.aliases.map(id) : [])])) {
      if (!/^[a-z0-9][a-z0-9-]{1,79}$/.test(alias)) continue;
      const previous = profiles.get(alias);
      if (profiles.has(alias) && (!previous || previous.screen !== screen)) profiles.set(alias, null);
      else profiles.set(alias, profile);
    }
  }
  return { profiles, known: [...known] };
}
