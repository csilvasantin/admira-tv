import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installPredatorView } from './predator-view.mjs';

test('el modo solo dibuja siluetas sinteticas y oculta el video hasta desactivarse', () => {
  const calls = [];
  globalThis.Path2D = class { constructor(path) { assert.match(path, /^M .+ Z$/); } };
  const ctx = new Proxy({}, {
    get: (_, method) => (...args) => {
      assert.ok(!['drawImage','getImageData','putImageData'].includes(method));
      calls.push([method,...args]);
    },
  });
  const canvas = {hidden:true,getContext:()=>ctx};
  const button = {
    addEventListener(_, handler) { this.click=handler; },
    setAttribute(name,value) { assert.equal(name,'aria-pressed');this.pressed=value; },
  };
  const stage = {classList:{toggle(name,value) { assert.equal(name,'predator-active');this.active=value; }}};
  const view = installPredatorView({button,canvas,stage,onToggle(){}});
  try {
    button.click();
    assert.equal(button.pressed,'true');
    assert.equal(stage.classList.active,true);
    assert.equal(canvas.hidden,false);
    view.update([{class:'person',bbox:[10,20,30,40]},{class:'car',bbox:[0,0,50,50]}],100,100,[0,0,1,1],500);
    assert.equal(calls.filter(([op])=>op==='clip').length,1);
    assert.ok(calls.filter(([op])=>op==='stroke').length>=3);
    button.click();
    assert.equal(button.pressed,'false');
    assert.equal(stage.classList.active,false);
    assert.equal(canvas.hidden,true);
    const previous=calls.length;
    view.update([],100,100,[0,0,1,1],600);
    assert.equal(calls.length,previous);
  } finally { view.reset();delete globalThis.Path2D; }
});

test('la barra y el analizador conectan el modo a la vista y bloquean las rutas de imagen',()=>{
  const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
  assert.match(read('./index.html'),/id="mupi-both"[^\n]+\s+<button id="predator-toggle"[^\n]+Modo Depredador/);
  assert.match(read('./xtore.css'),/\.predator-active #scene\{visibility:hidden\}/);
  const app=read('./xtore.mjs');
  assert.match(app,/history\.discardImages\(\)/);
  assert.match(app,/images&&!predator\.enabled\?queued:\[\]/);
  assert.match(app,/queueHistory\(events,'detector',!capturedPrivately\)/);
  assert.match(app,/else if\(!capturedPrivately\)\{\s+if\(events.length\)showCapture/);
  assert.match(app,/xpace\.cameraOff\(\)/);
});
