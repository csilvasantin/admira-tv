import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const home = read('./index.html');
const source = read('./public-apps.js');
const homeCatalog = JSON.parse(read('./apps/home-catalog.json'));
const slugs = homeCatalog.zonas.flatMap(z => z.tarjetas.map(t => t.slug));
const moduleUrl = code => 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
const mediaUrl = moduleUrl(read('./functions/apps/_public-media.js'));
const media = await import(mediaUrl);
const pdf = await import(moduleUrl(read('./functions/apps/pdf/[file].js').replace('../_public-media.js', mediaUrl)));

test('las 20 soluciones enlazan a dos PDF reales y conservan la lista cerrada de vídeos', () => {
  const expectedFiles = slugs.flatMap(slug => [slug + '.pdf', slug + '-en.pdf']).sort();
  assert.deepEqual(readdirSync(new URL('./apps/pdf/', import.meta.url)).filter(f => f.endsWith('.pdf')).sort(), expectedFiles);
  assert.deepEqual([...media.HOME_PDF_SLUGS], slugs);
  for (const file of expectedFiles) {
    assert.equal(readFileSync(new URL('./apps/pdf/' + file, import.meta.url)).subarray(0, 5).toString(), '%PDF-');
    assert.equal(media.homePdfFile(file), file);
  }
  for (const slug of slugs) {
    const card = home.match(new RegExp(`<article[^>]+data-public-app-card="${slug}"[^]*?</article>`))?.[0];
    assert.ok(card, slug);
    assert.ok(card.includes(`data-app-pdf="/apps/pdf/${slug}.pdf"`), slug);
    assert.ok(card.includes(`data-app-pdf-en="/apps/pdf/${slug}-en.pdf"`), slug);
    assert.doesNotMatch(card, /↓ PDF · pronto/);
  }
  assert.equal(media.publicMediaFile('admira-studio.mp4', 'mp4'), '');
  for (const file of ['accesscontrol.pdf', '../admira-studio.pdf', 'admira-studio-en-en.pdf', 'unknown.pdf', 'admira-studio.pdf.html']) {
    assert.equal(media.homePdfFile(file), '', file);
  }
});

test('GET y HEAD sirven los 40 assets locales sin necesitar R2 y fuerzan descarga', async () => {
  for (const slug of slugs) for (const file of [slug + '.pdf', slug + '-en.pdf']) {
    const bytes = readFileSync(new URL('./apps/pdf/' + file, import.meta.url));
    for (const method of ['GET', 'HEAD']) {
      let nextCalls = 0;
      const context = {
        params: {file}, env: {}, request: new Request('https://admira.tv/apps/pdf/' + file, {method}),
        async next() { nextCalls++; return new Response(method === 'HEAD' ? null : bytes, {headers: {'Content-Type': 'application/pdf', 'Content-Length': String(bytes.length)}}); }
      };
      const response = await (method === 'HEAD' ? pdf.onRequestHead(context) : pdf.onRequestGet(context));
      assert.equal(response.status, 200, file);
      assert.equal(nextCalls, 1);
      assert.equal(response.headers.get('Content-Type'), 'application/pdf');
      assert.equal(response.headers.get('Content-Disposition'), `attachment; filename="admira-${file}"`);
      assert.equal(response.headers.get('Content-Length'), String(bytes.length));
      assert.equal((await response.arrayBuffer()).byteLength, method === 'HEAD' ? 0 : bytes.length);
    }
  }
});

test('se preserva R2 legacy; HEAD sólo lee metadatos y un asset HTML nunca se anuncia como PDF', async () => {
  const calls = [];
  const bucket = {
    async get(file) { calls.push(['get', file]); return {body: '%PDF-legacy', size: 11}; },
    async head(file) { calls.push(['head', file]); return {size: 11}; }
  };
  const context = {params: {file: 'dashboard.pdf'}, env: {VIDEOS: bucket}, next: async () => { throw new Error('legacy no usa assets'); }};
  assert.equal(await (await pdf.onRequestGet(context)).text(), '%PDF-legacy');
  assert.equal((await (await pdf.onRequestHead(context)).arrayBuffer()).byteLength, 0);
  assert.deepEqual(calls, [['get', 'dashboard.pdf'], ['head', 'dashboard.pdf']]);
  const htmlContext = {params: {file: 'admira-studio.pdf'}, env: {}, next: async () => new Response('<html>fallback</html>', {headers: {'Content-Type': 'text/html'}})};
  assert.equal((await pdf.onRequestGet(htmlContext)).status, 404);
  assert.equal((await pdf.onRequestHead(htmlContext)).status, 404);
  const fallback = {...context, params: {file: 'digitalsignage.pdf'}, next: htmlContext.next};
  assert.equal((await pdf.onRequestGet(fallback)).status, 200, 'el PDF histórico sigue disponible si no existe el local');
});

test('rutas arbitrarias, Access Control y escapes inválidos se rechazan antes de leer assets o R2', async () => {
  for (const file of ['accesscontrol.pdf', '../dashboard.pdf', '%2e%2e%2fdashboard.pdf', 'unknown.pdf', '%E0%A4%A']) {
    const context = {params: {file}, env: {}, next: async () => { throw new Error('no debe consultar assets'); }};
    assert.equal((await pdf.onRequestGet(context)).status, 404, file);
    const head = await pdf.onRequestHead(context);
    assert.equal(head.status, 404, file);
    assert.equal((await head.arrayBuffer()).byteLength, 0, file);
  }
});

test('el mismo botón elige ES o EN en cada clic, incluso después de cambiar de idioma', async () => {
  const bind = source.match(/function bindPdf\(button\) \{[^]*?\n  \}/)?.[0];
  assert.ok(bind);
  let english = false, listener;
  const requested = [], downloaded = [];
  const feedback = {textContent: ''};
  const context = vm.createContext({
    enIngles: () => english, mediaStatusOf: () => feedback,
    probePublicMedia: async url => { requested.push(url); return true; }, fetch: () => {},
    document: {createElement: () => ({click() { downloaded.push(this.href); }, remove() {}}), body: {appendChild() {}}}
  });
  vm.runInContext(bind + '\nglobalThis.bind = bindPdf;', context);
  const button = {
    closest: () => ({}), disabled: false,
    getAttribute: name => ({'data-app-pdf': '/apps/pdf/admira-tv.pdf', 'data-app-pdf-en': '/apps/pdf/admira-tv-en.pdf'})[name],
    addEventListener: (_type, fn) => { listener = fn; }
  };
  context.bind(button);
  await listener(); english = true; await listener(); english = false; await listener();
  assert.deepEqual(requested, ['/apps/pdf/admira-tv.pdf', '/apps/pdf/admira-tv-en.pdf', '/apps/pdf/admira-tv.pdf']);
  assert.deepEqual(downloaded, requested);
  assert.equal(button.disabled, false);
});

test('/en/ reutiliza la portada y todos sus assets conservan rutas absolutas', () => {
  const redirects = read('./_redirects');
  assert.match(redirects, /^\/en \/ 200$/m);
  assert.match(redirects, /^\/en\/ \/ 200$/m);
  for (const [, path] of home.matchAll(/(?:src|href)="([^"]+)"/g)) {
    assert.match(path, /^(?:\/|#|https:|mailto:|data:)/, path);
  }
});

test('el pie visible toma el sello canónico y el cargador sólo presenta la versión pública', async () => {
  const footer = home.match(/<footer>[^]*?<\/footer>/)?.[0] || '';
  const version = home.match(/<meta name="admiranext-version" content="([^"]+)"/)?.[1];
  assert.ok(footer.includes(`<span data-yk-sello>ADmiraNeXT · <span data-release-version>${version}</span></span>`));
  assert.doesNotMatch(footer, /WozGrokBotBox|MacBook|MacStudio|@admira\.com|\b(?:\d{1,3}\.){3}\d{1,3}\b/);
  const frame = read('./admiranext-frame.js');
  const loader = frame.match(/function selloVivo\(\) \{[^]*?\n  \}/)?.[0];
  const label = {textContent: 'fallback'};
  const requests = [];
  const context = vm.createContext({
    doc: {querySelectorAll: selector => { assert.equal(selector, '[data-yk-sello]'); return [label]; }},
    G: {fetch: async (url, options) => { requests.push([url, options.cache]); return {ok: true, json: async () => ({version: 'v.29.12.2026.r2.13:45', signature: 'private machine name'})}; }}
  });
  vm.runInContext(loader + '\nselloVivo();', context);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests, [['/version.json', 'no-store']]);
  assert.equal(label.textContent, 'ADmiraNeXT · v.29.12.2026.r2.13:45');
});
