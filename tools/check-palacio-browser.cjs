const {chromium}=require('playwright');
const fs=require('fs');const path=require('path');const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});
try{
for(const [screen,lang] of [['admiranext01-b','es'],['virtual-admiranext01-vertical','en']]){
 const page=await browser.newPage({viewport:{width:540,height:960}});const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async r=>{const u=new URL(r.request().url());
  if(u.hostname==='admira.tv'&&!u.pathname.startsWith('/api/')){
   let f=path.join(root,decodeURIComponent(u.pathname));if(fs.existsSync(f)&&fs.statSync(f).isDirectory())f=path.join(f,'index.html');
   if(fs.existsSync(f)&&fs.statSync(f).isFile()){const ext=path.extname(f);return r.fulfill({body:fs.readFileSync(f),contentType:ext==='.html'?'text/html':ext==='.css'?'text/css':ext==='.js'||ext==='.mjs'?'application/javascript':ext==='.svg'?'image/svg+xml':'application/octet-stream'});}
  }
  if(r.request().resourceType()==='script')return r.fulfill({body:'',contentType:'application/javascript'});
  return r.fulfill({json:{ok:true,items:[],configured:false}});
 });
 await page.goto('https://admira.tv/canal.html?screen='+screen+'&tag=palacioPrensa&lang='+lang+'&stream=1',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(500);
 console.log('startup',screen,errors);
 const result=await page.evaluate(async()=>{
  syncOn=false;_standby=false;paused=false;directOn=false;PREVIEW.on=false;DEFAULT_DRAFT.ready=true;DEFAULT_DRAFT.managedEmpty=true;
  all=[];_stockFull=[];rebuild(true);
  await new Promise(r=>setTimeout(r,150));
  const empty=playlist[0]?._palacioFallback===true&&!!stage.querySelector('img');
  const sample={id:'test-piece',type:'image',title:'Sample',tags:['palacioPrensa'],url:window.AdmiraPalacio.card().url};
  _stockFull=[sample];rebuild(false);await new Promise(r=>setTimeout(r,150));
  const content=playlist[0]?.id==='test-piece'&&!playlist[0]?._palacioFallback;
  _stockFull=[];rebuild(false);await new Promise(r=>setTimeout(r,150));
  const returned=playlist[0]?._palacioFallback===true;
  return {empty,content,returned,tag:seg.tag,source:_plSource};
 });
 assert.ok(result.empty,JSON.stringify(result));assert.ok(result.content,JSON.stringify(result));assert.ok(result.returned,JSON.stringify(result));assert.equal(result.tag,'palacioprensa');
 await page.screenshot({path:'/tmp/8620-player-'+lang+'.png'});
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('admira-pong-ad',{detail:{phase:'start'}})));
 await page.waitForTimeout(250);assert.ok(await page.locator('#admPongAdLayer img').count());assert.match(await page.locator('#admPongAdLayer img').last().getAttribute('src'),/PALACIO/);
 await page.evaluate(()=>{_stockFull=[{id:'ad-piece',type:'image',title:'Ad sample',tags:['palacioPrensa'],url:window.AdmiraPalacio.card().url}];rebuild(false);});
 await page.waitForTimeout(600);
 assert.equal(await page.evaluate(()=>document.querySelector('#admPongAdLayer img:last-child')?._item?.id),'ad-piece');
 await page.evaluate(()=>{_stockFull=[];rebuild(false);});await page.waitForTimeout(600);
 assert.ok(await page.locator('#admPongAdLayer img[data-fallback]').count());

 console.log('player checks',screen,result);
}
const demo=await browser.newPage({viewport:{width:1080,height:1000}});
await demo.route('**/*',async r=>{const u=new URL(r.request().url());let f=path.join(root,u.pathname);if(fs.existsSync(f)&&fs.statSync(f).isDirectory())f=path.join(f,'index.html');return r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':'application/javascript'});});
await demo.goto('https://admira.tv/demo/palacio/');
assert.equal(await demo.locator('[data-piece="palacio-brand-card"]').count(),2);
await demo.screenshot({path:'/tmp/8620-demo-empty.png'});await demo.locator('#content').click();
assert.equal(await demo.locator('[data-piece="local-sample"]').count(),2);await demo.locator('#lang').selectOption('en');
assert.equal(await demo.locator('#content').textContent(),'Add sample content');
await demo.screenshot({path:'/tmp/8620-demo-content-en.png'});await demo.locator('#empty').click();
assert.equal(await demo.locator('[data-piece="palacio-brand-card"]').count(),2);
console.log('demo checks empty/content/return + ES/EN passed');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
