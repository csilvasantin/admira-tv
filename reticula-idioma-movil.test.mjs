// Encargo #8073 (Carlos, 2-dic-2026), puntos 3, 4 y 5: retícula canónica, idioma único y móvil/Fold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lee = (p) => readFileSync(new URL('./' + p, import.meta.url), 'utf8');
const frame = lee('admira-frame.js'), frameCss = lee('admira-frame.css'), nav = lee('admira-nav.js');
const rc = lee('remotecontrol/index.html'), home = lee('index.html'), emision = lee('emision/index.html');
const SOLUCIONES = 'iotmanager olfactorymarketing pushnotifications queuemanager radioanalytics roombooking videoanalytics virtualassistant digitalsignage'.split(' ');

test('3 · armazón af: ☰ Opciones · ▤ Avanzado · ⌘ Experto con rótulo, y la marca ADmiraNeXT arriba', () => {
  for (const [k, g] of [['left', '☰'], ['right', '▤'], ['bottom', '⌘']]) assert.match(frame, new RegExp(`key: "${k}", glyph: "${g}"`));
  assert.match(frame, /<span class="af-gl" aria-hidden="true">' \+ side\.glyph \+ '<\/span><span class="af-lbl">'/);
  assert.match(nav, /<span class="yk-wm-admira">ADmira<\/span><span class="yk-wm-n">N<\/span><span class="yk-wm-e">e<\/span><span class="yk-wm-x">X<\/span><span class="yk-wm-t">T<\/span><\/a> · <b>'\+brandTag/);
});

test('3 · /remotecontrol: misma cabecera, marca a la portada, paneles cerrados al entrar y Experto redimensionable', () => {
  for (const [id, g, t] of [['ic-opciones', '☰', 'Opciones'], ['ic-avanzado', '▤', 'Avanzado'], ['ic-experto', '⌘', 'Experto']]) {
    assert.match(rc, new RegExp(`id="${id}"[\\s\\S]{0,200}?<span class="gl" aria-hidden="true">${g}</span><span class="lbl">${t}</span>`));
  }
  assert.match(rc, /<a class="wm" href="\/" aria-label="ADmiraNeXT · Inicio de admira.tv">/);
  assert.doesNotMatch(rc, /restorePanels|savePanels/);
  assert.match(rc, /id="rcGrip"/);
  assert.match(rc, /localStorage\.setItem\(K,String\(Math\.round\(pan\.getBoundingClientRect\(\)\.height\)\)\)/);
});

test('4 · idioma único: inglés por defecto, un botón con el contrario y nv-lang', () => {
  for (const f of SOLUCIONES) {
    const s = lee(f + '/index.html');
    assert.match(s, /var LS='nv-lang';/, f);
    assert.match(s, /var lang='en'; try\{ var s=localStorage\.getItem\(LS\)\|\|localStorage\.getItem\('admtv-lang'\);/, f);
    assert.match(s, /\.lang button\.on\{display:none\}/, f);
  }
  assert.match(emision, /localStorage\.getItem\('nv-lang'\)\|\|localStorage\.getItem\('emision-lang'\)/);
  assert.match(emision, /return 'en'\}\)\(\);/);
  assert.match(emision, /\$\('langEs'\)\.hidden=L==='es';\$\('langEn'\)\.hidden=L==='en';/);
  assert.match(emision, /localStorage\.setItem\('nv-lang',l\)/);
  assert.match(frame, /var EN = \{ left: "Options", right: "Advanced", bottom: "Expert" \};/);
});

test('5 · móvil y Fold: safe-area, paneles que no tapan todo y rótulos visibles a 1100 px', () => {
  assert.match(nav, /--admtb:calc\(52px \+ env\(safe-area-inset-top,0px\)\)/);
  assert.match(nav, /padding:env\(safe-area-inset-top,0px\) max\(12px,env\(safe-area-inset-right,0px\)\)/);
  for (const p of ['cms.html', 'emision/index.html', 'remotecontrol/index.html']) assert.match(lee(p), /viewport-fit=cover/, p);
  assert.match(frameCss, /\.af-left, \.af-right\{ width:min\(86vw,360px\)/);
  assert.match(frameCss, /\.af-bottom\{ padding-bottom:env\(safe-area-inset-bottom,0px\) \}/);
  // Los rótulos sólo se pliegan en móvil (≤720 px), no a 1100.
  assert.match(frameCss, /@media \(max-width:720px\)\{ \.af-ico\{ padding:0; width:34px \} \.af-ico \.af-lbl\{ display:none \} \}/);
  assert.match(home, /@media\(max-width:720px\)\{html\.yk-head-mode header\.yk-head \.yk-ico \.yk-ico-lbl\{display:none\}\}/);
  assert.doesNotMatch(home, /@media\(max-width:1100px\)\{html\.yk-head-mode header\.yk-head \.yk-ico \.yk-ico-lbl\{display:none\}\}/);
  assert.match(rc, /@media\(max-width:720px\)\{ \.iconbtn\{width:38px;min-width:38px;padding:0\} \.iconbtn \.lbl\{display:none\} \}/);
  assert.match(rc, /\.stage\{position:fixed;inset:calc\(58px \+ env\(safe-area-inset-top,0px\)\) 0 0 0;/);
});
