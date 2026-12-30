import test from 'node:test';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require=createRequire(import.meta.url);
const pw=process.env.PLAYWRIGHT_PATH ? require(process.env.PLAYWRIGHT_PATH) : null;
test('anuncio: carga lenta, imagen, retorno y rechazo de pieza negra', {skip:!pw}, async()=>{
const browser=await pw.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
try {
 const page=await browser.newPage({viewport:{width:360,height:640}});
 await page.setContent('<html><body></body></html>');
 await page.addScriptTag({path:new URL('./assets/pong-fondos.js',import.meta.url).pathname});
 const canal=fs.readFileSync(new URL('./canal.html',import.meta.url),'utf8');
 const start=canal.indexOf('(function(){\n  const SCREENS=');
 const end=canal.indexOf('\n})();',start)+7;
 await page.addScriptTag({content:`var scr={screen:'virtual-admiranext01-vertical'},qs=new URLSearchParams(),KIND={image:'image'},playlist=[{id:'a',type:'image',url:'bright'}],cur=0;var play=()=>{};var cachedSrc=()=>new Promise(resolve=>window.releaseAd=resolve);`+canal.slice(start,end)});
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('admira-pong-ad',{detail:{phase:'start',start:Date.now()}})));
 await page.waitForSelector('canvas[data-fallback]');
 console.log('PASS: fallback visible mientras se resuelve la fuente');
 await page.evaluate(()=>window.releaseAd('data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="lime"/></svg>')));
 await page.waitForFunction(()=>document.querySelector('#admPongAdLayer img')?.style.opacity==='1');
 console.log('PASS: imagen cargada sustituye al respaldo');
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('admira-pong-ad',{detail:{phase:'resume'}})));
 if(await page.locator('#admPongAdLayer').isVisible()) throw Error('resume');
 console.log('PASS: vuelta a Pong retira el anuncio');
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('admira-pong-ad',{detail:{phase:'start',start:Date.now()}})));
 await page.evaluate(()=>window.releaseAd('data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="black"/></svg>')));
 await page.waitForFunction(()=>document.querySelector('#admPongAdLayer img')?.complete);
 if(await page.locator('#admPongAdLayer img').evaluate(el=>el.style.opacity)!=='0')throw Error('black exposed');
 if(!await page.locator('canvas[data-fallback]').isVisible())throw Error('no fallback');
 console.log('PASS: pieza negra no tapa la cartela');
} finally { await browser.close(); }
});
