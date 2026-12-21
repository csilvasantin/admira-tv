const {test}=require('node:test'),assert=require('node:assert/strict');
const surfaces=require('../surfaces.js'),optics=require('../../demo/js/dooh-surfaces.js'),measurements=require('../measurements.json'),{quadWarp,surfaceStrips,hasRenderedPanorama}=require('../mapping.js');
test('Las nueve caras de la demo tienen una calibración ligada a un panorama y una fuente virtual',()=>{
 assert.equal(surfaces.all.length,9);assert.equal(new Set(surfaces.all.map(s=>s.id)).size,9);
 assert.deepEqual(surfaces.all.map(s=>s.number),[1,2,3,4,5,6,7,8,9]);
 for(const s of surfaces.all){assert.match(s.screen,/^virtual-callao-/);assert.ok(s.tag);assert.ok(s.pano);assert.equal(Object.keys(s.corners).length,4);assert.ok(measurements[s.id]);assert.ok(surfaces.at(s.pano).includes(s));assert.ok(!surfaces.at('another-panorama').includes(s));}
 assert.ok(Object.isFrozen(surfaces.all));
});
test('PalacioPrensa4D tiene cinco superficies y no permite elegir ni cargar ECI, Fnac o Cines',()=>{
 const p=surfaces.forDemo('palacioprensa4d');
 assert.equal(p.title,'PalacioPrensa4D');assert.equal(p.all.length,5);
 assert.deepEqual(p.all.map(s=>s.id),['callao-taquilla-oeste','callao-taquilla-este','callao-prensa-oeste','callao-prensa','callao-prensa-este']);
 assert.deepEqual(p.all.map(s=>s.tag),[1,2,3,4,5].map(n=>'palacioPrensaCallao0'+n));
 assert.deepEqual(p.all.map(s=>s.segment),[1,2,3,4,5]);
 assert.equal(p.primary,p.all[0]);assert.equal(p.primary.id,'callao-taquilla-oeste');
 assert.equal(p.all.filter(s=>s.primary).length,1);assert.ok(p.all.every(s=>s.groupTag==='palacioPrensaCallao'));
 assert.equal(surfaces.get('callao-fnac').tag,'FnacCallao');
 assert.equal(surfaces.get('callao-eci').tag,'CallaoECI');
 for(const s of p.all){assert.equal(p.get(s.id),surfaces.get(s.id));assert.ok(p.at(s.pano).includes(s));}
 for(const id of ['callao-eci','callao-fnac','callao-cines','callao-granvia'])assert.equal(p.get(id),null);
 assert.ok(p.at(p.entry.pano).every(s=>p.all.includes(s)));
 assert.ok(Object.isFrozen(p.all));assert.ok(Object.isFrozen(p.entry.pov));
 assert.equal(surfaces.forDemo(null),surfaces);assert.equal(surfaces.forDemo('otra-demo'),surfaces);
 assert.equal(surfaces.all.length,9);
});
test('Las cuatro esquinas reproducen la medición fotográfica con error inferior a un píxel',()=>{
 for(const s of surfaces.all){const m=measurements[s.id],z=m.zoom??1-Math.log2(Math.tan(m.fov*Math.PI/360));
  ['tl','tr','br','bl'].forEach((key,i)=>{const p=optics.project(...s.corners[key],m,z,m.width,m.height);assert.ok(Math.hypot(p[0]-m.points[i][0],p[1]-m.points[i][1])<1,s.id+' '+key)});
  const fit=optics.fit(s,1280,720,{top:220,bottom:95,side:80});assert.ok(Number.isFinite(fit.heading));assert.ok(fit.zoom<=s.maxZoom);
 }
});
test('La proyección sigue el soporte al girar y escalar sin reutilizar coordenadas de pantalla',()=>{
 const s=surfaces.get('callao-granvia'),pov={heading:225,pitch:30},zoom=1.5;
 const a=Object.values(s.corners).map(p=>optics.project(...p,pov,zoom,1280,720));
 const b=Object.values(s.corners).map(p=>optics.project(...p,{heading:230,pitch:30},zoom,1280,720));
 assert.ok(a.every((p,i)=>p[0]>b[i][0]));assert.ok(!quadWarp(s.width,s.height,a).includes('NaN'));
 assert.equal(optics.project(...s.corners.tl,{heading:45,pitch:0},zoom,1280,720),null);
});
test('Una emisión vacía o con otro hashtag nunca toma contenido de Barcelona ni del Stock general',()=>{
 const item={id:'a',titulo:'Pieza Callao',tipo:'video',url:'https://stock.admira.store/a.mp4',procedencia:{tag:'callaofnac'}};
 assert.equal(surfaces.mediaItems({ok:true,fuente:'hashtag',piezas:[item]},'#CallaoFNAC').length,1);
 for(const data of [{ok:false},{ok:true,fuente:'stock',piezas:[item]},{ok:true,fuente:'hashtag',piezas:[{...item,procedencia:{tag:'bcn-kiosk'}}]},{ok:true,fuente:'hashtag',piezas:[{...item,url:'javascript:alert(1)'}]}])assert.deepEqual(surfaces.mediaItems(data,'callaoFNAC'),[]);
});
test('Fnac sigue el borde fotográfico al girar ocho grados en el renderer publicado',()=>{
 const s=surfaces.get('callao-fnac'),expected=[[616,226],[653,225],[656,490],[605,491]];
 ['tl','tr','br','bl'].forEach((key,i)=>{const actual=optics.project(...s.corners[key],{heading:145,pitch:15},.7,1280,720);assert.ok(Math.hypot(actual[0]-expected[i][0],actual[1]-expected[i][1])<5,key)});
});

test('Fnac&Palacio4d reúne sólo seis fuentes y conserva Palacio 01 como principal',()=>{
 const p=surfaces.forDemo('fnacpalacio4d'),palace=surfaces.forDemo('palacioprensa4d');
 assert.equal(p.title,'Fnac&Palacio4d');assert.equal(p.id,'fnacpalacio4d');
 assert.deepEqual(p.all.map(s=>s.id),[...palace.all.map(s=>s.id),'callao-fnac']);
 assert.equal(p.primary,palace.primary);assert.equal(p.primary.segment,1);
 assert.equal(p.get('callao-fnac').tag,'FnacCallao');assert.equal(p.get('callao-fnac').groupTag,undefined);
 for(const id of ['callao-eci','callao-cines','callao-granvia'])assert.equal(p.get(id),null);
 for(const s of p.all){assert.equal(p.get(s.id),surfaces.get(s.id));assert.ok(p.at(s.pano).includes(s));}
 assert.ok(p.at(surfaces.get('callao-cines').pano).length===0);assert.ok(Object.isFrozen(p.all));
 assert.equal(palace.all.length,5);assert.equal(surfaces.all.length,9);
});

test('01 y Fnac ajustan el borde fotografiado en encuadres independientes, con menos de cuatro píxeles',()=>{
 for(const id of ['callao-taquilla-oeste','callao-fnac']){
  const s=surfaces.get(id),views=measurements[id].verificationViews;
  assert.ok(views?.length,id+' tiene una segunda lectura fotográfica');
  for(const v of views){
   assert.equal(s.pano,v.pano);
   ['tl','tr','br','bl'].forEach((key,i)=>{
    const p=optics.project(...s.corners[key],v,v.zoom,v.width,v.height);
    assert.ok(Math.hypot(p[0]-v.points[i][0],p[1]-v.points[i][1])<4,id+' '+key+' en vista independiente');
   });
  }
 }
});

test('Fnac cubre los laterales intermedios medidos en otro encuadre, no sólo las cuatro esquinas',()=>{
 const s=surfaces.get('callao-fnac'),views=measurements[s.id].meshVerificationViews;
 assert.equal(s.mesh.length,4);assert.ok(views.length);
 for(const view of views)for(const row of view.rows){
  const measured=s.mesh.find(r=>r.v===row.v);assert.ok(measured);
  for(const side of ['left','right']){
   const p=optics.project(...measured[side],view,view.zoom,view.width,view.height);
   assert.ok(Math.hypot(p[0]-row[side][0],p[1]-row[side][1])<3,side+' en '+row.v);
  }
 }
});

test('Los tramos de Fnac recortan una sola imagen completa, sin saltar ni repetir píxeles de origen',()=>{
 const s=surfaces.get('callao-fnac'),tiles=surfaceStrips(s);assert.equal(tiles.length,3);
 assert.equal(tiles[0].y,0);assert.equal(tiles.at(-1).y+tiles.at(-1).height,s.height);
 assert.equal(tiles.reduce((n,t)=>n+t.height,0),s.height);
 for(let i=0;i<tiles.length;i++){
  assert.ok(tiles[i].height>0);
  if(i){assert.equal(tiles[i-1].y+tiles[i-1].height,tiles[i].y);assert.deepEqual(tiles[i-1].corners[3],tiles[i].corners[0]);assert.deepEqual(tiles[i-1].corners[2],tiles[i].corners[1]);}
 }
 for(const other of surfaces.all.filter(s=>s.id!=='callao-fnac')){
  assert.deepEqual(surfaceStrips(other),[{y:0,height:other.height,corners:['tl','tr','br','bl'].map(k=>other.corners[k])}]);
 }
});

test('La emisión espera a que el panorama solicitado y la fotografía del SDK coincidan',()=>{
 const pano='fnac',sdk={getStatus:()=> 'OK',getLocation:()=>({pano:'palacio'})};
 assert.equal(hasRenderedPanorama(sdk,pano),false);
 sdk.getLocation=()=>null;assert.equal(hasRenderedPanorama(sdk,pano),false);
 sdk.getLocation=()=>({pano});assert.equal(hasRenderedPanorama(sdk,pano),true);
 sdk.getStatus=()=> 'ZERO_RESULTS';assert.equal(hasRenderedPanorama(sdk,pano),false);
});
