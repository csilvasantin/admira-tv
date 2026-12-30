import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('./canal.html',import.meta.url),'utf8');
const inicio=html.slice(html.indexOf('// Planeta (Carlos, 30-dic-2026)'),html.indexOf('let volume = '));
function cargar(screen,store=new Map(),search='',previo=false){
 const ctx={scr:{screen},qs:new URLSearchParams(search),VIRTUAL_PLAYER:false,window:{__ADTV_PREVIO:previo},
  LS:(k,d)=>store.has(k)?store.get(k):d,save:(k,v)=>store.set(k,v),document:{addEventListener(){}}};
 vm.createContext(ctx);
 vm.runInContext(inicio.slice(0,inicio.indexOf('let muted  = PLANETA_AUDIO'))+inicio.match(/let muted\s*=.*?;/)[0],ctx);
 return ctx;
}
test('Planeta: cada pantalla arranca silenciada aunque el ajuste antiguo tuviera sonido',()=>{
 const s=new Map([['adtv_muted','0']]);
 assert.equal(vm.runInContext('muted',cargar('admiranext01-a',s,'?muted=0')),true);
});
test('Planeta: solo la pantalla activada conserva el sonido tras recargar; las demás siguen silenciadas',()=>{
 const s=new Map();
 const a=cargar('admiranext01-a',s);
 vm.runInContext('planetaAudioElegir(true);muted=false',a);
 assert.equal(vm.runInContext('muted',cargar('admiranext01-a',s)),false);
 assert.equal(vm.runInContext('muted',cargar('admiranext01-b',s)),true);
 vm.runInContext('planetaAudioElegir(false)',a);
 assert.equal(vm.runInContext('muted',cargar('admiranext01-a',s)),true);
});
test('otras pantallas conservan el comportamiento anterior',()=>{
 const s=new Map([['adtv_muted','0']]);
 assert.equal(vm.runInContext('muted',cargar('otra-pantalla',s)),false);
 assert.match(html,/async function play\(i, forced\)\{\n  planetaAudioAplicar\(\);/);
});
