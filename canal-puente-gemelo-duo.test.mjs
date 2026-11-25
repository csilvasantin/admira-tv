import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const canal = readFileSync(new URL('./canal.html', import.meta.url), 'utf8');

test('puente del gemelo del iPhone Duo: state, seek, togglepause y (telemetría, 25-nov-2026) goto / pause / resume', () => {
  assert.match(canal, /origin === 'https:\/\/www\.ainimation\.studio'/);
  assert.match(canal, /if\(cmd==='state'\)\{ extra=\{ state:bridgeStateSnapshot\(\) \}/);
  assert.match(canal, /cmd==='togglepause'\|\|cmd==='pausa'/);
  assert.match(canal, /else if\(cmd==='goto'\)\{/);
  assert.match(canal, /else if\(cmd==='pause'\|\|cmd==='resume'\)\{ setPaused\(cmd==='pause',\{transient:true\}\)/);
});
