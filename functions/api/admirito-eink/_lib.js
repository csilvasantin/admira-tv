// Admirito Creativo · generador de ideas cada minuto para tinta electrónica SY11-ab (admira.tv).
// Usa Grok (xAI /v1/responses con env.XAI_API_KEY) y guarda historial en env.ACCESS (KV) para no repetir.
// Si Grok no responde o no está configurado, recurre a un banco curado de ideas creativas de Admirito.

const HISTORY_KEY = 'admirito-eink:history';
const LATEST_KEY = 'admirito-eink:latest';
const MINUTE_PREFIX = 'admirito-eink:m:';
const HISTORY_MAX = 36;
const MINUTE_TTL_S = 86400;

export const IDEA_BANK = [
  { categoria: 'ESCAPARATE VIVO', cliente: 'Flagship retail · moda y café', titulo: 'El espejo que dibuja tu lluvia en colores cálidos', idea: 'Cuando llueve fuera, las pantallas del escaparate convierten las gotas reales en pinceladas animadas que siguen a quien se detiene y revelan la bebida caliente del día.', impacto: 'Trigger meteo + cámara de presencia en admira.tv.' },
  { categoria: 'STORYTELLING', cliente: 'Parques y ocio familiar', titulo: 'Una historia de 15 segundos que cambia con la cola', idea: 'Cada minuto de espera desbloquea un capítulo animado distinto protagonizado por la mascota del parque, con guiños en directo al tiempo real de embarque.', impacto: 'Guion dinámico conectado al sensor de aforo.' },
  { categoria: 'ANIMACIÓN 3D', cliente: 'Centros comerciales', titulo: 'El personaje que salta de una pantalla a otra', idea: 'Un pequeño avatar cruza físicamente el pasillo saltando de un tótem al siguiente al ritmo de las pisadas del público, guiando hacia la zona de restauración.', impacto: 'Sincro multipantalla milimétrica en XpaceOS.' },
  { categoria: 'AVATAR CREATIVO', cliente: 'Cafeterías y QSR', titulo: 'Admirito barista recomienda según tu humor', idea: 'Un avatar amable en el menú board propone una combinación sorpresa del día en tono cercano y con animación breve cuando baja el tráfico de caja.', impacto: 'Modo hora valle con activación por franja.' },
  { categoria: 'DOOH · GRAN FORMATO', cliente: 'Plazas y gran pantalla LED', titulo: 'Postales animadas del cielo de la ciudad', idea: 'La fachada LED reinterpreta la luz real del atardecer en estilo cómic de cuatro tintas, invitando a mirar arriba cada cambio de hora en punto.', impacto: 'Carrusel horario sincronizado con luz solar.' },
  { categoria: 'RETAIL INTERACTIVO', cliente: 'Tiendas de deporte', titulo: 'Reto de ritmo de 20 segundos en escaparate', idea: 'El escaparate lanza una silueta animada que marca un paso de calentamiento; quien la imita desde la acera enciende la barra de energía y desbloquea un cupón QR.', impacto: 'Sensor de movimiento + QR rotativo en tienda.' },
  { categoria: 'EXPERIENCIA', cliente: 'Hoteles y recepción', titulo: 'Mapa ilustrado del barrio que respira', idea: 'Un mapa estilo libro ilustrado en el lobby va cambiando del desayuno a la cena: cafés humeantes por la mañana, museos al mediodía y terrazas al caer la tarde.', impacto: 'Programación por franja horaria en admira.tv.' },
  { categoria: 'ANIMACIÓN', cliente: 'Librerías y cultura', titulo: 'Portadas que cobran vida durante 8 segundos', idea: 'Cada portada recomendada se anima con un gesto mínimo —una hoja que vuela, una lámpara que parpadea— sin ruido visual, como tinta mágica.', impacto: 'Bucle suave en vertical 9:16 con pausa editorial.' },
  { categoria: 'STORYTELLING', cliente: 'Supermercados y frescos', titulo: 'El viaje de la naranja desde el huerto', idea: 'Una microfábula animada de tres viñetas en la sección de frutería cuenta de dónde viene el producto de temporada y en qué receta brilla hoy.', impacto: 'Plantilla editable desde Pixeria en 1 clic.' },
  { categoria: 'TINTA ELECTRÓNICA', cliente: 'Salas de reuniones y oficinas', titulo: 'Cartel de puerta con viñeta creativa diaria', idea: 'Entre reunión y reunión, la placa de tinta electrónica de la sala regala un reto creativo de un minuto para romper el hielo antes de empezar.', impacto: 'Bajo consumo extremo + refresco solo al cambiar.' },
  { categoria: 'RETAIL · VITRINA', cliente: 'Joyería y relojería', titulo: 'Reloj narrativo que celebra cada hora en punto', idea: 'A cada hora exacta, un autómata animado aparece dos segundos en la pantalla trasera de la vitrina para presentar una pieza distinta de la colección.', impacto: 'Trigger horario exacto sincronizado en red.' },
  { categoria: 'EXPERIENCIA', cliente: 'Aeropuertos y estaciones', titulo: 'Respiro visual de 30 segundos entre vuelos', idea: 'Una pausa cinematográfica en blanco, negro y amarillo invita a estirar los hombros y muestra la puerta y el clima del destino con estética de cartel clásico.', impacto: 'Datos en vivo + diseño de alta legibilidad.' },
  { categoria: 'AVATARES', cliente: 'Concesionarios y movilidad', titulo: 'Copiloto ilustrado que explica la autonomía', idea: 'En lugar de una tabla fría, un avatar dibuja en directo a qué playa o montaña llegas hoy con una sola carga desde esta misma ciudad.', impacto: 'Cálculo local de ruta + escena animada.' },
  { categoria: 'STORYTELLING', cliente: 'Restaurantes y tapas', titulo: 'La pizarra viva del chef en cuatro colores', idea: 'Cada plato recién salido de cocina aparece en pantalla como un grabado rápido con el aroma en líneas rojas y las raciones que quedan.', impacto: 'Actualización instantánea desde el móvil.' },
  { categoria: 'ANIMACIÓN', cliente: 'Farmacias y bienestar', titulo: 'Consejo estacional en cómic de 3 viñetas', idea: 'Polen, sol o frío explicados con humor cálido y cero tecnicismos en una tira animada que se entiende de un vistazo desde la calle.', impacto: 'Trigger de calidad del aire y temperatura.' },
  { categoria: 'DOOH · CREATIVO', cliente: 'Marcas de música y eventos', titulo: 'Espectrograma ilustrado del pulso urbano', idea: 'Las pantallas reaccionan al ritmo horario de la plaza con ondas tipográficas vivas y anuncian los conciertos de la semana como carteles serigrafiados.', impacto: 'Modo cartel serigráfico + agenda en vivo.' },
  { categoria: 'RETAIL', cliente: 'Jugueterías y familias', titulo: 'Buzón de criaturas inventadas por niños', idea: 'Las pantallas muestran cada tarde un personaje nuevo inspirado en palabras elegidas por los visitantes mediante un QR en el escaparate.', impacto: 'Moderación automática + galería en pantalla.' },
  { categoria: 'EXPERIENCIA', cliente: 'Museos y exposiciones', titulo: 'El detalle secreto que casi nadie mira', idea: 'Una lupa animada recorre una obra de la sala y señala un personaje escondido en el fondo para invitar a volver a mirarla de cerca.', impacto: 'Microcápsula de 12 s en bucle silencioso.' },
  { categoria: 'STORYTELLING', cliente: 'Gimnasios y clubes', titulo: 'Cuenta atrás épica para la próxima clase', idea: 'Cinco minutos antes de empezar, las pantallas del vestíbulo lanzan una animación estilo cartel deportivo retro que sube el ánimo del grupo.', impacto: 'Sincronizado con el horario del club.' },
  { categoria: 'ANIMACIÓN', cliente: 'Panaderías artesanales', titulo: 'Aroma visual de horneado recién salido', idea: 'Cada vez que sale una hornada de masa madre, un botón en obrador dispara una ilustración con vapor rojo y la cuenta de barras calientes.', impacto: 'Botón IoT físico conectado a admira.tv.' },
  { categoria: 'AVATAR CREATIVO', cliente: 'Ferias y stands B2B', titulo: 'Admirito rompe el hielo con una pregunta', idea: 'En el tótem del stand, Admirito lanza cada minuto una pregunta provocadora sobre el futuro del sector que invita a parar y conversar.', impacto: 'Modo stand autónomo + código QR de demo.' },
  { categoria: 'RETAIL', cliente: 'Ópticas y diseño', titulo: 'Prueba de color según la luz del día', idea: 'El escaparate alterna paletas cálidas y frías al ritmo del sol exterior para mostrar cómo cambian las monturas y cristales en cada momento.', impacto: 'Sensor de luminosidad + escenas XpaceOS.' },
  { categoria: 'STORYTELLING', cliente: 'Cines y teatros', titulo: 'Tráiler en 4 viñetas sin spoilers', idea: 'En el vestíbulo, cada película se resume en cuatro fotogramas ilustrados con tipografía clásica que despiertan curiosidad sin desvelar la trama.', impacto: 'Rotación automática vinculada a cartelera.' },
  { categoria: 'EXPERIENCIA', cliente: 'Banca y oficinas modernas', titulo: 'Metas de ahorro dibujadas como viajes', idea: 'Pantallas serenas convierten conceptos financieros abstractos en pequeños cuentos visuales sobre proyectos cotidianos y cercanos.', impacto: 'Estética editorial calmada de alto contraste.' },
  { categoria: 'ANIMACIÓN', cliente: 'Tiendas de mascotas', titulo: 'Galería de mascotas vecinas del barrio', idea: 'Cada día la pantalla del escaparate homenajea con una ilustración rápida a una mascota cliente del barrio, generando comunidad y sonrisas.', impacto: 'Envío de foto con moderación en 1 paso.' },
  { categoria: 'DOOH', cliente: 'Turismo y destinos', titulo: 'Ventana en directo a tres rincones secretos', idea: 'Una pantalla vertical en el centro muestra tres postales vivas de pueblos cercanos según el tiempo que hace allí en ese preciso instante.', impacto: 'Datos meteo en tiempo real + mapa QR.' },
  { categoria: 'RETAIL', cliente: 'Floristerías y decoración', titulo: 'Lenguaje de las flores en cápsulas de 10 s', idea: 'Cada ramo del escaparate cobra contexto con una tarjeta ilustrada que cuenta qué emoción regala y cómo cuidarlo en casa.', impacto: 'Etiquetas digitales sincronizadas en tienda.' },
  { categoria: 'STORYTELLING', cliente: 'Universidades y campus', titulo: 'Dato sorprendente del día en cartel gráfico', idea: 'Un descubrimiento científico o creativo explicado en una sola frase contundente con ilustración minimalista en cada pasillo del campus.', impacto: 'Edición colaborativa por facultades.' },
  { categoria: 'EXPERIENCIA', cliente: 'Estaciones de servicio EV', titulo: 'Mini-reto de 5 minutos mientras recargas', idea: 'Durante la carga rápida, la pantalla propone una microhistoria visual y sugiere el café o rincón local más cercano a dos minutos a pie.', impacto: 'Contenido adaptado al tiempo real de carga.' },
  { categoria: 'ANIMACIÓN', cliente: 'Moda sostenible', titulo: 'La segunda vida de cada prenda en cómic', idea: 'Una animación lineal muestra cuánta agua se ahorra y qué historia nueva empieza cuando se repara o recicla una prenda en tienda.', impacto: 'Contador de impacto en vivo en el probador.' },
  { categoria: 'AVATARES', cliente: 'Centros de salud y clínicas', titulo: 'Sala de espera con respiración guiada', idea: 'Un personaje nube muy calmado marca un ritmo visual suave de inhalación y exhalación que relaja la espera sin saturar la vista.', impacto: 'Bucle sereno pensado para baja fatiga visual.' },
  { categoria: 'RETAIL', cliente: 'Electrónica y gaming', titulo: 'Modo retro 8-bit a las horas en punto', idea: 'Durante dos minutos cada hora, todas las pantallas de la tienda cambian a estética arcade clásica con un mini-desafío colectivo.', impacto: 'Orquestación sincronizada de toda la tienda.' },
  { categoria: 'STORYTELLING', cliente: 'Bodegas y gastronomía', titulo: 'Mapa sensorial de sabores en cuatro tintas', idea: 'En vez de notas técnicas largas, tres iconos y una metáfora poética describen cada vino o café de especialidad de forma memorable.', impacto: 'Cartela visual lista para pantallas y e-ink.' },
  { categoria: 'EXPERIENCIA', cliente: 'Coworkings creativos', titulo: 'El tablón de chispas de la comunidad', idea: 'Cada hora la pantalla junta dos disciplinas al azar de los miembros del espacio y propone una colaboración disparatada pero posible.', impacto: 'Generador creativo automático en admira.tv.' },
  { categoria: 'ANIMACIÓN', cliente: 'Aerolíneas y lounges', titulo: 'Reloj de husos horarios con microescenas', idea: 'Tokio desayuna, Barcelona almuerza y Nueva York despierta: tres mini-escenas animadas muestran la hora mundial sin aburrir.', impacto: 'Sincronía horaria global en tiempo real.' },
  { categoria: 'RETAIL', cliente: 'Perfumería y cosmética', titulo: 'Paisaje visual para cada fragancia', idea: 'Al levantar un frasco del expositor, la pantalla despliega una ilustración atmosférica del paisaje que inspiró esa nota olfativa.', impacto: 'Sensor lift-and-learn conectado a XpaceOS.' },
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

function cleanText(s, maxLen) {
  return String(s || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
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
  'Tu misión es generar UNA idea creativa original y accionable para mostrar en una pantalla de tinta electrónica de 480x800 píxeles.',
  'Territorios: storytelling visual, animación, experiencias interactivas de digital signage / retail / DOOH / escaparates / avatares / parques / eventos para clientes de Admira.',
  'Reglas de formato (estrictas para que luzca nítida en tinta electrónica):',
  '- categoria: 1 a 3 palabras en mayúsculas (máx 20 caracteres, ej. "ESCAPARATE VIVO", "STORYTELLING", "ANIMACIÓN 3D", "AVATAR CREATIVO").',
  '- cliente: sector o tipo de espacio concreto (máx 34 caracteres, ej. "Cafeterías y retail urbano").',
  '- titulo: titular potente y memorable (máx 54 caracteres, sin comillas ni emojis).',
  '- idea: explicación clara, viva y concreta en 1 o 2 frases (entre 95 y 175 caracteres, sin emojis).',
  '- impacto: cómo se activa en pantalla en 1 frase corta (máx 68 caracteres, ej. "Trigger meteo + escena dinámica en admira.tv.").',
  '- NUNCA repitas ni parafrasees ninguno de los títulos recientes que se te indiquen.',
].join('\n');

function extractOutputText(payload) {
  const fromResponses = payload?.output
    ?.find((item) => item?.type === 'message')
    ?.content?.find((item) => item?.type === 'output_text')?.text;
  if (fromResponses) return fromResponses;
  return payload?.choices?.[0]?.message?.content || '';
}

async function generateWithGrok(env, recentTitles, minute, fetchImpl = fetch) {
  const apiKey = env?.XAI_API_KEY;
  if (!apiKey) return null;

  const models = [env?.XAI_EINK_MODEL || 'grok-4-1-fast-non-reasoning', 'grok-3-mini', env?.XAI_TEXT_MODEL || 'grok-4.5'];
  const avoid = recentTitles.slice(-24).map((t, i) => (i + 1) + '. ' + t).join('\n');
  const seedAngles = [
    'escaparate interactivo', 'animación sutil en bucle', 'storytelling en tienda',
    'avatar anfitrión', 'gran formato urbano DOOH', 'tinta electrónica creativa',
    'trigger de clima o franja horaria', 'experiencia familiar o cultural',
    'retail sensorial', 'evento en vivo o feria',
  ];
  const angle = seedAngles[minute % seedAngles.length];
  const userPrompt =
    'Genera una idea creativa completamente nueva enfocada en: ' + angle + '.\n' +
    (avoid ? 'Títulos recientes PROHIBIDOS (no repetir tema ni enfoque):\n' + avoid : '');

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
          temperature: 0.95,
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
      const titulo = cleanText(parsed.titulo, 58);
      const idea = cleanText(parsed.idea, 190);
      if (!titulo || !idea) continue;
      return {
        categoria: cleanText(parsed.categoria, 22).toUpperCase() || 'IDEA CREATIVA',
        cliente: cleanText(parsed.cliente, 38) || 'Clientes Admira',
        titulo,
        idea,
        impacto: cleanText(parsed.impacto, 74) || 'Lista para activar en admira.tv.',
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
  const recentSet = new Set(recentTitles.map((t) => t.toLowerCase()));
  const start = Math.abs(minute * 7 + 3) % IDEA_BANK.length;
  for (let i = 0; i < IDEA_BANK.length; i++) {
    const cand = IDEA_BANK[(start + i) % IDEA_BANK.length];
    if (!recentSet.has(cand.titulo.toLowerCase())) {
      return { ...cand, fuente: 'banco', modelo: 'admirito-bank-v1' };
    }
  }
  return { ...IDEA_BANK[start], fuente: 'banco', modelo: 'admirito-bank-v1' };
}

export async function getOrCreateIdea(env, options = {}) {
  const nowMs = typeof options.nowMs === 'number' ? options.nowMs : Date.now();
  const minute = typeof options.minute === 'number' && Number.isFinite(options.minute)
    ? Math.floor(options.minute)
    : Math.floor(nowMs / 60000);
  const force = Boolean(options.force);
  const kv = env?.ACCESS || null;
  const origin = options.origin || 'https://admira.tv';
  const fetchImpl = options.fetchImpl || fetch;

  const minuteKey = MINUTE_PREFIX + minute;
  if (kv && !force) {
    try {
      const cached = await kv.get(minuteKey, { type: 'json' });
      if (cached && cached.titulo && cached.idea) {
        return cached;
      }
    } catch (_) {}
  }

  let history = { seq: 0, titles: [] };
  if (kv) {
    try {
      const stored = await kv.get(HISTORY_KEY, { type: 'json' });
      if (stored && typeof stored === 'object') {
        history = {
          seq: Number(stored.seq) || 0,
          titles: Array.isArray(stored.titles) ? stored.titles.slice(-HISTORY_MAX) : [],
        };
      }
    } catch (_) {}
  }

  const generated =
    (await generateWithGrok(env, history.titles, minute, fetchImpl)) ||
    pickFromBank(history.titles, minute);

  const nextSeq = history.seq + 1;
  const id = force ? ('admirito-' + minute + '-' + nextSeq) : ('admirito-' + minute);
  const stampDate = new Date(minute * 60000);
  const madrid = formatMadridTime(stampDate);

  const record = {
    ok: true,
    id,
    minute,
    numero: nextSeq,
    categoria: generated.categoria,
    cliente: generated.cliente,
    titulo: generated.titulo,
    idea: generated.idea,
    impacto: generated.impacto,
    fuente: generated.fuente,
    modelo: generated.modelo,
    horaMadrid: madrid.horaMadrid,
    fechaMadrid: madrid.fechaMadrid,
    zonaMadrid: madrid.zonaMadrid,
    generadoEn: new Date(nowMs).toISOString(),
    imageUrl: origin + '/api/admirito-eink/image?id=' + encodeURIComponent(id),
  };

  if (kv) {
    const nextTitles = [...history.titles, record.titulo].slice(-HISTORY_MAX);
    try {
      await Promise.all([
        kv.put(minuteKey, JSON.stringify(record), { expirationTtl: MINUTE_TTL_S }),
        kv.put(LATEST_KEY, JSON.stringify(record), { expirationTtl: MINUTE_TTL_S }),
        kv.put(HISTORY_KEY, JSON.stringify({ seq: nextSeq, titles: nextTitles })),
      ]);
    } catch (_) {}
  }

  return record;
}

export async function getIdeaByIdOrMinute(env, { id, minute, force, origin, nowMs, fetchImpl } = {}) {
  const kv = env?.ACCESS || null;
  if (id && !force) {
    const m = /^admirito-(\d+)(?:-\d+)?$/.exec(String(id));
    if (m) {
      const targetMin = Number(m[1]);
      if (kv) {
        try {
          const cached = await kv.get(MINUTE_PREFIX + targetMin, { type: 'json' });
          if (cached && cached.titulo) return cached;
        } catch (_) {}
      }
      return getOrCreateIdea(env, { minute: targetMin, force: false, origin, nowMs, fetchImpl });
    }
  }
  return getOrCreateIdea(env, { minute, force, origin, nowMs, fetchImpl });
}
