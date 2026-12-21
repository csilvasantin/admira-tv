/* CallaoCityLights: nine VIRTUAL demo surfaces. Angular poses are tied to the
 * named Google panorama; no geographic guesses, audience figures or device writes.
 * Source/corner measurements: README.md. */
(function(root){
 'use strict';
 const entry={pano:'Xp-W2Sg8aqWnAyiw6uV6hA',position:{lat:40.4201459,lng:-3.706147},pov:{heading:120,pitch:12,zoom:.8}};
 const screens=[
 {id:'callao-eci',number:1,label:'El Corte Inglés',screen:'virtual-callao-eci',tag:'CallaoECI',width:1080,height:1920},
 {id:'callao-fnac',number:2,label:'Fnac · stretch',screen:'virtual-callao-fnac',tag:'FnacCallao',width:1080,height:1920},
 {id:'callao-cines',number:3,label:'Cines Callao · plaza',screen:'virtual-callao-cines',tag:'callaoCines',width:1696,height:1664},
 {id:'callao-granvia',number:4,label:'Cines Callao · Gran Vía',screen:'virtual-callao-granvia',tag:'callaoGranVia',width:2144,height:1664},
 {id:'callao-prensa',number:5,label:'Palacio · arriba · central',screen:'virtual-callao-prensa',tag:'palacioPrensaCallao04',groupTag:'palacioPrensaCallao',segment:4,primary:false,width:1920,height:360},
 {id:'callao-prensa-oeste',number:6,label:'Palacio · arriba · lateral izquierdo',screen:'virtual-callao-prensa-oeste',tag:'palacioPrensaCallao03',groupTag:'palacioPrensaCallao',segment:3,primary:false,width:640,height:360},
 {id:'callao-prensa-este',number:7,label:'Palacio · arriba · lateral derecho',screen:'virtual-callao-prensa-este',tag:'palacioPrensaCallao05',groupTag:'palacioPrensaCallao',segment:5,primary:false,width:640,height:360},
 {id:'callao-taquilla-oeste',number:8,label:'Palacio · abajo · izquierda · principal',screen:'virtual-callao-taquilla-oeste',tag:'palacioPrensaCallao01',groupTag:'palacioPrensaCallao',segment:1,primary:true,width:1080,height:1200},
 {id:'callao-taquilla-este',number:9,label:'Palacio · abajo · derecha',screen:'virtual-callao-taquilla-este',tag:'palacioPrensaCallao02',groupTag:'palacioPrensaCallao',segment:2,primary:false,width:1080,height:1200}
 ];
 function freeze(o){if(o&&typeof o==='object'){Object.values(o).forEach(freeze);Object.freeze(o)}return o}
 const poses={
 "callao-eci": {
  "pano": "Xp-W2Sg8aqWnAyiw6uV6hA",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    118.0315153,
    24.1873845
   ],
   "tr": [
    126.844814,
    23.1488333
   ],
   "br": [
    126.809236,
    7.5111154
   ],
   "bl": [
    118.2263102,
    8.0676875
   ]
  }
 },
 "callao-fnac": {
  "pano": "6WwMpgKoMc6l0kIKtGz76w",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    142.0901026,
    29.2137389
   ],
   "tr": [
    146.6523636,
    29.3038954
   ],
   "br": [
    146.7128453,
    1.0570301
   ],
   "bl": [
    141.5004747,
    0.9403869
   ]
  }
 },
 "callao-cines": {
  "pano": "nRbBW__sXBEelt45n_DouQ",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    339.2209422,
    29.2159201
   ],
   "tr": [
    347.7024136,
    23.5277271
   ],
   "br": [
    347.7157328,
    10.9107148
   ],
   "bl": [
    339.7153755,
    13.3802978
   ]
  }
 },
 "callao-granvia": {
  "pano": "Xp-W2Sg8aqWnAyiw6uV6hA",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    234.6902582,
    46.7636917
   ],
   "tr": [
    255.1073882,
    31.0853901
   ],
   "br": [
    254.1900359,
    10.3605653
   ],
   "bl": [
    234.303837,
    17.3999916
   ]
  }
 },
 "callao-prensa": {
  "pano": "Xp-W2Sg8aqWnAyiw6uV6hA",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    27.7923232,
    9.652291
   ],
   "tr": [
    46.5665097,
    7.8150151
   ],
   "br": [
    46.4503275,
    5.5356967
   ],
   "bl": [
    27.6860584,
    6.3754413
   ]
  }
 },
 "callao-prensa-oeste": {
  "pano": "Xp-W2Sg8aqWnAyiw6uV6hA",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    25.5292272,
    8.7629882
   ],
   "tr": [
    27.7261898,
    9.6533936
   ],
   "br": [
    27.6860584,
    6.3754413
   ],
   "bl": [
    25.5734039,
    5.8680814
   ]
  }
 },
 "callao-taquilla-oeste": {
  "pano": "Xp-W2Sg8aqWnAyiw6uV6hA",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    25.9005548,
    5.5372028
   ],
   "tr": [
    30.6085894,
    5.4878362
   ],
   "br": [
    30.6029059,
    1.6566842
   ],
   "bl": [
    25.865817,
    1.3458521
   ]
  }
 },
 "callao-taquilla-este": {
  "pano": "Xp-W2Sg8aqWnAyiw6uV6hA",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    39.623355,
    5.1025093
   ],
   "tr": [
    43.4425373,
    4.9838208
   ],
   "br": [
    43.3414476,
    1.4389542
   ],
   "bl": [
    39.4939458,
    1.5980713
   ]
  }
 },
 "callao-prensa-este": {
  "pano": "oJNVPM5LsMUEMDU2D7d27A",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    293.7988708,
    27.9677091
   ],
   "tr": [
    314.1672593,
    23.8092401
   ],
   "br": [
    314.2533403,
    14.3305033
   ],
   "bl": [
    294.0101159,
    17.1400494
   ]
  }
 }
};
 for(const screen of screens)Object.assign(screen,poses[screen.id]||{});
 const prensaScreens=screens.filter(s=>['callao-prensa','callao-prensa-oeste','callao-prensa-este','callao-taquilla-oeste','callao-taquilla-este'].includes(s.id)).sort((a,b)=>a.segment-b.segment);
 const api=freeze({entry,all:screens,get:id=>screens.find(s=>s.id===id)||null,
  at:pano=>screens.filter(s=>s.pano===pano&&s.corners),
  forDemo:id=>id==='palacioprensa4d'?prensa:id==='fnacpalacio4d'?fnacPrensa:api,
  mediaItems(data,tag){if(data?.ok!==true||data.fuente!=='hashtag')return [];
   const canonical=s=>String(s||'').replace(/^#/,'').toLowerCase();
   return (data.piezas||[]).filter(p=>canonical(p.procedencia?.tag)===canonical(tag)&&['video','image','imagen'].includes(p.tipo)&&/^https:\/\//.test(p.url||''))
    .map(p=>({id:String(p.id),title:String(p.titulo||p.id),type:p.tipo==='video'?'video':'image',url:p.url,seconds:Number(p.duracion)>0?Number(p.duracion):10}));
  }});
 function profile(id,title,items,summary,scope){return freeze({id,title,summary,scope,
  entry:{pano:entry.pano,position:entry.position,pov:{heading:36,pitch:6,zoom:1.2}},
  primary:prensaScreens[0],all:items,get:id=>items.find(s=>s.id===id)||null,
  at:pano=>items.filter(s=>s.pano===pano&&s.corners),mediaItems:api.mediaItems})}
 const prensa=profile('palacioprensa4d','PalacioPrensa4D',prensaScreens,'Madrid · 5 superficies del gemelo',
  'Son las cinco superficies de Palacio de la Prensa de esta demo, no un inventario comercial del operador.');
 const fnacPrensa=profile('fnacpalacio4d','Fnac&Palacio4d',[...prensaScreens,screens.find(s=>s.id==='callao-fnac')],
  'Madrid · Fnac y 5 pantallas de Palacio',
  'Esta demo reúne la pantalla stretch de Fnac y las cinco superficies de Palacio de la Prensa; los lienzos son del gemelo, no una ficha comercial del operador.');
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CallaoSurfaces=api;
})(typeof globalThis!=='undefined'?globalThis:this);
