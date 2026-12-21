/* CallaoCityLights: nine VIRTUAL demo surfaces. Angular poses are tied to the
 * named Google panorama; no geographic guesses, audience figures or device writes.
 * Source/corner measurements: README.md. */
(function(root){
 'use strict';
 const entry={pano:'Xp-W2Sg8aqWnAyiw6uV6hA',position:{lat:40.4201459,lng:-3.706147},pov:{heading:120,pitch:12,zoom:.8}};
 const screens=[
 {id:'callao-eci',number:1,label:'El Corte Inglés',screen:'virtual-callao-eci',tag:'CallaoECI',width:1080,height:1920},
 {id:'callao-fnac',number:2,label:'Fnac',screen:'virtual-callao-fnac',tag:'callaoFNAC',width:1080,height:1920},
 {id:'callao-cines',number:3,label:'Cines Callao · plaza',screen:'virtual-callao-cines',tag:'callaoCines',width:1696,height:1664},
 {id:'callao-granvia',number:4,label:'Cines Callao · Gran Vía',screen:'virtual-callao-granvia',tag:'callaoGranVia',width:2144,height:1664},
 {id:'callao-prensa',number:5,label:'Palacio de la Prensa · marquesina',screen:'virtual-callao-prensa',tag:'callaoPalacioPrensa',width:1920,height:360},
 {id:'callao-prensa-oeste',number:6,label:'Palacio de la Prensa · lateral oeste',screen:'virtual-callao-prensa-oeste',tag:'callaoPalacioPrensa',width:640,height:360},
 {id:'callao-prensa-este',number:7,label:'Palacio de la Prensa · lateral este',screen:'virtual-callao-prensa-este',tag:'callaoPalacioPrensa',width:640,height:360},
 {id:'callao-taquilla-oeste',number:8,label:'Palacio de la Prensa · taquilla oeste',screen:'virtual-callao-taquilla-oeste',tag:'callaoTaquillaOeste',width:1080,height:1200},
 {id:'callao-taquilla-este',number:9,label:'Palacio de la Prensa · taquilla este',screen:'virtual-callao-taquilla-este',tag:'callaoTaquillaEste',width:1080,height:1200}
 ];
 function freeze(o){if(o&&typeof o==='object'){Object.values(o).forEach(freeze);Object.freeze(o)}return o}
 const poses={
 "callao-eci": {
  "pano": "Xp-W2Sg8aqWnAyiw6uV6hA",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    119.0297322,
    22.8594641
   ],
   "tr": [
    124.045308,
    21.9192254
   ],
   "br": [
    123.8373415,
    9.705278
   ],
   "bl": [
    119.1034614,
    10.2463471
   ]
  }
 },
 "callao-fnac": {
  "pano": "6WwMpgKoMc6l0kIKtGz76w",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    151.5520348,
    25.7025007
   ],
   "tr": [
    154.9101046,
    25.5387198
   ],
   "br": [
    154.5977254,
    9.1437349
   ],
   "bl": [
    151.1902326,
    9.0297228
   ]
  }
 },
 "callao-cines": {
  "pano": "nRbBW__sXBEelt45n_DouQ",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    331.0651926,
    29.8913674
   ],
   "tr": [
    336.7106729,
    26.8437235
   ],
   "br": [
    337.5948502,
    18.9540516
   ],
   "bl": [
    332.1221085,
    20.5169208
   ]
  }
 },
 "callao-granvia": {
  "pano": "Xp-W2Sg8aqWnAyiw6uV6hA",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    230.012954,
    39.7541718
   ],
   "tr": [
    242.6896957,
    31.496058
   ],
   "br": [
    243.6642882,
    18.5835866
   ],
   "bl": [
    230.535911,
    22.864036
   ]
  }
 },
 "callao-prensa": {
  "pano": "Xp-W2Sg8aqWnAyiw6uV6hA",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    25.2575008,
    8.5064539
   ],
   "tr": [
    36.399811,
    7.645013
   ],
   "br": [
    36.3581738,
    6.2800715
   ],
   "bl": [
    25.2073787,
    6.6559143
   ]
  }
 },
 "callao-prensa-oeste": {
  "pano": "Xp-W2Sg8aqWnAyiw6uV6hA",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    23.9835877,
    7.9963885
   ],
   "tr": [
    25.2201375,
    8.5067633
   ],
   "br": [
    25.2073787,
    6.6559143
   ],
   "bl": [
    24.013932,
    6.3657237
   ]
  }
 },
 "callao-taquilla-oeste": {
  "pano": "Xp-W2Sg8aqWnAyiw6uV6hA",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    24.1993598,
    6.1797236
   ],
   "tr": [
    26.8739338,
    6.1620544
   ],
   "br": [
    26.8881911,
    3.9845805
   ],
   "bl": [
    24.1882608,
    3.8114338
   ]
  }
 },
 "callao-taquilla-este": {
  "pano": "Xp-W2Sg8aqWnAyiw6uV6hA",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    32.146438,
    5.9787384
   ],
   "tr": [
    34.4764742,
    5.9306415
   ],
   "br": [
    34.4565167,
    3.8330036
   ],
   "bl": [
    32.1024996,
    3.9372716
   ]
  }
 },
 "callao-prensa-este": {
  "pano": "oJNVPM5LsMUEMDU2D7d27A",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    298.8271167,
    22.5298961
   ],
   "tr": [
    310.0877522,
    20.0652791
   ],
   "br": [
    310.2413065,
    14.6663139
   ],
   "bl": [
    298.7970735,
    16.2828625
   ]
  }
 }
};
 for(const screen of screens)Object.assign(screen,poses[screen.id]||{});
 const api=freeze({entry,all:screens,get:id=>screens.find(s=>s.id===id)||null,
  at:pano=>screens.filter(s=>s.pano===pano&&s.corners),
  mediaItems(data,tag){if(data?.ok!==true||data.fuente!=='hashtag')return [];
   const canonical=s=>String(s||'').replace(/^#/,'').toLowerCase();
   return (data.piezas||[]).filter(p=>canonical(p.procedencia?.tag)===canonical(tag)&&['video','image','imagen'].includes(p.tipo)&&/^https:\/\//.test(p.url||''))
    .map(p=>({id:String(p.id),title:String(p.titulo||p.id),type:p.tipo==='video'?'video':'image',url:p.url,seconds:Number(p.duracion)>0?Number(p.duracion):10}));
  }});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CallaoSurfaces=api;
})(typeof globalThis!=='undefined'?globalThis:this);
