import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('./canal.html', import.meta.url), 'utf8');

function extractFn(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `Missing function ${name}`);
  let depth = 0, i = html.indexOf('{', start);
  for (; i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}') { depth--; if (depth === 0) return html.slice(start, i + 1); }
  }
  throw new Error(`Unclosed function ${name}`);
}

function runDefaultMuteCheck({ search = '', screen = '', pairedSource = null, storedMuted = '0', xtoreParent = '' }) {
  const qs = new URLSearchParams(search);
  const ctx = {
    qs,
    XTORE_PARENT: xtoreParent,
    scr: { screen },
    window: { AdmiraPlayerPairing: pairedSource ? { source: pairedSource } : undefined },
    muted: qs.has('muted') ? qs.get('muted') !== '0' : storedMuted === '1',
    applied: 0,
    applyAudio() { ctx.applied++; },
  };
  vm.createContext(ctx);
  vm.runInContext(extractFn('usesRemoteAudienceSource'), ctx);
  vm.runInContext(extractFn('xtoreMusicEnabled'), ctx);
  vm.runInContext(extractFn('xtoreDefaultMuted'), ctx);
  vm.runInContext(`
    if(xtoreDefaultMuted() && qs.get('muted')!=='0'){
      muted=true;
      applyAudio();
    }
  `, ctx);
  return ctx;
}

test('real player paired with Sneaker Store (e.g. Philips07 p7-mupi) starts muted even with adtv_muted=0 in localStorage', () => {
  const ctx = runDefaultMuteCheck({
    search: '?screen=p7-mupi&clean=1',
    screen: 'p7-mupi',
    pairedSource: { screen: 'xtore-virtual-zapatillas', mode: 'conditional', name: 'Xtore · zapatillas — Player virtual' },
    storedMuted: '0',
  });
  assert.equal(ctx.muted, true);
  assert.equal(ctx.applied, 1);
});

test('virtual player (xtore-virtual-zapatillas) starts muted by default and respects explicit muted=0 when manually unmuted', () => {
  const mutedByDefault = runDefaultMuteCheck({
    search: '?screen=xtore-virtual-zapatillas&xtoreParent=1&xtoreMusic=1&muted=1',
    screen: 'xtore-virtual-zapatillas',
    xtoreParent: 'https://admira.tv',
    storedMuted: '0',
  });
  assert.equal(mutedByDefault.muted, true);

  const manualUnmute = runDefaultMuteCheck({
    search: '?screen=xtore-virtual-zapatillas&xtoreParent=1&xtoreMusic=1&muted=0',
    screen: 'xtore-virtual-zapatillas',
    xtoreParent: 'https://admira.tv',
    storedMuted: '1',
  });
  assert.equal(manualUnmute.muted, false);
});

test('non-Sneaker regular screen preserves its stored adtv_muted preference', () => {
  const ctx = runDefaultMuteCheck({
    search: '?screen=otra-pantalla',
    screen: 'otra-pantalla',
    pairedSource: null,
    storedMuted: '0',
  });
  assert.equal(ctx.muted, false);
  assert.equal(ctx.applied, 0);
});

test('canal.html applies muted/volume on video and audio creation before play', () => {
  assert.match(html, /v\.muted=muted;\s*v\.volume=volume;\s*if\(v\.src!==VSRC\)v\.src=VSRC;/);
  assert.match(html, /a\._admiraFullMusic=!!it\._fullMusic;\s*a\.muted=muted;\s*a\.volume=volume;\s*a\.src=SRC;/);
});
