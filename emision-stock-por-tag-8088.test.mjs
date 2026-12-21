// Encargo #8088 (2-dic-2026): con ?tag= la emisión suma el listado del Stock filtrado por hashtag, porque
// /stock/list?limit=300 se queda en 200 piezas y faltaba el vídeo #AdmiraMediaPlayer 1795168664695-5wdika.
import test from "node:test";
import assert from "node:assert/strict";
import { stockConTag } from "./functions/api/emision.js";

test('el indice completo encuentra los destinos de Callao y sus alias sin tomar otras fachadas',async()=>{
 const get=async()=>({items:[{id:'p',tags:['palacioPrensaCallao']},{id:'p-old',tags:['callaoTaquillaOeste']},{id:'f',tags:['FnacCallao']},{id:'f-old',tags:['callaoFNAC']},{id:'eci',tags:['CallaoECI']}]});
 assert.deepEqual((await stockConTag([],'palacioPrensaCallao',get)).map(p=>p.id),['p','p-old']);
 assert.deepEqual((await stockConTag([],'callaoFNAC',get)).map(p=>p.id),['f','f-old']);
});

test("stockConTag suma del índice completo las piezas del tag (y sus alias) que no estaban, sin repetir", async () => {
  const pedidas = [];
  const get = async (u) => {
    pedidas.push(u);
    return { items: [
      { id: "a", tags: ["admiramediaplayer"] }, { id: "1795168664695-5wdika", type: "video", tags: ["good", "corsair", "admiramediaplayer"] },
      { id: "viejo", tags: ["#Admirador"] }, { id: "otro", tags: ["winamp"] }, { id: "mayus", tags: ["AdmiraMediaPlayer"] },
    ] };
  };
  const out = await stockConTag([{ id: "a" }, { id: "b" }], "AdmiraMediaPlayer", get);
  assert.deepEqual(out.map((x) => x.id), ["a", "b", "1795168664695-5wdika", "viejo", "mayus"]);
  assert.deepEqual(pedidas, ["https://stock.admira.store/stock/index.json"]);
});

test("sin tag no pide nada; un fallo del listado por tag no rompe la emisión", async () => {
  let n = 0;
  assert.deepEqual((await stockConTag([{ id: "a" }], "", async () => { n++; return null; })).map((x) => x.id), ["a"]);
  assert.equal(n, 0);
  assert.deepEqual((await stockConTag([{ id: "a" }], "win95", async () => { throw new Error("caído"); })).map((x) => x.id), ["a"]);
});
