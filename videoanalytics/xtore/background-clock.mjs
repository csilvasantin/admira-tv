// Reloj para el bucle del analizador que no se frena cuando la pestaña está oculta (Carlos, 14-12-2026).
// Chrome limita setTimeout/setInterval de una pestaña oculta (1 s, y tras ~5 min hasta 1 vez por minuto),
// pero un Worker con MessageChannel no sufre ese límite. Si no hay Worker, se usa setTimeout.
export function createBackgroundClock({WorkerImpl = globalThis.Worker, onPulse = null, pulseEvery = 5000} = {}) {
  let worker = null;
  const waiting = new Map();
  let seq = 0;
  let fallbackPulse = 0;
  try {
    if (typeof WorkerImpl === 'function') {
      worker = new WorkerImpl(new URL('./background-clock-worker.mjs', import.meta.url), {type: 'module'});
      worker.onmessage = ({data}) => {
        if (data && typeof data === 'object' && data.pulse) { onPulse?.(); return; }
        const fn = waiting.get(data); if (fn) { waiting.delete(data); fn(); }
      };
      worker.onerror = () => {
        // Si el worker falla, los avisos pendientes pasan a setTimeout y los siguientes también.
        worker = null;
        for (const fn of waiting.values()) setTimeout(fn, 125);
        waiting.clear();
        if (onPulse && !fallbackPulse) fallbackPulse = setInterval(onPulse, pulseEvery); fallbackPulse.unref?.();
      };
      if (onPulse) worker.postMessage({pulseEvery});
    }
  } catch { worker = null; }
  if (!worker && onPulse && !fallbackPulse) fallbackPulse = setInterval(onPulse, pulseEvery); fallbackPulse.unref?.();
  return {
    get workerDriven() { return !!worker; },
    set(fn, delay) {
      if (!worker) return {timeout: setTimeout(fn, delay)};
      const id = ++seq;
      waiting.set(id, fn);
      worker.postMessage({id, delay: Math.max(0, delay)});
      return {id};
    },
    clear(handle) {
      if (!handle) return;
      if (handle.timeout !== undefined) { clearTimeout(handle.timeout); return; }
      waiting.delete(handle.id);
      try { worker?.postMessage({cancel: true, id: handle.id}); } catch {}
    },
  };
}
