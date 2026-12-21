const {test}=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../feed-router.js'),surfaces=require('../surfaces.js').forDemo('palacioprensa4d');
const piece=id=>({id,url:'https://example.com/'+id+'.mp4',type:'video'});
function fixture(){
 const stock=new Map(),reads=[],players=[];let changes=0;
 const router=create({read:async(s,tag)=>{reads.push([s.id,tag]);const v=stock.get(tag);if(v instanceof Error)throw v;return v||[]},
  createPlayer(items,onState){const p={items,disposed:0,dispose(){this.disposed++}};players.push(p);onState();return p},onChange(){changes++}});
 return {stock,reads,players,router,changes:()=>changes};
}
test('01 tiene contenido propio y 02 sólo recibe el común; no filtra 01 hacia otras superficies',async()=>{
 const f=fixture(),[one,two]=surfaces.all;
 f.stock.set(one.tag,[piece('solo-01')]);f.stock.set(one.groupTag,[piece('comun')]);
 await Promise.all([f.router.load(one),f.router.load(two)]);
 assert.deepEqual(f.router.get(one).items.map(p=>p.id),['solo-01']);
 assert.deepEqual(f.router.get(two).items.map(p=>p.id),['comun']);
 assert.equal(f.router.get(one).fallback,false);assert.equal(f.router.get(two).fallback,true);
 assert.notEqual(f.router.get(one).player,f.router.get(two).player);f.router.dispose();
});
test('las cinco pantallas vacías comparten una sola lectura y un player del contenido común',async()=>{
 const f=fixture();f.stock.set('palacioPrensaCallao',[piece('comun')]);
 await Promise.all(surfaces.all.map(s=>f.router.load(s)));
 assert.equal(f.reads.filter(r=>r[1]==='palacioPrensaCallao').length,1);assert.equal(f.players.length,1);
 assert.equal(new Set(surfaces.all.map(s=>f.router.get(s).player)).size,1);
 await Promise.all(surfaces.all.map(s=>f.router.load(s)));assert.equal(f.reads.length,6);
 f.reads.length=0;await f.router.refresh();assert.equal(f.reads.length,6);assert.equal(f.players.length,1);
 f.router.dispose();assert.equal(f.players[0].disposed,1);
});
test('un fallo del destino específico se muestra como error sin usar el común',async()=>{
 const f=fixture(),one=surfaces.primary;f.stock.set(one.tag,Error('red'));f.stock.set(one.groupTag,[piece('comun')]);
 await f.router.load(one);assert.equal(f.router.get(one).status,'error');assert.equal(f.players.length,0);assert.equal(f.reads.length,1);
 await f.router.load(one);assert.equal(f.reads.length,1,'no repite por cada frame');
 f.stock.set(one.tag,[]);await f.router.load(one,true);assert.equal(f.router.get(one).fallback,true);assert.equal(f.router.get(one).status,'ready');f.router.dispose();
});
test('un destino vacío sin grupo no toma Stock general; el fallo del común sigue siendo error',async()=>{
 const f=fixture(),plain={id:'fnac',tag:'FnacCallao'};
 await f.router.load(plain);assert.equal(f.router.get(plain).status,'ready');assert.equal(f.router.get(plain).player,null);assert.equal(f.reads.length,1);
 f.stock.set('palacioPrensaCallao',Error('red'));await f.router.load(surfaces.primary);
 assert.equal(f.router.get(surfaces.primary).status,'error');f.router.dispose();
});
test('el refresco activa y retira contenido específico sin reiniciar otras pantallas',async()=>{
 const f=fixture(),[one,two]=surfaces.all;f.stock.set(one.groupTag,[piece('comun')]);
 await Promise.all([f.router.load(one),f.router.load(two)]);const common=f.router.get(two).player;
 f.stock.set(one.tag,[piece('nuevo-01')]);await f.router.refresh();
 const own=f.router.get(one).player;assert.notEqual(own,common);assert.equal(f.router.get(two).player,common);assert.equal(common.disposed,0);
 f.stock.set(one.tag,[]);await f.router.refresh();assert.equal(f.router.get(one).player,common);assert.equal(own.disposed,1);
 f.stock.set(one.groupTag,[piece('otro-comun')]);await f.router.refresh();
 assert.equal(common.disposed,1);assert.equal(f.router.get(one).player,f.router.get(two).player);assert.equal(f.router.get(two).items[0].id,'otro-comun');f.router.dispose();
});
test('un ciclo de refresco deduplica el común aunque las lecturas específicas lleguen separadas',async()=>{
 let delayed=false,commonReads=0;const gates=new Map(),tick=()=>new Promise(resolve=>setImmediate(resolve));
 const r=create({read:(s,tag)=>{if(tag===s.groupTag){commonReads++;return []}if(!delayed)return [];return new Promise(resolve=>gates.set(tag,resolve))},createPlayer(){throw Error('empty')}});
 await Promise.all(surfaces.all.map(s=>r.load(s)));commonReads=0;delayed=true;
 const pending=r.refresh();await tick();
 for(const s of surfaces.all){gates.get(s.tag)([]);await tick()}
 await pending;assert.equal(commonReads,1);r.dispose();
});
test('salir aborta peticiones y descarta resultados y callbacks tardíos',async()=>{
 let finish,signal,changes=0,players=0;
 const r=create({read:(s,t,sig)=>{signal=sig;return new Promise(resolve=>finish=resolve)},createPlayer(){players++},onChange(){changes++}});
 const p=r.load(surfaces.primary);await Promise.resolve();r.dispose();assert.equal(signal.aborted,true);
 finish([piece('tardia')]);await p;assert.equal(changes,0);assert.equal(players,0);await r.refresh();assert.equal(changes,0);
});
