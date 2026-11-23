'use strict';
const fs = require('node:fs'), { EventEmitter } = require('node:events');
const rec = event => fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ at: Date.now(), ...event }) + '\n');
const plugged = () => { try { return fs.readFileSync(process.env.FAKE_USB_STATE, 'utf8').trim() === '1'; } catch { return false; } };
// Como en Windows: dos colecciones HID del mismo Galleon; la primera no se deja abrir.
exports.listStreamDecks = async () => plugged() ? [{ model: 'galleon-k100', path: 'hid-col-teclado', serialNumber: 'SIM-1' }, { model: 'galleon-k100', path: 'hid-col-sd', serialNumber: 'SIM-1' }] : [];
exports.openStreamDeck = async devicePath => {
  if (devicePath === 'hid-col-teclado') throw new Error('Access denied (colección del teclado)');
  if (!plugged()) throw new Error('no device');
  rec({ ev: 'usb-open', path: devicePath });
  const device = new EventEmitter();
  let lcd = 0;
  const watch = setInterval(() => { if (!plugged()) { clearInterval(watch); device.emit('error', new Error('device disconnected')); } }, 100);
  Object.assign(device, {
    setBrightness: async () => {}, clearPanel: async () => {}, setEncoderRingColors: async () => {}, fillKeyBuffer: async () => {},
    fillLcd: async () => { if (lcd++ === 0) rec({ ev: 'lcd' }); },
    close: async () => { clearInterval(watch); rec({ ev: 'usb-close' }); },
  });
  return device;
};
