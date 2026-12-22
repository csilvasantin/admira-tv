import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('./canal.html',import.meta.url),'utf8');
test('icono mute/unmute: abajo a la izquierda, accesible y sin tapar la cartela',()=>{
  const css=html.match(/#xtoreMuteBtn\{[^}]*\}/)[0];
  assert.match(css,/left:14px/);assert.match(css,/bottom:14px/);assert.doesNotMatch(css,/right:/);
  assert.match(html,/'Activar sonido':'Silenciar'/);assert.match(html,/aria-pressed/);
  assert.match(html,/b\.setAttribute\('data-adm-ok','1'\)/);
});
test('se instala solo en players de la Sneaker Store y se repinta en cada applyAudio',()=>{
  assert.match(html,/if\(xtoreDefaultMuted\(\)\) xtoreMuteIconInstall\(\);/);
  const apply=html.slice(html.indexOf('function applyAudio(){'),html.indexOf('function normVolume('));
  assert.match(apply,/xtoreMuteIconPaint\(\)/);
});
