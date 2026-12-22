/* Verified outdoor destinations. Audience origin is independent of photo navigation. */
(function(root){
  'use strict';
  const sites=[{
    id:'vila',name:'Quiosco News & Coffee',area:'Vila de Gràcia',shortLabel:'Vila de Gràcia',targetLabel:'Quiosco',
    position:{lat:41.4002641,lng:2.1573332},audienceSiteId:'bcn-kiosk-016',
    inventoryLabel:'Soporte identificado · OOH Media',
    entry:{pano:'2NoSvJbqMCZ0RXhR8pTSLA',pov:{heading:49.5,pitch:2,zoom:.9}},
    front:{pano:'9xunlB_EXfx7QBkGq7cZfA',pov:{heading:238.13,pitch:2,zoom:0}}
  },{
    id:'starbucks',name:'Starbucks Passeig de Gràcia 103',area:'Passeig de Gràcia 103 · Eixample',shortLabel:'Starbucks',targetLabel:'Tienda',
    // Tienda Alsea alsea-sbux-021 (catálogo api.admira.store). Panorama Google de agosto de
    // 2026 en el paseo central: rótulo STARBUCKS en el arco del 101-103 y escaparate
    // con el logo (Carlos, 30-sep-2026). El de enero de 2022 (7RVJ2YrCthJuI8CKimhYUw) es
    // anterior a la tienda. El interior es el gemelo XpaceOS Matrix.
    position:{lat:41.39574,lng:2.15979},audienceSiteId:null,
    inventoryLabel:'TIENDA · STARBUCKS ALSEA',
    entry:{pano:'KLw8LdmPoxMiKHh4UxF0FQ',pov:{heading:205.7,pitch:0.3,zoom:2.4}},front:null,
    twin:{label:'Entrar en la tienda · gemelo XpaceOS',url:'https://www.admira.store/admira-xp/?autostart=xtanco&visual=matrix&loc=alsea-sbux-021&project=starbucks&circuit=alsea_starbucks',
      // Fachada pulsable (js/store-entrance.js): arco STARBUCKS + escaparate del 103.
      door:{pano:'KLw8LdmPoxMiKHh4UxF0FQ',corners:[[202.86,5.44],[208.66,5.46],[208.36,-4.88],[202.93,-4.87]],windowCorners:[[213.52,1.57],[217.80,1.55],[217.79,-1.96],[213.52,-1.99]]}}
  },{
    id:'jardinets',name:'Quiosco de Jardinets',area:'Plaça de Nicolás Salmerón · Jardinets',shortLabel:'Jardinets',targetLabel:'Punto de visita',
    // Street View camera position, verified against the requested photograph.
    // It is not an inventoried coordinate of the physical advertising support.
    position:{lat:41.397772717774245,lng:2.1576335976146668},audienceSiteId:null,
    inventoryLabel:'QUIOSCO · JARDINETS',
    entry:{pano:'L6xcO37SQfBmCxsT9lPdjQ',pov:{heading:290,pitch:-6,zoom:.9}},front:null
  },{
    id:'lesseps',name:'Quiosco de Lesseps',area:'Gran de Gràcia · Plaça de Lesseps',shortLabel:'Lesseps',targetLabel:'Punto de visita',
    // Connected August 2024 camera: the kiosk is on the west pavement by the metro.
    // This visit point is not a claimed physical screen or audience inventory coordinate.
    position:{lat:41.406198864561055,lng:2.1499397164625704},audienceSiteId:null,
    inventoryLabel:'QUIOSCO · LESSEPS',
    entry:{pano:'FSGuPbr-GnVq2_FxQVLfkg',pov:{heading:296,pitch:1,zoom:1.4}},front:null
  },{
    id:'portaventura',name:'PortAventura World · PortAventuraNeXT',area:'Salou · Vila-seca · Tarragona',shortLabel:'PortAventura',targetLabel:'Parque',
    // Panorama Google Street View conectado dentro de PortAventura Park (abril 2012,
    // 3 enlaces reales, verificado 22-dic-2026). El gemelo 3D vive en portaventuranext.com.
    position:{lat:41.08714129058543,lng:1.1568638105678504},audienceSiteId:null,
    inventoryLabel:'PARQUE · PORTAVENTURANEXT',
    entry:{pano:'JYqnwldZP2Wgq7cgcnvGVw',pov:{heading:15,pitch:4,zoom:.8}},front:null,
    twin:{label:'Entrar en PortAventura · gemelo 3D',url:'https://www.portaventuranext.com/dmz/3d/visor/?modo=interactivo'}
  },{
    id:'callao',name:'Plaza del Callao · CallaoCityLights',area:'Plaza del Callao · Madrid',shortLabel:'Callao',targetLabel:'Plaza',
    // Panorama y coordenadas verificados de adcelerate/callao/surfaces.js (9 pantallas
    // DOOH calibradas). El gemelo completo vive en admira.tv/adcelerate/callao/.
    position:{lat:40.4201459,lng:-3.706147},audienceSiteId:null,
    inventoryLabel:'PLAZA · CALLAOCITYLIGHTS',
    entry:{pano:'Xp-W2Sg8aqWnAyiw6uV6hA',pov:{heading:120,pitch:12,zoom:.8}},front:null,
    twin:{label:'Entrar en Callao · 9 pantallas DOOH',url:'https://admira.tv/adcelerate/callao/',
      // Fachada pulsable (El Corte Inglés, mismas esquinas calibradas que adcelerate/callao/surfaces.js).
      door:{pano:'Xp-W2Sg8aqWnAyiw6uV6hA',corners:[[118.0315153,24.1873845],[126.844814,23.1488333],[126.809236,7.5111154],[118.2263102,8.0676875]]}}
  }];
  function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
  freeze(sites);
  const get=id=>sites.find(site=>site.id===id)||null;
  const next=id=>{const index=sites.findIndex(site=>site.id===id);return sites[index<0?0:(index+1)%sites.length];};
  const api={all:sites,get,next};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.OutdoorSites=api;
})(typeof globalThis!=='undefined'?globalThis:this);
