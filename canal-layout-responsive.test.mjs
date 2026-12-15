import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const canal = await readFile(new URL("./canal.html", import.meta.url), "utf8");
const fitSource = canal.slice(
  canal.indexOf("function fitMupi()"),
  canal.indexOf("\nwindow.addEventListener('resize',fitMupi)", canal.indexOf("function fitMupi()")),
);

function fitHarness({ width, height, ar, rail = 166, chan = 174, gap = 16, padding = 12, screenFit = false, rotation = 0 }) {
  const mupi = { style: {} };
  const wrap = { clientWidth: width, clientHeight: height };
  const railEl = { offsetWidth: rail };
  const chanEl = { offsetWidth: chan };
  const nodes = { mupi, wrap, rail: railEl, chan: chanEl };
  const context = vm.createContext({
    mupiAR: ar,
    displayRotation: rotation,
    document: { documentElement: { classList: { contains: (name) => screenFit && name === "screen-fit" } } },
    $: (id) => nodes[id],
    getComputedStyle: (el) => el === wrap
      ? {
          paddingLeft: String(padding), paddingRight: String(padding),
          paddingTop: String(padding), paddingBottom: String(padding),
          columnGap: String(gap), gap: String(gap), display: "flex",
        }
      : { display: "flex" },
    Math,
    parseFloat,
  });
  vm.runInContext(`${fitSource}\nglobalThis.runFit=fitMupi;`, context);
  context.runFit();
  return {
    width: Number.parseInt(mupi.style.width, 10),
    height: Number.parseInt(mupi.style.height, 10),
  };
}

test("el canal reserva cabecera, navegación, detalle y consola experta", () => {
  assert.match(canal, /html\.admnav:not\(\.clean\) #wrap\{[\s\S]*top:var\(--admtb,52px\); left:var\(--admnw,64px\); right:var\(--admrw,0px\); bottom:0/);
  assert.match(canal, /html\.admnav\.admnav-exp:not\(\.clean\) #wrap\{ bottom:var\(--admexph,200px\); \}/);
  assert.match(canal, /_mupiResizeObserver=new ResizeObserver\(\(\)=>\{ fitMupi\._retry=0; fitMupi\(\); localInfoClamp\(\); \}\)/);
});

test("en móvil los drawers no descuentan ancho al player", () => {
  assert.match(canal, /@media\(max-width:680px\)\{ html\.admnav:not\(\.clean\) #wrap\{ left:0; right:0; \} \}/);
  const box = fitHarness({ width: 390, height: 792, ar: 9 / 16, rail: 0, chan: 0 });
  assert.deepEqual(box, { width: 390 - 24, height: 651 });
  assert.ok(Math.abs(box.width / box.height - 9 / 16) < 0.003);
});

test("el modo clean conserva el kiosco a pantalla completa", () => {
  assert.match(canal, /\.clean #wrap\{ padding:0; gap:0; \}/);
  assert.match(canal, /\.clean #mupi\{ height:100vh; max-width:100vw; border-radius:0; box-shadow:none; \}/);
});

test("fit=screen usa toda la superficie física sin alterar el canal editorial", () => {
  assert.match(canal, /__adtvParams\.get\('fit'\) === 'screen'/);
  assert.match(canal, /\.screen-fit #mupi\{[^}]*width:100vw; height:100vh/);
  const box = fitHarness({ width: 832, height: 420, ar: 9 / 16, rail: 0, chan: 0, gap: 0, padding: 0, screenFit: true });
  assert.deepEqual(box, { width: 832, height: 420 });
});

test("En antena ahora encuadra la pieza completa dentro del iframe de la portada", async () => {
  const portada = await readFile(new URL("./index.html", import.meta.url), "utf8");
  const src = portada.match(/<section\b[^>]*id="en-antena"[^>]*>[\s\S]*?<iframe\b[^>]*\bsrc="([^"]+)"/)?.[1];
  assert.ok(src, "Falta el canal en la portada");
  const canalURL = new URL(src.replaceAll("&amp;", "&"), "https://admira.tv");
  assert.equal(canalURL.pathname, "/canal.html");
  assert.equal(canalURL.searchParams.get("fit"), "contain");
});

test("un giro de 90 grados intercambia el lienzo para conservar todo el viewport físico", () => {
  const box = fitHarness({ width: 440, height: 860, ar: 9 / 16, rail: 0, chan: 0, gap: 0, padding: 0, screenFit: true, rotation: 90 });
  assert.deepEqual(box, { width: 860, height: 440 });
});

test("un contenido horizontal cabe entre los dos paneles sin deformarse", () => {
  const box = fitHarness({ width: 1412, height: 1238, ar: 16 / 9 });
  assert.deepEqual(box, { width: 1016, height: 572 });
  assert.ok(Math.abs(box.width / box.height - 16 / 9) < 0.003);
});

test("un contenido vertical usa toda la altura libre sin invadir los laterales", () => {
  const box = fitHarness({ width: 1412, height: 1238, ar: 9 / 16 });
  assert.deepEqual(box, { width: 683, height: 1214 });
  assert.ok(Math.abs(box.width / box.height - 9 / 16) < 0.003);
  assert.ok(box.width + 166 + 174 + 32 + 24 <= 1412);
});

test("vídeos e imágenes preservan el contenido completo", () => {
  assert.match(canal, /#stage video, #stage img\{[^}]*object-fit:contain/);
  assert.match(canal, /im\.naturalWidth\/im\.naturalHeight;\s*fitMupi\(\)/);
});
