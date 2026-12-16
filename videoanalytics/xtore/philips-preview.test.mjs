import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('./philips-preview.mjs', import.meta.url), 'utf8');

function setup({ paired = true, feed = true, playing = true } = {}) {
  const classes = new Set();
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, {
      hidden: true, attrs: {}, addEventListener(name, fn) { this[name] = fn; },
      setAttribute(name, val) { this.attrs[name] = val; },
      querySelector() { return this.image; },
      append(image) { this.image = image; image.remove = () => { this.image = null; }; },
      classList: { toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name) },
    });
    return elements.get(id);
  };
  const timers = [];
  runInNewContext(script, {
    document: { getElementById: get }, window: { addEventListener() {} }, AbortSignal, AbortController,
    Image: class { async decode() { if (!feed) throw new Error('offline'); } },
    fetch: async url => ({ ok: true, json: async () => url.startsWith('/api/')
      ? { pairing: { source: paired ? { screen: 'xtore-virtual-zapatillas' } : null } }
      : { playing } }),
    setTimeout: (callback, delay) => { if (delay === 750) timers.push(callback); }, clearTimeout() {},
  });
  return { get, classes, timers };
}
const tick = () => new Promise(resolve => setImmediate(resolve));

test('Player Virtual y Player Real son interruptores independientes; los dos encendidos = antigua «Ver ambas»', async () => {
  const { get, classes, timers } = setup();
  // t221u: los dos arrancan apagados en cada carga hasta que se pulsan.
  assert.equal(get('mupi-virtual').attrs['aria-pressed'], 'false');
  assert.equal(get('mupi-philips').attrs['aria-pressed'], 'false');
  assert.equal(classes.has('player-virtual-off'), true);
  get('mupi-virtual').click();
  assert.equal(get('mupi-virtual').attrs['aria-pressed'], 'true');
  const done = get('mupi-philips').click();
  await tick();
  assert.equal(get('mupi-directo').hidden, false);
  assert.equal(get('mupi-philips').attrs['aria-pressed'], 'true');
  assert.equal(classes.has('mupi-comparacion'), true, 'virtual seguía encendido: los dos = ambas');
  const frame = get('mupi-directo').image;
  get('mupi-virtual').click();
  assert.equal(get('mupi-virtual').attrs['aria-pressed'], 'false');
  assert.equal(classes.has('mupi-comparacion'), false);
  assert.equal(classes.has('mupi-fisico'), true, 'solo Player Real');
  assert.equal(classes.has('player-virtual-off'), true);
  assert.equal(get('mupi-directo').image, frame);
  get('mupi-virtual').click();
  assert.equal(classes.has('mupi-comparacion'), true);
  get('mupi-philips').click();
  assert.equal(get('mupi-philips').attrs['aria-pressed'], 'false');
  assert.equal(classes.has('mupi-comparacion'), false);
  timers.shift()?.();
  await done;
  await tick();
  assert.equal(get('mupi-directo').hidden, true);
  assert.equal(get('mupi-directo').image, null);
  get('mupi-both').click();
  await tick();
  assert.equal(classes.has('mupi-comparacion'), true, 'el antiguo «Ver ambas» enciende los dos');
});

test('conserva el virtual si falta el emparejamiento o la imagen de Ojos Remotos', async () => {
  for (const options of [{ paired: false }, { feed: false }]) {
    const { get, classes } = setup(options);
    get('mupi-philips').click();
    await tick(); await tick();
    assert.equal(get('mupi-directo').hidden, true);
    assert.equal(get('mupi-philips').attrs['aria-pressed'], 'false');
    assert.equal(classes.has('mupi-fisico'), false);
    assert.match(get('mupi-status').textContent, /no está vinculada|No llega imagen/);
  }
});

test('mantiene ambas vistas si Ojos Remotos entrega imagen sin confirmación de emisión', async () => {
  const { get, classes } = setup({ playing: false });
  const done = get('mupi-both').click();
  await tick();
  assert.equal(classes.has('mupi-comparacion'), true);
  assert.equal(get('mupi-directo').hidden, false);
  assert.match(get('mupi-status').textContent, /emisión sin confirmar/);
  get('mupi-philips').click();
  await done;
  await tick();
  assert.equal(get('mupi-directo').hidden, true);
});
