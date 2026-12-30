// Admirito Creativo · generador de ideas para tinta electrónica SY11-ab (admira.tv).
// Cada idea va firmada por un consejero de AdmiraNeXT aplicando su guía de estilo viva
// (admira.live/api/consejeros/estilo) y las valoraciones 👍/👎 de Carlos.
// Usa Grok (xAI /v1/responses con env.XAI_API_KEY) y guarda historial en env.ACCESS (KV).

const HISTORY_KEY = 'admirito-eink:history';
const LATEST_KEY = 'admirito-eink:latest';
const MINUTE_PREFIX = 'admirito-eink:m:';
const STYLE_CACHE_PREFIX = 'admirito-eink:estilo-cache:';
export const RATINGS_KEY = 'admirito-eink:ratings:v1';
const HISTORY_MAX = 36;
const MINUTE_TTL_S = 86400;
const STYLE_CACHE_TTL_S = 120;
const STYLE_API_DEFAULT = 'https://www.admira.live/api/consejeros/estilo';

export const CONSEJEROS_ADMIRITO = Object.freeze([
  { slug: 'john-lasseter', persona: 'John Lasseter', apellido: 'Lasseter', hashtag: 'jlasseter', creativo: true },
  { slug: 'walt-disney', persona: 'Walt Disney', apellido: 'Disney', hashtag: 'wdisney', creativo: true },
  { slug: 'dieter-rams', persona: 'Dieter Rams', apellido: 'Rams', hashtag: 'drams', creativo: true },
  { slug: 'george-lucas', persona: 'George Lucas', apellido: 'Lucas', hashtag: 'glucas', creativo: true },
  { slug: 'jony-ive', persona: 'Jony Ive', apellido: 'Ive', hashtag: 'jive', creativo: true },
  { slug: 'ryan-reynolds', persona: 'Ryan Reynolds', apellido: 'Reynolds', hashtag: 'rreynolds', creativo: true },
  { slug: 'carlos-silva', persona: 'Carlos Silva', apellido: 'Silva', hashtag: 'csilva', creativo: true },
  { slug: 'carlo-bonomi', persona: 'Carlo Bonomi', apellido: 'Bonomi', hashtag: 'cbonomi', creativo: true },
  { slug: 'steve-jobs', persona: 'Steve Jobs', apellido: 'Jobs', hashtag: 'sjobs', creativo: false },
  { slug: 'steve-wozniak', persona: 'Steve Wozniak', apellido: 'Wozniak', hashtag: 'swozniak', creativo: false },
  { slug: 'warren-buffett', persona: 'Warren Buffett', apellido: 'Buffett', hashtag: 'wbuffett', creativo: false },
  { slug: 'elon-musk', persona: 'Elon Musk', apellido: 'Musk', hashtag: 'emusk', creativo: false },
  { slug: 'jensen-huang', persona: 'Jensen Huang', apellido: 'Huang', hashtag: 'jhuang', creativo: false },
  { slug: 'mira-murati', persona: 'Mira Murati', apellido: 'Murati', hashtag: 'mmurati', creativo: false },
]);

// Ruleta ponderada hacia los consejeros creativos (aparecen 2 veces frente a 1 de los racionales).
const RULETA_CONSEJEROS = [
  ...CONSEJEROS_ADMIRITO.filter((c) => c.creativo),
  ...CONSEJEROS_ADMIRITO,
];

export function pickConsejero(minute, slugOverride = '') {
  const clean = String(slugOverride || '').trim().toLowerCase();
  if (clean) {
    const found = CONSEJEROS_ADMIRITO.find((c) => c.slug === clean || c.hashtag === clean.replace(/^#/, ''));
    if (found) return found;
  }
  const idx = Math.abs(Number(minute) || 0) % RULETA_CONSEJEROS.length;
  return RULETA_CONSEJEROS[idx];
}

export const IDEA_BANK = [
  { categoria: 'ESCAPARATE VIVO', cliente: 'Flagship retail · moda y café', titulo: 'El espejo que dibuja tu lluvia en color', idea: 'Cuando llueve fuera, las pantallas convierten las gotas en pinceladas animadas que siguen a quien se detiene y revelan la bebida caliente del día.', impacto: 'Trigger meteo + cámara de presencia en admira.tv.' },
  { categoria: 'STORYTELLING', cliente: 'Parques y ocio familiar', titulo: 'Una historia de 15 s que cambia con la cola', idea: 'Cada minuto de espera desbloquea un capítulo animado de la mascota del parque, con guiños en directo al tiempo real de embarque.', impacto: 'Guion dinámico conectado al sensor de aforo.' },
  { categoria: 'ANIMACIÓN 3D', cliente: 'Centros comerciales', titulo: 'El personaje que salta entre pantallas', idea: 'Un pequeño avatar cruza el pasillo saltando de un tótem al siguiente al ritmo de las pisadas del público, guiando hacia restauración.', impacto: 'Sincro multipantalla milimétrica en XpaceOS.' },
  { categoria: 'AVATAR CREATIVO', cliente: 'Cafeterías y QSR', titulo: 'Admirito barista sugiere según tu humor', idea: 'Un avatar amable en el menú board propone una combinación sorpresa del día con tono cercano y animación breve cuando baja el tráfico.', impacto: 'Modo hora valle activado por franja horaria.' },
  { categoria: 'DOOH · GRAN FORMATO', cliente: 'Plazas y gran pantalla LED', titulo: 'Postales animadas del cielo de la ciudad', idea: 'La fachada LED reinterpreta la luz real del atardecer en estilo cómic de cuatro tintas, invitando a mirar arriba a cada hora en punto.', impacto: 'Carrusel horario sincronizado con luz solar.' },
  { categoria: 'RETAIL INTERACTIVO', cliente: 'Tiendas de deporte', titulo: 'Reto de ritmo de 20 s en el escaparate', idea: 'Una silueta animada marca un paso de calentamiento; quien la imita desde la acera enciende la barra de energía y desbloquea un cupón QR.', impacto: 'Sensor de movimiento + QR rotativo en tienda.' },
  { categoria: 'EXPERIENCIA', cliente: 'Hoteles y recepción', titulo: 'Mapa ilustrado del barrio que respira', idea: 'Un mapa de libro ilustrado cambia del desayuno a la cena: cafés humeantes por la mañana, museos al mediodía y terrazas al atardecer.', impacto: 'Programación por franja horaria en admira.tv.' },
  { categoria: 'ANIMACIÓN', cliente: 'Librerías y cultura', titulo: 'Portadas que cobran vida durante 8 s', idea: 'Cada portada recomendada se anima con un gesto mínimo —una hoja que vuela o una lámpara que parpadea— sin ruido visual.', impacto: 'Bucle suave en vertical 9:16 con pausa editorial.' },
  { categoria: 'STORYTELLING', cliente: 'Supermercados y frescos', titulo: 'El viaje de la naranja desde el huerto', idea: 'Una microfábula animada de tres viñetas en frutería cuenta de dónde viene el producto de temporada y en qué receta brilla hoy.', impacto: 'Plantilla editable desde Pixeria en 1 clic.' },
  { categoria: 'TINTA ELECTRÓNICA', cliente: 'Salas de reuniones y oficinas', titulo: 'Cartel de puerta con viñeta creativa', idea: 'Entre reunión y reunión, la placa de tinta electrónica de la sala regala un reto creativo de un minuto para romper el hielo.', impacto: 'Bajo consumo extremo y refresco solo al cambiar.' },
  { categoria: 'RETAIL · VITRINA', cliente: 'Joyería y relojería', titulo: 'Reloj narrativo para cada hora en punto', idea: 'A cada hora exacta, un autómata animado aparece dos segundos tras la vitrina para presentar una pieza distinta de la colección.', impacto: 'Trigger horario exacto sincronizado en red.' },
  { categoria: 'EXPERIENCIA', cliente: 'Aeropuertos y estaciones', titulo: 'Respiro visual de 30 s entre vuelos', idea: 'Una pausa en blanco, negro y amarillo invita a estirar los hombros y muestra puerta y clima del destino como cartel clásico.', impacto: 'Datos en vivo con diseño de alta legibilidad.' },
];

export function formatMadridTime(date) {
  const parts = new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZoneName: 'short',
    hour12: false,
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t)?.value || '';
  const tzRaw = get('timeZoneName');
  const zonaMadrid = tzRaw.includes('2') || tzRaw === 'CEST' ? 'CEST' : 'CET';
  return {
    horaMadrid: get('hour') + ':' + get('minute'),
    fechaMadrid: get('day') + '/' + get('month') + '/' + get('year'),
    zonaMadrid,
  };
}

/**
 * Limpia texto y recorta SIEMPRE en límite de palabra (nunca a mitad de palabra).
 */
export function cleanTextWordSafe(s, maxLen) {
  const norm = String(s || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!maxLen || norm.length <= maxLen) return norm;
  const slice = norm.slice(0, maxLen + 1);
  const sentMatches = [...slice.matchAll(/[.!?](?=\s|$)/g)];
  if (sentMatches.length) {
    const lastEnd = sentMatches[sentMatches.length - 1].index + 1;
    if (lastEnd >= Math.floor(maxLen * 0.45)) {
      return slice.slice(0, lastEnd).trim();
    }
  }
  const lastSpace = slice.lastIndexOf(' ');
  let cut = lastSpace > Math.floor(maxLen * 0.45) ? slice.slice(0, lastSpace) : norm.slice(0, maxLen);
  cut = cut.replace(/[,;:\-–—¿¡(]+$/, '').trim();
  // Evita dejar preposición o artículo suelto al final
  const words = cut.split(' ');
  while (words.length > 2 && /^(de|del|la|el|en|a|y|o|con|por|para|un|una|los|las|al|que)$/i.test(words[words.length - 1])) {
    words.pop();
  }
  return words.join(' ').replace(/[,;:\-–—]+$/, '').trim();
}

const IDEA_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    categoria: { type: 'string' },
    cliente: { type: 'string' },
    titulo: { type: 'string' },
    idea: { type: 'string' },
    impacto: { type: 'string' },
  },
  required: ['categoria', 'cliente', 'titulo', 'idea', 'impacto'],
};

const SYSTEM_PROMPT = [
  'Eres Admirito en tu versión creativa: el asistente nube creativo de Admira (admira.tv / AdmiraNeXT).',
  'Hablas en español de España, cálido, chispeante, concreto y muy visual.',
  'Tu misión es generar UNA idea creativa original y accionable para mostrar en una pantalla de tinta electrónica de 480x800 píxeles, firmada con el estilo vivo del consejero asignado.',
  'Territorios: storytelling visual, animación, experiencias interactivas de digital signage / retail / DOOH / escaparates / avatares / parques / eventos para clientes de Admira.',
  'Reglas de formato (ESTRICTAS para que quepa completo sin truncar ni una sola palabra en 480x800):',
  '- categoria: 1 a 3 palabras en mayúsculas (máx 20 caracteres).',
  '- cliente: sector o tipo de espacio concreto (máx 30 caracteres).',
  '- titulo: titular potente y memorable (máx 46 caracteres, sin comillas ni emojis, frase completa).',
  '- idea: explicación clara, viva y concreta en 1 o 2 frases COMPLETAS (entre 85 y 155 caracteres, terminada en punto, sin emojis).',
  '- impacto: cómo se activa en pantalla en 1 frase corta COMPLETA (máx 60 caracteres, terminada en punto).',
  '- NUNCA repitas ni parafrasees ninguno de los títulos recientes prohibidos.',
].join('\n');

function extractOutputText(payload) {
  const fromResponses = payload?.output
    ?.find((item) => item?.type === 'message')
    ?.content?.find((item) => item?.type === 'output_text')?.text;
  if (fromResponses) return fromResponses;
  return payload?.choices?.[0]?.message?.content || '';
}

export async function fetchEstiloConsejero(env, consejero, fetchImpl = fetch, bypassCache = false) {
  const kv = env?.ACCESS;
  const cacheKey = STYLE_CACHE_PREFIX + consejero.slug;
  if (kv && !bypassCache) {
    try {
      const cached = await kv.get(cacheKey, { type: 'json' });
      if (cached && typeof cached === 'object' && cached.slug === consejero.slug) {
        return cached;
      }
    } catch (_) {}
  }

  const base = env?.ADMIRITO_STYLE_API || STYLE_API_DEFAULT;
  try {
    const res = await fetchImpl(base + '?slug=' + encodeURIComponent(consejero.slug), {
      headers: { accept: 'application/json', 'user-agent': 'admira-tv-admirito-eink' },
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.ok && data.guia) {
        if (kv) {
          try { await kv.put(cacheKey, JSON.stringify(data.guia), { expirationTtl: STYLE_CACHE_TTL_S }); } catch (_) {}
        }
        return data.guia;
      }
    }
  } catch (_) {}

  return {
    slug: consejero.slug,
    persona: consejero.persona,
    hashtag: consejero.hashtag,
    version: 1,
    tono: 'Cálido, visual y directo en español de España.',
    ritmo: 'Titular claro, escena concreta y remate accionable.',
    composicion: 'Un foco visual limpio con contraste BWRY.',
    paletaVisual: 'Negro tinta, blanco papel, amarillo foco y rojo acento.',
    ganchos: [],
    siHacer: [],
    noHacer: [],
    leccionesRecientes: [],
  };
}

export async function readRatingsForConsejero(env, slug) {
  const kv = env?.ACCESS;
  if (!kv) return { ups: [], downs: [] };
  try {
    const raw = await kv.get(RATINGS_KEY, { type: 'json' });
    const list = Array.isArray(raw) ? raw : [];
    const mine = list.filter((r) => r && r.consejeroSlug === slug);
    const ups = mine.filter((r) => r.voto === 'up').slice(0, 3);
    const downs = mine.filter((r) => r.voto === 'down').slice(0, 3);
    return { ups, downs };
  } catch (_) {
    return { ups: [], downs: [] };
  }
}

export function buildStylePrompt({ consejero, guia, ratings, angle, recentTitles }) {
  const avoid = (recentTitles || []).slice(-24).map((t, i) => (i + 1) + '. ' + t).join('\n');
  const lines = [
    'Genera una idea creativa completamente nueva enfocada en: ' + angle + '.',
    '',
    'ESTILO DEL CONSEJERO QUE FIRMA ESTA IDEA: ' + consejero.persona + ' (#' + consejero.hashtag + ', guía v' + (guia?.version || 1) + ')',
  ];
  if (guia) {
    if (guia.tono) lines.push('- Tono: ' + guia.tono);
    if (guia.ritmo) lines.push('- Ritmo: ' + guia.ritmo);
    if (guia.composicion) lines.push('- Composición: ' + guia.composicion);
    if (guia.paletaVisual) lines.push('- Paleta / claves visuales: ' + guia.paletaVisual);
    if (Array.isArray(guia.ganchos) && guia.ganchos.length) lines.push('- Ganchos preferidos: ' + guia.ganchos.slice(0, 3).join(' | '));
    if (Array.isArray(guia.siHacer) && guia.siHacer.length) lines.push('- Sí hacer: ' + guia.siHacer.slice(0, 3).join(' | '));
    if (Array.isArray(guia.noHacer) && guia.noHacer.length) lines.push('- No hacer: ' + guia.noHacer.slice(0, 3).join(' | '));
    if (Array.isArray(guia.leccionesRecientes) && guia.leccionesRecientes.length) {
      lines.push('- Lecciones recientes aprendidas: ' + guia.leccionesRecientes.slice(0, 3).map((l) => l.leccion || l).join(' | '));
    }
  }
  if (ratings?.ups?.length) {
    lines.push('', 'EJEMPLOS QUE GUSTARON A CARLOS (👍 — inspira tu estilo en esto):');
    for (const u of ratings.ups) {
      lines.push('- «' + (u.titulo || u.ideaId) + '»' + (u.nota ? ' (Nota: ' + u.nota + ')' : ''));
    }
  }
  if (ratings?.downs?.length) {
    lines.push('', 'PATRONES QUE NO GUSTARON A CARLOS (👎 — EVITAR estrictamente):');
    for (const d of ratings.downs) {
      lines.push('- «' + (d.titulo || d.ideaId) + '»' + (d.nota ? ' (Evitar: ' + d.nota + ')' : ''));
    }
  }
  if (avoid) {
    lines.push('', 'Títulos recientes PROHIBIDOS (no repetir tema ni enfoque):', avoid);
  }
  return lines.join('\n');
}

async function generateWithGrok(env, { recentTitles, minute, consejero, guia, ratings }, fetchImpl = fetch) {
  const apiKey = env?.XAI_API_KEY;
  if (!apiKey) return null;

  const models = [env?.XAI_EINK_MODEL || 'grok-4-1-fast-non-reasoning', 'grok-3-mini', env?.XAI_TEXT_MODEL || 'grok-4.5'];
  const seedAngles = [
    'escaparate interactivo', 'animación sutil en bucle', 'storytelling en tienda',
    'avatar anfitrión', 'gran formato urbano DOOH', 'tinta electrónica creativa',
    'trigger de clima o franja horaria', 'experiencia familiar o cultural',
    'retail sensorial', 'evento en vivo o feria',
  ];
  const angle = seedAngles[Math.abs(minute) % seedAngles.length];
  const userPrompt = buildStylePrompt({ consejero, guia, ratings, angle, recentTitles });

  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
      const res = await fetchImpl('https://api.x.ai/v1/responses', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer ' + apiKey,
        },
        body: JSON.stringify({
          model,
          store: false,
          temperature: 0.9,
          input: [
            { role: 'system', content: [{ type: 'input_text', text: SYSTEM_PROMPT }] },
            { role: 'user', content: [{ type: 'input_text', text: userPrompt }] },
          ],
          text: {
            format: {
              type: 'json_schema',
              name: 'admirito_idea_creativa',
              strict: true,
              schema: IDEA_SCHEMA,
            },
          },
        }),
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = await res.json();
      const raw = extractOutputText(data);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const titulo = cleanTextWordSafe(parsed.titulo, 52);
      const idea = cleanTextWordSafe(parsed.idea, 165);
      if (!titulo || !idea) continue;
      return {
        categoria: cleanTextWordSafe(parsed.categoria, 22).toUpperCase() || 'IDEA CREATIVA',
        cliente: cleanTextWordSafe(parsed.cliente, 34) || 'Retail y espacios Admira',
        titulo,
        idea,
        impacto: cleanTextWordSafe(parsed.impacto, 66) || 'Activación directa en admira.tv.',
        fuente: 'grok',
        modelo: model,
      };
    } catch (_) {
      clearTimeout(timer);
    }
  }
  return null;
}

function pickFromBank(recentTitles, minute) {
  const recentSet = new Set(recentTitles.map((t) => String(t).toLowerCase()));
  const candidates = IDEA_BANK.filter((item) => !recentSet.has(item.titulo.toLowerCase()));
  const pool = candidates.length ? candidates : IDEA_BANK;
  const idx = Math.abs(minute) % pool.length;
  return { ...pool[idx], fuente: 'banco', modelo: 'admirito-bank' };
}

export async function getRecentIdeas(env, limit = 8) {
  const kv = env?.ACCESS;
  if (!kv) return [];
  try {
    const raw = await kv.get(HISTORY_KEY, { type: 'json' });
    if (!Array.isArray(raw)) return [];
    return raw.slice(-Math.max(1, Math.min(20, limit))).reverse();
  } catch (_) {
    return [];
  }
}

export async function getOrCreateIdea(env, { nowMs = Date.now(), origin = 'https://admira.tv', force = false, minute: minuteOverride, consejeroSlug = '', fetchImpl = fetch } = {}) {
  const minute = typeof minuteOverride === 'number' ? minuteOverride : Math.floor(nowMs / 60000);
  const minuteKey = MINUTE_PREFIX + minute;
  const kv = env?.ACCESS;

  if (kv && !force && !consejeroSlug) {
    try {
      const cached = await kv.get(minuteKey, { type: 'json' });
      if (cached && cached.id && cached.titulo) return cached;
    } catch (_) {}
  }

  let history = [];
  if (kv) {
    try {
      const h = await kv.get(HISTORY_KEY, { type: 'json' });
      if (Array.isArray(h)) history = h;
    } catch (_) {}
  }

  const recentTitles = history.map((h) => h.titulo).filter(Boolean);
  const prevNumero = history.length ? Number(history[history.length - 1].numero || history.length) : 0;
  const numero = prevNumero + 1;

  const consejero = pickConsejero(force ? (minute + numero) : minute, consejeroSlug);
  const [guia, ratings] = await Promise.all([
    fetchEstiloConsejero(env, consejero, fetchImpl, Boolean(force || consejeroSlug)),
    readRatingsForConsejero(env, consejero.slug),
  ]);

  const generated =
    (await generateWithGrok(env, { recentTitles, minute: force ? minute + numero : minute, consejero, guia, ratings }, fetchImpl)) ||
    pickFromBank(recentTitles, force ? minute + numero : minute);

  const date = new Date(nowMs);
  const { horaMadrid, fechaMadrid, zonaMadrid } = formatMadridTime(date);
  const id = 'adm-' + minute + '-' + numero;

  const idea = {
    ok: true,
    id,
    minute,
    numero,
    generadoEn: date.toISOString(),
    horaMadrid,
    fechaMadrid,
    zonaMadrid,
    categoria: generated.categoria,
    cliente: generated.cliente,
    titulo: generated.titulo,
    idea: generated.idea,
    impacto: generated.impacto,
    fuente: generated.fuente,
    modelo: generated.modelo,
    consejero: {
      slug: consejero.slug,
      persona: consejero.persona,
      apellido: consejero.apellido,
      hashtag: consejero.hashtag,
      versionEstilo: Number(guia?.version) || 1,
    },
    imageUrl: origin.replace(/\/$/, '') + '/api/admirito-eink/image?id=' + encodeURIComponent(id),
  };

  if (kv) {
    const nextHistory = [
      ...history,
      {
        id,
        minute,
        numero,
        titulo: idea.titulo,
        categoria: idea.categoria,
        horaMadrid: idea.horaMadrid,
        zonaMadrid: idea.zonaMadrid,
        consejero: idea.consejero,
      },
    ].slice(-HISTORY_MAX);
    try {
      await Promise.all([
        kv.put(minuteKey, JSON.stringify(idea), { expirationTtl: MINUTE_TTL_S }),
        kv.put('admirito-eink:id:' + id, JSON.stringify(idea), { expirationTtl: MINUTE_TTL_S }),
        kv.put(LATEST_KEY, JSON.stringify(idea)),
        kv.put(HISTORY_KEY, JSON.stringify(nextHistory)),
      ]);
    } catch (_) {}
  }

  return idea;
}

export async function getIdeaByIdOrMinute(env, { id, minute, force = false, consejeroSlug = '', nowMs = Date.now(), origin = 'https://admira.tv', fetchImpl = fetch } = {}) {
  const kv = env?.ACCESS;
  if (kv && id && !force) {
    try {
      const byId = await kv.get('admirito-eink:id:' + id, { type: 'json' });
      if (byId && byId.titulo) return byId;
    } catch (_) {}
    // Las primeras ideas del día se guardaron solo por minuto (admirito-<minuto>), sin clave por id.
    const m = /^(?:admirito-|adm-)(\d{6,})/.exec(String(id));
    if (m) {
      try {
        const byMinute = await kv.get(MINUTE_PREFIX + m[1], { type: 'json' });
        if (byMinute && byMinute.titulo && (!byMinute.id || byMinute.id === id)) return byMinute;
      } catch (_) {}
    }
  }
  return getOrCreateIdea(env, { nowMs, origin, force, minute, consejeroSlug, fetchImpl });
}
