// pong-control · Worker + Durable Object «PongControl» (Carlos, 30-dic-2026 12:01)
// Estado autoritativo compartido del Pong interactivo: quién controla cada pala, entradas humanas con tick
// y tokens cortos del QR (rotan al terminar cada sesión). Las verticales y gemelos reproducen el registro
// de eventos sobre el motor determinista, así todas ven exactamente la misma partida.
// Rutas públicas en https://admira.tv/pong-control/api/*
//   GET  state            -> {now, epoch, rev, tokens:{norte,sur}, control:{norte,sur}, events:[...]}
//   POST claim  {paddle, token}            -> {ok, session, until}
//   POST input  {paddle, session, y}       -> {ok}   y en 0..1 (centro de la pala dentro del campo)
//   POST release{paddle, session}          -> {ok}
import engineApi from './pong-engine.js';
const MATCH_MS = 10 * 60 * 1000;
const DT_MS = 10;
const CONTROL_MS = 60 * 1000;
const PADDLES = ['norte', 'sur'];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
      'access-control-allow-headers': 'content-type',
      'x-content-type-options': 'nosniff',
    },
  });
}

function newToken() {
  const a = new Uint8Array(9);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12);
}

export class PongControl {
  constructor(ctx) {
    this.ctx = ctx;
    this.s = null;
  }
  async load() {
    if (!this.s) {
      this.s = (await this.ctx.storage.get('s')) || {
        rev: 0,
        tokens: { norte: newToken(), sur: newToken() },
        control: { norte: null, sur: null },
        events: [],
      };
    }
    return this.s;
  }
  async save() {
    this.s.rev++;
    await this.ctx.storage.put('s', this.s);
  }
  // 30-dic 14:30: el minuto de control QR se PAUSA durante la pausa de anuncio/cartela (12 s tras cada punto).
  // El worker reproduce el mismo motor determinista que las pantallas con el mismo registro de eventos.
  breaks(now) {
    if (!this.engine) this.engine = engineApi.createEngine();
    this.engine.setTimeline(this.s.events || []);
    const out = [];
    const epoch = Math.floor(now / MATCH_MS) * MATCH_MS;
    for (const t of [epoch - 1, now]) {
      if (t <= 0) continue;
      const st = this.engine.stateAt(t);
      for (const b of (st && st.breaks) || []) if (!out.some((x) => x.start === b.start)) out.push({ start: b.start, end: b.end });
    }
    return out.sort((a, b) => a.start - b.start);
  }
  // until efectivo = instante en que se agotan los 60 s de juego (las pausas no cuentan).
  controlClock(c, now) {
    const br = this.breaks(Math.max(now, c.since));
    let t = c.since, left = CONTROL_MS;
    for (let guard = 0; guard < 2000 && left > 0; guard++) {
      const nb = br.find((b) => b.end > t);
      if (!nb || nb.start >= t + left) { t = t + left; left = 0; break; }
      if (nb.start > t) { left -= nb.start - t; t = nb.start; }
      t = Math.max(t, nb.end);
    }
    let played = 0, u = c.since;
    const end = Math.min(now, t);
    while (u < end) {
      const nb = br.find((b) => b.end > u);
      if (!nb || nb.start >= end) { played += end - u; break; }
      if (nb.start > u) played += nb.start - u;
      u = Math.max(u, nb.end);
    }
    const inBreak = br.some((b) => now >= b.start && now < b.end);
    return { until: t, remaining: Math.max(0, CONTROL_MS - played), inBreak };
  }
  tickOf(now) {
    const epoch = Math.floor(now / MATCH_MS) * MATCH_MS;
    return { epoch, tick: Math.floor((now - epoch) / DT_MS) };
  }
  prune(now) {
    const epoch = Math.floor(now / MATCH_MS) * MATCH_MS;
    this.s.events = this.s.events.filter((e) => e.epoch === epoch || e.at > now - 2 * MATCH_MS);
  }
  // Caduca sesiones de más de 1 minuto: vuelve la IA y rota el token de esa pala.
  async expire(now) {
    let changed = false;
    for (const p of PADDLES) {
      const c = this.s.control[p];
      if (c && now >= this.controlClock(c, now).until) {
        const until = this.controlClock(c, now).until;
        const { epoch, tick } = this.tickOf(until);
        this.s.events.push({ epoch, tick, paddle: p, kind: 'release', at: until });
        this.s.control[p] = null;
        this.s.tokens[p] = newToken();
        changed = true;
      }
    }
    if (changed) await this.save();
    await this.schedule();
  }
  async schedule() {
    const now = Date.now();
    const ends = PADDLES.map((p) => this.s.control[p] && this.controlClock(this.s.control[p], now).until).filter(Boolean);
    if (ends.length) await this.ctx.storage.setAlarm(Math.min(...ends) + 50);
  }
  async alarm() {
    await this.load();
    await this.expire(Date.now());
  }
  async fetch(req) {
    const url = new URL(req.url);
    const op = url.pathname.split('/').pop();
    const now = Date.now();
    const s = await this.load();
    await this.expire(now);
    if (op === 'state' && req.method === 'GET') {
      this.prune(now);
      const epoch = Math.floor(now / MATCH_MS) * MATCH_MS;
      const control = {};
      let inBreak = false;
      for (const p of PADDLES) {
        if (!s.control[p]) { control[p] = null; continue; }
        const cc = this.controlClock(s.control[p], now);
        inBreak = inBreak || cc.inBreak;
        control[p] = { until: cc.until, since: s.control[p].since, remainingMs: Math.round(cc.remaining), paused: cc.inBreak };
      }
      return json({ ok: true, now, epoch, rev: s.rev, tokens: s.tokens, control, inBreak, events: s.events.filter((e) => e.epoch === epoch) });
    }
    if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
    let body = {};
    try { body = await req.json(); } catch (_) {}
    const paddle = String(body.paddle || '');
    if (!PADDLES.includes(paddle)) return json({ ok: false, error: 'paddle' }, 400);
    if (op === 'claim') {
      if (String(body.token || '') !== s.tokens[paddle]) return json({ ok: false, error: 'token', message: 'QR caducado · escanea el QR actual' }, 403);
      if (s.control[paddle]) return json({ ok: false, error: 'ocupada', until: s.control[paddle].until }, 409);
      const session = newToken() + newToken();
      const { epoch, tick } = this.tickOf(now);
      s.control[paddle] = { session, since: now, until: now + CONTROL_MS };
      s.events.push({ epoch, tick, paddle, kind: 'claim', at: now, until: now + CONTROL_MS });
      await this.save();
      await this.schedule();
      const cc = this.controlClock(s.control[paddle], now);
      return json({ ok: true, session, since: now, until: cc.until, remainingMs: Math.round(cc.remaining), paused: cc.inBreak, now });
    }
    const c = s.control[paddle];
    if (!c || String(body.session || '') !== c.session) return json({ ok: false, error: 'sin_control' }, 403);
    if (op === 'input') {
      let y = Number(body.y);
      if (!Number.isFinite(y)) return json({ ok: false, error: 'y' }, 400);
      y = Math.max(0, Math.min(1, y));
      const { epoch, tick } = this.tickOf(now);
      const last = [...s.events].reverse().find((e) => e.paddle === paddle);
      if (last && last.kind === 'input' && last.tick === tick) last.y = y;
      else s.events.push({ epoch, tick, paddle, kind: 'input', y: Math.round(y * 1000) / 1000, at: now });
      if (s.events.length > 20000) s.events.splice(0, s.events.length - 20000);
      await this.save();
      const cc = this.controlClock(c, now);
      return json({ ok: true, until: cc.until, remainingMs: Math.round(cc.remaining), paused: cc.inBreak, now });
    }
    if (op === 'release') {
      const { epoch, tick } = this.tickOf(now);
      s.events.push({ epoch, tick, paddle, kind: 'release', at: now });
      s.control[paddle] = null;
      s.tokens[paddle] = newToken();
      await this.save();
      return json({ ok: true });
    }
    return json({ ok: false, error: 'op' }, 404);
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return json({ ok: true });
    const m = /\/pong-control\/api\/(state|claim|input|release)$/.exec(url.pathname);
    if (!m) return json({ ok: false, error: 'ruta' }, 404);
    const id = env.PONG_CONTROL.idFromName('callao');
    const stub = env.PONG_CONTROL.get(id);
    const inner = new URL(req.url);
    inner.pathname = '/' + m[1];
    return stub.fetch(new Request(inner, req));
  },
};
