// Acceso USB a las pantallas de los ventiladores UNI FAN TL LCD (una interfaz HID por ventilador).
import { createRequire } from 'node:module';
import { VID, PID, CMD, buildPacket, framePackets, parseIdentity, settingsPayload } from './core.mjs';
import { cargaLuz } from './escena.mjs';

const HID = createRequire(import.meta.url)('node-hid');

// Rutas HID abiertas ahora mismo: al reabrir una pantalla caída no se toca la de otro ventilador.
const abiertos = new Set();
const REABRIR_MS = 3000;
// HIDAsync.close() es async: si el dispositivo ya estaba cerrado, la promesa se rechaza («device is already closed»)
// y un try/catch sin await no la captura, así que Node la trata como promesa no atendida y tumba el player
// (AdmiraNeXT05, 14-dic-2026: tres caídas en una mañana desde reabrir()). Cerrar siempre por aquí.
const cerrar = dev => { try { return Promise.resolve(dev?.close()).catch(() => {}); } catch { return Promise.resolve(); } };
const candidatos = async () => (await HID.devicesAsync(VID, PID)).filter(d => d.interface === 0 || d.interface === -1);
// Una línea del log con el ventilador (número lógico, puerto y posición en la cadena) que la provoca.
const avisoFan = (fan, state, extra) =>
  console.log(JSON.stringify({ at: new Date().toISOString(), state, fan: fan.n, port: fan.port, index: fan.index, ...extra }));

export class TlLcd {
  constructor(dev, info) {
    this.dev = dev; this.path = info.path;
    this.port = 0; this.index = 0; this.n = 0;
    this.busy = false; this.sent = 0; this.errors = 0; this.lastError = '';
    this.reabriendo = false; this.reintento = 0; this.reconexiones = 0; this.ajustes = null;
    this.racha = 0; // envíos fallidos seguidos; 0 = la pantalla va bien
  }

  async ask(cmd, payload) {
    await this.dev.write(buildPacket(cmd, payload ? payload.length : 0, 0, payload));
    const r = await this.dev.read(3000);
    if (!r || !r.length) throw new Error(`sin respuesta al comando ${cmd}`);
    return r;
  }

  // Solo lectura: nunca reescribe la serie del ventilador (eso lo gestiona L-Connect).
  async identify() {
    const id = parseIdentity(await this.ask(CMD.READ_SERIAL));
    this.port = id.port; this.index = id.index;
    return id;
  }

  async handshake() {
    const d = (await this.ask(CMD.HANDSHAKE)).subarray(11);
    return { mode: d[0], frame: d.readUInt16BE(1) };
  }

  async settings(brightness, degrees) {
    this.ajustes = [brightness, degrees];
    await this.ask(CMD.LCD_CONTROL, settingsPayload(brightness, degrees));
  }

  // Streaming sin acuse (lo mismo que usa L-Connect en modo sincronizado).
  // Antes los fallos de envío no dejaban rastro en el log: tras las caídas de AdmiraNeXT05 (14-dic-2026) no se supo
  // qué ventilador se había soltado del USB. Ahora cada racha deja dos líneas: `fan_error` con el primer fallo y
  // `fan_ok` con los envíos perdidos cuando vuelve (entre medias, `fan_reabierto` si hubo que reabrirlo).
  async frame(jpeg) {
    this.busy = true;
    try {
      for (const p of framePackets(jpeg)) await this.dev.write(p);
      this.sent++;
      if (this.racha) { avisoFan(this, 'fan_ok', { perdidos: this.racha }); this.racha = 0; }
    } catch (e) {
      this.errors++; this.lastError = String(e.message || e);
      if (!this.racha++) avisoFan(this, 'fan_error', { error: this.lastError });
      this.reabrir().catch(() => {});
      throw e;
    } finally { this.busy = false; }
  }

  // La pantalla se cayó del USB (WriteFile 0x48F «el dispositivo no está conectado», AdmiraNeXT05, 1-dic-2026: el
  // ventilador 3 falló 37.000 envíos seguidos): el descriptor abierto ya no sirve aunque la pantalla vuelva. Cada
  // REABRIR_MS se intenta abrir de nuevo: primero por su ruta y luego entre las rutas libres, hasta dar con la que
  // responde con este mismo puerto·índice. El número del ventilador no cambia.
  async reabrir() {
    if (this.reabriendo || Date.now() < this.reintento) return false;
    this.reabriendo = true;
    try {
      cerrar(this.dev);
      abiertos.delete(this.path);
      const infos = await candidatos();
      const orden = [...infos.filter(d => d.path === this.path), ...infos.filter(d => d.path !== this.path && !abiertos.has(d.path))];
      for (const info of orden) {
        let dev;
        try {
          dev = await HID.HIDAsync.open(info.path, { nonExclusive: true });
          await dev.write(buildPacket(CMD.READ_SERIAL, 0, 0));
          const id = parseIdentity(await dev.read(3000));
          if (id.port !== this.port || id.index !== this.index) { cerrar(dev); continue; }
          this.dev = dev; this.path = info.path; abiertos.add(info.path); this.reconexiones++;
          if (this.ajustes) await this.settings(...this.ajustes).catch(() => {});
          avisoFan(this, 'fan_reabierto', { veces: this.reconexiones });
          return true;
        } catch { cerrar(dev); }
      }
      return false;
    } finally { this.reabriendo = false; this.reintento = Date.now() + REABRIR_MS; }
  }

  close() { abiertos.delete(this.path); return cerrar(this.dev); }
}

// Controlador UNI FAN TL (USB 0416:7372): informe 0x01 de 64 bytes [0x01, cmd, 0, 0, 0, longitud, datos…].
// Se usa para leer RPM (saludo 0xA1) y para la iluminación. Nunca fija velocidades.
const TL = { SALUDO: 0xa1, LUZ_VENTILADOR: 0xa3, GRUPO: 0xad, LUZ_GRUPO: 0xb0 };

export class Controlador {
  static async abrir() {
    const info = (await HID.devicesAsync(0x0416, 0x7372)).find(d => d.usagePage === 0xff1b);
    return info ? new Controlador(await HID.HIDAsync.open(info.path, { nonExclusive: true })) : null;
  }
  constructor(dev) { this.dev = dev; this.cola = Promise.resolve(); this.gruposListos = new Set(); }

  // Las órdenes van en fila y cada una espera su respuesta: así no se cruzan las lecturas.
  orden(cmd, datos = [], espera = 150) {
    const p = this.cola.then(() => this.enviar(cmd, datos, espera));
    this.cola = p.catch(() => {});
    return p;
  }
  async enviar(cmd, datos, espera) {
    const p = Buffer.alloc(64); p[0] = 0x01; p[1] = cmd; p[5] = datos.length;
    Buffer.from(datos).copy(p, 6);
    await this.dev.write(p);
    for (let i = 0; i < 5; i++) {
      const r = await this.dev.read(espera);
      if (!r || !r.length) return null;
      if (r[1] === cmd) return r;
    }
    return null;
  }

  async rpm() {
    const r = await this.orden(TL.SALUDO, [], 1000);
    if (!r) return null;
    const out = [];
    for (let k = 0; k < r[5] / 3; k++) {
      const b = r[6 + k * 3];
      if (b & 0x80) out.push({ port: (b >> 4) & 3, index: b & 15, rpm: r.readUInt16BE(7 + k * 3) });
    }
    return out;
  }

  luzVentilador(port, index, luz) {
    return this.orden(TL.LUZ_VENTILADOR, cargaLuz([port << 4, (port << 4) | (index & 15)], luz));
  }

  // «respirar» solo existe como efecto de grupo: dos grupos por puerto (LED de arriba y de abajo),
  // los mismos que da de alta L-Connect al arrancar.
  async luzPuerto(port, ventiladores, luz) {
    const base = port * 8;
    if (!this.gruposListos.has(port)) {
      const lista = Array.from({ length: ventiladores }, (_, i) => i);
      await this.orden(TL.GRUPO, [base, ventiladores, ...lista.map(i => 0x80 | (port << 4) | i)]);
      await this.orden(TL.GRUPO, [base + 1, ventiladores, ...lista.map(i => 0x40 | (port << 4) | i)]);
      this.gruposListos.add(port);
    }
    await this.orden(TL.LUZ_GRUPO, cargaLuz([0, base], luz));
    await this.orden(TL.LUZ_GRUPO, cargaLuz([0, base + 1], luz));
  }

  close() { return cerrar(this.dev); }
}

export async function openFans() {
  const infos = await candidatos();
  const fans = [];
  for (const info of infos) {
    let dev;
    try {
      dev = await HID.HIDAsync.open(info.path, { nonExclusive: true });
      const fan = new TlLcd(dev, info);
      await fan.identify();
      abiertos.add(info.path);
      fans.push(fan);
    } catch (e) {
      cerrar(dev);
      console.error(JSON.stringify({ at: new Date().toISOString(), state: 'fan_open_failed', error: String(e.message || e) }));
    }
  }
  fans.sort((a, b) => a.port - b.port || a.index - b.index).forEach((f, i) => { f.n = i + 1; });
  return fans;
}
