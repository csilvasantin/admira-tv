(function (root) {
  'use strict';

  const targets = new Set([
    'admiranext01-a', 'admiranext02-a', 'admiranext03-a', 'admiranext04-a', 'admiranext05-a',
    'admiranext01-b', 'admiranext03-b', 'admiranext05-b', 'macbookpronegro14', 'macbookpro16',
    'iphone-pro-max', 'iphone-duo', 'hotel-creel-pared', 'macbookairrosa', 'macbookaircrema',
    'macbookairplata', 'macbookairazul', 'macbookair16plata',
  ]);
  const offlineCapsulePolicy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:">`;
  const catalogUrl = '/api/terminator-catalog';
  const cacheName = 'admira-terminator-catalog-v1';

  function create({ fetch, caches, onProgress, orientation = () => '' }) {
    let active = null, ready = new Set(), running = false, marker = '';
    const manifestKey = new URL(catalogUrl, root.location.href).href;

    function report() {
      const next = active ? `terminator-${active.revision}-${ready.size}` : '';
      if (next !== marker) {
        marker = next;
        onProgress();
      }
    }

    async function refresh() {
      if (running) return;
      running = true;
      try {
        const disk = await caches.open(cacheName);
        const response = await fetch(catalogUrl, { signal: AbortSignal.timeout(8000) }).catch(() => null);
        const manifest = response?.ok ? response : await disk.match(manifestKey);
        const catalog = await manifest?.json();
        if (!/^[\da-f]{64}$/.test(catalog?.revision) || !Array.isArray(catalog.items) || !catalog.items.length) return;
        if (response?.ok && active?.revision !== catalog.revision) {
          await disk.put(manifestKey, new Response(JSON.stringify(catalog), { headers: { 'Content-Type': 'application/json' } }));
        }
        // Preserve the Stream Deck number and catalogue cardinality. Only prepare
        // the file this screen will play. The disk manifest retains both choices.
        catalog.orientation = orientation();
        catalog.items = catalog.items.map(item => {
          const alt = item.formats?.[catalog.orientation];
          return alt?.url && alt.type === item.type ? {...item, url:alt.url, selected:alt} : item;
        });
        const entries = await Promise.all(catalog.items.map(item => disk.match(item.url)));
        active = catalog;
        ready = new Set(catalog.items.filter((_, n) => entries[n]?.status === 200).map(item => item.id));
        report();
        const retained = new Set([manifestKey, ...catalog.items.map(item => new URL(item.url).href)]);
        for (const request of await disk.keys()) {
          if (!retained.has(request.url)) await disk.delete(request);
        }
        for (const item of catalog.items) {
          if (ready.has(item.id)) continue;
          try {
            // Una descarga a la vez. Cache.put consume la respuesta directamente, sin cargar un vídeo entero en RAM.
            const asset = await fetch(item.url, { mode: 'cors', signal: AbortSignal.timeout(240000) });
            if (asset.status !== 200 || asset.type === 'opaque') continue;
            await disk.put(item.url, asset);
            ready.add(item.id);
            report();
          } catch { /* La siguiente vuelta vuelve a comprobar el disco y reintenta los que faltan. */ }
        }
      } catch { /* Un fallo de red o cuota nunca toca la emisión del canal. */ }
      finally { running = false; }
    }

    async function resolve(num, revision, id) {
      const catalog = active;
      if (!catalog || revision !== catalog.revision || ready.size !== catalog.items.length || catalog.orientation !== orientation()) return null;
      const item = catalog.items.find(entry => entry.num === num && (!id || id === entry.id || id === entry.selected?.id));
      if (!item) return null;
      const disk = await caches.open(cacheName);
      const asset = await disk.match(item.url);
      if (catalog.revision !== active?.revision) return null;
      if (asset?.status !== 200) {
        ready.delete(item.id);
        report();
        return null;
      }
      const prepared = { ...item, ...item.selected, _num: item.selected?.num || item.num, _terminatorRevision: catalog.revision };
      if (item.type === 'capsula') {
        return { ...prepared, type: 'interactive', _stockPresentation: true,
          _terminatorDocument: `<!doctype html>${offlineCapsulePolicy}${(await asset.text()).replace(/^\s*<!doctype[^>]*>/i, '')}` };
      }
      return prepared;
    }

    async function media(item) {
      const disk = await caches.open(cacheName);
      return disk.match(item.url);
    }

    return { refresh, resolve, media, marker: () => marker };
  }

  root.AdmiraTerminatorCatalog = { isTarget: id => targets.has(id), create };
})(globalThis);
