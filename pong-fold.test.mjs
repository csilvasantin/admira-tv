import test from 'node:test';
import assert from 'node:assert/strict';
import {panelDe,guardaPanel} from './functions/_panel-gate.js';

test('Fold controller and assets require a live login; state API keeps original QR/session checks', async()=>{
  for(const p of ['/pong-control','/pong-control/','/pong-control/index.html','/pong-control/controller.js','/pong-control/controller.css']){
    assert.equal(panelDe(p),'pong-control');
    const r=await guardaPanel(new Request('https://admira.tv'+p),{ACCESS:{get:async()=>null}});assert.equal(r.status,401);
  }
  assert.equal(panelDe('/pong-control/api/state'),null);
  const env={ACCESS:{get:async()=>JSON.stringify({email:'fixture',expiresAt:Date.now()+60000})}};
  assert.equal(await guardaPanel(new Request('https://admira.tv/pong-control/',{headers:{Cookie:'__Host-atv_session=tok'}}),env),null);
});
