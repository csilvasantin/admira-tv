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
      141.80479618975062,
      29.089490519369953
    ],
    "tr": [
      146.38588950683993,
      29.355295347106416
    ],
    "br": [
      146.771430959202,
      1.0022749993875242
    ],
    "bl": [
      141.42850468667245,
      1.0418258081379375
    ]
  },
  "mesh": [
    {
      "v": 0,
      "left": [
        141.80479618975062,
        29.089490519369953
      ],
      "right": [
        146.38588950683993,
        29.355295347106416
      ]
    },
    {
      "v": 0.422845,
      "left": [
        141.41628512420323,
        19.206529700338503
      ],
      "right": [
        146.78653785089125,
        19.41248458456881
      ]
    },
    {
      "v": 0.723234,
      "left": [
        141.4615140265663,
        10.432635983806357
      ],
      "right": [
        146.78611235904293,
        10.523242750548537
      ]
    },
    {
      "v": 1,
      "left": [
        141.42850468667245,
        1.0418258081379375
      ],
      "right": [
        146.771430959202,
        1.0022749993875242
      ]
    }
  ]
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
    27.7325499,
    9.5844524
   ],
   "tr": [
    46.5111657,
    7.9109308
   ],
   "br": [
    46.4536789,
    5.5436681
   ],
   "bl": [
    27.8053097,
    6.5802006
   ]
  }
 },
 "callao-prensa-oeste": {
  "pano": "Xp-W2Sg8aqWnAyiw6uV6hA",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    25.4846073,
    8.8217949
   ],
   "tr": [
    27.5704579,
    9.600862
   ],
   "br": [
    27.549599,
    6.5921479
   ],
   "bl": [
    25.4793614,
    6.0514081
   ]
  }
 },
 "callao-taquilla-oeste": {
  "pano": "Xp-W2Sg8aqWnAyiw6uV6hA",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    25.8406051,
    5.9397905
   ],
   "tr": [
    30.9583477,
    5.7294213
   ],
   "br": [
    30.9311231,
    1.6433658
   ],
   "bl": [
    25.8427914,
    1.6826466
   ]
  }
 },
 "callao-taquilla-este": {
  "pano": "Xp-W2Sg8aqWnAyiw6uV6hA",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    39.565158,
    5.2561384
   ],
   "tr": [
    43.447236,
    5.0448979
   ],
   "br": [
    43.4508949,
    1.51161
   ],
   "bl": [
    39.5749032,
    1.5379867
   ]
  }
 },
 "callao-prensa-este": {
  "pano": "oJNVPM5LsMUEMDU2D7d27A",
  "maxZoom": 3.2,
  "corners": {
   "tl": [
    294.0386614,
    27.9780325
   ],
   "tr": [
    314.2285977,
    23.6491705
   ],
   "br": [
    314.2502564,
    14.3564482
   ],
   "bl": [
    294.0541381,
    17.1856389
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
