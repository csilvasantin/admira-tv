// Chrome headless, mocked network. Never contact an active cup or any Bubble endpoint.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:420,height:880}});
const base='https://ainimation.studio/taza/';
const seen=[],errors=[];
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
const json=(route,data,status=200)=>route.fulfill({status,json:data});
let paired=false;
await page.route('**/*',async route=>{
  const url=route.request().url();
  if (url.startsWith('https://cdn.jsdelivr.net/npm/three@0.160.0/')) {
    return route.fulfill({path:'node_modules/three/'+url.split('0.160.0/')[1],headers:{'access-control-allow-origin':'*'},contentType:'text/javascript'});
  }
  if(!url.startsWith(base))return route.abort();
  const path=url.slice(base.length).split('?')[0];
  if(path.startsWith('api/'))seen.push(path);
  if(path==='api/status')return json(route,{gif_at:1,mug_status:{text:'ADMIRA'}});
  if(path==='api/log')return json(route,{messages:[]});
  if(path==='api/twin-link'){paired=true;return json(route,{ok:true});}
  if(path==='api/twin-send'){
    if(!paired)return json(route,{ok:false,error:'Vincula el navegador'},401);
    return json(route,{ok:true,published:false,delivery:{status:'uncertain',message:'Falta comprobar los LED.'}});
  }
  if(path==='taza-shell.mjs')return route.fulfill({body:'',contentType:'text/javascript'});
  if(path.startsWith('api/'))return route.abort();
  const file=path==='gif.gif'?'ident-32x16.gif':path||'taza-shell.html';
  return route.fulfill({path:'web/'+file,...(/\.m?js$/.test(file)?{contentType:'text/javascript'}:{})});
});
try {
  await page.goto(base);
  await page.waitForFunction(()=>window.TazaTwin && document.querySelector('#caption').textContent.includes('ADMIRA'));
  await page.waitForTimeout(3200);
  assert.deepEqual(seen.sort(),['api/log','api/status']);
  await page.selectOption('#playlist','0');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Prueba en el gemelo'));
  assert.equal(seen.length,2);
  await page.click('#send');
  await page.fill('#pair-key','sample');
  await page.click('#pair button');
  await page.waitForSelector('#pair',{state:'hidden'});
  await page.click('#send');
  await page.waitForFunction(()=>document.querySelector('#send-state').textContent.includes('Falta comprobar'));
  assert.equal(await page.getAttribute('#send-state','data-state'),'pending');
  assert.equal(seen.filter(p=>p==='api/twin-send').length,2);
  assert.deepEqual(errors,[]);
  console.log('Chrome 420px: idle, preview, link, manual dispatch and pending LED verification passed');
} finally { await browser.close(); }
