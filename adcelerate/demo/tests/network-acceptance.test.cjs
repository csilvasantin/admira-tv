const {test}=require('node:test');
const assert=require('node:assert/strict');
const Sites=require('../js/outdoor-sites.js');
const Contract=require('../js/outdoor-context.js');
const Walk=require('../best/street-walk.js');

// Independent acceptance fixtures: Google StreetViewService + renderer getLinks,
// verified 2026-09-06 against Carlos's photograph (March 2023 imagery).
// POV then centered visually at 390px and 1440px, preserving the same panorama.
const jardinets={pano:'L6xcO37SQfBmCxsT9lPdjQ',position:{lat:41.397772717774245,lng:2.1576335976146668},pov:{heading:290,pitch:-6,zoom:.9}};

test('Jardinets preserves the verified panorama, camera position and photographic POV',()=>{
 const site=Sites.get('jardinets');
 assert.deepEqual(site.entry,{pano:jardinets.pano,pov:jardinets.pov});
 assert.deepEqual(site.position,jardinets.position);
 assert.equal(site.targetLabel,'Punto de visita');
 assert.equal(site.audienceSiteId,null);
 assert.equal(site.front,null);
 assert.ok(Object.isFrozen(site.entry.pov));
});

test('next destination closes the verified Vila, Starbucks, Jardinets, Lesseps, PortAventura and Callao circuit',()=>{
 assert.equal(Sites.next('vila').id,'starbucks');
 assert.equal(Sites.next('starbucks').id,'jardinets');
 assert.equal(Sites.next('jardinets').id,'lesseps');
 assert.equal(Sites.next('lesseps').id,'portaventura');
 assert.equal(Sites.next('portaventura').id,'callao');
 assert.equal(Sites.next('callao').id,'vila');
 assert.equal(Sites.get('unverified'),null);
 assert.equal(new Set(Sites.all.map(s=>s.id)).size,Sites.all.length);
});

test('site selection and held motion require validated messages from the current frame',()=>{
 const source={},other={},origin='https://admira.tv';
 for(const payload of [{action:'site',siteId:'jardinets'},{action:'forward',hold:true},{action:'backward',hold:false},{action:'release'}]){
  const event={source,origin,data:Contract.message('walk-command',payload)};
  assert.equal(Contract.accepts(event,source,origin),true);
  assert.equal(Contract.accepts({...event,source:other},source,origin),false);
  assert.equal(Contract.accepts({...event,origin:'https://evil.invalid'},source,origin),false);
 }
 for(const p of [{action:'site',siteId:'other'},{action:'forward',hold:'true'},{action:'backward',hold:1}])assert.equal(Contract.validateWalkCommand(p),null);
 assert.deepEqual(Contract.validateWalkCommand({action:'site',siteId:'jardinets',pano:'untrusted'}),{action:'site',siteId:'jardinets'});
});

test('photographic location cannot replace the audience provenance of Vila de Gràcia',()=>{
 const context={siteId:'bcn-kiosk-016',hour:18,baseCount:460,effectiveCount:460,manual:false,selection:'kiosk',mix:{familias:25,jovenes:25,turistas:25,seniors:25},layers:{crowd:true,buildings:true,roads:true,night:false}};
 assert.ok(Contract.validate(context));
 assert.equal(Contract.validate({...context,siteId:'jardinets'}),null);
 assert.equal(Sites.get('vila').audienceSiteId,context.siteId);
 assert.notEqual(Sites.get('jardinets').audienceSiteId,context.siteId);
 assert.equal(Sites.get('lesseps').audienceSiteId,null);
 assert.equal(Contract.validate({...context,siteId:'lesseps'}),null);
});

test('Jardinets deep links survive the legacy entry without embedding recursively',()=>{
 const url=new URL(Contract.bestEntry('?walk=1&site=jardinets',false),'https://admira.tv/adcelerate/demo/best/');
 assert.equal(url.pathname,'/adcelerate/demo/');
 assert.equal(url.searchParams.get('view'),'human');
 assert.equal(url.searchParams.get('site'),'jardinets');
 assert.equal(Contract.bestEntry('?embed=1&walk=1&site=jardinets',true),null);
 assert.equal(new URL(Contract.bestEntry('?walk=1&site=unverified',false),'https://admira.tv').searchParams.has('site'),false);
});

test('Mozart screenshot has two lateral exits; the verified next node opens Jesus',()=>{
 const blocked=[{pano:'8jvEKXS_zTVe8OzWA26yKg',heading:319.84552},{pano:'ChcRiAHJGowOisoZmsbTng',heading:139.3922}];
 assert.equal(Walk.chooseLink(blocked,234),null);
 assert.equal(Walk.chooseLink(blocked,139).pano,'ChcRiAHJGowOisoZmsbTng');
 const intersection=[{pano:'ri33zzkLzbZkkbAEBoWwiQ',heading:256.35852},{pano:'kXNXtwitnXq2LNBGEWOSFQ',heading:139.25279},{pano:'neHfCciaSwwcDYjCqOBBKQ',heading:319.39218}];
 assert.equal(Walk.chooseLink(intersection,234).pano,'ri33zzkLzbZkkbAEBoWwiQ');
});

test('historical crossing alternative is an explicit command with boolean, frame-bound availability',()=>{
 const origin='https://admira.tv',source={};
 const state={siteId:'vila',status:'ready',pano:'CwrbI-sF75wSN69YO9QYEg',heading:234,position:{lat:41.39942127597713,lng:2.158188340041832},date:'2022-02',links:[],steps:9,supportVisible:false,canOpenJesus2023:true,canEnterJesus:false,routeActive:false};
 assert.deepEqual(Contract.validateWalkState(state),state);
 assert.equal(Contract.validateWalkState({...state,canOpenJesus2023:'true'}),null);
 const data=Contract.message('walk-command',{action:'jesus-2023'});
 assert.equal(Contract.accepts({source,origin,data},source,origin),true);
 assert.equal(Contract.accepts({source:{},origin,data},source,origin),false);
});

test('Starbucks Passeig de Gràcia 103 follows CanalKiosk and opens the XpaceOS twin',()=>{
 const s=Sites.get('starbucks');
 assert.equal(s.entry.pano,'KLw8LdmPoxMiKHh4UxF0FQ');
 assert.equal(s.audienceSiteId,null);
 assert.equal(s.front,null);
 assert.match(s.twin.url,/^https:\/\/www\.admira\.store\/admira-xp\/\?.*loc=alsea-sbux-021/);
 assert.equal(Contract.validateWalkCommand({action:'site',siteId:'starbucks'}).siteId,'starbucks');
});

test('la fachada del Starbucks es una puerta al gemelo Matrix sobre el panorama de entrada',()=>{
 const Door=require('../js/store-entrance.js'),Surfaces=require('../js/dooh-surfaces.js');
 const door=Door.doors.find(d=>d.siteId==='starbucks'),site=Sites.get('starbucks');
 assert.equal(door.pano,site.entry.pano);
 assert.equal(door.href,site.twin.url);
 assert.match(door.href,/visual=matrix/);
 const window=Door.doors.find(d=>d.siteId==='starbucks'&&d.window);
 assert.equal(window.href,door.href);
 assert.equal(window.pano,door.pano);
 assert.ok(Math.min(...window.corners.map(p=>p[0]))>Math.max(...door.corners.map(p=>p[0])));
 // Con el encuadre de entrada la puerta cae entera dentro de la vista y centrada.
 const pts=door.corners.map(p=>Surfaces.project(...p,site.entry.pov,site.entry.pov.zoom,1512,917));
 assert.ok(pts.every(p=>p&&p[0]>0&&p[0]<1512&&p[1]>0&&p[1]<917));
 const cx=pts.reduce((a,p)=>a+p[0],0)/4;assert.ok(Math.abs(cx-756)<120);
});

test('PortAventura World is a verified CanalKiosk stop linked to the PortAventuraNeXT 3D twin',()=>{
 const pa=Sites.get('portaventura');
 assert.equal(pa.shortLabel,'PortAventura');
 assert.equal(pa.targetLabel,'Parque');
 assert.equal(pa.entry.pano,'JYqnwldZP2Wgq7cgcnvGVw');
 assert.equal(pa.audienceSiteId,null);
 assert.equal(pa.front,null);
 assert.equal(pa.twin.url,'https://www.portaventuranext.com/dmz/3d/visor/?modo=interactivo');
 assert.equal(Contract.validateWalkCommand({action:'site',siteId:'portaventura'}).siteId,'portaventura');
 const deep=new URL(Contract.bestEntry('?walk=1&site=portaventura',false),'https://admira.tv/adcelerate/demo/best/');
 assert.equal(deep.pathname,'/adcelerate/demo/');
 assert.equal(deep.searchParams.get('view'),'human');
 assert.equal(deep.searchParams.get('site'),'portaventura');
});

test('Callao is a verified CanalKiosk stop matching adcelerate/callao with clickable facade door',()=>{
 const callao=Sites.get('callao');
 assert.equal(callao.shortLabel,'Callao');
 assert.equal(callao.targetLabel,'Plaza');
 assert.equal(callao.entry.pano,'Xp-W2Sg8aqWnAyiw6uV6hA');
 assert.deepEqual(callao.position,{lat:40.4201459,lng:-3.706147});
 assert.equal(callao.audienceSiteId,null);
 assert.equal(callao.front,null);
 assert.equal(callao.twin.url,'https://admira.tv/adcelerate/callao/');
 assert.equal(Contract.validateWalkCommand({action:'site',siteId:'callao'}).siteId,'callao');
 const deep=new URL(Contract.bestEntry('?walk=1&site=callao',false),'https://admira.tv/adcelerate/demo/best/');
 assert.equal(deep.pathname,'/adcelerate/demo/');
 assert.equal(deep.searchParams.get('view'),'human');
 assert.equal(deep.searchParams.get('site'),'callao');
 const Door=require('../js/store-entrance.js'),Surfaces=require('../js/dooh-surfaces.js');
 const door=Door.doors.find(d=>d.siteId==='callao');
 assert.ok(door);
 assert.equal(door.pano,callao.entry.pano);
 assert.equal(door.href,callao.twin.url);
 const pts=door.corners.map(p=>Surfaces.project(...p,callao.entry.pov,callao.entry.pov.zoom,1512,917));
 assert.ok(pts.every(p=>p&&p[0]>0&&p[0]<1512&&p[1]>0&&p[1]<917));
});
