// Run with Playwright available on NODE_PATH; PONG_CHROME_CHANNEL=chrome uses installed Chrome.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const root = __dirname;
const P = require('./assets/pong-fondos.js');
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css'};

test('Fold QR/NFC: input reaches Pong, resize keeps turn, ads freeze minute, ES/EN and fullscreen', async t => {
  const epoch=Math.floor(Date.now()/600000)*600000;
  let claimed=false, paused=false, remaining=60000, inputDelay=0, denyToken=false;
  const inputs=[], events=[];
  const clock=()=>({ok:true,now:Date.now(),until:Date.now()+remaining,remainingMs:remaining,paused});
  const server=http.createServer(async(req,res)=>{
    const u=new URL(req.url,'http://localhost');
    if(u.pathname.startsWith('/pong-control/api/')) {
      let raw='';for await(const c of req)raw+=c;
      const body=raw?JSON.parse(raw):{},op=u.pathname.split('/').pop();
      let d=clock();
      if(op==='claim') {
        if(denyToken) d={ok:false,error:'token'};
        else {assert.equal(body.token,'fixture-qr-token');claimed=true;events.push({tick:0,paddle:body.paddle,kind:'claim',at:epoch});d.session='fixture-session';}
      }
      if(op==='input') {
        assert.equal(body.session,'fixture-session'); assert.equal(claimed,true);
        inputs.push(body.y);events.push({tick:10,paddle:body.paddle,kind:'input',y:body.y,at:epoch+100});
        if(inputDelay)await new Promise(r=>setTimeout(r,inputDelay));
      }
      if(op==='release')claimed=false;
      if(op==='state')d.control={norte:{...clock(),until:claimed?Date.now()+remaining:0}};
      res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(d));return;
    }
    let target=path.resolve(root,'.'+u.pathname);if(u.pathname.endsWith('/'))target+='/index.html';
    if(!target.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
    try{const b=fs.readFileSync(target);res.writeHead(200,{'Content-Type':types[path.extname(target)]||'application/octet-stream'});res.end(b)}catch(_){res.writeHead(404);res.end()}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true,...(process.env.PONG_CHROME_CHANNEL?{channel:process.env.PONG_CHROME_CHANNEL}:{})});
  t.after(async()=>{await browser.close();await new Promise(r=>server.close(r))});
  const page=await browser.newPage({viewport:{width:360,height:780},hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/pong-control/?p=norte&t=fixture-qr-token&lang=es');
  await page.locator('#accion').click();await page.waitForFunction(()=>window.__pongctl.estado().activo);
  assert.match(await page.locator('#layout').textContent(),/plegado/);
  const track=await page.locator('#pista').boundingBox();
  await page.mouse.move(track.x+30,track.y+track.height*.2);await page.mouse.down();await page.mouse.up();
  await page.waitForTimeout(150);
  assert.ok(inputs.some(y=>y<.25));
  const engine=P.createEngine();engine.setTimeline(events);
  const top=engine.stateAt(epoch+2000).pNorte;
  // Hold a button, then release: the same session sends the final position after an in-flight input.
  inputDelay=150;
  const downButton=await page.locator('#abajo').boundingBox();
  await page.mouse.move(downButton.x+downButton.width/2,downButton.y+downButton.height/2);await page.mouse.down();
  await page.waitForFunction(()=>window.__pongctl.estado().y>.4);
  await page.mouse.up();await page.waitForTimeout(400);
  assert.ok(inputs.at(-1)>.4,JSON.stringify(inputs));
  assert.ok(Math.abs(inputs.at(-1)-(await page.evaluate(()=>window.__pongctl.estado().y)))<.001);
  engine.setTimeline(events);const down=engine.stateAt(epoch+2000).pNorte;assert.ok(down>top,`engine paddle ${down} > ${top}`);
  await page.setViewportSize({width:720,height:780});
  await page.waitForFunction(()=>document.querySelector('#layout').textContent.includes('desplegado'));
  assert.match(await page.locator('#layout').textContent(),/desplegado/);
  assert.equal(await page.evaluate(()=>window.__pongctl.estado().activo),true);
  for(const id of ['arriba','abajo','accion']){const b=await page.locator('#'+id).boundingBox();assert.ok(b.width>=64&&b.height>=44,id)}
  for(const viewport of [{width:360,height:640},{width:780,height:360},{width:720,height:780}]){
    await page.setViewportSize(viewport);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    const a=await page.locator('#accion').boundingBox();assert.ok(a.y+a.height<=viewport.height+1);
  }
  await page.locator('#lang').click();assert.equal(await page.locator('html').getAttribute('lang'),'en');
  assert.equal(await page.locator('#arriba').getAttribute('aria-label'),'Move paddle up');
  paused=true;remaining=42000;await page.waitForFunction(()=>window.__pongctl.estado().paused);
  await page.waitForTimeout(250);const timer=await page.locator('#tiempo').textContent(),count=inputs.length;
  await page.waitForTimeout(1250);assert.equal(await page.locator('#tiempo').textContent(),timer);
  assert.match(await page.locator('#anuncio').textContent(),/minute is paused/);
  assert.equal(await page.locator('#arriba').isDisabled(),true);assert.equal(inputs.length,count);
  paused=false;await page.waitForFunction(()=>!window.__pongctl.estado().paused);
  await page.locator('#fullscreen').click();await page.waitForFunction(()=>!!document.fullscreenElement);
  await page.locator('#fullscreen').click();await page.waitForFunction(()=>!document.fullscreenElement);
  if(process.env.PONG_SCREENSHOT_DIR){fs.mkdirSync(process.env.PONG_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.PONG_SCREENSHOT_DIR,'fold-unfolded-en.png')})}
  await page.locator('#accion').click();await page.waitForTimeout(150);assert.equal(claimed,false);
  denyToken=true;await page.locator('#accion').click();await page.waitForFunction(()=>document.querySelector('#estado').textContent.includes('expired'));
  await page.locator('#lang').click();assert.match(await page.locator('#estado').textContent(),/caducó/);
  // QR and NFC are the same URI: opening that URI preserves paddle and token.
  denyToken=false;
  await page.goto(base+'/pong-control/?p=norte&t=fixture-qr-token&lang=fr');
  assert.equal(await page.locator('html').getAttribute('lang'),'es');
  await page.locator('#accion').click();await page.waitForFunction(()=>window.__pongctl.estado().activo);
  remaining=0;await page.waitForFunction(()=>!window.__pongctl.estado().activo);
  assert.match(await page.locator('#estado').textContent(),/Se acabó/);
  assert.deepEqual(errors,[]);
});

test('Demo runs shared controller and engine without calling real APIs',async t=>{
  const browser=await chromium.launch({headless:true,...(process.env.PONG_CHROME_CHANNEL?{channel:process.env.PONG_CHROME_CHANNEL}:{})});t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:360,height:780}}), errors=[],api=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://fold.test/**',async route=>{
    const u=new URL(route.request().url());if(u.pathname.includes('/api/'))api.push(u.pathname);
    let f=path.join(root,u.pathname);if(u.pathname.endsWith('/'))f=path.join(f,'index.html');
    try{await route.fulfill({body:fs.readFileSync(f),contentType:types[path.extname(f)]})}catch(_){await route.fulfill({status:404,body:''})}
  });
  await page.goto('https://fold.test/pong-control/?demo=1&p=norte&lang=es');
  await page.locator('#accion').click();await page.waitForTimeout(300);
  const before=await page.locator('#preview').screenshot();
  await page.locator('#abajo').dispatchEvent('pointerdown');await page.waitForTimeout(400);await page.locator('#abajo').dispatchEvent('pointerup');
  const after=await page.locator('#preview').screenshot();assert.notDeepEqual(before,after);
  await page.waitForFunction(()=>window.__pongctl.estado().paused,{},{timeout:8000});
  const timer=await page.locator('#tiempo').textContent();await page.waitForTimeout(1500);assert.equal(await page.locator('#tiempo').textContent(),timer);
  if(process.env.PONG_SCREENSHOT_DIR){await page.screenshot({path:path.join(process.env.PONG_SCREENSHOT_DIR,'fold-folded-es-ad.png')})}
  assert.deepEqual(api,[]);assert.deepEqual(errors,[]);
});
