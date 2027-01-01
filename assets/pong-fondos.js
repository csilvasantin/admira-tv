/* MODO FONDO NORTE / FONDO SUR · PONG 1984 (Carlos, 30-dic-2026)
 * Un único campo de Pong estilo Mac 1984 (fósforo verde #7fe28d sobre CRT #030806)
 * dividido horizontalmente entre las dos pantallas verticales contiguas de la pared:
 *   · Fondo Norte (01V / virtual-admiranext01-vertical): mitad izquierda [0 .. 540] (portería norte a la izq., red al borde der.)
 *   · Fondo Sur   (05V / virtual-admiranext05-vertical): mitad derecha   [540 .. 1080] (red al borde izq., portería sur a la der.)
 * Física determinista a 100 Hz derivada exclusivamente del reloj común Cloudflare (admira-clock-v1):
 * todas las pantallas y gemelos calculan exactamente la misma posición de bola, palas y marcador en cada ms.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AdmiraPongFondos = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const COURT_W = 1080;
  const COURT_H = 960;
  const HALF_W = COURT_W / 2; // 540x960 = 9:16 por pantalla vertical
  const DT_MS = 10;           // paso fijo de 10 ms (100 Hz)
  const MATCH_MS = 10 * 60 * 1000; // partida determinista cada 10 min
  const BORDER_Y = 128;       // deja espacio superior para marcador e inferior para reloj sincro
  const BOTTOM_Y = COURT_H - 96;
  const PLAY_H = BOTTOM_Y - BORDER_Y;
  const PADDLE_W = 18;
  const PADDLE_H = 148;
  const PADDLE_MARGIN = 34;
  const BALL_SIZE = 22;
  const BASE_VX = 6.2;        // ~1.7 s de lado a lado, cruza el borde cada ~0.85 s
  const MAX_VY = 7.4;
  const AI_MAX_STEP = 5.15;   // velocidad tope de la IA (como mac-hoy.js) para que haya goles
  const SERVE_PAUSE_TICKS = 55; // 550 ms de pausa en saque / celebración de gol
  const AD_BREAK_MS = 12000;    // 13:14 anuncio: la partida se congela 12 s

  const STORAGE_PREFIX = 'adtv_pong_fondos:';
  const CMD_HOSTS = ['https://api.admira.store/locations/cmd', 'https://brain.digitalavatar.ai/locations/cmd'];
  const CLOCK_URLS = ['/api/clock', 'https://brain.digitalavatar.ai/sync/clock'];

  const TEXTS = {
    es: {
      title: 'PONG 1984 · MODO SINCRO',
      norte: 'FONDO NORTE',
      sur: 'FONDO SUR',
      norteShort: 'NORTE',
      surShort: 'SUR',
      inSur: 'EN FONDO SUR →',
      inNorte: '← EN FONDO NORTE',
      goalNorte: '¡GOL FONDO NORTE!',
      goalSur: '¡GOL FONDO SUR!',
      clock: 'RELOJ SINCRO',
      twin: 'GEMELO',
    },
    en: {
      title: 'PONG 1984 · SYNC MODE',
      norte: 'NORTH END',
      sur: 'SOUTH END',
      norteShort: 'NORTH',
      surShort: 'SOUTH',
      inSur: 'IN SOUTH END →',
      inNorte: '← IN NORTH END',
      goalNorte: 'NORTH END GOAL!',
      goalSur: 'SOUTH END GOAL!',
      clock: 'SYNC CLOCK',
      twin: 'TWIN',
    },
  };

  function detectLang(search) {
    try {
      const q = new URLSearchParams(search || (typeof location !== 'undefined' ? location.search : ''));
      const p = String(q.get('lang') || q.get('idioma') || '').toLowerCase();
      if (p.startsWith('en')) return 'en';
      if (p.startsWith('es')) return 'es';
    } catch (_) {}
    try {
      const saved = String(localStorage.getItem('admira_lang') || localStorage.getItem('adtv_lang') || '').toLowerCase();
      if (saved.startsWith('en')) return 'en';
      if (saved.startsWith('es')) return 'es';
    } catch (_) {}
    try {
      if (typeof navigator !== 'undefined' && /^en/i.test(navigator.language || '')) return 'en';
    } catch (_) {}
    return 'es';
  }

  function mulberry32(seed) {
    let a = (seed >>> 0) || 0x1984c0de;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function parseCommand(raw, screen) {
    const cmd = String(raw || '').trim().replace(/^\//, '').split(/\s+/)[0].toLowerCase();
    if (!cmd) return null;
    if (['fondonorte', 'fondo-norte', 'pong-norte', 'pong-fondonorte'].includes(cmd)) return { action: 'start', side: 'norte' };
    if (['fondosur', 'fondo-sur', 'pong-sur', 'pong-fondosur'].includes(cmd)) return { action: 'start', side: 'sur' };
    if (['fondos-completo', 'fondos-completa', 'fondo-completo', 'pong-completo', 'pong-completa', 'partida-completa'].includes(cmd)) return { action: 'start', side: 'completo' };
    if (['sincro-fondos', 'pong-fondos', 'fondos-on', 'pong-on', 'fondonortesur'].includes(cmd)) {
      const sc = String(screen || '').toLowerCase();
      if (sc == 'p7-mupi' || sc == 'terminator-philips') return { action: 'start', side: 'completo' };
      const side = /05|sur/.test(sc) ? 'sur' : 'norte';
      return { action: 'start', side };
    }
    if (['fondos-off', 'pong-off', 'sincro-fondos-off', 'pong-stop', 'fondos-stop', 'fondonorte-off', 'fondosur-off'].includes(cmd)) {
      return { action: 'stop' };
    }
    return null;
  }

  // 30-dic-2026 11:47 (Carlos: «estan al reves»): la mitad que se pinta en cada vertical se invierte.
  // 01V (Palacio, #palacioPrensa) y su gemelo muestran la mitad que antes salia en 05V, y 05V (Fnac) la que salia en 01V.
  // Las ordenes fondonorte/fondosur no cambian de destino; solo se intercambia la mitad dibujada.
  function displaySide(side, screen) {
    if (side !== 'norte' && side !== 'sur') return side;
    const sc = String(screen || '').toLowerCase();
    if (/admiranext0[15]/.test(sc)) return side === 'norte' ? 'sur' : 'norte';
    return side;
  }

  function isPhilips07(screen) {
    const sc = String(screen || '').toLowerCase();
    return sc === 'p7-mupi' || sc === 'terminator-philips';
  }

  // Ultima orden de Pong entre las colas de la Philips 07 (dos alias) y las de las dos verticales.
  function latestPhilips07(results) {
    let best = null;
    for (const result of results || []) {
      const d = result && result.data;
      const list = Array.isArray(d && d.cmds) ? d.cmds : (Array.isArray(d && d.commands) ? d.commands : []);
      for (const item of list) {
        if (!item || item.screen && String(item.screen).toLowerCase() !== result.id) continue;
        const parsed = parseCommand(item.cmd, 'p7-mupi');
        if (!parsed) continue;
        const cid = Number(item.cid || item.id) || 0;
        const ts = Number(item.ts || cid) || 0;
        const action = parsed.action === 'stop' ? 'stop' : 'start';
        const cand = { ts, cid, action };
        if (!best || cand.ts > best.ts || (cand.ts === best.ts &&
            (cand.cid > best.cid || (cand.cid === best.cid && cand.action === 'stop')))) best = cand;
      }
    }
    return best;
  }

  function mirrorSourceFor(screen) {
    const sc = String(screen || '').toLowerCase();
    if (sc === 'virtual-admiranext01-vertical') return 'admiranext01-b';
    if (sc === 'virtual-admiranext05-vertical') return 'admiranext05-b';
    return null;
  }

  // Pong interactivo (Carlos, 30-dic-2026 12:01): registro autoritativo de Cloudflare (DO pong-control).
  // Eventos {tick, paddle:'norte'|'sur', kind:'claim'|'input'|'release', y} de la partida actual.
  // Todas las pantallas aplican los mismos eventos en el mismo tick y siguen sincronizadas.
  const HUMAN_MAX_STEP = 16;
  function createEngine() {
    let scheduledEpoch = null;
    let cache = null;
    let timeline = [];
    let timelineKey = '';

    function setTimeline(events) {
      const list = (Array.isArray(events) ? events : []).filter((e) => e && (e.paddle === 'norte' || e.paddle === 'sur'))
        .map((e) => ({ tick: Number(e.tick) || 0, paddle: e.paddle, kind: String(e.kind || ''), y: e.y == null ? null : Number(e.y), at: Number(e.at) || 0 }))
        .sort((a, b) => a.tick - b.tick || a.at - b.at);
      const key = JSON.stringify(list);
      if (key === timelineKey) return false;
      timelineKey = key;
      timeline = list;
      cache = null;
      // 30-dic 13:14: si cambia el registro humano, hay que repetir la partida desde el inicio.
      // Si solo se borra la caché, el reloj de pausas sigue cerca de «ahora» y el marcador se queda en 0:0.
      wall = null;
      return true;
    }

    function humanAt(tick, paddle) {
      let active = null;
      for (const e of timeline) {
        const et = e.wallTick != null ? e.wallTick : e.tick;
        if (et > tick) break;
        if (e.paddle !== paddle) continue;
        if (e.kind === 'claim') active = { y: null };
        else if (e.kind === 'release') active = null;
        else if (e.kind === 'input' && active) active = { y: e.y };
      }
      return active;
    }

    function humanActive(tick, paddle) {
      return !!humanAt(tick, paddle);
    }

    function initState(epoch) {
      const rng = mulberry32(Math.floor(epoch / MATCH_MS) ^ 0x1984);
      const midY = BORDER_Y + (PLAY_H - PADDLE_H) / 2;
      const dir = rng() < 0.5 ? 1 : -1;
      const vy = (rng() * 5.2 - 2.6) || 2.1;
      return {
        epoch,
        tick: 0,
        rng,
        pNorte: midY,
        pSur: midY,
        bx: HALF_W - BALL_SIZE / 2,
        by: BORDER_Y + (PLAY_H - BALL_SIZE) / 2,
        vx: BASE_VX * dir,
        vy,
        scoreNorte: 0,
        scoreSur: 0,
        pauseTicks: 20,
        lastGoal: null, // 'norte' | 'sur' | null
        rally: 0,
        norteErr: (rng() - 0.5) * 34,
        surErr: (rng() - 0.5) * 34,
      };
    }

    function clonePublic(st) {
      return {
        epoch: st.epoch,
        tick: st.tick,
        pNorte: st.pNorte,
        pSur: st.pSur,
        bx: st.bx,
        by: st.by,
        vx: st.vx,
        vy: st.vy,
        scoreNorte: st.scoreNorte,
        scoreSur: st.scoreSur,
        pauseTicks: st.pauseTicks,
        lastGoal: st.lastGoal,
        rally: st.rally,
      };
    }

    function serve(st, towardDir) {
      st.bx = HALF_W - BALL_SIZE / 2;
      st.by = BORDER_Y + PLAY_H * (0.25 + st.rng() * 0.5) - BALL_SIZE / 2;
      st.vx = BASE_VX * towardDir;
      const angle = (st.rng() * 5.4 - 2.7);
      st.vy = Math.abs(angle) < 1.1 ? (angle < 0 ? -1.4 : 1.4) : angle;
      st.pauseTicks = SERVE_PAUSE_TICKS;
      st.rally = 0;
      st.norteErr = (st.rng() - 0.5) * 44;
      st.surErr = (st.rng() - 0.5) * 44;
    }

    function stepOne(st) {
      st.tick++;
      const minP = BORDER_Y + 8;
      const maxP = BOTTOM_Y - PADDLE_H - 8;
      const centerY = BORDER_Y + PLAY_H / 2;

      // IA estilo Mac 1984: sigue la bola sólo cuando viene hacia su campo, con tope de velocidad.
      // Cuando el peloteo supera 6 golpes, el error crece un poco para que haya goles reales.
      const fatigue = st.rally > 6 ? 1.45 : 1.0;
      let targetNorte = st.vx < 0 ? (st.by + BALL_SIZE / 2 + st.norteErr * fatigue) : centerY;
      let targetSur = st.vx > 0 ? (st.by + BALL_SIZE / 2 + st.surErr * fatigue) : centerY;

      const hN = humanAt(st.simWallTick != null ? st.simWallTick : st.tick, 'norte');
      const hS = humanAt(st.simWallTick != null ? st.simWallTick : st.tick, 'sur');
      if (hN && hN.y != null) targetNorte = minP + clamp(hN.y, 0, 1) * (maxP - minP) + PADDLE_H / 2;
      if (hS && hS.y != null) targetSur = minP + clamp(hS.y, 0, 1) * (maxP - minP) + PADDLE_H / 2;
      const stepN = hN ? HUMAN_MAX_STEP : AI_MAX_STEP;
      const stepS = hS ? HUMAN_MAX_STEP : AI_MAX_STEP;

      const dN = targetNorte - (st.pNorte + PADDLE_H / 2);
      st.pNorte = clamp(st.pNorte + clamp(dN, -stepN, stepN), minP, maxP);

      const dS = targetSur - (st.pSur + PADDLE_H / 2);
      st.pSur = clamp(st.pSur + clamp(dS, -stepS, stepS), minP, maxP);

      if (st.pauseTicks > 0) {
        st.pauseTicks--;
        if (st.pauseTicks === 0) st.lastGoal = null;
        return;
      }

      st.bx += st.vx;
      st.by += st.vy;

      // Rebotes techo y suelo
      if (st.by <= BORDER_Y) {
        st.by = BORDER_Y;
        st.vy = Math.abs(st.vy);
      } else if (st.by + BALL_SIZE >= BOTTOM_Y) {
        st.by = BOTTOM_Y - BALL_SIZE;
        st.vy = -Math.abs(st.vy);
      }

      // Pala Fondo Norte (izquierda)
      const xN = PADDLE_MARGIN;
      if (st.vx < 0 && st.bx <= xN + PADDLE_W && st.bx + BALL_SIZE >= xN - 8 &&
          st.by + BALL_SIZE >= st.pNorte && st.by <= st.pNorte + PADDLE_H) {
        st.bx = xN + PADDLE_W;
        st.rally++;
        const boost = Math.min(2.6, st.rally * 0.14);
        st.vx = Math.abs(BASE_VX + boost);
        const rel = ((st.by + BALL_SIZE / 2) - (st.pNorte + PADDLE_H / 2)) / (PADDLE_H / 2);
        st.vy = clamp(st.vy + rel * 2.8, -MAX_VY, MAX_VY);
        st.surErr = (st.rng() - 0.5) * (42 + Math.min(52, st.rally * 5));
      }

      // Pala Fondo Sur (derecha)
      const xS = COURT_W - PADDLE_MARGIN - PADDLE_W;
      if (st.vx > 0 && st.bx + BALL_SIZE >= xS && st.bx <= xS + PADDLE_W + 8 &&
          st.by + BALL_SIZE >= st.pSur && st.by <= st.pSur + PADDLE_H) {
        st.bx = xS - BALL_SIZE;
        st.rally++;
        const boost = Math.min(2.6, st.rally * 0.14);
        st.vx = -Math.abs(BASE_VX + boost);
        const rel = ((st.by + BALL_SIZE / 2) - (st.pSur + PADDLE_H / 2)) / (PADDLE_H / 2);
        st.vy = clamp(st.vy + rel * 2.8, -MAX_VY, MAX_VY);
        st.norteErr = (st.rng() - 0.5) * (42 + Math.min(52, st.rally * 5));
      }

      // Goles
      if (st.bx + BALL_SIZE < -16) {
        st.scoreSur++;
        st.lastGoal = 'sur';
        serve(st, 1);
      } else if (st.bx > COURT_W + 16) {
        st.scoreNorte++;
        st.lastGoal = 'norte';
        serve(st, -1);
      }
    }

    // Reloj de juego con pausas por punto (13:14, Carlos): tras cada gol la partida se congela AD_BREAK_MS
    // de reloj común. Todas las pantallas calculan las mismas pausas y siguen alineadas al volver.
    let wall = null;
    // 31-dic 12:55 (Carlos): la vuelta a la partida ya no es un numero fijo (12 s): dura lo que dura el contenido
    // patrocinado que se ve en la pantalla espejo, y nunca se corta. Registro compartido (DO pong-control):
    //   {start, end}        -> fin real (el anuncio termino; se programa con margen para que llegue a todas)
    //   {start, holdUntil}  -> el anuncio sigue; si deja de latir (medio roto/atascado) la pausa acaba en holdUntil
    //   sin registro        -> tope de seguridad BREAK_SAFETY_MS desde el punto (solo si nadie informa)
    let breakPlan = new Map();
    let breakPlanKey = '';
    const BREAK_SAFETY_MS = 20000;
    function setBreaks(list) {
      const rows = (Array.isArray(list) ? list : []).filter((b) => b && Number.isFinite(Number(b.start)))
        .map((b) => ({ start: Number(b.start), end: Number(b.end) || 0, holdUntil: Number(b.holdUntil) || 0, plannedEnd: Number(b.plannedEnd) || 0, remainMs: Number.isFinite(Number(b.remainMs)) && b.remainMs != null ? Number(b.remainMs) : null, remainAt: Number(b.remainAt) || 0, ad: b.ad ? String(b.ad) : '' }))
        .sort((a, b) => a.start - b.start);
      const key = JSON.stringify(rows);
      if (key === breakPlanKey) return false;
      breakPlanKey = key;
      breakPlan = new Map(rows.map((b) => [b.start, b]));
      wall = null;
      cache = null;
      return true;
    }
    // Devuelve el instante de fin de la pausa, o 0 si sigue abierta.
    function breakEndFor(start, now) {
      const rec = breakPlan.get(start);
      if (rec && rec.end) return rec.end;
      if (rec && rec.holdUntil) return now < rec.holdUntil ? 0 : rec.holdUntil;
      return now < start + BREAK_SAFETY_MS ? 0 : start + BREAK_SAFETY_MS;
    }
    function resetWall(epoch) {
      wall = { epoch, cursor: epoch, breakStart: 0, breakEnd: 0, inBreak: false, winner: null, breaks: [] };
    }
    function advanceWall(now) {
      const epoch = scheduledEpoch == null ? Math.floor(now / MATCH_MS) * MATCH_MS : scheduledEpoch;
      if (!wall || wall.epoch !== epoch || now < wall.cursor) resetWall(epoch);
      let guard = 0;
      while (guard++ < 400000) {
        if (wall.inBreak) {
          const bend = breakEndFor(wall.breakStart, now);
          if (!bend || now < bend) { wall.breakEnd = bend || 0; return; }
          wall.breakEnd = bend;
          const brec = wall.breaks[wall.breaks.length - 1];
          if (brec && brec.start === wall.breakStart) { const rr = breakPlan.get(wall.breakStart); brec.end = bend; brec.safety = !(rr && rr.end); }
          wall.inBreak = false;
          wall.cursor = wall.breakEnd;
          wall.breakEnd = 0;
          wall.breakStart = 0;
          wall.winner = null;
          continue;
        }
        if (wall.cursor + DT_MS > now) return;
        const before = cache.scoreNorte + cache.scoreSur;
        cache.simWallTick = Math.floor((wall.cursor - wall.epoch) / DT_MS);
        stepOne(cache);
        wall.cursor += DT_MS;
        const after = cache.scoreNorte + cache.scoreSur;
        if (after > before) {
          wall.breakStart = wall.cursor;
          wall.inBreak = true;
          wall.breakEnd = 0;
          wall.winner = cache.lastGoal;
          wall.breaks.push({ start: wall.breakStart, end: 0, winner: wall.winner, scoreNorte: cache.scoreNorte, scoreSur: cache.scoreSur });
          if (wall.breaks.length > 400) wall.breaks.shift();
        }
      }
    }

    function stateAt(serverNowMs) {
      const now = Number(serverNowMs);
      if (!Number.isFinite(now) || now <= 0) return clonePublic(initState(0));
      const epoch = scheduledEpoch == null ? Math.floor(now / MATCH_MS) * MATCH_MS : scheduledEpoch;
      if (!cache || cache.epoch !== epoch) cache = initState(epoch);
      if (!wall || wall.epoch !== epoch || now < wall.cursor) {
        cache = initState(epoch);
        resetWall(epoch);
      }
      advanceWall(now);
      const inBreak = !!wall.inBreak;
      const alpha = inBreak ? 0 : (now - wall.cursor) / DT_MS;
      const snap = clonePublic(cache);
      if (!inBreak && snap.pauseTicks === 0 && alpha > 0) {
        snap.bx += snap.vx * alpha;
        snap.by = clamp(snap.by + snap.vy * alpha, BORDER_Y, BOTTOM_Y - BALL_SIZE);
      }
      snap.inBreak = inBreak;
      snap.breakWinner = inBreak ? wall.winner : null;
      snap.breakStart = inBreak ? wall.breakStart : 0;
      snap.breakEnd = inBreak ? wall.breakEnd : 0;
      if (inBreak) {
        const rec = breakPlan.get(wall.breakStart);
        snap.breakPlannedEnd = rec ? (rec.end || rec.plannedEnd || 0) : 0;
        snap.breakRemainMs = rec && rec.remainMs != null && rec.remainAt ? Math.max(0, rec.remainMs - Math.max(0, now - rec.remainAt)) : null;
        snap.breakAd = rec ? rec.ad : '';
        snap.breakKnown = !!(rec && (rec.end || rec.holdUntil || rec.plannedEnd || rec.remainAt));
      } else { snap.breakPlannedEnd = 0; snap.breakRemainMs = null; }
      snap.wallTick = Math.floor((now - epoch) / DT_MS);
      snap.breaks = wall.breaks;
      return snap;
    }

    return { setEpoch:(epoch)=>{scheduledEpoch=epoch;cache=null;wall=null;setTimeline([]);}, stateAt, setTimeline, setBreaks, humanActive, COURT_W, COURT_H, HALF_W, DT_MS, MATCH_MS, AD_BREAK_MS };
  }

  function formatMadridMs(ms) {
    if (!Number.isFinite(ms)) return '--:--:--.---';
    try {
      const d = new Date(ms);
      const f = new Intl.DateTimeFormat('es-ES', {
        timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
      }).format(d);
      const mmm = String(Math.floor(((ms % 1000) + 1000) % 1000)).padStart(3, '0');
      return f + '.' + mmm;
    } catch (_) {
      const d = new Date(ms);
      return d.toISOString().slice(11, 23);
    }
  }

  function createController(options) {
    const opts = options || {};
    const screen = String(opts.screen || '');
    const storageKey = STORAGE_PREFIX + (screen || 'unbound');
    const engine = createEngine();
    const isTwin = /^virtual-/i.test(screen);
    let scheduleRunner = null, scheduleTimer = null, schedulePoll = null, scheduleDestroyed = false;
    let mirrorFence = 0;
    try { mirrorFence = Number(localStorage.getItem(storageKey + ':schedule-fence')) || 0; } catch (_) {}
    let side = null; // 'norte' | 'sur' | null
    let rafId = null;
    let host = null;
    let canvas = null;
    let ctx = null;
    let clockRefreshTimer = null;
    let mirrorTimer = null;
    let mirrorSince = 0;
    let topTimer = null;
    let controlTimer = null;
    let controlState = null;
    let mirrorInitialized = false;
    let philipsTimer = null, destroyPhilips = null, localChangeAt = 0, localChangeAction = '';

    const clock = opts.clock || (typeof root !== 'undefined' && root.AdmiraPrecisionSync
      ? root.AdmiraPrecisionSync.createClock({
          load: () => { try { return JSON.parse(localStorage.getItem('adtv_pong_clock') || 'null'); } catch (_) { return null; } },
          save: (v) => { try { localStorage.setItem('adtv_pong_clock', JSON.stringify(v)); } catch (_) {} },
        })
      : null);

    async function syncClockNow() {
      if (!clock || typeof fetch !== 'function') return false;
      for (const u of CLOCK_URLS) {
        try {
          const ok = await clock.synchronize(fetch.bind(window), u);
          if (ok) return true;
        } catch (_) {}
      }
      return false;
    }

    function nowMs() {
      if (clock && clock.ready) return clock.now();
      return Date.now();
    }

    function mountCanvas() {
      if (host && host.parentNode) return;
      host = document.createElement('div');
      host.id = 'admPongFondos';
      host.setAttribute('data-adm-ok', '1');
      host.setAttribute('aria-live', 'off');
      host.style.cssText = [
        'position:fixed', 'inset:0', 'z-index:2147483647', 'pointer-events:none',
        'background:#030806', 'overflow:hidden', 'display:flex', 'align-items:center', 'justify-content:center',
      ].join(';');
      canvas = document.createElement('canvas');
      canvas.width = HALF_W;
      canvas.height = COURT_H;
      canvas.style.cssText = 'width:100%;height:100%;display:block;image-rendering:pixelated;';
      host.appendChild(canvas);
      ctx = canvas.getContext('2d');
      // 30-dic-2026: colgado de <body> (no de #wrap) para que ningun overlay del canal con z-index maximo
      // (#adtvDots, standby, faultPopup, indicador de descarga) quede por encima dentro de otro contexto de apilado.
      const parent = document.body || document.documentElement;
      if (parent) parent.appendChild(host);
      keepOnTop();
    }

    // Mientras el Pong esta activo, su capa es el ultimo hijo de <body>: gana a cualquier overlay posterior con el mismo z-index.
    // Sondeo del estado autoritativo del Pong interactivo (tokens QR + registro de entradas humanas).
    function startControlPoll() {
      if (controlTimer || typeof fetch !== 'function') return;
      const poll = async () => {
        if (!side || scheduleRunner && scheduleRunner.active) return;
        try {
          const r = await fetch('https://admira.tv/pong-control/api/state', { cache: 'no-store' });
          if (!r.ok) return;
          const d = await r.json();
          if (d && d.ok && !(scheduleRunner && scheduleRunner.active)) {
            controlState = d;
            engine.setTimeline(d.events || []);
            if (engine.setBreaks) engine.setBreaks(d.breaks || []);
          }
        } catch (_) {}
      };
      poll();
      controlTimer = setInterval(poll, 250);
    }

    function keepOnTop() {
      if (!host || !side) return;
      try {
        const b = document.body;
        if (b && (host.parentNode !== b || b.lastElementChild !== host)) b.appendChild(host);
        if (host.style.zIndex !== '2147483647') host.style.zIndex = '2147483647';
      } catch (_) {}
    }

    function unmountCanvas() {
      clearInterval(topTimer); topTimer = null;
      if (host && host.parentNode) host.parentNode.removeChild(host);
      host = null; canvas = null; ctx = null;
    }

    // 30-dic-2026 12:29 (Carlos): partida completa para la Philips 07 horizontal de la sala Terminator.
    // Mismo motor, mismo reloj y mismas entradas humanas que las dos verticales.
    function drawFull(ms, st, lang, T) {
      const W = 1920, H = 1080;
      ctx.fillStyle = '#030806'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(127, 226, 141, 0.035)';
      for (let y = 0; y < H; y += 8) ctx.fillRect(0, y, W, 6);
      const sx = W / COURT_W;
      const top = 180, bottom = 990;
      const sy = (bottom - top) / PLAY_H;
      const Y = (v) => top + (v - BORDER_Y) * sy;
      const en = lang == 'en';
      const hN = engine.humanActive ? engine.humanActive(st.wallTick != null ? st.wallTick : st.tick, 'norte') : false;
      const hS = engine.humanActive ? engine.humanActive(st.wallTick != null ? st.wallTick : st.tick, 'sur') : false;
      const green = '#7fe28d', amber = '#ffb000';
      ctx.save();
      ctx.fillStyle = green; ctx.shadowColor = 'rgba(120, 255, 160, 0.72)'; ctx.shadowBlur = 12;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.font = 'bold 28px "Courier New", Consolas, monospace';
      ctx.fillText(T.title + ' · ' + (en ? 'FULL MATCH' : 'PARTIDA COMPLETA') + (isTwin ? ' · ' + T.twin : ''), W / 2, 30);

      ctx.font = 'bold 30px "Courier New", Consolas, monospace';
      ctx.fillStyle = hN ? amber : green;
      ctx.fillText(T.norte + ' · 05V FNAC', W / 4 - 40, 132);
      ctx.fillStyle = hS ? amber : green;
      ctx.fillText(T.sur + ' · 01V PALACIO', W * 3 / 4 + 40, 132);
      if (hN) { ctx.fillStyle = amber; ctx.font = 'bold 22px "Courier New", Consolas, monospace'; ctx.fillText(en ? 'INTERACTIVE' : 'INTERACTIVO', W / 4 - 40, 80); }
      if (hS) { ctx.fillStyle = amber; ctx.font = 'bold 22px "Courier New", Consolas, monospace'; ctx.fillText(en ? 'INTERACTIVE' : 'INTERACTIVO', W * 3 / 4 + 40, 80); }

      ctx.fillStyle = green;
      ctx.font = 'bold 78px "Press Start 2P", "Courier New", Consolas, monospace';
      ctx.textAlign = 'right'; ctx.fillText(String(st.scoreNorte), W / 2 - 40, 110);
      ctx.textAlign = 'center'; ctx.fillText(':', W / 2, 106);
      ctx.textAlign = 'left'; ctx.fillText(String(st.scoreSur), W / 2 + 40, 110);

      ctx.fillRect(0, top - 6, W, 6);
      ctx.fillRect(0, bottom, W, 6);
      ctx.globalAlpha = 0.65;
      for (let y = top + 10; y < bottom - 10; y += 34) ctx.fillRect(W / 2 - 3, y, 6, 18);
      ctx.globalAlpha = 1;

      ctx.fillStyle = hN ? amber : green;
      ctx.shadowColor = hN ? 'rgba(255, 190, 60, 0.9)' : 'rgba(120, 255, 160, 0.72)';
      ctx.fillRect(PADDLE_MARGIN * sx, Y(st.pNorte), 26, PADDLE_H * sy);
      ctx.fillStyle = hS ? amber : green;
      ctx.shadowColor = hS ? 'rgba(255, 190, 60, 0.9)' : 'rgba(120, 255, 160, 0.72)';
      ctx.fillRect(W - PADDLE_MARGIN * sx - 26, Y(st.pSur), 26, PADDLE_H * sy);

      ctx.fillStyle = green; ctx.shadowColor = 'rgba(120, 255, 160, 0.72)';
      ctx.fillRect(Math.round((st.bx + BALL_SIZE / 2) * sx - 13), Math.round(Y(st.by + BALL_SIZE / 2) - 13), 26, 26);

      if (st.lastGoal && st.pauseTicks > 10) {
        ctx.font = 'bold 48px "Courier New", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(st.lastGoal == 'norte' ? T.goalNorte : T.goalSur, W / 2, (top + bottom) / 2);
      }
      const cStatus = clock ? clock.status() : { ready: false, rttMs: null, uncertaintyMs: null };
      const unc = Number.isFinite(cStatus.uncertaintyMs) ? '±' + Math.round(cStatus.uncertaintyMs) + 'ms' : 'local';
      ctx.shadowBlur = 6; ctx.textAlign = 'center';
      ctx.font = 'bold 30px "Courier New", Consolas, monospace';
      ctx.fillText(formatMadridMs(ms), W / 2, 1024);
      ctx.font = '18px "Courier New", Consolas, monospace';
      ctx.fillText(T.clock + ' · T' + st.tick + ' · ' + unc + ' · ' + (screen || ''), W / 2, 1056);
      ctx.restore();
    }


    let adBreakKey = 0;
    let adRole = '';
    function brandOf(displayed) {
      return displayed === 'norte' ? 'FNAC' : 'PALACIO';
    }
    function updateAdBreak(ms, st, lang) {
      if (!st.inBreak) {
        if (adRole === 'loser' && host) host.style.visibility = 'visible';
        if (adRole) {
          try { window.dispatchEvent(new CustomEvent('admira-pong-ad', { detail: { phase: 'resume' } })); } catch (_) {}
        }
        adRole = '';
        adBreakKey = 0;
        return '';
      }
      const shown = side === 'completo' ? 'completo' : displaySide(side, screen);
      const role = shown === 'completo' ? 'full' : (shown === st.breakWinner ? 'winner' : 'loser');
      if (adBreakKey !== st.breakStart) {
        adBreakKey = st.breakStart;
        adRole = role;
        if (role === 'loser') {
          if (host) host.style.visibility = 'hidden';
          try { window.dispatchEvent(new CustomEvent('admira-pong-ad', { detail: { phase: 'start', winner: st.breakWinner, until: st.breakEnd, start: st.breakStart, role } })); } catch (_) {}
        } else if (host) host.style.visibility = 'visible';
      }
      return role;
    }
    function drawBreakCard(st, lang, full) {
      const en = lang === 'en';
      const winner = st.breakWinner;
      const brand = brandOf(winner);
      // 31-dic 12:55: la cuenta atras refleja lo que le queda al contenido patrocinado (restante real informado
      // por la pantalla espejo, o el fin programado). Si aun no se sabe, no se inventa un numero.
      let left = null;
      if (st.breakRemainMs != null) left = Math.max(0, Math.ceil(st.breakRemainMs / 1000));
      else if (st.breakEnd) left = Math.max(0, Math.ceil((st.breakEnd - nowMs()) / 1000));
      else if (st.breakPlannedEnd) left = Math.max(0, Math.ceil((st.breakPlannedEnd - nowMs()) / 1000));
      const known = left != null;
      const W = canvas.width, H = canvas.height;
      ctx.save();
      ctx.fillStyle = 'rgba(3, 8, 6, 0.82)';
      const bw = full ? 980 : 470, bh = full ? 360 : 420;
      const x = (W - bw) / 2, y = (H - bh) / 2;
      ctx.fillRect(x, y, bw, bh);
      ctx.strokeStyle = '#7fe28d';
      ctx.lineWidth = 6;
      ctx.strokeRect(x, y, bw, bh);
      ctx.fillStyle = '#7fe28d';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(120, 255, 160, 0.72)';
      ctx.shadowBlur = 14;
      ctx.font = 'bold ' + (full ? 64 : 42) + 'px "Courier New", Consolas, monospace';
      ctx.fillText((en ? 'POINT ' : 'PUNTO ') + brand, W / 2, y + bh * 0.28);
      ctx.font = 'bold ' + (full ? 92 : 72) + 'px "Courier New", Consolas, monospace';
      ctx.fillText(st.scoreNorte + ' : ' + st.scoreSur, W / 2, y + bh * 0.52);
      ctx.font = 'bold ' + (full ? 30 : 22) + 'px "Courier New", Consolas, monospace';
      const loserBrand = brandOf(winner === 'norte' ? 'sur' : 'norte');
      const line = full
        ? (known ? (en ? 'AD ON ' + loserBrand + ' · BACK IN ' + left + ' s' : 'PUBLICIDAD EN ' + loserBrand + ' · VUELTA EN ' + left + ' s') : (en ? 'AD ON ' + loserBrand + ' · BACK AFTER THE AD' : 'PUBLICIDAD EN ' + loserBrand + ' · VOLVEMOS AL ACABAR'))
        : (known ? (en ? 'BACK TO THE MATCH IN ' + left + ' s' : 'VOLVEMOS A LA PARTIDA EN ' + left + ' s') : (en ? 'BACK TO THE MATCH AFTER THE AD' : 'VOLVEMOS A LA PARTIDA AL ACABAR EL ANUNCIO'));
      ctx.fillText(line, W / 2, y + bh * 0.76);
      ctx.restore();
    }

    function drawFrame() {
      if (scheduleRunner) scheduleRunner.tick();
      if (!side) return;
      if (!side || !ctx) { rafId = null; return; }
      const ms = nowMs();
      const st = engine.stateAt(ms);
      const lang = detectLang();
      const T = TEXTS[lang] || TEXTS.es;
      const ad = updateAdBreak(ms, st, lang);
      if (ad === 'loser') {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }
      if (side == 'completo') {
        if (canvas.width != 1920 || canvas.height != 1080) { canvas.width = 1920; canvas.height = 1080; }
        drawFull(ms, st, lang, T);
        if (st.inBreak) drawBreakCard(st, lang, true);
        rafId = requestAnimationFrame(drawFrame);
        return;
      }
      if (canvas.width != HALF_W) { canvas.width = HALF_W; canvas.height = COURT_H; }
      const isNorte = displaySide(side, screen) === 'norte';
      const offsetX = isNorte ? 0 : HALF_W;

      // Fondo CRT Mac 1984
      ctx.fillStyle = '#030806';
      ctx.fillRect(0, 0, HALF_W, COURT_H);

      // Scanlines sutiles CRT
      ctx.fillStyle = 'rgba(127, 226, 141, 0.035)';
      for (let y = 0; y < COURT_H; y += 6) ctx.fillRect(0, y, HALF_W, 2);

      // Brillo fósforo verde #7fe28d (igual que .mac-hoy-pong)
      ctx.save();
      ctx.fillStyle = '#7fe28d';
      ctx.strokeStyle = '#7fe28d';
      ctx.shadowColor = 'rgba(120, 255, 160, 0.72)';
      ctx.shadowBlur = 12;

      // Líneas horizontales del campo (techo y suelo)
      ctx.fillRect(0, BORDER_Y - 5, HALF_W, 5);
      ctx.fillRect(0, BOTTOM_Y, HALF_W, 5);

      // Red central discontinua en la costura entre las dos pantallas
      const netX = isNorte ? HALF_W - 6 : 0;
      for (let y = BORDER_Y + 8; y < BOTTOM_Y - 8; y += 30) {
        ctx.fillRect(netX, y, 6, 16);
      }

      // Pala de este lado. En modo interactivo (alguien la lleva desde el movil) cambia a ambar.
      const shownPaddle = isNorte ? 'norte' : 'sur';
      const humanNow = engine.humanActive ? engine.humanActive(st.wallTick != null ? st.wallTick : st.tick, shownPaddle) : false;
      if (humanNow) {
        ctx.fillStyle = '#ffb000';
        ctx.shadowColor = 'rgba(255, 190, 60, 0.9)';
      }
      if (isNorte) {
        ctx.fillRect(PADDLE_MARGIN, st.pNorte, PADDLE_W, PADDLE_H);
      } else {
        ctx.fillRect(HALF_W - PADDLE_MARGIN - PADDLE_W, st.pSur, PADDLE_W, PADDLE_H);
      }
      if (humanNow) {
        ctx.font = 'bold 18px "Courier New", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(lang === 'en' ? 'INTERACTIVE' : 'INTERACTIVO', HALF_W / 2, BORDER_Y + 14);
        ctx.fillStyle = '#7fe28d';
        ctx.shadowColor = 'rgba(120, 255, 160, 0.72)';
      }

      // Pelota (si está en esta mitad o cruzando la costura)
      const localBx = st.bx - offsetX;
      const ballVisible = localBx + BALL_SIZE >= -4 && localBx <= HALF_W + 4;
      if (ballVisible) {
        ctx.fillRect(Math.round(localBx), Math.round(st.by), BALL_SIZE, BALL_SIZE);
      }

      // Cabecera superior: título + lado + marcador
      ctx.textBaseline = 'top';
      ctx.textAlign = 'center';
      ctx.font = 'bold 16px "Courier New", Consolas, monospace';
      const badge = (isNorte ? T.norte : T.sur) + (isTwin ? ' · ' + T.twin : '');
      ctx.fillText(T.title + ' · ' + badge, HALF_W / 2, 16);

      // Marcador grande estilo Pong 1984
      ctx.font = 'bold 52px "Press Start 2P", "Courier New", monospace';
      ctx.textAlign = 'right';
      ctx.globalAlpha = isNorte ? 1 : 0.55;
      ctx.fillText(String(st.scoreNorte), HALF_W / 2 - 26, 48);
      ctx.globalAlpha = 0.7;
      ctx.textAlign = 'center';
      ctx.fillText(':', HALF_W / 2, 44);
      ctx.textAlign = 'left';
      ctx.globalAlpha = isNorte ? 0.55 : 1;
      ctx.fillText(String(st.scoreSur), HALF_W / 2 + 26, 48);
      ctx.globalAlpha = 1;

      ctx.font = 'bold 13px "Courier New", Consolas, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(T.norteShort, HALF_W / 2 - 28, 104);
      ctx.textAlign = 'left';
      ctx.fillText(T.surShort, HALF_W / 2 + 28, 104);

      // Indicador cuando la pelota está en la otra pantalla (las dos pantallas se hablan)
      if (!ballVisible && !st.lastGoal) {
        const pulse = 0.35 + 0.4 * (0.5 + 0.5 * Math.sin(ms / 180));
        ctx.globalAlpha = pulse;
        ctx.font = 'bold 18px "Courier New", Consolas, monospace';
        ctx.textAlign = isNorte ? 'right' : 'left';
        const hintX = isNorte ? HALF_W - 22 : 22;
        const hintY = clamp(st.by, BORDER_Y + 40, BOTTOM_Y - 50);
        ctx.fillText(isNorte ? T.inSur : T.inNorte, hintX, hintY);
        ctx.globalAlpha = 1;
      }

      // Aviso de gol breve
      if (st.lastGoal && st.pauseTicks > 10) {
        ctx.font = 'bold 28px "Courier New", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(st.lastGoal === 'norte' ? T.goalNorte : T.goalSur, HALF_W / 2, BORDER_Y + PLAY_H / 2 - 20);
      }

      // Barra inferior de reloj de precisión (sincro-con-precisi-n)
      const cStatus = clock ? clock.status() : { ready: false, rttMs: null, uncertaintyMs: null };
      ctx.shadowBlur = 6;
      ctx.font = 'bold 22px "Courier New", Consolas, monospace';
      ctx.textAlign = 'center';
      const clockX = controlState && controlState.tokens ? (HALF_W - 82 - 16) / 2 : HALF_W / 2;
      ctx.fillText(formatMadridMs(ms), clockX, BOTTOM_Y + 62);

      ctx.font = '11px "Courier New", Consolas, monospace';
      ctx.globalAlpha = 0.85;
      const unc = Number.isFinite(cStatus.uncertaintyMs) ? '±' + Math.round(cStatus.uncertaintyMs) + 'ms' : 'local';
      const rtt = Number.isFinite(cStatus.rttMs) ? 'RTT ' + Math.round(cStatus.rttMs) + 'ms' : '';
      ctx.fillText(
        T.clock + ' · T' + st.tick + ' · ' + unc + (rtt ? ' · ' + rtt : '') + ' · ' + (screen || ''),
        HALF_W / 2,
        BOTTOM_Y + 88
      );
      // QR en la base, encima del reloj de sincro y debajo del campo (nunca tapa el juego).
      if (!(scheduleRunner && scheduleRunner.active)) drawQr(lang, shownPaddle, humanNow);

      ctx.restore();

      if (st.inBreak) drawBreakCard(st, lang, false);
      rafId = requestAnimationFrame(drawFrame);
    }

    let qrCache = { text: '', qr: null };
    function drawQr(lang, paddle, humanNow) {
      const token = controlState && controlState.tokens ? controlState.tokens[paddle] : '';
      if (!token || typeof globalThis.qrcode !== 'function') return;
      const text = 'https://admira.tv/pong-control/?p=' + paddle + '&t=' + encodeURIComponent(token) + (lang === 'en' ? '&lang=en' : '');
      if (qrCache.text !== text) {
        try {
          const q = globalThis.qrcode(0, 'M');
          q.addData(text);
          q.make();
          qrCache = { text: text, qr: q };
        } catch (_) { return; }
      }
      const q = qrCache.qr;
      if (!q) return;
      const n = q.getModuleCount();
      const size = 66;
      const cell = size / (n + 2);
      const x0 = HALF_W - size - 16;
      const y0 = BOTTOM_Y + 8;
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#e8ffe8';
      ctx.fillRect(x0, y0, size, size);
      ctx.fillStyle = '#030806';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        if (q.isDark(r, c)) ctx.fillRect(x0 + (c + 1) * cell, y0 + (r + 1) * cell, cell + 0.3, cell + 0.3);
      }
      ctx.restore();
      ctx.fillStyle = humanNow ? '#ffb000' : '#7fe28d';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 16px "Courier New", Consolas, monospace';
      const tx = x0 - 12;
      const lines = humanNow
        ? (lang === 'en' ? ['PADDLE IN', 'INTERACTIVE', 'MODE'] : ['PALA EN MODO', 'INTERACTIVO'])
        : (lang === 'en' ? ['SCAN AND', 'PLAY THIS', 'PADDLE 1 MIN'] : ['ESCANEA Y', 'JUEGA ESTA', 'PALA 1 MIN']);
      lines.forEach((ln, i) => ctx.fillText(ln, tx, y0 + size / 2 + (i - (lines.length - 1) / 2) * 20));
    }

    function start(targetSide, persist) {
      const s = targetSide === 'completo' ? 'completo' : (targetSide === 'sur' ? 'sur' : 'norte');
      side = s;
      if (persist !== false) {
        try { localStorage.setItem(storageKey, s); } catch (_) {}
      }
      mountCanvas();
      clearInterval(topTimer);
      topTimer = setInterval(keepOnTop, 500);
      syncClockNow();
      clearInterval(clockRefreshTimer);
      clockRefreshTimer = setInterval(syncClockNow, 30000);
      startControlPoll();
      if (!rafId && typeof requestAnimationFrame === 'function') {
        rafId = requestAnimationFrame(drawFrame);
      }
      return true;
    }

    function stop(persist) {
      side = null;
      adRole = '';
      adBreakKey = 0;
      try { window.dispatchEvent(new CustomEvent('admira-pong-ad', { detail: { phase: 'resume' } })); } catch (_) {}
      if (persist !== false) {
        try { localStorage.removeItem(storageKey); } catch (_) {}
      }
      if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      rafId = null;
      clearInterval(clockRefreshTimer);
      clockRefreshTimer = null;
      clearInterval(controlTimer);
      controlTimer = null;
      unmountCanvas();
      return true;
    }

    function handleCommand(raw) {
      const parsed = parseCommand(raw, screen);
      if (!parsed) return null;
      if (scheduleRunner) scheduleRunner.cancel();
      localChangeAt = Date.now();
      localChangeAction = parsed.action;
      if (parsed.action === 'start') { start(parsed.side, true); return 'executed'; }
      if (parsed.action === 'stop') { stop(true); return 'executed'; }
      return null;
    }

    // Espejo sólo-lectura para los gemelos virtuales: si mandan fondonorte/fondosur/fondos-off
    // a admiranext01-b o admiranext05-b, su gemelo virtual también arranca o para solo (sin hacer ACK).
    function startTwinMirror() {
      const phys = mirrorSourceFor(screen);
      if (!phys || typeof fetch !== 'function') return;
      const poll = async () => {
        try {
          // Solo los gemelos leen aquí (startTwinMirror sale antes si la pantalla es física).
          const url = '/api/pong-twin?ids=' + encodeURIComponent(phys) + '&t=' + Date.now();
          const r = await fetch(url, { cache: 'no-store', credentials: 'same-origin' });
          if (!r.ok) return;
          const d = await r.json();
          if (!d || !d.ok || !Array.isArray(d.queues)) return;
          const queue = d.queues.find((q) => q && q.id === phys);
          if (!queue || !Array.isArray(queue.commands)) return;
          const list = queue.commands.filter((c) => c && (!c.screen || String(c.screen).toLowerCase() === phys));
          let maxCid = mirrorSince;
          for (const item of list) {
            const cid = Number(item && (item.cid || item.id)) || 0;
            if (cid > maxCid) maxCid = cid;
          }
          if (!mirrorInitialized) {
            mirrorInitialized = true;
            // En el arranque, miramos la última orden de fondos del historial reciente
            for (let i = list.length - 1; i >= 0; i--) {
              const p = parseCommand(list[i] && list[i].cmd, screen);
              if (p) {
                if (scheduleRunner && scheduleRunner.active || Number(list[i].ts || list[i].cid || 0) <= mirrorFence) break;
                if (p.action === 'start') start(p.side, false);
                else if (p.action === 'stop') stop(false);
                break;
              }
            }
            mirrorSince = maxCid;
            return;
          }
          for (const item of list) {
            const cid = Number(item && (item.cid || item.id)) || 0;
            if (cid <= mirrorSince) continue;
            const p = parseCommand(item && item.cmd, screen);
            if (p && !(scheduleRunner && scheduleRunner.active) && (Number(item.ts || item.cid || 0) > mirrorFence)) {
              if (p.action === 'start') start(p.side, true);
              else if (p.action === 'stop') stop(true);
            }
          }
          mirrorSince = maxCid;
        } catch (_) {}
      };
      poll();
      mirrorTimer = setInterval(poll, 1500);
    }

    // Philips 07: recibe su propia orden fondos-completo (por cualquiera de sus dos IDs) y ademas sigue
    // en solo lectura a las verticales. Asi arranca y para aunque se reinicie en mitad de la partida.
    function startPhilips07Mirror() {
      if (!isPhilips07(screen) || typeof fetch !== 'function') return;
      try { if (new URLSearchParams(location.search).get('xtoreParent') === '1') return; } catch (_) {}
      const ids = ['p7-mupi', 'terminator-philips', 'admiranext01-b', 'admiranext05-b'];
      const memoryKey = storageKey + ':philips07';
      let applied = null, busy = false, hostIndex = 0;
      try { applied = JSON.parse(localStorage.getItem(memoryKey) || 'null'); } catch (_) {}
      let destroyed = false;
      localChangeAt = 0;

      // 30-dic-2026: si el navegador interno está en «previo», canal.html contesta 403 local a /locations/cmd.
      // La ruta del mismo origen /api/pong-follow devuelve solo las órdenes de Pong y no pasa por ese bloqueo.
      let followProxy = null;
      const readProxy = async () => {
        if (followProxy && Date.now() - followProxy.at < 1200) return followProxy.data;
        try {
          const r = await fetch('/api/pong-follow?ids=' + ids.join(',') + '&t=' + Date.now(), { cache: 'no-store' });
          if (!r.ok) return null;
          const d = await r.json();
          if (!d || !d.ok || !Array.isArray(d.queues)) return null;
          followProxy = { at: Date.now(), data: d.queues };
          return d.queues;
        } catch (_) { return null; }
      };
      const readQueue = async (id) => {
        const viaProxy = await readProxy();
        if (viaProxy) {
          const q = viaProxy.find(x => x && x.id === id);
          if (q) return { id, data: { commands: q.commands || [] } };
        }
        for (let k = 0; k < CMD_HOSTS.length; k++) {
          const h = (hostIndex + k) % CMD_HOSTS.length;
          const ctl = typeof AbortController === 'function' ? new AbortController() : null;
          const timer = ctl ? setTimeout(() => ctl.abort(), 6000) : null;
          try {
            const r = await fetch(CMD_HOSTS[h] + '?id=' + encodeURIComponent(id) + '&since=0&t=' + Date.now(),
              ctl ? { cache: 'no-store', signal: ctl.signal } : { cache: 'no-store' });
            if (!r.ok) continue;
            const data = await r.json();
            return { id, data };
          } catch (_) {
          } finally { if (timer) clearTimeout(timer); }
        }
        return null;
      };

      const poll = async () => {
        if (busy || destroyed) return;
        busy = true;
        const began = Date.now();
        try {
          const all = await Promise.all(ids.map(readQueue));
          if (destroyed) return;
          if (all.some(x => !x)) hostIndex = (hostIndex + 1) % CMD_HOSTS.length;
          // Con una lectura incompleta no se decide: una orden antigua podria contradecir a la que falta.
          if (all.some(x => !x)) return;
          const latest = latestPhilips07(all);
          if (!latest) return;
          const older = applied && (latest.ts < applied.ts ||
            (latest.ts === applied.ts && latest.cid < applied.cid) ||
            (latest.ts === applied.ts && latest.cid === applied.cid && latest.action === applied.action));
          if (older) return;
          applied = latest;
          try { localStorage.setItem(memoryKey, JSON.stringify(applied)); } catch (_) {}
          // La orden directa acaba de llegar por la cola normal mientras se leia.
          if (localChangeAt > began && ((localChangeAction === 'stop') !== (latest.action === 'stop'))) {
            // Se conserva como leida solo si la orden local es posterior o igual.
            return;
          }
          if (scheduleRunner && scheduleRunner.active || latest.ts <= mirrorFence) return;
          if (latest.action === 'start') {
            if (side !== 'completo') start('completo', true);
          } else if (side) stop(true);
        } catch (_) {
        } finally { busy = false; }
      };
      poll();
      philipsTimer = setInterval(poll, 1500);
      destroyPhilips = () => { destroyed = true; clearInterval(philipsTimer); };
    }

    function startSchedule() {
      const api = opts.hourly || (typeof globalThis !== 'undefined' && globalThis.AdmiraPongHourly);
      if (!api || !api.sideFor(screen) || opts.schedule === false) return;
      scheduleDestroyed = false;
      scheduleRunner = api.createRunner({screen, now:nowMs,
        start:(target, slot) => {
          // Persist only the command fence, never the active Pong mode: a reload
          // after the window must not replay yesterday's manual start.
          mirrorFence = Math.max(mirrorFence, slot.start);
          try { localStorage.setItem(storageKey + ':schedule-fence', String(mirrorFence)); } catch (_) {}
          engine.setEpoch(slot.start);
          start(target, false);
          if (opts.onSchedule) opts.onSchedule('start', slot);
        },
        stop:(slot) => {
          mirrorFence = Date.now();
          try { localStorage.setItem(storageKey + ':schedule-fence', String(mirrorFence)); } catch (_) {}
          stop(true);
          engine.setEpoch(null);
          if (opts.onSchedule) opts.onSchedule('end', slot);
        }});
      let busy = false;
      const poll = async () => {
        if (busy || scheduleDestroyed) return;
        busy = true;
        const ctl = typeof AbortController === 'function' ? new AbortController() : null;
        const timeout = ctl ? setTimeout(()=>ctl.abort(),5000) : null;
        try {
          const r = await fetch('/api/pong-schedule?screen='+encodeURIComponent(screen),
            {cache:'no-store', credentials:'same-origin', ...(ctl ? {signal:ctl.signal} : {})});
          if (scheduleDestroyed) return;
          if (r.status===401 || r.status===403) { scheduleRunner.update(api.DEFAULT); return; }
          if (!r.ok) return;
          const d = await r.json();
          if (!scheduleDestroyed && d.ok) scheduleRunner.update(d.schedule);
        } catch (_) {} finally {busy=false;if(timeout)clearTimeout(timeout);}
      };
      poll(); schedulePoll=setInterval(poll,15000);
      // Independent expiry survives failed configuration polls. Visibility and draw
      // also tick it when a browser resumes after throttling/sleep.
      scheduleTimer=setInterval(()=>scheduleRunner.tick(),100);
    }

    function boot(search) {
      let urlSide = '';
      try {
        const q = new URLSearchParams(search || (typeof location !== 'undefined' ? location.search : ''));
        const f = String(q.get('fondos') || q.get('pong') || '').toLowerCase();
        if (f === 'norte' || f === 'fondonorte') urlSide = 'norte';
        else if (f === 'sur' || f === 'fondosur') urlSide = 'sur';
        else if (f === 'completo' || f === 'completa' || f === 'full' || f === 'fondos-completo') urlSide = 'completo';
        else if (f === '1' || f === 'auto' || f === 'sincro') urlSide = ['p7-mupi','terminator-philips'].includes(screen.toLowerCase()) ? 'completo' : (/05|sur/i.test(screen) ? 'sur' : 'norte');
      } catch (_) {}
      if (urlSide) {
        start(urlSide, false);
      } else {
        try {
          const saved = localStorage.getItem(storageKey);
          if (saved === 'norte' || saved === 'sur' || saved === 'completo') start(saved, false);
        } catch (_) {}
      }
      startSchedule();
      startTwinMirror();
      if (!urlSide) startPhilips07Mirror();
    }

    return {
      start, stop, handleCommand, boot,
      get active() { return !!side; },
      get side() { return side; },
      stateAt: (ms) => engine.stateAt(ms == null ? nowMs() : ms),
      clockStatus: () => (clock ? clock.status() : { ready: false }),
      destroy: () => { scheduleDestroyed=true; clearInterval(scheduleTimer); clearInterval(schedulePoll); if(scheduleRunner)scheduleRunner.destroy(); stop(false); clearInterval(mirrorTimer); if (destroyPhilips) destroyPhilips(); },
    };
  }

  return {
    COURT_W, COURT_H, HALF_W, DT_MS, MATCH_MS, TEXTS,
    detectLang, parseCommand, displaySide, mirrorSourceFor, latestPhilips07, createEngine, createController, formatMadridMs,
  };
});
