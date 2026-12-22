// Real canal.html, with all network requests intercepted. Optional --fnac only
// reads the public index and the two example videos. Never register a device.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:8431';
const asset=id=>'https://stock.admira.store/stock/'+id+'/asset.png?v=54';
const v={id:'vertical-a',num:2600,url:asset('vertical-a'),type:'image',title:'Fnac',ancho:180,alto:320,
  tags:['callaofnac','vertical','portrait'],createdAt:'2026-10-28T15:00:00Z'};
const h={...v,id:'horizontal-b',num:2602,url:asset('horizontal-b'),motor:'adaptador',externalRef:v.id,
  tags:['formato-alterno','par-vertical-a','horizontal','landscape'],ancho:320,alto:180,createdAt:'2026-12-22T10:00:00Z'};
async function exercise(browser,width,height,query,expected,rotate=false,pair=[h,v]){
  const page=await browser.newPage({viewport:{width,height},serviceWorkers:'block'});
  const errors=[],calls=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',async r=>{
    const u=new URL(r.request().url()),p=u.pathname;
    const headers={'access-control-allow-origin':'*'};
    if(p==='/stock/list')return r.fulfill({headers,json:{items:[pair[0]]}});
    if(p==='/stock/index.json')return r.fulfill({headers,json:{items:pair}});
    if(expected.type==='video'&&pair.some(it=>it.url===u.href)&&r.request().method()==='GET')return r.continue();
    if(p==='/api/playlist'){
      calls.push(u.searchParams.get('o'));
      const items=query.includes('screen=')?[{id:'slot-a',stockId:v.id,asset:v.url,assetType:v.type,title:'FNAC',seconds:21}]:[];
      return r.fulfill({headers,json:{ok:true,draft:{items},auto:[]}});
    }
    if(p==='/sync/state')return r.fulfill({headers,json:{serverNow:Date.now(),items:[{...v,dur:22}],slotMs:22000}});
    if(p==='/grid/day')return r.fulfill({headers,json:{ok:true,bands:[]}});
    if(p==='/api/import-priority')return r.fulfill({headers,json:{ok:true,front:[],tail:[],emergency:null}});
    for(const it of [v,h])if(u.href===it.url)return r.fulfill({headers,contentType:'image/svg+xml',
      body:'<svg xmlns="http://www.w3.org/2000/svg" width="'+it.ancho+'" height="'+it.alto+'"><rect width="100%" height="100%" fill="green"/></svg>'});
    if(u.origin===base){
      const f=path.resolve(__dirname,'.'+p);
      if(f.startsWith(__dirname+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile())return r.fulfill({path:f,...(/\.m?js$/.test(p)?{contentType:'application/javascript'}:{})});
    }
    return r.fulfill({status:404,headers,json:{ok:false}});
  });
  const verify=async it=>{
    if(it.type==='video'){
      await page.waitForFunction(([num,url,w,h])=>{
        const m=document.querySelector('#stage video');
        return m && m.currentTime>0.15 && !m.paused && m.videoWidth===w && m.videoHeight===h &&
          playlist.length===1 && playlist[0]._num===num && playlist[0].url===url;
      },[it.num,it.url,it.ancho||1080,it.alto||1920],{timeout:18000});
      console.log(await page.evaluate(()=>{const m=document.querySelector('#stage video');return [playlist[0]._num,m.videoWidth,m.videoHeight,m.currentTime]}));
      return;
    }
    await page.waitForFunction(([url,width])=>{
      const img=document.querySelector('#stage img');
      return (!scr.screen||_nowItem?.url===url)&&img?.naturalWidth===width &&
        (img.src===url||img.src.startsWith('blob:')) &&
        playlist.length===1 && playlist[0].url===url;
    },[it.url,it.ancho],{timeout:5000});
  };
  try{
    await page.goto(base+'/canal.html?modeLock=1&stream=1&muted=1&img=25&'+query);
    await verify(expected);
    if(query.includes('screen='))assert.equal(calls[0],expected===h?'horizontal':'vertical');
    if(query.includes('sincro=1'))assert.equal(await page.evaluate(()=>playlist[0]._dur),22);
    if(rotate){
      await page.setViewportSize({width:height,height:width});
      await verify(expected===h?v:h);
      await page.evaluate(()=>setDisplayRotation(90));
      await verify(expected);
    }
    assert.deepEqual(errors,[]);
    console.log('OK',width+'x'+height,query,expected.num,rotate?'resize + rotate':'');
  }catch(e){
    console.error(errors.slice(0,4),await page.evaluate(()=>({status:document.querySelector('#live')?.textContent,
      playlist:playlist.map(i=>i.id),current:_nowItem?.url,loaded:document.querySelector('#stage img')?.naturalWidth})).catch(()=>null));
    throw e;
  }finally{await page.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})});
  try{
    await exercise(browser,1280,720,'tag=callaofnac',h,true);
    await exercise(browser,720,1280,'tag=callaofnac',v);
    await exercise(browser,1280,720,'orient=portrait&tag=callaofnac',v);
    await exercise(browser,1280,720,'screen=virtual-panel&mode=local',h,true);
    await exercise(browser,1280,720,'sincro=1',h);
    if(process.argv.includes('--fnac')){
      const {items}=await (await fetch('https://stock.admira.store/stock/index.json')).json();
      const pair=[2602,2600].map(num=>items.find(it=>it.num===num));
      assert.equal(pair[0].externalRef,pair[1].id);
      for(const it of pair)assert.ok(it.type==='video'&&it.url.startsWith('https://stock.admira.store/stock/'+it.id+'/asset.mp4?'));
      await exercise(browser,1280,720,'tag=callaofnac',pair[0],false,pair);
      await exercise(browser,720,1280,'tag=callaofnac',pair[1],false,pair);
    }
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
