'use strict';
const fs = require('node:fs');
const rec = event => fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ at: Date.now(), ...event }) + '\n');
let frame = 0, pieces = ['a'], last = '';
const win = {
  // Como la página real: las teclas sólo cuando cambian desde `since` (keysRev).
  admiraGalleonFrames: since => ({ frame: frame++, playing: true, paused: false, ready: true, onAir: { id: 'a', title: 'Pieza A' }, pieces, keysRev: 1,
    landscape: 'data:image/jpeg;base64,/9j/4AAQ', ...(since !== 1 ? { keys: 'data:image/jpeg;base64,/9j/4AAQ' } : {}) }),
  admiraGalleonTransport: () => ({ paused: false }), admiraGalleonJump: () => true,
};
Object.defineProperty(win, 'admiraGalleonOutput', { set(value) {
  const key = JSON.stringify([value.connected, value.present, value.machine, value.os]);
  if (key !== last) { last = key; rec({ ev: 'output', connected: value.connected, present: value.present, machine: value.machine, os: value.os, version: value.version }); }
}, get() { return undefined; } });
globalThis.window = win;
globalThis.Audio = class { constructor(src) { this.src = src; } play() { rec({ ev: 'jingle', wav: this.src.startsWith('data:audio/wav;base64,UklGR'), volume: this.volume }); return Promise.resolve(); } };
// Una pieza nueva a los ~1,5 s de abrir la página: el adaptador debe celebrar (jingle por Chrome fuera de macOS).
exports.launch = async options => {
  rec({ ev: 'chrome-launch', headless: options.headless, mute: options.args.some(a => a.includes('mute-audio')), ignored: options.ignoreDefaultArgs, executable: options.executablePath });
  setTimeout(() => { pieces = ['a', 'b']; }, 1500);
  const handlers = {};
  return {
    on: (name, fn) => { handlers[name] = fn; },
    close: async () => { rec({ ev: 'chrome-close' }); },
    newPage: async () => ({
      setViewport: async () => {}, on: () => {}, setCacheEnabled: async () => {}, goto: async () => {}, reload: async () => {},
      waitForFunction: async () => {}, evaluate: async (fn, ...args) => fn(...args),
    }),
  };
};
