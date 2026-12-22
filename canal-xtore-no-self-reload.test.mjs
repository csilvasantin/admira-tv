import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('./canal.html', import.meta.url), 'utf8');

function extractFn(name) {
  const start = html.indexOf(`function ${name}(`);
  const asyncStart = html.indexOf(`async function ${name}(`);
  const pos = (asyncStart >= 0 && (start < 0 || asyncStart < start)) ? asyncStart : start;
  assert.ok(pos >= 0, `Missing function ${name}`);
  let depth = 0, i = html.indexOf('{', pos), quote = '', escaped = false;
  for (; i < html.length; i++) {
    const c = html[i];
    if (quote) { if (escaped) escaped = false; else if (c === '\\') escaped = true; else if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return html.slice(pos, i + 1); }
  }
  throw new Error(`Unclosed function ${name}`);
}

test('Mupi virtual embebido en Xtore (XTORE_PARENT) nunca sondea /version.json ni hace location.reload()', async () => {
  let fetches = 0, reloads = 0;
  const ctx = {
    __adtvClean: true,
    XTORE_PARENT: 'https://admira.tv',
    philips07Paired: () => false,
    _releaseRef: 'v.old',
    _pendingReload: 0,
    _forcedTagPlayback: null,
    _asapItemId: null,
    _dl: new Map(),
    flashCli() {},
    fetch: async () => { fetches++; return { ok: true, json: async () => ({ version: 'v.new', gitFull: 'abc', deployedAt: '2026-12-22T17:00:00Z', signature: 'Jony' }) }; },
    location: { reload() { reloads++; } },
    Date,
  };
  vm.createContext(ctx);
  vm.runInContext(extractFn('releaseIdentity'), ctx);
  vm.runInContext(extractFn('kioskVersionCheck'), ctx);
  vm.runInContext(extractFn('kioskReloadIfDue'), ctx);

  await ctx.kioskVersionCheck();
  assert.equal(fetches, 0, 'XTORE_PARENT no debe consultar /version.json para autorecargarse');
  assert.equal(ctx._pendingReload, 0);

  ctx._pendingReload = Date.now();
  assert.equal(ctx.kioskReloadIfDue(), false, 'kioskReloadIfDue debe devolver false en XTORE_PARENT');
  assert.equal(reloads, 0, 'kioskReloadIfDue nunca debe llamar a location.reload() en XTORE_PARENT');
});

test('guardRecover en XTORE_PARENT recupera con play(0) y nunca llama a location.reload()', () => {
  let reloads = 0, played = [];
  const ctx = {
    XTORE_PARENT: 'https://admira.tv',
    window: {},
    _nowItem: null,
    _postNow() {},
    playlist: [{ id: 'clip-1' }],
    next() { throw new Error('boom'); },
    play(i) { played.push(i); },
    location: { reload() { reloads++; } },
    console: { warn() {} },
    Date,
  };
  vm.createContext(ctx);
  vm.runInContext(extractFn('guardState'), ctx);
  vm.runInContext(extractFn('guardPlayStarted'), ctx);
  vm.runInContext(extractFn('guardRecover'), ctx);

  ctx.guardRecover('audio atascado 13s');
  assert.equal(reloads, 0, 'guardRecover no debe llamar a location.reload() dentro del iframe Xtore');
  assert.deepEqual(played, [0], 'guardRecover debe intentar play(0) como recuperación segura');
});

test('un player kiosko standalone (__adtvClean sin XTORE_PARENT) sigue autorecargándose al cambiar /version.json', async () => {
  let fetches = 0, reloads = 0;
  const ctx = {
    __adtvClean: true,
    XTORE_PARENT: '',
    philips07Paired: () => false,
    _releaseRef: 'v.old',
    _pendingReload: 0,
    _forcedTagPlayback: null,
    _asapItemId: null,
    _dl: new Map(),
    flashCli() {},
    fetch: async () => { fetches++; return { ok: true, json: async () => ({ version: 'v.new', gitFull: 'def', deployedAt: '2026-12-22T17:10:00Z', signature: 'Jony' }) }; },
    location: { reload() { reloads++; } },
    Date,
  };
  vm.createContext(ctx);
  vm.runInContext(extractFn('releaseIdentity'), ctx);
  vm.runInContext(extractFn('kioskVersionCheck'), ctx);
  vm.runInContext(extractFn('kioskReloadIfDue'), ctx);

  await ctx.kioskVersionCheck();
  assert.equal(fetches, 1);
  assert.ok(ctx._pendingReload > 0);
  assert.equal(ctx.kioskReloadIfDue(), true);
  assert.equal(reloads, 1);
});
