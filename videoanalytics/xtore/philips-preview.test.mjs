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

test('cambia solo la vista y detiene la actualización al volver al virtual', async () => {
  const { get, classes, timers } = setup();
  const done = get('mupi-philips').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(get('mupi-directo').hidden, false);
  assert.equal(classes.has('mupi-fisico'), true);
  const frame = get('mupi-directo').image;
  get('mupi-both').click();
  assert.equal(classes.has('mupi-fisico'), false);
  assert.equal(classes.has('mupi-comparacion'), true);
  assert.equal(get('mupi-both').attrs['aria-pressed'], 'true');
  assert.equal(get('mupi-directo').image, frame);
  get('mupi-virtual').click();
  assert.equal(classes.has('mupi-comparacion'), false);
  timers.shift()();
  await done;
  assert.equal(get('mupi-directo').hidden, true);
  assert.equal(classes.has('mupi-fisico'), false);
  assert.equal(get('mupi-directo').image, null);
});

test('conserva el virtual si falta el emparejamiento o la imagen de Ojos Remotos', async () => {
  for (const options of [{ paired: false }, { feed: false }]) {
    const { get, classes } = setup(options);
    await get('mupi-philips').click();
    assert.equal(get('mupi-directo').hidden, true);
    assert.equal(classes.has('mupi-fisico'), false);
    assert.match(get('mupi-status').textContent, /no está vinculada|No llega imagen/);
  }
});

test('mantiene ambas vistas si Ojos Remotos entrega imagen sin confirmación de emisión', async () => {
  const { get, classes, timers } = setup({ playing: false });
  const done = get('mupi-both').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(classes.has('mupi-comparacion'), true);
  assert.equal(get('mupi-directo').hidden, false);
  assert.match(get('mupi-status').textContent, /emisión sin confirmar/);
  get('mupi-virtual').click();
  timers.shift()();
  await done;
});
